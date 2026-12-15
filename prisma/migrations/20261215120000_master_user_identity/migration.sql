BEGIN;
ALTER TABLE users ADD COLUMN "loginId" TEXT;
CREATE UNIQUE INDEX "users_loginId_key" ON users("loginId");
-- Preserve the established environment master's identity before bootstrap runs.
UPDATE users SET "loginId"='__master__' WHERE id='kctf-env-master';
COMMIT;
