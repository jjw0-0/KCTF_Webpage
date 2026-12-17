import { NextResponse } from 'next/server';
import { fetchLeaderboardForCtf, fetchScoreHistory, SCOREBOARD_HISTORY_LIMIT } from '@/lib/challenges';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const leaderboard = await fetchLeaderboardForCtf();
    const history = await fetchScoreHistory(
      leaderboard.slice(0, SCOREBOARD_HISTORY_LIMIT).map((player) => player.userId),
    );
    return NextResponse.json(
      { leaderboard, history },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('Scoreboard snapshot fetch failed.', error);
    return NextResponse.json(
      { error: '점수판을 불러오지 못했습니다.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
