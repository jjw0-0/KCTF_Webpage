// Checked
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { formatActor, recordServerLog } from '@/lib/admin-logs';
import { getActiveCtfId } from '@/lib/ctf-season';
import { challengeUpdateSchema, deriveChallengeSummary } from '@/lib/challenge-input';
import { calculateChallengePoints } from '@/lib/challenge-scoring';
import { getAdminChallenges } from '@/lib/challenges';
import { deleteRemoteDeployment, destroyRemoteInstance } from '@/lib/instancer';
import { prisma } from '@/lib/prisma';
import { registrationRequestGuard } from '@/lib/registration-http';
import { fileTransaction, withChallengeInput } from '@/lib/challenge-markdown';
import { withDeploymentLock } from '@/lib/storage-db';

type RouteContext = { params: Promise<{ id: string }> };

const visibilitySchema = z.strictObject({ visible: z.boolean() });

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  const denied = registrationRequestGuard(request, `challenge-visibility:${admin.id}`, 120, 60_000);
  if (denied) return denied;

  const parsed = visibilitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '문제 공개 여부를 확인해 주세요.' }, { status: 400 });
  const { id } = await params;
  const { visible } = parsed.data;
  const result = await prisma.challenge.updateMany({
    where: { id, ctfId: await getActiveCtfId() },
    data: { isVisible: visible },
  });
  if (!result.count) return NextResponse.json({ error: '문제를 찾을 수 없습니다.' }, { status: 404 });

  recordServerLog({
    level: 'INFO', source: 'ADMIN', action: 'ADMIN_CHALLENGE_VISIBILITY', actor: formatActor(admin),
    actorId: admin.id, request, statusCode: 200, message: `문제 ${visible ? '공개' : '숨김'}`,
    params: { challengeId: id, visible },
  });
  revalidatePath('/challenges');
  revalidatePath('/admin');
  return NextResponse.json({ visible });
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const admin = await getCurrentAdminUser();
  if (!admin) {
    recordServerLog({
      level: 'WARN',
      source: 'ADMIN',
      action: 'ADMIN_CHALLENGE_UPDATE_DENIED',
      actor: 'unauthorized',
      request,
      statusCode: 404,
      message: '권한 없는 사용자의 문제 수정 시도 차단',
    });
    return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  }

  return withChallengeInput(request, admin.id, async (input, saveMarkdown) => {
  const { id } = await params;
  return withDeploymentLock(id, async () => {
  const [existing, parsed] = await Promise.all([
    prisma.challenge.findFirst({ where: { id, ctfId: (await getActiveCtfId()) }, select: { id: true, title: true, flag: true, dynamicFlag: true, usesVm: true, usesCompose: true, instancePort: true, connectionType: true, instanceSlug: true, _count: { select: { solves: { where: { user: { role: 'USER' } } } } } } }),
    Promise.resolve(challengeUpdateSchema.safeParse(input)),
  ]);
  if (!existing) return NextResponse.json({ error: '문제를 찾을 수 없습니다.' }, { status: 404 });
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? '입력값을 확인해 주세요.' }, { status: 400 });
  if (!parsed.data.dynamicFlag && !parsed.data.flag && !existing.flag) {
    return NextResponse.json({ error: '플래그를 입력해 주세요.' }, { status: 400 });
  }

  const category = await prisma.category.findFirst({
    where: { id: parsed.data.categoryId, ctfId: (await getActiveCtfId()) },
    select: { id: true },
  });
  if (!category) return NextResponse.json({ error: '카테고리를 찾을 수 없습니다.' }, { status: 400 });

  const { flag, visible, instanceSlug, usesVm, usesCompose, instancePort, connectionType, connectionUrl, ...data } = parsed.data;
  if (existing.dynamicFlag !== parsed.data.dynamicFlag) {
    const instances = await prisma.challengeInstance.findMany({ where: { challengeId: id }, select: { token: true } });
    await Promise.all(instances.map((instance) => destroyRemoteInstance(instance.token)));
    await prisma.challengeInstance.deleteMany({ where: { challengeId: id } });
  }
  const deploymentConfigChanged = existing.usesVm && usesVm
    && (existing.usesCompose !== usesCompose || existing.instancePort !== instancePort || existing.connectionType !== connectionType);
  if (existing.instanceSlug && (existing.usesVm && !usesVm || deploymentConfigChanged)) {
    await deleteRemoteDeployment(existing.instanceSlug);
  }
  try {
    await fileTransaction(async (transaction) => {
      const challenge = await transaction.challenge.update({
        where: { id },
        data: {
          ...data,
          prerequisiteIds: (data.prerequisiteIds ?? []).filter((pid) => pid !== id),
          summary: data.summary || deriveChallengeSummary(data.description),
          usesVm,
          usesCompose: usesVm && usesCompose,
          instancePort: usesVm ? instancePort : null,
          connectionType,
          connectionUrl: usesVm || !connectionUrl ? null : connectionUrl,
          instanceSlug: usesVm ? (instanceSlug || existing.instanceSlug || id) : null,
          isVisible: visible,
          ...(!usesVm || deploymentConfigChanged
            ? { deploymentStatus: 'NONE' as const, deploymentError: null, deploymentUpdatedAt: null }
            : {}),
          solveCount: existing._count.solves,
          ...(flag ? { flag } : {}),
        },
        select: { points: true, scoringMode: true, minimumPoints: true, decaySolves: true, decrementPerSolve: true },
      });
      await transaction.solve.updateMany({
        where: { challengeId: id },
        data: { points: calculateChallengePoints(challenge, existing._count.solves) },
      });
      await saveMarkdown(transaction, id, data.description);
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return NextResponse.json({ error: '이미 사용 중인 Instance slug입니다.' }, { status: 409 });
    }
    throw error;
  }

  const actor = formatActor(admin);
  recordServerLog({
    level: 'INFO',
    source: 'ADMIN',
    action: 'ADMIN_CHALLENGE_UPDATE',
    actor,
    actorId: admin.id,
    request,
    statusCode: 200,
    message: `관리자 문제 정보 수정: ${actor} → [${data.title}]`,
    params: {
      challengeId: id,
      title: data.title,
      categoryId: data.categoryId,
      points: data.points,
      scoringMode: data.scoringMode,
      usesVm,
      usesCompose: usesVm && usesCompose,
      instancePort: usesVm ? instancePort : null,
      connectionType,
      instanceSlug: usesVm && instanceSlug ? instanceSlug : null,
      connectionUrl: usesVm || !connectionUrl ? null : connectionUrl,
      visible,
      flagUpdated: Boolean(flag),
    },
  });

  revalidatePath('/challenges');
  revalidatePath('/admin');
  return NextResponse.json({ challengeId: id, challenges: await getAdminChallenges() });
  });
  });
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const admin = await getCurrentAdminUser();
  if (!admin) {
    recordServerLog({
      level: 'WARN',
      source: 'ADMIN',
      action: 'ADMIN_CHALLENGE_DELETE_DENIED',
      actor: 'unauthorized',
      request,
      statusCode: 404,
      message: '권한 없는 사용자의 문제 삭제 시도 차단',
    });
    return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  }

  const { id } = await params;
  return withDeploymentLock(id, async () => {
  const challenge = await prisma.challenge.findFirst({
    where: { id, ctfId: (await getActiveCtfId()) },
    select: { id: true, title: true, instanceSlug: true },
  });
  if (!challenge) return NextResponse.json({ error: '문제를 찾을 수 없습니다.' }, { status: 404 });

  const activeInstances = await prisma.challengeInstance.findMany({ where: { challengeId: id }, select: { token: true } });
  try {
    await Promise.all(activeInstances.map((instance) => destroyRemoteInstance(instance.token)));
    if (challenge.instanceSlug) await deleteRemoteDeployment(challenge.instanceSlug);
  } catch (error) {
    console.error('Failed to destroy challenge instances before deletion.', error);
    return NextResponse.json({ error: '실행 중인 Instance를 종료하지 못해 문제를 삭제하지 않았습니다.' }, { status: 502 });
  }

  await fileTransaction(async (tx) => {
    await tx.challengeInstance.deleteMany({ where: { challengeId: id } });
    await tx.challenge.delete({ where: { id } });
  });

  const actor = formatActor(admin);
  recordServerLog({
    level: 'WARN',
    source: 'ADMIN',
    action: 'ADMIN_CHALLENGE_DELETE',
    actor,
    actorId: admin.id,
    request,
    statusCode: 200,
    message: `관리자 문제 삭제: ${actor} → [${challenge.title}]`,
    params: {
      challengeId: challenge.id,
      title: challenge.title,
      instanceSlug: challenge.instanceSlug,
      terminatedVmCount: activeInstances.length,
    },
  });

  revalidatePath('/challenges');
  revalidatePath('/admin');
  return NextResponse.json({ challenges: await getAdminChallenges() });
  });
}
