import { prisma } from '@tashkurgan/db'
import { tashkentToday, calendarDayOf, toStoredDate, type SmartWord } from '@tashkurgan/shared'
import { shuffle } from '../smart/rules'
import { smartGameFor } from '../smart/smart'
import {
  DAILY_FROM_REVIEW,
  DAILY_SIZE,
  MATCH_PAIRS,
  REVIEW_SESSION_SIZE,
  cardQuestion,
  nextReview,
  pickWords,
  streakOf,
  uniqueWords,
  wordKey,
  wordQuestion,
  type PracticeQuestion,
} from './rules'
import { WORD_PACKS, packForLevel } from './wordPacks'

/**
 * Practice for one student, from their word bank: their group's word list (kept by the teacher)
 * and the words of its finished SMART word games, then their level's built-in pack, and the review cards made from what they got wrong.
 * Nothing here is worth points -- it never touches the ledger -- so answers are checked on the
 * phone and only the results come back.
 */

/** A game the student can no longer play is over -- its answers may be shown and revised. */
const closed = (now: Date) => ({ status: 'SENT' as const, OR: [{ deadline: null }, { deadline: { lte: now } }] })

export type WordBank = { own: SmartWord[]; pack: SmartWord[] }

/**
 * The words this student practises with: the group's list first. A SMART word game's words join once it's over, or once
 * they have played it -- not before, so nobody gets to rehearse an open game ahead of the group.
 */
export async function studentWordBank(studentId: string, now = new Date()): Promise<WordBank> {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, status: 'ACTIVE' },
    select: {
      group: {
        select: {
          level: { select: { name: true } },
          words: { select: { word: true, translation: true } },
          smartGames: {
            where: {
              kind: 'VOCABULARY',
              status: 'SENT',
              OR: [{ deadline: { lte: now } }, { plays: { some: { studentId, completedAt: { not: null } } } }],
              // Only games given to this student: a game for the group's stronger students stays theirs.
              AND: [smartGameFor(studentId)],
            },
            select: { words: true },
            orderBy: { sentAt: 'desc' },
          },
        },
      },
    },
  })
  const own = enrollments.flatMap((e) => [
    ...e.group.words,
    ...e.group.smartGames.flatMap((g) => (Array.isArray(g.words) ? (g.words as SmartWord[]) : [])),
  ])
  const packs = new Set(enrollments.map((e) => packForLevel(e.group.level.name)))
  if (packs.size === 0) packs.add('elementary')
  return { own: uniqueWords(own), pack: uniqueWords([...packs].flatMap((p) => WORD_PACKS[p])) }
}

const everyWord = (bank: WordBank) => uniqueWords([...bank.own, ...bank.pack])

/**
 * Turns the student's wrong answers in finished tests and SMART games into review cards (once
 * each). A missed SMART word becomes a word card -- revised from either side, like the bank's.
 */
export async function syncReviewCards(studentId: string, now = new Date()) {
  const [quizAnswers, smartAnswers] = await Promise.all([
    prisma.quizAnswer.findMany({
      where: { isCorrect: false, attempt: { studentId }, question: { quiz: closed(now) } },
      select: { question: { select: { id: true, text: true, options: { orderBy: { position: 'asc' }, select: { text: true, isCorrect: true } } } } },
    }),
    prisma.smartAnswer.findMany({
      where: { isCorrect: false, play: { studentId }, question: { game: closed(now) } },
      select: {
        question: {
          select: {
            id: true,
            text: true,
            options: { orderBy: { position: 'asc' }, select: { text: true, isCorrect: true } },
            game: { select: { kind: true, words: true } },
          },
        },
      },
    }),
  ])

  type Card = { kind: 'WORD' | 'QUESTION'; key: string; prompt: string; answer: string; options: string[] }
  const cards: Card[] = []
  const asQuestion = (prefix: string, q: { id: string; text: string; options: Array<{ text: string; isCorrect: boolean }> }) => {
    const right = q.options.find((o) => o.isCorrect)
    if (right) cards.push({ kind: 'QUESTION', key: `${prefix}:${q.id}`, prompt: q.text, answer: right.text, options: q.options.map((o) => o.text) })
  }

  for (const { question } of quizAnswers) asQuestion('quiz', question)
  for (const { question } of smartAnswers) {
    const right = question.options.find((o) => o.isCorrect)
    const words = Array.isArray(question.game.words) ? (question.game.words as SmartWord[]) : []
    const pair =
      question.game.kind === 'VOCABULARY' && right
        ? words.find((w) => (w.word === question.text && w.translation === right.text) || (w.translation === question.text && w.word === right.text))
        : undefined
    if (pair) cards.push({ kind: 'WORD', key: wordKey(pair), prompt: pair.word, answer: pair.translation, options: [] })
    else asQuestion('smart', question)
  }

  if (cards.length === 0) return
  await prisma.reviewCard.createMany({
    data: cards.map((c) => ({ ...c, studentId, dueAt: now })),
    skipDuplicates: true,
  })
}

async function streak(studentId: string, now: Date) {
  const days = await prisma.practiceDay.findMany({ where: { studentId }, select: { day: true }, orderBy: { day: 'desc' }, take: 400 })
  return streakOf(days.map((d) => calendarDayOf(d.day)), tashkentToday(now))
}

export type PracticeSummary = {
  streak: number
  doneToday: boolean
  /** Review cards waiting now. */
  dueCount: number
  /** Cards still being learned, and those learned. */
  learningCount: number
  masteredCount: number
  wordCount: number
}

/** The Mashq tab's practice card: the streak, whether today's five are done, what waits for revision. */
export async function practiceSummary(studentId: string, now = new Date()): Promise<PracticeSummary> {
  await syncReviewCards(studentId, now)
  const today = toStoredDate(tashkentToday(now))
  const [days, doneToday, dueCount, learningCount, masteredCount, bank] = await Promise.all([
    streak(studentId, now),
    prisma.practiceDay.count({ where: { studentId, day: today } }),
    prisma.reviewCard.count({ where: { studentId, masteredAt: null, dueAt: { lte: now } } }),
    prisma.reviewCard.count({ where: { studentId, masteredAt: null } }),
    prisma.reviewCard.count({ where: { studentId, masteredAt: { not: null } } }),
    studentWordBank(studentId, now),
  ])
  return { streak: days, doneToday: doneToday > 0, dueCount, learningCount, masteredCount, wordCount: everyWord(bank).length }
}

/** Takrorlash: the cards that are due, oldest first, as questions. */
export async function reviewSession(studentId: string, now = new Date(), random: () => number = Math.random) {
  await syncReviewCards(studentId, now)
  const [due, dueCount, bank] = await Promise.all([
    prisma.reviewCard.findMany({
      where: { studentId, masteredAt: null, dueAt: { lte: now } },
      orderBy: { dueAt: 'asc' },
      take: REVIEW_SESSION_SIZE,
    }),
    prisma.reviewCard.count({ where: { studentId, masteredAt: null, dueAt: { lte: now } } }),
    studentWordBank(studentId, now),
  ])
  const nextDue = due.length
    ? null
    : await prisma.reviewCard.findFirst({ where: { studentId, masteredAt: null }, orderBy: { dueAt: 'asc' }, select: { dueAt: true } })
  const words = everyWord(bank)
  return {
    dueCount,
    nextDueAt: nextDue?.dueAt ?? null,
    questions: shuffle(due, random).map((card) => cardQuestion(card, words, random)),
  }
}

export type PracticeResult = { cardId?: string | null; word?: SmartWord | null; correct: boolean }

/** Moves the answered cards along their schedule; a missed word with no card yet gets one. */
async function applyResults(studentId: string, results: PracticeResult[], now: Date) {
  const cardIds = results.flatMap((r) => (r.cardId ? [r.cardId] : []))
  const cards = await prisma.reviewCard.findMany({ where: { studentId, id: { in: cardIds }, masteredAt: null } })
  const byId = new Map(cards.map((c) => [c.id, c]))
  let mastered = 0

  for (const result of results) {
    const card = result.cardId ? byId.get(result.cardId) : undefined
    if (card) {
      const step = nextReview(card.box, result.correct, now)
      if (step.masteredAt) mastered += 1
      await prisma.reviewCard.update({ where: { id: card.id }, data: step })
    } else if (!result.cardId && result.word && !result.correct) {
      // Met in Kunlik 5 and missed: revised from tomorrow (it was just shown with its answer).
      const word = { word: result.word.word.trim(), translation: result.word.translation.trim() }
      if (!word.word || !word.translation) continue
      const step = nextReview(1, false, now)
      await prisma.reviewCard.upsert({
        where: { studentId_key: { studentId, key: wordKey(word) } },
        create: { studentId, kind: 'WORD', key: wordKey(word), prompt: word.word, answer: word.translation, options: [], ...step },
        update: { box: 1, dueAt: step.dueAt, masteredAt: null },
      })
    }
  }
  return mastered
}

/** The end of a Takrorlash round. */
export async function finishReview(studentId: string, results: PracticeResult[], now = new Date()) {
  const mastered = await applyResults(
    studentId,
    results.filter((r) => r.cardId),
    now,
  )
  const dueCount = await prisma.reviewCard.count({ where: { studentId, masteredAt: null, dueAt: { lte: now } } })
  return { mastered, dueCount }
}

/** Kunlik 5: up to two due revision cards, the rest words from the bank. */
export async function dailyChallenge(studentId: string, now = new Date(), random: () => number = Math.random) {
  await syncReviewCards(studentId, now)
  const today = toStoredDate(tashkentToday(now))
  const [cards, bank, done, days] = await Promise.all([
    prisma.reviewCard.findMany({ where: { studentId, masteredAt: null, dueAt: { lte: now } }, orderBy: { dueAt: 'asc' }, take: DAILY_FROM_REVIEW }),
    studentWordBank(studentId, now),
    prisma.practiceDay.findUnique({ where: { studentId_day: { studentId, day: today } } }),
    streak(studentId, now),
  ])
  const words = everyWord(bank)
  const skip = new Set(cards.filter((c) => c.kind === 'WORD').map((c) => wordKey({ word: c.prompt, translation: c.answer })))
  const picked = pickWords(bank.own, bank.pack, DAILY_SIZE - cards.length, random, skip)
  const questions: PracticeQuestion[] = shuffle(
    [...cards.map((c) => cardQuestion(c, words, random)), ...picked.map((w) => wordQuestion(w, words, random))],
    random,
  )
  return { doneToday: !!done, streak: days, questions }
}

/** Today's five done: the day counts for the streak (a replay keeps the better score). */
export async function finishDaily(studentId: string, results: PracticeResult[], now = new Date()) {
  const correct = results.filter((r) => r.correct).length
  const day = toStoredDate(tashkentToday(now))
  await applyResults(studentId, results, now)
  const existing = await prisma.practiceDay.findUnique({ where: { studentId_day: { studentId, day } } })
  if (!existing) await prisma.practiceDay.create({ data: { studentId, day, correct, total: results.length } })
  else if (correct > existing.correct) await prisma.practiceDay.update({ where: { studentId_day: { studentId, day } }, data: { correct } })
  return { correct, total: results.length, streak: await streak(studentId, now), firstToday: !existing }
}

/**
 * Juftini top: word pairs to match -- a few of the group's own, the rest from the level's pack.
 * No two cards on the table read the same ("moon" and "month" are both "oy").
 */
export async function matchPairs(studentId: string, now = new Date(), random: () => number = Math.random) {
  const bank = await studentWordBank(studentId, now)
  const seen = new Set<string>()
  const pairs = pickWords(bank.own, bank.pack, MATCH_PAIRS * 3, random)
    .filter((w) => {
      const sides = [`en:${w.word.toLowerCase()}`, `uz:${w.translation.toLowerCase()}`]
      if (sides.some((s) => seen.has(s))) return false
      sides.forEach((s) => seen.add(s))
      return true
    })
    .slice(0, MATCH_PAIRS)
  return { pairs }
}
