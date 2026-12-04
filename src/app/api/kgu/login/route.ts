import { NextRequest, NextResponse } from 'next/server';
import { getAuthProvider } from '@/lib/auth-provider';
import { KguAuthenticationAdapter, studentCredentialsSchema } from '@/lib/auth-adapters';
import { admitSchoolIdentity, getRegistrationSettings, isBarunApproved, needsBarunCheck, onboardingCookie } from '@/lib/registration';
import { registrationErrorResponse, registrationRequestGuard } from '@/lib/registration-http';
import { isMasterUsername, verifyMasterCredentials } from '@/lib/master-account';

export async function POST(request: NextRequest) {
  if (getAuthProvider() !== 'kgu') return NextResponse.json({ error: '학교 인증 모드가 아닙니다.' }, { status: 404 });
  const denied = registrationRequestGuard(request, 'school-login');
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  // Recognize the reserved login before school validation; never forward its password upstream.
  if (isMasterUsername(body?.studentId)) {
    if (!verifyMasterCredentials({ username: body.studentId, password: body.password })) {
      return NextResponse.json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, { status: 401 });
    }
    return NextResponse.json({ next: 'credentials' }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const parsed = studentCredentialsSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: '학번과 학교 계정 비밀번호를 확인해 주세요.' }, { status: 400 });
  try {
    const adapter = new KguAuthenticationAdapter();
    const identity = await adapter.authenticate(parsed.data);
    if (identity?.provider !== 'kgu') return NextResponse.json({ error: '학생 인증에 실패했습니다.' }, { status: 401 });
    const settings = await getRegistrationSettings();
    const checkBarun = await needsBarunCheck(identity.studentId, settings);
    const approved = checkBarun ? isBarunApproved(await adapter.getProgramApplication(parsed.data, settings.programId!)) : false;
    const result = await admitSchoolIdentity(identity, settings.updatedAt, approved);
    const response = NextResponse.json(result.next === 'nickname' ? { next: result.next } : result, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(onboardingCookie, result.next === 'nickname' ? result.ticket! : '', {
      httpOnly: true, sameSite: 'strict', secure: request.nextUrl.protocol === 'https:', path: '/', maxAge: result.next === 'nickname' ? 600 : 0,
    });
    return response;
  } catch (error) { return registrationErrorResponse(error); }
}
