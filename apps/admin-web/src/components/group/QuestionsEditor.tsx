import { Plus, Trash2 } from 'lucide-react'
import type { ParsedQuizQuestion } from '../../lib/quizText'
import type { QuizQuestionInput } from '../../lib/types'
import { Button, Input } from '../ui'

/**
 * Multiple-choice questions written by hand -- one text, 2-6 options, one marked right. Shared by
 * the test editor and the SMART game builder; the AI prompt and import buttons stay with each.
 */

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const MAX_OPTIONS = 6

export const blankQuestion = (): QuizQuestionInput => ({
  text: '',
  options: [
    { text: '', isCorrect: true },
    { text: '', isCorrect: false },
    { text: '', isCorrect: false },
    { text: '', isCorrect: false },
  ],
})

export const isBlankQuestion = (q: QuizQuestionInput) => !q.text.trim() && q.options.every((o) => !o.text.trim())

/** Blank options are just unused slots -- dropped rather than rejected. */
export function withoutBlankOptions(questions: QuizQuestionInput[]): QuizQuestionInput[] {
  return questions.map((q) => ({ ...q, options: q.options.filter((o) => o.text.trim()) }))
}

/** The first problem with the questions, as the server would see it -- or null. */
export function questionsProblem(questions: QuizQuestionInput[]): string | null {
  for (const [i, q] of questions.entries()) {
    if (!q.text.trim()) return `${i + 1}-savol matni boʻsh`
    if (q.options.length < 2) return `${i + 1}-savolda kamida 2 ta variant boʻlsin`
    if (!q.options.some((o) => o.isCorrect)) return `${i + 1}-savolda toʻgʻri javob matni boʻsh`
  }
  return null
}

/**
 * Imported questions joined to the ones already written: `replace` swaps them (after asking, when
 * there's something to lose), `append` adds them after -- dropping the lone blank a new form starts with.
 * Null when the teacher said no.
 */
export function mergeImported(
  questions: QuizQuestionInput[],
  imported: ParsedQuizQuestion[],
  mode: 'append' | 'replace',
): QuizQuestionInput[] | null {
  const existing = questions.filter((q) => !isBlankQuestion(q))
  if (mode === 'replace' && existing.length > 0 && !window.confirm('Mavjud savollar oʻchirilib, import qilinganlari bilan almashtirilsinmi?')) {
    return null
  }
  const kept = mode === 'append' && !(questions.length === 1 && isBlankQuestion(questions[0])) ? questions : []
  return [...kept, ...imported]
}

export function QuestionsEditor({
  questions,
  onChange,
}: {
  questions: QuizQuestionInput[]
  onChange: (questions: QuizQuestionInput[]) => void
}) {
  function updateQuestion(index: number, change: (q: QuizQuestionInput) => QuizQuestionInput) {
    onChange(questions.map((q, i) => (i === index ? change(q) : q)))
  }

  return (
    <ol className="space-y-4">
      {questions.map((question, qi) => (
        <li key={qi} className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
          <div className="mb-3 flex items-start gap-2">
            <span className="mt-2 w-6 shrink-0 text-sm font-semibold text-slate-500 dark:text-slate-400">{qi + 1}.</span>
            <Input
              value={question.text}
              onChange={(e) => updateQuestion(qi, (q) => ({ ...q, text: e.target.value }))}
              placeholder="She ___ to school every day."
            />
            <button
              type="button"
              title="Savolni oʻchirish"
              disabled={questions.length === 1}
              onClick={() => onChange(questions.filter((_, i) => i !== qi))}
              className="mt-2 text-slate-400 hover:text-red-600 disabled:opacity-30 dark:text-slate-500 dark:hover:text-red-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-2 pl-8">
            {question.options.map((option, oi) => (
              <div key={oi} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`correct-${qi}`}
                  title="Toʻgʻri javob"
                  checked={option.isCorrect}
                  onChange={() =>
                    updateQuestion(qi, (q) => ({
                      ...q,
                      options: q.options.map((o, i) => ({ ...o, isCorrect: i === oi })),
                    }))
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                <span className="w-5 text-sm font-medium text-slate-500 dark:text-slate-400">{LETTERS[oi]})</span>
                <Input
                  value={option.text}
                  onChange={(e) =>
                    updateQuestion(qi, (q) => ({
                      ...q,
                      options: q.options.map((o, i) => (i === oi ? { ...o, text: e.target.value } : o)),
                    }))
                  }
                  placeholder={`${LETTERS[oi]} variant`}
                  className={option.isCorrect ? 'border-emerald-400 dark:border-emerald-600' : ''}
                />
                <button
                  type="button"
                  title="Variantni oʻchirish"
                  disabled={question.options.length <= 2}
                  onClick={() =>
                    updateQuestion(qi, (q) => {
                      const options = q.options.filter((_, i) => i !== oi)
                      // Keep exactly one correct option if the removed one was it.
                      if (!options.some((o) => o.isCorrect)) options[0] = { ...options[0], isCorrect: true }
                      return { ...q, options }
                    })
                  }
                  className="text-slate-400 hover:text-red-600 disabled:opacity-30 dark:text-slate-500 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {question.options.length < MAX_OPTIONS && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => updateQuestion(qi, (q) => ({ ...q, options: [...q.options, { text: '', isCorrect: false }] }))}
              >
                <Plus className="h-3.5 w-3.5" /> Variant
              </Button>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
