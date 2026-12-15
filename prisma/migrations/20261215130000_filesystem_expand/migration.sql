BEGIN;
-- Expand first. Keep legacy binary columns until the one-time copy is verified.
CREATE TYPE "FilePurpose" AS ENUM ('AVATAR', 'CHALLENGE_ATTACHMENT', 'CHALLENGE_DEPLOYMENT', 'MARKDOWN_IMAGE');
ALTER TABLE users ADD COLUMN "loginId" TEXT, ADD COLUMN "avatarFileId" TEXT;
ALTER TABLE challenges ADD COLUMN "attachmentFileId" TEXT, ADD COLUMN "deploymentFileId" TEXT;
-- CreateTable
CREATE TABLE "file_blobs" (
    "id" TEXT NOT NULL,
    "blake3" CHAR(64) NOT NULL,
    "storagePath" TEXT NOT NULL,
    "size" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_blobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stored_files" (
    "id" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "purpose" "FilePurpose" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "blobId" TEXT NOT NULL,
    "uploadedByUserId" TEXT NOT NULL,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallengeImage" (
    "challengeId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,

    CONSTRAINT "ChallengeImage_pkey" PRIMARY KEY ("challengeId","fileId")
);

-- CreateIndex
CREATE UNIQUE INDEX "file_blobs_blake3_key" ON "file_blobs"("blake3");

-- CreateIndex
CREATE UNIQUE INDEX "file_blobs_storagePath_key" ON "file_blobs"("storagePath");

-- CreateIndex
CREATE INDEX "stored_files_blobId_idx" ON "stored_files"("blobId");

-- CreateIndex
CREATE INDEX "stored_files_uploadedByUserId_idx" ON "stored_files"("uploadedByUserId");

-- CreateIndex
CREATE INDEX "stored_files_purpose_idx" ON "stored_files"("purpose");

-- CreateIndex
CREATE INDEX "ChallengeImage_fileId_idx" ON "ChallengeImage"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "users_loginId_key" ON "users"("loginId");

-- CreateIndex
CREATE UNIQUE INDEX "users_avatarFileId_key" ON "users"("avatarFileId");

-- CreateIndex
CREATE UNIQUE INDEX "challenges_attachmentFileId_key" ON "challenges"("attachmentFileId");

-- CreateIndex
CREATE UNIQUE INDEX "challenges_deploymentFileId_key" ON "challenges"("deploymentFileId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_avatarFileId_fkey" FOREIGN KEY ("avatarFileId") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_attachmentFileId_fkey" FOREIGN KEY ("attachmentFileId") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_deploymentFileId_fkey" FOREIGN KEY ("deploymentFileId") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_blobId_fkey" FOREIGN KEY ("blobId") REFERENCES "file_blobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeImage" ADD CONSTRAINT "ChallengeImage_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeImage" ADD CONSTRAINT "ChallengeImage_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Preserve the established environment master's User.id.
UPDATE users SET "loginId"='__master__' WHERE id='kctf-env-master';
COMMIT;
