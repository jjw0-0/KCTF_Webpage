import { revalidatePath } from 'next/cache';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { getActiveCtfId } from '@/lib/ctf-season';
import { getAdminChallenges } from '@/lib/challenges';
import { fileTransaction } from '@/lib/storage-db';
import { persistFile, withUploadForm } from '@/lib/stored-files';
import { HttpError, fileErrorResponse } from '@/lib/storage-errors';
import { recordServerLog } from '@/lib/admin-logs';

type Context = { params: Promise<{ id: string }> };
const refresh = () => { revalidatePath('/challenges'); revalidatePath('/admin'); };
export async function POST(request: Request, { params }: Context) {
  const admin = await getCurrentAdminUser();
  if (!admin) return Response.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  const { id } = await params;
  const ctfId = await getActiveCtfId();
  try {
    await withUploadForm(request, 'CHALLENGE_ATTACHMENT', async (form) => {
      const upload = form.files.get('file');
      if (!upload || form.files.size !== 1) throw new HttpError(400, '업로드할 파일을 선택해 주세요.');
      await fileTransaction(async (tx) => {
        if (!(await tx.challenge.findFirst({ where: { id, ctfId } }))) throw new HttpError(404, '문제를 찾을 수 없습니다.');
        const file = await persistFile(tx, upload, 'CHALLENGE_ATTACHMENT', admin.id);
        await tx.challenge.update({ where: { id }, data: { attachmentFileId: file.id, fileUrl: `/api/challenges/${id}/file` } });
      });
    });
    refresh();
    recordServerLog({ source: 'ADMIN', level: 'INFO', action: 'ADMIN_ATTACHMENT_UPLOAD', actor: admin.username,
      actorId: admin.id, request, message: `문제 첨부파일 변경: ${id}` });
    return Response.json({ challenges: await getAdminChallenges() });
  } catch (error) { return fileErrorResponse(error); }
}
export async function DELETE(request: Request, { params }: Context) {
  const admin = await getCurrentAdminUser();
  if (!admin) return Response.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  const { id } = await params;
  const ctfId = await getActiveCtfId();
  const result = await fileTransaction((tx) => tx.challenge.updateMany({ where: { id, ctfId }, data: { attachmentFileId: null, fileUrl: null } }));
  if (!result.count) return Response.json({ error: '문제를 찾을 수 없습니다.' }, { status: 404 });
  refresh();
  recordServerLog({ source: 'ADMIN', level: 'INFO', action: 'ADMIN_ATTACHMENT_DELETE', actor: admin.username,
    actorId: admin.id, request, message: `문제 첨부파일 삭제: ${id}` });
  return Response.json({ challenges: await getAdminChallenges() });
}
