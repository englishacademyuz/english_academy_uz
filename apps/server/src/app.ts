import Fastify from 'fastify'
import cors from '@fastify/cors'
import authPlugin from './plugins/auth'
import studentAuthPlugin from './plugins/studentAuth'
import errorHandlerPlugin from './plugins/errorHandler'
import { config } from './config'
import { authRoutes } from './routes/auth'
import { subjectRoutes } from './routes/subjects'
import { courseRoutes } from './routes/courses'
import { levelRoutes } from './routes/levels'
import { teacherRoutes } from './routes/teachers'
import { studentRoutes } from './routes/students'
import { groupRoutes, type GroupChatBot } from './routes/groups'
import { lessonSessionRoutes } from './routes/lessonSessions'
import { assessmentRoutes } from './routes/assessments'
import { progressRoutes } from './routes/progress'
import { paymentRoutes, type PaymentReminderNotifier } from './routes/payments'
import { absenceRoutes, type AbsenceNotifier } from './routes/absences'
import { pointRoutes } from './routes/points'
import { quizRoutes, type QuizNotifier } from './routes/quizzes'
import { smartGameRoutes, type SmartNotifier } from './routes/smartGames'
import { groupWordRoutes } from './routes/groupWords'
import { miniAppRoutes } from './routes/miniApp'
import { conversationRoutes, type ChatNotifier } from './routes/conversations'
import { scheduleRoutes, type LessonChangeNotifier } from './routes/schedule'
import { homeworkSubmissionRoutes, type HomeworkReviewNotifier } from './routes/homeworkSubmissions'
import { homeworkImageRoutes } from './routes/homeworkImages'
import { announcementRoutes, type AnnouncementNotifier } from './routes/announcements'
import type { HomeworkFileStore } from './telegram/fileStore'

export type BuildAppOptions = {
  /** Announces sent quizzes in Telegram; omitted (no bot) means sending just opens the quiz. */
  quizNotifier?: QuizNotifier
  /** Announces sent SMART games in Telegram; omitted (no bot) means sending just opens the game. */
  smartNotifier?: SmartNotifier
  /** Tells a group's Telegram chats a lesson moved; omitted (no bot) means changes are saved silently. */
  lessonChangeNotifier?: LessonChangeNotifier
  /** Reminds a student's Telegram chats about a payment; omitted (no bot) means the button sends nothing. */
  paymentReminderNotifier?: PaymentReminderNotifier
  /** Tells a student's Telegram chats they missed a lesson; omitted (no bot) means the button sends nothing. */
  absenceNotifier?: AbsenceNotifier
  /** Delivers staff answers in the family chat to the student's Telegram chats; omitted (no bot) means they're only saved. */
  chatNotifier?: ChatNotifier
  /** Tells a student's Telegram chats their homework photos were checked; omitted (no bot) means reviews are only saved. */
  homeworkReviewNotifier?: HomeworkReviewNotifier
  /** Sends announcements to the groups' Telegram chats and takes them back; omitted (no bot) means they only show in the Mini App. */
  announcementNotifier?: AnnouncementNotifier
  /** Links groups' own Telegram chats; omitted (no bot) means they can't be linked. */
  groupChatBot?: GroupChatBot
  /** Keeps homework photos and pictures on Telegram; omitted (no bot) means they can't be uploaded or viewed. */
  homeworkFileStore?: HomeworkFileStore
  /** Verifies Telegram Mini App init data; defaults to the configured bot token. */
  telegramBotToken?: string
}

export async function buildApp(options: BuildAppOptions = {}) {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' })

  // admin-web runs on a separate dev-server port; credentials: true is
  // required so the auth cookie is sent on cross-port requests.
  await app.register(cors, { origin: config.webOrigin, credentials: true })
  await app.register(errorHandlerPlugin)
  await app.register(authPlugin)
  await app.register(studentAuthPlugin, { botToken: options.telegramBotToken ?? config.telegramBotToken })

  // `commit` says which code is live -- Railway sets RAILWAY_GIT_COMMIT_SHA on every deploy, so
  // after a push, /health shows whether the server has caught up with the web app.
  app.get('/health', async () => ({ status: 'ok', commit: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? null }))

  await app.register(authRoutes, { prefix: '/auth' })
  await app.register(subjectRoutes, { prefix: '/subjects' })
  await app.register(courseRoutes)
  await app.register(levelRoutes)
  await app.register(teacherRoutes, { prefix: '/teachers' })
  await app.register(studentRoutes, { prefix: '/students' })
  await app.register(groupRoutes, { chatBot: options.groupChatBot })
  await app.register(lessonSessionRoutes)
  await app.register(assessmentRoutes)
  await app.register(progressRoutes)
  await app.register(paymentRoutes, { notifier: options.paymentReminderNotifier })
  await app.register(absenceRoutes, { notifier: options.absenceNotifier })
  await app.register(pointRoutes)
  await app.register(quizRoutes, { notifier: options.quizNotifier })
  await app.register(smartGameRoutes, { notifier: options.smartNotifier })
  await app.register(groupWordRoutes)
  await app.register(scheduleRoutes, { notifier: options.lessonChangeNotifier })
  await app.register(conversationRoutes, { notifier: options.chatNotifier })
  await app.register(homeworkSubmissionRoutes, {
    fileStore: options.homeworkFileStore,
    notifier: options.homeworkReviewNotifier,
  })
  await app.register(homeworkImageRoutes, { fileStore: options.homeworkFileStore })
  await app.register(announcementRoutes, { fileStore: options.homeworkFileStore, notifier: options.announcementNotifier })
  // The Telegram Mini App's API -- its own auth (Telegram init data), not the admin cookie.
  await app.register(miniAppRoutes, { fileStore: options.homeworkFileStore })

  return app
}
