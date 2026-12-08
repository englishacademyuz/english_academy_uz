import { Api } from 'grammy'
import {
  claimChampionAnnouncement,
  finalizeExpiredAttempts,
  finalizeExpiredSmartPlays,
  groupRecipients,
  pendingChampionAnnouncements,
  settleLastMonthChampions,
} from '@tashkurgan/domain'
import { telegramFileStore } from './telegram/fileStore'
import { buildApp } from './app'
import { config } from './config'
import {
  announceAbsence,
  announceAnnouncement,
  announceChampions,
  announceHomeworkReview,
  announceLessonChange,
  announcePaymentReminder,
  announceQuiz,
  announceSmartGame,
  leaveGroupChat,
  announceStaffMessage,
  createBot,
  retractAnnouncement,
} from './bot/client'

// Long polling for now (no public HTTPS URL to receive webhooks in local
// dev/this environment). Swapping to bot.api.setWebhook() + mounting
// bot.webhookCallback() as a Fastify route is a small change later, per
// docs/ARCHITECTURE.md §6 -- the handler logic itself doesn't change.
// Homework photos are kept on Telegram (see telegram/fileStore.ts), so the store needs the bot.
const fileStore = config.telegramBotToken
  ? telegramFileStore(new Api(config.telegramBotToken), config.telegramBotToken, config.telegramStorageChatId)
  : undefined
const bot = config.telegramBotToken
  ? createBot(config.telegramBotToken, { miniAppUrl: config.miniAppUrl, fileStore })
  : null

const app = await buildApp({
  quizNotifier: bot ? (recipients, quiz) => announceQuiz(bot, config.miniAppUrl, recipients, quiz) : undefined,
  smartNotifier: bot ? (recipients, game) => announceSmartGame(bot, config.miniAppUrl, recipients, game) : undefined,
  lessonChangeNotifier: bot
    ? (recipients, change) => announceLessonChange(bot, config.miniAppUrl, recipients, change)
    : undefined,
  paymentReminderNotifier: bot
    ? (chatIds, reminder) => announcePaymentReminder(bot, config.miniAppUrl, chatIds, reminder)
    : undefined,
  absenceNotifier: bot ? (chatIds, absence) => announceAbsence(bot, config.miniAppUrl, chatIds, absence) : undefined,
  chatNotifier: bot ? (chatIds, message) => announceStaffMessage(bot, config.miniAppUrl, chatIds, message) : undefined,
  homeworkReviewNotifier: bot
    ? (chatIds, review) => announceHomeworkReview(bot, config.miniAppUrl, chatIds, review)
    : undefined,
  announcementNotifier: bot
    ? {
        send: (chatIds, announcement) => announceAnnouncement(bot, config.miniAppUrl, chatIds, announcement),
        retract: (messages) => retractAnnouncement(bot, messages),
      }
    : undefined,
  groupChatBot: bot
    ? {
        username: () => (bot.isInited() ? bot.botInfo.username : null),
        leave: (chatId, groupName) => leaveGroupChat(bot, chatId, groupName),
      }
    : undefined,
  homeworkFileStore: fileStore,
})

app.listen({ port: config.port, host: '0.0.0.0' }).catch((err) => {
  app.log.error(err)
  process.exit(1)
})

if (bot) {
  bot.start()
  app.log.info('Telegram bot started (long polling)')
  // The chat's menu button opens the Mini App from anywhere in the chat, and (unlike a
  // reply-keyboard button) passes the signed init data the Mini App authenticates with.
  bot.api
    .setChatMenuButton({ menu_button: { type: 'web_app', text: 'Ilova', web_app: { url: config.miniAppUrl } } })
    .catch((err) => app.log.error({ err }, 'Setting the Mini App menu button failed'))
} else {
  app.log.warn('TELEGRAM_BOT_TOKEN not set -- Telegram bot not started')
}

// Scores attempts left unfinished when a quiz's deadline passes, so their points
// land on time even if nobody opens the quiz again. Reads also do this lazily.
const QUIZ_SWEEP_MS = 60_000
setInterval(() => {
  finalizeExpiredAttempts().catch((err) => app.log.error({ err }, 'Quiz deadline sweep failed'))
  finalizeExpiredSmartPlays().catch((err) => app.log.error({ err }, 'SMART deadline sweep failed'))
}, QUIZ_SWEEP_MS)

// Writes each group's champion for the month that just ended, soon after midnight on the 1st
// (Tashkent), then tells the group's chats in Telegram. Settled and announced months are skipped,
// so most runs do nothing. Reads also settle lazily; the announcement still goes out from here.
const CHAMPION_SWEEP_MS = 5 * 60_000
async function championSweep() {
  await settleLastMonthChampions()
  if (!bot) return
  for (const champions of await pendingChampionAnnouncements()) {
    if (!(await claimChampionAnnouncement(champions))) continue
    await announceChampions(bot, config.miniAppUrl, await groupRecipients(champions.groupId), champions)
  }
}
const runChampionSweep = () => championSweep().catch((err) => app.log.error({ err }, 'Monthly champion sweep failed'))
runChampionSweep()
setInterval(runChampionSweep, CHAMPION_SWEEP_MS)
