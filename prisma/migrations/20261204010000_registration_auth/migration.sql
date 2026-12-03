ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "users" ALTER COLUMN "passwordHash" DROP NOT NULL;
ALTER TABLE "users" ADD COLUMN "studentId" TEXT, ADD COLUMN "realName" TEXT;
CREATE UNIQUE INDEX "users_studentId_key" ON "users"("studentId");

CREATE TYPE "RegistrationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED');
CREATE TYPE "RegistrationApproval" AS ENUM ('NONE', 'MANUAL', 'AUTO');
CREATE TABLE "registration_settings" (
  "id" TEXT NOT NULL DEFAULT 'default', "enabled" BOOLEAN NOT NULL DEFAULT true,
  "startsAt" TIMESTAMP(3), "endsAt" TIMESTAMP(3),
  "approval" "RegistrationApproval" NOT NULL DEFAULT 'NONE', "programId" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "registration_settings_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "registration_applications" (
  "id" TEXT NOT NULL, "userId" TEXT, "studentId" TEXT, "realName" TEXT,
  "status" "RegistrationStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "registration_applications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "registration_applications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "registration_applications_userId_key" ON "registration_applications"("userId");
CREATE UNIQUE INDEX "registration_applications_studentId_key" ON "registration_applications"("studentId");
CREATE INDEX "registration_applications_status_createdAt_idx" ON "registration_applications"("status", "createdAt");
CREATE TABLE "registered_students" (
  "studentId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "registered_students_pkey" PRIMARY KEY ("studentId")
);
CREATE TABLE "school_login_tickets" (
  "id" TEXT NOT NULL, "tokenHash" TEXT NOT NULL, "studentId" TEXT NOT NULL,
  "realName" TEXT NOT NULL, "userId" TEXT, "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "school_login_tickets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "school_login_tickets_tokenHash_key" ON "school_login_tickets"("tokenHash");
CREATE INDEX "school_login_tickets_expiresAt_idx" ON "school_login_tickets"("expiresAt");
