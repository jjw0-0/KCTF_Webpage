// Checked
import PageLayout from '@/components/PageLayout';
import { getLeaderboard, getScoreHistory, SCOREBOARD_HISTORY_LIMIT } from '@/lib/challenges';
import ScoreboardLive from './ScoreboardLive';

export const dynamic = 'force-dynamic';

export default async function ScoreboardPage() {
  const leaderboard = await getLeaderboard();
  const history = await getScoreHistory(
    leaderboard.slice(0, SCOREBOARD_HISTORY_LIMIT).map((player) => player.userId),
  );

  return (
    <PageLayout>
      <main id="main-content" className="scoreboard-main" tabIndex={-1}>
        <header className="scoreboard-heading">
          <h1>Scoreboard</h1>
        </header>
        <ScoreboardLive initialLeaderboard={leaderboard} initialHistory={history} />
      </main>
    </PageLayout>
  );
}
