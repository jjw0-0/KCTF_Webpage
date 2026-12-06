ALTER TABLE "challenges" ADD COLUMN "prerequisiteIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
