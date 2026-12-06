// Checked
import { prisma } from '@/lib/prisma';
import { getRegistrationSettings } from '@/lib/registration';

export async function getAdminRegistration() {
  const [settings, applications] = await Promise.all([
    getRegistrationSettings(),
    prisma.registrationApplication.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        studentId: true,
        realName: true,
        status: true,
        barunNotApplied: true,
        createdAt: true,
        updatedAt: true,
        user: { select: { id: true, username: true, email: true, role: true } },
      },
    }),
  ]);
  return {
    settings: {
      ...settings,
      startsAt: settings.startsAt?.toISOString() ?? null,
      endsAt: settings.endsAt?.toISOString() ?? null,
      updatedAt: settings.updatedAt.toISOString(),
    },
    applications: applications.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    })),
  };
}

export type AdminRegistrationPayload = Awaited<ReturnType<typeof getAdminRegistration>>;
