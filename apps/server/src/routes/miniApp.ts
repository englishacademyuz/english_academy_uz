import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma, type AttendanceStatus } from '@tashkurgan/db'
import {
  addHomeworkPhoto,
  addHomeworkVideo,
  addHomeworkVoice,
  answerQuizQuestion,
  answerSmartQuestion,
  dailyChallenge,
  finishDaily,
  finishReview,
  listSmartGamesForStudent,
  matchPairs,
  practiceSummary,
  reviewSession,
  playSmartGame,
  smartPlayState,
  assertCanAddHomeworkFile,
  botHomeworkTarget,
  HOMEWORK_WITH_IMAGES,
  homeworkTasks,
  MAX_HOMEWORK_PHOTOS,
  MAX_HOMEWORK_VIDEOS,
  MAX_HOMEWORK_VOICES,
  removeHomeworkPhoto,
  removeHomeworkVideo,
  removeHomeworkVoice,
  setBotHomeworkTask,
  SUBMISSION_TASK,
  SUBMISSION_FILES,
  submissionView,
  WRITTEN_TASK,
  familyUnreadCount,
  calculateAttendanceRate,
  chooseChatStudent,
  getGroupLeaderboard,
  listGroupChampions,
  getPaymentReminder,
  getFamilyThread,
  getProgress,
  listAnnouncementsForStudent,
  listQuizzesForStudent,
  studentAnnouncement,
  studentAnnouncementImage,
  placesByPoints,
  postFamilyMessage,
  startQuizAttempt,
  studentChatIds,
  sumPoints,
  toPercentage,
  upcomingReschedules,
} from '@tashkurgan/domain'
import { AppError, NotFoundError, shownToStudent, tashkentMonth, tashkentMonthStart, ValidationError } from '@tashkurgan/shared'
import { telegramDisplayName } from '../telegram/initData'
import { isSupportedImage, MAX_DOWNLOAD_BYTES, type HomeworkFileStore } from '../telegram/fileStore'
import { homeworkPhotoCaption, sendHomeworkFile } from './homeworkSubmissions'

/**
 * The Telegram Mini App's API. Every route is scoped to `request.student`,
 * which `authenticateStudent` resolves from verified Telegram init data --
 * no route accepts a student id, so one student can never ask for another's
 * data. Ids that do appear (a lesson, a quiz, an attempt) are re-checked
 * against the student's own enrollments/attempts before anything is returned.
 */

const LESSONS_PAGE_SIZE = 20
const idParams = z.object({ id: z.string() })
const taskParams = z.object({ id: z.string(), task: z.string() })
const pageQuery = z.object({ page: z.coerce.number().int().min(0).default(0) })
const progressQuery = z.object({ kind: z.enum(['today', 'week', 'month']).default('month') })
const monthQuery = z.object({ year: z.coerce.number().int(), month: z.coerce.number().int().min(1).max(12) })
const answerBody = z.object({ optionId: z.string() })
/** `optionId` null: the timer ran out on the phone before a tap. */
const smartAnswerBody = z.object({ questionId: z.string(), optionId: z.string().nullable() })
/** A practice round's answers, checked on the phone: practice is worth no points. */
const practiceResultsBody = z.object({
  results: z
    .array(
      z.object({
        cardId: z.string().nullish(),
        word: z.object({ word: z.string().max(200), translation: z.string().max(200) }).nullish(),
        correct: z.boolean(),
      }),
    )
    .max(20),
})
const chatMessageBody = z.object({ text: z.string() })
/** A phone photo the app has shrunk is well under 1 MB; this leaves room for an unshrunk one. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
/** A video or audio recording is sent as it is -- up to what the Bot API can download back for playback. */
const MAX_MEDIA_UPLOAD_BYTES = MAX_DOWNLOAD_BYTES

/** A submission with what `submissionView` needs: its files and its deadline. */
const SUBMISSION_VIEW = { ...SUBMISSION_FILES, ...SUBMISSION_TASK }

/** The file extension Telegram gets for an uploaded video or audio recording, from its content type. */
function mediaExtension(contentType: string, fallback: string) {
  const subtype = contentType.split(';')[0].split('/')[1]?.trim().toLowerCase() ?? ''
  const known: Record<string, string> = {
    mp4: 'mp4',
    quicktime: 'mov',
    webm: 'webm',
    '3gpp': '3gp',
    mpeg: 'mp3',
    mp3: 'mp3',
    'x-m4a': 'm4a',
    aac: 'aac',
    ogg: 'ogg',
    wav: 'wav',
    'x-wav': 'wav',
    amr: 'amr',
  }
  return known[subtype] ?? fallback
}

type HomeworkWithTasks = Parameters<typeof homeworkTasks>[0]

/**
 * Each task of a homework with the student's submission for it -- what they hand in, task by
 * task. A submission from before homework was split into tasks counts as the written one's, so
 * it still shows even on a homework of pictures only.
 */
function tasksWithSubmissions(homework: HomeworkWithTasks, submissions: Array<Parameters<typeof submissionView>[0]>) {
  const tasks = homeworkTasks(homework)
  if (!tasks.some((t) => t.task === WRITTEN_TASK) && submissions.some((s) => s.task === WRITTEN_TASK)) {
    tasks.unshift({ task: WRITTEN_TASK, imageId: null, name: null, dueDate: homework.dueDate })
  }
  return tasks.map((t) => {
    const submission = submissions.find((s) => s.task === t.task)
    return { ...t, submission: submission ? submissionView(submission) : null }
  })
}

const me = (request: FastifyRequest) => request.student!

async function activeEnrollment(studentId: string) {
  return prisma.enrollment.findFirst({
    where: { studentId, status: 'ACTIVE' },
    include: { group: { include: { level: true, teacher: true } } },
    orderBy: { startDate: 'desc' },
  })
}

function groupSummary(enrollment: Awaited<ReturnType<typeof activeEnrollment>>) {
  if (!enrollment) return null
  const { group } = enrollment
  return {
    name: group.name,
    level: group.level.name,
    levelColor: group.level.color,
    teacher: group.teacher.fullName,
    teacherPhone: group.teacher.phone,
    scheduleDays: group.scheduleDays,
    scheduleTime: group.scheduleTime,
  }
}

/** Groups (current or past) the student was enrolled in -- what "their" lessons are drawn from. */
async function enrolledGroupIds(studentId: string) {
  const enrollments = await prisma.enrollment.findMany({ where: { studentId }, select: { groupId: true } })
  return [...new Set(enrollments.map((e) => e.groupId))]
}

export const miniAppRoutes: FastifyPluginAsync<{ fileStore?: HomeworkFileStore }> = async (app, opts) => {
  app.addHook('preHandler', app.authenticateStudent)
  // Homework photos, videos and audio recordings are posted as the raw file bytes.
  for (const type of [['image/jpeg', 'image/png', 'image/webp'], /^video\//, /^audio\//]) {
    app.addContentTypeParser(type, { parseAs: 'buffer' }, (_request, body, done) => done(null, body))
  }

  // Whose account to open: siblings sharing a phone each have their own, and the app asks every time it opens.
  app.get('/student/accounts', async (request) => {
    const students = request.studentChoices!
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId: { in: students.map((s) => s.id) }, status: 'ACTIVE' },
      select: { studentId: true, group: { select: { name: true, level: { select: { color: true } } } } },
      orderBy: { startDate: 'desc' },
    })
    return {
      current: me(request).id,
      accounts: students.map((s) => {
        const enrollment = enrollments.find((e) => e.studentId === s.id)
        return {
          id: s.id,
          firstName: s.firstName,
          lastName: s.lastName,
          group: enrollment ? { name: enrollment.group.name, levelColor: enrollment.group.level.color } : null,
        }
      }),
    }
  })

  // The account just opened -- the bot hands this chat's homework and messages to them too, from now on.
  app.post('/student/accounts/:id/choose', async (request) => {
    const { id } = idParams.parse(request.params)
    const student = await chooseChatStudent(String(request.telegramUser!.id), id)
    return { id: student.id }
  })

  // Bosh sahifa: everything the home screen needs in one call.
  app.get('/student/home', async (request) => {
    const student = me(request)
    const enrollment = await activeEnrollment(student.id)
    const now = new Date()
    // Points start from 0 each Tashkent calendar month; earlier months stay in the ledger.
    const monthStart = tashkentMonthStart(tashkentMonth(now))

    const [lastLesson, latestHomework, quizzes, progress, points, monthPoints, changes, ranking, champions, payment, unreadChat, announcements] = await Promise.all([
      enrollment
        ? prisma.lessonSession.findFirst({
            where: { groupId: enrollment.groupId, date: { lte: now } },
            orderBy: { date: 'desc' },
            select: { id: true, date: true, topic: true },
          })
        : null,
      enrollment
        ? prisma.lessonSession.findFirst({
            where: { groupId: enrollment.groupId, homework: { isNot: null } },
            orderBy: { date: 'desc' },
            select: {
              id: true,
              date: true,
              topic: true,
              homework: {
                select: {
                  instructions: true,
                  dueDate: true,
                  images: HOMEWORK_WITH_IMAGES.include.images,
                  submissions: { where: { studentId: student.id }, select: { task: true, status: true } },
                },
              },
            },
          })
        : null,
      listQuizzesForStudent(student.id, now),
      getProgress(student.id, { kind: 'month' }),
      prisma.pointTransaction.findMany({ where: { studentId: student.id }, select: { points: true } }),
      prisma.pointTransaction.findMany({
        where: { studentId: student.id, createdAt: { gte: monthStart } },
        select: { points: true },
      }),
      scheduleChanges(enrollment),
      groupRanking(enrollment, student.id, { start: monthStart, end: now }),
      groupChampions(enrollment, student.id, now),
      getPaymentReminder(student.id),
      familyUnreadCount(student.id),
      listAnnouncementsForStudent(student.id, { home: true, now }),
    ])

    return {
      student: { firstName: student.firstName, lastName: student.lastName },
      group: groupSummary(enrollment),
      scheduleChanges: changes,
      lastLesson,
      latestHomework: latestHomework?.homework
        ? {
            lessonId: latestHomework.id,
            date: latestHomework.date,
            topic: latestHomework.topic,
            instructions: latestHomework.homework.instructions,
            dueDate: latestHomework.homework.dueDate,
            images: latestHomework.homework.images,
            // Tasks handed in and not sent back -- nothing left to hurry for on those.
            handedIn: latestHomework.homework.submissions.filter((s) => s.status !== 'RETURNED').map((s) => s.task),
          }
        : null,
      openQuizzes: quizzes.filter((q) => q.isOpen && !q.attempt?.completed),
      monthProgress: progress,
      totalPoints: sumPoints(points),
      // This calendar month's points -- the ranking is by these, and they start from 0 on the 1st.
      monthPoints: sumPoints(monthPoints),
      groupRanking: ranking,
      // The group's past monthly champions, newest first.
      champions,
      // Upcoming or overdue payment -- null when nothing is due within three days, or while a new
      // student's first month is still in its quiet days.
      payment:
        payment && shownToStudent(student.joinedAt, payment)
          ? {
              stage: payment.stage,
              dueDate: payment.dueDate,
              daysLeft: payment.daysLeft,
              unpaidCycles: payment.unpaidCycles,
              amount: payment.amount,
            }
          : null,
      // Teacher answers not yet opened in the Mini App's chat.
      unreadChat,
      // The newest news, events and notices to the student's group -- first thing on the screen.
      announcements,
    }
  })

  // Every announcement to the student's group, newest first.
  app.get('/student/announcements', async (request) => listAnnouncementsForStudent(me(request).id))

  app.get('/student/announcements/:id', async (request) => {
    const { id } = idParams.parse(request.params)
    return studentAnnouncement(me(request).id, id)
  })

  app.get('/student/announcements/:id/image', async (request, reply) => {
    const { id } = idParams.parse(request.params)
    return sendHomeworkFile(reply, opts.fileStore, await studentAnnouncementImage(me(request).id, id))
  })

  app.get('/student/lessons', async (request) => {
    const student = me(request)
    const { page } = pageQuery.parse(request.query)
    const enrollment = await activeEnrollment(student.id)
    if (!enrollment) return { group: null, scheduleChanges: [], lessons: [], hasMore: false }

    const where = { groupId: enrollment.groupId, date: { lte: new Date() } }
    const [lessons, total, changes] = await Promise.all([
      prisma.lessonSession.findMany({
        where,
        orderBy: { date: 'desc' },
        skip: page * LESSONS_PAGE_SIZE,
        take: LESSONS_PAGE_SIZE,
        select: {
          id: true,
          date: true,
          topic: true,
          homework: { select: { id: true } },
          _count: { select: { materials: true } },
        },
      }),
      prisma.lessonSession.count({ where }),
      page === 0 ? scheduleChanges(enrollment) : [],
    ])
    return {
      group: groupSummary(enrollment),
      scheduleChanges: changes,
      lessons: lessons.map((l) => ({
        id: l.id,
        date: l.date,
        topic: l.topic,
        materialCount: l._count.materials,
        hasHomework: !!l.homework,
      })),
      hasMore: (page + 1) * LESSONS_PAGE_SIZE < total,
    }
  })

  app.get('/student/lessons/:id', async (request) => {
    const student = me(request)
    const { id } = idParams.parse(request.params)
    const groupIds = await enrolledGroupIds(student.id)
    const lesson = await prisma.lessonSession.findFirst({
      where: { id, groupId: { in: groupIds } },
      include: {
        materials: true,
        homework: {
          include: {
            ...HOMEWORK_WITH_IMAGES.include,
            submissions: { where: { studentId: student.id }, include: SUBMISSION_VIEW },
          },
        },
        group: { select: { name: true, homeworkSubmissionEnabled: true } },
      },
    })
    // Same answer for "doesn't exist" and "not yours" -- nothing to probe.
    if (!lesson) throw new NotFoundError('Lesson not found')
    return {
      id: lesson.id,
      date: lesson.date,
      topic: lesson.topic,
      group: lesson.group.name,
      // The teacher's explanation of the lesson ("Tushuntirish"), as the editor's HTML.
      notes: lesson.notes,
      materials: lesson.materials.map((m) => ({ id: m.id, type: m.type, content: m.content })),
      homework: lesson.homework
        ? {
            instructions: lesson.homework.instructions,
            dueDate: lesson.homework.dueDate,
            images: lesson.homework.images,
            submissionEnabled: lesson.group.homeworkSubmissionEnabled,
            tasks: tasksWithSubmissions(lesson.homework, lesson.homework.submissions),
          }
        : null,
    }
  })

  app.get('/student/homework', async (request) => {
    const student = me(request)
    const enrollment = await activeEnrollment(student.id)
    if (!enrollment) return []
    const lessons = await prisma.lessonSession.findMany({
      where: { groupId: enrollment.groupId, homework: { isNot: null } },
      orderBy: { date: 'desc' },
      take: 30,
      select: {
        id: true,
        date: true,
        topic: true,
        homework: {
          select: {
            instructions: true,
            dueDate: true,
            images: HOMEWORK_WITH_IMAGES.include.images,
            submissions: { where: { studentId: student.id }, include: SUBMISSION_VIEW },
          },
        },
      },
    })
    const submissionEnabled = enrollment.group.homeworkSubmissionEnabled
    return lessons.map((l) => {
      const { submissions, ...homework } = l.homework!
      return {
        lessonId: l.id,
        date: l.date,
        topic: l.topic,
        ...homework,
        submissionEnabled,
        tasks: tasksWithSubmissions(homework, submissions),
      }
    })
  })

  // Topshirish: one homework, task by task, with what the student handed in for each.
  app.get('/student/homework/:id', async (request) => {
    const student = me(request)
    const { id } = idParams.parse(request.params)
    const groupIds = await enrolledGroupIds(student.id)
    const lesson = await prisma.lessonSession.findFirst({
      where: { id, groupId: { in: groupIds }, homework: { isNot: null } },
      include: {
        group: { select: { name: true, homeworkSubmissionEnabled: true } },
        homework: {
          include: {
            ...HOMEWORK_WITH_IMAGES.include,
            submissions: { where: { studentId: student.id }, include: SUBMISSION_VIEW },
          },
        },
      },
    })
    if (!lesson?.homework) throw new NotFoundError('Homework not found')
    // A voice note or video sent to the bot lands on one task -- say which, so the student knows.
    const botTarget = lesson.group.homeworkSubmissionEnabled ? await botHomeworkTarget(student.id) : null
    return {
      lessonId: lesson.id,
      date: lesson.date,
      topic: lesson.topic,
      group: lesson.group.name,
      instructions: lesson.homework.instructions,
      images: lesson.homework.images,
      submissionEnabled: lesson.group.homeworkSubmissionEnabled,
      maxPhotos: MAX_HOMEWORK_PHOTOS,
      maxVoices: MAX_HOMEWORK_VOICES,
      maxVideos: MAX_HOMEWORK_VIDEOS,
      tasks: tasksWithSubmissions(lesson.homework, lesson.homework.submissions).map((t) => ({
        ...t,
        // What the student sends the bot now lands on this task.
        botTarget: botTarget?.lesson.id === lesson.id && botTarget.task.task === t.task,
      })),
    }
  })

  // One photo per request (the app compresses it first), so a slow connection loses at most one.
  app.post('/student/homework/:id/tasks/:task/photos', { bodyLimit: MAX_UPLOAD_BYTES }, async (request) => {
    const student = me(request)
    const { id, task } = taskParams.parse(request.params)
    const body = request.body
    if (!Buffer.isBuffer(body) || !isSupportedImage(body)) throw new ValidationError('Send a JPEG, PNG or WebP photo')
    if (!opts.fileStore) throw new AppError('Photo uploads are not configured', 503)

    const { lesson, task: target } = await assertCanAddHomeworkFile(student.id, id, task, 'photo')
    const stored = await opts.fileStore.upload(body, {
      ownerChatId: String(request.telegramUser!.id),
      caption: homeworkPhotoCaption(student, lesson.date, lesson.topic, target.name),
    })
    return submissionView(await addHomeworkPhoto(student.id, id, task, stored))
  })

  // A video picked or recorded on the phone, sent as it is.
  app.post('/student/homework/:id/tasks/:task/videos', { bodyLimit: MAX_MEDIA_UPLOAD_BYTES }, async (request) => {
    const student = me(request)
    const { id, task } = taskParams.parse(request.params)
    const body = request.body
    const type = request.headers['content-type'] ?? ''
    if (!Buffer.isBuffer(body) || !type.startsWith('video/')) throw new ValidationError('Send a video')
    if (!opts.fileStore) throw new AppError('Video uploads are not configured', 503)

    const { lesson, task: target } = await assertCanAddHomeworkFile(student.id, id, task, 'video')
    const stored = await opts.fileStore.uploadVideo(body, {
      ownerChatId: String(request.telegramUser!.id),
      caption: homeworkPhotoCaption(student, lesson.date, lesson.topic, target.name),
      fileName: `homework.${mediaExtension(type, 'mp4')}`,
    })
    return submissionView(await addHomeworkVideo(student.id, id, task, stored))
  })

  // An audio recording picked on the phone -- speaking homework, like a voice note sent to the bot.
  app.post('/student/homework/:id/tasks/:task/audios', { bodyLimit: MAX_MEDIA_UPLOAD_BYTES }, async (request) => {
    const student = me(request)
    const { id, task } = taskParams.parse(request.params)
    const body = request.body
    const type = request.headers['content-type'] ?? ''
    if (!Buffer.isBuffer(body) || !type.startsWith('audio/')) throw new ValidationError('Send an audio recording')
    if (!opts.fileStore) throw new AppError('Audio uploads are not configured', 503)

    const { lesson, task: target } = await assertCanAddHomeworkFile(student.id, id, task, 'voice')
    const stored = await opts.fileStore.uploadAudio(body, {
      ownerChatId: String(request.telegramUser!.id),
      caption: homeworkPhotoCaption(student, lesson.date, lesson.topic, target.name),
      fileName: `homework.${mediaExtension(type, 'mp3')}`,
    })
    return submissionView(await addHomeworkVoice(student.id, id, task, stored))
  })

  // "Record it in the bot": the student's next voice notes and videos in the chat go to this task.
  app.post('/student/homework/:id/tasks/:task/bot', async (request) => {
    const { id, task } = taskParams.parse(request.params)
    await setBotHomeworkTask(me(request).id, id, task)
    return { ok: true }
  })

  app.delete('/student/homework-photos/:id', async (request) => {
    const { id } = idParams.parse(request.params)
    const submission = await removeHomeworkPhoto(me(request).id, id)
    return { submission: submission && submissionView(submission) }
  })

  app.get('/student/homework-photos/:id', async (request, reply) => {
    const student = me(request)
    const { id } = idParams.parse(request.params)
    const photo = await prisma.homeworkPhoto.findFirst({ where: { id, submission: { studentId: student.id } } })
    if (!photo) throw new NotFoundError('Photo not found')
    return sendHomeworkFile(reply, opts.fileStore, photo.telegramFileId)
  })

  // Voice notes come in through the bot, or as audio files picked here; here they are played back or taken out again.
  app.delete('/student/homework-voices/:id', async (request) => {
    const { id } = idParams.parse(request.params)
    const submission = await removeHomeworkVoice(me(request).id, id)
    return { submission: submission && submissionView(submission) }
  })

  app.get('/student/homework-voices/:id', async (request, reply) => {
    const student = me(request)
    const { id } = idParams.parse(request.params)
    const voice = await prisma.homeworkVoice.findFirst({ where: { id, submission: { studentId: student.id } } })
    if (!voice) throw new NotFoundError('Voice note not found')
    return sendHomeworkFile(reply, opts.fileStore, voice.telegramFileId)
  })

  // The teacher's spoken feedback on one of the student's submissions.
  app.get('/student/homework-feedback-voices/:id', async (request, reply) => {
    const student = me(request)
    const { id } = idParams.parse(request.params)
    const voice = await prisma.homeworkFeedbackVoice.findFirst({ where: { id, submission: { studentId: student.id } } })
    if (!voice) throw new NotFoundError('Voice note not found')
    return sendHomeworkFile(reply, opts.fileStore, voice.telegramFileId)
  })

  // Videos come in through the bot or picked here, like voice notes.
  app.delete('/student/homework-videos/:id', async (request) => {
    const { id } = idParams.parse(request.params)
    const submission = await removeHomeworkVideo(me(request).id, id)
    return { submission: submission && submissionView(submission) }
  })

  app.get('/student/homework-videos/:id', async (request, reply) => {
    const student = me(request)
    const { id } = idParams.parse(request.params)
    const video = await prisma.homeworkVideo.findFirst({ where: { id, submission: { studentId: student.id } } })
    if (!video) throw new NotFoundError('Video not found')
    return sendHomeworkFile(reply, opts.fileStore, video.telegramFileId)
  })

  // A picture the teacher gave with homework -- for any group the student is or was in.
  app.get('/student/homework-images/:id', async (request, reply) => {
    const { id } = idParams.parse(request.params)
    const groupIds = await enrolledGroupIds(me(request).id)
    const image = await prisma.homeworkImage.findFirst({
      where: { id, groupId: { in: groupIds }, homeworkId: { not: null } },
      select: { telegramFileId: true },
    })
    if (!image) throw new NotFoundError('Image not found')
    return sendHomeworkFile(reply, opts.fileStore, image.telegramFileId)
  })

  app.get('/student/progress', async (request) => {
    const student = me(request)
    const { kind } = progressQuery.parse(request.query)
    const snapshot = await getProgress(student.id, { kind })
    const { start, end } = snapshotRange(kind)
    const marks = await marksBetween(student.id, start, end)

    // Homework is marked through assessments now, so its separate rate isn't reported.
    return {
      timeframe: snapshot.timeframe,
      attendanceRate: snapshot.attendanceRate,
      quizAverage: snapshot.quizAverage,
      academicByCategory: snapshot.academicByCategory,
      points: snapshot.points,
      marks,
    }
  })

  app.get('/student/attendance', async (request) => {
    const student = me(request)
    const { year, month } = monthQuery.parse(request.query)
    const start = new Date(Date.UTC(year, month - 1, 1))
    const end = new Date(Date.UTC(year, month, 1))

    const enrollments = await prisma.enrollment.findMany({ where: { studentId: student.id } })
    const [lessons, records, marks] = await Promise.all([
      enrollments.length
        ? prisma.lessonSession.findMany({
            where: {
              date: { gte: start, lt: end, lte: new Date() },
              OR: enrollments.map((e) => ({
                groupId: e.groupId,
                date: { gte: e.startDate, ...(e.endDate ? { lte: e.endDate } : {}) },
              })),
            },
            select: { id: true, date: true, topic: true, group: { select: { name: true } } },
            orderBy: { date: 'desc' },
          })
        : [],
      prisma.attendance.findMany({
        where: { studentId: student.id, lessonSession: { date: { gte: start, lt: end } } },
        select: { status: true, lessonSessionId: true },
      }),
      // The Kundalik calendar puts each mark on its day, next to that day's attendance.
      marksBetween(student.id, start, new Date(end.getTime() - 1)),
    ])
    const statusByLesson = new Map(records.map((r) => [r.lessonSessionId, r.status]))
    const totals: Record<AttendanceStatus, number> = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 }
    for (const r of records) totals[r.status] += 1

    return {
      rate: calculateAttendanceRate(records.map((r) => r.status)),
      totals,
      days: lessons.map((l) => ({
        lessonId: l.id,
        date: l.date,
        topic: l.topic,
        group: l.group.name,
        status: statusByLesson.get(l.id) ?? null,
      })),
      marks,
    }
  })

  // Kundalik "Butun yil": one row per month of the current academic year (from 1 September), up to this month.
  app.get('/student/attendance/year', async (request) => {
    const student = me(request)
    const now = new Date()
    const firstYear = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1
    const start = new Date(Date.UTC(firstYear, 8, 1))

    const [records, marks] = await Promise.all([
      prisma.attendance.findMany({
        where: { studentId: student.id, lessonSession: { date: { gte: start, lte: now } } },
        select: { status: true, lessonSession: { select: { date: true } } },
      }),
      marksBetween(student.id, start, now),
    ])

    const monthKey = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth()
    const months = []
    for (let key = monthKey(start); key <= monthKey(now); key++) {
      const statuses = records.filter((r) => monthKey(r.lessonSession.date) === key).map((r) => r.status)
      const scores = marks
        .filter((m) => monthKey(m.date) === key && m.maxScore > 0)
        .map((m) => toPercentage(m.score, m.maxScore))
      const counted = statuses.filter((s) => s !== 'EXCUSED')
      months.push({
        year: Math.floor(key / 12),
        month: (key % 12) + 1,
        lessons: counted.length,
        attended: counted.filter((s) => s === 'PRESENT' || s === 'LATE').length,
        attendanceRate: calculateAttendanceRate(statuses),
        markAverage: scores.length ? scores.reduce((sum, v) => sum + v, 0) / scores.length : null,
      })
    }
    return { months: months.reverse() }
  })

  // The Kundalik's growth chart: every lesson day, attendance mark and mark so far, as bare dates
  // and numbers -- the screen sums them into weeks, months or a year itself.
  app.get('/student/progress-history', async (request) => {
    const student = me(request)
    const now = new Date()
    const enrollments = await prisma.enrollment.findMany({ where: { studentId: student.id } })
    const [lessonDays, records, marks] = await Promise.all([
      enrollments.length
        ? prisma.lessonSession.findMany({
            where: {
              date: { lte: now },
              OR: enrollments.map((e) => ({
                groupId: e.groupId,
                date: { gte: e.startDate, ...(e.endDate ? { lte: e.endDate } : {}) },
              })),
            },
            select: { date: true },
          })
        : [],
      prisma.attendance.findMany({
        where: { studentId: student.id, lessonSession: { date: { lte: now } } },
        select: { status: true, lessonSession: { select: { date: true } } },
      }),
      marksBetween(student.id, new Date(0), now),
    ])
    return {
      lessonDays: lessonDays.map((l) => l.date),
      attendance: records.map((r) => ({ date: r.lessonSession.date, status: r.status })),
      marks: marks.filter((m) => m.maxScore > 0).map((m) => ({ date: m.date, score: m.score, maxScore: m.maxScore })),
    }
  })

  app.get('/student/profile', async (request) => {
    const student = me(request)
    const [enrollment, points, linkedAccounts] = await Promise.all([
      activeEnrollment(student.id),
      prisma.pointTransaction.findMany({ where: { studentId: student.id }, select: { points: true } }),
      studentChatIds(student.id).then((chats) => chats.length),
    ])
    return {
      student: {
        firstName: student.firstName,
        lastName: student.lastName,
        dob: student.dob,
        phone: student.phone,
        status: student.status,
      },
      group: groupSummary(enrollment),
      memberSince: enrollment?.startDate ?? null,
      totalPoints: sumPoints(points),
      linkedAccounts,
    }
  })

  app.get('/student/quizzes', async (request) => listQuizzesForStudent(me(request).id))

  app.post('/student/quizzes/:id/start', async (request) => {
    const { id } = idParams.parse(request.params)
    return startQuizAttempt(id, me(request).id)
  })

  app.post('/student/quiz-attempts/:id/answer', async (request) => {
    const { id } = idParams.parse(request.params)
    const { optionId } = answerBody.parse(request.body)
    return answerQuizQuestion(id, optionId, me(request).id)
  })

  // SMART games: start or pick up the one play, take answers (timed here, not on the phone), move on.
  app.get('/student/smart-games', async (request) => listSmartGamesForStudent(me(request).id))

  app.post('/student/smart-games/:id/play', async (request) => {
    const { id } = idParams.parse(request.params)
    return playSmartGame(id, me(request).id)
  })

  app.post('/student/smart-plays/:id/next', async (request) => {
    const { id } = idParams.parse(request.params)
    return smartPlayState(id, me(request).id)
  })

  app.post('/student/smart-plays/:id/answer', async (request) => {
    const { id } = idParams.parse(request.params)
    const { questionId, optionId } = smartAnswerBody.parse(request.body)
    return answerSmartQuestion(id, questionId, optionId, me(request).id)
  })

  // Practice (no points): Kunlik 5, Takrorlash and Juftini top, from the student's word bank.
  app.get('/student/practice', async (request) => practiceSummary(me(request).id))

  app.get('/student/practice/daily', async (request) => dailyChallenge(me(request).id))

  app.post('/student/practice/daily', async (request) => finishDaily(me(request).id, practiceResultsBody.parse(request.body).results))

  app.get('/student/practice/review', async (request) => reviewSession(me(request).id))

  app.post('/student/practice/review', async (request) => finishReview(me(request).id, practiceResultsBody.parse(request.body).results))

  app.get('/student/practice/match', async (request) => matchPairs(me(request).id))

  // Oʻqituvchi bilan muloqot: the family's thread with the teacher. Opening it marks the teacher's answers seen.
  app.get('/student/chat', async (request) => {
    const student = me(request)
    const [enrollment, messages] = await Promise.all([
      activeEnrollment(student.id),
      getFamilyThread(student.id, String(request.telegramUser!.id)),
    ])
    return {
      teacher: enrollment ? { name: enrollment.group.teacher.fullName, phone: enrollment.group.teacher.phone } : null,
      messages,
    }
  })

  app.post('/student/chat/messages', async (request) => {
    const student = me(request)
    const { text } = chatMessageBody.parse(request.body)
    const user = request.telegramUser!
    const { message } = await postFamilyMessage({
      studentId: student.id,
      chatId: String(user.id),
      senderName: telegramDisplayName(user),
      text,
    })
    return { id: message.id, fromFamily: true, mine: true, senderName: message.senderName, text: message.text, createdAt: message.createdAt }
  })
}

/** Same calendar ranges getProgress uses for today/week/month. */
function snapshotRange(kind: 'today' | 'week' | 'month') {
  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  if (kind === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
  if (kind === 'month') start.setDate(1)
  return { start, end: now }
}

/** Every assessment result and finished quiz dated in [start, end], newest first. */
async function marksBetween(studentId: string, start: Date, end: Date) {
  const [assessmentResults, quizAttempts] = await Promise.all([
    prisma.assessmentResult.findMany({
      where: { studentId, assessment: { date: { gte: start, lte: end } } },
      include: { assessment: { include: { category: true } } },
    }),
    prisma.quizAttempt.findMany({
      where: { studentId, completedAt: { not: null }, quiz: { lessonSession: { date: { gte: start, lte: end } } } },
      include: { quiz: { include: { lessonSession: true, _count: { select: { questions: true } } } } },
    }),
  ])

  return [
    ...assessmentResults.map((r) => ({
      id: r.id,
      kind: 'assessment' as const,
      date: r.assessment.date,
      title: r.assessment.title,
      category: r.assessment.category.name,
      score: r.score,
      maxScore: r.assessment.maxScore,
    })),
    ...quizAttempts.map((a) => ({
      id: a.id,
      kind: 'quiz' as const,
      date: a.quiz.lessonSession.date,
      title: a.quiz.title,
      category: 'Test',
      score: a.correctCount ?? 0,
      maxScore: a.quiz._count.questions,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime())
}

/** The active group's upcoming lesson moves, shaped for the Mini App. */
async function scheduleChanges(enrollment: Awaited<ReturnType<typeof activeEnrollment>>) {
  if (!enrollment) return []
  const reschedules = await upcomingReschedules(enrollment.groupId)
  return reschedules.map((r) => ({
    id: r.id,
    originalDate: r.originalDate,
    regularTime: enrollment.group.scheduleTime,
    newDate: r.newDate,
    newTime: r.newTime,
    reason: r.reason,
  }))
}

/** A classmate as the Mini App shows them -- first name and last initial only. */
const shortName = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName.charAt(0)}.`.trim()

/**
 * Everyone in the active group, placed by the points they earned in it within `range`
 * (this month, on the home screen). Classmates appear by first name and last initial
 * only, and no ids leave the server -- the student's own row is flagged `isMe` instead.
 */
async function groupRanking(
  enrollment: Awaited<ReturnType<typeof activeEnrollment>>,
  studentId: string,
  range: { start: Date; end: Date },
) {
  if (!enrollment) return null
  const leaderboard = await getGroupLeaderboard(enrollment.groupId, range)
  const rows = placesByPoints(
    // Classmates tied on points are listed alphabetically.
    leaderboard.map(({ student, points }) => ({
      name: shortName(student),
      points,
      isMe: student.id === studentId,
    })).sort((a, b) => a.name.localeCompare(b.name)),
  )
  const mine = rows.find((row) => row.isMe)
  return { myPlace: mine?.place ?? null, myPoints: mine?.points ?? 0, rows }
}

/** The active group's last six monthly champions, shaped like the ranking's rows. */
async function groupChampions(enrollment: Awaited<ReturnType<typeof activeEnrollment>>, studentId: string, now: Date) {
  if (!enrollment) return []
  const months = await listGroupChampions(enrollment.groupId, { limit: 6, now })
  return months.map((m) => ({
    year: m.year,
    month: m.month,
    winners: m.winners.map((w) => ({ name: shortName(w.student), points: w.points, isMe: w.student.id === studentId })),
  }))
}
