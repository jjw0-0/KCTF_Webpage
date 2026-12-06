import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { defaultCategories } from '../src/lib/platform-data';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required to seed KCTF.');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 5_000, max: 2 }),
});

async function main() {
  const bootstrapDefaults = !(await prisma.cTF.findUnique({ where: { id: 'kctf-2026' }, select: { id: true } }));
  await prisma.cTF.upsert({
    where: { id: 'kctf-2026' },
    create: {
      id: 'kctf-2026',
      name: 'KCTF 2026',
      year: 2026,
      isActive: true,
      description: 'K.knock internal security competition',
      mode: 'INDIVIDUAL',
      status: 'SCHEDULED',
      startTime: new Date('2026-12-10T01:00:00.000Z'),
      endTime: new Date('2026-12-13T13:00:00.000Z'),
    },
    update: {},
  });

  if (bootstrapDefaults) {
    for (const category of defaultCategories) {
      await prisma.category.create({
        data: {
          id: category.id,
          ctfId: 'kctf-2026',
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
  }

  const adminStudentIds = (process.env.ADMIN_STUDENT_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^\d{8,12}$/.test(id));
  for (const studentId of adminStudentIds) {
    const existing = await prisma.user.findUnique({ where: { studentId }, select: { id: true, role: true } });
    if (existing) {
      if (existing.role !== 'ADMIN') {
        await prisma.user.update({ where: { id: existing.id }, data: { role: 'ADMIN' } });
      }
      await prisma.registrationApplication.upsert({
        where: { studentId },
        create: { studentId, userId: existing.id, status: 'APPROVED' },
        update: { userId: existing.id, status: 'APPROVED' },
      });
      console.log(`Promoted configured admin studentId=${studentId}.`);
    }
  }

  const adminLoginId = process.env.ADMIN_LOGIN_ID?.trim();
  const adminLoginPassword = process.env.ADMIN_LOGIN_PASSWORD;
  if (adminLoginId && adminLoginPassword) {
    const passwordHash = await bcrypt.hash(adminLoginPassword, 10);
    const existingAdmin = await prisma.adminAccount.findUnique({ where: { loginId: adminLoginId } });
    if (existingAdmin) {
      await prisma.adminAccount.update({ where: { id: existingAdmin.id }, data: { passwordHash } });
      await prisma.user.update({ where: { id: existingAdmin.userId }, data: { role: 'ADMIN' } });
    } else {
      const user = await prisma.user.upsert({
        where: { username: adminLoginId },
        create: { username: adminLoginId, role: 'ADMIN' },
        update: { role: 'ADMIN' },
      });
      await prisma.adminAccount.create({
        data: { loginId: adminLoginId, passwordHash, userId: user.id },
      });
    }
    console.log(`Configured admin account loginId=${adminLoginId}.`);
  }

  console.log(bootstrapDefaults
    ? `Bootstrapped KCTF 2026 with ${defaultCategories.length} categories and an empty challenge catalog.`
    : 'KCTF 2026 already exists; preserved administrator-managed categories and challenges.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

