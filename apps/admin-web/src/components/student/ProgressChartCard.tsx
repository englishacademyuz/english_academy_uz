import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  currentPeriod,
  progressPeriod,
  shiftPeriod,
  sourceOfOverview,
  switchMode,
  type ProgressBucket,
  type ProgressMode,
} from '../../lib/progress'
import type { StudentOverview } from '../../lib/types'
import { Card } from '../ui'

const MODES: Array<{ key: ProgressMode; label: string; by: string }> = [
  { key: 'week', label: 'Haftalik', by: 'Kunlar' },
  { key: 'month', label: 'Oylik', by: 'Haftalar' },
  { key: 'year', label: 'Yillik', by: 'Oylar' },
]

const HEIGHT = 320
const PAD = { top: 30, right: 8, bottom: 34, left: 44 }
const TICKS = [0, 25, 50, 75, 100]
const pct = (v: number) => `${Math.round(v)}%`

/** The card's width, followed as the page resizes, so the chart is drawn at its real size. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** One of the two figures above the chart: the period's value and its change from the period before. */
function StatBox({
  label,
  value,
  previous,
  compareLabel,
  tone,
}: {
  label: string
  value: number | null
  previous: number | null
  compareLabel: string
  tone: 'attendance' | 'marks'
}) {
  const change = value !== null && previous !== null ? Math.round(value - previous) : null
  return (
    <div
      className={`min-w-[11rem] rounded-xl px-4 py-2.5 ring-1 ring-inset ${
        tone === 'attendance'
          ? 'bg-emerald-50 ring-emerald-200 dark:bg-emerald-500/[0.07] dark:ring-emerald-500/25'
          : 'bg-brand-50 ring-brand-200 dark:bg-brand-500/[0.08] dark:ring-brand-500/30'
      }`}
    >
      <p className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <span className={tone === 'attendance' ? 'h-2.5 w-2.5 rounded-sm bg-emerald-500' : 'h-2.5 w-2.5 rounded-full bg-brand-500'} />
        {label}
      </p>
      <p className="mt-0.5 flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{value !== null ? pct(value) : '—'}</span>
        {change !== null && change !== 0 && (
          <span
            className={`inline-flex items-center text-sm font-semibold tabular-nums ${
              change > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {change > 0 ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
            {change > 0 ? '+' : '−'}
            {Math.abs(change)}%
          </span>
        )}
      </p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        {change !== null ? (change === 0 ? `${compareLabel} — oʻzgarishsiz` : compareLabel) : 'Taqqoslash uchun maʼlumot yoʻq'}
      </p>
    </div>
  )
}

/**
 * Oʻzlashtirish: attendance as columns and the average mark as a line, on one 0-100% scale -- a
 * week by lesson days, a month by weeks, or a year by months. The figures above compare the whole
 * period with the one before it. Hovering a column shows what it is made of.
 */
export function ProgressChartCard({ overview, className = '' }: { overview: StudentOverview; className?: string }) {
  const [mode, setMode] = useState<ProgressMode>('month')
  const [start, setStart] = useState(() => currentPeriod('month'))
  const source = useMemo(() => sourceOfOverview(overview), [overview])
  const period = useMemo(() => progressPeriod(source, mode, start), [source, mode, start])
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)

  const buckets = period.buckets
  const n = buckets.length
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const slot = n ? plotW / n : 0
  const barW = Math.min(72, slot * 0.56)
  const cx = (i: number) => PAD.left + slot * (i + 0.5)
  const y = (v: number) => PAD.top + plotH - (v / 100) * plotH
  const bottom = PAD.top + plotH
  const hasData = buckets.some((b) => b.attendance !== null || b.marks !== null || b.excusedOnly)
  const markPoints = buckets.flatMap((b, i) => (b.marks !== null ? [[cx(i), y(b.marks), b.marks] as const] : []))

  function changeMode(next: ProgressMode) {
    setStart(switchMode(mode, next, start))
    setMode(next)
    setHover(null)
  }

  const hovered: ProgressBucket | null = hover !== null ? (buckets[hover] ?? null) : null
  const tipLeft = hover !== null ? Math.min(Math.max(cx(hover) - 95, 0), Math.max(0, width - 190)) : 0

  return (
    <Card className={`p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Oʻzlashtirish</h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {MODES.find((m) => m.key === mode)!.by} boʻyicha · davomat va oʻrtacha baho
          </p>
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200 dark:bg-slate-800/60 dark:ring-slate-700/60">
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => changeMode(m.key)}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
                mode === m.key
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setStart((s) => shiftPeriod(mode, s, -1))}
            aria-label="Oldingi"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-36 text-center text-base font-semibold text-slate-900 dark:text-slate-100">{period.title}</span>
          <button
            type="button"
            onClick={() => setStart((s) => shiftPeriod(mode, s, 1))}
            disabled={period.isLatest}
            aria-label="Keyingi"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-30 disabled:hover:bg-transparent dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-wrap gap-3">
          <StatBox
            label="Davomat"
            value={period.attendance}
            previous={period.previous.attendance}
            compareLabel={period.compareLabel}
            tone="attendance"
          />
          <StatBox
            label="Oʻrtacha baho"
            value={period.marks}
            previous={period.previous.marks}
            compareLabel={period.compareLabel}
            tone="marks"
          />
        </div>
      </div>

      <div ref={ref} className="relative mt-3" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} className="overflow-visible" onMouseLeave={() => setHover(null)}>
            {TICKS.map((t) => (
              <g key={t}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(t)}
                  y2={y(t)}
                  className="stroke-slate-100 dark:stroke-slate-800"
                  strokeDasharray={t === 0 ? undefined : '3 5'}
                />
                <text x={PAD.left - 12} y={y(t)} dy="0.35em" textAnchor="end" className="fill-slate-400 text-[11px] tabular-nums dark:fill-slate-500">
                  {t}%
                </text>
              </g>
            ))}

            {hover !== null && (
              <rect x={cx(hover) - slot / 2 + 4} y={PAD.top - 24} width={slot - 8} height={plotH + 24} rx={10} className="fill-slate-100/70 dark:fill-slate-800/40" />
            )}

            {/* Columns: attendance. */}
            {buckets.map((b, i) => {
              const x0 = cx(i) - barW / 2
              const missed = b.attendance === 0
              if (b.attendance === null && !b.excusedOnly) return null
              if (b.excusedOnly) {
                return (
                  <g key={b.key}>
                    <rect x={x0} y={bottom - 4} width={barW} height={4} rx={2} className="fill-slate-300 dark:fill-slate-600" />
                    <text x={cx(i)} y={bottom - 12} textAnchor="middle" className="fill-slate-400 text-[11px] font-semibold">
                      Sababli
                    </text>
                  </g>
                )
              }
              // A week's missed lesson fills the column in red; elsewhere 0% is a red stub.
              const top = missed ? (mode === 'week' ? y(100) : bottom - 4) : y(b.attendance!)
              const h = bottom - top
              const r = Math.min(6, h / 2)
              // The column's label sits just inside its top -- or lower, when the mark's label is right there.
              let labelY = h > 26 ? top + 17 : top - 8
              const markY = b.marks !== null ? y(b.marks) - 20 : null
              if (markY !== null && Math.abs(labelY - markY) < 22) labelY = markY + 40 <= bottom - 6 ? markY + 40 : markY - 22
              return (
                <g key={b.key}>
                  <path
                    d={`M${x0},${bottom} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${bottom} Z`}
                    className={missed ? 'fill-red-500/20 dark:fill-red-500/25' : 'fill-emerald-500/20 dark:fill-emerald-500/25'}
                  />
                  <line
                    x1={x0 + r}
                    x2={x0 + barW - r}
                    y1={top + 1}
                    y2={top + 1}
                    strokeWidth={2}
                    strokeLinecap="round"
                    className={missed ? 'stroke-red-500' : 'stroke-emerald-500 dark:stroke-emerald-400'}
                  />
                  <text
                    x={cx(i)}
                    y={labelY}
                    textAnchor="middle"
                    className={`text-[11px] font-semibold tabular-nums ${
                      missed ? 'fill-red-600 dark:fill-red-400' : 'fill-emerald-700 dark:fill-emerald-400'
                    }`}
                  >
                    {missed && mode === 'week' ? 'Kelmadi' : pct(b.attendance!)}
                  </text>
                </g>
              )
            })}

            {/* Line: the average mark, joined across columns without marks. */}
            {markPoints.length > 1 && (
              <path
                d={markPoints.map(([px, py], k) => `${k ? 'L' : 'M'}${px},${py}`).join(' ')}
                fill="none"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-brand-500 dark:stroke-brand-400"
              />
            )}
            {markPoints.map(([px, py, v]) => {
              const text = pct(v)
              const w = text.length * 7 + 10
              return (
                <g key={`m-${px}`}>
                  <rect x={px - w / 2} y={py - 29} width={w} height={18} rx={5} className="fill-white stroke-brand-200 dark:fill-slate-900 dark:stroke-slate-700" />
                  <text x={px} y={py - 16} textAnchor="middle" className="fill-slate-900 text-[11px] font-bold tabular-nums dark:fill-white">
                    {text}
                  </text>
                  <circle cx={px} cy={py} r={5} strokeWidth={2.5} className="fill-brand-500 stroke-white dark:fill-brand-400 dark:stroke-slate-900" />
                </g>
              )
            })}

            {buckets.map((b, i) => (
              <text
                key={`l-${b.key}`}
                x={cx(i)}
                y={HEIGHT - 10}
                textAnchor="middle"
                className={`text-[12px] ${hover === i ? 'fill-slate-900 font-semibold dark:fill-white' : 'fill-slate-500 dark:fill-slate-400'}`}
              >
                {b.label}
              </text>
            ))}

            {/* One invisible column per bucket catches the pointer. */}
            {buckets.map((b, i) => (
              <rect
                key={`hit-${b.key}`}
                x={cx(i) - slot / 2}
                y={PAD.top - 24}
                width={slot}
                height={plotH + 24}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
              />
            ))}
          </svg>
        )}

        {!hasData && (
          <p className="absolute inset-x-12 top-1/2 -translate-y-1/2 rounded-lg bg-white/80 py-3 text-center text-sm text-slate-400 dark:bg-slate-900/80 dark:text-slate-500">
            {n === 0 ? 'Bu haftada dars boʻlmagan' : 'Bu davrda davomat yoki baho yoʻq'}
          </p>
        )}

        {hovered && (hovered.attendance !== null || hovered.marks !== null || hovered.excusedOnly) && (
          <div
            className="pointer-events-none absolute z-10 w-[190px] rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
            style={{ left: tipLeft, top: PAD.top + 30 }}
          >
            <p className="mb-1.5 font-semibold text-slate-900 dark:text-slate-100">{hovered.title}</p>
            <p className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-emerald-500" /> Davomat
              </span>
              <span className="font-semibold tabular-nums">{hovered.attendance !== null ? pct(hovered.attendance) : '—'}</span>
            </p>
            <p className="mb-1 pl-3.5 text-[11px] text-slate-400">
              {hovered.lessonsCounted > 0
                ? `${hovered.lessonsAttended}/${hovered.lessonsCounted} darsga kelgan`
                : hovered.excusedOnly
                  ? 'Sababli qoldirgan'
                  : 'Davomat belgilanmagan'}
            </p>
            <p className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-brand-500" /> Oʻrtacha baho
              </span>
              <span className="font-semibold tabular-nums">{hovered.marks !== null ? pct(hovered.marks) : '—'}</span>
            </p>
            <p className="pl-3.5 text-[11px] text-slate-400">
              {hovered.marksCount > 0 ? `${hovered.marksCount} ta baho va test` : 'Baho yoʻq'}
            </p>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm bg-emerald-500/30 ring-1 ring-inset ring-emerald-500" /> Ustun — davomat
        </span>
        <span className="flex items-center gap-2">
          <span className="h-0.5 w-5 rounded-full bg-brand-500" /> Chiziq — oʻrtacha baho
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm bg-red-500/30 ring-1 ring-inset ring-red-500" /> Darsga kelmagan
        </span>
      </div>
    </Card>
  )
}
