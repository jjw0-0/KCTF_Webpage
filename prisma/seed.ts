import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required to seed KCTF.');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 5_000, max: 2 }),
});

async function main() {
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

  await prisma.user.upsert({ where: { loginId: '__master__' },
    create: { loginId: '__master__', username: '관리자', role: 'ADMIN' }, update: {} });

  console.log('Seed complete. No default CTF created; create the first season in Admin.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
