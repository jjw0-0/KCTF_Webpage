// Checked
import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { z } from 'zod';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { resolveNickname } from '@/lib/registration-policy';
import { registrationRequestGuard, registrationErrorResponse } from '@/lib/registration-http';

export async function PATCH(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  if (session.user.registrationStatus !== 'APPROVED') return NextResponse.json({ error: '가입 승인이 필요합니다.' }, { status: 403 });
  const denied = registrationRequestGuard(request, `nickname:${session.user.id}`);
  if (denied) return denied;
  const parsed = z.object({ username: z.string().trim().max(100) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '닉네임을 확인해 주세요.' }, { status: 400 });
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { realName: true } });
  try {
    const username = resolveNickname(parsed.data.username, user?.realName);
    await prisma.user.update({ where: { id: session.user.id }, data: { username } });
    revalidateTag('scoreboard', { expire: 0 });
    return NextResponse.json({ ok: true, username });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return NextResponse.json({ error: '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.' }, { status: 409 });
    return registrationErrorResponse(error);
  }
}
