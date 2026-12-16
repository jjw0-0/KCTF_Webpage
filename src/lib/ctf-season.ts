// Checked
import { prisma } from '@/lib/prisma';

const FALLBACK_CTF_ID = 'kctf-2026';

let cachedActiveCtfId: string | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10_000;

export function invalidateActiveCtfCache() {
  cachedActiveCtfId = null;
  cachedAt = 0;
}

export async function getActiveCtfId(): Promise<string> {
  if (cachedActiveCtfId && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedActiveCtfId;
  }
  const active = await prisma.cTF.findFirst({
    where: { isActive: true },
    orderBy: [{ year: 'desc' }, { createdAt: 'desc' }],
    select: { id: true },
  });
  if (active) {
    cachedActiveCtfId = active.id;
    cachedAt = Date.now();
    return active.id;
  }
  const latest = await prisma.cTF.findFirst({
    orderBy: [{ year: 'desc' }, { createdAt: 'desc' }],
    select: { id: true },
  });
  const id = latest?.id ?? FALLBACK_CTF_ID;
  cachedActiveCtfId = id;
  cachedAt = Date.now();
  return id;
}

export const visibleChallengeWhere = { isVisible: true, category: { isVisible: true } };

export async function listCtfs({ visibleOnly = false } = {}) {
  return prisma.cTF.findMany({
    orderBy: [{ year: 'desc' }, { createdAt: 'desc' }],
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
      createdAt: true,
      _count: {
        select: {
          challenges: visibleOnly ? { where: visibleChallengeWhere } : true,
          categories: true,
          teams: true,
        },
      },
    },
  });
}
