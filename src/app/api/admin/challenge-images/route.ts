import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { getActiveCtfId } from '@/lib/ctf-season';
import { prisma } from '@/lib/prisma';
import { challengeImageMimeType, MAX_CHALLENGE_IMAGE_BYTES, readBoundedFormData } from '@/lib/uploads';
import { consumeRateLimit, rateLimitHeaders } from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });

  const limit = consumeRateLimit(`challenge-image:${admin.id}`, 30, 60_000);
  if (!limit.allowed) return NextResponse.json({ error: '업로드 요청이 너무 많습니다.' }, { status: 429, headers: rateLimitHeaders(limit) });

  const parsed = await readBoundedFormData(request, MAX_CHALLENGE_IMAGE_BYTES);
  if (parsed.status === 'too_large') return NextResponse.json({ error: '이미지는 10MiB 이하여야 합니다.' }, { status: 413 });
  const file = parsed.status === 'ok' ? parsed.formData.get('file') : null;
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: '이미지를 선택해 주세요.' }, { status: 400 });
  if (file.size > MAX_CHALLENGE_IMAGE_BYTES) return NextResponse.json({ error: '이미지는 10MiB 이하여야 합니다.' }, { status: 413 });
  const data = new Uint8Array(await file.arrayBuffer());
  const mimeType = challengeImageMimeType(data);
  if (!mimeType) return NextResponse.json({ error: 'PNG, JPEG, GIF, WebP 이미지만 업로드할 수 있습니다.' }, { status: 400 });

  const image = await prisma.challengeImage.create({
    data: { ctfId: await getActiveCtfId(), mimeType, data },
    select: { id: true },
  });
  return NextResponse.json({ url: `/api/challenge-images/${image.id}` }, { status: 201 });
}
