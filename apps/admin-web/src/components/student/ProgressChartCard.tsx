import { useEffect, useMemo, useRef, useState } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { monthlyProgress, type ProgressMonth } from '../../lib/progress'
import { UZ_MONTHS } from '../../lib/format'
import type { StudentOverview } from '../../lib/types'
import { Card } from '../ui'

type SeriesKey = 'attendance' | 'marks'

const SERIES: Array<{ key: SeriesKey; label: string; line: string; area: string; dot: string; swatch: string }> = [
  {
    key: 'attendance',
    label: 'Davomat',
    line: 'stroke-emerald-500',
    area: 'fill-emerald-500/10',
    dot: 'fill-emerald-500',
    swatch: 'bg-emerald-500',
  },
  {
    key: 'marks',
    label: 'Baholar',
    line: 'stroke-brand-500',
    area: 'fill-brand-500/10',
    dot: 'fill-brand-500',
    swatch: 'bg-brand-500',
  },
]

const HEIGHT = 220
const PAD = { top: 14, right: 16, bottom: 28, left: 40 }
const TICKS = [0, 25, 50, 75, 100]

// Iyun and iyul share their first three letters, so the axis uses its own short names.
const SHORT_MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek']
const shortMonth = (m: ProgressMonth) => SHORT_MONTHS[m.month - 1]
const pct = (v: number) => `${Math.round(v)}%`

/** The latest month with a value, and how it moved from the month with a value before it. */
function latestOf(months: ProgressMonth[], key: SeriesKey): { value: number; change: number | null } | null {
  const values = months.map((m) => m[key]).filter((v): v is number => v !== null)
  if (values.length === 0) return null
  const value = values[values.length - 1]
  return { value, change: values.length > 1 ? value - values[values.length - 2] : null }
}

/** The card's width, followed as the page resizes, so the chart is drawn at its real size (crisp text, no stretching). */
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

/**
 * Oʻzlashtirish: the student's attendance and marks month by month, as two lines on one 0-100%
 * scale -- so a teacher sees at a glance whether they rise or fall together. Hovering a month
 * shows what it is made of. Months with nothing to count leave a gap rather than a fake 0%.
 */
export function ProgressChartCard({ overview }: { overview: StudentOverview }) {
  const months = useMemo(() => monthlyProgress(overview), [overview])
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const hasData = months.some((m) => m.attendance !== null || m.marks !== null)

  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const step = months.length > 1 ? plotW / (months.length - 1) : 0
  const x = (i: number) => PAD.left + (months.length > 1 ? i * step : plotW / 2)
  const y = (v: number) => PAD.top + plotH - (v / 100) * plotH

  /** The line, split wherever a month has no value; a month standing alone is drawn as a dot only. */
  function segments(key: SeriesKey): Array<Array<[number, number]>> {
    const out: Array<Array<[number, number]>> = []
    let run: Array<[number, number]> = []
    months.forEach((m, i) => {
      const v = m[key]
      if (v === null) {
        if (run.length) out.push(run)
        run = []
      } else run.push([x(i), y(v)])
    })
    if (run.length) out.push(run)
    return out
  }

  const hovered = hover !== null ? months[hover] : null
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover) - 90, 0), Math.max(0, width - 180)) : 0

  return (
    <Card className="p-5 lg:col-span-2">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Oʻzlashtirish</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Oyma-oy davomat va baholar</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {SERIES.map((s) => {
            const latest = latestOf(months, s.key)
            return (
              <div key={s.key} className="flex items-center gap-2">
                <span className={`h-1 w-5 rounded-full ${s.swatch}`} />
                <span className="text-xs text-slate-500 dark:text-slate-400">{s.label}</span>
                <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {latest ? pct(latest.value) : '—'}
                </span>
                {latest?.change != null && Math.round(latest.change) !== 0 && (
                  <span
                    title="Oldingi oyga nisbatan"
                    className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
                      latest.change > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {latest.change > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                    {Math.abs(Math.round(latest.change))}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div ref={ref} className="relative" style={{ height: HEIGHT }}>
        {!hasData ? (
          <p className="flex h-full items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-400 dark:bg-slate-800/40 dark:text-slate-500">
            Hali davomat yoki baho yoʻq — darslar oʻtgach shu yerda chiziq paydo boʻladi.
          </p>
        ) : (
          width > 0 && (
            <svg width={width} height={HEIGHT} className="overflow-visible" onMouseLeave={() => setHover(null)}>
              {TICKS.map((t) => (
                <g key={t}>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={y(t)}
                    y2={y(t)}
                    className="stroke-slate-100 dark:stroke-slate-800"
                    strokeDasharray={t === 0 ? undefined : '3 4'}
                  />
                  <text x={PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums dark:fill-slate-500">
                    {t}%
                  </text>
                </g>
              ))}

              {months.map((m, i) => (
                <text
                  key={`${m.year}-${m.month}`}
                  x={x(i)}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  className={`text-[10px] ${hover === i ? 'fill-slate-700 font-semibold dark:fill-slate-200' : 'fill-slate-400 dark:fill-slate-500'}`}
                >
                  {shortMonth(m)}
                  {(m.month === 1 || i === 0) && ` ${String(m.year).slice(2)}`}
                </text>
              ))}

              {hover !== null && (
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} className="stroke-slate-300 dark:stroke-slate-600" strokeDasharray="3 3" />
              )}

              {SERIES.map((s) =>
                segments(s.key).map((run, r) => (
                  <g key={`${s.key}-${r}`}>
                    {run.length > 1 && (
                      <>
                        <path
                          d={`M${run[0][0]},${PAD.top + plotH} ${run.map(([px, py]) => `L${px},${py}`).join(' ')} L${run[run.length - 1][0]},${PAD.top + plotH} Z`}
                          className={s.area}
                        />
                        <path
                          d={run.map(([px, py], k) => `${k ? 'L' : 'M'}${px},${py}`).join(' ')}
                          fill="none"
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className={s.line}
                        />
                      </>
                    )}
                  </g>
                )),
              )}

              {SERIES.map((s) =>
                months.map((m, i) => {
                  const v = m[s.key]
                  if (v === null) return null
                  const active = hover === i
                  return (
                    <circle
                      key={`${s.key}-${i}`}
                      cx={x(i)}
                      cy={y(v)}
                      r={active ? 5 : 3.5}
                      strokeWidth={2}
                      className={`${s.dot} stroke-white transition-all dark:stroke-slate-900`}
                    />
                  )
                }),
              )}

              {/* One invisible column per month catches the pointer. */}
              {months.map((m, i) => (
                <rect
                  key={`hit-${m.year}-${m.month}`}
                  x={x(i) - (step || plotW) / 2}
                  y={PAD.top}
                  width={step || plotW}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
              ))}
            </svg>
          )
        )}

        {hovered && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-[180px] rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
            style={{ left: tipLeft }}
          >
            <p className="mb-1.5 font-semibold capitalize text-slate-900 dark:text-slate-100">
              {UZ_MONTHS[hovered.month - 1]} {hovered.year}
            </p>
            <p className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Davomat
              </span>
              <span className="font-semibold tabular-nums">{hovered.attendance !== null ? pct(hovered.attendance) : '—'}</span>
            </p>
            <p className="mb-1 pl-3.5 text-[11px] text-slate-400">
              {hovered.lessonsCounted > 0 ? `${hovered.lessonsAttended}/${hovered.lessonsCounted} dars` : 'Dars yoʻq'}
            </p>
            <p className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-brand-500" /> Baholar
              </span>
              <span className="font-semibold tabular-nums">{hovered.marks !== null ? pct(hovered.marks) : '—'}</span>
            </p>
            <p className="pl-3.5 text-[11px] text-slate-400">
              {hovered.marksCount > 0 ? `${hovered.marksCount} ta baho va test` : 'Baho yoʻq'}
            </p>
          </div>
        )}
      </div>
    </Card>
  )
}
