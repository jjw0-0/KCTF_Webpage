// Checked
import Link from 'next/link';
import PageLayout from '@/components/PageLayout';
import { listCtfs } from '@/lib/ctf-season';
import { formatEventDate } from '@/lib/ctf-schedule';

export const dynamic = 'force-dynamic';

type ArchiveHubProps = {
  searchParams: Promise<{ status?: string }>;
};

const statusLabels: Record<string, string> = {
  ONGOING: 'LIVE',
  SCHEDULED: 'UPCOMING',
  PAUSED: 'PAUSED',
  DRAFT: 'DRAFT',
  ENDED: 'ENDED',
};

export default async function ArchiveHubPage({ searchParams }: ArchiveHubProps) {
  const { status: filter = 'ALL' } = await searchParams;
  const seasons = await listCtfs({ visibleOnly: true });

  const visibleSeasons = seasons.filter((s) => s.status !== 'DRAFT' || s.isActive);
  const filtered = visibleSeasons.filter((season) => {
    if (filter === 'LIVE') return season.status === 'ONGOING';
    if (filter === 'UPCOMING') return season.status === 'SCHEDULED' || season.status === 'PAUSED';
    if (filter === 'ENDED') return season.status === 'ENDED';
    return true;
  });

  const filters = [
    { key: 'ALL', label: 'All' },
    { key: 'LIVE', label: 'Live' },
    { key: 'UPCOMING', label: 'Upcoming' },
    { key: 'ENDED', label: 'Ended' },
  ];

  return (
    <PageLayout>
      <main id="main-content" className="archive-main" tabIndex={-1}>
        <header className="archive-header">
          <div className="archive-title-block">
            <p className="archive-kicker">K.KNOCK ARCHIVE</p>
            <h1>
              Archive
              <span className="archive-count">{String(filtered.length).padStart(2, '0')}</span>
            </h1>
          </div>
          <nav className="archive-tabs" aria-label="대회 상태 필터">
            {filters.map((item) => (
              <Link
                key={item.key}
                href={item.key === 'ALL' ? '/archive' : `/archive?status=${item.key}`}
                className={filter === item.key ? 'archive-tab is-active' : 'archive-tab'}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </header>

        {filtered.length === 0 ? (
          <div className="archive-empty">
            <p>기록된 대회가 없습니다.</p>
          </div>
        ) : (
          <section className="archive-ledger" aria-label="역대 CTF 목록">
            <div className="archive-ledger-head" aria-hidden="true">
              <span>YEAR</span>
              <span>EVENT</span>
              <span>PERIOD</span>
              <span>FORMAT</span>
              <span>STATUS</span>
            </div>
            {filtered.map((season) => {
              const period = season.startTime && season.endTime
                ? `${formatEventDate(season.startTime)} — ${formatEventDate(season.endTime)}`
                : `${season.year}`;
              const isLive = season.status === 'ONGOING';
              return (
                <Link
                  key={season.id}
                  href={`/archive/${encodeURIComponent(season.id)}`}
                  className="archive-row"
                >
                  <span className="archive-row-year">{season.year}</span>
                  <span className="archive-row-title">
                    <strong>{season.name}</strong>
                    {season.description && <small>{season.description}</small>}
                  </span>
                  <span className="archive-row-period">{period}</span>
                  <span className="archive-row-meta">
                    {season.mode === 'TEAM' ? 'TEAM' : 'SOLO'} · {season._count.challenges} CHALLS
                  </span>
                  <span className={isLive ? 'archive-row-status is-live' : 'archive-row-status'}>
                    {statusLabels[season.status] ?? season.status}
                    <span className="archive-row-arrow" aria-hidden="true">↗</span>
                  </span>
                </Link>
              );
            })}
          </section>
        )}
      </main>
    </PageLayout>
  );
}
