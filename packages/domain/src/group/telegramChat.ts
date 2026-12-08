import { randomBytes } from 'node:crypto'
import { prisma } from '@tashkurgan/db'
import { NotFoundError } from '@tashkurgan/shared'

/**
 * A group's own Telegram group chat -- its students and parents together -- where the bot posts
 * the group's news: new tests and SMART games, announcements, lesson moves, the month's champion.
 * Anything about one student (payments, absences, marks, the teacher's chat) stays in that
 * student's private chats.
 *
 * An admin links it from the group's form: the "add to group" link carries a one-time code, and
 * the bot, once added, hands the code back with the chat it landed in. One Telegram chat serves
 * one group at most: linking it to another group unlinks it from the first.
 */

/** How long a connect link works. */
export const GROUP_CHAT_CODE_TTL_MS = 60 * 60 * 1000

/** A new connect code for the group (the old one stops working). Letters, digits, `_` and `-` -- what Telegram allows in a start parameter. */
export async function issueGroupChatCode(groupId: string, now = new Date()) {
  const group = await prisma.group.findUnique({ where: { id: groupId }, select: { id: true } })
  if (!group) throw new NotFoundError('Group not found')
  const code = `g${randomBytes(12).toString('base64url')}`
  const expiresAt = new Date(now.getTime() + GROUP_CHAT_CODE_TTL_MS)
  await prisma.groupChatCode.upsert({
    where: { groupId },
    create: { groupId, code, expiresAt },
    update: { code, expiresAt, createdAt: now },
  })
  return { code, expiresAt }
}

export type GroupChatConnect =
  | { status: 'linked'; groupName: string; previousGroupName: string | null }
  | { status: 'expired' }
  | { status: 'unknown' }

/** The bot was added to `chatId` with `code`: links the chat to the code's group. */
export async function connectGroupChat(code: string, chatId: string, title: string, now = new Date()): Promise<GroupChatConnect> {
  const found = await prisma.groupChatCode.findUnique({ where: { code }, include: { group: { select: { id: true, name: true } } } })
  if (!found) return { status: 'unknown' }
  if (found.expiresAt <= now) return { status: 'expired' }

  const previous = await prisma.group.findUnique({ where: { telegramChatId: chatId }, select: { id: true, name: true } })
  await prisma.$transaction([
    // This chat served another group: it now serves this one instead.
    prisma.group.updateMany({ where: { telegramChatId: chatId, NOT: { id: found.group.id } }, data: { telegramChatId: null, telegramChatTitle: null } }),
    prisma.group.update({ where: { id: found.group.id }, data: { telegramChatId: chatId, telegramChatTitle: title } }),
    prisma.groupChatCode.delete({ where: { code } }),
  ])
  return {
    status: 'linked',
    groupName: found.group.name,
    previousGroupName: previous && previous.id !== found.group.id ? previous.name : null,
  }
}

/** Unlinks the group's chat (from the admin panel). Returns the chat it had, for the bot to say goodbye and leave. */
export async function disconnectGroupChat(groupId: string): Promise<{ chatId: string; groupName: string } | null> {
  const group = await prisma.group.findUnique({ where: { id: groupId }, select: { name: true, telegramChatId: true } })
  if (!group) throw new NotFoundError('Group not found')
  if (!group.telegramChatId) return null
  await prisma.group.update({ where: { id: groupId }, data: { telegramChatId: null, telegramChatTitle: null } })
  return { chatId: group.telegramChatId, groupName: group.name }
}

/** The bot was removed from the chat (or the chat was deleted): no group posts there any more. */
export async function forgetGroupChat(chatId: string) {
  await prisma.group.updateMany({ where: { telegramChatId: chatId }, data: { telegramChatId: null, telegramChatTitle: null } })
}

/** Telegram turned the group into a supergroup, which has a new id. */
export async function moveGroupChat(fromChatId: string, toChatId: string) {
  await prisma.group.updateMany({ where: { telegramChatId: fromChatId }, data: { telegramChatId: toChatId } })
}

/** The chat was renamed in Telegram -- the admin panel shows the name it has now. */
export async function renameGroupChat(chatId: string, title: string) {
  await prisma.group.updateMany({ where: { telegramChatId: chatId }, data: { telegramChatTitle: title } })
}
