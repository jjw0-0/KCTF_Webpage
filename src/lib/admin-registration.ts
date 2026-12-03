import { prisma } from '@/lib/prisma';
import { getAuthProvider } from '@/lib/auth-provider';
import { getRegistrationSettings } from '@/lib/registration';

export async function getAdminRegistration() {
  const [settings, applications, students] = await Promise.all([
    getRegistrationSettings(),
    prisma.registrationApplication.findMany({ orderBy: { createdAt: 'desc' },
      select: { id: true, studentId: true, realName: true, status: true, createdAt: true, updatedAt: true,
        user: { select: { id: true, username: true, email: true, role: true } } } }),
    prisma.registeredStudent.findMany({ orderBy: { createdAt: 'desc' } }),
  ]);
  return {
    provider: getAuthProvider(),
    settings: { ...settings, startsAt: settings.startsAt?.toISOString() ?? null, endsAt: settings.endsAt?.toISOString() ?? null, updatedAt: settings.updatedAt.toISOString() },
    applications: applications.map((item) => ({ ...item, createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString() })),
    students: students.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
  };
}

export type AdminRegistrationPayload = Awaited<ReturnType<typeof getAdminRegistration>>;
