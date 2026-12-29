/**
 * The appeal pop-up: one open appeal, picked at random, in a window centred
 * over a dimmed page (the owner's choice, 2026-12-29: the format donors know
 * from the large charities).
 *
 * Loaded lazily by AppealSpotlightGate when it is time to show, so neither this
 * window nor the project list reaches a page that never shows it. What it
 * remembers (snooze, appeals already seen) is in utils/appealSpotlight.ts.
 *
 * Shows the appeal's poster whole, its title and progress, a choice of amount
 * ($50 picked; "Other" leaves it to the form) and one button that opens the
 * donation form with the appeal and the amount filled in. "Not now", the close
 * button, Escape or a click outside all close it and start the snooze.
 *
 * A real dialog: focus moves in when it opens and back when it closes, Tab
 * stays inside, the page behind does not scroll.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, X } from 'lucide-react'
import { clsx } from 'clsx'
import { getStaticFileUrl } from '../utils/api'
import { isGivableAppeal, useProjects } from '../utils/openAppeals'
import { DONATED_SNOOZE_DAYS, pickAppeal, rememberShown, snooze } from '../utils/appealSpotlight'
import { FundingProgress } from './FundraisingProjectsSection'
import { tidyTitle } from './CompletedProjectCard'
import { defineMessages, useFormat, useT } from '../i18n'

const M = defineMessages({
  eyebrow: { en: 'Open appeal', ar: 'حملة مفتوحة' },
  chooseAmount: { en: 'Choose an amount', ar: 'اختر المبلغ' },
  other: { en: 'Other', ar: 'آخر' },
  give: { en: 'Donate {amount} to this appeal', ar: 'تبرّع بـ {amount} لهذه الحملة' },
  giveOther: { en: 'Donate to this appeal', ar: 'تبرّع لهذه الحملة' },
  see: { en: 'See the appeal', ar: 'اطّلع على الحملة' },
  notNow: { en: 'Not now', ar: 'ليس الآن' },
  close: { en: 'Close', ar: 'إغلاق' },
})

const AMOUNTS = [25, 50, 100]
const OTHER = 0

/** The appeal's own suggested amount joins the usual steps when it differs. */
const amountsFor = (suggested: number | null | undefined) => {
  const s = suggested && suggested > 0 ? Math.round(suggested) : null
  return s && !AMOUNTS.includes(s) ? [...AMOUNTS.slice(0, 2), s].sort((a, b) => a - b) : AMOUNTS
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not(.sr-only), [tabindex]:not([tabindex="-1"])'

const AppealSpotlight = ({ snoozeDays, onDone }: { snoozeDays: number; onDone: () => void }) => {
  const t = useT()
  const { money } = useFormat()
  const navigate = useNavigate()
  const { data } = useProjects()
  const [open, setOpen] = useState(false)
  const [slug, setSlug] = useState<string | null>(null)
  const [amount, setAmount] = useState<number>(50)
  const dialog = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<Element | null>(null)

  const appeals = useMemo(() => (data?.items ?? []).filter(isGivableAppeal), [data])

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

  // Fade in on the next frame; take the focus; keep the page still behind.
  useEffect(() => {
    if (!slug) return undefined
    opener.current = document.activeElement
    const frame = window.requestAnimationFrame(() => {
      setOpen(true)
      closeButton.current?.focus()
    })
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.cancelAnimationFrame(frame)
      document.body.style.overflow = overflow
      if (opener.current instanceof HTMLElement) opener.current.focus()
    }
  }, [slug])

  const item = appeals.find((a) => a.fundraising?.slug === slug)
  if (!item || !item.fundraising) return null
  const appeal = item.fundraising
  const title = tidyTitle(appeal.title)
  const picture = appeal.image_url || (item.cover_url ? getStaticFileUrl(`${item.cover_url}?w=1000`) : null)
  const amounts = amountsFor(appeal.suggested_donation)

  const close = () => {
    snooze(snoozeDays)
    setOpen(false)
    window.setTimeout(onDone, 200)
  }
  const gave = () => {
    snooze(DONATED_SNOOZE_DAYS)
    onDone()
  }
  const donate = () => {
    const params = new URLSearchParams({ project: appeal.slug })
    if (amount !== OTHER) params.set('amount', String(amount))
    gave()
    navigate(`/donate?${params.toString()}`)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
      return
    }
    if (e.key !== 'Tab' || !dialog.current) return
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className={clsx(
        'fixed inset-0 z-[60] flex items-end justify-center bg-primary-950/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-6',
        'motion-safe:transition-opacity motion-safe:duration-200',
        open ? 'opacity-100' : 'opacity-0',
      )}
      onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="appeal-spotlight-title"
        onKeyDown={onKeyDown}
        className={clsx(
          'relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl',
          'motion-safe:transition-transform motion-safe:duration-200',
          open ? 'translate-y-0 scale-100' : 'translate-y-4 scale-[0.98]',
        )}
      >
        <button
          ref={closeButton}
          type="button"
          onClick={close}
          aria-label={t(M.close)}
          className="absolute end-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-gray-700 shadow hover:bg-white hover:text-gray-900"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>

        {picture && (
          <div className="relative h-48 shrink-0 overflow-hidden bg-primary-950 sm:h-60">
            {/* Posters carry text: shown whole over a blurred copy of themselves. */}
            <img src={picture} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" />
            <img src={picture} alt={title} className="relative h-full w-full object-contain" />
          </div>
        )}

        <div className="overflow-y-auto p-5 sm:p-6">
          <p className="eyebrow">{t(M.eyebrow)}</p>
          <h2 id="appeal-spotlight-title" className="mt-1 font-heading text-xl font-semibold leading-snug text-primary-950 line-clamp-2" dir="auto">
            {title}
          </h2>
          <div className="mt-4">
            <FundingProgress project={appeal} />
          </div>

          <fieldset className="mt-5">
            <legend className="text-sm font-medium text-gray-700">{t(M.chooseAmount)}</legend>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {[...amounts, OTHER].map((value) => (
                <label key={value} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="appeal-spotlight-amount"
                    value={value}
                    checked={amount === value}
                    onChange={() => setAmount(value)}
                    className="peer sr-only"
                  />
                  <span
                    className={clsx(
                      'flex min-h-[48px] items-center justify-center rounded-xl border border-gray-300 bg-white text-base font-semibold tabular-nums text-gray-900 transition-colors',
                      'hover:border-primary-400 peer-checked:border-primary-900 peer-checked:bg-primary-900 peer-checked:text-white',
                      'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-600',
                    )}
                  >
                    {value === OTHER ? t(M.other) : money(value * 100)}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <button type="button" onClick={donate} className="btn-primary btn-lg mt-5 w-full gap-2">
            {amount === OTHER ? t(M.giveOther) : t(M.give, { amount: money(amount * 100) })}
            <ArrowRight aria-hidden="true" className="h-5 w-5" />
          </button>

          <div className="mt-3 flex items-center justify-between text-sm">
            <Link to={item.page} onClick={gave} className="link inline-flex min-h-[44px] items-center gap-1">
              {t(M.see)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <button type="button" onClick={close} className="min-h-[44px] px-2 font-medium text-gray-600 hover:text-gray-900">
              {t(M.notNow)}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default AppealSpotlight
