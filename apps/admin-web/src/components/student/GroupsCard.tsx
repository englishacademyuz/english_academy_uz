import { Link } from 'react-router-dom'
import { ArrowRightLeft } from 'lucide-react'
import { enrollmentEndReasonLabel, formatDate } from '../../lib/format'
import { levelStyles } from '../../lib/levelColor'
import type { Enrollment } from '../../lib/types'
import { Button, Card, EmptyState } from '../ui'

/** A short code for the subject's badge: "Ingliz tili" → EN, else its first two letters. */
const SUBJECT_CODES: Array<[RegExp, string]> = [
  [/ingliz|english/i, 'EN'],
  [/rus/i, 'RU'],
  [/nemis|german/i, 'DE'],
  [/fransuz|french/i, 'FR'],
  [/arab/i, 'AR'],
  [/koreys|korean/i, 'KO'],
  [/turk/i, 'TR'],
  [/xitoy|chinese/i, 'ZH'],
  [/matem/i, 'MA'],
]
function subjectCode(name: string | undefined): string {
  if (!name) return '··'
  return SUBJECT_CODES.find(([re]) => re.test(name))?.[1] ?? name.replace(/[^\p{L}]/gu, '').slice(0, 2).toUpperCase()
}

/** "2 oy 19 kun" between two days. */
function durationLabel(from: string, to: string | null): string {
  const a = new Date(from)
  const b = to ? new Date(to) : new Date()
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
  let days = b.getDate() - a.getDate()
  if (days < 0) {
    months -= 1
    days += new Date(b.getFullYear(), b.getMonth(), 0).getDate()
  }
  if (months < 0) return '0 kun'
  const years = Math.floor(months / 12)
  months %= 12
  return [years && `${years} yil`, months && `${months} oy`, (days || (!years && !months)) && `${days} kun`].filter(Boolean).join(' ')
}

/** Every group the student has been in, the current ones first -- one wide row each. `onMove` offers moving a current one. */
export function GroupsCard({
  enrollments,
  onMove,
  className = '',
}: {
  enrollments: Enrollment[]
  onMove?: (enrollment: Enrollment) => void
  className?: string
}) {
  const active = enrollments.filter((e) => e.status === 'ACTIVE').length
  const sorted = [...enrollments].sort((a, b) => Number(b.status === 'ACTIVE') - Number(a.status === 'ACTIVE'))

  return (
    <Card className={`p-5 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Guruhlar va oʻqish tarixi</h2>
        {enrollments.length > 0 && (
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {active > 0 ? `${active} ta faol guruh` : 'Faol guruh yoʻq'}
          </span>
        )}
      </div>
      {enrollments.length === 0 ? (
        <EmptyState title="Hali biror guruhga qoʻshilmagan" />
      ) : (
        <ul className="flex flex-col gap-2">
          {sorted.map((enrollment) => {
            const group = enrollment.group
            const level = group?.level
            const course = level?.course
            const subject = course?.subject
            const styles = levelStyles(level?.color)
            const isActive = enrollment.status === 'ACTIVE'
            return (
              <li
                key={enrollment.id}
                className={`grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 rounded-xl px-4 py-3 ring-1 ring-inset md:grid-cols-[auto_minmax(0,1fr)_10rem_minmax(14rem,auto)_auto_auto] ${
                  isActive
                    ? 'bg-slate-50 ring-slate-200 dark:bg-slate-800/40 dark:ring-slate-700/60'
                    : 'ring-slate-100 opacity-75 dark:ring-slate-800'
                }`}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg text-sm font-bold" style={styles.soft}>
                  {subjectCode(subject?.name)}
                </span>
                <div className="min-w-0">
                  {group ? (
                    <Link to={`/groups/${group.id}`} className="block truncate font-semibold text-slate-900 hover:text-brand-600 dark:text-slate-100 dark:hover:text-brand-400">
                      {group.name}
                    </Link>
                  ) : (
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Guruh</p>
                  )}
                  <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                    {[subject?.name, course?.name, level?.name].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="hidden md:block">
                  <p className="text-xs text-slate-400 dark:text-slate-500">Oʻqituvchi</p>
                  <p className="truncate font-medium text-slate-800 dark:text-slate-200">{group?.teacher?.fullName ?? '—'}</p>
                </div>
                <div className="col-span-3 col-start-1 row-start-2 md:col-span-1 md:col-start-auto md:row-start-auto">
                  <p className="text-xs text-slate-400 dark:text-slate-500">Davr</p>
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {formatDate(enrollment.startDate)} – {enrollment.endDate ? formatDate(enrollment.endDate) : 'hozirgacha'}
                    <span className="font-normal text-slate-500 dark:text-slate-400"> · {durationLabel(enrollment.startDate, enrollment.endDate)}</span>
                  </p>
                </div>
                <span
                  className={`col-start-3 row-start-1 justify-self-end rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset md:col-start-auto md:row-start-auto ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/30'
                      : 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700'
                  }`}
                >
                  {isActive ? 'Faol' : ((enrollment.endReason && enrollmentEndReasonLabel[enrollment.endReason]) ?? 'Tugagan')}
                </span>
                {onMove && (
                  <span className="col-span-3 col-start-1 row-start-3 justify-self-start md:col-span-1 md:col-start-auto md:row-start-auto md:justify-self-end">
                    {isActive && (
                      <Button type="button" variant="secondary" size="sm" title="Boshqa guruhga oʻtkazish" onClick={() => onMove(enrollment)}>
                        <ArrowRightLeft className="h-3.5 w-3.5" /> Oʻtkazish
                      </Button>
                    )}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
