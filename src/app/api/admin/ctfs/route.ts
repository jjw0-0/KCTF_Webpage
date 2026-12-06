// Checked
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { recordServerLog } from '@/lib/admin-logs';
import { invalidateActiveCtfCache, listCtfs } from '@/lib/ctf-season';
import { defaultCategories } from '@/lib/platform-data';
import { prisma } from '@/lib/prisma';

const createSeasonSchema = z.object({
  name: z.string().trim().min(2).max(80),
  year: z.number().int().min(2020).max(2100),
  mode: z.enum(['INDIVIDUAL', 'TEAM']).default('INDIVIDUAL'),
  description: z.string().trim().max(300).optional(),
  activate: z.boolean().default(false),
});

const patchSeasonSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('activate'),
    id: z.string().min(1),
  }),
  z.object({
    action: z.literal('update'),
    id: z.string().min(1),
    name: z.string().trim().min(2).max(80),
    year: z.number().int().min(2020).max(2100),
    description: z.string().trim().max(300).optional(),
    status: z.enum(['DRAFT', 'SCHEDULED', 'ONGOING', 'PAUSED', 'ENDED']),
  }),
]);

const deleteSeasonSchema = z.object({
  id: z.string().min(1),
});

const missing = () => NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });

function revalidateAll() {
  invalidateActiveCtfCache();
  revalidateTag('scoreboard', 'max');
  for (const path of ['/', '/challenges', '/ctf', '/scoreboard', '/admin', '/archive']) {
    revalidatePath(path);
  }
}

export async function GET() {
  if (!await getCurrentAdminUser()) return missing();
  const seasons = await listCtfs();
  return NextResponse.json({ seasons }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return missing();
  const parsed = createSeasonSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: '대회 이름과 연도를 확인해 주세요.' }, { status: 400 });
  }
  const { name, year, mode, description, activate } = parsed.data;
  const baseId = `kctf-${year}`;
  const existing = await prisma.cTF.findMany({
    where: { id: { startsWith: baseId } },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((item) => item.id));
  let ctfId = baseId;
  let seq = 2;
  while (existingIds.has(ctfId)) {
    ctfId = `${baseId}-${seq++}`;
  }

  const startTime = new Date(`${year}-11-01T01:00:00.000Z`);
  const endTime = new Date(`${year}-11-03T13:00:00.000Z`);

  const created = await prisma.$transaction(async (tx) => {
    const totalCount = await tx.cTF.count();
    const shouldActivate = activate || totalCount === 0;
    if (shouldActivate) {
      await tx.cTF.updateMany({ data: { isActive: false } });
    }
    const ctf = await tx.cTF.create({
      data: {
        id: ctfId,
        name,
        year,
        isActive: shouldActivate,
        mode,
        status: 'DRAFT',
        description: description || `${name} competition`,
        startTime,
        endTime,
      },
    });
    for (const category of defaultCategories) {
      await tx.category.create({
        data: {
          id: `${ctf.id}-${category.id}`,
          ctfId: ctf.id,
          name: category.name,
          slug: category.slug,
          shortName: category.shortName,
          description: category.description,
          accentColor: category.color,
          sortOrder: category.order,
          isVisible: category.visible,
        },
      });
    }
    return ctf;
  });

  if (created.isActive) revalidateAll();
  else revalidatePath('/archive');

  recordServerLog({
    source: 'ADMIN',
    level: 'INFO',
    action: 'CTF_SEASON_CREATE',
    actor: admin.username,
    actorId: admin.id,
    request,
    message: `새 CTF 시즌 생성: ${created.name} (${created.id})`,
    params: { ctfId: created.id, year, activate },
  });

  return NextResponse.json({ ok: true, ctf: created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return missing();
  const parsed = patchSeasonSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: '요청 정보를 확인해 주세요.' }, { status: 400 });
  }
  const data = parsed.data;
  const target = await prisma.cTF.findUnique({ where: { id: data.id }, select: { id: true, name: true } });
  if (!target) return NextResponse.json({ error: '대회를 찾을 수 없습니다.' }, { status: 404 });

  if (data.action === 'activate') {
    await prisma.$transaction([
      prisma.cTF.updateMany({ data: { isActive: false } }),
      prisma.cTF.update({ where: { id: target.id }, data: { isActive: true } }),
    ]);
    revalidateAll();
    recordServerLog({
      source: 'ADMIN',
      level: 'INFO',
      action: 'CTF_SEASON_ACTIVATE',
      actor: admin.username,
      actorId: admin.id,
      request,
      message: `활성 CTF 전환: ${target.name} (${target.id})`,
      params: { ctfId: target.id },
    });
    return NextResponse.json({ ok: true, activeCtfId: target.id });
  }

  await prisma.cTF.update({
    where: { id: target.id },
    data: {
      name: data.name,
      year: data.year,
      description: data.description ?? '',
      status: data.status,
    },
  });
  revalidateAll();
  revalidatePath(`/archive/${target.id}`);
  recordServerLog({
    source: 'ADMIN',
    level: 'INFO',
    action: 'CTF_SEASON_UPDATE',
    actor: admin.username,
    actorId: admin.id,
    request,
    message: `CTF 아카이브 수정: ${data.name} (${target.id})`,
    params: { ctfId: target.id, status: data.status },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return missing();
  const parsed = deleteSeasonSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: '삭제할 대회를 확인해 주세요.' }, { status: 400 });
  }
  const target = await prisma.cTF.findUnique({
    where: { id: parsed.data.id },
    select: { id: true, name: true, isActive: true },
  });
  if (!target) return NextResponse.json({ error: '대회를 찾을 수 없습니다.' }, { status: 404 });
  if (target.isActive) {
    return NextResponse.json({ error: '현재 활성 중인 대회는 삭제할 수 없습니다.' }, { status: 400 });
  }
  await prisma.cTF.delete({ where: { id: target.id } });
  revalidateAll();
  recordServerLog({
    source: 'ADMIN',
    level: 'INFO',
    action: 'CTF_SEASON_DELETE',
    actor: admin.username,
    actorId: admin.id,
    request,
    message: `CTF 시즌 삭제: ${target.name} (${target.id})`,
    params: { ctfId: target.id },
  });
  return NextResponse.json({ ok: true });
}
