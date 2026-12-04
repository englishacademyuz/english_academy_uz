import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Crown, Plus, Trophy } from 'lucide-react'
import { points as pointsApi } from '../../lib/api'
import { getTimeframeRange, TIMEFRAME_LABEL, type TimeframeKind } from '../../lib/dateRange'
import { useAuth } from '../../lib/auth'
import { UZ_MONTHS } from '../../lib/format'
import type { Group, GroupChampionMonth } from '../../lib/types'
import { Badge, Button, Spinner, Tabs } from '../ui'
import { AwardPointsModal } from '../shared/AwardPointsModal'
import { DetailMatrix, type MatrixColumn } from './DetailMatrix'

const TIMEFRAMES: TimeframeKind[] = ['week', 'month', 'all']

/** Points >= 80 → gold, 60–79 → green, below that → plain (§51.3 doesn't define tiers -- this is presentational only). */
function pointsTone(points: number): 'gold' | 'green' | 'slate' {
  if (points >= 80) return 'gold'
  if (points >= 60) return 'green'
  return 'slate'
}

/**
 * Each finished month's winner(s) -- recorded on the 1st, when points start again from 0. Shown as
 * one chip in the column header (the latest month), with the whole history in a pop-up, so the
 * rows below stay level with the roster on the left.
 */
function ChampionsChip({ groupId }: { groupId: string }) {
  const championsQuery = useQuery({
    queryKey: ['group-champions', groupId],
    queryFn: () => pointsApi.championsForGroup(groupId),
  })
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const pop = useRef<HTMLDivElement>(null)
  const months = championsQuery.data ?? []

  useEffect(() => {
    if (!anchor) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !pop.current?.contains(e.target as Node)) setAnchor(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [anchor])

  if (months.length === 0) return null
  const latest = months[0]
  const name = (w: GroupChampionMonth['winners'][number]) => `${w.student.firstName} ${w.student.lastName.charAt(0)}.`
  const monthName = (m: GroupChampionMonth) =>
    `${UZ_MONTHS[m.month - 1]}${m.year !== new Date().getFullYear() ? ` ${m.year}` : ''}`

  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())}
        title="Oy chempionlari"
        className="flex min-w-0 items-center gap-1.5 rounded-full bg-linear-to-r from-amber-100 to-yellow-50 py-1 pl-1 pr-2.5 text-xs font-medium text-amber-900 ring-1 ring-inset ring-amber-200 transition-shadow hover:shadow-md dark:from-amber-500/20 dark:to-amber-500/5 dark:text-amber-200 dark:ring-amber-500/30"
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-white shadow-sm">
          <Crown className="h-3 w-3" />
        </span>
        <span className="shrink-0 capitalize text-amber-700 dark:text-amber-300">{monthName(latest)}:</span>
        <span className="truncate font-semibold">{latest.winners.map(name).join(', ')}</span>
        {months.length > 1 && (
          <span className="shrink-0 rounded-full bg-amber-200/70 px-1.5 text-[10px] font-bold dark:bg-amber-500/30">+{months.length - 1}</span>
        )}
      </button>

      {anchor &&
        createPortal(
          <div
            ref={pop}
            style={{ top: anchor.bottom + 6, left: Math.max(8, Math.min(anchor.left, window.innerWidth - 296)) }}
            className="fixed z-50 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <p className="flex items-center gap-2 bg-linear-to-r from-amber-400 to-yellow-300 px-3.5 py-2.5 text-sm font-semibold text-amber-950">
              <Trophy className="h-4 w-4" /> Oy chempionlari
            </p>
            <ol className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {months.map((m, i) => (
                <li key={`${m.year}-${m.month}`} className="flex items-center gap-3 px-3.5 py-2.5">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      i === 0 ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/20' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                    }`}
                  >
                    {i === 0 ? <Crown className="h-4 w-4" /> : <Trophy className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 grow">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">{monthName(m)}</span>
                    <span className="block text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {m.winners.map((w) => `${w.student.firstName} ${w.student.lastName}`).join(', ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                    {m.winners[0].points} ball
                  </span>
                </li>
              ))}
            </ol>
          </div>,
          document.body,
        )}
    </>
  )
}

export function LeaderboardView({ group }: { group: Group }) {
  const { actor } = useAuth()
  const [timeframe, setTimeframe] = useState<TimeframeKind>('month')
  const [awardingFor, setAwardingFor] = useState<{ id: string; name: string } | null>(null)
  const queryClient = useQueryClient()
  const range = getTimeframeRange(timeframe)
  const roster = group.enrollments ?? []

  const leaderboardQuery = useQuery({
    queryKey: ['group-leaderboard', group.id, timeframe],
    queryFn: () => pointsApi.leaderboardForGroup(group.id, range ?? undefined),
  })

  const canAward = actor?.role === 'ADMIN' || actor?.teacherId === group.teacherId
  const entries = leaderboardQuery.data ?? []
  const pointsByStudent = new Map(entries.map((e) => [e.student.id, e.points]))
  const topScore = Math.max(0, ...entries.map((e) => e.points))

  // Rows follow the frozen roster's order (not points rank) so left/right stay aligned --
  // the leader is still called out with a trophy on their own row instead of by position.
  const columns: MatrixColumn[] = [
    {
      key: 'points',
      grow: true,
      header: (
        <div className="flex w-full min-w-0 items-center gap-3">
          <ChampionsChip groupId={group.id} />
          <div className="ml-auto shrink-0">
          <Tabs
            tabs={TIMEFRAMES.map((k) => ({ key: k, label: TIMEFRAME_LABEL[k] }))}
            active={timeframe}
            onChange={setTimeframe}
            variant="segmented"
            size="xs"
          />
          </div>
        </div>
      ),
      render: (studentId) => {
        const pts = pointsByStudent.get(studentId) ?? 0
        const enrollment = roster.find((e) => e.studentId === studentId)
        const studentName = `${enrollment?.student?.firstName ?? ''} ${enrollment?.student?.lastName ?? ''}`.trim()
        return (
          <div className="flex w-full items-center justify-end gap-2 pr-1">
            {canAward && (
              <Button
                variant="ghost"
                onClick={() => setAwardingFor({ id: studentId, name: studentName })}
                aria-label="Ball berish"
              >
                <Plus className="h-4 w-4" />
              </Button>
            )}
            {pts === topScore && topScore > 0 && <Trophy className="h-4 w-4 shrink-0 text-amber-500" />}
            <Badge tone={pointsTone(pts)}>{pts} ball</Badge>
          </div>
        )
      },
    },
  ]

  return (
    <div className="flex flex-1 flex-col">
      {leaderboardQuery.isLoading ? <Spinner /> : <DetailMatrix roster={roster} columns={columns} />}

      {awardingFor && (
        <AwardPointsModal
          studentId={awardingFor.id}
          studentName={awardingFor.name}
          groups={[{ id: group.id, name: group.name }]}
          onClose={() => setAwardingFor(null)}
          onAwarded={() => {
            queryClient.invalidateQueries({ queryKey: ['group-leaderboard', group.id] })
            setAwardingFor(null)
          }}
        />
      )}
    </div>
  )
}
