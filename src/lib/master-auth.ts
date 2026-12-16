import { prisma } from '@/lib/prisma';
import { MASTER_LOGIN_ID, verifyMasterCredentials } from '@/lib/master-account';

export async function bootstrapMaster() {
  const user = await prisma.user.upsert({ where: { loginId: MASTER_LOGIN_ID },
    create: { loginId: MASTER_LOGIN_ID, username: '관리자', role: 'ADMIN' }, update: {} }).catch(async (error: unknown) => {
    // Another color may have created the singleton after our initial lookup.
    if ((error as { code?: string }).code === 'P2002') {
      const concurrent = await prisma.user.findUnique({ where: { loginId: MASTER_LOGIN_ID } });
      if (concurrent) return concurrent;
    }
    throw error;
  });
  if (user.role !== 'ADMIN') throw new Error('Master account must have ADMIN role');
  return user;
}

export async function authenticateMaster(credentials: Record<string, unknown>) {
  const config = verifyMasterCredentials(credentials);
  if (!config) return null;

  const user = await prisma.user.findUnique({ where: { loginId: MASTER_LOGIN_ID } });
  if (!user || user.role !== 'ADMIN') return null;
  return { user, version: config.version };
}
