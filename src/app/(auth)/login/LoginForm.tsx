'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import type { AuthProvider } from '@/lib/auth-provider';

export default function LoginForm({ callbackUrl, provider = 'local', adminLogin = false }: { callbackUrl: string; provider?: AuthProvider; adminLogin?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const schoolLogin = provider === 'kgu' && !adminLogin;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setIsSubmitting(true);
    const form = new FormData(event.currentTarget);

    try {
      let credentials: Record<string, string>;
      if (schoolLogin) {
        const response = await fetch('/api/kgu/login', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentId: form.get('studentId'), password: form.get('password') }),
        });
        const payload = await response.json();
        if (!response.ok) { setError(payload.error ?? '학교 인증에 실패했습니다.'); return; }
        if (payload.next === 'nickname') { router.push('/nickname'); router.refresh(); return; }
        if (payload.next === 'pending') { setNotice('가입 승인 대기 중입니다. 참여승인 또는 관리자 승인 후 다시 로그인해 주세요.'); return; }
        credentials = { ticket: payload.ticket };
      } else {
        credentials = { email: String(form.get('email') ?? ''), password: String(form.get('password') ?? '') };
      }
      const result = await signIn('credentials', { ...credentials, redirect: false });
      if (result?.error) {
        const messages: Record<string, string> = {
          registration_pending: '가입 승인 대기 중입니다. 관리자 승인 후 다시 로그인해 주세요.',
          registration_rejected: '가입 신청이 거절되었습니다. 관리자에게 문의해 주세요.',
          registration_revoked: '가입 승인이 취소되었습니다. 관리자에게 문의해 주세요.',
        };
        setError(messages[result.code ?? ''] ?? (schoolLogin ? '인증이 만료되었습니다. 다시 로그인해 주세요.' : '이메일 또는 비밀번호가 올바르지 않습니다.'));
        return;
      }
      window.location.assign(callbackUrl);
    } catch {
      setError('로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <form className="auth-form" onSubmit={handleSubmit} aria-busy={isSubmitting}>
        <div className="auth-field">
          <label htmlFor="login-identity">{schoolLogin ? '학번' : '이메일'}</label>
          <input name={schoolLogin ? 'studentId' : 'email'} type={schoolLogin ? 'text' : 'email'} id="login-identity" required autoComplete={schoolLogin ? 'username' : 'email'} inputMode={schoolLogin ? 'numeric' : 'email'} maxLength={schoolLogin ? 12 : 254} placeholder={schoolLogin ? '학번을 입력하세요' : 'your@email.com'} />
        </div>
        <div className="auth-field">
          <label htmlFor="password">{schoolLogin ? '학교 계정 비밀번호' : '비밀번호'}</label>
          <input name="password" type="password" id="password" required minLength={schoolLogin ? 1 : 8} maxLength={schoolLogin ? 256 : 128} autoComplete="current-password" placeholder="••••••••" />
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <button type="submit" disabled={isSubmitting} className="auth-submit">
          {isSubmitting ? '로그인 중…' : '로그인'}
        </button>
      </form>
      {provider === 'local' ? <p className="auth-switch">계정이 없으신가요? <Link href="/register">회원가입</Link></p>
        : <p className="auth-switch"><Link href={adminLogin ? '/login' : '/login?admin=1'}>{adminLogin ? '학교 계정으로 로그인' : '관리자 로그인'}</Link></p>}
    </>
  );
}

