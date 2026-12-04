import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { miniApi } from '../api'
import { DayBadge, Empty, ErrorState, Loading, Screen, Section } from '../components/kit'
import { formatDateTime } from '../format'
import type { MiniQuiz, MiniSmartGame } from '../types'

function QuizStatus({ quiz }: { quiz: MiniQuiz }) {
  const pill = 'rounded-full px-2.5 py-0.5 text-[13px] font-extrabold'
  if (quiz.attempt?.completed) {
    return (
      <span className={`${pill} bg-tg-leaf-soft text-tg-leaf-dark`}>
        {quiz.attempt.correctCount}/{quiz.questionCount} · +{quiz.attempt.points} ball
      </span>
    )
  }
  if (quiz.isOpen) return <span className={`${pill} bg-tg-blue-soft text-tg-blue-dark`}>{quiz.attempt ? 'Davom ettiring' : 'Ochiq'}</span>
  return <span className={`${pill} bg-tg-sand text-tg-muted`}>Oʻtkazib yuborilgan</span>
}

export function QuizzesPage() {
  const quizzes = useQuery({ queryKey: ['mini', 'quizzes'], queryFn: miniApi.quizzes })

  if (quizzes.isLoading) return <Loading />
  if (quizzes.error || !quizzes.data) {
    return (
      <Screen title="Mashq">
        <ErrorState error={quizzes.error} onRetry={() => quizzes.refetch()} />
      </Screen>
    )
  }

  const open = quizzes.data.filter((q) => q.isOpen && !q.attempt?.completed)
  const past = quizzes.data.filter((q) => !(q.isOpen && !q.attempt?.completed))

  return (
    <Screen title="Mashq" subtitle="Testlar va oʻyinlar bilan bilimingni mustahkamla">
      <SmartSection />
      <PracticeSection />

      <Section title="Testlar">
        {open.length === 0 ? (
          <Empty icon={<span className="text-4xl">🧠</span>} title="Hozircha ochiq test yoʻq" hint="Yangi test yuborilganda bot xabar beradi." />
        ) : (
          open.map((quiz) => (
            <Link
              key={quiz.id}
              to={`/student/quizzes/${quiz.id}`}
              className="flex flex-col gap-2 rounded-[28px] bg-tg-blue-soft p-[18px] active:scale-[0.99]"
            >
              <span className="font-tg-display text-[22px] font-semibold leading-tight">{quiz.title}</span>
              <span className="text-sm font-bold text-tg-body">
                {quiz.questionCount} ta savol · {quiz.maxPoints} ball
                {quiz.deadline && ` · ${formatDateTime(quiz.deadline)} gacha`}
              </span>
              <span className="mt-1 rounded-2xl bg-tg-blue p-3.5 text-center text-[17px] font-extrabold text-white">
                {quiz.attempt ? 'Davom ettirish' : 'Boshlash'}
              </span>
            </Link>
          ))
        )}
      </Section>

      {past.length > 0 && (
        <Section title="Oldingi testlar">
          {past.map((quiz) => (
            <Link
              key={quiz.id}
              to={`/student/quizzes/${quiz.id}`}
              className="flex items-center gap-3 rounded-[22px] border-2 border-tg-line bg-white p-3.5 active:scale-[0.99]"
            >
              <DayBadge date={new Date(quiz.date)} />
              <div className="flex min-w-0 grow flex-col items-start gap-1.5">
                <span className="truncate text-base font-extrabold">{quiz.title}</span>
                <QuizStatus quiz={quiz} />
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-tg-faint" strokeWidth={2.5} />
            </Link>
          ))}
        </Section>
      )}
    </Screen>
  )
}

/** A game's state for this student, as a small pill. */
function SmartStatus({ game }: { game: MiniSmartGame }) {
  const pill = 'rounded-full px-2.5 py-0.5 text-[13px] font-extrabold'
  if (game.play?.completed) {
    return (
      <span className={`${pill} bg-tg-leaf-soft text-tg-leaf-dark`}>
        {game.play.correctCount}/{game.questionCount} · +{game.play.points} ball
      </span>
    )
  }
  if (game.isOpen) {
    return game.play ? (
      <span className={`${pill} bg-tg-blue-soft text-tg-blue-dark`}>Davom ettiring</span>
    ) : (
      <span className={`${pill} bg-tg-sun text-tg-ink`}>Yangi!</span>
    )
  }
  return <span className={`${pill} bg-tg-sand text-tg-muted`}>Oʻtkazib yuborilgan</span>
}

/**
 * SMART: the teacher's Kahoot-style games. The big card invites to the newest game not played
 * yet; every game is listed under it with how it went.
 */
function SmartSection() {
  const games = useQuery({ queryKey: ['mini', 'smart-games'], queryFn: miniApi.smartGames })
  const list = games.data ?? []
  const waiting = list.find((g) => g.isOpen && !g.play?.completed)

  return (
    <Section title="SMART oʻyinlar">
      <Link
        to={waiting ? `/student/smart/${waiting.id}` : '#'}
        onClick={(e) => {
          if (!waiting) e.preventDefault()
        }}
        className="relative flex items-center gap-4 overflow-hidden rounded-[28px] bg-linear-to-br from-tg-grape via-tg-grape-2 to-tg-blue p-5 text-white active:scale-[0.99]"
      >
        {/* Soft sun-coloured bubbles behind, for a playful look. */}
        <span className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-tg-sun/30" aria-hidden />
        <span className="absolute -bottom-10 right-16 h-20 w-20 rounded-full bg-white/15" aria-hidden />
        <span className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-[20px] bg-white/20 text-4xl" aria-hidden>
          🎮
        </span>
        <span className="relative flex min-w-0 grow flex-col items-start gap-1">
          <span className="font-tg-display text-[28px] font-bold leading-none">SMART</span>
          {waiting ? (
            <>
              <span className="line-clamp-1 text-[15px] font-extrabold">{waiting.title}</span>
              <span className="mt-1 rounded-full bg-tg-sun px-3 py-1 text-[13px] font-extrabold text-tg-ink">
                {waiting.play ? 'Davom ettirish ▶' : 'Oʻynash ▶'}
              </span>
            </>
          ) : (
            <span className="text-sm font-bold text-tg-grape-soft">
              {games.isLoading ? 'Yuklanmoqda…' : 'Ustoz yangi oʻyin yuborganda shu yerda chiqadi'}
            </span>
          )}
        </span>
      </Link>

      {list.map((game) => (
        <Link
          key={game.id}
          to={`/student/smart/${game.id}`}
          className="flex items-center gap-3 rounded-[22px] border-2 border-tg-line bg-white p-3.5 active:scale-[0.99]"
        >
          <span className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-2xl bg-tg-grape-soft text-2xl" aria-hidden>
            {game.kind === 'VOCABULARY' ? '🔤' : '🧠'}
          </span>
          <div className="flex min-w-0 grow flex-col items-start gap-1.5">
            <span className="w-full truncate text-base font-extrabold">{game.title}</span>
            <SmartStatus game={game} />
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-tg-faint" strokeWidth={2.5} />
        </Link>
      ))}
    </Section>
  )
}

/**
 * Har kungi mashq: practice that is always there and worth no points -- Kunlik 5 for a streak,
 * Takrorlash for what was got wrong, Juftini top for fun.
 */
function PracticeSection() {
  const practice = useQuery({ queryKey: ['mini', 'practice'], queryFn: miniApi.practice })
  const p = practice.data

  return (
    <Section title="Har kungi mashq">
      <Link
        to="/student/practice/daily"
        className="relative flex items-center gap-4 overflow-hidden rounded-[28px] bg-linear-to-br from-tg-orange via-tg-cherry to-tg-grape-2 p-5 text-white active:scale-[0.99]"
      >
        <span className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-tg-sun/30" aria-hidden />
        <span className="relative flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-[20px] bg-white/20" aria-hidden>
          <span className={`text-3xl leading-none ${p && p.streak > 0 ? 'smart-flicker' : 'grayscale'}`}>🔥</span>
          <span className="font-tg-display text-[15px] font-bold leading-none">{p?.streak ?? 0}</span>
        </span>
        <span className="relative flex min-w-0 grow flex-col items-start gap-1">
          <span className="font-tg-display text-[26px] font-bold leading-none">Kunlik 5</span>
          <span className="text-sm font-bold text-white/85">
            {p?.doneToday ? 'Bugungisi bajarildi ✓ — yana oʻynasa ham boʻladi' : '5 ta savol · 1 daqiqa'}
          </span>
          {!p?.doneToday && (
            <span className="mt-1 rounded-full bg-tg-sun px-3 py-1 text-[13px] font-extrabold text-tg-ink">
              {p && p.streak > 0 ? `Olovni oʻchirma! ▶` : 'Boshlash ▶'}
            </span>
          )}
        </span>
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <Link to="/student/practice/review" className="relative flex flex-col gap-1.5 rounded-[24px] border-2 border-tg-line bg-white p-4 active:scale-[0.99]">
          {p && p.dueCount > 0 && (
            <span className="absolute right-3 top-3 rounded-full bg-tg-cherry px-2 py-0.5 text-[12px] font-extrabold text-white">{p.dueCount}</span>
          )}
          <span className="text-3xl" aria-hidden>
            🧠
          </span>
          <span className="font-tg-display text-[19px] font-semibold leading-tight">Takrorlash</span>
          <span className="text-[13px] font-bold text-tg-muted">
            {!p ? ' ' : p.dueCount > 0 ? `${p.dueCount} ta kutmoqda` : p.masteredCount > 0 ? `${p.masteredCount} ta oʻrganildi` : 'Xatolaring shu yerda'}
          </span>
        </Link>
        <Link to="/student/practice/match" className="flex flex-col gap-1.5 rounded-[24px] border-2 border-tg-line bg-white p-4 active:scale-[0.99]">
          <span className="text-3xl" aria-hidden>
            🃏
          </span>
          <span className="font-tg-display text-[19px] font-semibold leading-tight">Juftini top</span>
          <span className="text-[13px] font-bold text-tg-muted">{p ? `${p.wordCount} ta soʻzdan` : ' '}</span>
        </Link>
      </div>
    </Section>
  )
}
