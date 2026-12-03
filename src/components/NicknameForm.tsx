'use client';

import { FormEvent, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export default function NicknameForm({ realName, initialUsername = '', onboarding = false }: { realName?: string; initialUsername?: string; onboarding?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    const username = String(new FormData(event.currentTarget).get('username') ?? '');
    try {
      const response = await fetch(onboarding ? '/api/kgu/complete' : '/api/profile/nickname', {
        method: onboarding ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? '닉네임을 저장하지 못했습니다.');
      if (onboarding) {
        const result = await signIn('credentials', { ticket: data.ticket, redirect: false });
        if (result?.error) { router.replace('/login'); router.refresh(); return; }
        router.replace('/challenges'); router.refresh();
      } else {
        setNotice('닉네임을 변경했습니다.');
        router.refresh();
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : '다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }
  return <form className="auth-form" onSubmit={submit} aria-busy={busy}>
    <div className="auth-field"><label htmlFor="profile-nickname">닉네임</label>
      <input id="profile-nickname" name="username" maxLength={Math.max(24, realName?.length ?? 0)} defaultValue={initialUsername} placeholder={realName ?? '닉네임을 입력하세요'} autoComplete="nickname" required={!realName} aria-describedby="nickname-guidance" />
      <p id="nickname-guidance" className="field-guidance">닉네임을 입력하지 않으면 본인의 이름으로 설정됩니다. 닉네임은 스코어보드와 공개 프로필에 표시되며, 언제든지 설정에서 변경할 수 있습니다.</p>
    </div>
    {error && <p className="auth-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <button className="auth-submit" disabled={busy}>{busy ? '저장 중…' : onboarding ? '가입 완료' : '닉네임 저장'}</button>
  </form>;
}
