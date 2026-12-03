'use client';

import { FormEvent, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export default function NicknameForm({ realName }: { realName: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError('');
    const username = String(new FormData(event.currentTarget).get('username') ?? '');
    try {
      const response = await fetch('/api/kgu/complete', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? '닉네임을 저장하지 못했습니다.');
      const result = await signIn('credentials', { ticket: data.ticket, redirect: false });
      if (result?.error) { router.replace('/login'); router.refresh(); return; }
      router.replace('/challenges'); router.refresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : '다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }
  return <form className="auth-form" onSubmit={submit} aria-busy={busy}>
    <div className="auth-field"><label htmlFor="profile-nickname">닉네임</label>
      <input id="profile-nickname" name="username" maxLength={Math.max(24, realName.length)} placeholder={realName} autoComplete="nickname" aria-describedby="nickname-guidance" />
      <p id="nickname-guidance" className="field-guidance">닉네임을 입력하지 않으면 본인의 이름으로 설정됩니다. 닉네임은 스코어보드와 공개 프로필에 표시되며, 언제든지 프로필에서 변경할 수 있습니다.</p>
    </div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <button className="auth-submit" disabled={busy}>{busy ? '저장 중…' : '가입 완료'}</button>
  </form>;
}
