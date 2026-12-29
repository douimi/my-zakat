/**
 * What the appeal pop-up remembers about a visitor, so it helps without
 * nagging. Kept in localStorage (this browser only, nothing sent anywhere):
 *
 *   snoozedUntil   no pop-up at all before this time. Set when the visitor
 *                  closes it ("Not now": the admin's number of days, 3 by
 *                  default) or gives from it (DONATED_SNOOZE_DAYS).
 *   seen           appeal slug → when it was last shown. The pick prefers an
 *                  appeal not shown in the last SEEN_DAYS, so a returning
 *                  visitor meets another one; with a single open appeal it
 *                  simply comes back once the snooze is over.
 *
 * And in sessionStorage: shown once per visit at most, wherever it was shown.
 */
export const STORAGE_KEY = 'myzakat_appeal_spotlight'
export const SESSION_KEY = 'myzakat_appeal_spotlight_session'
export const DEFAULT_SNOOZE_DAYS = 3
export const DONATED_SNOOZE_DAYS = 14
export const SEEN_DAYS = 14

const DAY_MS = 24 * 60 * 60 * 1000

export interface SpotlightMemory {
  snoozedUntil: number
  seen: Record<string, number>
}

export const readMemory = (): SpotlightMemory => {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      snoozedUntil: typeof raw.snoozedUntil === 'number' ? raw.snoozedUntil : 0,
      seen: raw.seen && typeof raw.seen === 'object' ? raw.seen : {},
    }
  } catch {
    return { snoozedUntil: 0, seen: {} }
  }
}

const write = (memory: SpotlightMemory) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(memory)) } catch { /* private mode: it may come back */ }
}

export const shownThisVisit = () => {
  try { return sessionStorage.getItem(SESSION_KEY) === '1' } catch { return false }
}

const markVisit = () => {
  try { sessionStorage.setItem(SESSION_KEY, '1') } catch { /* ignore */ }
}

/** May the pop-up appear now? */
export const mayShow = (now = Date.now()) => !shownThisVisit() && readMemory().snoozedUntil <= now

/**
 * One appeal at random, preferring those not shown lately. `slugs` are the
 * appeals taking donations today; null when there is none.
 */
export const pickAppeal = (slugs: string[], now = Date.now(), random = Math.random): string | null => {
  if (slugs.length === 0) return null
  const { seen } = readMemory()
  const fresh = slugs.filter((slug) => !seen[slug] || now - seen[slug] > SEEN_DAYS * DAY_MS)
  const pool = fresh.length > 0 ? fresh : slugs
  return pool[Math.floor(random() * pool.length)] ?? pool[0]
}

export const rememberShown = (slug: string, now = Date.now()) => {
  const memory = readMemory()
  memory.seen[slug] = now
  write(memory)
  markVisit()
}

/** "Not now": no pop-up for `days` days. */
export const snooze = (days: number, now = Date.now()) => {
  const memory = readMemory()
  memory.snoozedUntil = now + Math.max(0, days) * DAY_MS
  write(memory)
}
