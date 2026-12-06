// Checked
import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { formatActor, recordServerLog } from '@/lib/admin-logs';
import { isRegistrationApproved } from '@/lib/registration-policy';
import { consumeSchoolLoginTicket } from '@/lib/registration';
import { prisma } from '@/lib/prisma';
import { consumeRateLimit, getRateLimitAddress } from '@/lib/rate-limit';
import { authenticateMaster } from '@/lib/master-auth';
import { isMasterSessionValid, isMasterUsername, MASTER_USER_ID } from '@/lib/master-account';

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  session: { strategy: 'jwt', maxAge: 60 * 60 * 12 },
  pages: { signIn: '/login', error: '/login' },
  providers: [Credentials({
    credentials: {
      ticket: { type: 'text', label: 'One-time login ticket' },
      username: { type: 'text', label: 'Username' },
      password: { type: 'password', label: 'Password' },
    },
    async authorize(rawCredentials, request) {
      const limit = consumeRateLimit(`login:${getRateLimitAddress(request.headers)}`, 10, 10 * 60_000);
      if (!limit.allowed) return null;
      let user = null;
      let masterCredentialVersion: string | undefined;
      const username = rawCredentials.username;
      if (isMasterUsername(username)) {
        const master = await authenticateMaster({ username, password: rawCredentials.password });
        user = master?.user ?? null;
        masterCredentialVersion = master?.version;
      } else if (typeof rawCredentials.ticket === 'string') {
        user = await consumeSchoolLoginTicket(rawCredentials.ticket);
      }
      if (user?.id === MASTER_USER_ID && !masterCredentialVersion) user = null;
      if (!user) {
        recordServerLog({ level: 'WARN', source: 'AUTH', action: 'AUTH_LOGIN_FAILED', actor: 'anonymous', request,
          path: '/api/auth/callback/credentials', statusCode: 401, message: '로그인 인증 실패' });
        return null;
      }
      const now = new Date();
      await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
      recordServerLog({ id: `user-login-${user.id}-${now.toISOString()}`, timestamp: now, level: 'INFO', source: 'AUTH',
        action: 'AUTH_LOGIN_SUCCESS', actor: formatActor(user), actorId: user.id, request,
        path: '/api/auth/callback/credentials', statusCode: 200, message: `로그인 성공 및 세션 발급: ${user.username}`,
        params: { userId: user.id, role: user.role } });
      return { id: user.id, email: user.email, name: user.username, username: user.username, role: user.role, masterCredentialVersion };
    },
  })],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.masterCredentialVersion = user.masterCredentialVersion;
      }
      if (!isMasterSessionValid({ id: token.id, masterCredentialVersion: token.masterCredentialVersion })) return null;
      if (!token.id) return null;
      const current = await prisma.user.findUnique({ where: { id: String(token.id) },
        select: { role: true, username: true, email: true, studentId: true, passwordHash: true,
          adminAccount: { select: { id: true } }, registration: { select: { status: true } } } });
      if (!current) return null;
      if (token.id === MASTER_USER_ID && (current.role !== 'ADMIN' || current.email || current.studentId
        || current.passwordHash || current.adminAccount || current.registration)) return null;
      token.role = current.role;
      token.username = current.username;
      token.name = current.username;
      token.registrationStatus = current.role === 'ADMIN' || isRegistrationApproved(current)
        ? 'APPROVED'
        : current.registration?.status ?? 'REVOKED';
      return token;
    },
    session({ session, token }) {
      session.user.id = String(token.id);
      session.user.role = token.role === 'ADMIN' || token.role === 'GHOST' ? token.role : 'USER';
      session.user.username = String(token.username);
      session.user.name = session.user.username;
      session.user.registrationStatus = token.registrationStatus === 'APPROVED' || token.registrationStatus === 'PENDING' || token.registrationStatus === 'REJECTED'
        ? token.registrationStatus : 'REVOKED';
      return session;
    },
  },
});
