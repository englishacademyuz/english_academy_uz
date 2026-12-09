import { prisma, type PointActivityType, type Prisma } from '@tashkurgan/db'
import { NotFoundError } from '@tashkurgan/shared'

/** Sums a set of ledger entries -- the only supported way to get a total; there is no separately maintained running total (§39/§51.3). */
export function sumPoints(transactions: Array<{ points: number }>): number {
  return transactions.reduce((sum, t) => sum + t.points, 0)
}

export type AwardPointsInput = {
  studentId: string
  groupId: string
  activityType: PointActivityType
  points: number
  note?: string
}

/**
 * Appends one immutable ledger entry, tagged with the Group active when it
 * was earned (§51.3). Never updates or deletes an existing entry -- a
 * correction is made by appending a new (possibly negative) entry instead.
 */
export async function awardPoints(input: AwardPointsInput) {
  const enrollment = await prisma.enrollment.findFirst({
    where: { studentId: input.studentId, groupId: input.groupId },
  })
  if (!enrollment) throw new NotFoundError('Student is not enrolled in this group')

  return prisma.pointTransaction.create({
    data: {
      studentId: input.studentId,
      groupId: input.groupId,
      activityType: input.activityType,
      points: input.points,
      note: input.note,
    },
  })
}

export type SyncAssessmentPointsInput = {
  assessmentResultId: string
  studentId: string
  groupId: string
  points: number
}

/**
 * Upserts the one PointTransaction derived from an AssessmentResult, keyed on that result so
 * re-grading recomputes it instead of appending a duplicate entry -- unlike a manual award (which
 * stays append-only, corrected by appending a new entry, §51.3), this row always mirrors the
 * result's current score because that source itself is directly editable.
 */
export async function syncAssessmentPoints(
  tx: Prisma.TransactionClient,
  input: SyncAssessmentPointsInput,
) {
  return tx.pointTransaction.upsert({
    where: { assessmentResultId: input.assessmentResultId },
    update: { points: input.points },
    create: {
      studentId: input.studentId,
      groupId: input.groupId,
      activityType: 'ASSESSMENT',
      points: input.points,
      assessmentResultId: input.assessmentResultId,
    },
  })
}

/**
 * Places on a points table, highest first. Equal points share a place and the
 * next score takes the very next one (10, 10, 8 -> 1, 1, 2), so a tie never
 * pushes anyone off the podium.
 */
export function placesByPoints<T extends { points: number }>(rows: T[]): Array<T & { place: number }> {
  const sorted = [...rows].sort((a, b) => b.points - a.points)
  let place = 0
  let previous: number | null = null
  return sorted.map((row) => {
    if (row.points !== previous) place++
    previous = row.points
    return { ...row, place }
  })
}

/**
 * Per-student point totals for one Group's currently active roster, summed
 * only from transactions tagged to that Group (§51.3) -- a student's prior
 * group's points never carry into this ranking. Every active student
 * appears, even at 0, so the table doesn't silently drop anyone. Sorted
 * highest-first so the top scorer is row zero.
 */
export async function getGroupLeaderboard(groupId: string, range?: { start: Date; end: Date }) {
  const enrollments = await prisma.enrollment.findMany({
    where: { groupId, status: 'ACTIVE' },
    include: { student: true },
  })

  const transactions = await prisma.pointTransaction.findMany({
    where: await groupPointsWhere(groupId, range ?? { start: new Date(0), end: new Date(8.64e15) }),
    select: { studentId: true, points: true },
  })
  const totalByStudent = new Map<string, number>()
  for (const t of transactions) totalByStudent.set(t.studentId, (totalByStudent.get(t.studentId) ?? 0) + t.points)

  return enrollments
    .map((e) => ({ student: e.student, points: totalByStudent.get(e.studentId) ?? 0 }))
    .sort((a, b) => b.points - a.points)
}

/**
 * Which points count for a Group over [start, end] -- its leaderboard and its monthly champion.
 * Points are tagged with the Group they were earned in, but a student moved to another group
 * (a GROUP_CHANGE) takes that period's points along: they count in the new group, and no longer
 * in the old one. Their ledger rows stay as they are.
 */
export async function groupPointsWhere(groupId: string, range: { start: Date; end: Date }): Promise<Prisma.PointTransactionWhereInput> {
  const during = { gte: range.start, lte: range.end }
  const [movedIn, movedOut] = await Promise.all([
    prisma.enrollment.findMany({ where: { groupId, startDate: during }, select: { studentId: true, subjectId: true, startDate: true } }),
    prisma.enrollment.findMany({ where: { groupId, endReason: 'GROUP_CHANGE', endDate: during }, select: { studentId: true } }),
  ])
  // A move closes the old enrollment and opens the new one on the same day, in the same subject.
  const cameFrom = movedIn.length
    ? await prisma.enrollment.findMany({
        where: {
          endReason: 'GROUP_CHANGE',
          groupId: { not: groupId },
          OR: movedIn.map((e) => ({ studentId: e.studentId, subjectId: e.subjectId, endDate: e.startDate })),
        },
        select: { studentId: true, groupId: true },
      })
    : []

  const left = [...new Set(movedOut.map((e) => e.studentId))]
  return {
    createdAt: during,
    OR: [
      { groupId, ...(left.length ? { studentId: { notIn: left } } : {}) },
      ...cameFrom.map((e) => ({ studentId: e.studentId, groupId: e.groupId })),
    ],
  }
}
