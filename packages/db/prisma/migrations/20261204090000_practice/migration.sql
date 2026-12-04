-- CreateEnum
CREATE TYPE "ReviewCardKind" AS ENUM ('WORD', 'QUESTION');

-- CreateTable
CREATE TABLE "review_cards" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "kind" "ReviewCardKind" NOT NULL,
    "key" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "options" TEXT[],
    "box" INTEGER NOT NULL DEFAULT 1,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "masteredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "review_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_days" (
    "studentId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "correct" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "practice_days_pkey" PRIMARY KEY ("studentId","day")
);

-- CreateIndex
CREATE INDEX "review_cards_studentId_dueAt_idx" ON "review_cards"("studentId", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "review_cards_studentId_key_key" ON "review_cards"("studentId", "key");

-- AddForeignKey
ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_days" ADD CONSTRAINT "practice_days_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

