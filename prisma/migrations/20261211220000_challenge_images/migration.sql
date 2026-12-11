CREATE TABLE "challenge_images" (
    "id" TEXT NOT NULL,
    "ctfId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "challenge_images_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "challenge_images_ctfId_idx" ON "challenge_images"("ctfId");
ALTER TABLE "challenge_images" ADD CONSTRAINT "challenge_images_ctfId_fkey"
    FOREIGN KEY ("ctfId") REFERENCES "ctfs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
