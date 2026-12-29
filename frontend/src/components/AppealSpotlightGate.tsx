/**
 * Decides when the appeal pop-up (AppealSpotlight) may appear, and loads it
 * only then. Rendered by the Layout on every public page; small on purpose.
 *
 *   - switched on in Admin → Settings → Appeal pop-up (appeal_spotlight_enabled,
 *     on unless set to "false"); "Not now" keeps it away for
 *     appeal_spotlight_snooze_days (3 by default);
 *   - at most once a visit, never during a snooze (utils/appealSpotlight.ts);
 *   - after SHOW_AFTER_MS on the site, or once the visitor has scrolled a
 *     screen down, whichever comes first: never on arrival;
 *   - never on pages where giving is already the subject or would intrude
 *     (the donation form, calculators, forms, legal pages: the sticky bar's
 *     list), and it steps aside if the visitor goes to one;
 *   - never while the admin's own campaign pop-up is running (one pop-up at a time).
 */
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useQuery } from 'react-query'
import { useSiteSettings } from '../hooks/useSiteSettings'
import { isHiddenOn } from './StickyDonationBar'
import { DEFAULT_SNOOZE_DAYS, mayShow } from '../utils/appealSpotlight'

const AppealSpotlight = lazy(() => import('./AppealSpotlight'))

export const SHOW_AFTER_MS = 12000
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const fetchActiveCampaign = async () => {
  const resp = await fetch(`${API_URL}/api/campaigns/active`)
  if (!resp.ok) return null
  return (await resp.json()) as { id: number } | null
}

const AppealSpotlightGate = () => {
  const { pathname } = useLocation()
  const { settings, get } = useSiteSettings()
  const [due, setDue] = useState(false)
  const [done, setDone] = useState(false)
  const { data: campaign, isFetched } = useQuery('active-campaign', fetchActiveCampaign, {
    retry: false, staleTime: 10 * 60 * 1000,
  })

  const ready = Array.isArray(settings) && isFetched
  const enabled = ready && get('appeal_spotlight_enabled') !== 'false' && !campaign
  const days = Number.parseFloat(get('appeal_spotlight_snooze_days') || '')
  const snoozeDays = Number.isFinite(days) && days >= 0 ? days : DEFAULT_SNOOZE_DAYS
  const allowedHere = !isHiddenOn(pathname)
  const eligible = enabled && !done && mayShow()

  // The clock and the scroll, once per visit.
  useEffect(() => {
    if (!eligible || due) return undefined
    const timer = window.setTimeout(() => setDue(true), SHOW_AFTER_MS)
    const onScroll = () => {
      if (window.scrollY > window.innerHeight) setDue(true)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
    }
  }, [eligible, due])

  const finish = useCallback(() => setDone(true), [])

  // Reaching a page it must not cover ends its chance for this visit: it does
  // not jump out again when the visitor comes back.
  useEffect(() => {
    if (due && !allowedHere) setDone(true)
  }, [due, allowedHere])

  if (!due || done || !enabled || !allowedHere) return null
  return (
    <Suspense fallback={null}>
      <AppealSpotlight snoozeDays={snoozeDays} onDone={finish} />
    </Suspense>
  )
}

export default AppealSpotlightGate
