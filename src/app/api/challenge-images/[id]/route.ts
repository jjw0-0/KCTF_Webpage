import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { getActiveCtfId } from '@/lib/ctf-season';
import { getCtfAccess } from '@/lib/ctf-access';
import { resolveOwner } from '@/lib/ownership';
import { hasSolvedAllPrerequisites } from '@/lib/prerequisites';
import { prisma } from '@/lib/prisma';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const notFound = () => NextResponse.json({ error: '이미지를 찾을 수 없습니다.' }, { status: 404 });
  const session = await auth();
  if (!session?.user?.id) return notFound();
  const admin = session.user.role === 'ADMIN' ? await getCurrentAdminUser() : null;
  if (!admin && session.user.registrationStatus !== 'APPROVED') return notFound();

  const ctfId = await getActiveCtfId();
  const image = await prisma.challengeImage.findFirst({ where: { id, ctfId }, select: { id: true } });
  if (!image) return notFound();

  if (!admin) {
    if (!(await getCtfAccess(ctfId)).open) return notFound();
    // Draft uploads are private. An image becomes readable only when a visible,
    // accessible problem in this season references its unique URL.
    const references = await prisma.challenge.findMany({
      where: { ctfId, isVisible: true, category: { isVisible: true }, description: { contains: `(/api/challenge-images/${id}` } },
      select: { prerequisiteIds: true },
    });
    if (!references.length) return notFound();
    if (!references.some((challenge) => challenge.prerequisiteIds.length === 0)) {
      const owner = await resolveOwner(session.user.id).catch(() => null);
      if (!owner) return notFound();
      const allowed = await Promise.all(references.map((challenge) => hasSolvedAllPrerequisites(challenge.prerequisiteIds, owner.key)));
      if (!allowed.some(Boolean)) return notFound();
    }
  }

  const content = await prisma.challengeImage.findFirst({ where: { id, ctfId }, select: { data: true, mimeType: true } });
  if (!content) return notFound();
  return new NextResponse(Uint8Array.from(content.data).buffer, {
    headers: {
      'Content-Type': content.mimeType,
      'Content-Length': String(content.data.byteLength),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
