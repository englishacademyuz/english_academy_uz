import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, ShieldCheck, Users } from 'lucide-react'
import { enrollments as enrollmentsApi, groups as groupsApi } from '../../lib/api'
import { formatDate, formatScheduleDays, todayInputValue } from '../../lib/format'
import { levelStyles } from '../../lib/levelColor'
import { notifyError, notifySuccess } from '../../lib/toast'
import type { Enrollment, Student } from '../../lib/types'
import { Button, Field, Input, Modal, Spinner } from '../ui'

/**
 * Moves a student from one group to another. Nothing of theirs is lost: the old group stays in
 * their history, and payments, points, attendance and marks stay theirs -- this month's points
 * count in the new group's ranking.
 */
export function MoveGroupModal({ student, enrollment, onClose }: { student: Student; enrollment: Enrollment; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [groupId, setGroupId] = useState('')
  const [changeDate, setChangeDate] = useState(todayInputValue)
  const from = enrollment.group

  const groupsQuery = useQuery({ queryKey: ['groups'], queryFn: groupsApi.list })
  // Groups of the same subject first: that is the usual move (another level or time).
  const subjectId = enrollment.subjectId
  const groups = (groupsQuery.data ?? [])
    .filter((g) => g.id !== enrollment.groupId)
    .sort((a, b) => Number(b.level?.course?.subjectId === subjectId) - Number(a.level?.course?.subjectId === subjectId))

  const moveMutation = useMutation({
    mutationFn: () => enrollmentsApi.changeGroup(enrollment.id, groupId, changeDate),
    onSuccess: () => {
      notifySuccess('Oʻquvchi yangi guruhga oʻtkazildi')
      for (const key of [['students'], ['student-overview', student.id], ['groups'], ['group', groupId], ['group', enrollment.groupId]]) {
        queryClient.invalidateQueries({ queryKey: key })
      }
      onClose()
    },
    onError: (err) => notifyError(err, 'Oʻquvchini oʻtkazib boʻlmadi'),
  })

  const target = groups.find((g) => g.id === groupId)
  const tooEarly = changeDate < enrollment.startDate.slice(0, 10)

  return (
    <Modal title={`${student.firstName} ${student.lastName} — boshqa guruhga oʻtkazish`} onClose={onClose} size="lg">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (groupId && !tooEarly) moveMutation.mutate()
        }}
        className="space-y-4"
      >
        <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60">
          <span className="truncate font-semibold text-slate-900 dark:text-slate-100">{from?.name ?? 'Hozirgi guruh'}</span>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
          <span className={`truncate font-semibold ${target ? 'text-brand-700 dark:text-brand-300' : 'text-slate-400'}`}>{target?.name ?? 'Yangi guruh'}</span>
        </div>

        {groupsQuery.isLoading ? (
          <Spinner />
        ) : groups.length === 0 ? (
          <p className="text-sm text-slate-400 dark:text-slate-500">Oʻtkazish uchun boshqa guruh yoʻq.</p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Yangi guruhni tanlang</p>
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {groups.map((g) => {
                const styles = levelStyles(g.level?.color)
                const selected = g.id === groupId
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => setGroupId(g.id)}
                      className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        selected
                          ? 'border-brand-500 bg-brand-50 dark:border-brand-400 dark:bg-brand-500/10'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="h-8 w-1 shrink-0 rounded-full" style={styles.fill} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {g.name}
                          {g.level && (
                            <span className="ml-2 rounded-full px-1.5 py-0.5 text-[11px] font-semibold" style={styles.soft}>
                              {g.level.name}
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                          {formatScheduleDays(g.scheduleDays)} · {g.scheduleTime}
                          {g.teacher?.fullName ? ` · ${g.teacher.fullName}` : ''}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs tabular-nums text-slate-400">
                        <Users className="h-3.5 w-3.5" /> {g.enrollments?.length ?? 0}
                      </span>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          selected ? 'bg-brand-600 text-white' : 'ring-1 ring-inset ring-slate-300 dark:ring-slate-600'
                        }`}
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <Field label="Oʻtish sanasi">
          <Input type="date" value={changeDate} onChange={(e) => setChangeDate(e.target.value)} required />
        </Field>
        {tooEarly && (
          <p className="-mt-2 text-xs text-red-600 dark:text-red-400">
            Sana {formatDate(enrollment.startDate)} dan — hozirgi guruhga qoʻshilgan kundan — oldin boʻlolmaydi.
          </p>
        )}

        <div className="flex gap-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <ul className="space-y-0.5">
            <li>Toʻlovlar, qarz va ballar saqlanadi.</li>
            <li>Davomat, baholar va testlar tarixda qoladi.</li>
            <li>Shu oy toʻplagan ballari yangi guruh reytingida hisoblanadi.</li>
            <li>Eski guruh «Guruhlar va oʻqish tarixi»da koʻrinib turadi.</li>
          </ul>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button type="submit" loading={moveMutation.isPending} disabled={!groupId || tooEarly}>
            Oʻtkazish
          </Button>
        </div>
      </form>
    </Modal>
  )
}
