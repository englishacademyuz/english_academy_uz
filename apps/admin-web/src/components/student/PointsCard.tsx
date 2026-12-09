import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trophy } from 'lucide-react'
import { points as pointsApi } from '../../lib/api'
import { startOfMonth } from '../../lib/dateRange'
import { formatDate, pointActivityTypeLabel } from '../../lib/format'
import type { Actor, Enrollment, PointTransaction } from '../../lib/types'
import { Button, Card, EmptyState } from '../ui'
import { AwardPointsModal } from '../shared/AwardPointsModal'

export function PointsCard({
  studentId,
  total,
  recent,
  activeEnrollments,
  actor,
  className = '',
}: {
  className?: string
  studentId: string
  total: number
  recent: PointTransaction[]
  activeEnrollments: Enrollment[]
  actor?: Actor | null
}) {
  const [showAward, setShowAward] = useState(false)
  const queryClient = useQueryClient()
  const eligibleGroups = activeEnrollments
    .map((e) => e.group)
    .filter((g): g is NonNullable<typeof g> => !!g)
    .filter((g) => actor?.role === 'ADMIN' || g.teacherId === actor?.teacherId)

  const monthTotal = useMemo(() => {
    const monthStart = startOfMonth(new Date())
    return recent.filter((t) => new Date(t.createdAt) >= monthStart).reduce((sum, t) => sum + t.points, 0)
  }, [recent])

  // Place in the student's (first) active group, from that group's own ledger only.
  const rankGroup = activeEnrollments[0]?.group
  const leaderboardQuery = useQuery({
    queryKey: ['group-leaderboard', rankGroup?.id, 'all'],
    queryFn: () => pointsApi.leaderboardForGroup(rankGroup!.id),
    enabled: !!rankGroup,
  })
  const board = leaderboardQuery.data ?? []
  const rankIndex = board.findIndex((entry) => entry.student.id === studentId)

  return (
    <Card className={`flex flex-col p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Reyting</h2>
        <Button variant="secondary" onClick={() => setShowAward(true)} disabled={eligibleGroups.length === 0}>
          <Plus className="h-4 w-4" /> Ball berish
        </Button>
      </div>

      <div className="mb-3 flex items-center gap-3 rounded-2xl bg-linear-to-br from-brand-50 to-amber-50/60 px-4 py-4 ring-1 ring-inset ring-brand-100 dark:from-brand-500/15 dark:to-brand-500/5 dark:ring-brand-500/25">
        <Trophy className="h-9 w-9 shrink-0 text-amber-500" />
        <div className="min-w-0 grow">
          <p className="text-5xl font-extrabold leading-none tracking-tight text-brand-700 tabular-nums dark:text-brand-300">{total}</p>
          <p className="mt-1.5 text-sm font-medium text-brand-600 dark:text-brand-400">Reyting bali</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 text-xs">
          <span className="whitespace-nowrap rounded-full bg-white/80 px-3 py-1 font-medium text-slate-700 ring-1 ring-inset ring-slate-200 dark:bg-slate-900/60 dark:text-slate-200 dark:ring-slate-700">
            Shu oy: {monthTotal >= 0 ? '+' : ''}
            {monthTotal}
          </span>
          {rankGroup && rankIndex >= 0 && (
            <span
              title={`${rankGroup.name} guruhidagi oʻrni`}
              className="whitespace-nowrap rounded-full bg-white/80 px-3 py-1 font-medium text-slate-700 ring-1 ring-inset ring-slate-200 dark:bg-slate-900/60 dark:text-slate-200 dark:ring-slate-700"
            >
              Guruhda: {rankIndex + 1} / {board.length}
            </span>
          )}
        </div>
      </div>

      {recent.length === 0 ? (
        <EmptyState title="Hali ball berilmagan" />
      ) : (
        // On wide screens the list fills what's left beside the chart and scrolls inside it.
        <div className="relative min-h-72 grow">
          <ul className="scrollbar-slim inset-0 max-h-80 divide-y divide-slate-100 overflow-y-auto pr-3 lg:absolute lg:max-h-none dark:divide-slate-800">
            {recent.slice(0, 50).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                    {pointActivityTypeLabel[t.activityType]}
                    {t.note ? ` · ${t.note}` : ''}
                  </p>
                  <p className="truncate text-xs text-slate-400 dark:text-slate-500">
                    {t.group?.name} · {formatDate(t.createdAt)}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${
                    t.points >= 0
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                      : 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-400'
                  }`}
                >
                  {t.points >= 0 ? '+' : ''}
                  {t.points}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showAward && (
        <AwardPointsModal
          studentId={studentId}
          groups={eligibleGroups}
          onClose={() => setShowAward(false)}
          onAwarded={() => {
            queryClient.invalidateQueries({ queryKey: ['student-overview', studentId] })
            setShowAward(false)
          }}
        />
      )}
    </Card>
  )
}
