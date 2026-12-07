import { Prisma, prisma } from '@tashkurgan/db'
import { ConflictError, NotFoundError, ValidationError } from '@tashkurgan/shared'
import { groupRecipients, studentRecipients } from '../identity/family'
import {
  LATE_GRACE_MS,
  answerScore,
  bestStreakOf,
  maxScore,
  questionsOf,
  shuffle,
  smartPoints,
  streakBonus,
  validateSmartInput,
  type SmartGameInput,
  type SmartWord,
} from './rules'

/**
 * SMART games: a teacher builds one for a group and sends it; each student plays it once,
 * whenever the family's phone is free, until the deadline. The server keeps the clock -- it
 * notes when each question was shown -- so faster right answers can score more without the
 * phone being trusted. See docs/adr/0008-smart-games-own-tables.md.
 */

const isUniqueViolation = (err: unknown) => (err as { code?: string }).code === 'P2002'

const withQuestions = {
  questions: { orderBy: { position: 'asc' }, include: { options: { orderBy: { position: 'asc' } } } },
} satisfies Prisma.SmartGameInclude

export function isSmartOpen(game: { status: string; deadline: Date | null }, now = new Date()): boolean {
  return game.status === 'SENT' && game.deadline !== null && game.deadline > now
}

function gameData(input: SmartGameInput) {
  const questions = questionsOf(input)
  return {
    title: input.title.trim(),
    kind: input.kind,
    maxPoints: input.maxPoints,
    secondsPerQuestion: input.secondsPerQuestion,
    words: input.kind === 'VOCABULARY' ? input.words.map((w) => ({ word: w.word.trim(), translation: w.translation.trim() })) : undefined,
    questions: {
      create: questions.map((question, qi) => ({
        position: qi,
        text: question.text.trim(),
        options: {
          create: question.options.map((option, oi) => ({ position: oi, text: option.text.trim(), isCorrect: option.isCorrect })),
        },
      })),
    },
  }
}

// --- Who a game is for -------------------------------------------------------------------------

/**
 * The games a student may see: those for the whole group (no students picked) and those given
 * to them. A group mixing levels can so give its stronger students harder words.
 */
export function smartGameFor(studentId: string) {
  return { OR: [{ students: { none: {} } }, { students: { some: { studentId } } }] } satisfies Prisma.SmartGameWhereInput
}

/** A picked list, checked: at least one student, each in the group now. Null -- the whole group -- passes as it is. */
async function checkedStudents(db: Prisma.TransactionClient, groupId: string, studentIds: string[] | null | undefined) {
  if (!studentIds) return null
  const ids = [...new Set(studentIds)]
  if (ids.length === 0) throw new ValidationError('Pick at least one student, or give the game to the whole group')
  const inGroup = await db.enrollment.findMany({
    where: { groupId, status: 'ACTIVE', studentId: { in: ids } },
    select: { studentId: true },
  })
  if (new Set(inGroup.map((e) => e.studentId)).size !== ids.length) throw new ValidationError('Every picked student must be in the group')
  return ids
}

/** The students a game reaches now: those picked, or everyone in the group. */
async function reachedStudents(game: { groupId: string; students: Array<{ studentId: string }> }) {
  if (game.students.length) return game.students.map((s) => s.studentId)
  const enrollments = await prisma.enrollment.findMany({ where: { groupId: game.groupId, status: 'ACTIVE' }, select: { studentId: true } })
  return [...new Set(enrollments.map((e) => e.studentId))]
}

// --- The teacher's side ------------------------------------------------------------------------

export async function createSmartGame(groupId: string, input: SmartGameInput) {
  validateSmartInput(input)
  const studentIds = await checkedStudents(prisma, groupId, input.studentIds)
  return prisma.smartGame.create({
    data: { groupId, ...gameData(input), ...(studentIds ? { students: { create: studentIds.map((studentId) => ({ studentId })) } } : {}) },
    include: withQuestions,
  })
}

async function requireDraft(tx: Prisma.TransactionClient, gameId: string) {
  const game = await tx.smartGame.findUnique({ where: { id: gameId } })
  if (!game) throw new NotFoundError('Game not found')
  if (game.status !== 'DRAFT') throw new ConflictError('A sent game can no longer be changed')
  return game
}

export async function updateSmartDraft(gameId: string, input: SmartGameInput) {
  validateSmartInput(input)
  return prisma.$transaction(async (tx) => {
    const game = await requireDraft(tx, gameId)
    const studentIds = await checkedStudents(tx, game.groupId, input.studentIds)
    await tx.smartQuestion.deleteMany({ where: { gameId } })
    await tx.smartGameStudent.deleteMany({ where: { gameId } })
    if (studentIds) await tx.smartGameStudent.createMany({ data: studentIds.map((studentId) => ({ gameId, studentId })) })
    const { words, ...data } = gameData(input)
    return tx.smartGame.update({
      where: { id: gameId },
      // A test game keeps no word list -- clear one left from when it was a vocabulary draft.
      data: { ...data, words: words ?? Prisma.DbNull },
      include: withQuestions,
    })
  })
}

/**
 * Changes who a game is for -- on a draft, or on a game already sent (a student was left out by
 * mistake, say). A student who has already played can't be taken off: their points stay theirs.
 * Returns the chats of the students it newly reaches, to tell them while the game is open.
 */
export async function setSmartGameStudents(gameId: string, studentIds: string[] | null, now = new Date()) {
  const game = await prisma.smartGame.findUnique({
    where: { id: gameId },
    include: { students: { select: { studentId: true } }, plays: { select: { studentId: true } }, _count: { select: { questions: true } } },
  })
  if (!game) throw new NotFoundError('Game not found')
  const picked = await checkedStudents(prisma, game.groupId, studentIds)
  if (picked && game.plays.some((p) => !picked.includes(p.studentId))) {
    throw new ConflictError('A student who has already played cannot be taken off the game')
  }

  const before = new Set(await reachedStudents(game))
  await prisma.$transaction([
    prisma.smartGameStudent.deleteMany({ where: { gameId } }),
    ...(picked ? [prisma.smartGameStudent.createMany({ data: picked.map((studentId) => ({ gameId, studentId })) })] : []),
  ])
  const after = await reachedStudents({ groupId: game.groupId, students: (picked ?? []).map((studentId) => ({ studentId })) })
  const added = after.filter((id) => !before.has(id))
  return { game, recipients: isSmartOpen(game, now) ? await studentRecipients(added) : [] }
}

export async function deleteSmartDraft(gameId: string) {
  await prisma.$transaction(async (tx) => {
    await requireDraft(tx, gameId)
    await tx.smartGame.delete({ where: { id: gameId } })
  })
}

/** Freezes the game and opens it until `deadline`. Returns the chats to tell: the families of the students it is for. */
export async function sendSmartGame(gameId: string, deadline: Date, now = new Date()) {
  if (deadline <= now) throw new ValidationError('The deadline must be in the future')
  const game = await prisma.$transaction(async (tx) => {
    await requireDraft(tx, gameId)
    return tx.smartGame.update({
      where: { id: gameId },
      data: { status: 'SENT', sentAt: now, deadline },
      include: { _count: { select: { questions: true } }, students: { select: { studentId: true } } },
    })
  })
  const recipients = game.students.length
    ? await studentRecipients(game.students.map((s) => s.studentId))
    : await groupRecipients(game.groupId)
  return { game, recipients }
}

/** Closes a sent game now and scores every play left unfinished. */
export async function closeSmartGame(gameId: string, now = new Date()) {
  const game = await prisma.smartGame.findUnique({ where: { id: gameId } })
  if (!game) throw new NotFoundError('Game not found')
  if (!isSmartOpen(game, now)) throw new ConflictError('This game is not open')
  await prisma.smartGame.update({ where: { id: gameId }, data: { deadline: now } })
  await finalizeExpiredSmartPlays(now)
}

export type SmartResultRow = {
  student: { id: string; firstName: string; lastName: string }
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'
  answeredCount: number
  correctCount: number | null
  score: number | null
  points: number | null
  place: number | null
}

/** The game with its questions (and word list), and one result row per student it is for. */
export async function getSmartGameWithResults(gameId: string, now = new Date()) {
  await finalizeExpiredSmartPlays(now)
  const game = await prisma.smartGame.findUnique({
    where: { id: gameId },
    include: {
      ...withQuestions,
      plays: { include: { _count: { select: { answers: true } } } },
      students: { select: { studentId: true } },
    },
  })
  if (!game) throw new NotFoundError('Game not found')
  const studentIds = game.students.length ? game.students.map((s) => s.studentId) : null

  const enrollments = await prisma.enrollment.findMany({
    where: { groupId: game.groupId, status: 'ACTIVE', ...(studentIds ? { studentId: { in: studentIds } } : {}) },
    include: { student: true },
    orderBy: { student: { firstName: 'asc' } },
  })
  const places = placesOf(game.plays)
  const playByStudent = new Map(game.plays.map((p) => [p.studentId, p]))
  const results: SmartResultRow[] = enrollments.map(({ student }) => {
    const play = playByStudent.get(student.id)
    return {
      student: { id: student.id, firstName: student.firstName, lastName: student.lastName },
      status: !play ? 'NOT_STARTED' : play.completedAt ? 'COMPLETED' : 'IN_PROGRESS',
      answeredCount: play?._count.answers ?? 0,
      correctCount: play?.correctCount ?? null,
      score: play?.score ?? null,
      points: play?.points ?? null,
      place: play ? (places.get(play.id) ?? null) : null,
    }
  })

  return {
    id: game.id,
    groupId: game.groupId,
    title: game.title,
    kind: game.kind,
    maxPoints: game.maxPoints,
    secondsPerQuestion: game.secondsPerQuestion,
    status: game.status,
    words: (game.words as SmartWord[] | null) ?? null,
    sentAt: game.sentAt,
    deadline: game.deadline,
    isOpen: isSmartOpen(game, now),
    /** Null: the whole group. */
    studentIds,
    questions: game.questions,
    results,
  }
}

/** A group's games, newest first, each with a light summary of who has played. */
export async function listGroupSmartGames(groupId: string, now = new Date()) {
  await finalizeExpiredSmartPlays(now)
  const games = await prisma.smartGame.findMany({
    where: { groupId },
    include: {
      plays: { select: { studentId: true, completedAt: true, score: true, points: true } },
      _count: { select: { questions: true, students: true } },
    },
    orderBy: { createdAt: 'desc' },
  })
  return games.map((game) => ({
    /** How many students it was given to; null for the whole group. */
    studentCount: game._count.students || null,
    id: game.id,
    title: game.title,
    kind: game.kind,
    maxPoints: game.maxPoints,
    secondsPerQuestion: game.secondsPerQuestion,
    status: game.status,
    sentAt: game.sentAt,
    deadline: game.deadline,
    isOpen: isSmartOpen(game, now),
    questionCount: game._count.questions,
    playedCount: game.plays.filter((p) => p.completedAt).length,
  }))
}

// --- Scoring a play ----------------------------------------------------------------------------

/** Places by score among finished plays: equal scores share a place (1, 2, 2, 4). */
function placesOf(plays: Array<{ id: string; completedAt: Date | null; score: number | null }>): Map<string, number> {
  const done = plays.filter((p) => p.completedAt).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  const places = new Map<string, number>()
  done.forEach((p, i) => {
    const prev = done[i - 1]
    places.set(p.id, prev && prev.score === p.score ? places.get(prev.id)! : i + 1)
  })
  return places
}

/**
 * Scores a play on what it answered (unanswered questions count as missed) and records its
 * points. Idempotent: a play already scored -- by a last answer racing the deadline sweep -- stays as it is.
 */
async function completePlay(playId: string, now = new Date()) {
  await prisma.$transaction(async (tx) => {
    const play = await tx.smartPlay.findUniqueOrThrow({
      where: { id: playId },
      include: { game: { include: { _count: { select: { questions: true } } } }, answers: { orderBy: { answeredAt: 'asc' } } },
    })
    if (play.completedAt) return

    const score = play.answers.reduce((sum, a) => sum + a.score, 0)
    const correctCount = play.answers.filter((a) => a.isCorrect).length
    const bestStreak = bestStreakOf(play.answers.map((a) => a.isCorrect))
    const points = smartPoints(play.game.maxPoints, score, play.game._count.questions)

    const claimed = await tx.smartPlay.updateMany({
      where: { id: playId, completedAt: null },
      data: { completedAt: now, score, correctCount, bestStreak, points, currentId: null, currentShownAt: null },
    })
    if (claimed.count === 1 && points > 0) {
      await tx.pointTransaction.create({
        data: {
          studentId: play.studentId,
          groupId: play.game.groupId,
          activityType: 'SMART',
          points,
          note: `SMART: ${play.game.title}`,
          smartPlayId: playId,
        },
      })
    }
  })
}

/** Scores every unfinished play whose game deadline has passed. Safe to run repeatedly. */
export async function finalizeExpiredSmartPlays(now = new Date()) {
  const expired = await prisma.smartPlay.findMany({
    where: { completedAt: null, game: { deadline: { lte: now } } },
    select: { id: true },
  })
  for (const play of expired) await completePlay(play.id, now)
  return expired.length
}

// --- The student's side ------------------------------------------------------------------------

export type SmartQuestionView = { id: string; text: string; options: Array<{ id: string; text: string }> }

export type SmartPlayState =
  | {
      kind: 'question'
      playId: string
      title: string
      gameKind: 'VOCABULARY' | 'TEST'
      index: number
      total: number
      secondsPerQuestion: number
      /** What is left of this question's time -- less than the full time when the play was reopened mid-question. */
      remainingMs: number
      score: number
      streak: number
      question: SmartQuestionView
    }
  | { kind: 'finished'; result: SmartPlayResult }

export type SmartBoardRow = { name: string; score: number; place: number; isMe: boolean }

export type SmartPlayResult = {
  title: string
  score: number
  maxScore: number
  correctCount: number
  total: number
  bestStreak: number
  points: number
  maxPoints: number
  place: number | null
  /** How many in the group have finished so far -- the podium fills up as more play. */
  playedCount: number
  board: SmartBoardRow[]
  /** Each question with the right answer -- only once the game has closed, so early players can't pass answers on. */
  review: Array<{ text: string; chosen: string | null; correct: string; isCorrect: boolean }> | null
}

export type SmartAnswerResult = {
  isCorrect: boolean
  correctOptionId: string
  /** This answer's score, streak bonus included. */
  gained: number
  streak: number
  score: number
  finished: boolean
}

type PlayRow = Prisma.SmartPlayGetPayload<{ include: { game: true; answers: true } }>

async function loadPlay(playId: string) {
  return prisma.smartPlay.findUniqueOrThrow({ where: { id: playId }, include: { game: true, answers: true } })
}

/** The current run of right answers, in the order they were given. */
function currentStreak(answers: Array<{ isCorrect: boolean; answeredAt: Date }>): number {
  const ordered = [...answers].sort((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime())
  let run = 0
  for (const a of ordered) run = a.isCorrect ? run + 1 : 0
  return run
}

const nameOf = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName.charAt(0)}.`.trim()

async function resultOf(play: PlayRow, now: Date): Promise<SmartPlayResult> {
  const game = await prisma.smartGame.findUniqueOrThrow({
    where: { id: play.gameId },
    include: {
      ...withQuestions,
      plays: { where: { completedAt: { not: null } }, include: { student: true } },
    },
  })
  const places = placesOf(game.plays)
  const ranked = [...game.plays].sort((a, b) => (places.get(a.id) ?? 0) - (places.get(b.id) ?? 0))
  // The top ten, plus the student's own row wherever it is.
  const board = ranked
    .filter((p, i) => i < 10 || p.id === play.id)
    .map((p) => ({ name: nameOf(p.student), score: p.score ?? 0, place: places.get(p.id)!, isMe: p.id === play.id }))

  const closed = !isSmartOpen(game, now)
  const chosen = new Map(play.answers.map((a) => [a.questionId, a.optionId]))
  return {
    title: game.title,
    score: play.score ?? 0,
    maxScore: maxScore(game.questions.length),
    correctCount: play.correctCount ?? 0,
    total: game.questions.length,
    bestStreak: play.bestStreak ?? 0,
    points: play.points ?? 0,
    maxPoints: game.maxPoints,
    place: places.get(play.id) ?? null,
    playedCount: game.plays.length,
    board,
    review: closed
      ? game.questions.map((q) => {
          const pick = chosen.get(q.id)
          const right = q.options.find((o) => o.isCorrect)!
          return { text: q.text, chosen: q.options.find((o) => o.id === pick)?.text ?? null, correct: right.text, isCorrect: pick === right.id }
        })
      : null,
  }
}

/** Records the question on screen as missed: its time ran out (the phone was put down, or the app closed). */
async function missCurrent(play: PlayRow, now: Date) {
  if (!play.currentId || !play.currentShownAt) return
  await prisma.smartAnswer
    .create({
      data: { playId: play.id, questionId: play.currentId, optionId: null, isCorrect: false, score: 0, shownAt: play.currentShownAt, answeredAt: now },
    })
    .catch((err: unknown) => {
      if (!isUniqueViolation(err)) throw err
    })
  await prisma.smartPlay.updateMany({ where: { id: play.id, currentId: play.currentId }, data: { currentId: null, currentShownAt: null } })
}

/**
 * Where the play stands, moving it on when it needs to: a question whose time ran out counts as
 * missed, and with nothing on screen the next one is shown -- its clock starting now.
 */
async function advance(playId: string, now: Date): Promise<SmartPlayState> {
  for (;;) {
    const play = await loadPlay(playId)
    if (play.completedAt) return { kind: 'finished', result: await resultOf(play, now) }
    if (!isSmartOpen(play.game, now)) {
      await completePlay(playId, now)
      continue
    }

    const limitMs = play.game.secondsPerQuestion * 1000
    if (play.currentId && play.currentShownAt) {
      const elapsed = now.getTime() - play.currentShownAt.getTime()
      if (elapsed > limitMs + LATE_GRACE_MS) {
        await missCurrent(play, now)
        continue
      }
      return questionState(play, play.currentId, Math.max(0, limitMs - elapsed))
    }

    const answered = new Set(play.answers.map((a) => a.questionId))
    const nextId = play.questionOrder.find((id) => !answered.has(id))
    if (!nextId) {
      await completePlay(playId, now)
      continue
    }
    // Only one chat may put the next question up -- a second, racing one just reads it back.
    await prisma.smartPlay.updateMany({ where: { id: playId, currentId: null }, data: { currentId: nextId, currentShownAt: now } })
  }
}

async function questionState(play: PlayRow, questionId: string, remainingMs: number): Promise<SmartPlayState> {
  const question = await prisma.smartQuestion.findUniqueOrThrow({ where: { id: questionId }, include: { options: true } })
  return {
    kind: 'question',
    playId: play.id,
    title: play.game.title,
    gameKind: play.game.kind,
    index: play.answers.length,
    total: play.questionOrder.length,
    secondsPerQuestion: play.game.secondsPerQuestion,
    remainingMs,
    score: play.answers.reduce((sum, a) => sum + a.score, 0),
    streak: currentStreak(play.answers),
    // Shuffled each time it's shown, so classmates can't share "the red one". The right one isn't marked.
    question: { id: question.id, text: question.text, options: shuffle(question.options).map((o) => ({ id: o.id, text: o.text })) },
  }
}

async function requireActiveEnrollment(studentId: string, groupId: string) {
  const enrollment = await prisma.enrollment.findFirst({ where: { studentId, groupId, status: 'ACTIVE' } })
  if (!enrollment) throw new NotFoundError('Game not found')
}

/** Starts the student's one play, or picks it up where it was left. A finished play just returns its result. */
export async function playSmartGame(gameId: string, studentId: string, now = new Date()): Promise<SmartPlayState> {
  const game = await prisma.smartGame.findUnique({
    where: { id: gameId },
    include: { questions: { select: { id: true } }, students: { select: { studentId: true } } },
  })
  if (!game || game.status !== 'SENT') throw new NotFoundError('Game not found')
  await requireActiveEnrollment(studentId, game.groupId)
  // Given to some students only: the rest of the group can't open it, even from a shared link.
  if (game.students.length && !game.students.some((s) => s.studentId === studentId)) throw new NotFoundError('Game not found')

  const existing = await prisma.smartPlay.findUnique({ where: { gameId_studentId: { gameId, studentId } } })
  if (!existing && !isSmartOpen(game, now)) throw new ConflictError('This game is closed')

  const play =
    existing ??
    (await prisma.smartPlay
      .create({ data: { gameId, studentId, startedAt: now, questionOrder: shuffle(game.questions.map((q) => q.id)) } })
      // Two linked chats pressing Start at once: the second picks up the first one's play.
      .catch((err: unknown) => {
        if (!isUniqueViolation(err)) throw err
        return prisma.smartPlay.findUniqueOrThrow({ where: { gameId_studentId: { gameId, studentId } } })
      }))
  return advance(play.id, now)
}

/** Where the play stands now -- the next question (its clock starts), or the result. */
export async function smartPlayState(playId: string, studentId: string, now = new Date()): Promise<SmartPlayState> {
  const play = await prisma.smartPlay.findUnique({ where: { id: playId } })
  if (!play || play.studentId !== studentId) throw new NotFoundError('Game not found')
  return advance(playId, now)
}

/**
 * Takes the answer to the question on screen, timed by the server. Only that question can be
 * answered: a double tap, or an answer from another chat, gets the first answer's outcome back.
 * The next question isn't shown until the phone asks -- the feedback screen doesn't eat its time.
 */
export async function answerSmartQuestion(
  playId: string,
  questionId: string,
  optionId: string | null,
  studentId: string,
  now = new Date(),
): Promise<SmartAnswerResult> {
  const play = await prisma.smartPlay.findUnique({ where: { id: playId }, include: { game: true, answers: true } })
  if (!play || play.studentId !== studentId) throw new NotFoundError('Game not found')

  const question = await prisma.smartQuestion.findUnique({ where: { id: questionId }, include: { options: true } })
  if (!question || question.gameId !== play.gameId) throw new NotFoundError('Question not found')
  const right = question.options.find((o) => o.isCorrect)!

  const outcome = (answer: { isCorrect: boolean; score: number }, answers: Array<{ isCorrect: boolean; answeredAt: Date; score: number }>, finished: boolean) => ({
    isCorrect: answer.isCorrect,
    correctOptionId: right.id,
    gained: answer.score,
    streak: currentStreak(answers),
    score: answers.reduce((sum, a) => sum + a.score, 0),
    finished,
  })

  const earlier = play.answers.find((a) => a.questionId === questionId)
  if (earlier) return outcome(earlier, play.answers, !!play.completedAt)
  if (play.completedAt || play.currentId !== questionId || !play.currentShownAt) {
    throw new ConflictError('This question is not on screen')
  }
  if (!isSmartOpen(play.game, now)) {
    await completePlay(playId, now)
    throw new ConflictError('This game is closed')
  }

  const option = optionId ? question.options.find((o) => o.id === optionId) : null
  if (optionId && !option) throw new NotFoundError('Option not found')

  const elapsed = now.getTime() - play.currentShownAt.getTime()
  const isCorrect = !!option?.isCorrect && answerScore(true, elapsed, play.game.secondsPerQuestion * 1000) > 0
  const streak = isCorrect ? currentStreak(play.answers) + 1 : 0
  const score = isCorrect ? answerScore(true, elapsed, play.game.secondsPerQuestion * 1000) + streakBonus(streak) : 0

  await prisma.smartAnswer
    .create({
      data: { playId, questionId, optionId: option?.id ?? null, isCorrect, score, shownAt: play.currentShownAt, answeredAt: now },
    })
    .catch((err: unknown) => {
      if (!isUniqueViolation(err)) throw err
    })
  await prisma.smartPlay.updateMany({ where: { id: playId, currentId: questionId }, data: { currentId: null, currentShownAt: null } })

  const answers = await prisma.smartAnswer.findMany({ where: { playId } })
  const finished = answers.length >= play.questionOrder.length
  if (finished) await completePlay(playId, now)
  const mine = answers.find((a) => a.questionId === questionId)!
  return outcome(mine, answers, finished)
}

/** Every sent game of the student's groups, newest first, with how their own play went. */
export async function listSmartGamesForStudent(studentId: string, now = new Date()) {
  await finalizeExpiredSmartPlays(now)
  const games = await prisma.smartGame.findMany({
    where: { status: 'SENT', group: { enrollments: { some: { studentId, status: 'ACTIVE' } } }, ...smartGameFor(studentId) },
    include: {
      plays: { where: { studentId } },
      _count: { select: { questions: true } },
    },
    orderBy: { sentAt: 'desc' },
    take: 50,
  })
  return games.map((game) => {
    const play = game.plays[0]
    return {
      id: game.id,
      title: game.title,
      kind: game.kind,
      deadline: game.deadline,
      isOpen: isSmartOpen(game, now),
      questionCount: game._count.questions,
      secondsPerQuestion: game.secondsPerQuestion,
      maxPoints: game.maxPoints,
      play: play ? { completed: !!play.completedAt, score: play.score, points: play.points, correctCount: play.correctCount } : null,
    }
  })
}
