import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { currentAcademicYear, currentPeriod, progressPeriod, shiftPeriod, type ProgressBucket, type ProgressMode } from '../../lib/progress'
import { miniApi } from '../api'
import { GRADE, gradeOf, type Grade } from '../format'
import { GradeFace } from './art'
import { ErrorState, Loading } from './kit'

type Line = 'marks' | 'attendance'

const HEIGHT = 210
const PAD = { top: 26, right: 14, bottom: 40, left: 34 }

/** The grade bands painted behind the marks line, bottom to top. */
const BANDS: Array<{ grade: Grade; from: number; to: number }> = [
  { grade: 2, from: 0, to: 56 },
  { grade: 3, from: 56, to: 71 },
  { grade: 4, from: 71, to: 86 },
  { grade: 5, from: 86, to: 100 },
]

const MODES: Array<[ProgressMode, string]> = [
  ['week', 'Hafta'],
  ['month', 'Oy'],
  ['year', 'Yil'],
]

const BEFORE: Record<ProgressMode, string> = { week: 'oldingi haftadan', month: 'oldingi oydan', year: 'oldingi yildan' }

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
 * "Mening oʻsishim": two line charts the student switches between -- their marks (on coloured
 * grade bands, each point a grade) and how often they came to lessons -- over a week, a month or
 * the academic year. The arrows step back through earlier periods; each filter keeps its own.
 */
export function GrowthChart() {
  const history = useQuery({ queryKey: ['mini', 'progress-history'], queryFn: miniApi.progressHistory })
  const [line, setLine] = useState<Line>('marks')
  const [mode, setMode] = useState<ProgressMode>('month')
  const [starts, setStarts] = useState<Record<ProgressMode, number>>(() => ({
    week: currentPeriod('week'),
    month: currentPeriod('month'),
    year: currentAcademicYear(),
  }))
  const start = starts[mode]
  const onStart = (next: number) => setStarts((s) => ({ ...s, [mode]: next }))
  const period = useMemo(() => (history.data ? progressPeriod(history.data, mode, start) : null), [history.data, mode, start])

  return (
    <section className="flex flex-col gap-3 rounded-3xl border-2 border-tg-line bg-white p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="whitespace-nowrap font-tg-display text-xl font-semibold">Mening oʻsishim</span>
        <div className="flex shrink-0 gap-0.5 rounded-full bg-tg-sand p-1">
          {MODES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              onClick={() => setMode(key)}
              className={`min-h-8 rounded-full px-3 text-[13px] font-extrabold ${mode === key ? 'bg-tg-ink text-white' : 'text-tg-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-[16px] bg-tg-sand p-1" role="tablist">
        {(
          [
            ['marks', '⭐ Baholarim', 'bg-tg-blue'],
            ['attendance', '✅ Darsga kelish', 'bg-tg-leaf'],
          ] as const
        ).map(([key, label, on]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={line === key}
            onClick={() => setLine(key)}
            className={`min-h-11 rounded-[13px] text-[15px] font-extrabold transition-colors ${
              line === key ? `${on} text-white shadow-[0_2px_0_rgba(31,42,68,0.18)]` : 'text-tg-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {history.isLoading ? (
        <Loading />
      ) : history.error || !period ? (
        <ErrorState error={history.error} onRetry={() => history.refetch()} />
      ) : (
        <>
          <div className="flex items-center justify-between">
            <StepButton label="Oldingi" onClick={() => onStart(shiftPeriod(mode, start, -1))}>
              <ChevronLeft className="h-5 w-5" strokeWidth={2.6} />
            </StepButton>
            <span className="font-tg-display text-lg font-semibold">{period.title}</span>
            <StepButton label="Keyingi" disabled={period.isLatest} onClick={() => onStart(shiftPeriod(mode, start, 1))}>
              <ChevronRight className="h-5 w-5" strokeWidth={2.6} />
            </StepButton>
          </div>

          <Summary line={line} mode={mode} value={line === 'marks' ? period.marks : period.attendance} previous={period.previous[line]} buckets={period.buckets} />
          <Chart line={line} mode={mode} buckets={period.buckets} />
        </>
      )}
    </section>
  )
}

function StepButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-tg-sand text-tg-ink disabled:opacity-30"
    >
      {children}
    </button>
  )
}

/** The period in one line: the grade (or share of lessons) and how it compares with the period before. */
function Summary({
  line,
  mode,
  value,
  previous,
  buckets,
}: {
  line: Line
  mode: ProgressMode
  value: number | null
  previous: number | null
  buckets: ProgressBucket[]
}) {
  const change = value !== null && previous !== null ? Math.round(value - previous) : null
  const trend =
    change === null ? null : change >= 2 ? `${BEFORE[mode]} yaxshiroq 🎉` : change <= -2 ? `${BEFORE[mode]} pastroq — harakat qilamiz 💪` : `${BEFORE[mode]} oʻzgarmadi 👍`

  if (line === 'marks') {
    const grade = gradeOf(value)
    const count = buckets.reduce((sum, b) => sum + b.marksCount, 0)
    return (
      <div className="flex items-center gap-3 rounded-[18px] p-3" style={{ backgroundColor: grade ? GRADE[grade].light : '#F3ECDF' }}>
        <GradeFace grade={grade} size={48} />
        <div className="flex min-w-0 flex-col">
          <span className="font-tg-display text-[22px] font-semibold leading-tight" style={{ color: grade ? GRADE[grade].dark : '#5C6680' }}>
            {grade ? `Oʻrtacha ${grade} · ${GRADE[grade].word}` : 'Hali baho yoʻq'}
          </span>
          <span className="text-[13px] font-bold text-tg-body">{grade ? (trend ?? `${count} ta baho va test`) : 'Baho olsang, shu yerda koʻrinadi'}</span>
        </div>
      </div>
    )
  }

  const counted = buckets.reduce((sum, b) => sum + b.lessonsCounted, 0)
  const attended = buckets.reduce((sum, b) => sum + b.lessonsAttended, 0)
  const good = value !== null && value >= 90
  return (
    <div className={`flex items-center gap-3 rounded-[18px] p-3 ${value === null ? 'bg-tg-sand' : good ? 'bg-tg-leaf-soft' : 'bg-tg-peach'}`}>
      <span
        className={`flex h-12 min-w-12 items-center justify-center rounded-full px-1 font-tg-display text-lg font-bold text-white ${
          value === null ? 'bg-tg-faint' : good ? 'bg-tg-leaf' : 'bg-tg-orange'
        }`}
      >
        {value === null ? '–' : `${Math.round(value)}%`}
      </span>
      <div className="flex min-w-0 flex-col">
        <span className={`font-tg-display text-[22px] font-semibold leading-tight ${value === null ? 'text-tg-muted' : good ? 'text-tg-leaf-dark' : 'text-tg-rust'}`}>
          {counted ? `${counted} darsdan ${attended} tasiga keldim` : 'Davomat hali yoʻq'}
        </span>
        <span className="text-[13px] font-bold text-tg-body">{counted ? (trend ?? (good ? 'Barakalla!' : 'Har bir dars muhim')) : 'Darsga kelsang, shu yerda koʻrinadi'}</span>
      </div>
    </div>
  )
}

function Chart({ line, mode, buckets }: { line: Line; mode: ProgressMode; buckets: ProgressBucket[] }) {
  const [ref, width] = useWidth()
  const n = buckets.length
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const slot = n ? plotW / n : 0
  const cx = (i: number) => PAD.left + slot * (i + 0.5)
  // Marks: each grade gets a band of the same height (so "2", 0-55%, doesn't fill half the chart).
  const share = (v: number) => {
    if (line === 'attendance') return v / 100
    const k = BANDS.findIndex((b) => v < b.to || b.to === 100)
    const band = BANDS[k]
    return (k + Math.min(1, Math.max(0, (v - band.from) / (band.to - band.from)))) / BANDS.length
  }
  const y = (v: number) => PAD.top + plotH - share(v) * plotH
  const bottom = PAD.top + plotH

  const points = buckets.flatMap((b, i) => {
    const v = line === 'marks' ? b.marks : b.attendance
    return v === null ? [] : [{ i, x: cx(i), y: y(v), v, bucket: b }]
  })
  const path = points.map((p, k) => `${k ? 'L' : 'M'}${p.x},${p.y}`).join(' ')
  const color = line === 'marks' ? '#3B5BDB' : '#2F9E44'
  // Twelve months are tight on a phone: the dots shrink and only the labels of points show.
  const dense = n > 8

  return (
    <div ref={ref} className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} className="overflow-visible">
          {line === 'marks'
            ? BANDS.map((band) => (
                <g key={band.grade}>
                  <rect x={PAD.left} y={y(band.to)} width={plotW} height={y(band.from) - y(band.to)} fill={GRADE[band.grade].light} />
                  <text
                    x={PAD.left - 10}
                    y={(y(band.from) + y(band.to)) / 2}
                    dy="0.35em"
                    textAnchor="middle"
                    fill={GRADE[band.grade].dark}
                    className="font-tg-display text-[15px] font-bold"
                  >
                    {band.grade}
                  </text>
                </g>
              ))
            : [0, 50, 100].map((t) => (
                <g key={t}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="#EFE4D2" strokeWidth={t === 0 ? 2 : 1.5} strokeDasharray={t === 0 ? undefined : '4 5'} />
                  <text x={PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="fill-tg-faint text-[11px] font-bold">
                    {t}%
                  </text>
                </g>
              ))}

          {line === 'attendance' && points.length > 1 && (
            <path d={`${path} L${points.at(-1)!.x},${bottom} L${points[0].x},${bottom} Z`} fill="#2F9E44" opacity={0.12} />
          )}
          {points.length > 1 && <path d={path} fill="none" stroke={color} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />}

          {points.map((p) => {
            if (line === 'marks') {
              const grade = gradeOf(p.v)!
              const r = dense ? 9 : 13
              return (
                <g key={p.i}>
                  <circle cx={p.x} cy={p.y} r={r} fill={GRADE[grade].dark} stroke="#fff" strokeWidth={3} />
                  <text x={p.x} y={p.y} dy="0.36em" textAnchor="middle" fill="#fff" className={`font-tg-display font-bold ${dense ? 'text-[11px]' : 'text-[14px]'}`}>
                    {grade}
                  </text>
                </g>
              )
            }
            const missed = p.v === 0
            // A week's lesson is either came or didn't: a tick or a cross; longer periods show the share.
            const label = mode === 'week' ? (missed ? '✕' : '✓') : `${Math.round(p.v)}%`
            return (
              <g key={p.i}>
                <circle cx={p.x} cy={p.y} r={dense ? 5 : 7} fill={missed ? '#B42318' : '#2F9E44'} stroke="#fff" strokeWidth={3} />
                <text
                  x={p.x}
                  y={p.y - (dense ? 11 : 14)}
                  textAnchor="middle"
                  fill={missed ? '#B42318' : '#1B6B2C'}
                  className={`font-extrabold ${dense ? 'text-[9px]' : 'text-[12px]'}`}
                >
                  {label}
                </text>
              </g>
            )
          })}

          {buckets.map((b, i) => {
            // "Du, 8 dek" → the weekday above its date.
            const [top, sub] = mode === 'week' ? b.label.split(', ') : [b.label, undefined]
            return (
              <text key={b.key} x={cx(i)} y={bottom + 18} textAnchor="middle" className="fill-tg-muted text-[11px] font-bold">
                {top}
                {sub && (
                  <tspan x={cx(i)} dy={14} className="fill-tg-faint text-[10px]">
                    {sub}
                  </tspan>
                )}
              </text>
            )
          })}
        </svg>
      )}

      {points.length === 0 && (
        <p className="absolute inset-x-8 top-[40%] -translate-y-1/2 rounded-2xl bg-white/90 px-3 py-2.5 text-center text-sm font-extrabold text-tg-muted">
          {n === 0 ? 'Bu davrda dars boʻlmagan' : line === 'marks' ? 'Bu davrda baho yoʻq' : 'Bu davrda davomat yoʻq'}
        </p>
      )}
    </div>
  )
}
