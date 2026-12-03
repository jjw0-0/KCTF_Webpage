import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentAdminUser } from '@/lib/admin-auth';
import { getAdminRegistration } from '@/lib/admin-registration';
import { getAuthProvider } from '@/lib/auth-provider';
import { recordServerLog } from '@/lib/admin-logs';
import { withRegistrationLock } from '@/lib/registration';
import { RegistrationError } from '@/lib/registration-policy';
import { registrationErrorResponse, registrationRequestGuard } from '@/lib/registration-http';
import { removeOwnerInstance } from '@/lib/owner-instance';
import { prisma } from '@/lib/prisma';

const studentSchema = z.object({ studentId: z.string().trim().regex(/^\d{8,12}$/) });
const dateSchema = z.string().datetime({ offset: true }).nullable();
const changeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('settings'), enabled: z.boolean(), startsAt: dateSchema, endsAt: dateSchema,
    approval: z.enum(['NONE', 'MANUAL', 'AUTO']), programId: z.number().int().positive().max(2147483647).nullable() }),
  z.object({ action: z.literal('decision'), id: z.string().min(1), status: z.enum(['APPROVED', 'REJECTED', 'REVOKED']) }),
]);
const missing = () => NextResponse.json({ error: '페이지를 찾을 수 없습니다.' }, { status: 404 });

export async function GET() {
  if (!await getCurrentAdminUser()) return missing();
  return NextResponse.json(await getAdminRegistration(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(request: NextRequest) {
  const admin = await getCurrentAdminUser();
  if (!admin) return missing();
  const denied = registrationRequestGuard(request, `registration-admin:${admin.id}`, 120, 60_000);
  if (denied) return denied;
  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '가입 설정과 승인 상태를 확인해 주세요.' }, { status: 400 });
  const data = parsed.data;
  try {
    const userId = await withRegistrationLock(async (tx) => {
      if (data.action === 'settings') {
        if (data.startsAt && data.endsAt && new Date(data.startsAt) >= new Date(data.endsAt)) throw new RegistrationError('종료 일시는 시작 일시 이후여야 합니다.', 400);
        if (data.approval === 'AUTO' && (getAuthProvider() !== 'kgu' || !data.programId)) throw new RegistrationError('자동 승인은 경기대학교 인증과 비교과 프로그램 ID가 필요합니다.', 400);
        await tx.registrationSettings.update({ where: { id: 'default' }, data: { enabled: data.enabled, startsAt: data.startsAt, endsAt: data.endsAt, approval: data.approval, programId: data.approval === 'AUTO' ? data.programId : null } });
        return null;
      }
      const application = await tx.registrationApplication.findUnique({ where: { id: data.id }, include: { user: { select: { role: true } } } });
      if (!application) throw new RegistrationError('가입 신청을 찾을 수 없습니다.', 404);
      if (application.user?.role === 'ADMIN') throw new RegistrationError('관리자 계정의 승인은 변경할 수 없습니다.', 400);
      if (data.status === 'REVOKED' && application.status !== 'APPROVED') throw new RegistrationError('승인된 신청만 취소할 수 있습니다.', 409);
      await tx.registrationApplication.update({ where: { id: data.id }, data: { status: data.status } });
      if (data.status !== 'APPROVED' && application.studentId) await tx.schoolLoginTicket.deleteMany({ where: { studentId: application.studentId } });
      return data.status !== 'APPROVED' ? application.userId : null;
    });
    // Access is already revoked in the DB even if an instance cleanup needs a retry.
    let cleanupPending = false;
    if (userId) {
      const instances = await prisma.challengeInstance.findMany({ where: { userId }, select: { ownerKey: true } });
      for (const instance of instances) {
        try { await removeOwnerInstance(instance.ownerKey); } catch { cleanupPending = true; }
      }
    }
    recordServerLog({ source: 'ADMIN', level: 'INFO', action: 'REGISTRATION_UPDATE', actor: admin.username, actorId: admin.id,
      request, message: data.action === 'settings' ? '가입 정책 변경' : `가입 신청 ${data.status}`, params: data.action === 'decision' ? { id: data.id, status: data.status } : { approval: data.approval } });
    return NextResponse.json({ ok: true, cleanupPending });
  } catch (error) { return registrationErrorResponse(error); }
}

async function manualStudent(request: NextRequest, remove: boolean) {
  const admin = await getCurrentAdminUser();
  if (!admin) return missing();
  const denied = registrationRequestGuard(request, `registration-student:${admin.id}`, 120, 60_000);
  if (denied) return denied;
  const parsed = studentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '학번은 숫자 8~12자로 입력해 주세요.' }, { status: 400 });
  try {
    await withRegistrationLock(async (tx) => {
      if (remove) await tx.registeredStudent.deleteMany({ where: parsed.data });
      else await tx.registeredStudent.upsert({ where: parsed.data, create: parsed.data, update: {} });
    });
    recordServerLog({ source: 'ADMIN', level: 'INFO', action: remove ? 'REGISTERED_STUDENT_REMOVE' : 'REGISTERED_STUDENT_ADD',
      actor: admin.username, actorId: admin.id, request, message: remove ? '수동 등록 학번 삭제' : '학번 수동 등록' });
    return NextResponse.json({ ok: true });
  } catch (error) { return registrationErrorResponse(error); }
}

export const POST = (request: NextRequest) => manualStudent(request, false);
export const DELETE = (request: NextRequest) => manualStudent(request, true);
