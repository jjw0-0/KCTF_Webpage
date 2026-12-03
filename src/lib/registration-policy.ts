import type { AuthProvider } from './auth-provider';

export type Approval = 'NONE' | 'MANUAL' | 'AUTO';
export type RegistrationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
export type RegistrationPolicy = {
  enabled: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  approval: Approval;
  programId: number | null;
};

export class RegistrationError extends Error {
  constructor(message: string, public status = 403) { super(message); }
}

export function assertRegistrationOpen(policy: RegistrationPolicy, provider: AuthProvider, now = new Date()) {
  if (!policy.enabled) throw new RegistrationError('현재 회원가입이 비활성화되어 있습니다.');
  if (policy.startsAt && now < policy.startsAt) throw new RegistrationError('회원가입 시작 전입니다.');
  if (policy.endsAt && now >= policy.endsAt) throw new RegistrationError('회원가입 기간이 종료되었습니다.');
  if (policy.approval === 'AUTO' && (provider !== 'kgu' || !policy.programId)) {
    throw new RegistrationError('가입 승인 설정을 관리자에게 문의해 주세요.');
  }
}

export function isBarunApproved(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const application = value as { applied?: unknown; status?: unknown };
  return application.applied === true && application.status === '참여승인';
}

export const registrationStatusCopy: Record<RegistrationStatus, string> = {
  PENDING: '가입 승인 대기 중입니다. 관리자 승인 후 다시 로그인해 주세요.',
  APPROVED: '가입이 승인되었습니다.',
  REJECTED: '가입 신청이 거절되었습니다. 관리자에게 문의해 주세요.',
  REVOKED: '가입 승인이 취소되었습니다. 관리자에게 문의해 주세요.',
};

export function isRegistrationApproved(user: { role: string; registration?: { status: RegistrationStatus } | null }) {
  // Accounts created before admission management retain their existing access.
  return user.role === 'ADMIN' || !user.registration || user.registration.status === 'APPROVED';
}

export function resolveNickname(value: string, realName?: string | null) {
  const nickname = value.trim().normalize('NFC');
  const name = realName?.trim().normalize('NFC');
  // A verified school name must remain usable even when it exceeds the custom nickname limit.
  if ((!nickname || nickname === name) && name) return name;
  if (!nickname || nickname.length > 24 || !/^[\p{L}\p{M}\p{N}_ -]+$/u.test(nickname)) {
    throw new RegistrationError('닉네임은 한글·영문·숫자·공백·_·-를 사용해 1~24자로 입력해 주세요.', 400);
  }
  return nickname;
}
