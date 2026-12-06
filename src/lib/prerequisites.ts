// Checked
import { prisma } from '@/lib/prisma';

export async function hasSolvedAllPrerequisites(prerequisiteIds: string[], ownerKey: string): Promise<boolean> {
  if (!prerequisiteIds.length) return true;
  const uniqueIds = [...new Set(prerequisiteIds)];
  const solvedCount = await prisma.solve.count({
    where: {
      ownerKey,
      challengeId: { in: uniqueIds },
    },
  });
  return solvedCount >= uniqueIds.length;
}
