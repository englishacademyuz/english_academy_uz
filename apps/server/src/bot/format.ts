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

/** "Salom, <b>Ali</b>!" -- or, in a group's own Telegram chat (no names), "Salom, aziz oʻquvchilar!". */
function hello(word: string, names: string[]): string {
  return names.length ? `${word}, ${namesInSentence(names)}!` : `${word}, aziz oʻquvchilar!`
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
    '',
    `${hello('Salom', quiz.studentNames)} Ustoz sizga yangi test yubordi. Unda ${quiz.questionCount} ta savol bor, ${quiz.maxPoints} ballgacha olishingiz mumkin.`,
    '',
    `⏳ Testni <b>${timeInSentence(quiz.deadline)}</b> gacha ishlang.`,
    'Faqat bitta urinish bor — shoshilmang, diqqat bilan ishlang. Omad! 🍀',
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
    '',
    `${hello('Salom', game.studentNames)} Ustoz yangi ${game.kind === 'VOCABULARY' ? 'soʻz oʻyini' : 'test oʻyini'} yubordi: ${game.questionCount} ta savol, ${game.maxPoints} ballgacha yutish mumkin.`,
    '',
    `⏳ <b>${timeInSentence(game.deadline)}</b> gacha oʻynang.`,
    'Qancha tez va toʻgʻri javob bersangiz, shuncha koʻp ball olasiz! 🚀',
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
  const group = `<b>${escapeHtml(change.groupName)}</b>`
  if (change.kind === 'restored') {
    return [
      `🔁 <b>Dars odatdagi vaqtida boʻladi</b>`,
      '',
      `${hello('Assalomu alaykum', change.studentNames)} ${group} guruhining darsi boshqa kunga koʻchirilgan edi — endi u bekor qilindi.`,
      '',
      `Dars odatdagidek boʻladi: <b>${dayInSentence(change.originalDate)}, soat ${change.regularTime}</b>. Kutamiz! 😊`,
    ].join('\n')
  }
  return [
    `📅 <b>Dars vaqti oʻzgardi</b>`,
    '',
    `${hello('Assalomu alaykum', change.studentNames)} ${group} guruhining darsi boshqa vaqtga koʻchirildi.`,
    '',
    `❌ Oldin: <s>${dayInSentence(change.originalDate)}, soat ${change.regularTime}</s>`,
    `✅ Endi: <b>${dayInSentence(change.newDate)}, soat ${change.newTime}</b>`,
    ...(change.reason ? ['', `Sababi: ${escapeHtml(change.reason)}`] : []),
    '',
    'Iltimos, yangi vaqtni eslab qoling. Darsda koʻrishguncha! 👋',
  ].join('\n')
}

function formatSum(amount: number): string {
  return `${amount.toLocaleString('ru-RU').replace(/\u00a0/g, ' ')} soʻm`
}

/** A day in a sentence: "4-dekabr, juma". */
function dayInSentence(date: Date): string {
  return `${date.getUTCDate()}-${UZ_MONTHS[date.getUTCMonth()]}, ${UZ_WEEKDAYS[date.getUTCDay()].toLowerCase()}`
}

/** A moment in a sentence, in Tashkent time: "7-dekabr, dushanba, soat 18:00". */
function timeInSentence(date: Date): string {
  const local = new Date(date.getTime() + TASHKENT_OFFSET_MS)
  const time = `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`
  return `${dayInSentence(local)}, soat ${time}`
}

/** The names in a sentence: "<b>Ali</b>", "<b>Ali</b> va <b>Vali</b>". */
function namesInSentence(names: string[]): string {
  const bold = names.map((n) => `<b>${escapeHtml(n)}</b>`)
  return bold.length > 1 ? `${bold.slice(0, -1).join(', ')} va ${bold[bold.length - 1]}` : (bold[0] ?? '')
}

/**
 * A homework in a sentence: "<b>Ali</b>ning 4-dekabr, juma kungi («Topic») vazifasi" + `ending` (say
 * "ni"), then the task in brackets when the homework has several.
 */
function homeworkInSentence(h: { studentName?: string; date: Date; topic: string | null; taskName?: string | null }, ending = ''): string {
  const whose = h.studentName ? `${namesInSentence([h.studentName])}ning ` : ''
  const topic = h.topic ? ` («${escapeHtml(h.topic)}»)` : ''
  const task = h.taskName ? ` (<b>${escapeHtml(h.taskName)}</b>)` : ''
  return `${whose}${dayInSentence(h.date)} kungi${topic} vazifasi${ending}${task}`
}

/**
 * "Your payment day is coming / has come / has passed" -- a friendly nudge until five days past
 * the payment day, then a firmer one: the student counts as a debtor from then on. Written as a
 * few plain sentences, since the chats are the students' (aged 9 to 16) as well as their parents'.
 */
export function formatPaymentReminder(reminder: {
  studentName: string
  stage: 'upcoming' | 'due' | 'overdue' | 'debtor'
  dueDate: string
  daysLeft: number
  unpaidCycles: number
  amount: number
}): string {
  const name = `<b>${escapeHtml(reminder.studentName)}</b>`
  const day = dayInSentence(new Date(reminder.dueDate))
  const late = -reminder.daysLeft
  const sum = reminder.amount > 0 ? `<b>${formatSum(reminder.amount)}</b>` : null
  const months = reminder.unpaidCycles > 1 ? ` (${reminder.unpaidCycles} oy uchun)` : ''

  const message = {
    upcoming: [
      '🔔 <b>Toʻlov kuni yaqinlashmoqda</b>',
      '',
      `Assalomu alaykum! ${name}ning oylik toʻlov kuni ${reminder.daysLeft} kundan keyin — ${day}.`,
      ...(sum ? [`Toʻlov summasi: ${sum}.`] : []),
      '',
      'Iltimos, toʻlovni oʻz vaqtida tayyorlab qoʻying. Rahmat! 😊',
    ],
    due: [
      '🔔 <b>Bugun toʻlov kuni</b>',
      '',
      `Assalomu alaykum! Bugun ${name}ning oylik toʻlov kuni.`,
      ...(sum ? [`Toʻlov summasi: ${sum}.`] : []),
      '',
      'Iltimos, toʻlovni bugun amalga oshiring yoki markazga olib keling. Rahmat! 😊',
    ],
    overdue: [
      '⏰ <b>Toʻlovni eslatib qoʻyamiz</b>',
      '',
      `Assalomu alaykum! ${name}ning shu oylik toʻlov kuni ${day} edi — undan beri ${late} kun oʻtdi.`,
      ...(sum ? [`Toʻlov summasi: ${sum}${months}.`] : []),
      '',
      'Iltimos, imkoningiz boʻlishi bilan toʻlovni amalga oshiring yoki markazga olib keling.',
      'Agar allaqachon toʻlagan boʻlsangiz, bu xabarga eʼtibor bermang. Rahmat!',
    ],
    debtor: [
      '❗️ <b>Toʻlov kechikmoqda</b>',
      '',
      `Assalomu alaykum! ${name}ning toʻlov kuni ${day} edi, undan beri ${late} kun oʻtdi, lekin toʻlov hali qilinmagan.`,
      ...(sum ? [`Toʻlanmagan summa: ${sum}${months}.`] : months ? [`Toʻlanmagan oylar: ${reminder.unpaidCycles} ta.`] : []),
      '',
      'Iltimos, toʻlovni tezroq amalga oshiring. Savolingiz boʻlsa, markazga yoki shu chatga yozing.',
    ],
  }[reminder.stage]
  return message.join('\n')
}

/** "The student didn't come to the lesson" -- sent when the teacher presses the button. */
export function formatAbsenceNotice(absence: { studentName: string; groupName: string; date: Date }): string {
  return [
    '❗️ <b>Darsga kelmadi</b>',
    '',
    `Assalomu alaykum! ${namesInSentence([absence.studentName])} ${dayInSentence(absence.date)} kuni <b>${escapeHtml(absence.groupName)}</b> guruhidagi darsga kelmadi.`,
    '',
    'Hammasi joyidami? Iltimos, sababini ustozga aytib qoʻying — shu chatga yozsangiz ham boʻladi.',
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
  const files = [
    receipt.photoCount && `${receipt.photoCount} ta rasm`,
    receipt.voiceCount && `${receipt.voiceCount} ta ovozli xabar`,
    receipt.videoCount && `${receipt.videoCount} ta video`,
  ].filter(Boolean) as string[]
  const filesText = files.length > 1 ? `${files.slice(0, -1).join(', ')} va ${files[files.length - 1]}` : (files[0] ?? 'fayllar')
  return [
    '📥 <b>Vazifa qabul qilindi</b>',
    '',
    `Rahmat! ${homeworkInSentence(receipt)} uchun ${filesText} qabul qilindi. ✅`,
    '',
    'Ustoz tekshirgach, natijasini shu yerda koʻrasiz. Yuborganlaringizni ilovada koʻrish yoki oʻchirish mumkin.',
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
  const which = homeworkInSentence(homework)
  return [
    '⏰ <b>Vazifa muddati tugagan</b>',
    '',
    homework.closesAt
      ? `Afsuski, ${which} uchun topshirish vaqti ${timeInSentence(homework.closesAt)} da tugagan edi, shuning uchun endi qabul qilinmaydi. 😔`
      : `Afsuski, ${which} uchun topshirish vaqti tugagan, shuning uchun endi qabul qilinmaydi. 😔`,
    '',
    'Hechqisi yoʻq — keyingi vazifani oʻz vaqtida yuboring, siz uddalaysiz! 💪',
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
  const which = homeworkInSentence(review, 'ni')
  const comment = review.comment ? ['', `💬 Ustozning izohi: ${escapeHtml(review.comment)}`] : []
  if (review.status === 'CHECKED') {
    return [
      '✅ <b>Vazifa tekshirildi</b>',
      '',
      `Barakalla! Ustoz ${which} tekshirib chiqdi.`,
      ...comment,
      '',
      'Shunday davom eting! 🌟',
    ].join('\n')
  }
  return [
    '🔁 <b>Vazifani biroz tuzatish kerak</b>',
    '',
    `Ustoz ${which} koʻrib chiqdi va tuzatish uchun qaytardi.`,
    ...comment,
    '',
    'Xatolarni tuzatib, shu vazifaga qaytadan yuboring. Siz uddalaysiz! 💪',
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
    // A group's own chat names nobody.
    ...(a.studentNames.length ? [forStudents(a.studentNames)] : []),
    '',
    ...a.winners.map((w) => `🏆 <b>${escapeHtml(shortName(w))}</b> — ${ballText(w.points)}`),
    '',
    `${nextMonth.charAt(0).toUpperCase() + nextMonth.slice(1)}da ballar yana 0 dan boshlandi — bu oy chempion siz boʻlishingiz mumkin! 💪`,
  ].join('\n')
}

// --- A group's own Telegram chat ----------------------------------------------------------------

/** The bot was added with a valid link: the chat now gets the group's news. */
export function formatGroupChatLinked(groupName: string, previousGroupName: string | null): string {
  return [
    `✅ <b>Ulandi!</b> Bu Telegram guruh endi <b>${escapeHtml(groupName)}</b> guruhiniki.`,
    ...(previousGroupName ? ['', `Avval <b>${escapeHtml(previousGroupName)}</b> guruhiga ulangan edi — u yerdan uzildi.`] : []),
    '',
    'Bu yerga yangi testlar, SMART oʻyinlar, eʼlonlar va dars vaqti oʻzgarishlari haqida xabarlar keladi.',
    'Toʻlov, davomat va baholar esa faqat har bir oʻquvchining shaxsiy chatiga yuboriladi. 🔒',
  ].join('\n')
}

export function formatGroupChatCodeExpired(): string {
  return '⏳ Bu ulash havolasining muddati tugagan. Iltimos, admin paneldagi guruh sozlamalaridan yangi havola oling.'
}

/** Added by hand, or with a wrong link. */
export function formatGroupChatHowTo(): string {
  return [
    '👋 Salom! Men bu Telegram guruhni oʻquv markazidagi guruh bilan bogʻlay olaman.',
    '',
    'Buning uchun admin panelda guruhni oching → <b>Tahrirlash</b> → <b>Telegram guruhni ulash</b> tugmasini bosing va shu guruhni tanlang.',
  ].join('\n')
}

/** Unlinked from the admin panel -- said just before the bot leaves. */
export function formatGroupChatDisconnected(groupName: string): string {
  return `Bu Telegram guruh <b>${escapeHtml(groupName)}</b> guruhidan uzildi. Endi bu yerga xabar yubormayman. Xayr! 👋`
}

// --- Notices in a group's own Telegram chat -----------------------------------------------------
// Short and loud, the way the centre writes to its groups: each line a bold, capitalised quote.
//
//   ┃ BOTGA TEST JO'NATILDI! 📌📌📌
//
//   ┃ MUDDAT: 08.12.2026  23:59 GACHA

const PINS = '📌📌📌'

/** Lines as Telegram quotes, bold and in capitals, a blank line apart. */
function groupQuotes(lines: string[]): string {
  return lines.map((line) => `<blockquote><b>${escapeHtml(line.toUpperCase())}</b></blockquote>`).join('\n\n')
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** "08.12.2026" -- a calendar day (stored as UTC midnight). */
function numericDay(date: Date): string {
  return `${pad2(date.getUTCDate())}.${pad2(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`
}

/** "08.12.2026  23:59" -- a moment, in Tashkent time. */
function numericTime(date: Date): string {
  const local = new Date(date.getTime() + TASHKENT_OFFSET_MS)
  return `${numericDay(local)}  ${pad2(local.getUTCHours())}:${pad2(local.getUTCMinutes())}`
}

/** A lesson's test was sent. */
export function formatGroupQuiz(quiz: { deadline: Date }): string {
  return groupQuotes([`Botga test jo'natildi! ${PINS}`, `Muddat: ${numericTime(quiz.deadline)} gacha`])
}

/** A SMART game was sent: a test game is the grammar test, a word game the vocabulary test. */
export function formatGroupSmartGame(game: { kind: 'VOCABULARY' | 'TEST'; deadline: Date }): string {
  const what = game.kind === 'VOCABULARY' ? 'vocabulary test' : 'grammar test'
  return groupQuotes([`Botga ${what} jo'natildi! ${PINS}`, `Muddat: ${numericTime(game.deadline)} gacha`])
}

/** A lesson moved to another day or time, or back to its usual one. */
export function formatGroupLessonChange(change: {
  kind: 'moved' | 'restored'
  originalDate: Date
  regularTime: string
  newDate: Date
  newTime: string
  reason: string | null
}): string {
  if (change.kind === 'restored') {
    return groupQuotes([`Dars odatdagi vaqtida bo'ladi! ${PINS}`, `Vaqt: ${numericDay(change.originalDate)}  ${change.regularTime}`])
  }
  return groupQuotes([
    `Dars vaqti o'zgardi! ${PINS}`,
    `Yangi vaqt: ${numericDay(change.newDate)}  ${change.newTime}`,
    `Oldin: ${numericDay(change.originalDate)}  ${change.regularTime}`,
    ...(change.reason ? [`Sabab: ${change.reason}`] : []),
  ])
}

const GROUP_ANNOUNCEMENT_HEADLINE = { NEWS: 'Yangilik', EVENT: 'Tadbir', ORGANIZATIONAL: "E'lon" } as const

/** News, an event or a notice: the headline and title loud, the text itself as written. */
export function formatGroupAnnouncement(announcement: {
  kind: keyof typeof GROUP_ANNOUNCEMENT_HEADLINE
  title: string
  body: string
  eventAt: Date | null
  amount: number | null
}): string {
  return [
    groupQuotes([
      `${GROUP_ANNOUNCEMENT_HEADLINE[announcement.kind]}! ${PINS}`,
      announcement.title,
      ...(announcement.eventAt ? [`Sana: ${numericTime(announcement.eventAt)}`] : []),
      ...(announcement.amount ? [`Har bir o'quvchidan: ${formatSum(announcement.amount)}`] : []),
    ]),
    '',
    escapeHtml(announcement.body),
  ].join('\n')
}

/** Last month's champion(s). */
export function formatGroupChampions(a: { month: number; winners: Array<{ firstName: string; lastName: string; points: number }> }): string {
  return groupQuotes([
    `${UZ_MONTHS[a.month - 1]} oyi chempioni! 🏆🏆🏆`,
    ...a.winners.map((w) => `${w.firstName} ${w.lastName.charAt(0)}. — ${ballText(w.points)}`),
  ])
}
