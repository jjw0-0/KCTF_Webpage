'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import SelectControl from '@/components/SelectControl';
import { useConfirmDialog } from '@/components/ConfirmDialog';

type SeasonItem = {
  id: string;
  name: string;
  year: number;
  isActive: boolean;
  mode: 'INDIVIDUAL' | 'TEAM';
  status: string;
  _count: { challenges: number; categories: number; teams: number };
};

export default function AdminSeasons() {
  const [seasons, setSeasons] = useState<SeasonItem[]>([]);
  const [name, setName] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear() + 1));
  const [mode, setMode] = useState<'INDIVIDUAL' | 'TEAM'>('INDIVIDUAL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { confirm, confirmation } = useConfirmDialog();

  const load = useCallback(async () => {
    const response = await fetch('/api/admin/ctfs', { cache: 'no-store' });
    if (!response.ok) return;
    const payload = await response.json();
    setSeasons(payload.seasons ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createSeason(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/ctfs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), year: Number(year), mode, activate: false }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? '대회를 생성하지 못했습니다.');
      setName('');
      setNotice(`새 대회 '${payload.ctf.name}'을(를) 생성했습니다.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '대회를 생성하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function activateSeason(season: SeasonItem) {
    if (!await confirm({
      title: '활성 대회 전환',
      description: `'${season.name}'을(를) 현재 메인 CTF로 전환합니다. 문제·스코어보드·관리 화면이 선택한 대회 기준으로 바뀝니다.`,
      confirmLabel: '전환',
    })) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/ctfs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'activate', id: season.id }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? '대회를 전환하지 못했습니다.');
      window.location.reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '대회를 전환하지 못했습니다.');
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel participant-admin-panel" aria-busy={busy} style={{ marginTop: 24 }}>
      <div className="admin-panel-heading">
        <div>
          <h3>연도별 CTF 시즌 관리</h3>
          <p>매년 대회를 생성하고 활성 대회를 전환합니다. 지난 대회는 아카이브(/archive)에서 열람할 수 있습니다.</p>
        </div>
      </div>
      {error && <p className="admin-notice error" role="alert" style={{ padding: '12px 20px 0' }}>{error}</p>}
      {notice && <p className="admin-notice" role="status" style={{ padding: '12px 20px 0' }}>{notice}</p>}
      <form className="event-admin-form" onSubmit={createSeason}>
        <label>
          새 대회 이름
          <input type="text" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="예: KCTF 2027" disabled={busy} />
        </label>
        <label>
          연도
          <input type="number" required min={2020} max={2100} value={year} onChange={(e) => setYear(e.target.value)} disabled={busy} />
        </label>
        <div className="form-field">
          <span>대회 방식</span>
          <SelectControl
            ariaLabel="새 대회 방식"
            value={mode}
            options={[{ value: 'INDIVIDUAL', label: '개인전' }, { value: 'TEAM', label: '팀전' }]}
            onChange={setMode}
            disabled={busy}
          />
        </div>
        <div className="challenge-form-actions">
          <button className="button button-primary" disabled={busy}>{busy ? '생성 중…' : '새 시즌 생성'}</button>
        </div>
      </form>
      <div className="participant-list" role="list">
        {seasons.map((season) => (
          <article key={season.id} role="listitem">
            <div className="participant-identity">
              <strong>{season.name} {season.isActive ? '· 현재 활성' : ''}</strong>
              <small>{season.year}년 · {season.mode === 'TEAM' ? '팀전' : '개인전'} · 문제 {season._count.challenges}개 · 상태 {season.status}</small>
            </div>
            <div className="participant-actions">
              {!season.isActive && (
                <button type="button" className="button button-ghost" disabled={busy} onClick={() => void activateSeason(season)}>
                  활성 대회로 전환
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {confirmation}
    </section>
  );
}
