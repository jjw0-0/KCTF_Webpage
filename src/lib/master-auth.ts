import { prisma } from '@/lib/prisma';
import { MASTER_USER_ID, verifyMasterCredentials } from '@/lib/master-account';

export async function authenticateMaster(credentials: Record<string, unknown>) {
  const config = verifyMasterCredentials(credentials);
  if (!config) return null;

  try {
    // Existing accounts are never looked up or promoted by username/email.
    const user = await prisma.user.upsert({
      where: { id: MASTER_USER_ID },
      create: { id: MASTER_USER_ID, username: config.username, role: 'ADMIN' },
      update: {},
      include: { registration: true },
    });
    if (user.role !== 'ADMIN' || user.email || user.studentId || user.passwordHash || user.registration) return null;
    return { user, version: config.version };
  } catch (error) {
    // A nickname collision must fail closed, preserving the existing identity.
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return null;
    throw error;
  }
}
