import { daysBetween, type CalendarDay, type SmartWord } from '@tashkurgan/shared'
import { shuffle } from '../smart/rules'

/**
 * Practice -- the games that are always there and worth no points: Takrorlash (revision of what
 * the student got wrong), Kunlik 5 (five questions a day, for a streak) and Juftini top (matching
 * pairs). Pure rules here; the database side is in practice.ts.
 */

/** Days until a card in each box comes back: right answers move it up, so it returns ever later. */
export const REVIEW_INTERVAL_DAYS: Record<number, number> = { 1: 1, 2: 3, 3: 7, 4: 14 }
export const LAST_BOX = 4
export const DAILY_SIZE = 5
/** Of the daily five, at most this many are revision cards; the rest are words from the bank. */
export const DAILY_FROM_REVIEW = 2
export const REVIEW_SESSION_SIZE = 10
export const MATCH_PAIRS = 6
/** At most this many of the matching pairs come from the group's own words, the rest from the level's pack. */
const OWN_WORDS_IN_SET = 3
const WRONG_OPTIONS = 3
const DAY_MS = 86_400_000

export type ReviewStep = { box: number; dueAt: Date; masteredAt: Date | null }

/** Where a card goes after an answer: up a box (or learned, from the last), or back to the start. */
export function nextReview(box: number, correct: boolean, now: Date): ReviewStep {
  if (!correct) return { box: 1, dueAt: new Date(now.getTime() + REVIEW_INTERVAL_DAYS[1] * DAY_MS), masteredAt: null }
  if (box >= LAST_BOX) return { box: LAST_BOX, dueAt: now, masteredAt: now }
  const next = box + 1
  return { box: next, dueAt: new Date(now.getTime() + REVIEW_INTERVAL_DAYS[next] * DAY_MS), masteredAt: null }
}

/** One key per word pair, whichever way round it was met -- so a word is revised once. */
export function wordKey(word: SmartWord): string {
  return `word:${word.word.trim().toLowerCase()}=${word.translation.trim().toLowerCase()}`
}

/** The words, each pair once (first one wins). */
export function uniqueWords(words: SmartWord[]): SmartWord[] {
  const seen = new Set<string>()
  return words.filter((w) => {
    const key = wordKey(w)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Days in a row the Kunlik 5 was done, up to today -- or up to yesterday, when today's isn't done yet. */
export function streakOf(days: CalendarDay[], today: CalendarDay): number {
  const offsets = new Set(days.map((d) => daysBetween(d, today)))
  let start = offsets.has(0) ? 0 : offsets.has(1) ? 1 : -1
  if (start < 0) return 0
  let streak = 0
  while (offsets.has(start)) {
    streak += 1
    start += 1
  }
  return streak
}

export type PracticeQuestion = {
  /** The review card it is, or null for a word straight from the bank. */
  cardId: string | null
  /** Set for a word question: posted back with the result, so a missed word becomes a card. */
  word: SmartWord | null
  /** What to do, shown above the prompt. */
  label: string
  prompt: string
  options: string[]
  answer: string
}

/**
 * A word as a multiple-choice question: sometimes English → Uzbek, sometimes the other way, the
 * wrong options being other words of the bank on the same side.
 */
export function wordQuestion(word: SmartWord, bank: SmartWord[], random: () => number, cardId: string | null = null): PracticeQuestion {
  const reversed = random() < 0.4
  const answer = reversed ? word.word : word.translation
  const side = (w: SmartWord) => (reversed ? w.word : w.translation)
  const others = shuffle(
    [...new Set(bank.map(side))].filter((text) => text.toLowerCase() !== answer.toLowerCase()),
    random,
  ).slice(0, WRONG_OPTIONS)
  return {
    cardId,
    word,
    label: reversed ? 'Inglizchasini top' : 'Tarjimasini top',
    prompt: reversed ? word.translation : word.word,
    options: shuffle([answer, ...others], random),
    answer,
  }
}

/** A revision card as a question: its own options for a test question, the bank's for a word. */
export function cardQuestion(
  card: { id: string; kind: 'WORD' | 'QUESTION'; prompt: string; answer: string; options: string[] },
  bank: SmartWord[],
  random: () => number,
): PracticeQuestion {
  if (card.kind === 'WORD') return wordQuestion({ word: card.prompt, translation: card.answer }, bank, random, card.id)
  return { cardId: card.id, word: null, label: 'Toʻgʻri javobni tanla', prompt: card.prompt, options: shuffle(card.options, random), answer: card.answer }
}

/** `count` words for a game: a few of the group's own first, topped up from the level's pack. */
export function pickWords(own: SmartWord[], pack: SmartWord[], count: number, random: () => number, skip: Set<string> = new Set()): SmartWord[] {
  const fresh = (words: SmartWord[]) => shuffle(words.filter((w) => !skip.has(wordKey(w))), random)
  const mine = fresh(own).slice(0, Math.min(OWN_WORDS_IN_SET, count))
  const taken = new Set(mine.map(wordKey))
  const rest = fresh(pack).filter((w) => !taken.has(wordKey(w)))
  return [...mine, ...rest].slice(0, count)
}
