CREATE TABLE "admin_accounts" (
    "id" TEXT NOT NULL,
    "loginId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "admin_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_accounts_loginId_key" ON "admin_accounts"("loginId");
CREATE UNIQUE INDEX "admin_accounts_userId_key" ON "admin_accounts"("userId");

ALTER TABLE "admin_accounts" ADD CONSTRAINT "admin_accounts_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "registration_applications" ADD COLUMN "barunNotApplied" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "school_login_tickets" ALTER COLUMN "studentId" DROP NOT NULL;

DROP TABLE IF EXISTS "registered_students";
