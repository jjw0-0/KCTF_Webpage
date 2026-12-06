ALTER TABLE "ctfs" ADD COLUMN "year" INTEGER NOT NULL DEFAULT 2026;
ALTER TABLE "ctfs" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT false;

UPDATE "ctfs" SET "isActive" = true WHERE "id" = 'kctf-2026';

CREATE INDEX "ctfs_isActive_year_idx" ON "ctfs"("isActive", "year");
