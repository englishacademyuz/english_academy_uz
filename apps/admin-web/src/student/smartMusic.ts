import { useSyncExternalStore } from 'react'
import { smartTrackFor, type SmartTrackSeconds } from '@tashkurgan/shared'

/**
 * The games' music: the lobby tunes, one after another and round again (the child picks where to
 * start, or skips to another), then, in a SMART game, on every question a track at least as long
 * as the question's time: a 20-second question gets the 20-second track, a 12-second one the
 * 20-second track too (it simply stops at the answer). A question over a minute -- longer than
 * any track -- plays a lobby tune, on a loop. The tracks of one length take turns: question 1
 * gets the first, question 2 the second, and round again.
 *
 * One audio element plays everything. Phones only let sound start from a tap, and once a tap
 * has started an element it may go on to play other tracks by itself -- so the lobby's tap
 * ("Tayyorman") unlocks the questions' music too.
 */

export const LOBBY_TRACKS = [
  { n: 1, emoji: '🎵', label: 'Quvnoq' },
  { n: 2, emoji: '🎃', label: 'Halloween' },
  { n: 3, emoji: '👻', label: 'Arvoh' },
] as const

const QUESTION_TRACKS: Record<SmartTrackSeconds, number> = { 5: 2, 10: 2, 20: 2, 30: 3, 60: 2 }

const BASE = `${import.meta.env.BASE_URL}smart-audio/`

const lobbyUrl = (n: number) => `${BASE}lobby-${n}.m4a`

export function questionTrackUrl(seconds: number, index: number) {
  const frame = smartTrackFor(seconds)
  // Longer than every question track: the lobby tunes, taking turns the same way.
  if (frame === null) return lobbyUrl((index % LOBBY_TRACKS.length) + 1)
  return `${BASE}q${frame}-${(index % QUESTION_TRACKS[frame]) + 1}.m4a`
}

// The child's choices outlive the game; storage may be unavailable, and then they just don't.
function load(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // ignore
  }
}

export type MusicState = {
  muted: boolean
  lobby: number
  /** Something is meant to be playing. */
  playing: boolean
  /** The phone refused to start the sound without a tap. */
  blocked: boolean
}

let state: MusicState = {
  muted: load('smart-muted') === '1',
  lobby: LOBBY_TRACKS.some((t) => String(t.n) === load('smart-lobby')) ? Number(load('smart-lobby')) : 1,
  playing: false,
  blocked: false,
}
const listeners = new Set<() => void>()
function set(patch: Partial<MusicState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

let audio: HTMLAudioElement | null = null
let fadeTimer: number | undefined
/** What is on: the lobby tunes (which play on into each other) or a question's track. */
let mode: 'lobby' | 'question' | null = null

/** The tune after `n`, and after the last one the first again. */
const nextLobby = (n: number) => (n % LOBBY_TRACKS.length) + 1

function element() {
  if (!audio) {
    audio = new Audio()
    audio.preload = 'auto'
    audio.muted = state.muted
    audio.addEventListener('ended', () => {
      // A lobby tune over: on to the next one (the element is already allowed to play).
      if (mode === 'lobby' && state.playing) {
        const n = nextLobby(state.lobby)
        set({ lobby: n })
        audio!.src = lobbyUrl(n)
        tryPlay()
      } else {
        set({ playing: false })
      }
    })
  }
  return audio
}

function tryPlay() {
  const a = element()
  a.play().then(
    () => set({ blocked: false }),
    () => set({ blocked: true }),
  )
}

/** The lobby tune's volume: full in the SMART lobby, softer under the practice games. */
let lobbyVolume = 1

/** A screen that played the lobby tune has closed: stop soon, unless the next screen wants it too. */
let releaseTimer: number | undefined

function start(url: string, next: 'lobby' | 'question', atSeconds = 0, volume = 1, loop = false) {
  const a = element()
  window.clearTimeout(releaseTimer)
  window.clearInterval(fadeTimer)
  a.volume = volume
  const same = a.src === new URL(url, window.location.href).href
  mode = next
  if (!same) a.src = url
  a.loop = loop
  const seek = () => {
    try {
      a.currentTime = atSeconds
    } catch {
      // not seekable yet
    }
  }
  if (a.readyState >= 1) seek()
  else if (atSeconds > 0) a.addEventListener('loadedmetadata', seek, { once: true })
  set({ playing: true })
  tryPlay()
}

export const smartMusic = {
  /**
   * The lobby music (also under the practice games). With no `n` it carries on with whatever lobby
   * tune is playing -- moving from the games lobby into a game doesn't start it over; `n` is the
   * child's pick, from which the tunes then follow one another.
   */
  lobby(n?: number, volume = lobbyVolume) {
    lobbyVolume = volume
    const a = audio
    const playingLobby = mode === 'lobby' && !!a && !a.paused
    if (playingLobby && (n === undefined || n === state.lobby)) {
      window.clearTimeout(releaseTimer)
      window.clearInterval(fadeTimer)
      a.volume = volume
      set({ playing: true })
      return
    }
    const tune = n ?? state.lobby
    if (n !== undefined) save('smart-lobby', String(n))
    set({ lobby: tune })
    start(lobbyUrl(tune), 'lobby', 0, volume)
  },

  /** A question's track, joined `elapsedMs` in when the question was picked up mid-way. */
  question(seconds: number, index: number, elapsedMs = 0) {
    // A lobby tune under a long question loops, should the question outlast it.
    const long = smartTrackFor(seconds) === null
    start(questionTrackUrl(seconds, index), 'question', Math.max(0, elapsedMs) / 1000, 1, long)
  },

  /** The screen that wanted the lobby tune is gone: it stops unless the next screen asks for it at once. */
  release() {
    window.clearTimeout(releaseTimer)
    releaseTimer = window.setTimeout(() => smartMusic.stop(), 200)
  },

  /** Quiets down and stops (phones that ignore volume just stop at the end). */
  stop(fadeMs = 350) {
    window.clearTimeout(releaseTimer)
    const a = audio
    set({ playing: false, blocked: false })
    if (!a || a.paused) return
    window.clearInterval(fadeTimer)
    if (fadeMs <= 0) return a.pause()
    const steps = 7
    const from = a.volume
    let step = 0
    fadeTimer = window.setInterval(() => {
      step += 1
      a.volume = Math.max(0, from * (1 - step / steps))
      if (step >= steps) {
        window.clearInterval(fadeTimer)
        a.pause()
        a.volume = 1
      }
    }, fadeMs / steps)
  },

  setMuted(muted: boolean) {
    save('smart-muted', muted ? '1' : '0')
    set({ muted })
    element().muted = muted
    // Unmuting is a tap: a good moment to start what the phone refused earlier.
    if (!muted && state.playing && audio?.paused) tryPlay()
  },

  /** Call from a tap: starts the sound the phone refused, and unlocks the element for later. */
  unlock() {
    if (state.playing && audio?.paused) tryPlay()
  },
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSmartMusic(): MusicState {
  return useSyncExternalStore(subscribe, () => state)
}
