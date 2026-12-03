import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { getAuthProvider, isConfiguredAdminStudentId } from '@/lib/auth-provider';
import { assertRegistrationOpen, isBarunApproved, RegistrationError, registrationStatusCopy, resolveNickname } from '@/lib/registration-policy';
import { issueToken } from '@/lib/ownership';

export const onboardingCookie = 'kctf_onboarding';
export const ticketHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function getRegistrationSettings() {
  return prisma.registrationSettings.upsert({ where: { id: 'default' }, create: {}, update: {} });
}

// Serialize admissions, nickname completion and administrative changes against the same policy row.
export function withRegistrationLock<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    await tx.registrationSettings.upsert({ where: { id: 'default' }, create: {}, update: {} });
    await tx.$queryRaw`SELECT id FROM registration_settings WHERE id = 'default' FOR UPDATE`;
    return work(tx);
  });
}

async function createTicket(tx: Prisma.TransactionClient, studentId: string, realName: string, userId: string | null) {
  const token = randomBytes(32).toString('base64url');
  await tx.schoolLoginTicket.deleteMany({ where: { OR: [{ expiresAt: { lte: new Date() } }, { studentId }] } });
  await tx.schoolLoginTicket.create({ data: { tokenHash: ticketHash(token), studentId, realName, userId, expiresAt: new Date(Date.now() + 10 * 60_000) } });
  return token;
}

export async function admitSchoolIdentity(identity: { studentId: string; realName: string }, checkedPolicyVersion: Date, barunApproved: boolean) {
  return withRegistrationLock(async (tx) => {
    const settings = await tx.registrationSettings.findUniqueOrThrow({ where: { id: 'default' } });
    const configuredAdmin = isConfiguredAdminStudentId(identity.studentId);
    const user = await tx.user.findUnique({ where: { studentId: identity.studentId }, include: { registration: true } });
    const existing = await tx.registrationApplication.findUnique({ where: { studentId: identity.studentId } });
    if (configuredAdmin) {
      if (user) {
        if (user.role !== 'ADMIN') await tx.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
        await tx.registrationApplication.upsert({
          where: { studentId: identity.studentId },
          create: { studentId: identity.studentId, realName: identity.realName, userId: user.id, status: 'APPROVED' },
          update: { realName: identity.realName, userId: user.id, status: 'APPROVED' },
        });
        return { next: 'login' as const, ticket: await createTicket(tx, identity.studentId, identity.realName, user.id) };
      }
      await tx.registrationApplication.upsert({
        where: { studentId: identity.studentId },
        create: { studentId: identity.studentId, realName: identity.realName, status: 'APPROVED' },
        update: { realName: identity.realName, status: 'APPROVED' },
      });
      return { next: 'nickname' as const, ticket: await createTicket(tx, identity.studentId, identity.realName, null) };
    }
    if (existing?.status === 'REJECTED' || existing?.status === 'REVOKED') throw new RegistrationError(registrationStatusCopy[existing.status]);
    if (user && existing?.status === 'APPROVED') {
      return { next: 'login' as const, ticket: await createTicket(tx, identity.studentId, identity.realName, user.id) };
    }
    assertRegistrationOpen(settings, getAuthProvider());
    // A remote BARUN lookup cannot grant access under a policy changed while it was in flight.
    if (checkedPolicyVersion.getTime() !== settings.updatedAt.getTime()) {
      throw new RegistrationError('가입 설정이 변경되었습니다. 다시 로그인해 주세요.', 409);
    }
    const exempt = await tx.registeredStudent.findUnique({ where: { studentId: identity.studentId } });
    const approved = existing?.status === 'APPROVED' || settings.approval === 'NONE'
      || (settings.approval === 'AUTO' && (Boolean(exempt) || barunApproved));
    const application = await tx.registrationApplication.upsert({
      where: { studentId: identity.studentId },
      create: { studentId: identity.studentId, realName: identity.realName, status: approved ? 'APPROVED' : 'PENDING' },
      update: { realName: identity.realName, status: approved ? 'APPROVED' : 'PENDING' },
    });
    if (application.status !== 'APPROVED') return { next: 'pending' as const, ticket: null };
    return { next: 'nickname' as const, ticket: await createTicket(tx, identity.studentId, identity.realName, null) };
  });
}

export async function needsBarunCheck(studentId: string, settings: Awaited<ReturnType<typeof getRegistrationSettings>>) {
  if (isConfiguredAdminStudentId(studentId)) return false;
  if (settings.approval !== 'AUTO' || !settings.programId) return false;
  const [existing, exempt] = await Promise.all([
    prisma.registrationApplication.findUnique({ where: { studentId } }),
    prisma.registeredStudent.findUnique({ where: { studentId } }),
  ]);
  return !exempt && existing?.status !== 'APPROVED' && existing?.status !== 'REJECTED' && existing?.status !== 'REVOKED';
}

export { isBarunApproved };

export async function getOnboardingIdentity(token: string) {
  if (getAuthProvider() !== 'kgu' || token.length > 100) return null;
  const ticket = await prisma.schoolLoginTicket.findUnique({ where: { tokenHash: ticketHash(token) } });
  return ticket && !ticket.userId && ticket.expiresAt > new Date() ? { realName: ticket.realName } : null;
}

export async function completeSchoolRegistration(token: string, nickname: string) {
  return withRegistrationLock(async (tx) => {
    if (getAuthProvider() !== 'kgu') throw new RegistrationError('학교 인증 모드에서만 가입할 수 있습니다.');
    const ticket = await tx.schoolLoginTicket.findUnique({ where: { tokenHash: ticketHash(token) } });
    if (!ticket || ticket.userId || ticket.expiresAt <= new Date()) throw new RegistrationError('인증이 만료되었습니다. 다시 로그인해 주세요.', 401);
    const settings = await tx.registrationSettings.findUniqueOrThrow({ where: { id: 'default' } });
    const configuredAdmin = isConfiguredAdminStudentId(ticket.studentId);
    if (!configuredAdmin) assertRegistrationOpen(settings, 'kgu');
    const application = await tx.registrationApplication.findUnique({ where: { studentId: ticket.studentId } });
    if (application?.status !== 'APPROVED') throw new RegistrationError('가입 승인이 필요합니다. 다시 로그인해 주세요.');
    const username = resolveNickname(nickname, ticket.realName);
    if (await tx.user.findUnique({ where: { username } })) throw new RegistrationError('이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.', 409);
    const personal = issueToken('personal');
    const user = await tx.user.create({
      data: {
        username,
        studentId: ticket.studentId,
        realName: ticket.realName,
        role: configuredAdmin ? 'ADMIN' : 'USER',
        accessTokenHash: personal.hash,
        accessTokenPrefix: personal.prefix,
      },
    });
    await tx.registrationApplication.update({ where: { id: application.id }, data: { userId: user.id } });
    await tx.schoolLoginTicket.delete({ where: { id: ticket.id } });
    return createTicket(tx, ticket.studentId, ticket.realName, user.id);
  });
}

export async function consumeSchoolLoginTicket(token: string) {
  if (getAuthProvider() !== 'kgu' || token.length > 100) return null;
  return withRegistrationLock(async (tx) => {
    const ticket = await tx.schoolLoginTicket.findUnique({ where: { tokenHash: ticketHash(token) } });
    if (!ticket?.userId || ticket.expiresAt <= new Date()) return null;
    const user = await tx.user.findUnique({ where: { id: ticket.userId }, include: { registration: true } });
    await tx.schoolLoginTicket.delete({ where: { id: ticket.id } });
    return user?.studentId === ticket.studentId && user.registration?.status === 'APPROVED' ? user : null;
  });
}
