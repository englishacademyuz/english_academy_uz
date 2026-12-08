import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@tashkurgan/db'
import { connectGroupChat, forgetGroupChat, groupRecipients, moveGroupChat, type Recipient } from '@tashkurgan/domain'
import { buildApp } from '../src/app'
import { formatQuizAnnouncement } from '../src/bot/format'
import { TEST_BOT_TOKEN, createAdmin, loginAs, resetDb, seedAcademicStructure } from './helpers'

describe("a group's own Telegram chat", () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  const left: Array<{ chatId: string; groupName: string }> = []
  const smartSentTo: Recipient[][] = []

  beforeAll(async () => {
    app = await buildApp({
      telegramBotToken: TEST_BOT_TOKEN,
      groupChatBot: {
        username: () => 'umid_test_bot',
        leave: async (chatId, groupName) => {
          left.push({ chatId, groupName })
        },
      },
      smartNotifier: async (recipients) => {
        smartSentTo.push(recipients)
      },
    })
  })

  afterEach(async () => {
    left.length = 0
    smartSentTo.length = 0
    await resetDb()
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  async function setup() {
    const seeded = await seedAcademicStructure()
    await prisma.telegramLink.create({ data: { chatId: '700', studentId: seeded.student.id } })
    await createAdmin()
    return { ...seeded, cookie: await loginAs(app, 'admin', 'admin12345') }
  }

  async function linkOf(groupId: string, cookie: string) {
    const res = await app.inject({ method: 'POST', url: `/groups/${groupId}/telegram-chat/link`, headers: { cookie } })
    expect(res.statusCode).toBe(200)
    const url = new URL(res.json().url as string)
    expect(url.origin + url.pathname).toBe('https://t.me/umid_test_bot')
    expect(url.searchParams.get('admin')).toBe('post_messages delete_messages')
    return url.searchParams.get('startgroup')!
  }

  it('links the chat the bot is added to, and sends it the whole group’s news', async () => {
    const { group, cookie } = await setup()
    const code = await linkOf(group.id, cookie)

    expect(await connectGroupChat(code, '-100500', 'Beginner A — ota-onalar')).toEqual({
      status: 'linked',
      groupName: group.name,
      previousGroupName: null,
    })
    const saved = await app.inject({ method: 'GET', url: `/groups/${group.id}`, headers: { cookie } })
    expect(saved.json()).toMatchObject({ telegramChatId: '-100500', telegramChatTitle: 'Beginner A — ota-onalar' })

    // The code is used up.
    expect(await connectGroupChat(code, '-100600', 'Other')).toEqual({ status: 'unknown' })

    expect(await groupRecipients(group.id)).toEqual([
      { chatId: '700', studentNames: ['Ali K'] },
      { chatId: '-100500', studentNames: [], groupChat: true },
    ])
  })

  it('posts a SMART game for the whole group in its chat, but not one for picked students', async () => {
    const { group, student, cookie } = await setup()
    await connectGroupChat(await linkOf(group.id, cookie), '-100500', 'Chat')
    const game = {
      kind: 'VOCABULARY',
      title: 'Animals',
      maxPoints: 10,
      secondsPerQuestion: 10,
      words: [
        { word: 'cat', translation: 'mushuk' },
        { word: 'dog', translation: 'it' },
        { word: 'horse', translation: 'ot' },
        { word: 'cow', translation: 'sigir' },
      ],
    }
    for (const studentIds of [null, [student.id]]) {
      const created = await app.inject({ method: 'POST', url: `/groups/${group.id}/smart-games`, headers: { cookie }, payload: { ...game, studentIds } })
      await app.inject({
        method: 'POST',
        url: `/smart-games/${created.json().id}/send`,
        headers: { cookie },
        payload: { deadline: new Date(Date.now() + 3_600_000).toISOString() },
      })
    }
    expect(smartSentTo.map((rs) => rs.map((r) => r.chatId))).toEqual([['700', '-100500'], ['700']])
  })

  it('refuses an expired link, and moves a chat from one group to another', async () => {
    const { group, level, teacher, cookie } = await setup()
    const code = await linkOf(group.id, cookie)
    expect(await connectGroupChat(code, '-100500', 'Chat', new Date(Date.now() + 2 * 3_600_000))).toEqual({ status: 'expired' })

    await connectGroupChat(code, '-100500', 'Chat')
    const other = await prisma.group.create({
      data: { name: 'Beginner B', levelId: level.id, teacherId: teacher.id, scheduleDays: ['TUE'], scheduleTime: '10:00', startDate: new Date() },
    })
    const result = await connectGroupChat(await linkOf(other.id, cookie), '-100500', 'Chat')
    expect(result).toEqual({ status: 'linked', groupName: 'Beginner B', previousGroupName: group.name })
    expect((await prisma.group.findUniqueOrThrow({ where: { id: group.id } })).telegramChatId).toBeNull()
  })

  it('unlinks from the admin panel (the bot leaves), when removed, and follows a supergroup upgrade', async () => {
    const { group, cookie } = await setup()
    await connectGroupChat(await linkOf(group.id, cookie), '-100500', 'Chat')

    await moveGroupChat('-100500', '-100777')
    expect((await prisma.group.findUniqueOrThrow({ where: { id: group.id } })).telegramChatId).toBe('-100777')

    const res = await app.inject({ method: 'DELETE', url: `/groups/${group.id}/telegram-chat`, headers: { cookie } })
    expect(res.statusCode).toBe(200)
    await new Promise((r) => setTimeout(r, 0))
    expect(left).toEqual([{ chatId: '-100777', groupName: group.name }])
    expect((await prisma.group.findUniqueOrThrow({ where: { id: group.id } })).telegramChatId).toBeNull()

    await connectGroupChat(await linkOf(group.id, cookie), '-100888', 'Chat')
    await forgetGroupChat('-100888')
    expect((await prisma.group.findUniqueOrThrow({ where: { id: group.id } })).telegramChatId).toBeNull()
  })

  it('greets a group chat as a whole, naming nobody', () => {
    const text = formatQuizAnnouncement({ title: 'Unit 3', questionCount: 5, maxPoints: 10, deadline: new Date(), studentNames: [] })
    expect(text).toContain('Salom, aziz oʻquvchilar!')
  })
})
