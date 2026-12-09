import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@tashkurgan/db'
import { getGroupLeaderboard, groupMonthTotals } from '@tashkurgan/domain'
import { tashkentMonth } from '@tashkurgan/shared'
import { buildApp } from '../src/app'
import { TEST_BOT_TOKEN, createAdmin, loginAs, resetDb, seedAcademicStructure } from './helpers'

describe('moving a student to another group', () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  beforeAll(async () => {
    app = await buildApp({ telegramBotToken: TEST_BOT_TOKEN })
  })

  afterEach(async () => {
    await resetDb()
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  async function setup() {
    const seeded = await seedAcademicStructure()
    const admin = await createAdmin()
    const other = await prisma.group.create({
      data: { name: 'B', levelId: seeded.level.id, teacherId: seeded.teacher.id, scheduleDays: ['TUE'], scheduleTime: '10:00', startDate: new Date() },
    })
    const enrollment = await prisma.enrollment.findFirstOrThrow({ where: { studentId: seeded.student.id } })
    await prisma.pointTransaction.create({ data: { studentId: seeded.student.id, groupId: seeded.group.id, activityType: 'OTHER', points: 30 } })
    await prisma.payment.create({
      data: { studentId: seeded.student.id, year: 2026, month: 12, amountDue: 500_000, amountPaid: 200_000, status: 'PARTIAL', recordedByUserId: admin.id },
    })
    return { ...seeded, other, enrollment, cookie: await loginAs(app, 'admin', 'admin12345') }
  }

  async function move(enrollmentId: string, toGroupId: string, cookie: string, changeDate = new Date(Date.now() + 1000)) {
    return app.inject({
      method: 'PATCH',
      url: `/enrollments/${enrollmentId}/change-group`,
      headers: { cookie },
      payload: { toGroupId, changeDate: changeDate.toISOString() },
    })
  }

  it('keeps payments and points, and carries this month’s points into the new group', async () => {
    const { student, group, other, enrollment, cookie } = await setup()
    expect((await move(enrollment.id, other.id, cookie)).statusCode).toBe(200)

    const enrollments = await prisma.enrollment.findMany({ where: { studentId: student.id }, orderBy: { createdAt: 'asc' } })
    expect(enrollments.map((e) => [e.groupId, e.status, e.endReason])).toEqual([
      [group.id, 'ENDED', 'GROUP_CHANGE'],
      [other.id, 'ACTIVE', null],
    ])
    expect(await prisma.payment.findMany({ where: { studentId: student.id } })).toHaveLength(1)
    expect(await prisma.pointTransaction.count({ where: { studentId: student.id } })).toBe(1)

    const monthStart = new Date(Date.now() - 20 * 86_400_000)
    const range = { start: monthStart, end: new Date(Date.now() + 86_400_000) }
    expect((await getGroupLeaderboard(other.id, range)).map((r) => [r.student.id, r.points])).toEqual([[student.id, 30]])
    expect(await getGroupLeaderboard(group.id, range)).toEqual([])

    const month = tashkentMonth(new Date())
    expect(await groupMonthTotals(other.id, month)).toEqual([{ studentId: student.id, points: 30 }])
    expect(await groupMonthTotals(group.id, month)).toEqual([])
  })

  it('refuses a move to the same group, or dated before the student joined', async () => {
    const { group, other, enrollment, cookie } = await setup()
    expect((await move(enrollment.id, group.id, cookie)).statusCode).toBe(409)
    expect((await move(enrollment.id, other.id, cookie, new Date(Date.now() - 7 * 86_400_000))).statusCode).toBe(409)
  })
})
