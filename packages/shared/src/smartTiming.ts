/**
 * The times a SMART question may be given, in seconds. Fixed, because every one has its own
 * soundtracks in the Mini App, cut to exactly that length.
 */
export const SMART_SECONDS = [5, 10, 20, 30, 60] as const

export type SmartSeconds = (typeof SMART_SECONDS)[number]

export function isSmartSeconds(value: number): value is SmartSeconds {
  return (SMART_SECONDS as readonly number[]).includes(value)
}

/** The shortest allowed time that fits `seconds` -- for games saved before the times were fixed. */
export function smartSecondsFor(seconds: number): SmartSeconds {
  return SMART_SECONDS.find((s) => s >= seconds) ?? SMART_SECONDS[SMART_SECONDS.length - 1]
}
