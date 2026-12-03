import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { RegistrationError } from '@/lib/registration-policy';

export type Identity = { provider: 'local'; userId: string } | { provider: 'kgu'; studentId: string; realName: string };
export interface AuthenticationAdapter {
  authenticate(credentials: Record<string, unknown>): Promise<Identity | null>;
}

export class LocalAuthenticationAdapter implements AuthenticationAdapter {
  constructor(private adminOnly = false) {}

  async authenticate(credentials: Record<string, unknown>): Promise<Identity | null> {
    const parsed = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(8).max(128) }).safeParse(credentials);
    if (!parsed.success) return null;
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user?.passwordHash || (this.adminOnly && user.role !== 'ADMIN')) return null;
    if (!await bcrypt.compare(parsed.data.password, user.passwordHash)) return null;
    return { provider: 'local', userId: user.id };
  }
}

export const studentCredentialsSchema = z.object({
  studentId: z.string().trim().regex(/^\d{8,12}$/),
  password: z.string().min(1).max(256),
});

// Only return the requested fields; upstream profile data and errors never enter logs or sessions.
export class KguAuthenticationAdapter implements AuthenticationAdapter {
  constructor(private endpoint = process.env.KGU_API_URL ?? 'http://kgu-auth:8000', private transport: typeof fetch = fetch) {}

  private async post(path: string, credentials: { studentId: string; password: string }): Promise<unknown> {
    let response: Response;
    try {
      response = await this.transport(new URL(path, this.endpoint), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials), cache: 'no-store', redirect: 'error',
        signal: AbortSignal.timeout(60_000),
      });
    } catch { throw new RegistrationError('학교 인증 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.', 503); }
    if (response.status === 400) throw new RegistrationError('학번 또는 학교 계정 비밀번호가 올바르지 않습니다.', 401);
    if (!response.ok) throw new RegistrationError('학교 인증 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.', 503);
    try { return await response.json(); }
    catch { throw new RegistrationError('학교 인증 응답을 확인하지 못했습니다.', 503); }
  }

  async authenticate(raw: Record<string, unknown>): Promise<Identity | null> {
    const credentials = studentCredentialsSchema.safeParse(raw);
    if (!credentials.success) return null;
    const info = z.object({ name: z.string().trim().min(1).max(100) }).safeParse(await this.post('/v1/students/info', credentials.data));
    if (!info.success) throw new RegistrationError('학생 이름을 확인하지 못했습니다. 관리자에게 문의해 주세요.', 503);
    return { provider: 'kgu', studentId: credentials.data.studentId, realName: info.data.name };
  }

  async getProgramApplication(credentials: { studentId: string; password: string }, programId: number) {
    if (!Number.isSafeInteger(programId) || programId < 1) throw new RegistrationError('비교과 프로그램 설정을 확인해 주세요.');
    return this.post(`/v1/students/barun/programs/${programId}/application`, credentials);
  }
}
