import Link from 'next/link';
import PageLayout from '@/components/PageLayout';
import { listCtfs } from '@/lib/ctf-season';
import { formatEventDate } from '@/lib/ctf-schedule';

export const dynamic = 'force-dynamic';

type ArchiveHubProps = {
  searchParams: Promise<{ status?: string }>;
};

const statusMeta: Record<string, { label: string; tone: string }> = {
  ONGOING: { label: 'LIVE', tone: 'live' },
  SCHEDULED: { label: 'UPCOMING', tone: 'upcoming' },
  PAUSED: { label: 'PAUSED', tone: 'upcoming' },
  DRAFT: { label: 'DRAFT', tone: 'ended' },
  ENDED: { label: 'ENDED', tone: 'ended' },
};

export default async function ArchiveHubPage({ searchParams }: ArchiveHubProps) {
  const { status: filter = 'ALL' } = await searchParams;
  const seasons = await listCtfs();

  const visibleSeasons = seasons.filter((s) => s.status !== 'DRAFT' || s.isActive);
  const filtered = visibleSeasons.filter((season) => {
    if (filter === 'LIVE') return season.status === 'ONGOING';
    if (filter === 'UPCOMING') return season.status === 'SCHEDULED' || season.status === 'PAUSED';
    if (filter === 'ENDED') return season.status === 'ENDED';
    return true;
  });

  const filters = [
    { key: 'ALL', label: '전체' },
    { key: 'LIVE', label: '진행 중' },
    { key: 'UPCOMING', label: '예정' },
    { key: 'ENDED', label: '종료' },
  ];

  return (
    <PageLayout>
      <main id="main-content" className="archive-main" tabIndex={-1}>
        <header className="archive-header">
          <div>
            <p className="eyebrow">K.KNOCK / CTF ARCHIVE</p>
            <h1>CTF Events</h1>
            <p className="archive-subtitle">경기대학교 K.knock에서 개최한 역대 CTF 대회와 아카이브를 한눈에 확인하세요.</p>
          </div>
          <nav className="archive-filter-bar" aria-label="대회 상태 필터">
            {filters.map((item) => (
              <Link
                key={item.key}
                href={item.key === 'ALL' ? '/archive' : `/archive?status=${item.key}`}
                className={filter === item.key ? 'archive-filter-pill is-active' : 'archive-filter-pill'}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </header>

        {filtered.length === 0 ? (
          <div className="archive-empty">
            <p>해당 조건의 CTF 대회가 없습니다.</p>
          </div>
        ) : (
          <section className="archive-card-grid" aria-label="CTF 대회 목록">
            {filtered.map((season) => {
              const meta = statusMeta[season.status] ?? { label: season.status, tone: 'ended' };
              const period = season.startTime && season.endTime
                ? `${formatEventDate(season.startTime)} — ${formatEventDate(season.endTime)}`
                : `${season.year}년`;
              return (
                <Link key={season.id} href={`/archive/${encodeURIComponent(season.id)}`} className="archive-card">
                  <div className="archive-card-top">
                    <span className={`archive-badge is-${meta.tone}`}>{meta.label}</span>
                    <span className="archive-year">{season.year}</span>
                  </div>
                  <div className="archive-card-body">
                    <h2>{season.name}</h2>
                    <p>{season.description || '경기대학교 정보보안 동아리 K.knock CTF'}</p>
                  </div>
                  <div className="archive-card-meta">
                    <span>{period}</span>
                    <span>{season.mode === 'TEAM' ? '팀전' : '개인전'} · 문제 {season._count.challenges}개</span>
                  </div>
                </Link>
              );
            })}
          </section>
        )}
      </main>
    </PageLayout>
  );
}
