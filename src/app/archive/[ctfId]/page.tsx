// Checked
import Link from 'next/link';
import { notFound } from 'next/navigation';
import PageLayout from '@/components/PageLayout';
import { prisma } from '@/lib/prisma';
import { fetchLeaderboardForCtf, getChallenges } from '@/lib/challenges';
import { getCategories } from '@/lib/categories';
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
  if (!ctf || ctf.status === 'DRAFT' || ctf.status === 'SCHEDULED') notFound();

  const [challenges, leaderboard, categories] = await Promise.all([
    getChallenges(undefined, ctf.id),
    fetchLeaderboardForCtf(ctf.id),
    getCategories({ ctfId: ctf.id, fallback: false }),
  ]);
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

  const period = ctf.startTime && ctf.endTime
    ? `${formatEventDate(ctf.startTime)} — ${formatEventDate(ctf.endTime)}`
    : `${ctf.year}`;

  return (
    <PageLayout>
      <main id="main-content" className="archive-main" tabIndex={-1}>
        <div className="archive-breadcrumb">
          <Link href="/archive">← Archive</Link>
          {ctf.isActive && <Link href="/challenges" className="archive-enter-link">대회 입장 ↗</Link>}
        </div>

        <header className="archive-header">
          <div className="archive-title-block">
            <p className="archive-kicker">
              {ctf.year} · {ctf.mode === 'TEAM' ? 'TEAM' : 'SOLO'} · {period}
            </p>
            <h1>{ctf.name}</h1>
            {ctf.description && <p className="archive-desc">{ctf.description}</p>}
          </div>
          <nav className="archive-tabs" aria-label="아카이브 탭">
            <Link
              href={`/archive/${encodeURIComponent(ctf.id)}?tab=challenges`}
              className={tab !== 'scoreboard' ? 'archive-tab is-active' : 'archive-tab'}
            >
              Challenges ({challenges.length})
            </Link>
            <Link
              href={`/archive/${encodeURIComponent(ctf.id)}?tab=scoreboard`}
              className={tab === 'scoreboard' ? 'archive-tab is-active' : 'archive-tab'}
            >
              Scoreboard ({leaderboard.length})
            </Link>
          </nav>
        </header>

        {tab === 'scoreboard' ? (
          leaderboard.length === 0 ? (
            <div className="archive-empty"><p>스코어보드가 비어 있습니다.</p></div>
          ) : (
            <section className="archive-ledger" aria-label="최종 스코어보드">
              <div className="archive-ledger-head is-score" aria-hidden="true">
                <span>RANK</span>
                <span>PLAYER</span>
                <span>SOLVES</span>
                <span>SCORE</span>
              </div>
              {leaderboard.map((entry) => (
                <div key={entry.userId} className="archive-row is-score">
                  <span className="archive-row-year">#{String(entry.rank).padStart(2, '0')}</span>
                  <span className="archive-row-title"><strong>{entry.name}</strong></span>
                  <span className="archive-row-meta">{entry.solved} solves</span>
                  <span className="archive-row-status is-live">{entry.score} pts</span>
                </div>
              ))}
            </section>
          )
        ) : challenges.length === 0 ? (
          <div className="archive-empty"><p>공개된 문제가 없습니다.</p></div>
        ) : (
          <section className="archive-ledger" aria-label="문제 목록">
            <div className="archive-ledger-head is-challs" aria-hidden="true">
              <span>CATEGORY</span>
              <span>CHALLENGE</span>
              <span>DIFFICULTY</span>
              <span>SOLVES</span>
              <span>POINTS</span>
            </div>
            {challenges.map((challenge) => (
              <div key={challenge.id} className="archive-row is-challs">
                <span className="archive-row-year">{categoryNames.get(challenge.categoryId)}</span>
                <span className="archive-row-title">
                  <strong>{challenge.title}</strong>
                  {challenge.summary && <small>{challenge.summary}</small>}
                </span>
                <span className="archive-row-meta">{challenge.difficulty}</span>
                <span className="archive-row-meta">{challenge.solves}</span>
                <span className="archive-row-status">{challenge.points} pts</span>
              </div>
            ))}
          </section>
        )}
      </main>
    </PageLayout>
  );
}
