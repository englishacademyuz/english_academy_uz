import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Wallet } from 'lucide-react'
import { calendarDayOf, daysBetween, paymentDay, tashkentToday, toStoredDate } from '@tashkurgan/shared/billing'
import { payments as paymentsApi } from '../../lib/api'
import { formatDayMonth, formatMoney, paymentStatusLabel, paymentStatusTone } from '../../lib/format'
import type { Group, Payment } from '../../lib/types'
import { Badge, Button, ColumnLabel, Spinner } from '../ui'
import { DetailMatrix, type MatrixColumn } from './DetailMatrix'
import { MonthNavHeader } from './MonthNavHeader'
import { PaymentModal } from '../shared/PaymentModal'
import { PaymentReminderButton } from '../shared/PaymentReminderButton'

/** The month's money for this group, as a query: collected of expected, and what's still missing. */
function useGroupMonthSummary(groupId: string, year: number, month: number) {
  const query = useQuery({
    queryKey: ['accounting', year, month, groupId],
    queryFn: () => paymentsApi.accounting(year, month, groupId),
  })
  const s = query.data?.summary
  return s && s.students > 0 ? s : null
}

/** One calendar month of payments at a time -- status, payment day, the reminder button, and a
 * button to record a payment, each in its own column. Browsed month-by-month via MonthNavHeader the same way JournalView browses lesson days, rather than dumping every month
 * a group has ever had into one wide table. Always starts on the current month. */
export function PaymentsMatrixView({ group }: { group: Group }) {
  const roster = group.enrollments ?? []
  const queryClient = useQueryClient()
  const now = new Date()
  const [monthAnchor, setMonthAnchor] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 })
  const [editing, setEditing] = useState<{
    studentId: string
    studentName: string
    year: number
    month: number
    payment: Payment | null
    joinedAt?: string
  } | null>(null)

  const historyQuery = useQuery({
    queryKey: ['group-payments-history', group.id],
    queryFn: () => paymentsApi.historyForGroup(group.id),
  })

  const payments = historyQuery.data?.payments ?? []
  const reminders = historyQuery.data?.reminders ?? {}
  const isCurrentMonth = monthAnchor.year === now.getFullYear() && monthAnchor.month === now.getMonth() + 1

  const today = tashkentToday(now)
  const summary = useGroupMonthSummary(group.id, monthAnchor.year, monthAnchor.month)

  function goPrev() {
    setMonthAnchor(({ year, month }) => (month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 }))
  }
  function goNext() {
    if (isCurrentMonth) return
    setMonthAnchor(({ year, month }) => (month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }))
  }
  function goCurrent() {
    setMonthAnchor({ year: now.getFullYear(), month: now.getMonth() + 1 })
  }

  /** What a row needs: the month's payment, the student's own payment day, and whether they owed yet. */
  function rowOf(studentId: string) {
    const payment =
      payments.find((p) => p.studentId === studentId && p.year === monthAnchor.year && p.month === monthAnchor.month) ?? null
    const enrollment = roster.find((e) => e.studentId === studentId)
    const studentName = `${enrollment?.student?.firstName ?? ''} ${enrollment?.student?.lastName ?? ''}`.trim()
    const joinedAt = enrollment?.student?.joinedAt
    // Each student pays on their own day of the month -- the day they joined.
    const due = joinedAt ? paymentDay(joinedAt, monthAnchor) : null
    // Nothing is owed for a month before the student joined.
    const joined = joinedAt ? calendarDayOf(joinedAt) : null
    const beforeJoining = !!joined && monthAnchor.year * 12 + monthAnchor.month < joined.year * 12 + joined.month
    return { payment, studentName, joinedAt, due, beforeJoining }
  }

  const columns: MatrixColumn[] = [
    {
      key: 'status',
      width: 150,
      header: <ColumnLabel>Holati</ColumnLabel>,
      render: (studentId) => {
        const { payment, due, beforeJoining } = rowOf(studentId)
        if (beforeJoining && !payment) return <span className="text-xs text-slate-300 dark:text-slate-600">—</span>
        const dueDays = due ? daysBetween(today, due) : null
        return (
          <Badge tone={payment ? paymentStatusTone[payment.status] : dueDays !== null && dueDays > 3 ? 'slate' : 'red'}>
            {payment ? paymentStatusLabel[payment.status] : 'Yoʻq'}
          </Badge>
        )
      },
    },
    {
      key: 'day',
      width: 120,
      header: <ColumnLabel>Toʻlov kuni</ColumnLabel>,
      render: (studentId) => {
        const { due, beforeJoining } = rowOf(studentId)
        if (!due || beforeJoining) return <span className="text-xs text-slate-300 dark:text-slate-600">—</span>
        return (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
            {formatDayMonth(toStoredDate(due))}
          </span>
        )
      },
    },
    {
      key: 'reminder',
      grow: true,
      header: <ColumnLabel>Eslatma</ColumnLabel>,
      // The same button as on the student's page: it says how soon or how late, and a click sends
      // the student (and parents) a reminder in Telegram. It's about what's owed now, so it shows
      // on the current month, or on the month it's about.
      render: (studentId) => {
        const reminder = reminders[studentId]
        const shown = reminder && (isCurrentMonth || (reminder.year === monthAnchor.year && reminder.month === monthAnchor.month))
        return shown ? (
          <PaymentReminderButton studentId={studentId} reminder={reminder} size="sm" />
        ) : (
          <span className="text-xs text-slate-300 dark:text-slate-600">—</span>
        )
      },
    },
    {
      key: 'open',
      width: 130,
      header: null,
      render: (studentId) => {
        const { payment, studentName, joinedAt } = rowOf(studentId)
        return (
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              setEditing({ studentId, studentName, year: monthAnchor.year, month: monthAnchor.month, payment, joinedAt })
            }
          >
            <Wallet className="h-3.5 w-3.5" /> Toʻlov
          </Button>
        )
      },
    },
  ]

  return (
    <div className="flex flex-1 flex-col">
      {historyQuery.isLoading ? (
        <Spinner />
      ) : (
        <DetailMatrix
          roster={roster}
          columns={columns}
          groupHeader={
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-3">
              <span />
              <MonthNavHeader
                year={monthAnchor.year}
                month={monthAnchor.month}
                isCurrentMonth={isCurrentMonth}
                onPrev={goPrev}
                onNext={goNext}
                onCurrent={goCurrent}
              />
              {summary ? (
                <Link
                  to="/accounting"
                  title="Shu oy tushgan / kutilgan — Moliya sahifasida batafsil"
                  className="justify-self-end text-xs text-slate-500 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400"
                >
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatMoney(summary.collected)}</span>
                  <span className="tabular-nums"> / {formatMoney(summary.expected)}</span> →
                </Link>
              ) : (
                <span />
              )}
            </div>
          }
        />
      )}

      {editing && (
        <PaymentModal
          studentId={editing.studentId}
          studentName={editing.studentName}
          initialYear={editing.year}
          initialMonth={editing.month}
          existing={editing.payment}
          fee={group.monthlyFee}
          joinedAt={editing.joinedAt}
          onClose={() => setEditing(null)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['group-payments-history', group.id] })
            queryClient.invalidateQueries({ queryKey: ['accounting'] })
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
