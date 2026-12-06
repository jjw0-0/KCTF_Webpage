// Checked
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { formatActor, recordServerLog } from '@/lib/admin-logs';
import { getActiveCtfId, getCategories } from '@/lib/categories';
import { prisma } from '@/lib/prisma';

const categoryPatchSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(40),
  shortName: z.string().trim().min(1).max(10),
  description: z.string().trim().max(240),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  order: z.number().int().min(1).max(100),
  visible: z.boolean(),
});

const categoriesSchema = z.object({
  categories: z.array(categoryPatchSchema).min(1).max(30),
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(40),
  slug: z.string().trim().max(40).optional(),
});

function slugify(value: string) {
  return value.toLowerCase().trim()
    .replace(/[^a-z0-9가-힣]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'category';
}

export async function GET() {
  const categories = await getCategories();
  return NextResponse.json({ categories }, {
    headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' },
  });
}

export async function POST(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '카테고리 이름을 확인해 주세요.' }, { status: 400 });

  const baseSlug = slugify(parsed.data.slug || parsed.data.name);
  const existing = await prisma.category.findMany({
    where: { ctfId: (await getActiveCtfId()), slug: { startsWith: baseSlug } },
    select: { slug: true },
  });
  const used = new Set(existing.map((item) => item.slug));
  let slug = baseSlug;
  let suffix = 2;
  while (used.has(slug)) slug = `${baseSlug}-${suffix++}`;

  const aggregate = await prisma.category.aggregate({
    where: { ctfId: (await getActiveCtfId()) },
    _max: { sortOrder: true },
  });
  const created = await prisma.category.create({
    data: {
      ctfId: (await getActiveCtfId()),
      name: parsed.data.name,
      slug,
      shortName: parsed.data.name.slice(0, 10).toUpperCase(),
      description: '새로운 공격 표면을 위한 카테고리입니다.',
      accentColor: '#4de0a7',
      sortOrder: (aggregate._max.sortOrder ?? 0) + 1,
    },
  });

  const actor = formatActor(admin);
  recordServerLog({
    level: 'INFO',
    source: 'ADMIN',
    action: 'ADMIN_CATEGORY_CREATE',
    actor,
    actorId: admin.id,
    request,
    statusCode: 201,
    message: `관리자 카테고리 추가: ${actor} → [${created.name}]`,
    params: {
      categoryId: created.id,
      name: created.name,
      slug: created.slug,
      shortName: created.shortName,
    },
  });

  revalidatePath('/');
  revalidatePath('/challenges');
  return NextResponse.json({ categories: await getCategories({ fallback: false }) }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });

  const parsed = categoriesSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '카테고리 데이터 형식이 올바르지 않습니다.' }, { status: 400 });

  const ids = new Set(parsed.data.categories.map((category) => category.id));
  if (ids.size !== parsed.data.categories.length) {
    return NextResponse.json({ error: '중복된 카테고리 ID가 있습니다.' }, { status: 400 });
  }

  const activeCtfId = await getActiveCtfId();
  await prisma.$transaction(parsed.data.categories.map((category, index) => prisma.category.update({
    where: { id: category.id, ctfId: activeCtfId },
    data: {
      name: category.name,
      shortName: category.shortName,
      description: category.description,
      accentColor: category.color,
      sortOrder: index + 1,
      isVisible: category.visible,
    },
  })));

  const actor = formatActor(admin);
  recordServerLog({
    level: 'INFO',
    source: 'ADMIN',
    action: 'ADMIN_CATEGORY_UPDATE',
    actor,
    actorId: admin.id,
    request,
    statusCode: 200,
    message: `관리자 카테고리 설정 일괄 저장: ${actor} (${parsed.data.categories.length}개 카테고리)`,
    params: {
      categories: parsed.data.categories.map((c) => ({
        id: c.id,
        name: c.name,
        shortName: c.shortName,
        visible: c.visible,
      })),
    },
  });

  revalidatePath('/');
  revalidatePath('/challenges');
  return NextResponse.json({ categories: await getCategories({ fallback: false }) });
}
