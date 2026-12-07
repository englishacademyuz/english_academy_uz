import { SMART_SECONDS_MAX, SMART_SECONDS_MIN, ValidationError, isSmartSeconds, roundPoints, type SmartWord } from '@tashkurgan/shared'

export type { SmartWord }

/**
 * SMART's rules, kept pure (no database) so they can be tested on their own: how one answer
 * scores, how a play's score turns into the teacher's points, and how a word list becomes
 * questions.
 */

/** A right answer scores between these: the full amount at once, half at the last moment. */
export const ANSWER_MAX = 1000
export const ANSWER_MIN = 500
/** From the third right answer in a row, each adds this much on top. */
export const STREAK_BONUS = 100
export const STREAK_FROM = 3
/**
 * The time a request spends on the way, given back before scoring -- and how late after the
 * timer an answer is still taken. The server keeps the clock, so a slow connection would
 * otherwise cost a child points they earned.
 */
export const LATENCY_ALLOWANCE_MS = 400
export const LATE_GRACE_MS = 2000

export const MIN_WORDS = 4
export const MAX_QUESTIONS = 60
const MIN_OPTIONS = 2
const MAX_OPTIONS = 6
/** A vocabulary question offers the right word and this many others. */
const VOCABULARY_WRONG = 3

/** One answer's base score: 0 when wrong or too late, else 500-1000 by how fast it came. */
export function answerScore(isCorrect: boolean, elapsedMs: number, limitMs: number): number {
  if (!isCorrect || elapsedMs > limitMs + LATE_GRACE_MS) return 0
  const used = Math.min(Math.max(elapsedMs - LATENCY_ALLOWANCE_MS, 0), limitMs) / limitMs
  return Math.round(ANSWER_MAX - (ANSWER_MAX - ANSWER_MIN) * used)
}

/** The bonus for a right answer that makes the streak `streak` long (this answer included). */
export function streakBonus(streak: number): number {
  return streak >= STREAK_FROM ? STREAK_BONUS : 0
}

/** The best possible score: every answer right and instant, the streak never broken. */
export function maxScore(questionCount: number): number {
  return questionCount * ANSWER_MAX + Math.max(0, questionCount - (STREAK_FROM - 1)) * STREAK_BONUS
}

/** The play's share of the best possible score, as the teacher's points -- rounded to a half, like test points. */
export function smartPoints(maxPoints: number, score: number, questionCount: number): number {
  const best = maxScore(questionCount)
  if (best === 0) return 0
  return roundPoints((maxPoints * Math.min(score, best)) / best)
}

/** The longest run of right answers, in the order they were given. */
export function bestStreakOf(results: boolean[]): number {
  let best = 0
  let run = 0
  for (const right of results) {
    run = right ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

/** Fisher-Yates, on a copy. `random` is injectable so tests are repeatable. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export type SmartQuestionInput = { text: string; options: Array<{ text: string; isCorrect: boolean }> }

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * A word list as questions. Every other word is asked the other way round (the translation,
 * pick the English word), and each question's wrong answers are other words from the same
 * list, on the same side -- so they look just as plausible.
 */
export function buildVocabularyQuestions(words: SmartWord[], random: () => number = Math.random): SmartQuestionInput[] {
  return words.map((pair, i) => {
    const forward = i % 2 === 0
    const ask = forward ? pair.word : pair.translation
    const right = forward ? pair.translation : pair.word
    const others = words
      .filter((_, j) => j !== i)
      .map((w) => (forward ? w.translation : w.word))
      .filter((text, k, all) => !sameText(text, right) && all.findIndex((t) => sameText(t, text)) === k)
    const wrong = shuffle(others, random).slice(0, VOCABULARY_WRONG)
    return {
      text: ask.trim(),
      options: shuffle(
        [{ text: right.trim(), isCorrect: true }, ...wrong.map((text) => ({ text: text.trim(), isCorrect: false }))],
        random,
      ),
    }
  })
}

export type SmartGameInput = {
  title: string
  maxPoints: number
  secondsPerQuestion: number
  /** Who it is for: null or left out -- the whole group; else only these students of the group. */
  studentIds?: string[] | null
} & ({ kind: 'VOCABULARY'; words: SmartWord[] } | { kind: 'TEST'; questions: SmartQuestionInput[] })

export function validateSmartInput(input: SmartGameInput): void {
  if (!input.title.trim()) throw new ValidationError('Game title is required')
  if (!Number.isInteger(input.maxPoints) || input.maxPoints < 0) {
    throw new ValidationError('Points must be a whole number, 0 or more')
  }
  if (!isSmartSeconds(input.secondsPerQuestion)) {
    throw new ValidationError(`Time per question must be a whole number of seconds, ${SMART_SECONDS_MIN} to ${SMART_SECONDS_MAX}`)
  }

  if (input.kind === 'VOCABULARY') {
    if (input.words.length < MIN_WORDS) throw new ValidationError(`A vocabulary game needs at least ${MIN_WORDS} words`)
    if (input.words.length > MAX_QUESTIONS) throw new ValidationError(`A game can have at most ${MAX_QUESTIONS} questions`)
    input.words.forEach((w, i) => {
      if (!w.word.trim() || !w.translation.trim()) throw new ValidationError(`Word ${i + 1} needs both the word and its translation`)
    })
    return
  }

  if (input.questions.length === 0) throw new ValidationError('A game needs at least one question')
  if (input.questions.length > MAX_QUESTIONS) throw new ValidationError(`A game can have at most ${MAX_QUESTIONS} questions`)
  input.questions.forEach((question, i) => {
    const n = i + 1
    if (!question.text.trim()) throw new ValidationError(`Question ${n} has no text`)
    if (question.options.length < MIN_OPTIONS || question.options.length > MAX_OPTIONS) {
      throw new ValidationError(`Question ${n} needs ${MIN_OPTIONS}-${MAX_OPTIONS} options`)
    }
    if (question.options.some((o) => !o.text.trim())) throw new ValidationError(`Question ${n} has an empty option`)
    if (question.options.filter((o) => o.isCorrect).length !== 1) {
      throw new ValidationError(`Question ${n} needs exactly one correct option`)
    }
  })
}

/** The questions a game's input stands for -- written ones as they are, a word list turned into questions. */
export function questionsOf(input: SmartGameInput, random: () => number = Math.random): SmartQuestionInput[] {
  return input.kind === 'VOCABULARY' ? buildVocabularyQuestions(input.words, random) : input.questions
}
