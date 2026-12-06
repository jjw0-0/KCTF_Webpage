import Link from 'next/link';
import PageLayout from '@/components/PageLayout';
import { listCtfs } from '@/lib/ctf-season';
import { fetchLeaderboardForCtf, getChallenges } from '@/lib/challenges';

export const dynamic = 'force-dynamic';

type ArchivePageProps = {
  searchParams: Promise<{ ctf?: string }>;
};

export default async function ArchivePage({ searchParams }: ArchivePageProps) {
  const { ctf: requestedId } = await searchParams;
  const seasons = await listCtfs();
  const selected = seasons.find((s) => s.id === requestedId) ?? seasons[0] ?? null;

  const [leaderboard, challenges] = selected
    ? await Promise.all([
        fetchLeaderboardForCtf(selected.id),
        getChallenges(undefined, selected.id),
      ])
    : [[], []];

  return (
    <PageLayout>
      <main id="main-content" className="scoreboard-main" tabIndex={-1}>
        <section className="scoreboard-heading">
          <div>
            <p className="eyebrow">KCTF / ARCHIVE</p>
            <h1>역대 CTF 아카이브</h1>
            <p>연도별 대회 기록과 문제 목록, 최종 스코어보드를 확인할 수 있습니다.</p>
          </div>
          {seasons.length > 0 && (
            <nav aria-label="CTF 시즌 선택" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {seasons.map((season) => (
                <Link
                  key={season.id}
                  href={`/archive?ctf=${encodeURIComponent(season.id)}`}
                  className={selected?.id === season.id ? 'button button-primary' : 'button button-ghost'}
                >
                  {season.name}{season.isActive ? ' (현재)' : ''}
                </Link>
              ))}
            </nav>
          )}
        </section>

        {!selected ? (
          <p className="admin-empty-state">등록된 CTF 시즌이 없습니다.</p>
        ) : (
          <div style={{ display: 'grid', gap: 28, marginTop: 24 }}>
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h3>{selected.name} — 스코어보드</h3>
                  <p>{selected.year}년 · {selected.mode === 'TEAM' ? '팀전' : '개인전'} · 상위 {leaderboard.length}명</p>
                </div>
              </div>
              {leaderboard.length === 0 ? (
                <p className="admin-empty-state" style={{ padding: 24 }}>스코어보드가 비어 있습니다.</p>
              ) : (
                <div className="participant-list" role="list">
                  {leaderboard.slice(0, 20).map((entry) => (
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

            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <h3>{selected.name} — 문제 목록</h3>
                  <p>총 {challenges.length}개 문제</p>
                </div>
              </div>
              {challenges.length === 0 ? (
                <p className="admin-empty-state" style={{ padding: 24 }}>공개된 문제가 없습니다.</p>
              ) : (
                <div className="participant-list" role="list">
                  {challenges.map((challenge) => (
                    <article key={challenge.id} role="listitem">
                      <div className="participant-identity">
                        <strong>{challenge.title}</strong>
                        <small>{challenge.category.toUpperCase()} · {challenge.points} pts · {challenge.solves} solves</small>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </PageLayout>
  );
}
