// Checked
import { NextRequest, NextResponse } from 'next/server';
import { RegistrationError } from '@/lib/registration-policy';
import { consumeRateLimit, getRateLimitAddress, rateLimitHeaders } from '@/lib/rate-limit';

export function registrationRequestGuard(request: NextRequest, kind: string, maximum = 10, windowMs = 10 * 60_000) {
  const origin = request.headers.get('origin');
  const publicUrl = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL;
  const allowedOrigins = [new URL(request.url).origin, ...(publicUrl ? [new URL(publicUrl).origin] : [])];
  if ((origin && !allowedOrigins.includes(origin)) || !request.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ error: '유효하지 않은 요청입니다.' }, { status: 403 });
  }
  const limit = consumeRateLimit(`${kind}:${getRateLimitAddress(request.headers)}`, maximum, windowMs);
  if (!limit.allowed) return NextResponse.json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' }, { status: 429, headers: rateLimitHeaders(limit) });
  return null;
}

export function registrationErrorResponse(error: unknown) {
  if (error instanceof RegistrationError) return NextResponse.json({ error: error.message }, { status: error.status, headers: { 'Cache-Control': 'no-store' } });
  // Do not log thrown objects: an upstream error may contain school credentials.
  return NextResponse.json({ error: '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 503 });
}
