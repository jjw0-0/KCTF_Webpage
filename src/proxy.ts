// Checked
import { NextResponse } from 'next/server';
import { auth } from '@/auth';

export const proxy = auth((request) => {
  const user = request.auth?.user;
  const path = request.nextUrl.pathname;
  const competitionPath = /^\/(?:challenges|ctf|scoreboard|profile|users|teams)(?:\/|$)/.test(path)
    || /^\/api\/(?:challenges|instances|categories|profile|users)(?:\/|$)/.test(path);
  if (user && user.registrationStatus !== 'APPROVED' && competitionPath) {
    if (path.startsWith('/api/')) return NextResponse.json({ error: '가입 승인이 필요합니다.' }, { status: 403 });
    return NextResponse.redirect(new URL('/registration-status', request.url));
  }
  const response = NextResponse.next();
  response.headers.set('X-KCTF-Actor', encodeURIComponent(request.auth?.user?.username ?? 'anonymous'));
  return response;
});

export const config = {
  // Next's proxy clones/buffers bodies and truncates at 10MB. Upload endpoints
  // perform their own authentication/approval checks and must stream directly.
  matcher: ['/((?!api/(?:admin/challenges|profile/avatar)(?:/|$)|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpe?g|gif|svg|webp|woff2?)$).*)'],
};
