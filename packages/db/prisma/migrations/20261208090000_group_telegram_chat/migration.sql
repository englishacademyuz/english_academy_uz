-- AlterTable
ALTER TABLE "groups" ADD COLUMN "telegramChatId" TEXT,
ADD COLUMN "telegramChatTitle" TEXT;

-- CreateTable
CREATE TABLE "group_chat_codes" (
    "code" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_chat_codes_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE UNIQUE INDEX "groups_telegramChatId_key" ON "groups"("telegramChatId");

-- CreateIndex
CREATE UNIQUE INDEX "group_chat_codes_groupId_key" ON "group_chat_codes"("groupId");

-- AddForeignKey
ALTER TABLE "group_chat_codes" ADD CONSTRAINT "group_chat_codes_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
