BEGIN;
-- Refuse to destroy any unmigrated binary data.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE "avatarData" IS NOT NULL AND "avatarFileId" IS NULL)
    OR EXISTS (SELECT 1 FROM challenges WHERE "attachmentData" IS NOT NULL AND "attachmentFileId" IS NULL
      OR "deploymentData" IS NOT NULL AND "deploymentFileId" IS NULL) THEN
    RAISE EXCEPTION 'Legacy files remain. Run and verify the one-time filesystem migration before contract.';
  END IF;
  IF EXISTS (SELECT 1 FROM admin_accounts) AND NOT EXISTS (SELECT 1 FROM users WHERE "loginId"='__master__' AND role='ADMIN') THEN
    RAISE EXCEPTION 'Select and migrate the existing master User.id before dropping AdminAccount.';
  END IF;
END $$;
ALTER TABLE users DROP COLUMN "avatarData";
ALTER TABLE challenges DROP COLUMN "attachmentData", DROP COLUMN "attachmentMimeType", DROP COLUMN "attachmentName",
  DROP COLUMN "attachmentSize", DROP COLUMN "deploymentData", DROP COLUMN "deploymentMimeType", DROP COLUMN "deploymentName", DROP COLUMN "deploymentSize";
DROP TABLE admin_accounts;
COMMIT;
