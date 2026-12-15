import { revalidatePath, revalidateTag } from 'next/cache';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { withUploadForm, persistFile } from '@/lib/stored-files';
import { fileTransaction } from '@/lib/storage-db';
import { HttpError, fileErrorResponse } from '@/lib/storage-errors';
import { consumeRateLimit, rateLimitHeaders } from '@/lib/rate-limit';
import { recordServerLog } from '@/lib/admin-logs';

function refresh() { revalidatePath('/profile'); revalidatePath('/scoreboard'); revalidateTag('scoreboard', 'max'); }
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (session.user.registrationStatus !== 'APPROVED') return Response.json({ error: '가입 승인이 필요합니다.' }, { status: 403 });
  const limit = consumeRateLimit(`avatar:${session.user.id}`, 10, 10 * 60_000);
  if (!limit.allowed) return Response.json({ error: '잠시 후 다시 시도해 주세요.' }, { status: 429, headers: rateLimitHeaders(limit) });
  try {
    const file = await withUploadForm(request, 'AVATAR', async (form) => {
      const upload = form.files.get('file') ?? form.files.get('avatar');
      if (!upload || form.files.size !== 1) throw new HttpError(400, '이미지를 선택해 주세요.');
      return fileTransaction(async (tx) => {
        const stored = await persistFile(tx, upload, 'AVATAR', session.user.id);
        await tx.user.update({ where: { id: session.user.id }, data: { avatarFileId: stored.id } });
        return { ...stored, size: Number(upload.staged.size) };
      });
    });
    refresh();
    recordServerLog({ source: 'USER', level: 'INFO', action: 'AVATAR_UPDATE', actor: session.user.username,
      actorId: session.user.id, request, statusCode: 200, message: '프로필 이미지 변경',
      params: { fileName: file.originalName, mimeType: file.mimeType, fileSize: file.size } });
    return Response.json({ avatarUrl: `/api/files/${file.id}` });
  } catch (error) { return fileErrorResponse(error); }
}
export async function DELETE(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (session.user.registrationStatus !== 'APPROVED') return Response.json({ error: '가입 승인이 필요합니다.' }, { status: 403 });
  await fileTransaction((tx) => tx.user.update({ where: { id: session.user.id }, data: { avatarFileId: null } }));
  recordServerLog({ source: 'USER', level: 'INFO', action: 'AVATAR_DELETE', actor: session.user.username,
    actorId: session.user.id, request, statusCode: 200, message: '프로필 이미지 삭제' });
  refresh(); return Response.json({ avatarUrl: null });
}
export async function GET(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new HttpError(401, '로그인이 필요합니다.');
    if (session.user.registrationStatus !== 'APPROVED') throw new HttpError(403, '가입 승인이 필요합니다.');
    const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { avatarFileId: true } });
    if (!user?.avatarFileId) throw new HttpError(404, '이미지를 찾을 수 없습니다.');
    return Response.redirect(new URL(`/api/files/${user.avatarFileId}`, request.url));
  } catch (error) { return fileErrorResponse(error); }
}
export const HEAD = GET;
