import { describe, expect, it } from 'vitest'
import { parseWordList } from '@tashkurgan/shared'
import {
  answerScore,
  bestStreakOf,
  buildVocabularyQuestions,
  maxScore,
  smartPoints,
  streakBonus,
  validateSmartInput,
} from '../src/smart/rules'

/** A repeatable "random" for shuffles. */
function seeded(seed = 1) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

describe('answerScore', () => {
  const limit = 20_000

  it('gives the full 1000 for an instant right answer, the network time forgiven', () => {
    expect(answerScore(true, 0, limit)).toBe(1000)
    expect(answerScore(true, 400, limit)).toBe(1000)
  })

  it('falls to half at the last moment', () => {
    expect(answerScore(true, 10_400, limit)).toBe(750)
    expect(answerScore(true, limit, limit)).toBe(510)
    expect(answerScore(true, limit + 1000, limit)).toBe(500)
  })

  it('gives nothing for a wrong answer, or one past the grace time', () => {
    expect(answerScore(false, 100, limit)).toBe(0)
    expect(answerScore(true, limit + 2001, limit)).toBe(0)
  })
})

describe('streaks and the final points', () => {
  it('adds a bonus from the third right answer in a row', () => {
    expect([1, 2, 3, 4].map(streakBonus)).toEqual([0, 0, 100, 100])
    expect(bestStreakOf([true, true, false, true, true, true])).toBe(3)
  })

  it('turns a perfect play into the full points and others into their share', () => {
    expect(maxScore(10)).toBe(10_000 + 8 * 100)
    expect(smartPoints(20, maxScore(10), 10)).toBe(20)
    expect(smartPoints(20, maxScore(10) / 2, 10)).toBe(10)
    expect(smartPoints(20, 0, 10)).toBe(0)
    // Rounded to a half point, like test points.
    expect(smartPoints(20, 3333, 10)).toBe(6)
  })
})

describe('vocabulary questions', () => {
  const words = [
    { word: 'apple', translation: 'olma' },
    { word: 'cat', translation: 'mushuk' },
    { word: 'dog', translation: 'it' },
    { word: 'house', translation: 'uy' },
    { word: 'book', translation: 'kitob' },
  ]

  it('asks every other word the other way round, with words from the same side as wrong answers', () => {
    const questions = buildVocabularyQuestions(words, seeded())
    expect(questions.map((q) => q.text)).toEqual(['apple', 'mushuk', 'dog', 'uy', 'book'])

    const [first, second] = questions
    expect(first.options).toHaveLength(4)
    expect(first.options.filter((o) => o.isCorrect).map((o) => o.text)).toEqual(['olma'])
    expect(first.options.every((o) => words.some((w) => w.translation === o.text))).toBe(true)
    expect(second.options.filter((o) => o.isCorrect).map((o) => o.text)).toEqual(['cat'])
    expect(second.options.every((o) => words.some((w) => w.word === o.text))).toBe(true)
  })

  it('never offers the right answer twice, even when two words share a translation', () => {
    const [q] = buildVocabularyQuestions(
      [
        { word: 'big', translation: 'katta' },
        { word: 'large', translation: 'Katta' },
        { word: 'small', translation: 'kichik' },
        { word: 'tall', translation: 'baland' },
      ],
      seeded(),
    )
    expect(q.options.filter((o) => o.text.toLowerCase() === 'katta')).toHaveLength(1)
  })
})

describe('parseWordList', () => {
  it('reads the usual ways a pair is written, and points at lines it cannot read', () => {
    const { words, errors } = parseWordList(`1. apple - olma
2) ice-cream — muzqaymoq
- cat: mushuk
**dog** = it

just a line`)
    expect(words).toEqual([
      { word: 'apple', translation: 'olma' },
      { word: 'ice-cream', translation: 'muzqaymoq' },
      { word: 'cat', translation: 'mushuk' },
      { word: 'dog', translation: 'it' },
    ])
    expect(errors).toEqual([6])
  })
})

describe('validateSmartInput', () => {
  const base = { title: 'Animals', maxPoints: 20, secondsPerQuestion: 20 }

  it('needs at least four words for a vocabulary game', () => {
    expect(() => validateSmartInput({ ...base, kind: 'VOCABULARY', words: [{ word: 'a', translation: 'b' }] })).toThrow(/at least 4 words/)
  })

  it('only takes the times the soundtracks are cut to', () => {
    const questions = [{ text: 'Q', options: [{ text: 'a', isCorrect: true }, { text: 'b', isCorrect: false }] }]
    expect(() => validateSmartInput({ ...base, secondsPerQuestion: 15, kind: 'TEST', questions })).toThrow(/5, 10, 20, 30, 60 seconds/)
    expect(() => validateSmartInput({ ...base, kind: 'TEST', questions })).not.toThrow()
  })
})
