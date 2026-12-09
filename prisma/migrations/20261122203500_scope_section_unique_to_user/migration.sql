-- DropIndex
DROP INDEX IF EXISTS "Section_title_month_key";

-- CreateIndex
CREATE UNIQUE INDEX "Section_userId_title_month_key" ON "Section"("userId", "title", "month");
