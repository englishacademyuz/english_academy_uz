import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, GraduationCap, Loader2, LogOut, Moon, PauseCircle, Zap, type LucideIcon } from 'lucide-react'
import { studentStatusLabel } from '../../lib/format'
import type { StudentStatus } from '../../lib/types'

const STATUS_LOOK: Record<StudentStatus, { icon: LucideIcon; hint: string; pill: string; dot: string }> = {
  ACTIVE: {
    icon: Zap,
    hint: 'Darslarga qatnashmoqda',
    pill: 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30',
    dot: 'bg-emerald-500',
  },
  PAUSED: {
    icon: PauseCircle,
    hint: 'Vaqtincha toʻxtatgan',
    pill: 'bg-amber-50 text-amber-700 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
    dot: 'bg-amber-500',
  },
  INACTIVE: {
    icon: Moon,
    hint: 'Hozir qatnashmayapti',
    pill: 'bg-slate-100 text-slate-600 ring-slate-200 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    dot: 'bg-slate-400',
  },
  COMPLETED: {
    icon: GraduationCap,
    hint: 'Kursni tugatgan',
    pill: 'bg-sky-50 text-sky-700 ring-sky-200 hover:bg-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/30',
    dot: 'bg-sky-500',
  },
  LEFT: {
    icon: LogOut,
    hint: 'Markazdan ketgan',
    pill: 'bg-red-50 text-red-700 ring-red-200 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30',
    dot: 'bg-red-500',
  },
}

const STATUSES = Object.keys(STATUS_LOOK) as StudentStatus[]

/** The student's status as a coloured pill; an admin clicks it to pick another from a small menu. */
export function StudentStatusMenu({
  status,
  onChange,
  pending = false,
  readOnly = false,
}: {
  status: StudentStatus
  onChange: (status: StudentStatus) => void
  pending?: boolean
  readOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const look = STATUS_LOOK[status]
  const Icon = look.icon

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        disabled={readOnly || pending}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Holat"
        className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full pl-2.5 pr-3 text-sm font-semibold ring-1 ring-inset transition-colors disabled:cursor-default ${look.pill}`}
      >
        <span className="relative flex h-2.5 w-2.5">
          {status === 'ACTIVE' && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${look.dot}`} />}
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${look.dot}`} />
        </span>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
        {studentStatusLabel[status]}
        {!readOnly && <ChevronDown className={`h-4 w-4 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {STATUSES.map((s) => {
            const l = STATUS_LOOK[s]
            const ItemIcon = l.icon
            const current = s === status
            return (
              <button
                key={s}
                role="menuitemradio"
                aria-checked={current}
                onClick={() => {
                  setOpen(false)
                  if (!current) onChange(s)
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 ${
                  current ? 'bg-slate-50 dark:bg-slate-800' : ''
                }`}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${l.pill}`}>
                  <ItemIcon className="h-4 w-4" />
                </span>
                <span className="min-w-0 grow">
                  <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{studentStatusLabel[s]}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{l.hint}</span>
                </span>
                {current && <Check className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
