ALTER TABLE "categories" ADD COLUMN "internalValue" TEXT;
CREATE UNIQUE INDEX "categories_ctfId_internalValue_key" ON "categories"("ctfId", "internalValue");
