// Checked
'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import SelectControl from '@/components/SelectControl';
import { useConfirmDialog } from '@/components/ConfirmDialog';

type SeasonStatus = 'DRAFT' | 'SCHEDULED' | 'ONGOING' | 'PAUSED' | 'ENDED';

type SeasonItem = {
  id: string;
  name: string;
  year: number;
  isActive: boolean;
  description: string | null;
  mode: 'INDIVIDUAL' | 'TEAM';
  status: SeasonStatus;
  _count: { challenges: number; categories: number; teams: number };
};

const statusOptions: { value: SeasonStatus; label: string }[] = [
  { value: 'DRAFT', label: '초안 (아카이브 비공개)' },
  { value: 'SCHEDULED', label: '예정 (UPCOMING)' },
  { value: 'ONGOING', label: '진행 중 (LIVE)' },
  { value: 'PAUSED', label: '일시중지' },
  { value: 'ENDED', label: '종료 (ENDED)' },
];

export default function AdminSeasons() {
  const [seasons, setSeasons] = useState<SeasonItem[]>([]);
  const [name, setName] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear() + 1));
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<'INDIVIDUAL' | 'TEAM'>('INDIVIDUAL');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editStatus, setEditStatus] = useState<SeasonStatus>('ENDED');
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
    let active = true;
    fetch('/api/admin/ctfs', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (active && payload?.seasons) setSeasons(payload.seasons);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  function startEdit(season: SeasonItem) {
    setEditingId(season.id);
    setEditName(season.name);
    setEditYear(String(season.year));
    setEditDesc(season.description ?? '');
    setEditStatus(season.status);
    setError('');
    setNotice('');
  }

  async function createSeason(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/ctfs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), year: Number(year), description: description.trim(), mode, activate: false }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? '대회를 생성하지 못했습니다.');
      setName('');
      setDescription('');
      setNotice(`새 대회 '${payload.ctf.name}'을(를) 생성했습니다.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '대회를 생성하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/ctfs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          id: editingId,
          name: editName.trim(),
          year: Number(editYear),
          description: editDesc.trim(),
          status: editStatus,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? '수정하지 못했습니다.');
      setEditingId(null);
      setNotice('아카이브 정보를 저장했습니다.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '수정하지 못했습니다.');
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

  async function deleteSeason(season: SeasonItem) {
    if (!await confirm({
      title: 'CTF 아카이브 삭제',
      description: `'${season.name}'과(와) 포함된 문제·풀이 기록을 모두 삭제합니다. 이 작업은 되돌릴 수 없습니다.`,
      confirmLabel: '삭제',
      danger: true,
    })) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/ctfs', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: season.id }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? '삭제하지 못했습니다.');
      setNotice(`'${season.name}'을(를) 삭제했습니다.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '삭제하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-panel participant-admin-panel" aria-busy={busy} style={{ marginTop: 24 }}>
      <div className="admin-panel-heading">
        <div>
          <h3>CTF 아카이브 · 시즌 관리</h3>
          <p>연도별 대회를 생성·수정·삭제하고 활성 대회를 전환합니다. 초안(DRAFT) 외 대회는 Archive 메뉴에 공개됩니다.</p>
        </div>
        <Link href="/archive" className="button button-ghost">Archive 보기</Link>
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
        <label>
          한 줄 설명
          <input type="text" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="예: 제N회 경기대학교 K.knock 보안경진대회" disabled={busy} />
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

      {editingId && (
        <form className="event-admin-form" onSubmit={saveEdit} style={{ borderTop: '1px solid var(--line)' }}>
          <label>
            대회 이름 수정
            <input type="text" required minLength={2} maxLength={80} value={editName} onChange={(e) => setEditName(e.target.value)} disabled={busy} />
          </label>
          <label>
            연도
            <input type="number" required min={2020} max={2100} value={editYear} onChange={(e) => setEditYear(e.target.value)} disabled={busy} />
          </label>
          <label>
            설명
            <input type="text" maxLength={300} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} disabled={busy} />
          </label>
          <div className="form-field">
            <span>아카이브 상태</span>
            <SelectControl ariaLabel="아카이브 상태" value={editStatus} options={statusOptions} onChange={setEditStatus} disabled={busy} />
          </div>
          <div className="challenge-form-actions" style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="button button-primary" disabled={busy}>수정 저장</button>
            <button type="button" className="button button-ghost" disabled={busy} onClick={() => setEditingId(null)}>취소</button>
          </div>
        </form>
      )}

      <div className="participant-list" role="list">
        {seasons.map((season) => (
          <article key={season.id} role="listitem">
            <div className="participant-identity">
              <strong>{season.name} {season.isActive ? '· 현재 활성' : ''}</strong>
              <small>{season.year}년 · {season.mode === 'TEAM' ? '팀전' : '개인전'} · 문제 {season._count.challenges}개 · 상태 {season.status}</small>
            </div>
            <div className="participant-actions">
              <Link href={`/archive/${encodeURIComponent(season.id)}`} className="button button-ghost">보기</Link>
              <button type="button" className="button button-ghost" disabled={busy} onClick={() => startEdit(season)}>수정</button>
              {!season.isActive && (
                <>
                  <button type="button" className="button button-ghost" disabled={busy} onClick={() => void activateSeason(season)}>활성 전환</button>
                  <button type="button" className="participant-delete" disabled={busy} onClick={() => void deleteSeason(season)}>삭제</button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {confirmation}
    </section>
  );
}
