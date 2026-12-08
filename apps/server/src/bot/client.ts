import { Bot, InlineKeyboard } from 'grammy'
import type { UserFromGetMe } from 'grammy/types'
import { prisma } from '@tashkurgan/db'
import {
  addHomeworkPhoto,
  addHomeworkVideo,
  addHomeworkVoice,
  botHomeworkTarget,
  CHAT_MESSAGE_MAX_LENGTH,
  looksLikeLinkingCode,
  MAX_HOMEWORK_PHOTOS,
  MAX_HOMEWORK_VIDEOS,
  MAX_HOMEWORK_VOICES,
  postFamilyMessage,
  redeemLinkingCode,
  chatAccess,
  chooseChatStudent,
  connectGroupChat,
  forgetGroupChat,
  moveGroupChat,
  renameGroupChat,
  type ChampionAnnouncement,
  type Recipient,
  type StoredPhoto,
  type StoredVideo,
  type StoredVoice,
} from '@tashkurgan/domain'
import { ConflictError, NotFoundError } from '@tashkurgan/shared'
import type { QuizAnnouncement } from '../routes/quizzes'
import type { SmartAnnouncement } from '../routes/smartGames'
import type { PaymentReminderAnnouncement } from '../routes/payments'
import type { AbsenceAnnouncement } from '../routes/absences'
import type { LessonChangeAnnouncement } from '../routes/schedule'
import type { StaffMessageAnnouncement } from '../routes/conversations'
import type { AnnouncementBroadcast, SentMessage } from '../routes/announcements'
import { homeworkPhotoCaption, type HomeworkReviewAnnouncement } from '../routes/homeworkSubmissions'
import { largestPhoto, MAX_DOWNLOAD_BYTES, type HomeworkFileStore } from '../telegram/fileStore'
import { telegramDisplayName } from '../telegram/initData'
import type { BotContext } from './types'
import {
  CHOOSE_STUDENT,
  familyMenuKeyboard,
  MENU_LABELS,
  miniAppMenuKeyboard,
  openAnnouncementKeyboard,
  openChatKeyboard,
  openHomeKeyboard,
  openHomeworkKeyboard,
  openMiniAppKeyboard,
  quizStartKeyboard,
  smartStartKeyboard,
} from './keyboards'
import * as fmt from './format'

/**
 * The bot is for linking, notifications and the family chat with the teacher
 * (any other text a linked chat sends is a message to the teacher), plus homework photos,
 * voice notes and videos in groups that take them (each goes to one homework task); everything
 * a student (or parent) browses -- lessons, homework, progress, attendance,
 * quizzes -- is in the Telegram Mini App at `miniAppUrl`.
 */
export type BotOptions = {
  /** Lets tests skip the real getMe network call -- production always fetches it live. */
  botInfo?: UserFromGetMe
  /** HTTPS base URL of the student Mini App (e.g. https://…/student). */
  miniAppUrl?: string
  /** Keeps homework photos, voice notes and videos sent to the chat; without it, they're refused like other non-text messages. */
  fileStore?: HomeworkFileStore
  /** How long to wait for the rest of an album before confirming it (tests use 0). */
  homeworkReceiptDelayMs?: number
}

/**
 * A button for a message: in a private chat the Mini App button it always had; in a group's own
 * Telegram chat a plain t.me link that opens the Mini App at `startParam` (Telegram allows Mini App
 * buttons in private chats only; the link needs the bot's Mini App turned on in BotFather).
 */
function buttonFor(bot: Bot<BotContext>, recipient: Recipient, privateKeyboard: InlineKeyboard | null, label: string, startParam: string) {
  if (!recipient.groupChat) return privateKeyboard ? { reply_markup: privateKeyboard } : {}
  let username: string
  try {
    username = bot.botInfo.username
  } catch {
    return {}
  }
  return { reply_markup: new InlineKeyboard().url(label, `https://t.me/${username}?startapp=${startParam}`) }
}

/** Image files sent "as a file" (uncompressed) count as homework photos too. */
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

/** Whose homework a file is; `forName` is set on a phone siblings share, so the replies say whose. */
type HomeworkSender = { id: string; firstName: string; lastName: string; forName?: string }

/** The student's current group takes homework through the platform. */
async function takesHomework(studentId: string) {
  const enabled = await prisma.enrollment.count({
    where: { studentId, status: 'ACTIVE', group: { homeworkSubmissionEnabled: true } },
  })
  return enabled > 0
}

/** What a chat may open (student and parents alike): the student it last chose, and any tied siblings. */
type Access = NonNullable<Awaited<ReturnType<typeof chatAccess>>>

const fullName = (s: { firstName: string; lastName: string }) => `${s.firstName} ${s.lastName}`

/** A phone siblings share -- its messages then say whose they are. */
const isFamily = (access: Access) => access.students.length > 1

/**
 * Whose homework a file from this chat is: the student the chat last chose -- unless that's a
 * sibling whose group doesn't take homework and exactly one other sibling's does.
 */
async function homeworkStudent(access: Access) {
  if (!isFamily(access) || (await takesHomework(access.current.id))) return access.current
  const takers = []
  for (const s of access.students) if (await takesHomework(s.id)) takers.push(s)
  return takers.length === 1 ? takers[0] : access.current
}

/** Whose homework a file from the chat is, or null for an unlinked chat. */
async function homeworkSender(chatId: string): Promise<HomeworkSender | null> {
  const access = await chatAccess(chatId)
  if (!access) return null
  const student = await homeworkStudent(access)
  return { ...student, forName: isFamily(access) ? fullName(student) : undefined }
}

function menuMessage(access: Access, miniAppUrl: string) {
  if (!isFamily(access)) {
    return { text: fmt.formatMenu(fullName(access.current)), keyboard: miniAppMenuKeyboard(miniAppUrl) }
  }
  return {
    text: fmt.formatFamilyMenu(access.students.map(fullName), fullName(access.current)),
    keyboard: familyMenuKeyboard(miniAppUrl, access.students, access.current.id),
  }
}

async function sendMenu(ctx: BotContext, access: Access, miniAppUrl?: string) {
  if (!miniAppUrl) {
    await ctx.reply(fmt.formatMiniAppUnavailable())
    return
  }
  // Clears the old reply keyboard (📚 📊 📝 …) left over from the text-based bot;
  // a message can't carry both a keyboard removal and inline buttons.
  await ctx.reply('✅', { reply_markup: { remove_keyboard: true } })
  const { text, keyboard } = menuMessage(access, miniAppUrl)
  await ctx.reply(text, { parse_mode: 'HTML', reply_markup: keyboard })
}

/** Links (or re-points) this chat with the code the admin gave the student or parent. */
async function handleLinkingCode(ctx: BotContext, chatId: string, text: string, miniAppUrl?: string) {
  try {
    await redeemLinkingCode(text, chatId)
  } catch (err) {
    if (err instanceof NotFoundError) {
      await ctx.reply(fmt.formatCodeNotFound())
    } else if (err instanceof ConflictError) {
      await ctx.reply(fmt.formatCodeExpired())
    } else {
      console.error('Telegram linking failed:', err)
      await ctx.reply(fmt.formatCodeFailed())
    }
    return
  }
  await ctx.reply('✅ Hisobingiz muvaffaqiyatli ulandi!')
  const access = await chatAccess(chatId)
  if (access) await sendMenu(ctx, access, miniAppUrl)
}

/** Relays a linked chat's text to the teacher -- confirmed with a reaction, plus a line when a new run of messages starts. */
async function handleFamilyMessage(ctx: BotContext, access: Access, chatId: string, text: string, miniAppUrl?: string) {
  const { startsTurn } = await postFamilyMessage({
    studentId: access.current.id,
    chatId,
    senderName: ctx.from ? telegramDisplayName(ctx.from) : '',
    text,
  })
  // Reactions are a newer Bot API feature -- a client that can't show one still gets the line below.
  await ctx.react('👌').catch(() => {})
  if (startsTurn) {
    await ctx.reply(fmt.formatChatDelivered(isFamily(access) ? fullName(access.current) : undefined), {
      parse_mode: 'HTML',
      ...(miniAppUrl ? { reply_markup: openChatKeyboard(miniAppUrl) } : {}),
    })
  }
}

export function createBot(token: string, options: BotOptions = {}) {
  const { botInfo, miniAppUrl, fileStore, homeworkReceiptDelayMs = 1500 } = options
  const bot = new Bot<BotContext>(token, botInfo ? { botInfo } : undefined)

  // One receipt per run of photos (an album arrives as one message per photo): each new photo
  // pushes the receipt back a little, and it then reports the submission as it stands.
  const pendingReceipts = new Map<string, ReturnType<typeof setTimeout>>()
  function scheduleReceipt(chatId: string, send: () => Promise<unknown>) {
    clearTimeout(pendingReceipts.get(chatId))
    pendingReceipts.set(
      chatId,
      setTimeout(() => {
        pendingReceipts.delete(chatId)
        send().catch((err) => console.error('Homework receipt failed:', err))
      }, homeworkReceiptDelayMs),
    )
  }

  /**
   * Attaches a file a linked chat sent to one homework task (see `botHomeworkTarget`: the one
   * picked in the Mini App, else the open one due soonest): `attach` stores it (captioned with
   * whose it is) and adds it to that task's submission. False when their group doesn't take
   * homework through the platform.
   */
  async function handleHomeworkFile(
    ctx: BotContext,
    student: HomeworkSender,
    attach: (store: HomeworkFileStore, lessonId: string, task: string, caption: string) => Promise<{ id: string }>,
  ): Promise<boolean> {
    if (!fileStore) return false
    const chatId = String(ctx.chat!.id)
    if (!(await takesHomework(student.id))) return false

    const target = await botHomeworkTarget(student.id)
    if (!target) {
      scheduleReceipt(chatId, () => ctx.reply(fmt.formatNoOpenHomework()))
      return true
    }
    const { lesson, task } = target
    // The written homework is only worth naming next to picture tasks.
    const taskName = task.name ?? (target.taskCount > 1 ? 'Yozma vazifa' : null)
    try {
      const submission = await attach(fileStore, lesson.id, task.task, homeworkPhotoCaption(student, lesson.date, lesson.topic, taskName))
      await ctx.react('👌').catch(() => {})
      scheduleReceipt(chatId, async () => {
        const counts = await prisma.homeworkSubmission.findUnique({
          where: { id: submission.id },
          select: { _count: { select: { photos: true, voices: true, videos: true } } },
        })
        if (!counts) return
        const receipt = {
          studentName: student.forName,
          date: lesson.date,
          topic: lesson.topic,
          taskName,
          otherTasks: target.taskCount > 1,
          photoCount: counts._count.photos,
          voiceCount: counts._count.voices,
          videoCount: counts._count.videos,
        }
        await ctx.reply(fmt.formatHomeworkReceived(receipt), {
          parse_mode: 'HTML',
          ...(miniAppUrl ? { reply_markup: openHomeworkKeyboard(miniAppUrl, lesson.id) } : {}),
        })
      })
    } catch (err) {
      if (err instanceof ConflictError && err.message === 'TOO_MANY_PHOTOS') {
        scheduleReceipt(chatId, () => ctx.reply(fmt.formatTooManyHomeworkPhotos(MAX_HOMEWORK_PHOTOS)))
      } else if (err instanceof ConflictError && err.message === 'TOO_MANY_VOICES') {
        scheduleReceipt(chatId, () => ctx.reply(fmt.formatTooManyHomeworkVoices(MAX_HOMEWORK_VOICES)))
      } else if (err instanceof ConflictError && err.message === 'TOO_MANY_VIDEOS') {
        scheduleReceipt(chatId, () => ctx.reply(fmt.formatTooManyHomeworkVideos(MAX_HOMEWORK_VIDEOS)))
      } else if (err instanceof ConflictError && err.message === 'DEADLINE_PASSED') {
        // A lone emoji first -- Telegram shows it big and animated, like a sticker.
        scheduleReceipt(chatId, async () => {
          await ctx.reply('😔')
          await ctx.reply(
            fmt.formatHomeworkDeadlinePassed({
              studentName: student.forName,
              date: lesson.date,
              topic: lesson.topic,
              taskName,
              closesAt: task.dueDate,
            }),
            { parse_mode: 'HTML' },
          )
        })
      } else {
        throw err
      }
    }
    return true
  }

  function handleHomeworkPhoto(ctx: BotContext, student: HomeworkSender, photo: StoredPhoto, kind: 'photo' | 'document') {
    return handleHomeworkFile(ctx, student, async (store, lessonId, task, caption) =>
      addHomeworkPhoto(student.id, lessonId, task, await store.keep(photo, caption, kind)),
    )
  }

  function handleHomeworkVoice(ctx: BotContext, student: HomeworkSender, voice: StoredVoice, kind: 'voice' | 'audio') {
    return handleHomeworkFile(ctx, student, async (store, lessonId, task, caption) =>
      addHomeworkVoice(student.id, lessonId, task, await store.keepVoice(voice, caption, kind)),
    )
  }

  function handleHomeworkVideo(ctx: BotContext, student: HomeworkSender, video: StoredVideo) {
    return handleHomeworkFile(ctx, student, async (store, lessonId, task, caption) =>
      addHomeworkVideo(student.id, lessonId, task, await store.keepVideo(video, caption)),
    )
  }

  // --- A group's own Telegram chat ---------------------------------------------------------------
  // The bot only posts there. It listens for nothing but its own membership, the chat's renames and
  // upgrades, and the /start its "add to group" link sends with the connect code.

  // Removed from a chat (or the chat deleted): no group posts there any more.
  bot.on('my_chat_member', async (ctx, next) => {
    const status = ctx.myChatMember.new_chat_member.status
    if (ctx.chat.type !== 'private' && (status === 'left' || status === 'kicked')) await forgetGroupChat(String(ctx.chat.id))
    await next()
  })

  const groupChats = bot.chatType(['group', 'supergroup'])
  // Telegram turned the group into a supergroup: same chat, new id.
  groupChats.on('message:migrate_to_chat_id', async (ctx) => {
    await moveGroupChat(String(ctx.chat.id), String(ctx.message.migrate_to_chat_id))
  })
  groupChats.on('message:new_chat_title', async (ctx) => {
    await renameGroupChat(String(ctx.chat.id), ctx.message.new_chat_title)
  })
  groupChats.command('start', async (ctx) => {
    const code = ctx.match.trim()
    const result = code ? await connectGroupChat(code, String(ctx.chat.id), ctx.chat.title) : ({ status: 'unknown' } as const)
    if (result.status === 'linked') await ctx.reply(fmt.formatGroupChatLinked(result.groupName, result.previousGroupName), { parse_mode: 'HTML' })
    else if (result.status === 'expired') await ctx.reply(fmt.formatGroupChatCodeExpired())
    else await ctx.reply(fmt.formatGroupChatHowTo(), { parse_mode: 'HTML' })
  })
  // Everything else in a group chat is the members' own talk: not for the bot.
  groupChats.use(() => {})
  bot.chatType('channel').use(() => {})

  bot.command(['start', 'menu'], async (ctx) => {
    const access = await chatAccess(String(ctx.chat.id))
    if (access) {
      await sendMenu(ctx, access, miniAppUrl)
      return
    }
    await ctx.reply(fmt.formatWelcome())
  })

  bot.on('message:text', async (ctx) => {
    if (ctx.message.text.startsWith('/')) return

    const chatId = String(ctx.chat.id)
    const text = ctx.message.text.trim()
    const access = await chatAccess(chatId)

    // Unlinked chats can only send a code; linked ones may send another code
    // to switch to a different student (e.g. a parent with two children who aren't tied as siblings).
    if (!access || looksLikeLinkingCode(text)) {
      await handleLinkingCode(ctx, chatId, text, miniAppUrl)
      return
    }

    // A tap on a button of the old reply keyboard brings up the Mini App menu.
    if (MENU_LABELS.has(text)) {
      await sendMenu(ctx, access, miniAppUrl)
      return
    }

    // Anything else is a message to the teacher.
    if (text.length > CHAT_MESSAGE_MAX_LENGTH) {
      await ctx.reply(fmt.formatChatTooLong(CHAT_MESSAGE_MAX_LENGTH))
      return
    }
    await handleFamilyMessage(ctx, access, chatId, text, miniAppUrl)
  })

  // A photo (or an image sent as a file) is homework, in groups that take it.
  bot.on(['message:photo', 'message:document'], async (ctx, next) => {
    const student = await homeworkSender(String(ctx.chat.id))
    if (!student) return next()
    const { photo, document } = ctx.message
    if (photo?.length) {
      if (await handleHomeworkPhoto(ctx, student, largestPhoto(photo), 'photo')) return
    } else if (document && IMAGE_MIME_TYPES.has(document.mime_type ?? '')) {
      const stored = { fileId: document.file_id, fileUniqueId: document.file_unique_id, size: document.file_size ?? null }
      if (await handleHomeworkPhoto(ctx, student, stored, 'document')) return
    }
    return next()
  })

  // A voice note (or an audio file, e.g. from a recorder app) is speaking homework, in groups that take homework.
  bot.on(['message:voice', 'message:audio'], async (ctx, next) => {
    const student = await homeworkSender(String(ctx.chat.id))
    if (!student) return next()
    const { voice, audio } = ctx.message
    const file = voice ?? audio!
    const stored = { fileId: file.file_id, fileUniqueId: file.file_unique_id, duration: file.duration, size: file.file_size ?? null }
    // Telegram's bots can't download anything bigger, so it could never be played back.
    if ((file.file_size ?? 0) > MAX_DOWNLOAD_BYTES) {
      if (!fileStore || !(await takesHomework(student.id))) return next()
      await ctx.reply(fmt.formatHomeworkAudioTooBig())
      return
    }
    if (await handleHomeworkVoice(ctx, student, stored, voice ? 'voice' : 'audio')) return
    return next()
  })

  // A video -- a round video message or a regular one -- is speaking homework too.
  bot.on(['message:video_note', 'message:video'], async (ctx, next) => {
    const student = await homeworkSender(String(ctx.chat.id))
    if (!student) return next()
    const { video_note: note, video } = ctx.message
    const file = note ?? video!
    const stored: StoredVideo = {
      fileId: file.file_id,
      fileUniqueId: file.file_unique_id,
      round: !!note,
      duration: file.duration,
      width: note ? note.length : video!.width,
      height: note ? note.length : video!.height,
      size: file.file_size ?? null,
    }
    // Telegram's bots can't download anything bigger, so it could never be played back.
    if ((file.file_size ?? 0) > MAX_DOWNLOAD_BYTES) {
      if (!fileStore || !(await takesHomework(student.id))) return next()
      await ctx.reply(fmt.formatHomeworkVideoTooBig())
      return
    }
    if (await handleHomeworkVideo(ctx, student, stored)) return
    return next()
  })

  // Stickers, files … (and photos, voice notes or videos, where homework isn't handed in) aren't relayed -- a linked chat is asked to write instead.
  bot.on('message', async (ctx) => {
    if (await chatAccess(String(ctx.chat.id))) await ctx.reply(fmt.formatChatTextOnly())
  })

  // A name in the family menu: from now on the bot takes this chat's homework and messages for that child.
  bot.callbackQuery(new RegExp(`^${CHOOSE_STUDENT}(.+)$`), async (ctx) => {
    const chatId = ctx.chat ? String(ctx.chat.id) : null
    let chosen = null
    try {
      if (chatId) chosen = await chooseChatStudent(chatId, ctx.match[1])
    } catch (err) {
      // E.g. untied from the family since the menu was sent -- the redrawn menu drops the name.
      if (!(err instanceof NotFoundError)) throw err
    }
    await ctx.answerCallbackQuery(chosen ? { text: fmt.formatChosenStudent(fullName(chosen)) } : undefined)
    const access = chatId ? await chatAccess(chatId) : null
    if (!access || !miniAppUrl) return
    // The menu redrawn in place, with the tick on the chosen name.
    const { text, keyboard } = menuMessage(access, miniAppUrl)
    await ctx.editMessageText(text, { parse_mode: 'HTML', reply_markup: keyboard }).catch(() => {})
  })

  // Buttons on messages from the old text-based bot (lesson lists, chat quizzes, …)
  // no longer do anything themselves; they point the user to the Mini App instead.
  bot.on('callback_query:data', async (ctx) => {
    await ctx.answerCallbackQuery()
    const access = ctx.chat ? await chatAccess(String(ctx.chat.id)) : null
    if (access) await sendMenu(ctx, access, miniAppUrl)
  })

  bot.catch((err) => {
    console.error('Telegram bot error:', err)
  })

  return bot
}

/** Sends "a new quiz is open" with a button that opens it in the Mini App; one failed chat (e.g. a blocked bot) doesn't stop the rest. */
export async function announceQuiz(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  recipients: Recipient[],
  quiz: QuizAnnouncement,
) {
  for (const recipient of recipients) {
    const { chatId, studentNames } = recipient
    try {
      await bot.api.sendMessage(chatId, recipient.groupChat ? fmt.formatGroupQuiz(quiz) : fmt.formatQuizAnnouncement({ ...quiz, studentNames }), {
        parse_mode: 'HTML',
        ...buttonFor(bot, recipient, quizStartKeyboard(miniAppUrl, quiz.quizId), '▶️ Testni boshlash', `quiz_${quiz.quizId}`),
      })
    } catch (err) {
      console.error(`Quiz announcement to chat ${chatId} failed:`, err)
    }
  }
}

/** Sends "a new SMART game" with a Play button to every chat of the group; one failed chat doesn't stop the rest. */
export async function announceSmartGame(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  recipients: Recipient[],
  game: SmartAnnouncement,
) {
  for (const recipient of recipients) {
    const { chatId, studentNames } = recipient
    try {
      await bot.api.sendMessage(chatId, recipient.groupChat ? fmt.formatGroupSmartGame(game) : fmt.formatSmartAnnouncement({ ...game, studentNames }), {
        parse_mode: 'HTML',
        ...buttonFor(bot, recipient, miniAppUrl ? smartStartKeyboard(miniAppUrl, game.gameId) : null, '🎮 Oʻynash', `smart_${game.gameId}`),
      })
    } catch (err) {
      console.error(`SMART announcement to chat ${chatId} failed:`, err)
    }
  }
}

/** Sends "your lesson moved" to every chat of the group; one failed chat doesn't stop the rest. */
export async function announceLessonChange(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  recipients: Recipient[],
  change: LessonChangeAnnouncement,
) {
  for (const recipient of recipients) {
    const { chatId, studentNames } = recipient
    try {
      await bot.api.sendMessage(chatId, recipient.groupChat ? fmt.formatGroupLessonChange(change) : fmt.formatLessonChange({ ...change, studentNames }), {
        parse_mode: 'HTML',
        ...buttonFor(bot, recipient, miniAppUrl ? openMiniAppKeyboard(miniAppUrl) : null, '📚 Ilovani ochish', 'lessons'),
      })
    } catch (err) {
      console.error(`Lesson change announcement to chat ${chatId} failed:`, err)
    }
  }
}

/** Sends a payment reminder to every chat of the student; one failed chat doesn't stop the rest. */
export async function announcePaymentReminder(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  chatIds: string[],
  reminder: PaymentReminderAnnouncement,
) {
  const text = fmt.formatPaymentReminder(reminder)
  for (const chatId of chatIds) {
    try {
      await bot.api.sendMessage(chatId, text, {
        parse_mode: 'HTML',
        ...(miniAppUrl ? { reply_markup: openHomeKeyboard(miniAppUrl) } : {}),
      })
    } catch (err) {
      console.error(`Payment reminder to chat ${chatId} failed:`, err)
    }
  }
}

/** Tells every chat of the student they missed a lesson; one failed chat doesn't stop the rest. */
export async function announceAbsence(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  chatIds: string[],
  absence: AbsenceAnnouncement,
) {
  const text = fmt.formatAbsenceNotice(absence)
  for (const chatId of chatIds) {
    try {
      await bot.api.sendMessage(chatId, text, {
        parse_mode: 'HTML',
        ...(miniAppUrl ? { reply_markup: openHomeKeyboard(miniAppUrl) } : {}),
      })
    } catch (err) {
      console.error(`Absence notice to chat ${chatId} failed:`, err)
    }
  }
}

/** Delivers a teacher's answer to every chat of the student; one failed chat doesn't stop the rest. */
export async function announceStaffMessage(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  chatIds: string[],
  message: StaffMessageAnnouncement,
) {
  const text = fmt.formatStaffMessage(message)
  for (const chatId of chatIds) {
    try {
      await bot.api.sendMessage(chatId, text, {
        parse_mode: 'HTML',
        ...(miniAppUrl ? { reply_markup: openChatKeyboard(miniAppUrl) } : {}),
      })
    } catch (err) {
      console.error(`Chat message to chat ${chatId} failed:`, err)
    }
  }
}

/**
 * Tells every chat of the student their homework was checked or sent back -- and plays them the
 * teacher's spoken feedback, as a voice note under the message. One failed chat doesn't stop the rest.
 */
export async function announceHomeworkReview(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  chatIds: string[],
  review: HomeworkReviewAnnouncement,
) {
  const text = fmt.formatHomeworkReview(review)
  for (const chatId of chatIds) {
    try {
      const message = await bot.api.sendMessage(chatId, text, {
        parse_mode: 'HTML',
        ...(miniAppUrl ? { reply_markup: openHomeworkKeyboard(miniAppUrl, review.lessonId) } : {}),
      })
      if (review.feedbackVoiceFileId) {
        await bot.api.sendVoice(chatId, review.feedbackVoiceFileId, {
          caption: '🎙 Ustozning ovozli izohi',
          reply_parameters: { message_id: message.message_id },
        })
      }
    } catch (err) {
      console.error(`Homework review notice to chat ${chatId} failed:`, err)
    }
  }
}

/** The longest caption Telegram puts under a photo -- a longer announcement goes as a photo, then a message. */
const CAPTION_LIMIT = 1024

/**
 * Sends an announcement to every chat -- with its picture when it has one -- and returns the
 * messages it went out as, so deleting it can take them back. One failed chat doesn't stop the rest.
 */
export async function announceAnnouncement(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  recipients: Recipient[],
  announcement: AnnouncementBroadcast,
): Promise<SentMessage[]> {
  const sent: SentMessage[] = []
  for (const recipient of recipients) {
    const { chatId } = recipient
    const text = recipient.groupChat ? fmt.formatGroupAnnouncement(announcement) : fmt.formatAnnouncement(announcement)
    const button = buttonFor(
      bot,
      recipient,
      miniAppUrl ? openAnnouncementKeyboard(miniAppUrl, announcement.id) : null,
      '📖 Ilovada ochish',
      `news_${announcement.id}`,
    )
    try {
      if (announcement.imageFileId && text.length <= CAPTION_LIMIT) {
        const photo = await bot.api.sendPhoto(chatId, announcement.imageFileId, { caption: text, parse_mode: 'HTML', ...button })
        sent.push({ chatId, messageId: photo.message_id })
        continue
      }
      if (announcement.imageFileId) {
        const photo = await bot.api.sendPhoto(chatId, announcement.imageFileId)
        sent.push({ chatId, messageId: photo.message_id })
      }
      const message = await bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', ...button })
      sent.push({ chatId, messageId: message.message_id })
    } catch (err) {
      console.error(`Announcement to chat ${chatId} failed:`, err)
    }
  }
  return sent
}

/**
 * Deletes a deleted announcement's messages from the chats. Telegram may refuse old ones (it lets
 * a bot delete only recent messages); those stay, and the rest still go.
 */
export async function retractAnnouncement(bot: Bot<BotContext>, messages: SentMessage[]) {
  for (const { chatId, messageId } of messages) {
    try {
      await bot.api.deleteMessage(chatId, messageId)
    } catch (err) {
      console.error(`Deleting announcement message ${messageId} in chat ${chatId} failed:`, err)
    }
  }
}

/**
 * Tells every chat of the group who last month's champion is -- the champion's own chats are
 * congratulated by name. One failed chat doesn't stop the rest.
 */
export async function announceChampions(
  bot: Bot<BotContext>,
  miniAppUrl: string,
  recipients: Recipient[],
  champions: ChampionAnnouncement,
) {
  for (const recipient of recipients) {
    const { chatId, studentNames } = recipient
    try {
      await bot.api.sendMessage(chatId, recipient.groupChat ? fmt.formatGroupChampions(champions) : fmt.formatChampionAnnouncement({ ...champions, studentNames }), {
        parse_mode: 'HTML',
        ...buttonFor(bot, recipient, miniAppUrl ? openHomeKeyboard(miniAppUrl) : null, '🏆 Reytingni koʻrish', 'rating'),
      })
    } catch (err) {
      console.error(`Champion announcement to chat ${chatId} failed:`, err)
    }
  }
}

/** A group's chat was unlinked in the admin panel: the bot says so and leaves it. */
export async function leaveGroupChat(bot: Bot<BotContext>, chatId: string, groupName: string) {
  try {
    await bot.api.sendMessage(chatId, fmt.formatGroupChatDisconnected(groupName), { parse_mode: 'HTML' })
  } catch (err) {
    console.error(`Goodbye to group chat ${chatId} failed:`, err)
  }
  await bot.api.leaveChat(chatId).catch((err) => console.error(`Leaving group chat ${chatId} failed:`, err))
}
