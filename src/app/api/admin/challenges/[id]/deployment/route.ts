// Checked
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { formatActor, recordServerLog } from '@/lib/admin-logs';
import { getActiveCtfId } from '@/lib/ctf-season';
import { getAdminChallenges } from '@/lib/challenges';
import {
  deleteRemoteDeployment,
  getRemoteDeployment,
  uploadRemoteDeployment,
} from '@/lib/instancer';
import { prisma } from '@/lib/prisma';
import { withUploadForm, storage, persistFile, validateStoredUpload } from '@/lib/stored-files';
import { fileTransaction, withDeploymentLock } from '@/lib/storage-db';
import { HttpError, fileErrorResponse } from '@/lib/storage-errors';

type RouteContext = { params: Promise<{ id: string }> };

async function challengeForDeployment(id: string) {
  return prisma.challenge.findFirst({
    where: { id, ctfId: (await getActiveCtfId()) },
    select: { id: true, title: true, usesVm: true, usesCompose: true, instanceSlug: true, instancePort: true, connectionType: true },
  });
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  const { id } = await params;
  return withDeploymentLock(id, async () => {
  const challenge = await challengeForDeployment(id);
  if (!challenge) return NextResponse.json({ error: '문제를 찾을 수 없습니다.' }, { status: 404 });
  if (!challenge.usesVm) {
    return NextResponse.json({ deployment: null, challenges: await getAdminChallenges() });
  }
  const slug = challenge.instanceSlug ?? challenge.id;
  const deployment = await getRemoteDeployment(slug);
  await prisma.challenge.update({
    where: { id: challenge.id },
    data: {
      deploymentStatus: deployment?.status ?? 'NONE',
      deploymentError: deployment?.error ?? null,
      deploymentUpdatedAt: deployment ? new Date(deployment.updatedAt) : null,
      instanceSlug: challenge.usesVm ? slug : null,
    },
  });
  return NextResponse.json({ deployment, challenges: await getAdminChallenges() });
  });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  const { id } = await params;
  const challenge = await challengeForDeployment(id);
  if (!challenge) return NextResponse.json({ error: '문제를 찾을 수 없습니다.' }, { status: 404 });
  if (challenge.usesVm && !challenge.instancePort) return NextResponse.json({ error: 'Instance 연결 포트를 먼저 입력해 주세요.' }, { status: 409 });

  const slug = challenge.instanceSlug ?? challenge.id;
  try {
    let remoteError: string | undefined;
    const deployment = await withUploadForm(request, 'CHALLENGE_DEPLOYMENT', async (form) => withDeploymentLock(id, async () => {
      const current = await challengeForDeployment(id);
      if (!current) throw new HttpError(404, '문제를 찾을 수 없습니다.');
      if (current.usesVm !== challenge.usesVm || current.usesCompose !== challenge.usesCompose || current.instancePort !== challenge.instancePort || current.connectionType !== challenge.connectionType) throw new HttpError(409, '문제 설정이 변경되었습니다. 다시 업로드해 주세요.');
      const upload = form.files.get('file');
      if (!upload || form.files.size !== 1) throw new HttpError(400, '배포 ZIP을 선택해 주세요.');
      validateStoredUpload(upload, 'CHALLENGE_DEPLOYMENT');
      let remote: Awaited<ReturnType<typeof uploadRemoteDeployment>> | null = null;
      if (challenge.usesVm) {
        const handle = await storage.open(upload.staged.temporaryPath);
        try { remote = await uploadRemoteDeployment(slug, { stream: handle.createReadStream({ autoClose: false }), size: upload.staged.size },
          challenge.instancePort!, challenge.usesCompose, challenge.connectionType); }
        catch (error) { remoteError = error instanceof Error ? error.message : '배포 ZIP을 등록하지 못했습니다.'; }
        finally { await handle.close(); }
      }
      await fileTransaction(async (tx) => {
        const file = await persistFile(tx, upload, 'CHALLENGE_DEPLOYMENT', admin.id);
        await tx.challenge.update({ where: { id: challenge.id }, data: { deploymentFileId: file.id,
          instanceSlug: challenge.usesVm ? slug : challenge.instanceSlug,
          deploymentStatus: remoteError ? 'FAILED' : remote?.status ?? 'NONE',
          deploymentError: remoteError ?? remote?.error ?? null,
          deploymentUpdatedAt: remote ? new Date(remote.updatedAt) : remoteError ? new Date() : null } });
      });
      return remote;
    }));
    revalidatePath('/challenges'); revalidatePath('/admin');
    recordServerLog({ source: 'ADMIN', level: 'INFO', action: 'ADMIN_DEPLOYMENT_UPLOAD', actor: formatActor(admin),
      actorId: admin.id, request, message: `배포 ZIP 변경: ${challenge.title}` });
    if (remoteError) return NextResponse.json({ error: remoteError }, { status: 502 });
    return NextResponse.json({ deployment, challenges: await getAdminChallenges() }, { status: challenge.usesVm ? 202 : 201 });
  } catch (error) { return fileErrorResponse(error); }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  const { id } = await params;
  return withDeploymentLock(id, async () => {
  const challenge = await challengeForDeployment(id);
  if (!challenge) return NextResponse.json({ error: '문제를 찾을 수 없습니다.' }, { status: 404 });
  const slug = challenge.instanceSlug ?? challenge.id;
  await deleteRemoteDeployment(slug);
  await fileTransaction((tx) => tx.challenge.update({
    where: { id: challenge.id },
    data: {
      deploymentFileId: null,
      deploymentStatus: 'NONE',
      deploymentError: null,
      deploymentUpdatedAt: null,
    },
  }));
  recordServerLog({
    level: 'WARN',
    source: 'ADMIN',
    action: 'ADMIN_DEPLOYMENT_DELETE',
    actor: formatActor(admin),
    actorId: admin.id,
    request,
    statusCode: 200,
    message: `관리자 배포 삭제: ${formatActor(admin)} → [${challenge.title}]`,
    params: { challengeId: challenge.id, instanceSlug: slug },
  });
  revalidatePath('/challenges');
  revalidatePath('/admin');
  return NextResponse.json({ challenges: await getAdminChallenges() });
  });
}
