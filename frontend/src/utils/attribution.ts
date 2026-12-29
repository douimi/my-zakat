/**
 * Campaign attribution: the utm_* tags of the link a visitor arrived by.
 *
 * Captured by the Layout on every public page (audit E4): a campaign link that
 * lands on the homepage, a project or a calculator used to lose its tags as
 * soon as the visitor moved on, because only the donate page read them. Kept
 * in sessionStorage for the visit, so they survive navigation, the back button
 * and a cancelled payment. A later tagged link replaces them (last touch).
 *
 * Nothing personal is stored: only the four tags from the address.
 */
export const ATTRIBUTION_KEY = 'myzakat_attribution'

export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const
export type Attribution = Record<(typeof UTM_KEYS)[number], string>

const EMPTY: Attribution = { utm_source: '', utm_medium: '', utm_campaign: '', utm_content: '' }

/** At most this many characters per tag: an address is visitor input. */
const MAX_LENGTH = 100

const fromSearch = (search: string): Attribution => {
  const params = new URLSearchParams(search)
  return Object.fromEntries(
    UTM_KEYS.map((key) => [key, (params.get(key) || '').trim().slice(0, MAX_LENGTH)]),
  ) as Attribution
}

export const readAttribution = (): Attribution => {
  try {
    const stored = JSON.parse(sessionStorage.getItem(ATTRIBUTION_KEY) || '{}')
    return Object.fromEntries(
      UTM_KEYS.map((key) => [key, typeof stored[key] === 'string' ? stored[key] : '']),
    ) as Attribution
  } catch {
    return { ...EMPTY }
  }
}

/** Store the tags in `search` when it carries a source or a campaign; return what is now stored. */
export const captureAttribution = (search: string): Attribution => {
  const incoming = fromSearch(search)
  if (incoming.utm_source || incoming.utm_campaign) {
    try { sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(incoming)) } catch { /* private mode */ }
    return incoming
  }
  return readAttribution()
}

/** The stored tags as optional request fields (empty ones left out). */
export const attributionFields = (attribution: Attribution = readAttribution()) =>
  Object.fromEntries(UTM_KEYS.map((key) => [key, attribution[key] || undefined])) as Partial<Attribution>
