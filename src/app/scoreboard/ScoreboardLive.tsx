'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import ScoreHistoryChart from '@/components/ScoreHistoryChart';
import type { LeaderboardEntry, ScoreHistoryEvent } from '@/lib/challenges';

const POLL_INTERVAL_MS = 1000;
const pointFormatter = new Intl.NumberFormat('ko-KR');

type SerializedScoreHistoryEvent = Omit<ScoreHistoryEvent, 'solvedAt'> & { solvedAt: string };
type ScoreboardResponse = {
  leaderboard: LeaderboardEntry[];
  history: SerializedScoreHistoryEvent[];
};

export default function ScoreboardLive({
  initialLeaderboard,
  initialHistory,
}: {
  initialLeaderboard: LeaderboardEntry[];
  initialHistory: ScoreHistoryEvent[];
}) {
  const [leaderboard, setLeaderboard] = useState(initialLeaderboard);
  const [history, setHistory] = useState(initialHistory);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch('/api/scoreboard', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json() as Partial<ScoreboardResponse>;
        if (cancelled || !Array.isArray(data.leaderboard) || !Array.isArray(data.history)) return;
        setLeaderboard(data.leaderboard);
        setHistory(data.history.map((event) => ({
          ...event,
          solvedAt: new Date(event.solvedAt),
        })));
      } catch {
        // 네트워크 오류가 발생하면 마지막으로 받은 점수판을 유지합니다.
      } finally {
        inFlight = false;
      }
    };

    const timer = setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <>
      <ScoreHistoryChart leaderboard={leaderboard} history={history} />
      <section className="score-table-wrap" aria-label="참가자 순위">
        <table className="score-table">
          <thead><tr><th>순위</th><th>플레이어</th><th>점수</th></tr></thead>
          <tbody>
          {leaderboard.map((player) => (
            <tr className={player.rank <= 3 ? 'is-top-three' : ''} key={player.userId}>
              <td>#{String(player.rank).padStart(2, '0')}</td>
              <th scope="row">
                <Link href={player.profileUrl} className="scoreboard-player">
                  <div className="scoreboard-avatar" aria-hidden="true">
                    {player.avatarUrl ? (
                      <Image src={player.avatarUrl} alt="" width={40} height={40} unoptimized />
                    ) : (
                      player.name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <span>{player.name}</span>
                </Link>
              </th>
              <td>{pointFormatter.format(player.score)}</td>
            </tr>
          ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
