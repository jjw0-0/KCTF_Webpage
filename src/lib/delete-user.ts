import { MASTER_LOGIN_ID } from '@/lib/master-account';
import { fileTransaction } from '@/lib/storage-db';
import { unreferencedFiles } from '@/lib/stored-files';
import { HttpError } from '@/lib/storage-errors';

export async function deleteUserWithFiles(id: string) {
  await fileTransaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id }, select: { loginId: true } });
    if (!user) throw new HttpError(404, '사용자를 찾을 수 없습니다.');
    if (user.loginId === MASTER_LOGIN_ID) throw new HttpError(400, '마스터 계정은 삭제할 수 없습니다.');
    const master = await tx.user.findUniqueOrThrow({ where: { loginId: MASTER_LOGIN_ID }, select: { id: true } });
    await tx.user.update({ where: { id }, data: { avatarFileId: null } });
    await tx.storedFile.updateMany({ where: { uploadedByUserId: id,
      purpose: { in: ['CHALLENGE_ATTACHMENT', 'CHALLENGE_DEPLOYMENT', 'MARKDOWN_IMAGE'] } }, data: { uploadedByUserId: master.id } });
    await tx.storedFile.deleteMany({ where: { uploadedByUserId: id, ...unreferencedFiles } });
    await tx.schoolLoginTicket.deleteMany({ where: { userId: id } });
    await tx.user.delete({ where: { id } });
  });
}
