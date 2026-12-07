-- CreateTable
CREATE TABLE "smart_game_students" (
    "gameId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,

    CONSTRAINT "smart_game_students_pkey" PRIMARY KEY ("gameId","studentId")
);

-- CreateIndex
CREATE INDEX "smart_game_students_studentId_idx" ON "smart_game_students"("studentId");

-- AddForeignKey
ALTER TABLE "smart_game_students" ADD CONSTRAINT "smart_game_students_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "smart_games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "smart_game_students" ADD CONSTRAINT "smart_game_students_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
