import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@tashkurgan/db'
import { answerSmartQuestion, finalizeExpiredSmartPlays, playSmartGame, smartPlayState, studentWordBank } from '@tashkurgan/domain'
import { buildApp } from '../src/app'
import type { SmartAnnouncement } from '../src/routes/smartGames'
import { TEST_BOT_TOKEN, loginAs, miniAppAuth, resetDb, seedAcademicStructure } from './helpers'

// Three test questions; the right option is always "right".
const TEST_GAME = {
  kind: 'TEST',
  title: 'Present Simple',
  maxPoints: 20,
  secondsPerQuestion: 20,
  questions: [1, 2, 3].map((n) => ({
    text: `Question ${n}`,
    options: [
      { text: 'wrong', isCorrect: false },
      { text: 'right', isCorrect: true },
      { text: 'nope', isCorrect: false },
    ],
  })),
}

const WORDS_GAME = {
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

type Question = { kind: 'question'; playId: string; index: number; total: number; remainingMs: number; question: { id: string; options: Array<{ id: string; text: string }> } }

describe('SMART games', () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  const announcements: SmartAnnouncement[] = []
  const notifiedChats: string[][] = []

  beforeAll(async () => {
    app = await buildApp({
      telegramBotToken: TEST_BOT_TOKEN,
      smartNotifier: async (recipients, game) => {
        announcements.push(game)
        notifiedChats.push(recipients.map((r) => r.chatId))
      },
    })
  })

  afterEach(async () => {
    announcements.length = 0
    notifiedChats.length = 0
    await resetDb()
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  async function createAndSend(cookie: string, groupId: string, body: object = TEST_GAME) {
    const created = await app.inject({ method: 'POST', url: `/groups/${groupId}/smart-games`, headers: { cookie }, payload: body })
    expect(created.statusCode).toBe(200)
    const gameId = created.json().id as string
    const sent = await app.inject({
      method: 'POST',
      url: `/smart-games/${gameId}/send`,
      headers: { cookie },
      payload: { deadline: new Date(Date.now() + 3_600_000).toISOString() },
    })
    expect(sent.statusCode).toBe(200)
    return gameId
  }

  async function linkedStudent() {
    const seeded = await seedAcademicStructure()
    await prisma.telegramLink.create({ data: { chatId: '700', studentId: seeded.student.id } })
    const cookie = await loginAs(app, 'teacher1', 'teacher12345')
    return { ...seeded, cookie }
  }

  const rightOf = (q: Question) => q.question.options.find((o) => o.text === 'right')!.id

  it('builds a vocabulary game from a word list and keeps the list for editing', async () => {
    const { group, cookie } = await linkedStudent()
    const res = await app.inject({ method: 'POST', url: `/groups/${group.id}/smart-games`, headers: { cookie }, payload: WORDS_GAME })
    expect(res.statusCode).toBe(200)
    const game = res.json()
    expect(game.status).toBe('DRAFT')
    expect(game.words).toEqual(WORDS_GAME.words)
    expect(game.questions).toHaveLength(4)
    expect(game.questions[0].text).toBe('cat')
    expect(game.questions[0].options.find((o: { isCorrect: boolean }) => o.isCorrect).text).toBe('mushuk')
  })

  it('plays a whole game in the Mini App: fast right answers score, points go to the ledger', async () => {
    const { group, student, cookie } = await linkedStudent()
    const gameId = await createAndSend(cookie, group.id)
    expect(announcements).toEqual([expect.objectContaining({ gameId, title: 'Present Simple', questionCount: 3, maxPoints: 20 })])

    const list = await app.inject({ method: 'GET', url: '/student/smart-games', headers: miniAppAuth(700) })
    expect(list.json()).toEqual([expect.objectContaining({ id: gameId, isOpen: true, play: null })])

    let state = (await app.inject({ method: 'POST', url: `/student/smart-games/${gameId}/play`, headers: miniAppAuth(700) })).json()
    expect(state.kind).toBe('question')
    // The phone never learns which option is right before answering.
    expect(JSON.stringify(state)).not.toContain('isCorrect')

    for (let i = 0; i < 3; i++) {
      const q = state as Question
      expect(q.index).toBe(i)
      const answer = await app.inject({
        method: 'POST',
        url: `/student/smart-plays/${q.playId}/answer`,
        headers: miniAppAuth(700),
        payload: { questionId: q.question.id, optionId: rightOf(q) },
      })
      const outcome = answer.json()
      expect(outcome.isCorrect).toBe(true)
      expect(outcome.gained).toBeGreaterThanOrEqual(990)
      expect(outcome.streak).toBe(i + 1)
      state = (await app.inject({ method: 'POST', url: `/student/smart-plays/${q.playId}/next`, headers: miniAppAuth(700) })).json()
    }

    expect(state.kind).toBe('finished')
    expect(state.result).toEqual(
      expect.objectContaining({ correctCount: 3, total: 3, bestStreak: 3, place: 1, playedCount: 1, maxPoints: 20 }),
    )
    // Answered at once: (near) the full 20 points, recorded as SMART.
    expect(state.result.points).toBeGreaterThanOrEqual(19.5)
    expect(state.result.review).toBeNull()
    const ledger = await prisma.pointTransaction.findMany({ where: { studentId: student.id } })
    expect(ledger).toEqual([expect.objectContaining({ activityType: 'SMART', points: state.result.points })])

    // One play only: starting again just shows the result.
    const again = (await app.inject({ method: 'POST', url: `/student/smart-games/${gameId}/play`, headers: miniAppAuth(700) })).json()
    expect(again.kind).toBe('finished')
  })

  it('times answers on the server: a slow right answer scores less, a late one nothing', async () => {
    const { group, student, cookie } = await linkedStudent()
    const gameId = await createAndSend(cookie, group.id)
    const t0 = new Date()

    const first = (await playSmartGame(gameId, student.id, t0)) as Question
    const slow = await answerSmartQuestion(first.playId, first.question.id, rightOf(first), student.id, new Date(t0.getTime() + 10_400))
    expect(slow).toEqual(expect.objectContaining({ isCorrect: true, gained: 750 }))

    const t1 = new Date(t0.getTime() + 15_000)
    const second = (await smartPlayState(first.playId, student.id, t1)) as Question
    const late = await answerSmartQuestion(second.playId, second.question.id, rightOf(second), student.id, new Date(t1.getTime() + 25_000))
    expect(late).toEqual(expect.objectContaining({ isCorrect: false, gained: 0, streak: 0 }))
  })

  it('picks a play up where the phone was put down, counting a question whose time ran out as missed', async () => {
    const { group, student, cookie } = await linkedStudent()
    const gameId = await createAndSend(cookie, group.id)
    const t0 = new Date()

    const first = (await playSmartGame(gameId, student.id, t0)) as Question
    // Reopened 5 s later: the same question, its clock still running.
    const reopened = (await playSmartGame(gameId, student.id, new Date(t0.getTime() + 5000))) as Question
    expect(reopened.question.id).toBe(first.question.id)
    expect(reopened.remainingMs).toBe(15_000)

    // Reopened a minute later: that question was missed, the next one is up.
    const later = (await playSmartGame(gameId, student.id, new Date(t0.getTime() + 60_000))) as Question
    expect(later.index).toBe(1)
    expect(later.question.id).not.toBe(first.question.id)
    const missed = await prisma.smartAnswer.findFirstOrThrow({ where: { questionId: first.question.id } })
    expect(missed).toEqual(expect.objectContaining({ optionId: null, isCorrect: false, score: 0 }))
  })

  it('only takes an answer to the question on screen, and keeps the first one', async () => {
    const { group, student, cookie } = await linkedStudent()
    const gameId = await createAndSend(cookie, group.id)
    const q = (await playSmartGame(gameId, student.id)) as Question
    const other = await prisma.smartQuestion.findFirstOrThrow({ where: { gameId, id: { not: q.question.id } } })

    const wrongQuestion = await app.inject({
      method: 'POST',
      url: `/student/smart-plays/${q.playId}/answer`,
      headers: miniAppAuth(700),
      payload: { questionId: other.id, optionId: null },
    })
    expect(wrongQuestion.statusCode).toBe(409)

    const wrongOption = q.question.options.find((o) => o.text === 'wrong')!.id
    const first = await answerSmartQuestion(q.playId, q.question.id, wrongOption, student.id)
    const doubleTap = await answerSmartQuestion(q.playId, q.question.id, rightOf(q), student.id)
    expect(first.isCorrect).toBe(false)
    expect(doubleTap.isCorrect).toBe(false)
    expect(await prisma.smartAnswer.count({ where: { playId: q.playId } })).toBe(1)
  })

  it("scores what was played once the deadline passes, and shows the teacher everyone's result", async () => {
    const { group, student, cookie } = await linkedStudent()
    const gameId = await createAndSend(cookie, group.id)
    const q = (await playSmartGame(gameId, student.id)) as Question
    await answerSmartQuestion(q.playId, q.question.id, rightOf(q), student.id)

    const closed = await app.inject({ method: 'POST', url: `/smart-games/${gameId}/close`, headers: { cookie } })
    expect(closed.statusCode).toBe(200)
    expect(closed.json().results).toEqual([
      expect.objectContaining({ status: 'COMPLETED', answeredCount: 1, correctCount: 1, place: 1 }),
    ])
    expect(await finalizeExpiredSmartPlays()).toBe(0)

    // Closed: the result now shows every question with its right answer.
    const result = (await smartPlayState(q.playId, student.id)) as { kind: 'finished'; result: { review: unknown[] } }
    expect(result.result.review).toHaveLength(3)

    const edit = await app.inject({ method: 'PUT', url: `/smart-games/${gameId}`, headers: { cookie }, payload: TEST_GAME })
    expect(edit.statusCode).toBe(409)
  })

  it("keeps other groups' games and other students' plays out of reach", async () => {
    const { group, student, cookie } = await linkedStudent()
    const gameId = await createAndSend(cookie, group.id)
    const q = (await playSmartGame(gameId, student.id)) as Question

    const stranger = await prisma.student.create({ data: { firstName: 'Vali', lastName: 'B', dob: new Date('2012-01-01') } })
    await prisma.telegramLink.create({ data: { chatId: '701', studentId: stranger.id } })

    const play = await app.inject({ method: 'POST', url: `/student/smart-games/${gameId}/play`, headers: miniAppAuth(701) })
    expect(play.statusCode).toBe(404)
    const answer = await app.inject({
      method: 'POST',
      url: `/student/smart-plays/${q.playId}/answer`,
      headers: miniAppAuth(701),
      payload: { questionId: q.question.id, optionId: rightOf(q) },
    })
    expect(answer.statusCode).toBe(404)
  })

  it('gives a game to picked students only: the rest of the group neither sees, opens nor hears of it', async () => {
    const { group, subject, student, cookie } = await linkedStudent()
    const other = await prisma.student.create({ data: { firstName: 'Bobur', lastName: 'S', dob: new Date('2012-01-01') } })
    await prisma.enrollment.create({ data: { studentId: other.id, groupId: group.id, subjectId: subject.id, startDate: new Date(), status: 'ACTIVE' } })
    await prisma.telegramLink.create({ data: { chatId: '702', studentId: other.id } })

    const gameId = await createAndSend(cookie, group.id, { ...WORDS_GAME, studentIds: [student.id] })
    expect(notifiedChats).toEqual([['700']])

    const mine = await app.inject({ method: 'GET', url: '/student/smart-games', headers: miniAppAuth(700) })
    expect(mine.json().map((g: { id: string }) => g.id)).toEqual([gameId])
    const theirs = await app.inject({ method: 'GET', url: '/student/smart-games', headers: miniAppAuth(702) })
    expect(theirs.json()).toEqual([])
    const play = await app.inject({ method: 'POST', url: `/student/smart-games/${gameId}/play`, headers: miniAppAuth(702) })
    expect(play.statusCode).toBe(404)

    // The teacher's results list only the picked student.
    const detail = await app.inject({ method: 'GET', url: `/smart-games/${gameId}`, headers: { cookie } })
    expect(detail.json().studentIds).toEqual([student.id])
    expect(detail.json().results.map((r: { student: { id: string } }) => r.student.id)).toEqual([student.id])

    // Once it's over, its words join only the picked student's practice.
    await app.inject({ method: 'POST', url: `/smart-games/${gameId}/close`, headers: { cookie } })
    expect((await studentWordBank(student.id)).own).toEqual(expect.arrayContaining(WORDS_GAME.words))
    expect((await studentWordBank(other.id)).own).toEqual([])
  })

  it('takes any whole number of seconds per question, from 3 to 300', async () => {
    const { group, cookie } = await linkedStudent()
    const post = (secondsPerQuestion: number) =>
      app.inject({ method: 'POST', url: `/groups/${group.id}/smart-games`, headers: { cookie }, payload: { ...TEST_GAME, secondsPerQuestion } })
    for (const ok of [3, 6, 9, 90, 300]) expect((await post(ok)).statusCode).toBe(200)
    for (const bad of [2, 301, 7.5]) expect((await post(bad)).statusCode).toBe(400)
  })

  it('refuses students from outside the group, and an empty pick', async () => {
    const { group, cookie } = await linkedStudent()
    const stranger = await prisma.student.create({ data: { firstName: 'Vali', lastName: 'B', dob: new Date('2012-01-01') } })
    for (const studentIds of [[stranger.id], []]) {
      const res = await app.inject({ method: 'POST', url: `/groups/${group.id}/smart-games`, headers: { cookie }, payload: { ...TEST_GAME, studentIds } })
      expect(res.statusCode).toBe(400)
    }
  })

  it('adds a student to a sent game and tells them, but keeps a student who played on it', async () => {
    const { group, subject, student, cookie } = await linkedStudent()
    const other = await prisma.student.create({ data: { firstName: 'Bobur', lastName: 'S', dob: new Date('2012-01-01') } })
    await prisma.enrollment.create({ data: { studentId: other.id, groupId: group.id, subjectId: subject.id, startDate: new Date(), status: 'ACTIVE' } })
    await prisma.telegramLink.create({ data: { chatId: '702', studentId: other.id } })
    const gameId = await createAndSend(cookie, group.id, { ...TEST_GAME, studentIds: [student.id] })
    await playSmartGame(gameId, student.id)

    const added = await app.inject({ method: 'PUT', url: `/smart-games/${gameId}/students`, headers: { cookie }, payload: { studentIds: [student.id, other.id] } })
    expect(added.statusCode).toBe(200)
    expect(notifiedChats).toEqual([['700'], ['702']])

    const removed = await app.inject({ method: 'PUT', url: `/smart-games/${gameId}/students`, headers: { cookie }, payload: { studentIds: [other.id] } })
    expect(removed.statusCode).toBe(409)
  })
})
