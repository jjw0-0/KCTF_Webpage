// Checked
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { formatActor, recordServerLog } from '@/lib/admin-logs';
import { getActiveCtfId } from '@/lib/ctf-season';
import { challengeInputSchema, deriveChallengeSummary } from '@/lib/challenge-input';
import { getAdminChallenges } from '@/lib/challenges';
import { prisma } from '@/lib/prisma';
import { fileTransaction, withChallengeInput } from '@/lib/challenge-markdown';

export async function POST(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) {
    recordServerLog({
      level: 'WARN',
      source: 'ADMIN',
      action: 'ADMIN_CHALLENGE_CREATE_DENIED',
      actor: 'unauthorized',
      request,
      statusCode: 404,
      message: '권한 없는 사용자의 문제 생성 시도 차단',
    });
    return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });
  }

  return withChallengeInput(request, admin.id, async (input, saveMarkdown) => {
  const parsed = challengeInputSchema.safeParse(input);
  if (!parsed.success || (!parsed.data.flag && !parsed.data.dynamicFlag)) {
    return NextResponse.json({ error: parsed.success ? '플래그를 입력해 주세요.' : parsed.error.issues[0]?.message }, { status: 400 });
  }

  const category = await prisma.category.findFirst({
    where: { id: parsed.data.categoryId, ctfId: (await getActiveCtfId()) },
    select: { id: true, name: true },
  });
  if (!category) return NextResponse.json({ error: '카테고리를 찾을 수 없습니다.' }, { status: 400 });

  const { flag, visible, instanceSlug, usesVm, usesCompose, instancePort, connectionType, connectionUrl, ...data } = parsed.data;
  try {
    const challenge = await fileTransaction(async (tx) => {
    let challenge = await tx.challenge.create({
      data: {
        ...data,
        summary: data.summary || deriveChallengeSummary(data.description),
        ctfId: (await getActiveCtfId()),
        flag,
        usesVm,
        usesCompose: usesVm && usesCompose,
        instancePort: usesVm ? instancePort : null,
        connectionType,
        connectionUrl: usesVm || !connectionUrl ? null : connectionUrl,
        instanceSlug: usesVm && instanceSlug ? instanceSlug : null,
        isVisible: visible,
      },
    });
    if (usesVm && !challenge.instanceSlug) {
      challenge = await tx.challenge.update({
        where: { id: challenge.id },
        data: { instanceSlug: challenge.id },
      });
    }

    await saveMarkdown(tx, challenge.id, data.description);
    return challenge;
    });

    const actor = formatActor(admin);
    recordServerLog({
      level: 'INFO',
      source: 'ADMIN',
      action: 'ADMIN_CHALLENGE_CREATE',
      actor,
      actorId: admin.id,
      request,
      statusCode: 201,
      message: `관리자 신규 문제 생성: ${actor} → [${challenge.title}] (${challenge.points}pts)`,
      params: {
        challengeId: challenge.id,
        title: challenge.title,
        categoryId: challenge.categoryId,
        categoryName: category.name,
        points: challenge.points,
        scoringMode: challenge.scoringMode,
        usesVm: challenge.usesVm,
        usesCompose: challenge.usesCompose,
        instancePort: challenge.instancePort,
        connectionType: challenge.connectionType,
        instanceSlug: challenge.instanceSlug,
        connectionUrl: challenge.connectionUrl,
        visible: challenge.isVisible,
      },
    });

    revalidatePath('/challenges');
    revalidatePath('/admin');
    return NextResponse.json({ challengeId: challenge.id, challenges: await getAdminChallenges() }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return NextResponse.json({ error: '이미 사용 중인 Instance slug입니다.' }, { status: 409 });
    }
    throw error;
  }
  });
}
