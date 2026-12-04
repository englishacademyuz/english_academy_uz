import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { LOBBY_TRACKS, smartMusic, useSmartMusic } from '../smartMusic'
import { haptic } from '../telegram'

/**
 * The lobby tunes as background music, and the controls to pick one or turn the sound off --
 * shared by the SMART lobby and the practice games. The choice is remembered on the phone.
 */

/**
 * Plays the chosen lobby tune while the screen is open (softer under a game). Where the phone
 * wants a tap before any sound, the first tap anywhere starts it.
 */
export function useBackgroundMusic(enabled = true, volume = 1) {
  useEffect(() => {
    if (!enabled) return
    smartMusic.lobby(undefined, volume)
    const onTap = () => smartMusic.unlock()
    document.addEventListener('pointerdown', onTap)
    return () => {
      document.removeEventListener('pointerdown', onTap)
      // Carried on if the next screen plays it too (the games lobby → a game).
      smartMusic.release()
    }
  }, [enabled, volume])
}

/** Three little bars that bounce while the music plays. */
function Equalizer({ on, className }: { on: boolean; className: string }) {
  return (
    <span className={`smart-eq flex h-3.5 items-end gap-[3px] ${className} ${on ? '' : 'opacity-40 [&>span]:[animation:none]'}`} aria-hidden>
      <span />
      <span />
      <span />
    </span>
  )
}

function TuneButtons({ light }: { light: boolean }) {
  const music = useSmartMusic()
  return (
    <>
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
              chosen ? (light ? 'scale-110 bg-tg-sun shadow-md' : 'scale-110 bg-white shadow-md') : light ? 'bg-tg-sand opacity-80' : 'bg-white/10 opacity-80'
            }`}
          >
            {t.emoji}
          </button>
        )
      })}
    </>
  )
}

export function SoundToggle({ className }: { className: string }) {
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

/** The SMART lobby's corner: every tune in sight, and sound on/off (on a dark background). */
export function MusicPicker() {
  const music = useSmartMusic()
  const on = music.playing && !music.muted && !music.blocked
  return (
    <div className="flex items-center gap-1 rounded-full bg-black/20 p-1 backdrop-blur-sm" role="group" aria-label="Musiqa">
      <Equalizer on={on} className="mx-1.5 text-tg-sun" />
      <TuneButtons light={false} />
      <SoundToggle className="h-9 w-9 bg-white/10 text-white" />
    </div>
  )
}

/**
 * A game screen's corner, where there's little room: one round button with the tune playing;
 * a tap opens the tunes and sound on/off.
 */
export function MusicMenu() {
  const music = useSmartMusic()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const on = music.playing && !music.muted && !music.blocked
  const tune = LOBBY_TRACKS.find((t) => t.n === music.lobby) ?? LOBBY_TRACKS[0]

  // A tap anywhere else closes it.
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-label="Musiqa"
        aria-expanded={open}
        onClick={() => {
          haptic('tap')
          // A first tap where the phone held the sound back just starts it.
          if (music.blocked && !music.muted) smartMusic.unlock()
          setOpen((o) => !o)
        }}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full text-lg ${on ? 'bg-tg-sun' : 'bg-tg-sand'}`}
      >
        <span className={on ? '' : 'grayscale'}>{music.muted || music.blocked ? '🔇' : tune.emoji}</span>
        {on && <Equalizer on className="absolute -bottom-1 -right-1 rounded-full bg-tg-ink px-1 py-0.5 text-tg-sun [&>span]:!h-2 [&>span]:!w-[2px]" />}
      </button>
      {open && (
        <div
          className="smart-pop absolute right-0 top-12 z-40 flex items-center gap-1 rounded-full border-2 border-tg-line bg-white p-1 shadow-lg"
          role="group"
          aria-label="Musiqani tanlash"
        >
          <TuneButtons light />
          <SoundToggle className="h-9 w-9 bg-tg-sand text-tg-ink" />
        </div>
      )}
    </div>
  )
}
