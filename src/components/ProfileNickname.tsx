// Checked
'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { getSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useHydrated } from '@/lib/use-hydrated';

export default function ProfileNickname({ initialUsername, realName }: { initialUsername: string; realName?: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [username, setUsername] = useState(initialUsername);
  const [draft, setDraft] = useState(initialUsername);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editing) { inputRef.current?.focus(); inputRef.current?.select(); }
  }, [editing]);

  function finishEditing() {
    setEditing(false);
    requestAnimationFrame(() => editRef.current?.focus());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setNotice('닉네임 저장 중…');
    try {
      const response = await fetch('/api/profile/nickname', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: draft }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? '닉네임을 저장하지 못했습니다. 다시 시도해 주세요.');
      setUsername(data.username);
      setNotice('닉네임을 변경했습니다.');
      finishEditing();
    } catch (caught) {
      setNotice('');
      setError(caught instanceof Error ? caught.message : '닉네임을 저장하지 못했습니다. 다시 시도해 주세요.');
      return;
    } finally { setBusy(false); }
    // The session and server-rendered header read the saved username from the database.
    await getSession().catch(() => null);
    router.refresh();
  }

  return <div className="profile-nickname" aria-busy={busy}>
    {editing ? <form className="profile-nickname-row" onSubmit={save} aria-label="닉네임 수정">
      <span className="profile-nickname-sizer">
        <span aria-hidden="true">{draft || realName || ' '}</span>
        <input ref={inputRef} id="profile-title" size={1} aria-label="닉네임" aria-describedby={error ? 'profile-nickname-error' : undefined}
          value={draft} disabled={busy} onChange={(event) => setDraft(event.target.value)} maxLength={Math.max(24, realName?.length ?? 0)}
          required={!realName} autoComplete="nickname" placeholder={realName} onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape') { event.preventDefault(); finishEditing(); }
            if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
          }} />
      </span>
      <div className="profile-nickname-actions">
        <button className="profile-nickname-button" type="submit" disabled={busy} aria-label="닉네임 저장" title="저장 (Enter)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
        </button>
        <button className="profile-nickname-button" type="button" disabled={busy} aria-label="닉네임 수정 취소" title="취소 (Escape)" onClick={finishEditing}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </div>
    </form> : <div className="profile-nickname-row">
      <h1 id="profile-title">{username}</h1>
      <button ref={editRef} className="profile-nickname-button" type="button" aria-label="닉네임 수정" title="닉네임 수정" disabled={!hydrated || busy}
        onClick={() => { setDraft(username); setError(''); setNotice(''); setEditing(true); }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6L16 3ZM14 5l5 5" /></svg>
      </button>
    </div>}
    {error && <p id="profile-nickname-error" className="profile-nickname-error" role="alert">{error}</p>}
    <p className="profile-nickname-status" role="status">{notice}</p>
  </div>;
}
