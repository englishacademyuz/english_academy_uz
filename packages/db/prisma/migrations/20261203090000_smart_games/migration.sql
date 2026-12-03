-- SMART: Kahoot-style games a teacher sends to a group (SmartGame and its questions, plays and answers).
-- CreateEnum
CREATE TYPE "SmartGameKind" AS ENUM ('VOCABULARY', 'TEST');

-- CreateEnum
CREATE TYPE "SmartGameStatus" AS ENUM ('DRAFT', 'SENT');

-- AlterEnum
ALTER TYPE "PointActivityType" ADD VALUE 'SMART';

-- AlterTable
ALTER TABLE "point_transactions" ADD COLUMN     "smartPlayId" TEXT;

-- CreateTable
CREATE TABLE "smart_games" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "SmartGameKind" NOT NULL,
    "maxPoints" INTEGER NOT NULL,
    "secondsPerQuestion" INTEGER NOT NULL,
    "status" "SmartGameStatus" NOT NULL DEFAULT 'DRAFT',
    "words" JSONB,
    "sentAt" TIMESTAMP(3),
    "deadline" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "smart_games_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "smart_questions" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "smart_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "smart_options" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,

    CONSTRAINT "smart_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "smart_plays" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "questionOrder" TEXT[],
    "currentId" TEXT,
    "currentShownAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "score" INTEGER,
    "correctCount" INTEGER,
    "bestStreak" INTEGER,
    "points" DOUBLE PRECISION,

    CONSTRAINT "smart_plays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "smart_answers" (
    "id" TEXT NOT NULL,
    "playId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "optionId" TEXT,
    "isCorrect" BOOLEAN NOT NULL,
    "score" INTEGER NOT NULL,
    "shownAt" TIMESTAMP(3) NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "smart_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "smart_games_groupId_idx" ON "smart_games"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "smart_questions_gameId_position_key" ON "smart_questions"("gameId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "smart_options_questionId_position_key" ON "smart_options"("questionId", "position");

-- CreateIndex
CREATE INDEX "smart_plays_studentId_idx" ON "smart_plays"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "smart_plays_gameId_studentId_key" ON "smart_plays"("gameId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "smart_answers_playId_questionId_key" ON "smart_answers"("playId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "point_transactions_smartPlayId_key" ON "point_transactions"("smartPlayId");

-- AddForeignKey
ALTER TABLE "point_transactions" ADD CONSTRAINT "point_transactions_smartPlayId_fkey" FOREIGN KEY ("smartPlayId") REFERENCES "smart_plays"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_games" ADD CONSTRAINT "smart_games_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_questions" ADD CONSTRAINT "smart_questions_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "smart_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_options" ADD CONSTRAINT "smart_options_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "smart_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_plays" ADD CONSTRAINT "smart_plays_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "smart_games"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_plays" ADD CONSTRAINT "smart_plays_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_answers" ADD CONSTRAINT "smart_answers_playId_fkey" FOREIGN KEY ("playId") REFERENCES "smart_plays"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_answers" ADD CONSTRAINT "smart_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "smart_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_answers" ADD CONSTRAINT "smart_answers_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "smart_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

