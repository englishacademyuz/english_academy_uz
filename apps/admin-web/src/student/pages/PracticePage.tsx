import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { miniApi } from '../api'
import { MusicMenu, useBackgroundMusic } from '../components/MusicControls'
import { BigButton, ErrorState, Loading, Screen } from '../components/kit'
import { formatDateTime } from '../format'
import { haptic } from '../telegram'
import type { PracticeQuestion, PracticeResult, PracticeWord } from '../types'

/**
 * Practice -- always there, worth no points: Kunlik 5 (five a day, for a streak), Takrorlash
 * (what the student got wrong, coming back until it's learned) and Juftini top (matching pairs).
 * Answers are checked here on the phone; only the results go back.
 */

const back = { to: '/student/quizzes', label: 'Mashq' }
const RIGHT_PAUSE_MS = 900
/** The lobby tunes play under the games, a little softer than in the SMART lobby. */
const BACKGROUND_VOLUME = 0.6

/** Five a day: up to two revision cards and words from the bank. */
export function DailyPage() {
  const queryClient = useQueryClient()
  useBackgroundMusic(true, BACKGROUND_VOLUME)
  const daily = useQuery({ queryKey: ['mini', 'practice', 'daily'], queryFn: miniApi.daily, staleTime: Infinity, gcTime: 0 })
  const finish = useMutation({
    mutationFn: miniApi.finishDaily,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mini', 'practice'], exact: true }),
  })

  if (daily.isLoading) return <Loading />
  if (daily.error || !daily.data) {
    return (
      <Screen back={back} title="Kunlik 5">
        <ErrorState error={daily.error} onRetry={() => daily.refetch()} />
      </Screen>
    )
  }

  if (finish.data) {
    const { correct, total, streak, firstToday } = finish.data
    return (
      <Done
        emoji="🔥"
        big={`${streak}`}
        bigLabel={streak === 1 ? 'kun — boshlandi!' : 'kun ketma-ket!'}
        line={`${correct}/${total} toʻgʻri`}
        note={firstToday ? 'Ertaga yana kel — olov oʻchmasin!' : 'Bugungi kun allaqachon hisoblangan edi.'}
        celebrate={firstToday}
      />
    )
  }

  return (
    <QuestionRunner
      title="Kunlik 5"
      questions={daily.data.questions}
      sending={finish.isPending}
      error={finish.error}
      onDone={(results) => finish.mutate(results)}
    />
  )
}

/** Takrorlash: the cards that are due. */
export function ReviewPage() {
  const queryClient = useQueryClient()
  useBackgroundMusic(true, BACKGROUND_VOLUME)
  const review = useQuery({ queryKey: ['mini', 'practice', 'review'], queryFn: miniApi.review, staleTime: Infinity, gcTime: 0 })
  const finish = useMutation({
    mutationFn: miniApi.finishReview,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mini', 'practice'], exact: true }),
  })
  const navigate = useNavigate()

  if (review.isLoading || review.isRefetching) return <Loading />
  if (review.error || !review.data) {
    return (
      <Screen back={back} title="Takrorlash">
        <ErrorState error={review.error} onRetry={() => review.refetch()} />
      </Screen>
    )
  }

  if (finish.data) {
    const { mastered, dueCount } = finish.data
    return (
      <Done
        emoji="🧠"
        big={mastered > 0 ? `${mastered}` : '✓'}
        bigLabel={mastered > 0 ? 'ta soʻz oʻrganildi!' : 'Takrorlandi!'}
        line={dueCount > 0 ? `Yana ${dueCount} ta kutmoqda` : 'Bugungisi tugadi'}
        note="Xato qilinganlari ertaga qaytadi, toʻgʻrilari — keyinroq."
        celebrate={mastered > 0}
        again={
          dueCount > 0
            ? () => {
                finish.reset()
                review.refetch()
              }
            : undefined
        }
      />
    )
  }

  if (review.data.questions.length === 0) {
    return (
      <Screen back={back} title="Takrorlash">
        <section className="flex flex-col items-center gap-3 rounded-[28px] border-2 border-tg-line bg-white px-6 py-10 text-center">
          <span className="text-6xl" aria-hidden>
            🎉
          </span>
          <h2 className="font-tg-display text-[24px] font-semibold">Hozircha takrorlash yoʻq</h2>
          <p className="text-[15px] font-bold text-tg-muted">
            {review.data.nextDueAt
              ? `Keyingisi: ${formatDateTime(review.data.nextDueAt)}`
              : 'Test yoki SMART oʻyinda xato qilgan savollaring shu yerga keladi — toki ularni oʻrganib olguningcha.'}
          </p>
        </section>
        <BigButton onClick={() => navigate('/student/quizzes')}>Mashqqa qaytish</BigButton>
      </Screen>
    )
  }

  return (
    <QuestionRunner
      key={review.dataUpdatedAt}
      title="Takrorlash"
      questions={review.data.questions}
      sending={finish.isPending}
      error={finish.error}
      onDone={(results) => finish.mutate(results)}
    />
  )
}

/** One question at a time; a wrong answer shows the right one and waits for a tap. */
function QuestionRunner({
  title,
  questions,
  sending,
  error,
  onDone,
}: {
  title: string
  questions: PracticeQuestion[]
  sending: boolean
  error: Error | null
  onDone: (results: PracticeResult[]) => void
}) {
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const results = useRef<PracticeResult[]>([])
  const q = questions[index]
  const finished = index >= questions.length

  function next() {
    setPicked(null)
    if (index + 1 >= questions.length) onDone(results.current)
    setIndex((i) => i + 1)
  }
  const nextRef = useRef(next)
  nextRef.current = next

  // A right answer moves on by itself.
  const rightPicked = picked !== null && picked === q?.answer
  useEffect(() => {
    if (!rightPicked) return
    const timer = window.setTimeout(() => nextRef.current(), RIGHT_PAUSE_MS)
    return () => window.clearTimeout(timer)
  }, [rightPicked, index])

  if (finished) {
    if (error) {
      return (
        <Screen back={back} title={title}>
          <ErrorState error={error} onRetry={() => onDone(results.current)} />
        </Screen>
      )
    }
    return <Loading />
  }

  const answered = picked !== null
  const right = picked === q.answer

  return (
    <div className="flex min-h-screen flex-col gap-4 bg-tg-cream px-[18px] pb-8 pt-4">
      <div className="flex items-center gap-3">
        <Link to="/student/quizzes" aria-label="Yopish" className="flex h-10 w-10 items-center justify-center rounded-full bg-tg-sand text-tg-ink">
          <X className="h-5 w-5" strokeWidth={2.75} />
        </Link>
        <div className="flex grow gap-1.5" aria-hidden>
          {questions.map((_, i) => (
            <span
              key={i}
              className={`h-2.5 grow rounded-full transition-colors ${
                i < index ? (results.current[i]?.correct ? 'bg-tg-leaf' : 'bg-tg-cherry') : i === index ? 'bg-tg-blue' : 'bg-tg-sand'
              }`}
            />
          ))}
        </div>
        <span className="font-tg-display text-[15px] font-bold tabular-nums text-tg-muted">
          {index + 1}/{questions.length}
        </span>
        <MusicMenu />
      </div>

      <section key={index} className="smart-pop flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-[28px] border-2 border-tg-line bg-white px-5 py-6 text-center">
        <span className="text-[13px] font-extrabold text-tg-muted">{q.label}</span>
        <span className="font-tg-display text-[30px] font-semibold leading-tight">{q.prompt}</span>
        {q.cardId && <span className="rounded-full bg-tg-grape-soft px-2.5 py-0.5 text-[12px] font-extrabold text-tg-grape">🧠 takrorlash</span>}
      </section>

      <div className="flex flex-col gap-2.5">
        {q.options.map((option, i) => {
          const isAnswer = option === q.answer
          const state = !answered ? 'idle' : isAnswer ? 'right' : option === picked ? 'wrong' : 'dim'
          return (
            <button
              key={`${index}-${option}`}
              type="button"
              disabled={answered}
              onClick={() => {
                const correct = option === q.answer
                haptic(correct ? 'success' : 'error')
                results.current[index] = { cardId: q.cardId, word: q.word, correct }
                setPicked(option)
              }}
              style={{ animationDelay: `${i * 60}ms` }}
              className={`smart-rise min-h-[60px] rounded-[20px] border-2 px-4 py-3 text-left text-lg font-extrabold transition ${
                state === 'right'
                  ? 'border-tg-leaf bg-tg-leaf text-white'
                  : state === 'wrong'
                    ? 'smart-shake border-tg-cherry bg-tg-cherry text-white'
                    : state === 'dim'
                      ? 'border-tg-line bg-white opacity-40'
                      : 'border-tg-line bg-white active:scale-[0.99]'
              }`}
            >
              {option}
            </button>
          )
        })}
      </div>

      {answered && (
        <div className={`smart-pop mt-auto flex flex-col gap-3 rounded-[24px] p-4 ${right ? 'bg-tg-leaf-soft' : 'bg-tg-cherry-soft'}`}>
          <p className={`font-tg-display text-[22px] font-bold ${right ? 'text-tg-leaf-dark' : 'text-tg-cherry'}`}>
            {right ? 'Toʻgʻri! 🎉' : 'Notoʻgʻri'}
          </p>
          {!right && (
            <>
              <p className="text-[15px] font-bold text-tg-body">
                Toʻgʻrisi: <span className="font-extrabold text-tg-ink">{q.answer}</span>
              </p>
              <BigButton onClick={next} disabled={sending}>
                Davom etish
              </BigButton>
            </>
          )}
        </div>
      )}
    </div>
  )
}

const CONFETTI_COLORS = ['#FFD43B', '#3B5BDB', '#B42318', '#2F9E44', '#7048E8', '#F08C00']

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        duration: 2 + Math.random() * 1.5,
        drift: (Math.random() - 0.5) * 120,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      })),
    [],
  )
  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="smart-confetti"
          style={
            {
              left: `${p.left}%`,
              backgroundColor: p.color,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              '--drift': `${p.drift}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}

function Done({
  emoji,
  big,
  bigLabel,
  line,
  note,
  celebrate,
  again,
}: {
  emoji: string
  big: string
  bigLabel: string
  line: string
  note: string
  celebrate: boolean
  again?: () => void
}) {
  const navigate = useNavigate()
  return (
    <Screen>
      {celebrate && <Confetti />}
      <section className="smart-pop mt-6 flex flex-col items-center gap-2 rounded-[32px] bg-linear-to-br from-tg-orange via-tg-cherry to-tg-grape-2 px-5 py-9 text-center text-white">
        <span className="smart-flicker text-[64px] leading-none" aria-hidden>
          {emoji}
        </span>
        <span className="font-tg-display text-[64px] font-bold leading-none tabular-nums text-tg-sun">{big}</span>
        <span className="font-tg-display text-[24px] font-bold">{bigLabel}</span>
        <span className="mt-1 rounded-full bg-white/20 px-3.5 py-1 text-[15px] font-extrabold">{line}</span>
      </section>
      <p className="text-center text-[15px] font-bold text-tg-muted">{note}</p>
      {again && (
        <BigButton tone="green" onClick={again}>
          Yana takrorlash
        </BigButton>
      )}
      <BigButton onClick={() => navigate('/student/quizzes')}>Mashqqa qaytish</BigButton>
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Juftini top: a memory game -- cards face down, two at a time, English with its Uzbek.
// ---------------------------------------------------------------------------

type MatchCard = { id: string; pair: number; text: string; side: 'en' | 'uz' }

const CARD_BACKS = ['bg-tg-cherry', 'bg-tg-blue', 'bg-tg-sun', 'bg-tg-leaf', 'bg-tg-grape-2', 'bg-tg-orange']
const SHAPES = ['▲', '◆', '●', '■', '★', '♥']
const BEST_KEY = 'practice-match-best'

function deal(pairs: PracticeWord[]): MatchCard[] {
  const cards = pairs.flatMap((p, i) => [
    { id: `${i}-en`, pair: i, text: p.word, side: 'en' as const },
    { id: `${i}-uz`, pair: i, text: p.translation, side: 'uz' as const },
  ])
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}

function loadBest(): number | null {
  try {
    const value = Number(localStorage.getItem(BEST_KEY))
    return value > 0 ? value : null
  } catch {
    return null
  }
}

export function MatchPage() {
  useBackgroundMusic(true, BACKGROUND_VOLUME)
  const pairs = useQuery({ queryKey: ['mini', 'practice', 'match'], queryFn: miniApi.matchPairs, staleTime: Infinity, gcTime: 0 })
  if (pairs.isLoading || pairs.isRefetching) return <Loading />
  if (pairs.error || !pairs.data) {
    return (
      <Screen back={back} title="Juftini top">
        <ErrorState error={pairs.error} onRetry={() => pairs.refetch()} />
      </Screen>
    )
  }
  return (
    // A fresh board for every new set of pairs.
    <MatchBoard key={pairs.dataUpdatedAt} pairs={pairs.data.pairs} onAgain={() => pairs.refetch()} />
  )
}

function MatchBoard({ pairs, onAgain }: { pairs: PracticeWord[]; onAgain: () => void }) {
  const cards = useMemo(() => deal(pairs), [pairs])
  const [open, setOpen] = useState<string[]>([])
  const [matched, setMatched] = useState<Set<number>>(new Set())
  const [missed, setMissed] = useState<string[]>([])
  const [moves, setMoves] = useState(0)
  const [startedAt] = useState(() => Date.now())
  const [seconds, setSeconds] = useState<number | null>(null)
  const [best, setBest] = useState(loadBest)
  const done = matched.size === pairs.length && pairs.length > 0

  // Two open: a pair stays face up; two strangers shake and turn back.
  useEffect(() => {
    if (open.length !== 2) return
    const [a, b] = open.map((id) => cards.find((c) => c.id === id)!)
    if (a.pair === b.pair) {
      haptic('success')
      setMatched((m) => new Set(m).add(a.pair))
      setOpen([])
      return
    }
    haptic('error')
    setMissed([a.id, b.id])
    const timer = window.setTimeout(() => {
      setOpen([])
      setMissed([])
    }, 850)
    return () => window.clearTimeout(timer)
  }, [open, cards])

  useEffect(() => {
    if (!done || seconds !== null) return
    const took = Math.round((Date.now() - startedAt) / 1000)
    setSeconds(took)
    if (best === null || moves < best) {
      setBest(moves)
      try {
        localStorage.setItem(BEST_KEY, String(moves))
      } catch {
        // ignore
      }
    }
  }, [done, seconds, startedAt, best, moves])

  function flip(card: MatchCard) {
    if (open.length >= 2 || open.includes(card.id) || matched.has(card.pair)) return
    haptic('tap')
    if (open.length === 1) setMoves((m) => m + 1)
    setOpen([...open, card.id])
  }

  return (
    <div className="flex min-h-screen flex-col gap-4 bg-tg-cream px-[18px] pb-8 pt-4">
      {done && <Confetti />}
      <div className="flex items-center gap-3">
        <Link to="/student/quizzes" aria-label="Yopish" className="flex h-10 w-10 items-center justify-center rounded-full bg-tg-sand text-tg-ink">
          <X className="h-5 w-5" strokeWidth={2.75} />
        </Link>
        <h1 className="grow font-tg-display text-[22px] font-semibold">Juftini top</h1>
        <span className="rounded-full bg-tg-sun px-3 py-1 font-tg-display text-[15px] font-bold tabular-nums">
          {matched.size}/{pairs.length}
        </span>
        <MusicMenu />
      </div>
      <p className="-mt-2 text-[14px] font-bold text-tg-muted">Ikki kartani och: inglizcha soʻz va uning tarjimasi juft boʻlsin.</p>

      <div className="grid grid-cols-3 gap-2.5">
        {cards.map((card, i) => {
          const faceUp = open.includes(card.id) || matched.has(card.pair)
          const isMatched = matched.has(card.pair)
          const isMissed = missed.includes(card.id)
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => flip(card)}
              aria-label={faceUp ? card.text : 'Yopiq karta'}
              className={`flip-card aspect-[3/4] ${isMissed ? 'smart-shake' : ''}`}
            >
              <span className={`flip-card-inner ${faceUp ? 'is-flipped' : ''}`}>
                <span className={`flip-card-face ${CARD_BACKS[i % CARD_BACKS.length]} text-3xl text-white/80 shadow-[0_4px_0_rgba(31,42,68,0.22)]`}>
                  {SHAPES[i % SHAPES.length]}
                </span>
                <span
                  className={`flip-card-face flip-card-back border-2 px-1.5 text-center font-extrabold leading-tight ${
                    isMatched ? 'border-tg-leaf bg-tg-leaf-soft text-tg-leaf-dark' : isMissed ? 'border-tg-cherry bg-tg-cherry-soft text-tg-cherry' : 'border-tg-blue bg-white text-tg-ink'
                  } ${card.text.length > 12 ? 'text-[13px]' : 'text-[16px]'}`}
                >
                  <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-wide opacity-60">{card.side === 'en' ? 'EN' : 'UZ'}</span>
                  {card.text}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {done ? (
        <section className="smart-pop flex flex-col items-center gap-2 rounded-[28px] bg-linear-to-br from-tg-grape via-tg-grape-2 to-tg-blue px-5 py-6 text-center text-white">
          <span className="font-tg-display text-[28px] font-bold">Barakalla! 🌟</span>
          <span className="text-[15px] font-extrabold">
            {moves} ta urinish · {seconds ?? 0} soniya
          </span>
          {best !== null && <span className="text-[13px] font-bold text-tg-grape-soft">Eng yaxshi natijang: {best} ta urinish</span>}
        </section>
      ) : (
        <p className="text-center text-[14px] font-bold text-tg-muted">
          Urinishlar: {moves}
          {best !== null && ` · eng yaxshisi: ${best}`}
        </p>
      )}
      {done && (
        <BigButton tone="green" onClick={onAgain}>
          Yana oʻynash
        </BigButton>
      )}
    </div>
  )
}
