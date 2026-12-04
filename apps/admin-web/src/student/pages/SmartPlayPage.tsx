import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, Volume2, VolumeX } from 'lucide-react'
import { MiniApiError, miniApi } from '../api'
import { BigButton, ErrorState, Loading, Screen } from '../components/kit'
import { formatDateTime } from '../format'
import { LOBBY_TRACKS, smartMusic, useSmartMusic } from '../smartMusic'
import { haptic } from '../telegram'
import type { MiniSmartGame, SmartAnswerResult, SmartPlayResult, SmartPlayState } from '../types'

/**
 * Playing a SMART game, Kahoot-style: a "ready?" screen and a 3-2-1, then one question at a time
 * with four big coloured answers and a time bar, a burst of feedback after each answer, and
 * confetti and the group's board at the end. The server keeps the clock and the score; the phone
 * only shows them. Reopening a game picks it up where it was left, its clock still running.
 */

type Question = Extract<SmartPlayState, { kind: 'question' }>

type Phase =
  | { kind: 'intro' }
  | { kind: 'countdown'; n: number }
  | { kind: 'question'; q: Question }
  | { kind: 'feedback'; q: Question; picked: string | null; outcome: SmartAnswerResult }
  | { kind: 'finished'; result: SmartPlayResult }

/** Kahoot-like answer tiles: each its own colour and shape, so even a small child can tell them apart. */
const TILES = [
  { bg: 'bg-tg-cherry', fg: 'text-white', shape: '▲' },
  { bg: 'bg-tg-blue', fg: 'text-white', shape: '◆' },
  { bg: 'bg-tg-sun', fg: 'text-tg-ink', shape: '●' },
  { bg: 'bg-tg-leaf', fg: 'text-white', shape: '■' },
  { bg: 'bg-tg-grape-2', fg: 'text-white', shape: '★' },
  { bg: 'bg-tg-orange', fg: 'text-white', shape: '♥' },
]

const FEEDBACK_MS = 1900

export function SmartPlayPage() {
  const { id = '' } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const games = useQuery({ queryKey: ['mini', 'smart-games'], queryFn: miniApi.smartGames })
  const game = games.data?.find((g) => g.id === id)
  const [phase, setPhase] = useState<Phase>({ kind: 'intro' })

  const show = (state: SmartPlayState) => {
    if (state.kind === 'finished') {
      haptic('success')
      queryClient.invalidateQueries({ queryKey: ['mini'] })
      setPhase({ kind: 'finished', result: state.result })
    } else {
      setPhase({ kind: 'question', q: state })
    }
  }

  const start = useMutation({ mutationFn: () => miniApi.playSmart(id), onSuccess: show })
  const next = useMutation({ mutationFn: (playId: string) => miniApi.nextSmart(playId), onSuccess: show })
  const startPlay = start.mutate
  const nextPlay = next.mutate
  const answer = useMutation({
    mutationFn: ({ q, optionId }: { q: Question; optionId: string | null }) => miniApi.answerSmart(q.playId, q.question.id, optionId),
    onSuccess: (outcome, { q, optionId }) => {
      haptic(outcome.isCorrect ? 'success' : 'error')
      setPhase({ kind: 'feedback', q, picked: optionId, outcome })
    },
    // The question is no longer on screen (the time ran out on the server, or another phone
    // answered it): just ask where the play stands now.
    onError: (err, { q }) => {
      if (err instanceof MiniApiError && err.statusCode === 409) next.mutate(q.playId)
    },
  })

  // Leaving the game silences it.
  useEffect(() => () => smartMusic.stop(0), [])

  // A finished game opens straight on its result; one left mid-way skips the countdown.
  const played = game?.play
  const autoStarted = useRef(false)
  useEffect(() => {
    if (!played || autoStarted.current) return
    autoStarted.current = true
    startPlay()
  }, [played, startPlay])

  // 3, 2, 1 -- then the first question is asked for, so its clock starts after the countdown.
  useEffect(() => {
    if (phase.kind !== 'countdown') return
    const timer = window.setTimeout(() => {
      if (phase.n > 1) {
        haptic('tap')
        setPhase({ kind: 'countdown', n: phase.n - 1 })
      } else startPlay()
    }, 800)
    return () => window.clearTimeout(timer)
  }, [phase, startPlay])

  // After the feedback burst, on to the next question (or the result).
  useEffect(() => {
    if (phase.kind !== 'feedback') return
    const timer = window.setTimeout(() => nextPlay(phase.q.playId), FEEDBACK_MS)
    return () => window.clearTimeout(timer)
  }, [phase, nextPlay])

  const back = { to: '/student/quizzes', label: 'Mashq' }
  const failure = start.error ?? next.error ?? (answer.error instanceof MiniApiError && answer.error.statusCode === 409 ? null : answer.error)

  if (games.isLoading) return <Loading />
  if (failure || games.error) {
    return (
      <Screen back={back} title="SMART">
        <ErrorState error={failure ?? games.error} onRetry={() => navigate(0)} />
      </Screen>
    )
  }
  if (!game) {
    return (
      <Screen back={back} title="SMART">
        <ErrorState error={new MiniApiError('Not found', 404)} />
      </Screen>
    )
  }

  if (phase.kind === 'countdown') return <Countdown n={phase.n} />
  if (phase.kind === 'question') {
    return <QuestionView key={phase.q.question.id} q={phase.q} busy={answer.isPending} onAnswer={(optionId) => answer.mutate({ q: phase.q, optionId })} />
  }
  if (phase.kind === 'feedback') return <Feedback {...phase} onNext={() => next.mutate(phase.q.playId)} />
  if (phase.kind === 'finished') return <Finished result={phase.result} onDone={() => navigate('/student/quizzes')} />
  if (played || start.isPending) return <Loading />

  return (
    <Lobby
      game={game}
      onReady={() => {
        // This tap is what lets the phone play the questions' music later.
        smartMusic.unlock()
        smartMusic.stop(700)
        setPhase({ kind: 'countdown', n: 3 })
      }}
    />
  )
}

/** The answer shapes, drifting about the lobby. */
const LOBBY_SHAPES = [
  { shape: '▲', className: 'left-[6%] top-[14%] text-5xl text-tg-cherry/70', delay: '0s' },
  { shape: '◆', className: 'right-[8%] top-[30%] text-4xl text-tg-sun/70', delay: '-2s' },
  { shape: '●', className: 'left-[12%] top-[58%] text-4xl text-tg-leaf/70', delay: '-4s' },
  { shape: '■', className: 'right-[14%] top-[66%] text-5xl text-white/25', delay: '-6s' },
  { shape: '★', className: 'left-[44%] top-[6%] text-3xl text-white/30', delay: '-3s' },
  { shape: '♥', className: 'right-[30%] bottom-[8%] text-3xl text-tg-orange/60', delay: '-5s' },
]

/** Before the game: what it is, the music (the child picks the tune), and one big "ready". */
function Lobby({ game, onReady }: { game: MiniSmartGame; onReady: () => void }) {
  const music = useSmartMusic()

  // The lobby tune starts with the lobby -- or, where the phone wants a tap first, with any tap.
  useEffect(() => {
    if (!game.isOpen) return
    smartMusic.lobby()
    const onTap = () => smartMusic.unlock()
    document.addEventListener('pointerdown', onTap)
    return () => document.removeEventListener('pointerdown', onTap)
  }, [game.isOpen])

  return (
    <div className="smart-lobby relative flex min-h-screen flex-col overflow-hidden px-[18px] pb-8 pt-4 text-white">
      {LOBBY_SHAPES.map((s) => (
        <span
          key={s.shape}
          className={`smart-drift pointer-events-none absolute select-none ${s.className}`}
          style={{ animationDelay: s.delay }}
          aria-hidden
        >
          {s.shape}
        </span>
      ))}

      <div className="relative flex items-center justify-between gap-2">
        <Link to="/student/quizzes" className="flex min-h-11 items-center gap-1 text-base font-extrabold text-white/90">
          <ChevronLeft className="h-[22px] w-[22px]" strokeWidth={2.5} />
          Mashq
        </Link>
        {game.isOpen && <MusicPicker />}
      </div>

      <div className="relative flex grow flex-col items-center justify-center gap-4 py-6 text-center">
        <span className="smart-bob text-[76px] leading-none drop-shadow-lg" aria-hidden>
          🎮
        </span>
        <span className="rounded-full bg-white/20 px-3.5 py-1 text-[13px] font-extrabold tracking-wide">
          SMART · {game.kind === 'VOCABULARY' ? 'Soʻz oʻyini' : 'Test oʻyini'}
        </span>
        <h1 className="smart-pop font-tg-display text-[40px] font-bold leading-[1.05] drop-shadow-md">{game.title}</h1>
        <div className="grid w-full grid-cols-3 gap-2">
          <IntroTile value={game.questionCount} label="savol" />
          <IntroTile value={`${game.secondsPerQuestion} s`} label="har biriga" />
          <IntroTile value={game.maxPoints} label="ball" />
        </div>
        <ul className="flex w-full flex-col gap-2 rounded-[22px] bg-white/12 p-4 text-left text-[15px] font-bold backdrop-blur-sm">
          <li>⚡ Qancha tez toʻgʻri javob bersang, shuncha koʻp hisob</li>
          <li>🔥 Ketma-ket 3 ta toʻgʻri javob — qoʻshimcha hisob</li>
          <li>☝️ Faqat bir marta oʻynash mumkin</li>
          {game.deadline && <li>⏳ {formatDateTime(game.deadline)} gacha</li>}
        </ul>
      </div>

      <div className="relative flex flex-col items-center gap-3">
        {game.isOpen ? (
          <>
            {music.blocked && !music.muted && <span className="text-[13px] font-bold text-white/80">🔈 Musiqa uchun ekranga bosing</span>}
            <button
              type="button"
              onClick={onReady}
              className="smart-breathe min-h-16 w-full rounded-[22px] bg-tg-sun px-4 font-tg-display text-[22px] font-bold text-tg-ink active:translate-y-1"
            >
              Tayyorman, boshladik! ▶
            </button>
          </>
        ) : (
          <p className="rounded-[18px] bg-white/15 px-4 py-3 text-center text-[15px] font-bold">Bu oʻyin yopilgan.</p>
        )}
      </div>
    </div>
  )
}

/** Top-right corner: one round button per lobby tune, and sound on/off. */
function MusicPicker() {
  const music = useSmartMusic()
  const on = music.playing && !music.muted && !music.blocked
  return (
    <div className="flex items-center gap-1 rounded-full bg-black/20 p-1 backdrop-blur-sm" role="group" aria-label="Musiqa">
      <span className={`smart-eq mx-1.5 flex h-3.5 items-end gap-[3px] text-tg-sun ${on ? '' : 'opacity-40 [&>span]:[animation:none]'}`} aria-hidden>
        <span />
        <span />
        <span />
      </span>
      {LOBBY_TRACKS.map((t) => {
        const chosen = music.lobby === t.n
        return (
          <button
            key={t.n}
            type="button"
            title={t.label}
            aria-label={`Musiqa: ${t.label}`}
            aria-pressed={chosen}
            onClick={() => {
              haptic('tap')
              if (music.muted) smartMusic.setMuted(false)
              smartMusic.lobby(t.n)
            }}
            className={`flex h-9 w-9 items-center justify-center rounded-full text-lg transition ${
              chosen ? 'scale-110 bg-white shadow-md' : 'bg-white/10 opacity-80'
            }`}
          >
            {t.emoji}
          </button>
        )
      })}
      <SoundToggle className="h-9 w-9 bg-white/10 text-white" />
    </div>
  )
}

function SoundToggle({ className }: { className: string }) {
  const music = useSmartMusic()
  // Refused by the phone until a tap: shown as off, and this tap turns it on.
  const silent = music.muted || music.blocked
  return (
    <button
      type="button"
      aria-label={silent ? 'Ovozni yoqish' : 'Ovozni oʻchirish'}
      aria-pressed={silent}
      onClick={() => {
        haptic('tap')
        if (music.blocked && !music.muted) smartMusic.unlock()
        else smartMusic.setMuted(!music.muted)
      }}
      className={`flex items-center justify-center rounded-full ${className}`}
    >
      {silent ? <VolumeX className="h-[18px] w-[18px]" strokeWidth={2.5} /> : <Volume2 className="h-[18px] w-[18px]" strokeWidth={2.5} />}
    </button>
  )
}

function IntroTile({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="flex flex-col rounded-[16px] bg-white/15 py-2.5">
      <span className="font-tg-display text-2xl font-bold leading-none">{value}</span>
      <span className="text-xs font-bold text-tg-grape-soft">{label}</span>
    </div>
  )
}

function Countdown({ n }: { n: number }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-linear-to-br from-tg-grape via-tg-grape-2 to-tg-blue text-white">
      <span className="text-xl font-extrabold text-tg-grape-soft">Tayyormisan?</span>
      <span key={n} className="smart-pop font-tg-display text-[140px] font-bold leading-none text-tg-sun">
        {n}
      </span>
    </div>
  )
}

/** Time left, ticking a few times a second -- the bar itself slides smoothly with CSS. */
function useTimeLeft(ms: number, onUp: () => void) {
  const [left, setLeft] = useState(ms)
  const upRef = useRef(onUp)
  upRef.current = onUp
  useEffect(() => {
    const endsAt = Date.now() + ms
    let fired = false
    const tick = window.setInterval(() => {
      const rest = Math.max(0, endsAt - Date.now())
      setLeft(rest)
      if (rest === 0 && !fired) {
        fired = true
        upRef.current()
      }
    }, 200)
    return () => window.clearInterval(tick)
  }, [ms])
  return left
}

function QuestionView({ q, busy, onAnswer }: { q: Question; busy: boolean; onAnswer: (optionId: string | null) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const limit = q.secondsPerQuestion * 1000
  // Time ran out before a tap: that's an answer too (a missed one).
  const left = useTimeLeft(q.remainingMs, () => {
    smartMusic.stop(150)
    if (picked === null && !busy) onAnswer(null)
  })

  // This question's track, joined where the clock is (a question picked up mid-way).
  const { secondsPerQuestion, index, remainingMs } = q
  useEffect(() => {
    smartMusic.question(secondsPerQuestion, index, secondsPerQuestion * 1000 - remainingMs)
  }, [secondsPerQuestion, index, remainingMs])
  const [barWidth, setBarWidth] = useState((q.remainingMs / limit) * 100)

  // Start the bar where the clock is, then let it slide to empty over the time left.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setBarWidth(0))
    return () => cancelAnimationFrame(frame)
  }, [])

  const seconds = Math.ceil(left / 1000)
  const urgent = seconds <= 5
  const long = q.question.options.some((o) => o.text.length > 18)

  return (
    <div className="flex min-h-screen flex-col gap-4 bg-tg-cream px-[18px] pb-8 pt-4">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-tg-ink px-3 py-1 font-tg-display text-[15px] font-bold text-white tabular-nums">
          {q.index + 1}/{q.total}
        </span>
        {q.streak >= 2 && (
          <span className="rounded-full bg-tg-peach px-3 py-1 text-[13px] font-extrabold text-tg-rust">
            <span className="smart-flicker">🔥</span> {q.streak}
          </span>
        )}
        <span className="ml-auto rounded-full bg-tg-sun px-3 py-1 font-tg-display text-[15px] font-bold tabular-nums text-tg-ink">
          {q.score.toLocaleString('ru-RU')}
        </span>
        <SoundToggle className="h-8 w-8 bg-tg-sand text-tg-ink" />
      </div>

      <div className="flex items-center gap-3">
        <div className="h-3.5 grow overflow-hidden rounded-full bg-tg-sand">
          <div
            className={`h-full rounded-full ${urgent ? 'bg-tg-cherry' : 'bg-tg-leaf'}`}
            style={{ width: `${barWidth}%`, transition: `width ${q.remainingMs}ms linear, background-color 300ms` }}
          />
        </div>
        <span className={`w-9 text-right font-tg-display text-2xl font-bold tabular-nums ${urgent ? 'text-tg-cherry' : 'text-tg-ink'}`}>
          {seconds}
        </span>
      </div>

      <section className="smart-pop flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-[28px] border-2 border-tg-line bg-white px-5 py-6 text-center">
        <span className="text-[13px] font-extrabold text-tg-muted">
          {q.gameKind === 'VOCABULARY' ? 'Tarjimasini top' : 'Toʻgʻri javobni tanla'}
        </span>
        <span className="font-tg-display text-[30px] font-semibold leading-tight">{q.question.text}</span>
      </section>

      <div className={`grid gap-3 ${long ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {q.question.options.map((option, i) => {
          const tile = TILES[i % TILES.length]
          const dim = picked !== null && picked !== option.id
          return (
            <button
              key={option.id}
              type="button"
              disabled={busy || picked !== null}
              onClick={() => {
                smartMusic.stop(250)
                setPicked(option.id)
                onAnswer(option.id)
              }}
              style={{ animationDelay: `${i * 70}ms` }}
              className={`smart-rise flex min-h-[84px] items-center gap-3 rounded-[22px] px-4 py-3 text-left shadow-[0_5px_0_rgba(31,42,68,0.25)] transition active:translate-y-1 active:shadow-none ${tile.bg} ${tile.fg} ${
                dim ? 'opacity-35' : ''
              }`}
            >
              <span className="text-2xl leading-none opacity-80" aria-hidden>
                {tile.shape}
              </span>
              <span className="text-lg font-extrabold leading-snug">{option.text}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Feedback({ q, picked, outcome, onNext }: { q: Question; picked: string | null; outcome: SmartAnswerResult; onNext: () => void }) {
  const right = q.question.options.find((o) => o.id === outcome.correctOptionId)
  const timedOut = picked === null
  return (
    <button
      type="button"
      onClick={onNext}
      className={`flex min-h-screen w-full flex-col items-center justify-center gap-4 px-8 text-center text-white ${
        outcome.isCorrect ? 'bg-tg-leaf' : timedOut ? 'bg-tg-orange' : 'bg-tg-cherry'
      }`}
    >
      <span
        className={`flex h-28 w-28 items-center justify-center rounded-full bg-white/20 font-tg-display text-6xl font-bold ${
          outcome.isCorrect ? 'smart-pop' : 'smart-shake'
        }`}
        aria-hidden
      >
        {outcome.isCorrect ? '✓' : timedOut ? '⏰' : '✗'}
      </span>
      <span className="font-tg-display text-[38px] font-bold leading-none">
        {outcome.isCorrect ? 'Toʻgʻri!' : timedOut ? 'Vaqt tugadi' : 'Notoʻgʻri'}
      </span>
      {outcome.isCorrect ? (
        <span className="smart-float font-tg-display text-[44px] font-bold text-tg-sun">+{outcome.gained}</span>
      ) : (
        right && (
          <span className="rounded-[18px] bg-white/20 px-4 py-2 text-lg font-extrabold">
            Toʻgʻri javob: {right.text}
          </span>
        )
      )}
      {outcome.streak >= 3 && (
        <span className="smart-pop rounded-full bg-white px-4 py-1.5 text-base font-extrabold text-tg-rust">
          <span className="smart-flicker">🔥</span> {outcome.streak} ta ketma-ket!
        </span>
      )}
      <span className="mt-2 text-sm font-bold text-white/80">Hisob: {outcome.score.toLocaleString('ru-RU')} · bosing</span>
    </button>
  )
}

const CONFETTI_COLORS = ['#FFD43B', '#3B5BDB', '#B42318', '#2F9E44', '#7048E8', '#F08C00']

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.8,
        duration: 2.2 + Math.random() * 1.6,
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

const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' }

function Finished({ result, onDone }: { result: SmartPlayResult; onDone: () => void }) {
  const share = result.maxScore ? result.score / result.maxScore : 0
  const cheer = share >= 0.8 ? 'Ajoyib! 🌟' : share >= 0.5 ? 'Zoʻr! 👏' : result.correctCount > 0 ? 'Yaxshi urinish! 💪' : 'Keyingisida albatta! 🙂'

  return (
    <Screen>
      {result.correctCount > 0 && <Confetti />}
      <section className="smart-pop relative flex flex-col items-center gap-2 overflow-hidden rounded-[32px] bg-linear-to-br from-tg-grape via-tg-grape-2 to-tg-blue px-5 py-7 text-center text-white">
        <span className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-tg-sun/30" aria-hidden />
        <span className="relative text-sm font-extrabold text-tg-grape-soft">{result.title}</span>
        <span className="relative font-tg-display text-[30px] font-bold">{cheer}</span>
        <span className="relative font-tg-display text-[56px] font-bold leading-none tabular-nums text-tg-sun">
          {result.score.toLocaleString('ru-RU')}
        </span>
        <span className="relative text-sm font-bold text-tg-grape-soft">hisob</span>
        <div className="relative mt-2 grid w-full grid-cols-3 gap-2">
          <IntroTile value={`${result.correctCount}/${result.total}`} label="toʻgʻri" />
          <IntroTile value={`🔥 ${result.bestStreak}`} label="eng uzun seriya" />
          <IntroTile value={`+${result.points}`} label="ball" />
        </div>
      </section>

      {result.place != null && (
        <section className="flex flex-col gap-3 rounded-[28px] border-2 border-tg-line bg-white p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-tg-display text-[22px] font-semibold">Guruhda {result.place}-oʻrin</h2>
            <span className="text-[13px] font-bold text-tg-muted">{result.playedCount} ta oʻynadi</span>
          </div>
          <ol className="flex flex-col gap-1.5">
            {result.board.map((row) => (
              <li
                key={row.name + row.place}
                className={`flex items-center gap-3 rounded-[16px] px-3 py-2 ${row.isMe ? 'bg-tg-grape-soft ring-2 ring-inset ring-tg-grape-2' : 'bg-tg-cream'}`}
              >
                <span className="w-8 text-center font-tg-display text-lg font-bold">{MEDALS[row.place] ?? row.place}</span>
                <span className={`min-w-0 grow truncate text-base font-extrabold ${row.isMe ? 'text-tg-grape' : ''}`}>
                  {row.name}
                  {row.isMe && <span className="ml-1.5 text-[13px] font-bold text-tg-grape-2">(men)</span>}
                </span>
                <span className="font-tg-display text-lg font-semibold tabular-nums">{row.score.toLocaleString('ru-RU')}</span>
              </li>
            ))}
          </ol>
          {result.playedCount < 2 && <p className="text-[13px] font-bold text-tg-muted">Doʻstlaring oʻynagan sari jadval toʻlib boradi.</p>}
        </section>
      )}

      {result.review ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-tg-display text-[22px] font-semibold">Javoblar</h2>
          {result.review.map((r, i) => (
            <div key={i} className={`rounded-[18px] p-3 ${r.isCorrect ? 'bg-tg-leaf-soft' : 'bg-tg-cherry-soft'}`}>
              <p className="text-[15px] font-extrabold">
                {i + 1}. {r.text}
              </p>
              <p className="text-sm font-bold text-tg-body">
                {r.isCorrect ? '✓' : '✗'} {r.chosen ?? 'Javob berilmadi'}
                {!r.isCorrect && ` · toʻgʻrisi: ${r.correct}`}
              </p>
            </div>
          ))}
        </section>
      ) : (
        <p className="text-center text-[13px] font-bold text-tg-muted">Toʻgʻri javoblar oʻyin yopilgach shu yerda chiqadi.</p>
      )}

      <BigButton onClick={onDone}>Mashqqa qaytish</BigButton>
    </Screen>
  )
}
