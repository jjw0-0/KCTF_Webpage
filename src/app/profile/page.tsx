// Checked
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import PageLayout from '@/components/PageLayout';
import { MAX_AVATAR_BYTES } from '@/lib/uploads';
import ProfileAvatar from '@/components/ProfileAvatar';
import ProfileNickname from '@/components/ProfileNickname';
import { getActiveCtfId, visibleChallengeWhere } from '@/lib/ctf-season';
import { getLeaderboard } from '@/lib/challenges';
import { prisma } from '@/lib/prisma';
import { resolveOwner } from '@/lib/ownership';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) redirect('/login?callbackUrl=/profile');
  if (session.user.registrationStatus !== 'APPROVED') redirect('/registration-status');
  const owner = await resolveOwner(session.user.id);

  const ctfId = await getActiveCtfId();
  const visibleChallenges = { ctfId, ...visibleChallengeWhere };
  const [solves, totals, challengeCount, leaderboard, user] = await Promise.all([
    prisma.solve.findMany({
      where: { ownerKey: owner.key, challenge: visibleChallenges },
      select: {
        id: true, points: true, solvedAt: true,
        challenge: { select: { title: true, category: { select: { name: true } } } },
      },
      orderBy: { solvedAt: 'desc' },
    }),
    prisma.solve.aggregate({ where: { ownerKey: owner.key, challenge: { ctfId } }, _sum: { points: true } }),
    prisma.challenge.count({ where: visibleChallenges }),
    getLeaderboard(),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { avatarFileId: true, realName: true, studentId: true } }),
  ]);
  const score = totals._sum.points ?? 0;
  const leaderboardId = owner.teamId ? owner.key : session.user.id;
  const rank = leaderboard.find((entry) => entry.userId === leaderboardId)?.rank;
  const initials = session.user.username.slice(0, 2).toUpperCase();
  const dateFormatter = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <PageLayout>
      <main id="main-content" className="profile-main" tabIndex={-1}>
        <section className="profile-card" aria-labelledby="profile-title">
          <ProfileAvatar avatarData={user?.avatarFileId ? `/api/files/${user.avatarFileId}` : undefined} maxBytes={MAX_AVATAR_BYTES} initials={initials} />
          <div className="profile-identity">
            <ProfileNickname initialUsername={session.user.username} realName={user?.realName ?? undefined} />
            <p>{user?.studentId ?? session.user.email}</p>
            {owner.teamId && <p><Link href={`/teams/${owner.teamId}`}>{owner.label}</Link></p>}
          </div>
          <dl className="profile-record" aria-label="참가 기록">
            <div><dt>순위</dt><dd>{rank ? `#${rank}` : '—'}</dd></div>
            <div><dt>점수</dt><dd>{score}<span> PTS</span></dd></div>
            <div><dt>해결</dt><dd>{solves.length}<span> / {challengeCount}</span></dd></div>
          </dl>
        </section>
        <section className="recent-solves">
          <div><h2>해결한 문제</h2></div>
          {solves.length ? solves.map((solve) => (
            <article key={solve.id}>
              <div><strong>{solve.challenge.title}</strong><small>{solve.challenge.category.name}</small></div>
              <b>+{solve.points}</b>
              <time dateTime={solve.solvedAt.toISOString()}>{dateFormatter.format(solve.solvedAt)}</time>
            </article>
          )) : <div className="profile-empty"><p>아직 해결한 문제가 없습니다.</p></div>}
        </section>
      </main>
    </PageLayout>
  );
}
