import { UZ_MONTHS } from './format'
import type { AttendanceStatus, StudentOverview } from './types'

/**
 * A student's progress over one period, for the Oʻzlashtirish chart:
 *
 * - **Haftalik** -- one week (Monday to Sunday), a column per lesson day.
 * - **Oylik** -- one month, a column per week (Monday to Sunday, cut at the month's edges).
 * - **Yillik** -- twelve months, a column per month: a calendar year from January, or (started on
 *   1 September, as the Mini App does) an academic year.
 *
 * Attendance follows the rule used everywhere else: excused lessons don't count, and a late
 * arrival counts as attended. Marks average every assessment mark and finished test, each as a
 * percentage of its maximum, so 8/10 and 16/20 weigh the same.
 *
 * Lesson and test dates are calendar days, so all the sums work on UTC midnights.
 */

export type ProgressMode = 'week' | 'month' | 'year'

export type ProgressBucket = {
  key: string
  label: string
  /** For the tooltip: the bucket's days in words. */
  title: string
  /** 0-100, or null when no lesson was marked. */
  attendance: number | null
  lessonsCounted: number
  lessonsAttended: number
  /** Only excused lessons -- nothing to count, but the day wasn't a plain gap. */
  excusedOnly: boolean
  /** 0-100, or null when there was no mark. */
  marks: number | null
  marksCount: number
}

export type ProgressPeriod = {
  mode: ProgressMode
  /** UTC midnight the period starts on. */
  start: number
  title: string
  buckets: ProgressBucket[]
  attendance: number | null
  marks: number | null
  previous: { attendance: number | null; marks: number | null }
  /** "oktabrga nisbatan", "oldingi haftaga nisbatan", "2025-yilga nisbatan". */
  compareLabel: string
  /** The period after this one starts in the future: nothing to go forward to. */
  isLatest: boolean
}

const DAY = 86_400_000
const SHORT_MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']
const WEEKDAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']

const dayOf = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10))
const todayOf = (now: Date) => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
const parts = (t: number) => {
  const d = new Date(t)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: (d.getUTCDay() + 6) % 7 }
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The first day of the period that holds `t`. */
export function periodStart(mode: ProgressMode, t: number): number {
  const p = parts(t)
  if (mode === 'week') return t - p.wd * DAY
  if (mode === 'month') return Date.UTC(p.y, p.m, 1)
  return Date.UTC(p.y, 0, 1)
}

/** The first day of the period after (+1) or before (-1) the one starting at `start`. */
export function shiftPeriod(mode: ProgressMode, start: number, by: 1 | -1): number {
  const p = parts(start)
  if (mode === 'week') return start + by * 7 * DAY
  if (mode === 'month') return Date.UTC(p.y, p.m + by, 1)
  return Date.UTC(p.y + by, p.m, 1)
}

/** The academic year (1 September on) that holds today -- the Mini App's "Butun yil". */
export function currentAcademicYear(now: Date = new Date()): number {
  return Date.UTC(now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1, 8, 1)
}

/** Today's period, as the chart opens. */
export function currentPeriod(mode: ProgressMode, now: Date = new Date()): number {
  return periodStart(mode, todayOf(now))
}

/** The same calendar day in another mode's period -- so switching mode keeps roughly the same time in view. */
export function switchMode(from: ProgressMode, to: ProgressMode, start: number, now: Date = new Date()): number {
  const today = todayOf(now)
  const end = shiftPeriod(from, start, 1)
  // Inside the period being left: today if it's there, else its first week that starts inside it
  // (a month starting on a Sunday shouldn't open on a week that is mostly the month before).
  if (today >= start && today < end) return periodStart(to, today)
  return periodStart(to, to === 'week' ? start + 6 * DAY : start)
}

/** What the chart is drawn from: lesson days, attendance marks and marks, by date. */
export type ProgressSource = {
  lessonDays: string[]
  attendance: Array<{ date: string; status: AttendanceStatus }>
  marks: Array<{ date: string; score: number; maxScore: number }>
}

/** The admin's student overview, as a chart source. */
export function sourceOfOverview(overview: StudentOverview): ProgressSource {
  return {
    lessonDays: overview.lessonDays.map((l) => l.date),
    attendance: overview.attendance.records.map((r) => ({ date: r.lessonSession.date, status: r.status })),
    marks: [
      ...overview.assessmentResults.map((r) => ({ date: r.assessment.date, score: r.score, maxScore: r.assessment.maxScore })),
      ...overview.quizResults.map((q) => ({ date: q.date, score: q.correctCount, maxScore: q.totalQuestions })),
    ],
  }
}

type Sample = { day: number; attended: boolean | null; excused: boolean }
type Score = { day: number; share: number }

function samplesOf(source: ProgressSource): { lessons: Sample[]; scores: Score[]; lessonDays: number[] } {
  const lessons = source.attendance.map((r) => ({
    day: dayOf(r.date),
    attended: r.status === 'EXCUSED' ? null : r.status === 'PRESENT' || r.status === 'LATE',
    excused: r.status === 'EXCUSED',
  }))
  const scores = source.marks.filter((m) => m.maxScore > 0).map((m) => ({ day: dayOf(m.date), share: m.score / m.maxScore }))
  return { lessons, scores, lessonDays: source.lessonDays.map(dayOf) }
}

/** Attendance and marks over [from, to). */
function measure(lessons: Sample[], scores: Score[], from: number, to: number) {
  const inside = lessons.filter((l) => l.day >= from && l.day < to)
  const counted = inside.filter((l) => l.attended !== null)
  const attended = counted.filter((l) => l.attended).length
  const shares = scores.filter((s) => s.day >= from && s.day < to).map((s) => Math.min(1, Math.max(0, s.share)) * 100)
  return {
    attendance: counted.length ? (attended / counted.length) * 100 : null,
    lessonsCounted: counted.length,
    lessonsAttended: attended,
    excusedOnly: counted.length === 0 && inside.some((l) => l.excused),
    marks: shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : null,
    marksCount: shares.length,
  }
}

const dayLabel = (t: number) => {
  const p = parts(t)
  return `${p.d} ${SHORT_MONTHS[p.m]}`
}
const rangeLabel = (from: number, toInclusive: number) => {
  const a = parts(from)
  const b = parts(toInclusive)
  if (from === toInclusive) return dayLabel(from)
  return a.m === b.m ? `${a.d}–${b.d} ${SHORT_MONTHS[a.m]}` : `${dayLabel(from)} – ${dayLabel(toInclusive)}`
}

/** The columns of the period starting at `start`. */
function bucketsOf(
  mode: ProgressMode,
  start: number,
  end: number,
  data: ReturnType<typeof samplesOf>,
): Array<{ from: number; to: number; label: string; title: string }> {
  if (mode === 'year') {
    const { y, m: first } = parts(start)
    return Array.from({ length: 12 }, (_, k) => {
      const { y: year, m } = parts(Date.UTC(y, first + k, 1))
      return {
        from: Date.UTC(y, first + k, 1),
        to: Date.UTC(y, first + k + 1, 1),
        label: capital(SHORT_MONTHS[m]),
        title: `${capital(UZ_MONTHS[m])} ${year}`,
      }
    })
  }

  if (mode === 'month') {
    const out: Array<{ from: number; to: number; label: string; title: string }> = []
    for (let from = start; from < end; ) {
      const to = Math.min(from + (7 - parts(from).wd) * DAY, end)
      const fullWeek = to - from === 7 * DAY
      const busy =
        data.lessonDays.some((d) => d >= from && d < to) ||
        data.lessons.some((l) => l.day >= from && l.day < to) ||
        data.scores.some((s) => s.day >= from && s.day < to)
      // A sliver of a week at the month's edge (say, a lone Sunday) only shows if something happened in it.
      if (fullWeek || busy) out.push({ from, to, label: rangeLabel(from, to - DAY), title: rangeLabel(from, to - DAY) })
      from = to
    }
    return out
  }

  // A week: one column per day that had a lesson (held, marked, or with a mark).
  const days = new Set<number>()
  for (const d of [...data.lessonDays, ...data.lessons.map((l) => l.day), ...data.scores.map((s) => s.day)]) {
    if (d >= start && d < end) days.add(d)
  }
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => ({ from: d, to: d + DAY, label: `${WEEKDAYS[parts(d).wd]}, ${dayLabel(d)}`, title: dayLabel(d) }))
}

function titleOf(mode: ProgressMode, start: number, end: number): string {
  const p = parts(start)
  if (mode === 'year') return p.m === 0 ? String(p.y) : `${p.y}–${p.y + 1} oʻquv yili`
  if (mode === 'month') return `${capital(UZ_MONTHS[p.m])} ${p.y}`
  const last = parts(end - DAY)
  return p.m === last.m
    ? `${p.d}–${last.d} ${UZ_MONTHS[p.m]} ${p.y}`
    : `${p.d} ${UZ_MONTHS[p.m]} – ${last.d} ${UZ_MONTHS[last.m]} ${last.y}`
}

function compareLabelOf(mode: ProgressMode, start: number): string {
  const prev = parts(shiftPeriod(mode, start, -1))
  if (mode === 'year') return `${prev.y}-yilga nisbatan`
  if (mode === 'month') return `${UZ_MONTHS[prev.m]}ga nisbatan`
  return 'oldingi haftaga nisbatan'
}

export function progressPeriod(
  source: ProgressSource,
  mode: ProgressMode,
  start: number,
  now: Date = new Date(),
): ProgressPeriod {
  const data = samplesOf(source)
  const end = shiftPeriod(mode, start, 1)
  const before = shiftPeriod(mode, start, -1)
  const whole = measure(data.lessons, data.scores, start, end)
  const prev = measure(data.lessons, data.scores, before, start)

  return {
    mode,
    start,
    title: titleOf(mode, start, end),
    buckets: bucketsOf(mode, start, end, data).map((b) => ({
      key: String(b.from),
      label: b.label,
      title: b.title,
      ...measure(data.lessons, data.scores, b.from, b.to),
    })),
    attendance: whole.attendance,
    marks: whole.marks,
    previous: { attendance: prev.attendance, marks: prev.marks },
    compareLabel: compareLabelOf(mode, start),
    isLatest: end > todayOf(now),
  }
}
