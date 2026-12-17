// Checked
import { unstable_cache } from 'next/cache';
import { getActiveCtfId, visibleChallengeWhere } from '@/lib/ctf-season';
import { calculateChallengePoints } from '@/lib/challenge-scoring';
import { prisma } from '@/lib/prisma';
import { Challenge } from '@/lib/platform-data';
import { resolveOwner } from '@/lib/ownership';

export type AdminChallenge = {
  id: string;
  title: string;
  summary: string;
  description: string;
  author: string;
  fileUrl: string;
  attachmentName: string;
  attachmentSize: number;
  deploymentName: string;
  deploymentSize: number;
  deploymentStatus: 'NONE' | 'QUEUED' | 'BUILDING' | 'READY' | 'FAILED';
  deploymentError: string;
  deploymentUpdatedAt?: string;
  categoryId: string;
  category: string;
  points: number;
  currentPoints: number;
  scoringMode: 'STATIC' | 'DYNAMIC' | 'LINEAR';
  minimumPoints: number;
  decaySolves: number;
  decrementPerSolve: number;
  flag: string;
  dynamicFlag: boolean;
  difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  tags: string[];
  prerequisiteIds: string[];
  instanceSlug: string;
  usesVm: boolean;
  usesCompose: boolean;
  instancePort?: number;
  connectionType: 'HTTP' | 'TCP';
  connectionUrl: string;
  visible: boolean;
  solves: number;
};

export async function getChallenges(userId?: string, targetCtfId?: string): Promise<Challenge[]> {
  try {
    const ctfId = targetCtfId ?? await getActiveCtfId();
    const owner = userId ? await resolveOwner(userId).catch(() => null) : null;
    const challengeQuery = prisma.challenge.findMany({
      where: { ctfId, ...visibleChallengeWhere },
      select: {
        id: true,
        title: true,
        summary: true,
        description: true,
        author: true,
        fileUrl: true,
        attachmentFile: { select: { originalName: true, blob: { select: { size: true } } } },
        categoryId: true,
        points: true,
        scoringMode: true,
        minimumPoints: true,
        decaySolves: true,
        decrementPerSolve: true,
        difficulty: true,
        tags: true,
        prerequisiteIds: true,
        instanceSlug: true,
        usesVm: true,
        deploymentStatus: true,
        connectionType: true,
        connectionUrl: true,
        _count: { select: { solves: { where: { user: { role: 'USER' } } } } },
      },
      orderBy: [{ category: { sortOrder: 'asc' } }, { points: 'asc' }, { title: 'asc' }],
    });

    // A previously solved prerequisite still counts after it is hidden.
    const [rows, solves] = await Promise.all([
      challengeQuery,
      owner ? prisma.solve.findMany({
        where: { ownerKey: owner.key, challenge: { ctfId } },
        select: { challengeId: true },
      }) : [],
    ]);
    const solvedIds = new Set(solves.map((solve) => solve.challengeId));
    const titleById = new Map(rows.map((r) => [r.id, r.title]));

    return rows.map((challenge) => {
      const missingIds = challenge.prerequisiteIds.filter((pid) => pid !== challenge.id && !solvedIds.has(pid));
      const locked = missingIds.length > 0;
      const requiredChallenges = missingIds.map((pid) => titleById.get(pid) ?? '선행 문제');
      return {
        id: challenge.id,
        title: challenge.title,
        summary: locked ? `선행 문제 해결 필요: ${requiredChallenges.join(', ')}` : challenge.summary,
        description: locked ? '' : challenge.description,
        author: challenge.author ?? undefined,
        fileUrl: locked ? undefined : challenge.fileUrl ?? undefined,
        attachmentName: locked ? undefined : challenge.attachmentFile?.originalName ?? undefined,
        categoryId: challenge.categoryId,
        points: calculateChallengePoints(challenge, challenge._count.solves),
        solves: challenge._count.solves,
        difficulty: challenge.difficulty,
        solved: solvedIds.has(challenge.id),
        locked,
        requiredChallenges: locked ? requiredChallenges : undefined,
        tags: challenge.tags,
        instanceSlug: locked ? undefined : challenge.instanceSlug ?? undefined,
        usesVm: locked ? false : challenge.usesVm && challenge.deploymentStatus === 'READY',
        connectionType: challenge.connectionType,
        connectionUrl: locked ? undefined : challenge.connectionUrl ?? undefined,
      };
    });
  } catch (error) {
    console.error('Unable to load challenges from PostgreSQL.', error);
    return [];
  }
}

export async function getAdminChallenges(targetCtfId?: string): Promise<AdminChallenge[]> {
  const ctfId = targetCtfId ?? await getActiveCtfId();
  const rows = await prisma.challenge.findMany({
    where: { ctfId },
    select: {
      id: true,
      title: true,
      summary: true,
      description: true,
      author: true,
      fileUrl: true,
      attachmentFile: { select: { originalName: true, blob: { select: { size: true } } } },
      deploymentFile: { select: { originalName: true, blob: { select: { size: true } } } },
      deploymentStatus: true,
      deploymentError: true,
      deploymentUpdatedAt: true,
      categoryId: true,
      points: true,
      scoringMode: true,
      minimumPoints: true,
      decaySolves: true,
      decrementPerSolve: true,
      flag: true,
      dynamicFlag: true,
      difficulty: true,
      tags: true,
      prerequisiteIds: true,
      instanceSlug: true,
      usesVm: true,
      usesCompose: true,
      instancePort: true,
      connectionType: true,
      connectionUrl: true,
      isVisible: true,
      category: { select: { name: true } },
      _count: { select: { solves: { where: { user: { role: 'USER' } } } } },
    },
    orderBy: [{ category: { sortOrder: 'asc' } }, { points: 'asc' }, { title: 'asc' }],
  });

  return rows.map((challenge) => ({
    id: challenge.id,
    title: challenge.title,
    summary: challenge.summary,
    description: challenge.description,
    author: challenge.author ?? '',
    fileUrl: challenge.fileUrl ?? '',
    attachmentName: challenge.attachmentFile?.originalName ?? '',
    attachmentSize: Number(challenge.attachmentFile?.blob.size ?? 0),
    deploymentName: challenge.deploymentFile?.originalName ?? '',
    deploymentSize: Number(challenge.deploymentFile?.blob.size ?? 0),
    deploymentStatus: challenge.deploymentStatus,
    deploymentError: challenge.deploymentError ?? '',
    deploymentUpdatedAt: challenge.deploymentUpdatedAt?.toISOString(),
    categoryId: challenge.categoryId,
    category: challenge.category.name,
    points: challenge.points,
    currentPoints: calculateChallengePoints(challenge, challenge._count.solves),
    scoringMode: challenge.scoringMode,
    minimumPoints: challenge.minimumPoints,
    decaySolves: challenge.decaySolves,
    decrementPerSolve: challenge.decrementPerSolve,
    flag: challenge.flag ?? '',
    dynamicFlag: challenge.dynamicFlag,
    difficulty: challenge.difficulty,
    tags: challenge.tags,
    prerequisiteIds: challenge.prerequisiteIds,
    instanceSlug: challenge.instanceSlug ?? '',
    usesVm: challenge.usesVm,
    usesCompose: challenge.usesCompose,
    instancePort: challenge.instancePort ?? undefined,
    connectionType: challenge.connectionType,
    connectionUrl: challenge.connectionUrl ?? '',
    visible: challenge.isVisible,
    solves: challenge._count.solves,
  }));
}

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  name: string;
  profileUrl: string;
  avatarUrl?: string;
  score: number;
  solved: number;
};

export type ScoreHistoryEvent = {
  userId: string;
  name: string;
  points: number;
  solvedAt: Date;
};

export async function fetchLeaderboardForCtf(targetCtfId?: string): Promise<LeaderboardEntry[]> {
  const ctfId = targetCtfId ?? await getActiveCtfId();
  const ctf = await prisma.cTF.findUnique({ where: { id: ctfId }, select: { mode: true } });
  if (ctf?.mode === 'TEAM') {
    const scores = await prisma.solve.groupBy({
      by: ['ownerKey'],
      where: { challenge: { ctfId }, teamId: { not: null }, user: { role: 'USER' } },
      _sum: { points: true }, _count: { id: true }, _max: { solvedAt: true },
      orderBy: [{ _sum: { points: 'desc' } }, { _max: { solvedAt: 'asc' } }], take: 100,
    });
    const teamIds = scores.map((score) => score.ownerKey.replace(/^team:/, ''));
    const teams = await prisma.team.findMany({
      where: { id: { in: teamIds } },
      select: {
        id: true,
        name: true,
        members: {
          orderBy: [{ isLeader: 'desc' }, { joinedAt: 'asc' }],
          take: 1,
          select: { userId: true },
        },
      },
    });
    const leaderIds = teams
      .map((team) => team.members[0]?.userId)
      .filter((id): id is string => Boolean(id));
    const leaderAvatars = leaderIds.length
      ? await prisma.user.findMany({
          where: { id: { in: leaderIds }, avatarFileId: { not: null } },
          select: { id: true, updatedAt: true },
        })
      : [];
    const leaderAvatarMap = new Map(leaderAvatars.map((u) => [u.id, u.updatedAt.getTime()]));
    const teamMap = new Map(teams.map((team) => [team.id, team]));
    return scores.map((score, index) => {
      const teamId = score.ownerKey.replace(/^team:/, '');
      const team = teamMap.get(teamId);
      const leaderId = team?.members[0]?.userId;
      const avatarVersion = leaderId ? leaderAvatarMap.get(leaderId) : undefined;
      return {
        rank: index + 1,
        userId: score.ownerKey,
        name: team?.name ?? 'unknown',
        profileUrl: `/teams/${teamId}`,
        avatarUrl: leaderId && avatarVersion !== undefined
          ? `/api/users/${leaderId}/avatar?v=${avatarVersion}`
          : undefined,
        score: score._sum.points ?? 0,
        solved: score._count.id,
      };
    });
  }
  const scores = await prisma.solve.groupBy({
    by: ['userId'],
    where: {
      challenge: { ctfId },
      user: { role: 'USER' },
    },
    _sum: { points: true },
    _count: { id: true },
    _max: { solvedAt: true },
    orderBy: [{ _sum: { points: 'desc' } }, { _max: { solvedAt: 'asc' } }],
    take: 100,
  });
  const userIds = scores.map((score) => score.userId);
  const [users, avatarUsers] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, username: true },
    }),
    prisma.user.findMany({
      where: { id: { in: userIds }, avatarFileId: { not: null } },
      select: { id: true, updatedAt: true },
    }),
  ]);
  const userMap = new Map(users.map((user) => [user.id, user]));
  const avatarMap = new Map(avatarUsers.map((user) => [user.id, user.updatedAt.getTime()]));

  return scores.map((score, index) => {
    const user = userMap.get(score.userId);
    return {
      rank: index + 1,
      userId: score.userId,
      name: user?.username ?? 'unknown',
      profileUrl: user ? `/users/${encodeURIComponent(user.username)}` : `/users/${score.userId}`,
      avatarUrl: avatarMap.has(score.userId)
        ? `/api/users/${score.userId}/avatar?v=${avatarMap.get(score.userId)}`
        : undefined,
      score: score._sum.points ?? 0,
      solved: score._count.id,
    };
  });
}

export const getLeaderboard = unstable_cache(
  () => fetchLeaderboardForCtf(),
  ['kctf-leaderboard-active'],
  { revalidate: 8, tags: ['scoreboard'] },
);

export const SCOREBOARD_HISTORY_LIMIT = 10;

export async function fetchScoreHistory(userIds: string[]): Promise<ScoreHistoryEvent[]> {
  if (!userIds.length) return [];
  const ctfId = await getActiveCtfId();
  if (userIds[0]?.startsWith('team:')) {
    const solves = await prisma.solve.findMany({
      where: { ownerKey: { in: userIds }, challenge: { ctfId } },
      select: { ownerKey: true, points: true, solvedAt: true, team: { select: { name: true } } },
      orderBy: { solvedAt: 'asc' },
    });
    return solves.map((solve) => ({ userId: solve.ownerKey, name: solve.team?.name ?? 'unknown', points: solve.points, solvedAt: solve.solvedAt }));
  }
  const solves = await prisma.solve.findMany({
    where: { userId: { in: userIds }, challenge: { ctfId } },
    select: { userId: true, points: true, solvedAt: true, user: { select: { username: true } } },
    orderBy: { solvedAt: 'asc' },
  });
  return solves.map((solve) => ({
    userId: solve.userId,
    name: solve.user.username,
    points: solve.points,
    solvedAt: solve.solvedAt,
  }));
}

export const getScoreHistory = unstable_cache(
  fetchScoreHistory,
  ['kctf-score-history-active'],
  { revalidate: 8, tags: ['scoreboard'] },
);
