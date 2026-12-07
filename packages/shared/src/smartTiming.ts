/**
 * How long a SMART question may be shown: any whole number of seconds in this range. The teacher
 * picks one of the quick choices or types their own (6 s, 9 s, 90 s, ...).
 */
export const SMART_SECONDS_MIN = 3
export const SMART_SECONDS_MAX = 300

/** The quick choices in the teacher's form. */
export const SMART_SECONDS = [5, 10, 20, 30, 60] as const

export function isSmartSeconds(value: number): boolean {
  return Number.isInteger(value) && value >= SMART_SECONDS_MIN && value <= SMART_SECONDS_MAX
}

/**
 * The lengths the Mini App has question soundtracks for. A question gets the shortest one that
 * lasts its whole time (12 s plays a 20-second track, cut off at the answer); a question longer
 * than the longest track plays the lobby tunes instead.
 */
export const SMART_TRACK_SECONDS = [5, 10, 20, 30, 60] as const

export type SmartTrackSeconds = (typeof SMART_TRACK_SECONDS)[number]

/** The soundtrack length for a question of `seconds`, or null for the lobby tunes (over a minute). */
export function smartTrackFor(seconds: number): SmartTrackSeconds | null {
  return SMART_TRACK_SECONDS.find((s) => s >= seconds) ?? null
}
