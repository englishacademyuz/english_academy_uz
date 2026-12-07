import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { SMART_SECONDS, SMART_SECONDS_MAX, SMART_SECONDS_MIN, isSmartSeconds, smartTrackFor } from '@tashkurgan/shared'
import { Check, ChevronDown, ChevronRight, ClipboardPaste, Pencil, Plus, Send, Sparkles, Square, Trash2, UserCheck, Users } from 'lucide-react'
import { smartGames as smartApi } from '../../lib/api'
import { formatDate } from '../../lib/format'
import type { ParsedQuizQuestion } from '../../lib/quizText'
import { notifyError, notifySuccess } from '../../lib/toast'
import type { Group, QuizQuestionInput, SmartGameDetail, SmartGameInput, SmartGameKind, SmartGameSummary, SmartWord } from '../../lib/types'
import { Badge, Button, Card, EmptyState, Field, Input, Spinner } from '../ui'
import { QuestionsEditor, blankQuestion, mergeImported, questionsProblem, withoutBlankOptions } from './QuestionsEditor'
import { QuizImportModal, QuizPromptModal } from './QuizTextModals'
import { WordsImportModal, WordsPromptModal } from './SmartWordsModals'
import { SmartStudentPicker, type PickableStudent } from './SmartStudentPicker'

/**
 * SMART: Kahoot-style games. The teacher builds one -- from a word list or as a test -- and sends it
 * to the group; each student plays it once in the Mini App, whenever the family's phone is free,
 * until the deadline. Faster right answers score more; the points join the group's ranking.
 */

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const MIN_WORDS = 4

const KIND_LABEL: Record<SmartGameKind, string> = { VOCABULARY: 'Soʻz oʻyini', TEST: 'Test oʻyini' }

const pad = (n: number) => String(n).padStart(2, '0')

/** `datetime-local` value in the browser's local time. */
function toDateTimeLocal(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Most children play on a parent's phone in the evening -- so a game stays open until the third evening. */
function defaultDeadline(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 21, 0)
}

function formatDateTime(value: string) {
  const date = new Date(value)
  return `${formatDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** The group's students now, by name -- who a game can be given to. */
function activeStudents(group: Group): PickableStudent[] {
  const byId = new Map<string, PickableStudent>()
  for (const e of group.enrollments ?? []) {
    if (e.status === 'ACTIVE' && e.student) byId.set(e.student.id, { id: e.student.id, firstName: e.student.firstName, lastName: e.student.lastName })
  }
  return [...byId.values()].sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`))
}

const shortName = (s: PickableStudent) => `${s.firstName} ${s.lastName.charAt(0)}.`

function StatusBadge({ game }: { game: Pick<SmartGameSummary, 'status' | 'isOpen' | 'deadline'> }) {
  if (game.status === 'DRAFT') return <Badge>Qoralama</Badge>
  if (game.isOpen) return <Badge tone="green">Ochiq · {formatDateTime(game.deadline!)} gacha</Badge>
  return <Badge tone="amber">Yopilgan</Badge>
}

export function SmartTab({ group }: { group: Group }) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ game?: SmartGameDetail } | null>(null)
  const gamesQuery = useQuery({ queryKey: ['group-smart-games', group.id], queryFn: () => smartApi.listForGroup(group.id) })
  const students = activeStudents(group)

  if (editing) {
    return <SmartEditor groupId={group.id} level={group.level?.name} students={students} game={editing.game} onDone={() => setEditing(null)} />
  }

  const activeCount = students.length

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">SMART oʻyinlar</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kahoot uslubidagi oʻyin: oʻquvchilar telefonda, muddat tugaguncha bir marta oʻynaydi. Tez va toʻgʻri javob koʻproq ball beradi.
          </p>
        </div>
        <Button onClick={() => setEditing({})}>
          <Plus className="h-4 w-4" /> Yangi oʻyin
        </Button>
      </div>

      {gamesQuery.isLoading ? (
        <Spinner />
      ) : gamesQuery.data?.length === 0 ? (
        <EmptyState title="Hali oʻyinlar yoʻq" description="Soʻzlar roʻyxati yoki test savollaridan birinchi oʻyinni yarating." />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {gamesQuery.data?.map((game) => {
            const expanded = expandedId === game.id
            return (
              <li key={game.id}>
                <button
                  onClick={() => setExpandedId(expanded ? null : game.id)}
                  className="flex w-full items-center justify-between gap-4 py-3 text-left"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">🎮 {game.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge game={game} />
                      <Badge tone="brand">{KIND_LABEL[game.kind]}</Badge>
                      <Badge>{game.questionCount} ta savol · {game.secondsPerQuestion} s</Badge>
                      <Badge tone="gold">{game.maxPoints} ball</Badge>
                      {game.studentCount !== null && (
                        <Badge>
                          <UserCheck className="h-3 w-3" /> {game.studentCount} oʻquvchi uchun
                        </Badge>
                      )}
                      {game.status === 'SENT' && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Oʻynadi: {game.playedCount}/{game.studentCount ?? activeCount}
                        </span>
                      )}
                    </div>
                  </div>
                  {expanded ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                  )}
                </button>
                {expanded && (
                  <div className="pb-4">
                    <SmartDetailPanel
                      groupId={group.id}
                      students={students}
                      gameId={game.id}
                      onEdit={(detail) => setEditing({ game: detail })}
                      onDeleted={() => setExpandedId(null)}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function SmartDetailPanel({
  groupId,
  students,
  gameId,
  onEdit,
  onDeleted,
}: {
  groupId: string
  students: PickableStudent[]
  gameId: string
  onEdit: (game: SmartGameDetail) => void
  onDeleted: () => void
}) {
  const queryClient = useQueryClient()
  const [deadline, setDeadline] = useState(() => toDateTimeLocal(defaultDeadline()))
  const gameQuery = useQuery({
    queryKey: ['smart-game', gameId],
    queryFn: () => smartApi.get(gameId),
    // Results fill in while the game is open.
    refetchInterval: (query) => (query.state.data?.isOpen ? 15_000 : false),
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['smart-game', gameId] })
    queryClient.invalidateQueries({ queryKey: ['group-smart-games', groupId] })
  }

  const sendMutation = useMutation({
    mutationFn: () => smartApi.send(gameId, new Date(deadline).toISOString()),
    onSuccess: (result) => {
      notifySuccess(`Oʻyin yuborildi (${result.notifiedChats} ta Telegram hisob)`)
      refresh()
    },
    onError: (err) => notifyError(err, 'Oʻyinni yuborib boʻlmadi'),
  })
  const closeMutation = useMutation({
    mutationFn: () => smartApi.close(gameId),
    onSuccess: () => {
      notifySuccess('Oʻyin yopildi')
      refresh()
    },
    onError: (err) => notifyError(err, 'Oʻyinni yopib boʻlmadi'),
  })
  // Changing who a sent game is for -- undefined while not editing (null is "the whole group").
  const [pick, setPick] = useState<string[] | null | undefined>(undefined)
  const studentsMutation = useMutation({
    mutationFn: (studentIds: string[] | null) => smartApi.setStudents(gameId, studentIds),
    onSuccess: () => {
      notifySuccess('Oʻquvchilar yangilandi')
      setPick(undefined)
      refresh()
    },
    onError: (err) => notifyError(err, 'Oʻquvchilarni yangilab boʻlmadi'),
  })
  const deleteMutation = useMutation({
    mutationFn: () => smartApi.remove(gameId),
    onSuccess: () => {
      notifySuccess('Oʻyin oʻchirildi')
      onDeleted()
      queryClient.invalidateQueries({ queryKey: ['group-smart-games', groupId] })
    },
    onError: (err) => notifyError(err, 'Oʻyinni oʻchirib boʻlmadi'),
  })

  if (gameQuery.isLoading || !gameQuery.data) return <Spinner />
  const game = gameQuery.data
  const total = game.questions.length
  // Played first, best place first; then those still playing, then those who haven't started.
  const rows = [...game.results].sort((a, b) => (a.place ?? 999) - (b.place ?? 999))
  const played = new Set(game.results.filter((r) => r.status !== 'NOT_STARTED').map((r) => r.student.id))
  const byId = new Map(students.map((s) => [s.id, s]))
  const audience = game.studentIds
    ? game.studentIds
        .map((id) => byId.get(id))
        .filter((s): s is PickableStudent => !!s)
        .map(shortName)
        .join(', ')
    : null

  return (
    <div className="space-y-4 rounded-lg bg-slate-50 p-4 dark:bg-slate-800/60">
      {game.status === 'DRAFT' ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => onEdit(game)}>
              <Pencil className="h-3.5 w-3.5" /> Tahrirlash
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleteMutation.isPending}
              onClick={() => {
                if (window.confirm('Oʻyin oʻchirilsinmi?')) deleteMutation.mutate()
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Oʻchirish
            </Button>
          </div>
          <div className="flex items-end gap-2">
            <label className="text-xs text-slate-500 dark:text-slate-400">
              Muddat
              <Input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1 w-52" />
            </label>
            <Button
              size="sm"
              loading={sendMutation.isPending}
              onClick={() => {
                const to = game.studentIds ? `tanlangan ${game.studentIds.length} oʻquvchiga` : 'butun guruhga'
                if (window.confirm(`Oʻyin ${to} yuborilsinmi? Yuborilgach, savollarni oʻzgartirib boʻlmaydi.`)) sendMutation.mutate()
              }}
            >
              <Send className="h-3.5 w-3.5" /> Yuborish
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusBadge game={game} />
          {game.isOpen && (
            <Button
              variant="secondary"
              size="sm"
              loading={closeMutation.isPending}
              onClick={() => {
                if (window.confirm('Oʻyin hozir yopilsinmi? Tugatilmagan oʻyinlar javob berilgan savollar boʻyicha baholanadi.')) {
                  closeMutation.mutate()
                }
              }}
            >
              <Square className="h-3.5 w-3.5" /> Hozir yopish
            </Button>
          )}
        </div>
      )}

      {pick === undefined ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {game.studentIds ? <UserCheck className="h-4 w-4 text-brand-600 dark:text-brand-400" /> : <Users className="h-4 w-4 text-slate-400" />}
          <span className="text-slate-500 dark:text-slate-400">Kimlarga:</span>
          <span className="font-medium text-slate-800 dark:text-slate-200">{audience ?? 'Butun guruh'}</span>
          {/* A draft changes it in the editor; a sent game here, while it can still be played. */}
          {game.status === 'SENT' && game.isOpen && (
            <button type="button" onClick={() => setPick(game.studentIds)} className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">
              Oʻzgartirish
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-lg bg-white p-3 dark:bg-slate-900">
          <SmartStudentPicker students={students} value={pick} onChange={setPick} locked={played} />
          <p className="text-xs text-slate-500 dark:text-slate-400">Yangi qoʻshilgan oʻquvchilarga Telegramda xabar boradi.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPick(undefined)}>
              Bekor qilish
            </Button>
            <Button size="sm" loading={studentsMutation.isPending} disabled={pick !== null && pick.length === 0} onClick={() => studentsMutation.mutate(pick)}>
              Saqlash
            </Button>
          </div>
        </div>
      )}

      {game.status === 'SENT' && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
              <th className="py-1 font-medium">Oʻrin</th>
              <th className="py-1 font-medium">Oʻquvchi</th>
              <th className="py-1 font-medium">Toʻgʻri</th>
              <th className="py-1 font-medium">Hisob</th>
              <th className="py-1 font-medium">Ball</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
            {rows.map((row) => (
              <tr key={row.student.id}>
                <td className="py-1.5 font-semibold text-slate-700 dark:text-slate-300">
                  {row.place === 1 ? '🥇' : row.place === 2 ? '🥈' : row.place === 3 ? '🥉' : (row.place ?? '—')}
                </td>
                <td className="py-1.5 text-slate-800 dark:text-slate-200">
                  {row.student.firstName} {row.student.lastName}
                </td>
                {row.status === 'COMPLETED' ? (
                  <>
                    <td className="py-1.5 font-semibold text-slate-900 dark:text-slate-100">
                      {row.correctCount}/{total}
                    </td>
                    <td className="py-1.5 tabular-nums text-slate-600 dark:text-slate-400">{row.score?.toLocaleString('ru-RU')}</td>
                    <td className="py-1.5 text-slate-600 dark:text-slate-400">+{row.points}</td>
                  </>
                ) : (
                  <td colSpan={3} className="py-1.5 text-xs text-slate-400 dark:text-slate-500">
                    {row.status === 'IN_PROGRESS' ? `Oʻynamoqda (${row.answeredCount}/${total})` : 'Boshlamagan'}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <ol className="space-y-2">
        {game.questions.map((question, i) => (
          <li key={question.id} className="text-sm">
            <p className="font-medium text-slate-800 dark:text-slate-200">
              {i + 1}. {question.text}
            </p>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 pl-4">
              {question.options.map((option, oi) => (
                <li
                  key={option.id}
                  className={
                    option.isCorrect
                      ? 'flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-400'
                  }
                >
                  {LETTERS[oi]}) {option.text}
                  {option.isCorrect && <Check className="h-3.5 w-3.5" />}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Which music the students hear under a question of this many seconds. */
function musicHint(seconds: number): string {
  if (!isSmartSeconds(seconds)) return `Istalgan vaqtni kiriting: ${SMART_SECONDS_MIN} dan ${SMART_SECONDS_MAX} soniyagacha.`
  const track = smartTrackFor(seconds)
  if (track === null) return 'Bir daqiqadan uzun savollarda lobby musiqasi chaladi.'
  if (track === seconds) return `Savol vaqtida ${track} soniyalik musiqa chaladi.`
  return `Savol vaqtida ${track} soniyalik musiqa chaladi — javob berilganda yoki vaqt tugaganda toʻxtaydi.`
}

const blankWord = (): SmartWord => ({ word: '', translation: '' })
const isBlankWord = (w: SmartWord) => !w.word.trim() && !w.translation.trim()

function SmartEditor({
  groupId,
  level,
  students,
  game,
  onDone,
}: {
  groupId: string
  /** The group's level name ("Elementary"), used in the AI prompts. */
  level?: string
  students: PickableStudent[]
  /** Present when editing a draft. */
  game?: SmartGameDetail
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<SmartGameKind>(game?.kind ?? 'VOCABULARY')
  const [title, setTitle] = useState(game?.title ?? '')
  const [maxPoints, setMaxPoints] = useState(String(game?.maxPoints ?? 20))
  // Kept as typed, so the field can be cleared and retyped; a quick choice fills it in.
  const [secondsText, setSecondsText] = useState(String(game?.secondsPerQuestion ?? 20))
  const seconds = Number(secondsText)
  const [words, setWords] = useState<SmartWord[]>(game?.words?.length ? game.words : [blankWord(), blankWord(), blankWord(), blankWord()])
  const [questions, setQuestions] = useState<QuizQuestionInput[]>(
    game?.kind === 'TEST'
      ? game.questions.map((q) => ({ text: q.text, options: q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })) }))
      : [blankQuestion()],
  )
  const [studentIds, setStudentIds] = useState<string[] | null>(game?.studentIds ?? null)
  const [error, setError] = useState<string | null>(null)
  const [modal, setModal] = useState<'prompt' | 'import' | null>(null)

  const filledWords = words.filter((w) => !isBlankWord(w))
  const common = { title, maxPoints: Number(maxPoints), secondsPerQuestion: seconds, studentIds }
  const input: SmartGameInput =
    kind === 'VOCABULARY'
      ? { ...common, kind, words: filledWords.map((w) => ({ word: w.word.trim(), translation: w.translation.trim() })) }
      : { ...common, kind, questions: withoutBlankOptions(questions) }

  /** Mirrors the server's rules so the teacher sees the problem before saving. */
  function problem(): string | null {
    if (!title.trim()) return 'Oʻyin nomini kiriting'
    if (!Number.isInteger(common.maxPoints) || common.maxPoints < 0) return 'Ball 0 yoki undan katta butun son boʻlsin'
    if (!secondsText.trim() || !isSmartSeconds(seconds)) {
      return `Savol vaqti ${SMART_SECONDS_MIN} dan ${SMART_SECONDS_MAX} soniyagacha butun son boʻlsin`
    }
    if (studentIds && studentIds.length === 0) return 'Kamida bitta oʻquvchini belgilang yoki butun guruhni tanlang'
    if (input.kind === 'VOCABULARY') {
      if (input.words.length < MIN_WORDS) return `Kamida ${MIN_WORDS} ta soʻz kiriting`
      const half = filledWords.findIndex((w) => !w.word.trim() || !w.translation.trim())
      if (half >= 0) return `${half + 1}-soʻzning tarjimasi (yoki oʻzi) boʻsh`
      return null
    }
    return questionsProblem(input.questions)
  }

  const saveMutation = useMutation({
    mutationFn: () => (game ? smartApi.update(game.id, input) : smartApi.create(groupId, input)),
    onSuccess: () => {
      notifySuccess('Oʻyin saqlandi')
      queryClient.invalidateQueries({ queryKey: ['group-smart-games', groupId] })
      if (game) queryClient.invalidateQueries({ queryKey: ['smart-game', game.id] })
      onDone()
    },
    onError: (err) => notifyError(err, 'Oʻyinni saqlab boʻlmadi'),
  })

  function importWords(imported: SmartWord[], mode: 'append' | 'replace') {
    if (mode === 'replace' && filledWords.length > 0 && !window.confirm('Mavjud soʻzlar oʻchirilib, import qilinganlari bilan almashtirilsinmi?')) return
    setWords(mode === 'append' ? [...filledWords, ...imported] : imported)
    setError(null)
    setModal(null)
    notifySuccess(`${imported.length} ta soʻz qoʻshildi`)
  }

  function importQuestions(imported: ParsedQuizQuestion[], mode: 'append' | 'replace') {
    const merged = mergeImported(questions, imported, mode)
    if (!merged) return
    setQuestions(merged)
    setError(null)
    setModal(null)
    notifySuccess(`${imported.length} ta savol qoʻshildi`)
  }

  return (
    <Card className="p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">{game ? 'Oʻyinni tahrirlash' : 'Yangi SMART oʻyin'}</h2>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          const found = problem()
          setError(found)
          if (!found) saveMutation.mutate()
        }}
        className="space-y-5"
      >
        <div className="flex gap-2" role="radiogroup" aria-label="Oʻyin turi">
          {(['VOCABULARY', 'TEST'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k)
                setError(null)
              }}
              className={`rounded-lg border px-4 py-2 text-sm font-medium ${
                kind === k
                  ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/10 dark:text-brand-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {k === 'VOCABULARY' ? '🔤 Soʻz oʻyini' : '🧠 Test oʻyini'}
            </button>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <Field label="Oʻyin nomi">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'VOCABULARY' ? 'Animals' : 'Present Simple'} />
          </Field>
          <Field label="Ball">
            <Input type="number" min={0} step={1} value={maxPoints} onChange={(e) => setMaxPoints(e.target.value)} />
          </Field>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Har bir savolga vaqt</p>
          <div className="flex flex-wrap items-center gap-2">
            {SMART_SECONDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={seconds === s}
                onClick={() => {
                  setSecondsText(String(s))
                  setError(null)
                }}
                className={`min-w-16 rounded-lg border px-3 py-2 text-sm font-semibold tabular-nums ${
                  seconds === s
                    ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/10 dark:text-brand-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {s} s
              </button>
            ))}
            <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <span className="ml-1">yoki</span>
              <span className="relative">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={SMART_SECONDS_MIN}
                  max={SMART_SECONDS_MAX}
                  step={1}
                  value={secondsText}
                  aria-label="Savol vaqti, soniya"
                  onChange={(e) => {
                    setSecondsText(e.target.value)
                    setError(null)
                  }}
                  className={`w-24 pr-7 tabular-nums ${
                    SMART_SECONDS.some((s) => s === seconds) ? '' : 'border-brand-500 ring-1 ring-brand-500 dark:border-brand-400'
                  }`}
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm">s</span>
              </span>
            </label>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{musicHint(seconds)}</p>
        </div>
        <p className="-mt-3 text-xs text-slate-500 dark:text-slate-400">
          Hammasiga darhol toʻgʻri javob bergan oʻquvchi toʻliq ballni oladi, qolganlar — hisobiga mutanosib.
        </p>

        <SmartStudentPicker
          students={students}
          value={studentIds}
          onChange={(next) => {
            setStudentIds(next)
            setError(null)
          }}
        />

        {kind === 'VOCABULARY' ? (
          <div className="space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Har bir soʻz savolga aylanadi: notoʻgʻri variantlar shu roʻyxatdagi boshqa soʻzlardan olinadi, ayrim savollar teskari (oʻzbekchadan inglizchaga) beriladi.
            </p>
            <ol className="space-y-2">
              {words.map((w, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-6 shrink-0 text-sm font-semibold text-slate-500 dark:text-slate-400">{i + 1}.</span>
                  <Input
                    value={w.word}
                    onChange={(e) => {
                      setWords(words.map((x, j) => (j === i ? { ...x, word: e.target.value } : x)))
                      setError(null)
                    }}
                    placeholder="apple"
                  />
                  <span className="text-slate-400">—</span>
                  <Input
                    value={w.translation}
                    onChange={(e) => {
                      setWords(words.map((x, j) => (j === i ? { ...x, translation: e.target.value } : x)))
                      setError(null)
                    }}
                    placeholder="olma"
                  />
                  <button
                    type="button"
                    title="Soʻzni oʻchirish"
                    disabled={words.length === 1}
                    onClick={() => setWords(words.filter((_, j) => j !== i))}
                    className="text-slate-400 hover:text-red-600 disabled:opacity-30 dark:text-slate-500 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <QuestionsEditor
            questions={questions}
            onChange={(next) => {
              setQuestions(next)
              setError(null)
            }}
          />
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => (kind === 'VOCABULARY' ? setWords([...words, blankWord()]) : setQuestions([...questions, blankQuestion()]))}
          >
            <Plus className="h-4 w-4" /> {kind === 'VOCABULARY' ? 'Soʻz qoʻshish' : 'Savol qoʻshish'}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setModal('prompt')}>
            <Sparkles className="h-4 w-4" /> AI uchun prompt
          </Button>
          <Button type="button" variant="ghost" onClick={() => setModal('import')}>
            <ClipboardPaste className="h-4 w-4" /> Matndan import qilish
          </Button>
        </div>

        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <Button type="button" variant="secondary" onClick={onDone}>
            Bekor qilish
          </Button>
          <Button type="submit" loading={saveMutation.isPending}>
            Saqlash
          </Button>
        </div>
      </form>

      {/* Outside the <form> so Enter in a modal field can't submit the game. */}
      {modal === 'prompt' &&
        (kind === 'VOCABULARY' ? (
          <WordsPromptModal level={level} onClose={() => setModal(null)} />
        ) : (
          <QuizPromptModal level={level} onClose={() => setModal(null)} />
        ))}
      {modal === 'import' &&
        (kind === 'VOCABULARY' ? (
          <WordsImportModal onImport={importWords} onClose={() => setModal(null)} />
        ) : (
          <QuizImportModal onImport={importQuestions} onClose={() => setModal(null)} />
        ))}
    </Card>
  )
}
