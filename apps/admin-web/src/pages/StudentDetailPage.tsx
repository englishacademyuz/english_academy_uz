import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { KeyRound, MessageCircle, Pencil, Trash2 } from 'lucide-react'
import { students as studentsApi } from '../lib/api'
import { ageFrom } from '../lib/format'
import { notifyError, notifySuccess } from '../lib/toast'
import type { Enrollment, StudentStatus } from '../lib/types'
import { useAuth } from '../lib/auth'
import { useChat } from '../lib/chat'
import { Button, Card, ErrorBanner, PageHeader, Spinner } from '../components/ui'
import { GroupsCard } from '../components/student/GroupsCard'
import { MoveGroupModal } from '../components/student/MoveGroupModal'
import { DiaryCard } from '../components/student/DiaryCard'
import { PointsCard } from '../components/student/PointsCard'
import { PaymentsCard } from '../components/student/PaymentsCard'
import { PaymentReminderButton } from '../components/shared/PaymentReminderButton'
import { StudentFormModal } from '../components/student/StudentFormModal'
import { DeleteStudentModal } from '../components/student/DeleteStudentModal'
import { StudentStatusMenu } from '../components/student/StudentStatusMenu'
import { ProgressChartCard } from '../components/student/ProgressChartCard'

/** A round icon button; its name shows on hover and is read out by screen readers. */
function IconAction({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors ${
        danger
          ? 'border-red-200 bg-white text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40'
          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
      }`}
    >
      {children}
    </button>
  )
}

export function StudentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { actor } = useAuth()
  const chat = useChat()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [code, setCode] = useState<string | null>(null)
  const [showEdit, setShowEdit] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [moving, setMoving] = useState<Enrollment | null>(null)

  const overviewQuery = useQuery({
    queryKey: ['student-overview', id],
    queryFn: () => studentsApi.overview(id!),
    enabled: !!id,
  })

  const statusMutation = useMutation({
    mutationFn: (status: StudentStatus) => studentsApi.update(id!, { status }),
    onSuccess: () => {
      notifySuccess('Holat yangilandi')
      queryClient.invalidateQueries({ queryKey: ['student-overview', id] })
    },
    onError: (err) => notifyError(err, 'Holatni yangilab boʻlmadi'),
  })

  const linkingCodeMutation = useMutation({
    mutationFn: () => studentsApi.issueLinkingCode(id!),
    onSuccess: (result) => {
      setCode(result.code)
      notifySuccess('Kod yaratildi')
    },
    onError: (err) => notifyError(err, 'Kod berib boʻlmadi'),
  })

  if (overviewQuery.isLoading) return <Spinner />
  if (overviewQuery.isError || !overviewQuery.data) return <ErrorBanner message="Oʻquvchi topilmadi" />

  const overview = overviewQuery.data
  const { student } = overview
  const activeEnrollments = overview.enrollments.filter((e) => e.status === 'ACTIVE')
  const age = ageFrom(student.dob)
  const isAdmin = actor?.role === 'ADMIN'

  return (
    <div>
      <PageHeader
        title={`${student.firstName} ${student.lastName}`}
        description={[age !== null ? `${age} yosh` : null, student.phone].filter(Boolean).join(' · ')}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
            {overview.payments.reminder && (
              <PaymentReminderButton studentId={student.id} reminder={overview.payments.reminder} />
            )}
            <StudentStatusMenu
              status={student.status}
              onChange={(status) => statusMutation.mutate(status)}
              pending={statusMutation.isPending}
              readOnly={!isAdmin}
            />
            {/* A teacher may only write to families of their own students -- the chat says so otherwise. */}
            <IconAction label="Xabar yozish" onClick={() => chat.open(student.id)}>
              <MessageCircle className="h-[18px] w-[18px]" />
            </IconAction>
            {isAdmin && (
              <IconAction label="Tahrirlash" onClick={() => setShowEdit(true)}>
                <Pencil className="h-[18px] w-[18px]" />
              </IconAction>
            )}
            {isAdmin && (
              <IconAction label="Oʻquvchini oʻchirish" onClick={() => setShowDelete(true)} danger>
                <Trash2 className="h-[18px] w-[18px]" />
              </IconAction>
            )}
          </div>
        }
      />

      <GroupsCard enrollments={overview.enrollments} onMove={isAdmin ? setMoving : undefined} className="mb-6" />
      {moving && <MoveGroupModal student={student} enrollment={moving} onClose={() => setMoving(null)} />}

      {/* Reyting beside the progress chart; its list scrolls to the chart's height. */}
      <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(20rem,1fr)_minmax(0,2.7fr)]">
        <PointsCard
          studentId={student.id}
          total={overview.points.total}
          recent={overview.points.recent}
          activeEnrollments={activeEnrollments}
          actor={actor}
        />
        <ProgressChartCard overview={overview} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <DiaryCard overview={overview} />

        <PaymentsCard
          student={student}
          payments={overview.payments.list}
          reminder={overview.payments.reminder}
          enrollment={activeEnrollments[0]}
        />

        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Telegram kirish huquqi</h2>
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Oʻquvchi Telegram botga shu kod bilan kiradi. Kod 24 soat amal qiladi. Ulangan hisoblar: <span className="font-medium text-slate-700 dark:text-slate-300">{overview.telegramLinkCount}</span>
          </p>
          <Button variant="secondary" onClick={() => linkingCodeMutation.mutate()} loading={linkingCodeMutation.isPending}>
            <KeyRound className="h-4 w-4" /> Kod berish
          </Button>
          {code && (
            <div className="mt-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 p-4 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ushbu kodni oʻquvchiga bering</p>
              <p className="mt-1 font-mono text-2xl font-semibold tracking-widest text-slate-900 dark:text-slate-100">{code}</p>
            </div>
          )}
        </Card>
      </div>

      {showEdit && (
        <StudentFormModal
          student={student}
          onClose={() => setShowEdit(false)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['student-overview', id] })
            queryClient.invalidateQueries({ queryKey: ['students'] })
            setShowEdit(false)
          }}
        />
      )}
      {showDelete && (
        <DeleteStudentModal student={student} onClose={() => setShowDelete(false)} onDeleted={() => navigate('/students')} />
      )}
    </div>
  )
}
