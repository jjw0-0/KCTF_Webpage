import { prisma } from '@/lib/prisma';
import { MASTER_USER_ID, verifyMasterCredentials } from '@/lib/master-account';

export async function authenticateMaster(credentials: Record<string, unknown>) {
  const config = verifyMasterCredentials(credentials);
  if (!config) return null;

  try {
    const user = await prisma.user.upsert({
      where: { id: MASTER_USER_ID },
      create: { id: MASTER_USER_ID, username: config.username, role: 'ADMIN' },
      update: {},
      include: { registration: true, adminAccount: true },
    });
    if (user.role !== 'ADMIN' || user.email || user.studentId || user.passwordHash || user.registration || user.adminAccount) return null;
    return { user, version: config.version };
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return null;
    throw error;
  }
}
