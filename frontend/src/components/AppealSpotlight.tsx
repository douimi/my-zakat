/**
 * The appeal pop-up: one open appeal, picked at random, in a card that slides
 * in at the bottom corner (a sheet on phones). It never covers the page or
 * takes the focus: the visitor can read on and close it when they like.
 *
 * Loaded lazily by AppealSpotlightGate when it is time to show, so neither this
 * card nor the project list reaches a page that never shows it. What it
 * remembers (snooze, appeals already seen) is in utils/appealSpotlight.ts.
 *
 * Shows: the appeal's picture, title, progress, three amounts that go straight
 * to the donation form with the appeal chosen, and a link to its page.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, X } from 'lucide-react'
import { clsx } from 'clsx'
import { getStaticFileUrl } from '../utils/api'
import { isGivableAppeal, useProjects } from '../utils/openAppeals'
import { DONATED_SNOOZE_DAYS, pickAppeal, rememberShown, snooze } from '../utils/appealSpotlight'
import { FundingProgress } from './FundraisingProjectsSection'
import { tidyTitle } from './CompletedProjectCard'
import { defineMessages, useFormat, useT } from '../i18n'

const M = defineMessages({
  label: { en: 'An appeal open today', ar: 'حملة مفتوحة اليوم' },
  eyebrow: { en: 'Open appeal', ar: 'حملة مفتوحة' },
  give: { en: 'Give to this appeal', ar: 'تبرّع لهذه الحملة' },
  amount: { en: 'Give {amount}', ar: 'تبرّع بـ {amount}' },
  see: { en: 'See the appeal', ar: 'اطّلع على الحملة' },
  notNow: { en: 'Not now', ar: 'ليس الآن' },
  close: { en: 'Close', ar: 'إغلاق' },
})

const AMOUNTS = [25, 50, 100]

/** The appeal's own amount first when it suggests one, then the usual steps. */
const amountsFor = (suggested: number | null | undefined) => {
  const s = suggested && suggested > 0 ? Math.round(suggested) : null
  return s && !AMOUNTS.includes(s) ? [s, ...AMOUNTS].slice(0, 3).sort((a, b) => a - b) : AMOUNTS
}

const AppealSpotlight = ({ snoozeDays, onDone }: { snoozeDays: number; onDone: () => void }) => {
  const t = useT()
  const { money } = useFormat()
  const { data } = useProjects()
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLElement>(null)

  const appeals = useMemo(() => (data?.items ?? []).filter(isGivableAppeal), [data])
  const [slug, setSlug] = useState<string | null>(null)

  // Pick once, when the list arrives; nothing to show ends the visit's chance.
  useEffect(() => {
    if (!data || slug) return
    const picked = pickAppeal(appeals.map((a) => a.fundraising!.slug))
    if (!picked) {
      onDone()
      return
    }
    setSlug(picked)
    rememberShown(picked)
  }, [data, appeals, slug, onDone])

  // Slide in on the frame after the card is in the page, so the transition runs.
  useEffect(() => {
    if (!slug) return undefined
    const frame = window.requestAnimationFrame(() => setOpen(true))
    return () => window.cancelAnimationFrame(frame)
  }, [slug])

  const item = appeals.find((a) => a.fundraising?.slug === slug)
  if (!item || !item.fundraising) return null
  const appeal = item.fundraising
  const title = tidyTitle(appeal.title)
  const picture = appeal.image_url || (item.cover_url ? getStaticFileUrl(`${item.cover_url}?w=800`) : null)

  const close = () => {
    snooze(snoozeDays)
    setOpen(false)
    window.setTimeout(onDone, 300)
  }
  const gave = () => {
    snooze(DONATED_SNOOZE_DAYS)
    onDone()
  }

  return (
    <aside
      ref={card}
      aria-label={t(M.label)}
      onKeyDown={(e) => { if (e.key === 'Escape') close() }}
      className={clsx(
        'fixed inset-x-3 bottom-[4.75rem] z-50 overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/10',
        'sm:inset-x-auto sm:end-6 sm:bottom-24 sm:w-[23rem]',
        'motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-out',
        open ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-6 opacity-0',
      )}
    >
      <button
        type="button"
        onClick={close}
        aria-label={t(M.close)}
        className="absolute end-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-gray-700 shadow-sm hover:bg-white hover:text-gray-900"
      >
        <X aria-hidden="true" className="h-5 w-5" />
      </button>

      {picture && (
        <div className="relative h-36 overflow-hidden bg-primary-950 max-sm:hidden">
          {/* Posters carry text: shown whole over a blurred copy of themselves. */}
          <img src={picture} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" />
          <img src={picture} alt={title} className="relative h-full w-full object-contain" loading="lazy" />
        </div>
      )}

      <div className="p-4">
        <p className="eyebrow">{t(M.eyebrow)}</p>
        <p className="mt-1 pe-8 font-heading text-lg font-semibold leading-snug text-primary-950 line-clamp-2" dir="auto">
          <Link to={item.page} onClick={gave} className="hover:underline">{title}</Link>
        </p>
        <div className="mt-3 text-sm">
          <FundingProgress project={appeal} />
        </div>

        <p className="mt-4 text-sm font-medium text-gray-700">{t(M.give)}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {amountsFor(appeal.suggested_donation).map((amount) => (
            <Link
              key={amount}
              to={`/donate?amount=${amount}&project=${encodeURIComponent(appeal.slug)}`}
              onClick={gave}
              aria-label={t(M.amount, { amount: money(amount * 100) })}
              className="flex min-h-[44px] items-center justify-center rounded-xl bg-accent-700 text-base font-semibold text-white tabular-nums transition-colors hover:bg-accent-800"
            >
              {money(amount * 100)}
            </Link>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between text-sm">
          <Link to={item.page} onClick={gave} className="link inline-flex items-center gap-1">
            {t(M.see)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
          <button type="button" onClick={close} className="min-h-[44px] px-2 text-gray-600 hover:text-gray-900">
            {t(M.notNow)}
          </button>
        </div>
      </div>
    </aside>
  )
}

export default AppealSpotlight
