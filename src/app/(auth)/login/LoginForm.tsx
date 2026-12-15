// Checked
'use client';

import { FormEvent, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useHydrated } from '@/lib/use-hydrated';

export default function LoginForm({ callbackUrl, barunProgramUrl }: { callbackUrl: string; barunProgramUrl: string | null }) {
  const hydrated = useHydrated();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [barunRequired, setBarunRequired] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hydrated || isSubmitting) return;
    setError('');
    setNotice('');
    setBarunRequired(false);
    setIsSubmitting(true);
    const form = new FormData(event.currentTarget);

    try {
      const response = await fetch('/api/kgu/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: form.get('loginId'), password: form.get('password') }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? '아이디 또는 비밀번호가 올바르지 않습니다.');
        return;
      }
      if (payload.next === 'barun_required') {
        setBarunRequired(true);
        return;
      }
      if (payload.next === 'pending') {
        setNotice('가입 승인 대기 중입니다. 관리자 승인 후 다시 로그인해 주세요.');
        return;
      }
      const credentials = payload.next === 'credentials'
        ? { username: String(form.get('loginId') ?? ''), password: String(form.get('password') ?? '') }
        : { ticket: payload.ticket };
      const result = await signIn('credentials', { ...credentials, redirect: false });
      if (result?.error) {
        setError(payload.next === 'credentials'
          ? '아이디 또는 비밀번호가 올바르지 않습니다.'
          : '인증이 만료되었습니다. 다시 로그인해 주세요.');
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
    <form className="auth-form" onSubmit={handleSubmit} aria-busy={!hydrated || isSubmitting}>
      <div className="auth-field">
        <label htmlFor="login-identity">학번</label>
        <input
          name="loginId"
          type="text"
          id="login-identity"
          required
          autoComplete="username"
          maxLength={254}
          placeholder="202612345"
          disabled={!hydrated || isSubmitting}
        />
      </div>
      <div className="auth-field">
        <label htmlFor="password">비밀번호</label>
        <input
          name="password"
          type="password"
          id="password"
          required
          minLength={1}
          maxLength={256}
          autoComplete="current-password"
          placeholder="••••••••"
          disabled={!hydrated || isSubmitting}
        />
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {barunRequired && (
        <p className="auth-notice" role="status">
          비교과 프로그램 참여 신청이 확인되지 않았습니다. 비교과 프로그램에 신청 후 참여승인을 받거나 관리자에게 문의해 주세요.
          {barunProgramUrl && (
            <>
              {' '}
              <a href={barunProgramUrl} target="_blank" rel="noreferrer">비교과 프로그램 신청 바로가기</a>
            </>
          )}
        </p>
      )}
      {notice && <p className="auth-notice" role="status">{notice}</p>}
      <button type="submit" disabled={!hydrated || isSubmitting} className="auth-submit">
        {isSubmitting ? '로그인 중…' : '로그인'}
      </button>
    </form>
  );
}
