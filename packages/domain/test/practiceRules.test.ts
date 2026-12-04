import { describe, expect, it } from 'vitest'
import {
  LAST_BOX,
  WORD_PACKS,
  nextReview,
  packForLevel,
  pickWords,
  streakOf,
  wordKey,
  wordQuestion,
} from '../src'

const DAY = 86_400_000
const now = new Date('2026-12-04T10:00:00Z')

// A fixed "random" so shuffles and directions are repeatable.
function seeded(seed = 1) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

describe('nextReview (Leitner boxes)', () => {
  it('moves a right answer up a box, further away each time', () => {
    expect(nextReview(1, true, now)).toEqual({ box: 2, dueAt: new Date(now.getTime() + 3 * DAY), masteredAt: null })
    expect(nextReview(2, true, now)).toEqual({ box: 3, dueAt: new Date(now.getTime() + 7 * DAY), masteredAt: null })
    expect(nextReview(3, true, now)).toEqual({ box: 4, dueAt: new Date(now.getTime() + 14 * DAY), masteredAt: null })
  })

  it('counts a word learned when it is right in the last box', () => {
    expect(nextReview(LAST_BOX, true, now).masteredAt).toEqual(now)
  })

  it('sends a wrong answer back to box 1, due tomorrow', () => {
    expect(nextReview(3, false, now)).toEqual({ box: 1, dueAt: new Date(now.getTime() + DAY), masteredAt: null })
  })
})

describe('streakOf', () => {
  const today = { year: 2026, month: 12, day: 4 }
  const day = (d: number, month = 12) => ({ year: 2026, month, day: d })

  it('counts the days in a row up to today', () => {
    expect(streakOf([day(4), day(3), day(2), day(30, 11)], today)).toBe(3)
  })

  it('keeps yesterday’s streak alive until today is over', () => {
    expect(streakOf([day(3), day(2)], today)).toBe(2)
  })

  it('is broken by a missed day', () => {
    expect(streakOf([day(2), day(1)], today)).toBe(0)
    expect(streakOf([], today)).toBe(0)
  })

  it('runs across a month end', () => {
    expect(streakOf([day(1), day(30, 11), day(29, 11)], { year: 2026, month: 12, day: 1 })).toBe(3)
  })
})

describe('wordQuestion', () => {
  const bank = WORD_PACKS.starter

  it('offers the right answer among three others from the same side, never twice', () => {
    const random = seeded(7)
    for (let i = 0; i < 20; i++) {
      const q = wordQuestion(bank[i], bank, random)
      expect(q.options).toHaveLength(4)
      expect(q.options).toContain(q.answer)
      expect(new Set(q.options.map((o) => o.toLowerCase())).size).toBe(4)
      const english = q.label === 'Inglizchasini top'
      expect(q.prompt).toBe(english ? bank[i].translation : bank[i].word)
      expect(q.answer).toBe(english ? bank[i].word : bank[i].translation)
    }
  })
})

describe('pickWords', () => {
  const own = [
    { word: 'lion', translation: 'sher' },
    { word: 'tiger', translation: 'yoʻlbars' },
    { word: 'wolf', translation: 'boʻri' },
    { word: 'bear', translation: 'ayiq' },
  ]

  it('takes the group’s own words first and tops up from the pack', () => {
    const words = pickWords(own, WORD_PACKS.elementary, 5, seeded(3))
    expect(words).toHaveLength(5)
    expect(words.filter((w) => own.includes(w))).toHaveLength(4)
    expect(pickWords(own, WORD_PACKS.elementary, 3, seeded(3)).every((w) => own.includes(w))).toBe(true)
  })

  it('leaves out the words asked to skip', () => {
    const words = pickWords(own, [], 4, seeded(3), new Set(own.slice(0, 2).map(wordKey)))
    expect(words.map((w) => w.word).sort()).toEqual(['bear', 'wolf'])
  })
})

describe('packForLevel', () => {
  it('matches a level name to a pack', () => {
    expect(packForLevel('Pre-Intermediate 2')).toBe('preIntermediate')
    expect(packForLevel('Intermediate 01')).toBe('intermediate')
    expect(packForLevel('Kids Starter')).toBe('starter')
    expect(packForLevel('Elementary')).toBe('elementary')
    expect(packForLevel('Guruh A')).toBe('elementary')
  })

  it('has well-formed packs', () => {
    for (const pack of Object.values(WORD_PACKS)) {
      expect(pack.length).toBeGreaterThanOrEqual(50)
      for (const w of pack) {
        expect(w.word).toMatch(/\S/)
        expect(w.translation).toMatch(/\S/)
        expect(w.translation).not.toMatch(/'/)
      }
    }
  })
})
