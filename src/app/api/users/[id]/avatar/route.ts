// Checked
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { decodeAvatarDataUrl } from '@/lib/uploads';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  const meta = await prisma.user.findFirst({
    where: { id, role: 'USER', avatarData: { not: null } },
    select: { updatedAt: true },
  });
  if (!meta) return NextResponse.json({ error: '이미지를 찾을 수 없습니다.' }, { status: 404 });

  const etag = `"av-${id}-${meta.updatedAt.getTime()}"`;
  const hasVersion = request.nextUrl.searchParams.has('v');
  const cacheControl = hasVersion
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=60, must-revalidate';

  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': cacheControl,
      },
    });
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: { avatarData: true },
  });
  const avatar = user?.avatarData ? decodeAvatarDataUrl(user.avatarData) : null;
  if (!avatar) return NextResponse.json({ error: '이미지를 찾을 수 없습니다.' }, { status: 404 });

  return new Response(avatar.bytes, {
    headers: {
      'Content-Type': avatar.contentType,
      'Content-Length': String(avatar.bytes.byteLength),
      ETag: etag,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
