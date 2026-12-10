// Checked
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { formatActor, recordServerLog } from '@/lib/admin-logs';
import { getActiveCtfId, getCategories } from '@/lib/categories';
import { prisma } from '@/lib/prisma';

const internalValueMessage = '내부 값은 영문 소문자·숫자로 시작하고 끝나는 1~64자의 영문 소문자·숫자·하이픈(-)·밑줄(_)만 사용할 수 있습니다. all과 UUID 형식은 사용할 수 없습니다.';
const internalValueSchema = z.preprocess(
  (value) => typeof value === 'string' && !value.trim() ? undefined : value,
  z.string().trim().min(1).max(64)
    .regex(/^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/)
    .refine((value) => value !== 'all' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))
    .optional(),
);
const conflictResponse = () => NextResponse.json({ error: '이미 사용 중인 내부 값입니다. 다른 값을 입력해 주세요.' }, { status: 409 });

async function hasAddressConflict(ctfId: string, changes: { id?: string; internalValue?: string }[]) {
  const requested = changes.filter((change) => change.internalValue !== undefined);
  if (!requested.length) return false;
  const values = requested.map((change) => change.internalValue!);
  if (new Set(values).size !== values.length) return true;
  const existing = await prisma.category.findMany({
    where: { ctfId, OR: [{ internalValue: { in: values } }, { legacySlug: { in: values } }] },
    select: { id: true, internalValue: true, legacySlug: true },
  });
  return requested.some((change) => existing.some((category) => category.id !== change.id
    && (category.internalValue === change.internalValue || category.legacySlug === change.internalValue)));
}

const categoryPatchSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(40),
  internalValue: internalValueSchema,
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
  internalValue: internalValueSchema,
});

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
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues.some((issue) => issue.path.includes('internalValue')) ? internalValueMessage : '카테고리 이름은 1~40자로 입력해 주세요.' }, { status: 400 });

  const ctfId = await getActiveCtfId();
  if (await hasAddressConflict(ctfId, [parsed.data])) return conflictResponse();
  const aggregate = await prisma.category.aggregate({
    where: { ctfId },
    _max: { sortOrder: true },
  });
  const created = await prisma.category.create({
    data: {
      ctfId,
      name: parsed.data.name,
      internalValue: parsed.data.internalValue,
      description: '새로운 공격 표면을 위한 카테고리입니다.',
      accentColor: '#4de0a7',
      sortOrder: (aggregate._max.sortOrder ?? 0) + 1,
    },
  }).catch((error: unknown) => {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return null;
    throw error;
  });
  if (!created) return conflictResponse();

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
      internalValue: created.internalValue,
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
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues.some((issue) => issue.path.includes('internalValue')) ? internalValueMessage : '카테고리 데이터 형식이 올바르지 않습니다.' }, { status: 400 });

  const ids = new Set(parsed.data.categories.map((category) => category.id));
  if (ids.size !== parsed.data.categories.length) {
    return NextResponse.json({ error: '중복된 카테고리 ID가 있습니다.' }, { status: 400 });
  }

  const activeCtfId = await getActiveCtfId();
  if (await hasAddressConflict(activeCtfId, parsed.data.categories)) return conflictResponse();
  const saved = await prisma.$transaction(parsed.data.categories.map((category, index) => prisma.category.update({
    where: { id: category.id, ctfId: activeCtfId },
    data: {
      name: category.name,
      ...(category.internalValue !== undefined ? { internalValue: category.internalValue } : {}),
      description: category.description,
      accentColor: category.color,
      sortOrder: index + 1,
      isVisible: category.visible,
    },
  }))).then(() => 'saved' as const).catch((error: unknown) => {
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === 'P2002') return 'conflict' as const;
      if (error.code === 'P2025') return 'missing' as const;
    }
    throw error;
  });
  if (saved === 'conflict') return conflictResponse();
  if (saved === 'missing') return NextResponse.json({ error: '카테고리를 찾을 수 없습니다.' }, { status: 404 });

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
        ...(c.internalValue !== undefined ? { internalValue: c.internalValue } : {}),
        visible: c.visible,
      })),
    },
  });

  revalidatePath('/');
  revalidatePath('/challenges');
  return NextResponse.json({ categories: await getCategories({ fallback: false }) });
}
