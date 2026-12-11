// Checked
import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { formatActor, recordServerLog } from '@/lib/admin-logs';
import { getActiveCtfId, getCategories } from '@/lib/categories';
import { defaultCategories } from '@/lib/platform-data';
import { prisma } from '@/lib/prisma';

export async function POST(request: Request) {
  const admin = await getCurrentAdminUser();
  if (!admin) {
    return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  }

  const activeCtfId = await getActiveCtfId();
  await prisma.$transaction([
    ...defaultCategories.map((category) => prisma.category.upsert({
      where: { ctfId_legacySlug: { ctfId: activeCtfId, legacySlug: category.key } },
      create: {
        ctfId: activeCtfId,
        name: category.name,
        legacySlug: category.key,
        description: category.description,
        accentColor: category.color,
        sortOrder: category.order,
        isVisible: category.visible,
      },
      update: {
        name: category.name,
        description: category.description,
        accentColor: category.color,
        sortOrder: category.order,
        isVisible: category.visible,
      },
    })),
    prisma.category.deleteMany({
      where: {
        ctfId: activeCtfId,
        OR: [
          { legacySlug: null },
          { legacySlug: { notIn: defaultCategories.map((category) => category.key) } },
        ],
        challenges: { none: {} },
      },
    }),
  ]);

  const actor = formatActor(admin);
  recordServerLog({
    level: 'WARN',
    source: 'ADMIN',
    action: 'ADMIN_CATEGORY_RESET',
    actor,
    actorId: admin.id,
    request,
    statusCode: 200,
    message: `관리자 카테고리 기본값 초기화: ${actor}`,
  });

  revalidatePath('/');
  revalidatePath('/challenges');
  return NextResponse.json({ categories: await getCategories({ fallback: false }) });
}
