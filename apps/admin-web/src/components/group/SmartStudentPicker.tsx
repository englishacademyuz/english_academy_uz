import { Check, Lock, UserCheck, Users } from 'lucide-react'

export type PickableStudent = { id: string; firstName: string; lastName: string }

/**
 * "Kimlarga": a SMART game goes to the whole group, or only to the students ticked -- a group
 * mixing levels can give its stronger students harder words. Null means the whole group.
 * `locked` students (they have already played) stay ticked.
 */
export function SmartStudentPicker({
  students,
  value,
  onChange,
  locked,
}: {
  students: PickableStudent[]
  value: string[] | null
  onChange: (next: string[] | null) => void
  locked?: Set<string>
}) {
  const picked = value !== null
  const chosen = new Set(value ?? [])
  const lockedIds = [...(locked ?? [])]

  const toggle = (id: string) => {
    if (locked?.has(id)) return
    onChange(chosen.has(id) ? [...chosen].filter((x) => x !== id) : [...chosen, id])
  }

  const modeButton = (active: boolean) =>
    `flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium ${
      active
        ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/10 dark:text-brand-300'
        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
    }`

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Kimlarga</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kimlarga">
        <button type="button" role="radio" aria-checked={!picked} onClick={() => onChange(null)} className={modeButton(!picked)}>
          <Users className="h-4 w-4" /> Butun guruh
          <span className="text-xs font-normal opacity-70">({students.length})</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={picked}
          onClick={() => !picked && onChange(lockedIds)}
          className={modeButton(picked)}
        >
          <UserCheck className="h-4 w-4" /> Tanlangan oʻquvchilar
        </button>
      </div>

      {picked ? (
        <div className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                {chosen.size} / {students.length}
              </span>{' '}
              tanlandi
            </span>
            <div className="flex gap-3 text-xs font-medium">
              <button type="button" onClick={() => onChange(students.map((s) => s.id))} className="text-brand-600 hover:underline dark:text-brand-400">
                Hammasini belgilash
              </button>
              <button type="button" onClick={() => onChange(lockedIds)} className="text-slate-500 hover:underline dark:text-slate-400">
                Tozalash
              </button>
            </div>
          </div>
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {students.map((s) => {
              const on = chosen.has(s.id)
              const isLocked = locked?.has(s.id) ?? false
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-disabled={isLocked}
                    title={isLocked ? 'Bu oʻquvchi oʻynab boʻlgan — olib tashlab boʻlmaydi' : undefined}
                    onClick={() => toggle(s.id)}
                    className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm ${
                      on ? 'bg-brand-50 text-slate-900 dark:bg-brand-500/10 dark:text-slate-100' : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                    } ${isLocked ? 'cursor-not-allowed' : ''}`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        on ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {on && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                    <span className="truncate">
                      {s.firstName} {s.lastName}
                    </span>
                    {isLocked && <Lock className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-400" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Guruhdagi hamma oʻquvchi oʻynaydi — keyin qoʻshilgan oʻquvchilar ham.
        </p>
      )}
    </div>
  )
}
