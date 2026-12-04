import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { prisma } from '@tashkurgan/db'
import {
  MAX_GROUP_WORDS,
  addGroupWords,
  assertCan,
  deleteGroupWords,
  groupWordGroupId,
  listGroupWords,
  smartWordsNotListed,
  updateGroupWord,
} from '@tashkurgan/domain'
import { NotFoundError } from '@tashkurgan/shared'

const pair = z.object({ word: z.string().min(1).max(200), translation: z.string().min(1).max(200) })
const groupIdParams = z.object({ groupId: z.string() })
const idParams = z.object({ id: z.string() })
const addBody = z.object({ words: z.array(pair).min(1).max(MAX_GROUP_WORDS) })
const deleteBody = z.object({ ids: z.array(z.string()).min(1).max(MAX_GROUP_WORDS) })

async function teacherIdOf(groupId: string) {
  const group = await prisma.group.findUnique({ where: { id: groupId }, select: { teacherId: true } })
  if (!group) throw new NotFoundError('Group not found')
  return group.teacherId
}

/** A group's word list (its "Soʻzlar" tab) -- the same permission as its games: its teacher, or an admin. */
export const groupWordRoutes: FastifyPluginAsync = async (app) => {
  app.get('/groups/:groupId/words', { preHandler: app.authenticate }, async (request) => {
    const { groupId } = groupIdParams.parse(request.params)
    assertCan(request.actor!, { resource: 'quiz', action: 'view', ownerTeacherId: await teacherIdOf(groupId) })
    const [words, fromSmart] = await Promise.all([listGroupWords(groupId), smartWordsNotListed(groupId)])
    return { words, fromSmart }
  })

  app.post('/groups/:groupId/words', { preHandler: app.authenticate }, async (request) => {
    const { groupId } = groupIdParams.parse(request.params)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: await teacherIdOf(groupId) })
    return addGroupWords(groupId, addBody.parse(request.body).words)
  })

  app.post('/groups/:groupId/words/delete', { preHandler: app.authenticate }, async (request) => {
    const { groupId } = groupIdParams.parse(request.params)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: await teacherIdOf(groupId) })
    return deleteGroupWords(groupId, deleteBody.parse(request.body).ids)
  })

  app.put('/group-words/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = idParams.parse(request.params)
    assertCan(request.actor!, { resource: 'quiz', action: 'manage', ownerTeacherId: await teacherIdOf(await groupWordGroupId(id)) })
    return updateGroupWord(id, pair.parse(request.body))
  })
}
