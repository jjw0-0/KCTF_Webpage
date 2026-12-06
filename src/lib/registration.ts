// Checked
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { isConfiguredAdminStudentId } from '@/lib/auth-provider';
import { assertRegistrationOpen, isBarunApproved, RegistrationError, registrationStatusCopy } from '@/lib/registration-policy';
import { issueToken } from '@/lib/ownership';

export const ticketHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function getRegistrationSettings() {
  return prisma.registrationSettings.upsert({ where: { id: 'default' }, create: {}, update: {} });
}

// Serialize admissions and administrative changes against the same policy row.
export function withRegistrationLock<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await tx.registrationSettings.upsert({ where: { id: 'default' }, create: {}, update: {} });
    await tx.$queryRaw`SELECT id FROM registration_settings WHERE id = 'default' FOR UPDATE`;
    return work(tx);
  });
}

async function createTicket(tx: Prisma.TransactionClient, studentId: string | null, realName: string, userId: string) {
  const token = randomBytes(32).toString('base64url');
  const cleanupWhere: Prisma.SchoolLoginTicketWhereInput[] = [{ expiresAt: { lte: new Date() } }, { userId }];
  if (studentId) cleanupWhere.push({ studentId });
  await tx.schoolLoginTicket.deleteMany({ where: { OR: cleanupWhere } });
  await tx.schoolLoginTicket.create({
    data: { tokenHash: ticketHash(token), studentId, realName, userId, expiresAt: new Date(Date.now() + 10 * 60_000) },
  });
  return token;
}

async function ensureStudentUser(tx: Prisma.TransactionClient, studentId: string, realName: string, isAdmin: boolean) {
  const existing = await tx.user.findUnique({ where: { studentId } });
  if (existing) {
    if (isAdmin && existing.role !== 'ADMIN') {
      return tx.user.update({ where: { id: existing.id }, data: { role: 'ADMIN' } });
    }
    return existing;
  }
  const baseName = realName.trim().normalize('NFC') || studentId;
  let username = baseName;
  if (await tx.user.findUnique({ where: { username } })) {
    username = `${baseName}_${studentId.slice(-4)}`;
  }
  while (await tx.user.findUnique({ where: { username } })) {
    username = `${baseName}_${randomBytes(2).toString('hex')}`;
  }
  const personal = issueToken('personal');
  return tx.user.create({
    data: {
      username,
      studentId,
      realName,
      role: isAdmin ? 'ADMIN' : 'USER',
      accessTokenHash: personal.hash,
      accessTokenPrefix: personal.prefix,
    },
  });
}

export async function issueAdminLoginTicket(userId: string, username: string) {
  return withRegistrationLock(async (tx) => createTicket(tx, null, username, userId));
}

export async function admitSchoolIdentity(identity: { studentId: string; realName: string }, checkedPolicyVersion: Date, barunApproved: boolean) {
  return withRegistrationLock(async (tx) => {
    const settings = await tx.registrationSettings.findUniqueOrThrow({ where: { id: 'default' } });
    const configuredAdmin = isConfiguredAdminStudentId(identity.studentId);
    const existing = await tx.registrationApplication.findUnique({ where: { studentId: identity.studentId } });

    if (configuredAdmin) {
      const user = await ensureStudentUser(tx, identity.studentId, identity.realName, true);
      await tx.registrationApplication.upsert({
        where: { studentId: identity.studentId },
        create: { studentId: identity.studentId, realName: identity.realName, userId: user.id, status: 'APPROVED', barunNotApplied: false },
        update: { realName: identity.realName, userId: user.id, status: 'APPROVED', barunNotApplied: false },
      });
      return { next: 'login' as const, ticket: await createTicket(tx, identity.studentId, identity.realName, user.id) };
    }

    if (existing?.status === 'REJECTED' || existing?.status === 'REVOKED') {
      throw new RegistrationError(registrationStatusCopy[existing.status]);
    }

    if (existing?.status === 'APPROVED') {
      const user = await ensureStudentUser(tx, identity.studentId, identity.realName, false);
      if (existing.userId !== user.id || existing.barunNotApplied) {
        await tx.registrationApplication.update({
          where: { id: existing.id },
          data: { userId: user.id, realName: identity.realName, barunNotApplied: false },
        });
      }
      return { next: 'login' as const, ticket: await createTicket(tx, identity.studentId, identity.realName, user.id) };
    }

    assertRegistrationOpen(settings);
    // A remote BARUN lookup cannot grant access under a policy changed while it was in flight.
    if (checkedPolicyVersion.getTime() !== settings.updatedAt.getTime()) {
      throw new RegistrationError('가입 설정이 변경되었습니다. 다시 로그인해 주세요.', 409);
    }

    const approved = settings.approval === 'NONE' || (settings.approval === 'AUTO' && barunApproved);
    const barunNotApplied = settings.approval === 'AUTO' && !approved;
    const user = await ensureStudentUser(tx, identity.studentId, identity.realName, false);

    await tx.registrationApplication.upsert({
      where: { studentId: identity.studentId },
      create: { studentId: identity.studentId, realName: identity.realName, userId: user.id, status: approved ? 'APPROVED' : 'PENDING', barunNotApplied },
      update: { realName: identity.realName, userId: user.id, status: approved ? 'APPROVED' : 'PENDING', barunNotApplied },
    });

    if (approved) {
      return { next: 'login' as const, ticket: await createTicket(tx, identity.studentId, identity.realName, user.id) };
    }
    if (barunNotApplied) {
      return { next: 'barun_required' as const, programId: settings.programId };
    }
    return { next: 'pending' as const };
  });
}

export async function needsBarunCheck(studentId: string, settings: Awaited<ReturnType<typeof getRegistrationSettings>>) {
  if (isConfiguredAdminStudentId(studentId)) return false;
  if (settings.approval !== 'AUTO' || !settings.programId) return false;
  const existing = await prisma.registrationApplication.findUnique({ where: { studentId } });
  return existing?.status !== 'APPROVED' && existing?.status !== 'REJECTED' && existing?.status !== 'REVOKED';
}

export { isBarunApproved };

export async function consumeSchoolLoginTicket(token: string) {
  if (token.length > 100) return null;
  return withRegistrationLock(async (tx) => {
    const ticket = await tx.schoolLoginTicket.findUnique({ where: { tokenHash: ticketHash(token) } });
    if (!ticket?.userId || ticket.expiresAt <= new Date()) return null;
    const user = await tx.user.findUnique({ where: { id: ticket.userId }, include: { registration: true } });
    await tx.schoolLoginTicket.delete({ where: { id: ticket.id } });
    if (!user) return null;
    // AdminAccount login ticket (studentId === null)
    if (!ticket.studentId) {
      return user.role === 'ADMIN' ? user : null;
    }
    return user.studentId === ticket.studentId && user.registration?.status === 'APPROVED' ? user : null;
  });
}
