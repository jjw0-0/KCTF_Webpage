// Checked
import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { INVALID_CREDENTIALS_ERROR, KguAuthenticationAdapter, loginCredentialsSchema, studentCredentialsSchema } from '@/lib/auth-adapters';
import { admitSchoolIdentity, getRegistrationSettings, isBarunApproved, issueAdminLoginTicket, needsBarunCheck } from '@/lib/registration';
import { registrationErrorResponse, registrationRequestGuard } from '@/lib/registration-http';
import { isMasterUsername, verifyMasterCredentials } from '@/lib/master-account';

const invalidCredentials = () => NextResponse.json(
  { error: INVALID_CREDENTIALS_ERROR },
  { status: 401, headers: { 'Cache-Control': 'no-store' } },
);

export async function POST(request: NextRequest) {
  const denied = registrationRequestGuard(request, 'school-login');
  if (denied) return denied;
  const raw = await request.json().catch(() => null);
  const parsed = loginCredentialsSchema.safeParse(
    raw && typeof raw === 'object' && !('loginId' in raw) && 'studentId' in raw
      ? { loginId: (raw as Record<string, unknown>).studentId, password: (raw as Record<string, unknown>).password }
      : raw,
  );
  if (!parsed.success) return invalidCredentials();

  if (isMasterUsername(parsed.data.loginId)) {
    if (!verifyMasterCredentials({ username: parsed.data.loginId, password: parsed.data.password })) return invalidCredentials();
    return NextResponse.json({ next: 'credentials' }, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const adminAccount = await prisma.adminAccount.findUnique({
      where: { loginId: parsed.data.loginId },
      include: { user: { select: { id: true, username: true, role: true } } },
    });
    if (adminAccount) {
      const matched = adminAccount.user.role === 'ADMIN' && await bcrypt.compare(parsed.data.password, adminAccount.passwordHash);
      if (!matched) return invalidCredentials();
      const ticket = await issueAdminLoginTicket(adminAccount.user.id, adminAccount.user.username);
      return NextResponse.json({ next: 'login', ticket }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const studentParsed = studentCredentialsSchema.safeParse({ studentId: parsed.data.loginId, password: parsed.data.password });
    if (!studentParsed.success) return invalidCredentials();

    const adapter = new KguAuthenticationAdapter();
    const identity = await adapter.authenticate(studentParsed.data);
    if (!identity) return invalidCredentials();

    const settings = await getRegistrationSettings();
    const checkBarun = await needsBarunCheck(identity.studentId, settings);
    const approved = checkBarun ? isBarunApproved(await adapter.getProgramApplication(studentParsed.data, settings.programId!)) : false;
    const result = await admitSchoolIdentity(identity, settings.updatedAt, approved);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return registrationErrorResponse(error);
  }
}
