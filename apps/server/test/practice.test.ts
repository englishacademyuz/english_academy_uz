import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@tashkurgan/db'
import { answerSmartQuestion, finishDaily, playSmartGame } from '@tashkurgan/domain'
import { buildApp } from '../src/app'
import { TEST_BOT_TOKEN, loginAs, miniAppAuth, resetDb, seedAcademicStructure } from './helpers'

const WORDS = [
  { word: 'lion', translation: 'sher' },
  { word: 'tiger', translation: 'yoʻlbars' },
  { word: 'wolf', translation: 'boʻri' },
  { word: 'bear', translation: 'ayiq' },
]

type Question = { cardId: string | null; word: { word: string; translation: string } | null; prompt: string; options: string[]; answer: string }

describe('Practice', () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  beforeAll(async () => {
    app = await buildApp({ telegramBotToken: TEST_BOT_TOKEN, smartNotifier: async () => {} })
  })

  afterEach(async () => {
    await resetDb()
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  async function linkedStudent() {
    const seeded = await seedAcademicStructure()
    await prisma.telegramLink.create({ data: { chatId: '700', studentId: seeded.student.id } })
    const cookie = await loginAs(app, 'teacher1', 'teacher12345')
    return { ...seeded, cookie }
  }

  const get = (url: string) => app.inject({ method: 'GET', url, headers: miniAppAuth(700) })
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, headers: miniAppAuth(700), payload })

  it('has words to practise from day one, from the level’s pack', async () => {
    await linkedStudent()
    const summary = (await get('/student/practice')).json()
    expect(summary).toEqual(expect.objectContaining({ streak: 0, doneToday: false, dueCount: 0 }))
    expect(summary.wordCount).toBeGreaterThanOrEqual(50)

    const daily = (await get('/student/practice/daily')).json()
    expect(daily.questions).toHaveLength(5)
    for (const q of daily.questions as Question[]) expect(q.options).toContain(q.answer)

    const match = (await get('/student/practice/match')).json()
    expect(match.pairs).toHaveLength(6)
  })

  it('counts a Kunlik 5 once a day for the streak, and turns a missed word into a review card', async () => {
    const { student } = await linkedStudent()
    const daily = (await get('/student/practice/daily')).json()
    const [missed, ...rest] = daily.questions as Question[]
    const results = [{ word: missed.word, correct: false }, ...rest.map((q) => ({ word: q.word, correct: true }))]

    const done = await post('/student/practice/daily', { results })
    expect(done.statusCode).toBe(200)
    expect(done.json()).toEqual({ correct: 4, total: 5, streak: 1, firstToday: true })
    expect((await post('/student/practice/daily', { results })).json()).toEqual(expect.objectContaining({ streak: 1, firstToday: false }))

    const card = await prisma.reviewCard.findFirstOrThrow({ where: { studentId: student.id } })
    expect(card).toEqual(expect.objectContaining({ kind: 'WORD', prompt: missed.word!.word, answer: missed.word!.translation, box: 1 }))
    // Due tomorrow, not now: it was just shown with its answer.
    expect((await get('/student/practice')).json()).toEqual(expect.objectContaining({ doneToday: true, streak: 1, dueCount: 0, learningCount: 1 }))

    // Yesterday's done too: two in a row.
    const yesterday = new Date(Date.now() - 86_400_000)
    await prisma.practiceDay.deleteMany()
    await finishDaily(student.id, results, yesterday)
    await finishDaily(student.id, results, new Date())
    expect((await get('/student/practice')).json().streak).toBe(2)
  })

  it('brings back what was missed in a finished SMART game, and learns it box by box', async () => {
    const { group, student, cookie } = await linkedStudent()
    const created = await app.inject({
      method: 'POST',
      url: `/groups/${group.id}/smart-games`,
      headers: { cookie },
      payload: { kind: 'VOCABULARY', title: 'Wild animals', maxPoints: 10, secondsPerQuestion: 10, words: WORDS },
    })
    const gameId = created.json().id as string
    await app.inject({ method: 'POST', url: `/smart-games/${gameId}/send`, headers: { cookie }, payload: { deadline: new Date(Date.now() + 3_600_000).toISOString() } })

    // Every answer wrong.
    let state = await playSmartGame(gameId, student.id)
    while (state.kind === 'question') {
      const wrong = await prisma.smartOption.findFirstOrThrow({ where: { questionId: state.question.id, isCorrect: false } })
      await answerSmartQuestion(state.playId, state.question.id, wrong.id, student.id)
      state = await playSmartGame(gameId, student.id)
    }

    // While the game is open, its answers stay out of revision (others still have to play it).
    expect((await get('/student/practice/review')).json().questions).toEqual([])
    // ...but having played it, its words join the student's bank.
    const match = (await get('/student/practice/match')).json()
    expect(match.pairs.filter((p: { word: string }) => WORDS.some((w) => w.word === p.word)).length).toBeGreaterThan(0)

    await app.inject({ method: 'POST', url: `/smart-games/${gameId}/close`, headers: { cookie } })
    const review = (await get('/student/practice/review')).json()
    expect(review.dueCount).toBe(4)
    const questions = review.questions as Question[]
    expect(questions).toHaveLength(4)
    const lion = questions.find((q) => q.word?.word === 'lion')!
    expect(lion.options).toContain(lion.answer)

    // Right in each box: 1 → 2 → 3 → 4 → learned.
    for (let box = 1; box <= 4; box++) {
      await prisma.reviewCard.update({ where: { id: lion.cardId! }, data: { dueAt: new Date() } })
      const res = (await post('/student/practice/review', { results: [{ cardId: lion.cardId, correct: true }] })).json()
      expect(res.mastered).toBe(box === 4 ? 1 : 0)
    }
    const learned = await prisma.reviewCard.findUniqueOrThrow({ where: { id: lion.cardId! } })
    expect(learned.masteredAt).not.toBeNull()

    // A wrong answer sends a card back to the start.
    const bear = questions.find((q) => q.word?.word === 'bear')!
    await post('/student/practice/review', { results: [{ cardId: bear.cardId, correct: true }] })
    await post('/student/practice/review', { results: [{ cardId: bear.cardId, correct: false }] })
    expect((await prisma.reviewCard.findUniqueOrThrow({ where: { id: bear.cardId! } })).box).toBe(1)
  })

  it('lets the teacher keep a word list for the group, practised ahead of the pack', async () => {
    const { group, cookie } = await linkedStudent()
    const teacher = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) => app.inject({ method, url, headers: { cookie }, payload })

    const added = await teacher('POST', `/groups/${group.id}/words`, { words: [...WORDS, { word: ' Lion ', translation: 'Sher' }] })
    expect(added.json()).toEqual({ added: 4, skipped: 1 })

    // A SMART word game's words are offered to take over, minus those already listed.
    await teacher('POST', `/groups/${group.id}/smart-games`, {
      kind: 'VOCABULARY',
      title: 'Farm',
      maxPoints: 5,
      secondsPerQuestion: 10,
      words: [WORDS[0], { word: 'goat', translation: 'echki' }, { word: 'duck', translation: 'oʻrdak' }, { word: 'hen', translation: 'tovuq' }],
    })
    const list = (await teacher('GET', `/groups/${group.id}/words`)).json()
    expect(list.words).toHaveLength(4)
    expect(list.fromSmart.map((w: { word: string }) => w.word).sort()).toEqual(['duck', 'goat', 'hen'])

    const wolf = list.words.find((w: { word: string }) => w.word === 'wolf')
    expect((await teacher('PUT', `/group-words/${wolf.id}`, { word: 'wolf', translation: 'boʻri (yovvoyi)' })).json().translation).toBe('boʻri (yovvoyi)')
    const bear = list.words.find((w: { word: string }) => w.word === 'bear')
    expect((await teacher('PUT', `/group-words/${wolf.id}`, { word: 'bear', translation: 'ayiq' })).statusCode).toBe(409)
    expect((await teacher('POST', `/groups/${group.id}/words/delete`, { ids: [bear.id] })).json()).toEqual({ deleted: 1 })

    // The student's games now come from those words first.
    const match = (await get('/student/practice/match')).json()
    const listed = ['lion', 'tiger', 'wolf']
    expect(match.pairs.filter((p: { word: string }) => listed.includes(p.word))).toHaveLength(3)

    // Staff only.
    expect((await app.inject({ method: 'GET', url: `/groups/${group.id}/words` })).statusCode).toBe(401)
  })

  it('never touches another student’s cards', async () => {
    const { student } = await linkedStudent()
    const other = await prisma.student.create({ data: { firstName: 'Other', lastName: 'Kid', dob: new Date('2015-01-01') } })
    const card = await prisma.reviewCard.create({
      data: { studentId: other.id, kind: 'WORD', key: 'word:cat=mushuk', prompt: 'cat', answer: 'mushuk', options: [], dueAt: new Date() },
    })
    await post('/student/practice/review', { results: [{ cardId: card.id, correct: true }] })
    expect((await prisma.reviewCard.findUniqueOrThrow({ where: { id: card.id } })).box).toBe(1)
    expect(student.id).not.toBe(other.id)
  })
})
