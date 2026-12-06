import Link from 'next/link';
import { notFound } from 'next/navigation';
import PageLayout from '@/components/PageLayout';
import { prisma } from '@/lib/prisma';
import { fetchLeaderboardForCtf, getChallenges } from '@/lib/challenges';
import { formatEventDate } from '@/lib/ctf-schedule';

export const dynamic = 'force-dynamic';

type ArchiveDetailProps = {
  params: Promise<{ ctfId: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export default async function ArchiveDetailPage({ params, searchParams }: ArchiveDetailProps) {
  const { ctfId } = await params;
  const { tab = 'challenges' } = await searchParams;

  const ctf = await prisma.cTF.findUnique({
    where: { id: ctfId },
    select: {
      id: true,
      name: true,
      year: true,
      isActive: true,
      description: true,
      mode: true,
      status: true,
      startTime: true,
      endTime: true,
    },
  });
  if (!ctf) notFound();

  const [challenges, leaderboard] = await Promise.all([
    getChallenges(undefined, ctf.id),
    fetchLeaderboardForCtf(ctf.id),
  ]);

  const period = ctf.startTime && ctf.endTime
    ? `${formatEventDate(ctf.startTime)} — ${formatEventDate(ctf.endTime)}`
    : `${ctf.year}년`;

  return (
    <PageLayout>
      <main id="main-content" className="archive-main" tabIndex={-1}>
        <div className="archive-breadcrumb">
          <Link href="/archive">← 모든 CTF 보기</Link>
          {ctf.isActive && <Link href="/challenges" className="button button-primary">현재 대회 참여하기</Link>}
        </div>

        <header className="archive-detail-hero">
          <p className="eyebrow">{ctf.year} · {ctf.mode === 'TEAM' ? 'TEAM' : 'INDIVIDUAL'} · {ctf.status}</p>
          <h1>{ctf.name}</h1>
          <p className="archive-subtitle">{ctf.description || '경기대학교 정보보안 동아리 K.knock CTF'}</p>
          <div className="archive-detail-stats">
            <span>기간: {period}</span>
            <span>문제 {challenges.length}개</span>
            <span>참가 기록 {leaderboard.length}명</span>
          </div>
          <nav className="archive-filter-bar" aria-label="아카이브 탭" style={{ marginTop: 18 }}>
            <Link
              href={`/archive/${encodeURIComponent(ctf.id)}?tab=challenges`}
              className={tab !== 'scoreboard' ? 'archive-filter-pill is-active' : 'archive-filter-pill'}
            >
              문제 ({challenges.length})
            </Link>
            <Link
              href={`/archive/${encodeURIComponent(ctf.id)}?tab=scoreboard`}
              className={tab === 'scoreboard' ? 'archive-filter-pill is-active' : 'archive-filter-pill'}
            >
              스코어보드 ({leaderboard.length})
            </Link>
          </nav>
        </header>

        {tab === 'scoreboard' ? (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div><h3>최종 스코어보드</h3><p>{ctf.name} 순위 기록</p></div>
            </div>
            {leaderboard.length === 0 ? (
              <p className="admin-empty-state" style={{ padding: 28 }}>스코어보드가 비어 있습니다.</p>
            ) : (
              <div className="participant-list" role="list">
                {leaderboard.map((entry) => (
                  <article key={entry.userId} role="listitem">
                    <div className="participant-identity">
                      <strong>#{entry.rank} · {entry.name}</strong>
                      <small>{entry.score} pts · {entry.solved} solves</small>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : challenges.length === 0 ? (
          <div className="archive-empty"><p>공개된 문제가 없습니다.</p></div>
        ) : (
          <section className="archive-card-grid" aria-label="문제 목록">
            {challenges.map((challenge) => (
              <article key={challenge.id} className="archive-card archive-challenge-card">
                <div className="archive-card-top">
                  <span className="archive-badge is-upcoming">{challenge.category.toUpperCase()}</span>
                  <span className="archive-year">{challenge.points} pts</span>
                </div>
                <div className="archive-card-body">
                  <h2>{challenge.title}</h2>
                  <p>{challenge.summary || '문제 설명이 없습니다.'}</p>
                </div>
                <div className="archive-card-meta">
                  <span>{challenge.difficulty}</span>
                  <span>{challenge.solves} solves</span>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
    </PageLayout>
  );
}
