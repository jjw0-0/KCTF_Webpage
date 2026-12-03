import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { completeSchoolRegistration, onboardingCookie } from '@/lib/registration';
import { registrationErrorResponse, registrationRequestGuard } from '@/lib/registration-http';

export async function POST(request: NextRequest) {
  const denied = registrationRequestGuard(request, 'school-complete');
  if (denied) return denied;
  const parsed = z.object({ username: z.string().max(100) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '닉네임을 확인해 주세요.' }, { status: 400 });
  try {
    const ticket = await completeSchoolRegistration(request.cookies.get(onboardingCookie)?.value ?? '', parsed.data.username);
    const response = NextResponse.json({ ticket }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(onboardingCookie, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
    return response;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return NextResponse.json({ error: '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.' }, { status: 409 });
    return registrationErrorResponse(error);
  }
}
