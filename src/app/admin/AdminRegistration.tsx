'use client';

import { FormEvent, useState } from 'react';
import SelectControl from '@/components/SelectControl';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import type { AdminRegistrationPayload } from '@/lib/admin-registration';
import type { Approval, RegistrationStatus } from '@/lib/registration-policy';

const statusLabels: Record<RegistrationStatus, string> = { PENDING: '승인 대기', APPROVED: '승인', REJECTED: '거절', REVOKED: '승인 취소' };
function localDate(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function AdminRegistration({ initialData }: { initialData: AdminRegistrationPayload }) {
  const [data, setData] = useState(initialData);
  const [enabled, setEnabled] = useState(initialData.settings.enabled);
  const [startsAt, setStartsAt] = useState(localDate(initialData.settings.startsAt));
  const [endsAt, setEndsAt] = useState(localDate(initialData.settings.endsAt));
  const [approval, setApproval] = useState<Approval>(initialData.provider === 'local' && initialData.settings.approval === 'AUTO' ? 'MANUAL' : initialData.settings.approval);
  const [programId, setProgramId] = useState(initialData.settings.programId?.toString() ?? '');
  const [studentId, setStudentId] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { confirm, confirmation } = useConfirmDialog();

  async function refresh() {
    const response = await fetch('/api/admin/registration', { cache: 'no-store' });
    if (!response.ok) throw new Error('가입 신청을 불러오지 못했습니다. 다시 시도해 주세요.');
    setData(await response.json());
  }

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : '요청을 처리하지 못했습니다.'); }
    finally { setBusy(false); }
  }

  async function mutate(method: string, body: object) {
    const response = await fetch('/api/admin/registration', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? '요청을 처리하지 못했습니다.');
    await refresh();
    setNotice(payload.cleanupPending ? '가입 상태를 변경했습니다. 실행 중인 문제 서버 종료는 로그에서 확인해 주세요.' : '저장했습니다.');
  }

  function saveSettings(event: FormEvent) {
    event.preventDefault();
    void run(() => mutate('PATCH', { action: 'settings', enabled, startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      endsAt: endsAt ? new Date(endsAt).toISOString() : null, approval, programId: approval === 'AUTO' && programId ? Number(programId) : null }));
  }

  async function decide(application: AdminRegistrationPayload['applications'][number], status: 'APPROVED' | 'REJECTED' | 'REVOKED') {
    const name = application.user?.username ?? application.studentId ?? '신청자';
    if (!await confirm({ title: `가입 ${statusLabels[status]}`, description: `${name}의 가입 상태를 '${statusLabels[status]}'(으)로 변경합니다.${status === 'REVOKED' ? ' 로그인 중이어도 대회에 접근할 수 없게 됩니다.' : ''}`, confirmLabel: statusLabels[status], danger: status !== 'APPROVED' })) return;
    await run(() => mutate('PATCH', { action: 'decision', id: application.id, status }));
  }

  const applications = data.applications.filter((item) => (filter === 'ALL' || item.status === filter)
    && [item.studentId, item.realName, item.user?.username, item.user?.email].some((value) => value?.toLowerCase().includes(search.toLowerCase())));
  const approvalOptions: { value: Approval; label: string }[] = [{ value: 'NONE', label: '없음 — 본인 인증 후 즉시 승인' }, { value: 'MANUAL', label: '수동 — 관리자 승인' }];
  if (data.provider === 'kgu') approvalOptions.push({ value: 'AUTO', label: '자동 — BARUN 참여승인 확인' });

  return <div className="registration-admin" aria-busy={busy}>
    {data.provider === 'local' && data.settings.approval === 'AUTO' && <p className="admin-notice" role="status">학교 자동 승인 설정이 남아 있습니다. 자체 인증에 사용할 승인 방식을 선택하고 가입 설정을 저장해 주세요. 저장 전에는 신규 가입이 차단됩니다.</p>}
    {error && <p className="admin-notice error" role="alert">{error}</p>}
    {notice && <p className="admin-notice" role="status">{notice}</p>}
    <section className="admin-panel event-admin-panel">
      <div className="admin-panel-heading"><div><h3>가입 설정</h3><p>현재 인증 방식: {data.provider === 'kgu' ? '경기대학교' : '자체 인증'}</p></div></div>
      <form className="event-admin-form" onSubmit={saveSettings}>
        <div className="form-field"><span>회원가입</span><SelectControl ariaLabel="회원가입 활성화 여부" value={enabled ? 'enabled' : 'disabled'} options={[{ value: 'enabled', label: '활성화' }, { value: 'disabled', label: '비활성화' }]} onChange={(value) => setEnabled(value === 'enabled')} disabled={busy} /></div>
        <div className="form-field"><span>가입 승인 방식</span><SelectControl ariaLabel="가입 승인 방식" value={approval} options={approvalOptions} onChange={setApproval} disabled={busy} /></div>
        <label>가입 시작 일시<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} disabled={busy} /></label>
        <label>가입 종료 일시<input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} disabled={busy} /></label>
        {approval === 'AUTO' && <label>비교과 프로그램 ID<input type="number" min={1} max={2147483647} required value={programId} onChange={(event) => setProgramId(event.target.value)} disabled={busy} /></label>}
        <p className="event-schedule-note">일시를 비우면 해당 시간 제한을 적용하지 않습니다. 시간은 현재 기기의 시간대를 기준으로 입력합니다. 가입 기간이 종료되어도 기존 승인 사용자는 로그인할 수 있습니다.{data.provider === 'local' && ' 자동 승인은 경기대학교 인증 모드에서만 사용할 수 있습니다.'}</p>
        <div className="challenge-form-actions"><button className="button button-primary" disabled={busy}>{busy ? '저장 중…' : '가입 설정 저장'}</button></div>
      </form>
    </section>

    <section className="admin-panel participant-admin-panel">
      <div className="admin-panel-heading"><div><h3>가입 신청</h3><p>본인 인증을 마친 신청자의 가입 상태를 관리합니다.</p></div><button type="button" className="button button-ghost" disabled={busy} onClick={() => void run(refresh)}>새로고침</button></div>
      <div className="registration-filters">
        <SelectControl ariaLabel="가입 신청 상태" value={filter} options={[{ value: 'ALL', label: '전체 상태' }, ...Object.entries(statusLabels).map(([value, label]) => ({ value, label }))]} onChange={setFilter} />
        <label className="registration-search"><span className="sr-only">가입 신청 검색</span><input className="admin-log-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="학번·이름·닉네임·이메일 검색" /></label>
      </div>
      <div className="participant-list" role="list">
        {applications.length === 0 && <p className="admin-empty-state">조건에 맞는 가입 신청이 없습니다.</p>}
        {applications.map((application) => <article key={application.id} role="listitem">
          <div className="participant-identity"><strong>{application.user?.username ?? application.realName ?? application.studentId}</strong>
            <small>{[application.studentId, application.realName, application.user?.email].filter(Boolean).join(' · ')}</small>
            <small>{new Date(application.createdAt).toLocaleString('ko-KR')} · {statusLabels[application.status]}</small>
          </div>
          <div className="participant-actions">
            {application.user?.role !== 'ADMIN' && <>
              {application.status !== 'APPROVED' && <button type="button" className="button button-ghost" disabled={busy} onClick={() => void decide(application, 'APPROVED')}>승인</button>}
              {application.status !== 'APPROVED' && application.status !== 'REJECTED' && <button type="button" className="participant-delete" disabled={busy} onClick={() => void decide(application, 'REJECTED')}>거절</button>}
              {application.status === 'APPROVED' && <button type="button" className="participant-delete" disabled={busy} onClick={() => void decide(application, 'REVOKED')}>승인 취소</button>}
            </>}
          </div>
        </article>)}
      </div>
    </section>

    <section className="admin-panel participant-admin-panel">
      <div className="admin-panel-heading"><div><h3>학번 수동 등록</h3><p>등록된 학번은 자동 승인 시 BARUN 검증을 면제합니다. 학교 본인 인증과 가입 기간은 그대로 적용됩니다.</p></div></div>
      <form className="manual-student-form" onSubmit={(event) => { event.preventDefault(); void run(async () => { await mutate('POST', { studentId }); setStudentId(''); }); }}>
        <label className="manual-student-input"><span className="sr-only">학번</span><input inputMode="numeric" pattern="[0-9]{8,12}" minLength={8} maxLength={12} required value={studentId} onChange={(event) => setStudentId(event.target.value)} disabled={busy} placeholder="학번 8~12자리" /></label>
        <button className="button button-primary" disabled={busy}>학번 등록</button>
      </form>
      <div className="participant-list" role="list">
        {data.students.length === 0 && <p className="admin-empty-state">수동 등록된 학번이 없습니다.</p>}
        {data.students.map((student) => <article key={student.studentId} role="listitem"><div className="participant-identity"><strong>{student.studentId}</strong></div>
          <button type="button" className="participant-delete" disabled={busy} onClick={async () => {
            if (await confirm({ title: '수동 등록 학번 삭제', description: `${student.studentId}의 BARUN 검증 면제를 해제합니다. 기존 가입 승인은 유지됩니다.`, confirmLabel: '삭제', danger: true })) await run(() => mutate('DELETE', { studentId: student.studentId }));
          }}>삭제</button>
        </article>)}
      </div>
    </section>
    {confirmation}
  </div>;
}
