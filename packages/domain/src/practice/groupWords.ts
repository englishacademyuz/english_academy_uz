import { prisma } from '@tashkurgan/db'
import { ConflictError, NotFoundError, ValidationError, type SmartWord } from '@tashkurgan/shared'
import { uniqueWords, wordKey } from './rules'

/**
 * A group's own word list, kept by its teacher: the words the group's students practise first.
 * Pasted in bulk (from an AI's answer, say), added one by one, or taken over from the group's
 * SMART word games.
 */

export const MAX_GROUP_WORDS = 2000
const MAX_WORD_LENGTH = 200

function clean(word: SmartWord): SmartWord {
  const out = { word: word.word.trim(), translation: word.translation.trim() }
  if (!out.word || !out.translation) throw new ValidationError('A word and its translation are both required')
  if (out.word.length > MAX_WORD_LENGTH || out.translation.length > MAX_WORD_LENGTH) throw new ValidationError('A word is too long')
  return out
}

export async function listGroupWords(groupId: string) {
  return prisma.groupWord.findMany({
    where: { groupId },
    select: { id: true, word: true, translation: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { word: 'asc' }],
  })
}

/** The words of the group's SMART word games that aren't on its list yet -- offered to take over. */
export async function smartWordsNotListed(groupId: string): Promise<SmartWord[]> {
  const [games, listed] = await Promise.all([
    prisma.smartGame.findMany({ where: { groupId, kind: 'VOCABULARY' }, select: { words: true }, orderBy: { createdAt: 'desc' } }),
    prisma.groupWord.findMany({ where: { groupId }, select: { key: true } }),
  ])
  const keys = new Set(listed.map((w) => w.key))
  const words = games.flatMap((g) => (Array.isArray(g.words) ? (g.words as SmartWord[]) : []))
  return uniqueWords(words).filter((w) => !keys.has(wordKey(w)))
}

/** Adds words to the list; a pair already on it is skipped. */
export async function addGroupWords(groupId: string, words: SmartWord[]) {
  const fresh = uniqueWords(words.map(clean))
  const count = await prisma.groupWord.count({ where: { groupId } })
  if (count + fresh.length > MAX_GROUP_WORDS) {
    throw new ValidationError(`A group can have at most ${MAX_GROUP_WORDS} words`)
  }
  const { count: added } = await prisma.groupWord.createMany({
    data: fresh.map((w) => ({ groupId, key: wordKey(w), ...w })),
    skipDuplicates: true,
  })
  return { added, skipped: words.length - added }
}

export async function groupWordGroupId(wordId: string) {
  const word = await prisma.groupWord.findUnique({ where: { id: wordId }, select: { groupId: true } })
  if (!word) throw new NotFoundError('Word not found')
  return word.groupId
}

/** Fixes a word or its translation. */
export async function updateGroupWord(wordId: string, word: SmartWord) {
  const groupId = await groupWordGroupId(wordId)
  const next = clean(word)
  const key = wordKey(next)
  const clash = await prisma.groupWord.findFirst({ where: { groupId, key, id: { not: wordId } } })
  if (clash) throw new ConflictError('This word is already on the list')
  return prisma.groupWord.update({
    where: { id: wordId },
    data: { ...next, key },
    select: { id: true, word: true, translation: true, createdAt: true },
  })
}

export async function deleteGroupWords(groupId: string, ids: string[]) {
  const { count } = await prisma.groupWord.deleteMany({ where: { groupId, id: { in: ids } } })
  return { deleted: count }
}
