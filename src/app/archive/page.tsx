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
  const featured = visibleSeasons.find((s) => s.isActive) ?? visibleSeasons[0] ?? null;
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

  const featuredMeta = featured ? (statusMeta[featured.status] ?? { label: featured.status, tone: 'ended' }) : null;
  const featuredPeriod = featured?.startTime && featured?.endTime
    ? `${formatEventDate(featured.startTime)} — ${formatEventDate(featured.endTime)}`
    : featured ? `${featured.year}년` : '';

  return (
    <PageLayout>
      <main id="main-content" className="archive-main" tabIndex={-1}>
        <header className="archive-header">
          <div>
            <p className="eyebrow">K.KNOCK / SECURITY ARCHIVE</p>
            <h1>CTF Events</h1>
            <p className="archive-subtitle">경기대학교 정보보안 동아리 K.knock의 역대 CTF 대회와 문제 아카이브입니다.</p>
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

        {filter === 'ALL' && featured && featuredMeta && (
          <section className="archive-spotlight" aria-label="현재 주요 CTF">
            <div className="archive-spotlight-bg" aria-hidden="true">{featured.year}</div>
            <div className="archive-spotlight-content">
              <div className="archive-card-top">
                <span className={`archive-badge is-${featuredMeta.tone}`}>
                  {featuredMeta.tone === 'live' && <i className="archive-live-dot" aria-hidden="true" />}
                  {featuredMeta.label}
                </span>
                <span className="archive-spotlight-tag">FEATURED SEASON</span>
              </div>
              <h2>{featured.name}</h2>
              <p>{featured.description || '경기대학교 정보보안 동아리 K.knock 공식 CTF 대회'}</p>
              <div className="archive-spotlight-stats">
                <span><strong>기간</strong> {featuredPeriod}</span>
                <span><strong>방식</strong> {featured.mode === 'TEAM' ? '팀전' : '개인전'}</span>
                <span><strong>문제</strong> {featured._count.challenges}개</span>
              </div>
              <div className="archive-spotlight-actions">
                {featured.isActive && (
                  <Link href="/challenges" className="button button-primary">대회 입장하기 →</Link>
                )}
                <Link href={`/archive/${encodeURIComponent(featured.id)}`} className="button button-ghost">
                  아카이브 열람
                </Link>
              </div>
            </div>
          </section>
        )}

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
                  <div className="archive-card-banner">
                    <span className="archive-banner-watermark" aria-hidden="true">{season.year}</span>
                    <div className="archive-card-top">
                      <span className={`archive-badge is-${meta.tone}`}>
                        {meta.tone === 'live' && <i className="archive-live-dot" aria-hidden="true" />}
                        {meta.label}
                      </span>
                      <span className="archive-year">{season.mode === 'TEAM' ? 'TEAM' : 'SOLO'}</span>
                    </div>
                  </div>
                  <div className="archive-card-inner">
                    <div className="archive-card-body">
                      <h2>{season.name}</h2>
                      <p>{season.description || '경기대학교 정보보안 동아리 K.knock CTF'}</p>
                    </div>
                    <div className="archive-card-meta">
                      <span>{period}</span>
                      <span className="archive-card-arrow">문제 {season._count.challenges}개 →</span>
                    </div>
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
