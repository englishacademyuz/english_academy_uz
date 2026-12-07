import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { prisma } from '@tashkurgan/db'
import {
  MAX_QUESTIONS,
  assertCan,
  closeSmartGame,
  createSmartGame,
  deleteSmartDraft,
  getSmartGameWithResults,
  listGroupSmartGames,
  sendSmartGame,
  setSmartGameStudents,
  updateSmartDraft,
  type Recipient,
} from '@tashkurgan/domain'
import { NotFoundError, SMART_SECONDS_MAX, SMART_SECONDS_MIN, isSmartSeconds } from '@tashkurgan/shared'

export type SmartAnnouncement = {
  gameId: string
  title: string
  kind: 'VOCABULARY' | 'TEST'
  questionCount: number
  maxPoints: number
  deadline: Date
}

/** Delivers "a new SMART game" to Telegram chats -- the bot in production, a no-op or spy in tests. */
export type SmartNotifier = (recipients: Recipient[], game: SmartAnnouncement) => Promise<void>

const common = {
  title: z.string().min(1),
  maxPoints: z.number().int().min(0),
  secondsPerQuestion: z.number().int().refine(isSmartSeconds, { message: `${SMART_SECONDS_MIN} to ${SMART_SECONDS_MAX} seconds` }),
  // Who it is for: null or left out -- the whole group.
  studentIds: z.array(z.string().min(1)).max(500).nullable().optional(),
}

const gameSchema = z.discriminatedUnion('kind', [
  z.object({
    ...common,
    kind: z.literal('VOCABULARY'),
    words: z.array(z.object({ word: z.string().min(1), translation: z.string().min(1) })).min(1).max(MAX_QUESTIONS),
  }),
  z.object({
    ...common,
    kind: z.literal('TEST'),
    questions: z
      .array(
        z.object({
          text: z.string().min(1),
          options: z.array(z.object({ text: z.string().min(1), isCorrect: z.boolean() })).min(2).max(6),
        }),
      )
      .min(1)
      .max(MAX_QUESTIONS),
  }),
])

const sendSchema = z.object({ deadline: z.coerce.date() })
const studentsSchema = z.object({ studentIds: z.array(z.string().min(1)).max(500).nullable() })
const groupIdParams = z.object({ groupId: z.string() })
const gameIdParams = z.object({ id: z.string() })

async function requireGroup(groupId: string) {
  const group = await prisma.group.findUnique({ where: { id: groupId } })
  if (!group) throw new NotFoundError('Group not found')
  return group
}

async function requireGameGroup(gameId: string) {
  const game = await prisma.smartGame.findUnique({ where: { id: gameId }, include: { group: true } })
  if (!game) throw new NotFoundError('Game not found')
  return game.group
}

const announcementOf = (
  game: { id: string; title: string; kind: 'VOCABULARY' | 'TEST'; maxPoints: number; _count: { questions: number } },
  deadline: Date,
): SmartAnnouncement => ({
  gameId: game.id,
  title: game.title,
  kind: game.kind,
  questionCount: game._count.questions,
  maxPoints: game.maxPoints,
  deadline,
})

/** The teacher's side of SMART -- the same permission as tests: the group's teacher, or an admin. */
export const smartGameRoutes: FastifyPluginAsync<{ notifier?: SmartNotifier }> = async (app, opts) => {
  const notify: SmartNotifier = opts.notifier ?? (async () => {})

  app.get('/groups/:groupId/smart-games', { preHandler: app.authenticate }, async (request) => {
    const { groupId } = groupIdParams.parse(request.params)
    const group = await requireGroup(groupId)
    assertCan(request.actor!, { resource: 'quiz', action: 'view', ownerTeacherId: group.teacherId })
    return listGroupSmartGames(groupId)
  })

  app.post('/groups/:groupId/smart-games', { preHandler: app.authenticate }, async (request) => {
    const { groupId } = groupIdParams.parse(request.params)
    const group = await requireGroup(groupId)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: group.teacherId })
    const game = await createSmartGame(groupId, gameSchema.parse(request.body))
    return getSmartGameWithResults(game.id)
  })

  app.get('/smart-games/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = gameIdParams.parse(request.params)
    const group = await requireGameGroup(id)
    assertCan(request.actor!, { resource: 'quiz', action: 'view', ownerTeacherId: group.teacherId })
    return getSmartGameWithResults(id)
  })

  app.put('/smart-games/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = gameIdParams.parse(request.params)
    const group = await requireGameGroup(id)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: group.teacherId })
    await updateSmartDraft(id, gameSchema.parse(request.body))
    return getSmartGameWithResults(id)
  })

  app.delete('/smart-games/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = gameIdParams.parse(request.params)
    const group = await requireGameGroup(id)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: group.teacherId })
    await deleteSmartDraft(id)
    return { ok: true }
  })

  app.post('/smart-games/:id/send', { preHandler: app.authenticate }, async (request) => {
    const { id } = gameIdParams.parse(request.params)
    const group = await requireGameGroup(id)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: group.teacherId })
    const { deadline } = sendSchema.parse(request.body)

    const { game, recipients } = await sendSmartGame(id, deadline)
    // In the background: the game is already open in the Mini App, so a slow Telegram mustn't fail the send.
    notify(recipients, announcementOf(game, deadline)).catch((err) => request.log.error({ err, gameId: game.id }, 'SMART announcement failed'))

    return { id: game.id, status: game.status, deadline: game.deadline, notifiedChats: recipients.length }
  })

  // Who the game is for -- also after it was sent; students it newly reaches are told while it's open.
  app.put('/smart-games/:id/students', { preHandler: app.authenticate }, async (request) => {
    const { id } = gameIdParams.parse(request.params)
    const group = await requireGameGroup(id)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: group.teacherId })
    const { studentIds } = studentsSchema.parse(request.body)

    const { game, recipients } = await setSmartGameStudents(id, studentIds)
    if (recipients.length && game.deadline) {
      notify(recipients, announcementOf(game, game.deadline)).catch((err) =>
        request.log.error({ err, gameId: game.id }, 'SMART announcement failed'),
      )
    }
    return getSmartGameWithResults(id)
  })

  app.post('/smart-games/:id/close', { preHandler: app.authenticate }, async (request) => {
    const { id } = gameIdParams.parse(request.params)
    const group = await requireGameGroup(id)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: group.teacherId })
    await closeSmartGame(id)
    return getSmartGameWithResults(id)
  })
}
