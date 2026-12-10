BEGIN;

-- New categories need no name-derived slug. Keep old values for redirects and
-- recognizing the built-in presets when administrators restore defaults.
ALTER TABLE "categories" ALTER COLUMN "slug" DROP NOT NULL;

-- The existing ON UPDATE CASCADE foreign key updates challenges.categoryId.
-- Preserve categories that already have UUIDs.
UPDATE "categories"
SET "id" = gen_random_uuid()::text
WHERE "id" !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

COMMIT;
