import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { GradeFace } from './art'
import { weekdayDate } from '../format'
import type { MiniHome, MiniPaymentReminder } from '../types'

/**
 * The notices that used to pile up on the home screen -- payment, the teacher's reply, news,
 * lesson moves -- now live behind the bell. The home screen shows at most one of them, the most
 * pressing; the bell counts the rest.
 */

/** The teacher answered in the family chat -- shown until the chat is opened. */
export function NewChatMessageCard({ count }: { count: number }) {
  return (
    <Link to="/student/chat" className="flex items-center gap-4 rounded-[28px] bg-tg-grape p-[18px] text-white active:scale-[0.99]">
      <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-tg-grape-2 text-3xl" aria-hidden>
        💬
        <span className="absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-tg-sun px-1.5 text-[13px] font-extrabold text-tg-ink">
          {count}
        </span>
      </span>
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span className="text-sm font-extrabold text-tg-grape-soft">Yangi xabar</span>
        <span className="font-tg-display text-[22px] font-semibold leading-tight">Oʻqituvchidan javob keldi</span>
      </span>
      <ChevronRight className="h-6 w-6 shrink-0" strokeWidth={2.5} />
    </Link>
  )
}

/** On the payment day itself or after it -- worth the home screen's one "important" slot. */
export const paymentIsPressing = (payment: MiniPaymentReminder | null) => !!payment && payment.stage !== 'upcoming'

/**
 * The payment nudge -- each month is paid ahead, on its first day. A warm yellow card from three
 * days before the payment day through the day itself, then red once it has passed unpaid; after
 * five days the student counts as a debtor.
 */
export function PaymentCard({ payment }: { payment: MiniPaymentReminder }) {
  const { stage, daysLeft } = payment
  const late = stage === 'overdue' || stage === 'debtor'
  const title = {
    upcoming: `${daysLeft} kundan keyin toʻlov kuni`,
    due: 'Bugun toʻlov kuni!',
    overdue: 'Toʻlov kuni oʻtib ketdi',
    debtor: 'Toʻlov kechikmoqda',
  }[stage]
  // Plain, polite sentences: the app is the students' (aged 9 to 16) as well as their parents'.
  const hint = {
    upcoming: 'Iltimos, toʻlovni oʻz vaqtida tayyorlab qoʻying. Rahmat! 🙂',
    due: 'Iltimos, toʻlovni bugun amalga oshiring yoki markazga olib keling. Rahmat!',
    overdue: `Toʻlov kunidan ${-daysLeft} kun oʻtdi. Iltimos, imkoningiz boʻlishi bilan toʻlovni amalga oshiring.`,
    debtor: `Toʻlov kunidan ${-daysLeft} kun oʻtdi, lekin toʻlov hali qilinmagan. Iltimos, tezroq toʻlang.`,
  }[stage]

  return (
    <section
      className={`flex items-center gap-4 rounded-[28px] border-[3px] p-[18px] ${
        late ? 'border-tg-cherry bg-tg-cherry-soft' : 'border-tg-sun bg-tg-sun-soft'
      }`}
    >
      {/* A worried face while it's only due, a sad one once they're a debtor. */}
      <GradeFace grade={stage === 'debtor' ? 2 : 3} size={56} />
      <div className="flex min-w-0 grow flex-col gap-1">
        <span className={`text-sm font-extrabold ${late ? 'text-tg-cherry' : 'text-tg-sun-ink'}`}>
          {stage === 'debtor' ? 'Qarzdorlik' : 'Toʻlov eslatmasi'}
        </span>
        <span className="font-tg-display text-[22px] font-semibold leading-[1.15]">{title}</span>
        <span className={`text-sm font-bold ${late ? 'text-tg-cherry' : 'text-tg-sun-body'}`}>{hint}</span>
        <span className="mt-1 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-white px-2.5 py-0.5 text-[13px] font-extrabold">📅 {weekdayDate(new Date(payment.dueDate))}</span>
          {payment.amount > 0 && (
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[13px] font-extrabold tabular-nums">
              {payment.amount.toLocaleString('ru-RU')} soʻm
            </span>
          )}
          {payment.unpaidCycles > 1 && (
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[13px] font-extrabold text-tg-cherry">
              {payment.unpaidCycles} oy toʻlanmagan
            </span>
          )}
        </span>
      </div>
    </section>
  )
}

// --- The bell's count -------------------------------------------------------------------------

const SEEN_KEY = 'umid-inbox-seen'

/** News and lesson moves stop counting once the inbox has been opened; payment and chat count until they're dealt with. */
const seenIds = (home: MiniHome) => [...home.announcements.map((a) => `a:${a.id}`), ...home.scheduleChanges.map((c) => `s:${c.id}`)]

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

/** How many things wait behind the bell. */
export function inboxCount(home: MiniHome): number {
  const seen = readSeen()
  return (home.payment ? 1 : 0) + (home.unreadChat > 0 ? 1 : 0) + seenIds(home).filter((id) => !seen.has(id)).length
}

/** The inbox was opened: what it shows now no longer counts. Only today's ids are kept, so the list stays small. */
export function markInboxSeen(home: MiniHome) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seenIds(home)))
  } catch {
    // Private mode or blocked storage -- the bell simply keeps its count.
  }
}
