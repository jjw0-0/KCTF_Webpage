import type { Session } from 'next-auth';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { getActiveCtfId } from '@/lib/ctf-season';
import { getCtfAccess } from '@/lib/ctf-access';
import { resolveOwner } from '@/lib/ownership';
import { hasSolvedAllPrerequisites } from '@/lib/prerequisites';
import { HttpError } from '@/lib/storage-errors';

export async function assertChallengeFileAccess(session: Session | null, id: string, tx: Prisma.TransactionClient = prisma) {
  if (!session?.user?.id) throw new HttpError(401, '로그인이 필요합니다.');
  if (session.user.registrationStatus !== 'APPROVED') throw new HttpError(403, '가입 승인이 필요합니다.');
  const ctfId = await getActiveCtfId();
  const admin = session.user.role === 'ADMIN';
  const challenge = await tx.challenge.findFirst({ where: { id, ctfId,
    ...(!admin ? { isVisible: true, category: { isVisible: true } } : {}) },
    select: { id: true, prerequisiteIds: true, attachmentFileId: true } });
  if (!challenge) throw new HttpError(404, '문제를 찾을 수 없습니다.');
  if (!admin) {
    const access = await getCtfAccess(ctfId);
    if (!access.open) throw new HttpError(403, access.reason);
    if (challenge.prerequisiteIds.length) {
      const owner = await resolveOwner(session.user.id).catch(() => null);
      if (!owner || !(await hasSolvedAllPrerequisites(challenge.prerequisiteIds, owner.key))) throw new HttpError(403, '선행 문제를 먼저 해결해 주세요.');
    }
  }
  return challenge;
}
