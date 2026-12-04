import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { calendarDayOf, daysBetween, paymentDay, tashkentToday, toStoredDate } from '@tashkurgan/shared/billing'
import { payments as paymentsApi } from '../../lib/api'
import { formatDayMonth, formatMoney, paymentCountdownLabel, paymentCountdownTone, paymentStatusLabel, paymentStatusTone } from '../../lib/format'
import type { AccountingSummary, Group, Payment } from '../../lib/types'
import { Badge, ColumnLabel, Spinner } from '../ui'
import { DetailMatrix, type MatrixColumn } from './DetailMatrix'
import { MonthNavHeader } from './MonthNavHeader'
import { PaymentModal } from '../shared/PaymentModal'

/** The month's money for this group, as a query: collected of expected, and what's still missing. */
function useGroupMonthSummary(groupId: string, year: number, month: number) {
  const query = useQuery({
    queryKey: ['accounting', year, month, groupId],
    queryFn: () => paymentsApi.accounting(year, month, groupId),
  })
  const s = query.data?.summary
  return s && s.students > 0 ? s : null
}

/** How many students paid, part-paid, didn't pay, or aren't due yet -- small coloured counters. */
function PaymentCounts({ summary }: { summary: AccountingSummary }) {
  const items = [
    { n: summary.paid, label: 'toʻlagan', dot: 'bg-emerald-500' },
    { n: summary.partial, label: 'qisman', dot: 'bg-amber-400' },
    { n: summary.unpaid, label: 'toʻlamagan', dot: 'bg-red-500' },
    { n: summary.upcoming, label: 'kutilmoqda', dot: 'bg-slate-300 dark:bg-slate-600' },
  ].filter((i) => i.n > 0)
  return (
    <span className="flex items-center gap-2.5">
      {items.map((i) => (
        <span key={i.label} title={`${i.n} ${i.label}`} className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
          <span className={`h-2 w-2 rounded-full ${i.dot}`} />
          {i.n}
        </span>
      ))}
    </span>
  )
}

/** Collected of expected as a bar, in the column header -- the same height as the roster's, so rows stay level. */
function CollectedBar({ summary }: { summary: AccountingSummary | null }) {
  if (!summary) return <ColumnLabel>Holati</ColumnLabel>
  const share = summary.expected > 0 ? Math.min(100, Math.round((summary.collected / summary.expected) * 100)) : 0
  const fill = share >= 90 ? 'from-emerald-400 to-emerald-500' : share >= 50 ? 'from-amber-300 to-amber-500' : 'from-rose-400 to-red-500'
  const pill =
    share >= 90
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
      : share >= 50
        ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
        : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'
  return (
    <div
      className="flex w-full min-w-0 items-center gap-2.5 px-1"
      title={`Tushdi ${formatMoney(summary.collected)} / ${formatMoney(summary.expected)}${summary.missing > 0 ? ` · Yetishmayapti ${formatMoney(summary.missing)}` : ''}`}
    >
      <span className="h-2 min-w-16 grow overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <span className={`block h-full rounded-full bg-linear-to-r transition-[width] duration-500 ${fill}`} style={{ width: `${share}%` }} />
      </span>
      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{formatMoney(summary.collected)}</span>
        <span className="tabular-nums"> / {formatMoney(summary.expected)}</span>
      </span>
      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${pill}`}>{share}%</span>
      {summary.missing > 0 && (
        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-red-600 dark:text-red-400">−{formatMoney(summary.missing)}</span>
      )}
    </div>
  )
}

/** One calendar month of payment status at a time, newest first -- browsed month-by-month via
 * MonthNavHeader the same way JournalView browses lesson days, rather than dumping every month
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

  const columns: MatrixColumn[] = [
    {
      key: 'status',
      grow: true,
      // Each student pays on their own day of the month -- the day they joined.
      // The bar sums the month up; each cell shows the status and, under it, that student's day.
      header: <CollectedBar summary={summary} />,
      render: (studentId) => {
        const payment =
          payments.find((p) => p.studentId === studentId && p.year === monthAnchor.year && p.month === monthAnchor.month) ??
          null
        const enrollment = roster.find((e) => e.studentId === studentId)
        const studentName = `${enrollment?.student?.firstName ?? ''} ${enrollment?.student?.lastName ?? ''}`.trim()
        const joinedAt = enrollment?.student?.joinedAt
        const due = joinedAt ? paymentDay(joinedAt, monthAnchor) : null
        const dueDays = due ? daysBetween(today, due) : null
        // Nothing is owed for a month before the student joined.
        const joined = joinedAt ? calendarDayOf(joinedAt) : null
        const beforeJoining = !!joined && monthAnchor.year * 12 + monthAnchor.month < joined.year * 12 + joined.month
        const unpaid = payment?.status !== 'PAID'
        return (
          <button
            type="button"
            onClick={() =>
              setEditing({
                studentId,
                studentName,
                year: monthAnchor.year,
                month: monthAnchor.month,
                payment,
                joinedAt,
              })
            }
            className="flex flex-col items-center gap-0.5 rounded-md transition-opacity hover:opacity-75"
          >
            {beforeJoining && !payment ? (
              <span className="text-xs text-slate-300 dark:text-slate-600">—</span>
            ) : (
              <Badge tone={payment ? paymentStatusTone[payment.status] : dueDays !== null && dueDays > 3 ? 'slate' : 'red'}>
                {payment ? paymentStatusLabel[payment.status] : "Yoʻq"}
              </Badge>
            )}
            {due && !beforeJoining && (
              <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400 dark:text-slate-500">
                {formatDayMonth(toStoredDate(due))}
                {unpaid && dueDays !== null && dueDays <= 3 && (
                  <Badge tone={paymentCountdownTone(dueDays)}>{paymentCountdownLabel(dueDays)}</Badge>
                )}
              </span>
            )}
          </button>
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
            <div className="flex items-center justify-between gap-3 px-3">
              <MonthNavHeader
                year={monthAnchor.year}
                month={monthAnchor.month}
                isCurrentMonth={isCurrentMonth}
                onPrev={goPrev}
                onNext={goNext}
                onCurrent={goCurrent}
              />
              <span className="flex items-center gap-3">
                {summary && <PaymentCounts summary={summary} />}
                <Link to="/accounting" className="text-[11px] font-semibold text-brand-600 hover:underline dark:text-brand-400">
                  Moliya →
                </Link>
              </span>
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
