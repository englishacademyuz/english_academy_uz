import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { miniApi } from '../api'
import { GameLobby } from '../components/GameLobby'
import { ErrorState } from '../components/kit'
import { formatDateTime } from '../format'
import type { MiniSmartGame } from '../types'

/**
 * Oʻyinlar: one lobby for every game -- the teacher's SMART games and the practice games that are
 * always there -- with the lobby music playing. The student picks a game here; one with nothing
 * to play right now says so.
 */
export function GamesPage() {
  const smart = useQuery({ queryKey: ['mini', 'smart-games'], queryFn: miniApi.smartGames })
  const practice = useQuery({ queryKey: ['mini', 'practice'], queryFn: miniApi.practice })
  const games = smart.data ?? []
  const fresh = games.filter((g) => g.isOpen && !g.play?.completed)
  const p = practice.data

  return (
    <GameLobby back={{ to: '/student/quizzes', label: 'Mashq' }}>
      <header className="relative mt-4 flex flex-col items-center gap-1 text-center">
        <span className="smart-bob text-[56px] leading-none drop-shadow-lg" aria-hidden>
          🎮
        </span>
        <h1 className="font-tg-display text-[36px] font-bold leading-tight drop-shadow-md">Oʻyinlar</h1>
        <p className="text-[15px] font-bold text-white/80">Oʻyinni tanla va boshla!</p>
      </header>

      {(smart.error || practice.error) && (
        <div className="relative mt-4 rounded-[22px] bg-white p-3 text-tg-ink">
          <ErrorState
            error={smart.error ?? practice.error}
            onRetry={() => {
              smart.refetch()
              practice.refetch()
            }}
          />
        </div>
      )}

      <div className="relative mt-6 grid grid-cols-2 gap-3">
        <GameTile
          to="/student/games/smart"
          wide
          emoji="🏆"
          title="SMART"
          tone="from-tg-sun to-tg-orange text-tg-ink"
          note={
            smart.isLoading
              ? 'Yuklanmoqda…'
              : fresh.length > 0
                ? `${fresh.length} ta yangi oʻyin · ball beriladi`
                : games.length > 0
                  ? 'Yangi oʻyin yoʻq · natijalarni koʻr'
                  : 'Ustoz oʻyin yuborganda ochiladi'
          }
          badge={fresh.length > 0 ? 'Yangi!' : undefined}
          disabled={!smart.isLoading && games.length === 0}
        />
        <GameTile
          to="/student/practice/daily"
          emoji="🔥"
          title="Kunlik 5"
          tone="from-tg-orange to-tg-cherry text-white"
          note={!p ? ' ' : p.doneToday ? `Bajarildi ✓ · ${p.streak} kun` : p.streak > 0 ? `${p.streak} kun ketma-ket` : '5 ta savol'}
        />
        <GameTile
          to="/student/practice/review"
          emoji="🧠"
          title="Takrorlash"
          tone="from-tg-grape-2 to-tg-blue text-white"
          note={!p ? ' ' : p.dueCount > 0 ? `${p.dueCount} ta kutmoqda` : 'Hozircha yoʻq'}
          badge={p && p.dueCount > 0 ? String(p.dueCount) : undefined}
          dim={!!p && p.dueCount === 0}
        />
        <GameTile
          to="/student/practice/match"
          wide
          emoji="🃏"
          title="Juftini top"
          tone="from-tg-leaf to-tg-blue text-white"
          note={p ? `${p.wordCount} ta soʻzdan · kartalarni juftla` : ' '}
        />
      </div>

      <p className="relative mt-auto pt-6 text-center text-[13px] font-bold text-white/70">Ball faqat SMART oʻyinlarida beriladi.</p>
    </GameLobby>
  )
}

function GameTile({
  to,
  emoji,
  title,
  note,
  tone,
  badge,
  wide,
  dim,
  disabled,
}: {
  to: string
  emoji: string
  title: string
  note: ReactNode
  tone: string
  badge?: string
  wide?: boolean
  /** Nothing to play just now, but it still opens. */
  dim?: boolean
  /** Nothing there at all: it doesn't open. */
  disabled?: boolean
}) {
  const body = (
    <>
      {badge && (
        <span className="absolute right-3 top-3 rounded-full bg-white px-2.5 py-0.5 text-[12px] font-extrabold text-tg-cherry shadow">{badge}</span>
      )}
      <span className="text-[40px] leading-none drop-shadow" aria-hidden>
        {emoji}
      </span>
      <span className="font-tg-display text-[22px] font-bold leading-tight">{title}</span>
      <span className="text-[13px] font-extrabold opacity-85">{note}</span>
    </>
  )
  const className = `smart-rise relative flex flex-col items-start gap-1.5 rounded-[24px] bg-linear-to-br p-4 shadow-[0_5px_0_rgba(0,0,0,0.18)] ${tone} ${
    wide ? 'col-span-2' : ''
  } ${dim || disabled ? 'opacity-60' : ''}`

  if (disabled) {
    return (
      <div className={className} aria-disabled>
        {body}
      </div>
    )
  }
  return (
    <Link to={to} className={`${className} active:translate-y-1 active:shadow-none`}>
      {body}
    </Link>
  )
}

/** A SMART game's state for this student, as a small pill. */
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
  return <span className={`${pill} bg-white/25 text-white`}>Oʻtkazib yuborilgan</span>
}

/** The teacher's SMART games, in the same lobby: new ones first. */
export function SmartGamesPage() {
  const smart = useQuery({ queryKey: ['mini', 'smart-games'], queryFn: miniApi.smartGames })
  const games = smart.data ?? []
  const open = games.filter((g) => g.isOpen && !g.play?.completed)
  const rest = games.filter((g) => !(g.isOpen && !g.play?.completed))

  return (
    <GameLobby back={{ to: '/student/games', label: 'Oʻyinlar' }}>
      <header className="relative mt-3 flex flex-col items-center gap-1 text-center">
        <span className="text-[48px] leading-none drop-shadow-lg" aria-hidden>
          🏆
        </span>
        <h1 className="font-tg-display text-[32px] font-bold leading-tight drop-shadow-md">SMART</h1>
        <p className="text-[15px] font-bold text-white/80">Ustozingning oʻyinlari — tez va toʻgʻri javob ber, ball yut!</p>
      </header>

      {smart.error && (
        <div className="relative mt-4 rounded-[22px] bg-white p-3 text-tg-ink">
          <ErrorState error={smart.error} onRetry={() => smart.refetch()} />
        </div>
      )}

      <div className="relative mt-5 flex flex-col gap-2.5">
        {!smart.isLoading && games.length === 0 && (
          <p className="rounded-[22px] bg-white/15 px-4 py-6 text-center text-[15px] font-bold">Ustoz yangi oʻyin yuborganda shu yerda chiqadi.</p>
        )}
        {[...open, ...rest].map((game, i) => (
          <Link
            key={game.id}
            to={`/student/smart/${game.id}`}
            style={{ animationDelay: `${i * 50}ms` }}
            className={`smart-rise flex items-center gap-3 rounded-[22px] p-3.5 active:scale-[0.99] ${
              open.includes(game) ? 'bg-white text-tg-ink shadow-[0_5px_0_rgba(0,0,0,0.18)]' : 'bg-white/15 text-white'
            }`}
          >
            <span
              className={`flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-2xl text-2xl ${open.includes(game) ? 'bg-tg-grape-soft' : 'bg-white/15'}`}
              aria-hidden
            >
              {game.kind === 'VOCABULARY' ? '🔤' : '🧠'}
            </span>
            <div className="flex min-w-0 grow flex-col items-start gap-1">
              <span className="w-full truncate text-base font-extrabold">{game.title}</span>
              <SmartStatus game={game} />
              {open.includes(game) && game.deadline && (
                <span className="text-[12px] font-bold text-tg-muted">{formatDateTime(game.deadline)} gacha</span>
              )}
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 opacity-60" strokeWidth={2.5} />
          </Link>
        ))}
      </div>
    </GameLobby>
  )
}
