// Text for the notifications-only bot. Everything a student browses lives in the Mini App.
export function formatWelcome(): string {
  return "Assalomu alaykum! 👋\nUMID EDU botiga xush kelibsiz.\n\nDavom etish uchun administrator bergan oʻquvchi kodini yuboring. Oʻquvchi ham, ota-onasi ham bir xil koddan foydalanadi."
}

export function formatCodeNotFound(): string {
  return "❌ Bunday kod topilmadi. Kodni tekshirib, qaytadan yuboring yoki administratordan yangi kod soʻrang."
}

export function formatCodeExpired(): string {
  return "⌛ Bu kodning muddati tugagan (kod 24 soat amal qiladi). Administratordan yangi kod soʻrang."
}

export function formatCodeFailed(): string {
  return "⚠️ Kodni tekshirishda xatolik yuz berdi. Birozdan soʻng qayta urinib koʻring."
}

/** Teacher-typed text goes into HTML-mode messages, so it must not be able to break the markup. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// The center is in Uzbekistan, but the server may run in UTC -- deadlines are
// always shown in the center's local time.
const DEADLINE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Tashkent',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export function formatDeadline(date: Date): string {
  const parts = Object.fromEntries(DEADLINE_FORMAT.formatToParts(date).map((p) => [p.type, p.value]))
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}`
}

/** Whose news a group-wide message is -- a phone siblings share may get it for more than one. */
function forStudents(names: string[]): string {
  return names.length > 1
    ? `Oʻquvchilar: <b>${names.map(escapeHtml).join(', ')}</b>`
    : `Oʻquvchi: <b>${escapeHtml(names[0] ?? '')}</b>`
}

export function formatQuizAnnouncement(quiz: {
  title: string
  questionCount: number
  maxPoints: number
  deadline: Date
  studentNames: string[]
}): string {
  return [
    `🧠 <b>Yangi test: ${escapeHtml(quiz.title)}</b>`,
    forStudents(quiz.studentNames),
    '',
    `Savollar: ${quiz.questionCount} · Maksimal ball: ${quiz.maxPoints}`,
    `Muddat: ${formatDeadline(quiz.deadline)} gacha`,
    '',
    'Faqat bitta urinish beriladi. Tayyor boʻlsangiz, boshlang.',
  ].join('\n')
}

export function formatSmartAnnouncement(game: {
  title: string
  kind: 'VOCABULARY' | 'TEST'
  questionCount: number
  maxPoints: number
  deadline: Date
  studentNames: string[]
}): string {
  return [
    `🎮 <b>Yangi SMART oʻyini: ${escapeHtml(game.title)}</b>`,
    forStudents(game.studentNames),
    '',
    `${game.kind === 'VOCABULARY' ? 'Soʻz oʻyini' : 'Test oʻyini'} · ${game.questionCount} ta savol · ${game.maxPoints} ball`,
    `Muddat: ${formatDeadline(game.deadline)} gacha`,
    '',
    'Telefon qoʻlingizga tekkanda oʻynang — tez va toʻgʻri javob koʻproq ball beradi!',
  ].join('\n')
}

export function formatMenu(studentName: string): string {
  return `👋 Xush kelibsiz!
Siz <b>${escapeHtml(studentName)}</b> maʼlumotlarini koʻryapsiz.

Kerakli boʻlimni oching.
💬 Oʻqituvchiga savolingiz boʻlsa, shu yerga yozing.`
}

/**
 * The menu of a phone siblings share: the app asks whose account to open each time, and the
 * name buttons choose whose homework and messages the bot takes.
 */
export function formatFamilyMenu(studentNames: string[], currentName: string): string {
  return [
    '👋 Xush kelibsiz!',
    'Bu Telegram hisobi bir nechta oʻquvchiga ulangan:',
    ...studentNames.map((name) => `• ${escapeHtml(name)}`),
    '',
    '📱 Ilovani ochganingizda, avval kimning hisobiga kirishni tanlaysiz.',
    `✍️ Botga yuborilgan vazifa va xabarlar hozir <b>${escapeHtml(currentName)}</b> uchun qabul qilinadi. Boshqa farzand uchun yubormoqchi boʻlsangiz, pastdan uning ismini bosing.`,
  ].join('\n')
}

/** The toast after a tap on a name in the family menu. */
export function formatChosenStudent(name: string): string {
  return `Endi botga yuborilgan vazifa va xabarlar ${name} uchun`
}

export function formatMiniAppUnavailable(): string {
  return "Ilova hozircha sozlanmagan. Birozdan soʻng qayta urinib koʻring."
}

const UZ_WEEKDAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba']
const UZ_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
]

/** A lesson day (stored as UTC midnight) as "Payshanba, 2-oktabr". */
export function formatLessonDay(date: Date): string {
  return `${UZ_WEEKDAYS[date.getUTCDay()]}, ${date.getUTCDate()}-${UZ_MONTHS[date.getUTCMonth()]}`
}

export function formatLessonChange(change: {
  studentNames: string[]
  groupName: string
  kind: 'moved' | 'restored'
  originalDate: Date
  regularTime: string
  newDate: Date
  newTime: string
  reason: string | null
}): string {
  if (change.kind === 'restored') {
    return [
      `🔁 <b>Dars joyiga qaytdi</b>`,
      `Guruh: <b>${escapeHtml(change.groupName)}</b>`,
      forStudents(change.studentNames),
      '',
      `Avval koʻchirilgan dars bekor qilindi. Dars odatdagidek boʻladi:`,
      `✅ ${formatLessonDay(change.originalDate)}, soat ${change.regularTime}`,
    ].join('\n')
  }
  return [
    `📅 <b>Dars vaqti oʻzgardi</b>`,
    `Guruh: <b>${escapeHtml(change.groupName)}</b>`,
    forStudents(change.studentNames),
    '',
    `❌ <s>${formatLessonDay(change.originalDate)}, soat ${change.regularTime}</s>`,
    `✅ <b>${formatLessonDay(change.newDate)}, soat ${change.newTime}</b>`,
    ...(change.reason ? ['', `Sabab: ${escapeHtml(change.reason)}`] : []),
  ].join('\n')
}

function formatSum(amount: number): string {
  return `${amount.toLocaleString('ru-RU').replace(/\u00a0/g, ' ')} soʻm`
}

/**
 * "Your payment day is coming / has come / has passed" -- a friendly nudge until five days past
 * the payment day, then a firmer one: the student counts as a debtor from then on.
 */
export function formatPaymentReminder(reminder: {
  studentName: string
  stage: 'upcoming' | 'due' | 'overdue' | 'debtor'
  dueDate: string
  daysLeft: number
  unpaidCycles: number
  amount: number
}): string {
  const day = formatLessonDay(new Date(reminder.dueDate))
  const headline = {
    upcoming: `🔔 <b>${reminder.daysLeft} kundan soʻng toʻlov kuni</b>`,
    due: '🔔 <b>Bugun toʻlov kuni</b>',
    overdue: `⏰ <b>Toʻlov kuni ${-reminder.daysLeft} kun oldin oʻtdi</b>`,
    debtor: '❗️ <b>Toʻlov kechiktirilmoqda</b>',
  }[reminder.stage]
  const ask = {
    upcoming: 'Iltimos, keyingi oy uchun toʻlovni oʻz vaqtida tayyorlab qoʻying.',
    due: 'Iltimos, bugun kelgusi oy uchun toʻlovni amalga oshiring yoki markazga olib keling.',
    overdue: 'Iltimos, toʻlovni imkon qadar tezroq amalga oshiring yoki markazga olib keling.',
    debtor: `Toʻlov kunidan ${-reminder.daysLeft} kun oʻtdi — hisobingizda qarzdorlik bor. Iltimos, toʻlovni zudlik bilan amalga oshiring.`,
  }[reminder.stage]
  return [
    headline,
    `Oʻquvchi: <b>${escapeHtml(reminder.studentName)}</b>`,
    '',
    `📅 Toʻlov kuni: ${day}`,
    ...(reminder.amount > 0 ? [`💰 Summa: <b>${formatSum(reminder.amount)}</b>`] : []),
    ...(reminder.unpaidCycles > 1 ? [`Toʻlanmagan oylar: ${reminder.unpaidCycles} ta`] : []),
    '',
    ask,
  ].join('\n')
}

/** "The student didn't come to today's lesson" -- sent when the teacher presses the button. */
export function formatAbsenceNotice(absence: { studentName: string; groupName: string; date: Date }): string {
  return [
    '❗️ <b>Oʻquvchi darsga kelmadi</b>',
    `Oʻquvchi: <b>${escapeHtml(absence.studentName)}</b>`,
    `Guruh: ${escapeHtml(absence.groupName)}`,
    '',
    `📅 ${formatLessonDay(absence.date)}`,
    '',
    'Iltimos, sababini oʻqituvchiga yoki markazga maʼlum qiling.',
  ].join('\n')
}

/** A teacher's (or admin's) answer in the family chat, delivered to every chat linked to the student. */
export function formatStaffMessage(message: { studentName: string; senderName: string; text: string }): string {
  return [
    '💬 <b>Oʻqituvchidan xabar</b>',
    `👤 ${escapeHtml(message.senderName)} · Oʻquvchi: ${escapeHtml(message.studentName)}`,
    '',
    escapeHtml(message.text),
    '',
    '<i>Javob berish uchun shu yerga yozing.</i>',
  ].join('\n')
}

/** Confirms the first of a run of family messages reached the teacher -- naming whose, on a phone siblings share. */
export function formatChatDelivered(studentName?: string): string {
  return [
    studentName
      ? `✅ Xabaringiz oʻqituvchiga yuborildi (oʻquvchi: <b>${escapeHtml(studentName)}</b>). Javob shu chatga keladi.`
      : '✅ Xabaringiz oʻqituvchiga yuborildi. Javob shu chatga keladi.',
    '',
    'Yana biror narsa qoʻshmoqchi boʻlsangiz, shu yerga yozavering.',
  ].join('\n')
}

export function formatChatTextOnly(): string {
  return "Hozircha oʻqituvchiga faqat matnli xabar yuborish mumkin. Savolingizni yozib yuboring ✍️"
}

export function formatChatTooLong(max: number): string {
  return `Xabar juda uzun. Iltimos, ${max} belgidan qisqaroq qilib yozing yoki bir necha qismga boʻlib yuboring.`
}

/** Sent once the files a chat just sent are in -- an album gets one receipt, not one per photo. */
export function formatHomeworkReceived(receipt: {
  /** Set on a phone siblings share, so it's clear whose homework it went to. */
  studentName?: string
  date: Date
  topic: string | null
  /** Which task it went to -- set when the homework has more than one. */
  taskName?: string | null
  /** The homework has other tasks, so say how to send to one of those instead. */
  otherTasks?: boolean
  photoCount: number
  voiceCount: number
  videoCount: number
}): string {
  return [
    '📥 <b>Uyga vazifa qabul qilindi</b>',
    ...(receipt.studentName ? [`👤 Oʻquvchi: <b>${escapeHtml(receipt.studentName)}</b>`] : []),
    `📅 ${formatLessonDay(receipt.date)}${receipt.topic ? ` · ${escapeHtml(receipt.topic)}` : ''}`,
    ...(receipt.taskName ? [`📌 Vazifa: <b>${escapeHtml(receipt.taskName)}</b>`] : []),
    ...(receipt.photoCount ? [`🖼 Rasmlar: ${receipt.photoCount} ta`] : []),
    ...(receipt.voiceCount ? [`🎤 Ovozli xabarlar: ${receipt.voiceCount} ta`] : []),
    ...(receipt.videoCount ? [`🎬 Videolar: ${receipt.videoCount} ta`] : []),
    '',
    'Ustoz tekshirgach, natija shu yerga keladi. Yuborganlaringizni ilovada koʻrish yoki oʻchirish mumkin.',
    ...(receipt.otherTasks
      ? ['', 'Boshqa vazifa uchun boʻlsa: ilovada oʻsha vazifani ochib, «Botda yozish» tugmasini bosing va qayta yuboring.']
      : []),
    ...(receipt.studentName ? ['', 'Boshqa farzandniki boʻlsa, /menu orqali uning ismini tanlab, qayta yuboring.'] : []),
  ].join('\n')
}

export function formatNoOpenHomework(): string {
  return "Hozir topshiriladigan uyga vazifa yoʻq 🙂\nRasm, ovozli xabar va video faqat ustoz bergan vazifa uchun qabul qilinadi."
}

export function formatTooManyHomeworkPhotos(max: number): string {
  return `Bitta vazifaga koʻpi bilan ${max} ta rasm yuborish mumkin. Keraksizlarini ilovada oʻchirib, keyin qayta yuboring.`
}

export function formatTooManyHomeworkVoices(max: number): string {
  return `Bitta vazifaga koʻpi bilan ${max} ta ovozli xabar yuborish mumkin. Keraksizlarini ilovada oʻchirib, keyin qayta yuboring.`
}

export function formatTooManyHomeworkVideos(max: number): string {
  return `Bitta vazifaga koʻpi bilan ${max} ta video yuborish mumkin. Keraksizlarini ilovada oʻchirib, keyin qayta yuboring.`
}

export function formatHomeworkVideoTooBig(): string {
  return 'Bu video juda katta (20 MB dan ortiq) 🎬\nQisqaroq video yoki dumaloq video xabar yozib yuboring.'
}

/** Sent after a sad emoji when a file comes in for homework whose deadline has passed. */
export function formatHomeworkDeadlinePassed(homework: {
  studentName?: string
  date: Date
  topic: string | null
  taskName?: string | null
  closesAt: Date | null
}): string {
  return [
    '⏰ <b>Topshirish muddati tugagan</b>',
    ...(homework.studentName ? [`👤 Oʻquvchi: <b>${escapeHtml(homework.studentName)}</b>`] : []),
    `📅 ${formatLessonDay(homework.date)}${homework.topic ? ` · ${escapeHtml(homework.topic)}` : ''}`,
    ...(homework.taskName ? [`📌 Vazifa: <b>${escapeHtml(homework.taskName)}</b>`] : []),
    ...(homework.closesAt ? [`Muddat: ${formatDeadline(homework.closesAt)} gacha edi`] : []),
    '',
    'Afsuski, bu vazifa endi qabul qilinmaydi. Keyingi vazifani oʻz vaqtida topshiring 💪',
  ].join('\n')
}

export function formatHomeworkAudioTooBig(): string {
  return 'Bu fayl juda katta (20 MB dan ortiq). Iltimos, uni ovozli xabar qilib yozib yuboring 🎤'
}

export function formatHomeworkReview(review: {
  studentName: string
  date: Date
  topic: string | null
  taskName?: string | null
  status: 'CHECKED' | 'RETURNED'
  comment: string | null
}): string {
  return [
    review.status === 'CHECKED' ? '✅ <b>Uyga vazifa tekshirildi</b>' : '🔁 <b>Uyga vazifani qayta ishlash kerak</b>',
    `Oʻquvchi: <b>${escapeHtml(review.studentName)}</b>`,
    `📅 ${formatLessonDay(review.date)}${review.topic ? ` · ${escapeHtml(review.topic)}` : ''}`,
    ...(review.taskName ? [`📌 Vazifa: <b>${escapeHtml(review.taskName)}</b>`] : []),
    ...(review.comment ? ['', `💬 Ustoz: ${escapeHtml(review.comment)}`] : []),
    ...(review.status === 'RETURNED' ? ['', 'Xatolarni tuzatib, shu vazifaga qaytadan yuboring.'] : []),
  ].join('\n')
}

/** Tashkent has no daylight saving: its clock is always UTC+5. */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000

/** A moment (an event's start) as "Shanba, 8-noyabr, soat 15:00" in Tashkent time. */
export function formatEventTime(date: Date): string {
  const local = new Date(date.getTime() + TASHKENT_OFFSET_MS)
  const time = `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`
  return `${formatLessonDay(local)}, soat ${time}`
}

const ANNOUNCEMENT_HEADLINE = {
  NEWS: '📰 <b>YANGILIK</b>',
  EVENT: '🎉 <b>TADBIR</b>',
  ORGANIZATIONAL: '📣 <b>TASHKILIY EʼLON</b>',
} as const

/** News, an event or an organizational notice, sent to every chat of the groups it went to. */
export function formatAnnouncement(announcement: {
  kind: keyof typeof ANNOUNCEMENT_HEADLINE
  title: string
  body: string
  eventAt: Date | null
  amount: number | null
  authorName: string
}): string {
  return [
    ANNOUNCEMENT_HEADLINE[announcement.kind],
    '',
    `<b>${escapeHtml(announcement.title)}</b>`,
    ...(announcement.eventAt ? [`🗓 ${formatEventTime(announcement.eventAt)}`] : []),
    '',
    escapeHtml(announcement.body),
    ...(announcement.amount ? ['', `💰 Har bir oʻquvchidan: <b>${formatSum(announcement.amount)}</b>`] : []),
    '',
    `<i>— ${escapeHtml(announcement.authorName)}</i>`,
  ].join('\n')
}

/** "120 ball", "7.5 ball" */
const ballText = (points: number) => `${points} ball`

/**
 * Last month's champion, told to one chat of the group. A chat of the champion themself (or a
 * parent's) is congratulated by name; every other chat gets the news, with the champion shown as
 * first name and last initial, the same as in the Mini App's table.
 */
export function formatChampionAnnouncement(a: {
  studentNames: string[]
  groupName: string
  month: number
  winners: Array<{ firstName: string; lastName: string; points: number }>
}): string {
  const monthName = UZ_MONTHS[a.month - 1]
  const nextMonth = UZ_MONTHS[a.month % 12]
  const capitalized = monthName.charAt(0).toUpperCase() + monthName.slice(1)
  const fullName = (w: { firstName: string; lastName: string }) => `${w.firstName} ${w.lastName}`
  const shortName = (w: { firstName: string; lastName: string }) => `${w.firstName} ${w.lastName.charAt(0)}.`
  const points = ballText(a.winners[0]?.points ?? 0)

  const mine = a.winners.filter((w) => a.studentNames.includes(fullName(w)))
  if (mine.length > 0) {
    const others = a.winners.filter((w) => !mine.includes(w))
    return [
      `🎉 <b>Tabriklaymiz!</b>`,
      '',
      `<b>${mine.map((w) => escapeHtml(fullName(w))).join(' va ')}</b> ${monthName} oyining chempioni boʻldi! 🏆`,
      `Guruh: <b>${escapeHtml(a.groupName)}</b>`,
      `${points} bilan guruhda 1-oʻrin.`,
      ...(others.length > 0 ? [`Chempionlik ${others.map((w) => escapeHtml(shortName(w))).join(', ')} bilan birga.`] : []),
      '',
      `${nextMonth.charAt(0).toUpperCase() + nextMonth.slice(1)}da ballar yana 0 dan boshlandi — chempionlikni saqlab qoling! 💪`,
    ].join('\n')
  }

  return [
    `👑 <b>${capitalized} oyi chempioni!</b>`,
    `Guruh: <b>${escapeHtml(a.groupName)}</b>`,
    forStudents(a.studentNames),
    '',
    ...a.winners.map((w) => `🏆 <b>${escapeHtml(shortName(w))}</b> — ${ballText(w.points)}`),
    '',
    `${nextMonth.charAt(0).toUpperCase() + nextMonth.slice(1)}da ballar yana 0 dan boshlandi — bu oy chempion siz boʻlishingiz mumkin! 💪`,
  ].join('\n')
}
