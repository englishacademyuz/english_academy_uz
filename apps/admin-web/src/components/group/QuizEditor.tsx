import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ClipboardPaste, Plus, Sparkles } from 'lucide-react'
import { quizzes as quizzesApi } from '../../lib/api'
import { toDateInputValue } from '../../lib/format'
import type { ParsedQuizQuestion } from '../../lib/quizText'
import { notifyError, notifySuccess } from '../../lib/toast'
import type { QuizDetail, QuizInput, QuizQuestionInput } from '../../lib/types'
import { Button, Card, Field, Input } from '../ui'
import { QuizImportModal, QuizPromptModal } from './QuizTextModals'
import { QuestionsEditor, blankQuestion, mergeImported, questionsProblem, withoutBlankOptions } from './QuestionsEditor'

/** Mirrors the server's rules so the teacher sees the problem before saving. */
function validationError(input: QuizInput): string | null {
  if (!input.title.trim()) return 'Test nomini kiriting'
  if (!Number.isInteger(input.maxPoints) || input.maxPoints < 0) return 'Maksimal ball 0 yoki undan katta butun son boʻlsin'
  return questionsProblem(input.questions)
}

export function QuizEditor({
  groupId,
  level,
  initialDate,
  quiz,
  onDone,
}: {
  groupId: string
  /** The group's level name ("Elementary"), used in the AI prompt. */
  level?: string
  initialDate: Date
  /** Present when editing an existing draft. */
  quiz?: QuizDetail
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const [date, setDate] = useState(toDateInputValue(quiz ? new Date(quiz.date) : initialDate))
  const [title, setTitle] = useState(quiz?.title ?? '')
  const [maxPoints, setMaxPoints] = useState(String(quiz?.maxPoints ?? 10))
  const [questions, setQuestions] = useState<QuizQuestionInput[]>(
    quiz
      ? quiz.questions.map((q) => ({ text: q.text, options: q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })) }))
      : [blankQuestion()],
  )
  const [error, setError] = useState<string | null>(null)
  const [textModal, setTextModal] = useState<'prompt' | 'import' | null>(null)

  const input: QuizInput = { title, maxPoints: Number(maxPoints), questions: withoutBlankOptions(questions) }

  const saveMutation = useMutation({
    mutationFn: () => (quiz ? quizzesApi.update(quiz.id, input) : quizzesApi.create(groupId, date, input)),
    onSuccess: () => {
      notifySuccess('Test saqlandi')
      queryClient.invalidateQueries({ queryKey: ['group-quizzes', groupId] })
      if (quiz) queryClient.invalidateQueries({ queryKey: ['quiz', quiz.id] })
      onDone()
    },
    onError: (err) => notifyError(err, 'Testni saqlab boʻlmadi'),
  })


  /** Imported questions land in the form for review -- saving is still the teacher's "Saqlash". */
  function importQuestions(imported: ParsedQuizQuestion[], mode: 'append' | 'replace') {
    const merged = mergeImported(questions, imported, mode)
    if (!merged) return
    setQuestions(merged)
    setError(null)
    setTextModal(null)
    notifySuccess(`${imported.length} ta savol qoʻshildi`)
  }

  return (
    <Card className="p-5">
      <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
        {quiz ? 'Testni tahrirlash' : 'Yangi test'}
      </h2>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          const problem = validationError(input)
          setError(problem)
          if (!problem) saveMutation.mutate()
        }}
        className="space-y-5"
      >
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem_10rem]">
          <Field label="Test nomi">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Kunlik lugʻat testi" />
          </Field>
          <Field label="Dars sanasi">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={!!quiz} />
          </Field>
          <Field label="Maksimal ball">
            <Input type="number" min={0} step={1} value={maxPoints} onChange={(e) => setMaxPoints(e.target.value)} />
          </Field>
        </div>
        <p className="-mt-3 text-xs text-slate-500 dark:text-slate-400">
          Ball natijaga mutanosib beriladi: masalan, 10 balli testda 8/10 toʻgʻri javob — 8 ball.
        </p>

        <QuestionsEditor
          questions={questions}
          onChange={(next) => {
            setQuestions(next)
            setError(null)
          }}
        />

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setQuestions((prev) => [...prev, blankQuestion()])}>
            <Plus className="h-4 w-4" /> Savol qoʻshish
          </Button>
          <Button type="button" variant="ghost" onClick={() => setTextModal('prompt')}>
            <Sparkles className="h-4 w-4" /> AI uchun prompt
          </Button>
          <Button type="button" variant="ghost" onClick={() => setTextModal('import')}>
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

      {/* Outside the <form> so Enter in a modal field can't submit the quiz. */}
      {textModal === 'prompt' && <QuizPromptModal level={level} onClose={() => setTextModal(null)} />}
      {textModal === 'import' && <QuizImportModal onImport={importQuestions} onClose={() => setTextModal(null)} />}
    </Card>
  )
}
