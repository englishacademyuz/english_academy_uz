import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { MusicPicker, useBackgroundMusic } from './MusicControls'

/**
 * The games' lobby look: a slowly shifting purple-blue background with the answer shapes drifting
 * about, a way back, and the music picker in the corner. The lobby tune plays while it's open and
 * carries on into the next lobby screen or game without starting over.
 */

const LOBBY_SHAPES = [
  { shape: '▲', className: 'left-[6%] top-[14%] text-5xl text-tg-cherry/70', delay: '0s' },
  { shape: '◆', className: 'right-[8%] top-[30%] text-4xl text-tg-sun/70', delay: '-2s' },
  { shape: '●', className: 'left-[12%] top-[58%] text-4xl text-tg-leaf/70', delay: '-4s' },
  { shape: '■', className: 'right-[14%] top-[66%] text-5xl text-white/25', delay: '-6s' },
  { shape: '★', className: 'left-[44%] top-[6%] text-3xl text-white/30', delay: '-3s' },
  { shape: '♥', className: 'right-[30%] bottom-[8%] text-3xl text-tg-orange/60', delay: '-5s' },
]

export function GameLobby({ back, children }: { back: { to: string; label: string }; children: ReactNode }) {
  useBackgroundMusic()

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

      <div className="relative z-10 flex items-center justify-between gap-2">
        <Link to={back.to} className="flex min-h-11 items-center gap-1 text-base font-extrabold text-white/90">
          <ChevronLeft className="h-[22px] w-[22px]" strokeWidth={2.5} />
          {back.label}
        </Link>
        <MusicPicker />
      </div>

      {children}
    </div>
  )
}
