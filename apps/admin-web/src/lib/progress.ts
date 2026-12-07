import type { StudentOverview } from './types'

/** One month of a student's progress, both as 0-100 percentages; null when there was nothing to count. */
export type ProgressMonth = {
  year: number
  /** 1-12 */
  month: number
  attendance: number | null
  /** Lessons counted for attendance (excused ones are not) and those attended, on time or late. */
  lessonsCounted: number
  lessonsAttended: number
  marks: number | null
  /** How many marks and test scores went into the average. */
  marksCount: number
}

/** Months shown at most -- a year, so the chart stays readable. */
export const PROGRESS_MONTHS = 12

/** "2026-11-04T00:00:00.000Z" → { year: 2026, month: 11 }: lesson and test dates are stored as calendar days. */
function monthOf(date: string): { year: number; month: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) }
}

const indexOf = (m: { year: number; month: number }) => m.year * 12 + (m.month - 1)

/**
 * The student's attendance and marks, month by month, from the month they joined (at most the
 * last twelve) up to `today`'s month.
 *
 * - Attendance follows the rule used everywhere else: excused lessons don't count, and a late
 *   arrival counts as attended.
 * - Marks average every assessment mark and finished test of the month, each as a percentage of
 *   its maximum, so a 8/10 and a 16/20 weigh the same.
 */
export function monthlyProgress(overview: StudentOverview, today: Date = new Date()): ProgressMonth[] {
  const last = indexOf({ year: today.getFullYear(), month: today.getMonth() + 1 })
  const records = overview.attendance.records.map((r) => r.lessonSession.date)
  const marked = [...overview.assessmentResults.map((r) => r.assessment.date), ...overview.quizResults.map((q) => q.date)]
  const starts = [overview.student.joinedAt, ...records, ...marked].filter(Boolean).map((d) => indexOf(monthOf(d)))
  const first = Math.max(Math.min(last, ...starts), last - (PROGRESS_MONTHS - 1))

  const months: ProgressMonth[] = []
  for (let i = first; i <= last; i++) {
    months.push({
      year: Math.floor(i / 12),
      month: (i % 12) + 1,
      attendance: null,
      lessonsCounted: 0,
      lessonsAttended: 0,
      marks: null,
      marksCount: 0,
    })
  }
  const at = (date: string) => months[indexOf(monthOf(date)) - first] as ProgressMonth | undefined

  for (const r of overview.attendance.records) {
    const m = at(r.lessonSession.date)
    if (!m || r.status === 'EXCUSED') continue
    m.lessonsCounted += 1
    if (r.status === 'PRESENT' || r.status === 'LATE') m.lessonsAttended += 1
  }

  const scores = new Map<ProgressMonth, number[]>()
  const addScore = (date: string, share: number) => {
    const m = at(date)
    if (m) scores.set(m, [...(scores.get(m) ?? []), Math.min(100, Math.max(0, share * 100))])
  }
  for (const r of overview.assessmentResults) {
    if (r.assessment.maxScore > 0) addScore(r.assessment.date, r.score / r.assessment.maxScore)
  }
  for (const q of overview.quizResults) {
    if (q.totalQuestions > 0) addScore(q.date, q.correctCount / q.totalQuestions)
  }

  for (const m of months) {
    if (m.lessonsCounted > 0) m.attendance = (m.lessonsAttended / m.lessonsCounted) * 100
    const s = scores.get(m) ?? []
    m.marksCount = s.length
    if (s.length > 0) m.marks = s.reduce((a, b) => a + b, 0) / s.length
  }
  return months
}
