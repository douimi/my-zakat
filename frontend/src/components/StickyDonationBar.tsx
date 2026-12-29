import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { clsx } from 'clsx'
import { settingsAPI } from '../utils/api'
import { useFormat, useT } from '../i18n'
import { C } from '../i18n/common'

/**
 * Pages where the bar would compete with the page's own primary action (the
 * donation form, a calculator result, a proposal form) or has no business
 * (legal pages, opt-in / opt-out forms).
 */
const HIDDEN_ON = [
  '/donate',
  '/donation-success',
  '/zakat-calculator',
  '/kaffarah-calculator',
  '/zakat-al-fitr-calculator',
  '/privacy-policy',
  '/terms-of-service',
  '/donation-policy',
  '/sms-opt-in',
  '/unsubscribe',
  '/submit-proposal',
  '/my-proposals',
  '/sponsor',
  '/my-sponsorships',
  '/my-requests',
]

export const isHiddenOn = (pathname: string) =>
  HIDDEN_ON.some((path) => pathname === path || pathname.startsWith(`${path}/`))

/**
 * The homepage's first screen has its own donation form (QuickDonate, marked
 * data-quick-donate). There the bar waits until that form has scrolled out of
 * view above, so the two never show at once, and leaves again when the visitor
 * scrolls back up to it. Elsewhere it always counts as "past".
 */
const usePastHomeForm = (onHome: boolean) => {
  const [past, setPast] = useState(false)
  useEffect(() => {
    if (!onHome) return undefined
    let frame = 0
    const check = () => {
      frame = 0
      const form = document.querySelector('[data-quick-donate]')
      setPast(!!form && form.getBoundingClientRect().bottom < 0)
    }
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(check)
    }
    check()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [onHome])
  return !onHome || past
}

/** A field that opens the phone keyboard: the bar would sit on top of it. */
const isTypingTarget = (el: EventTarget | null) =>
  el instanceof HTMLElement
  && (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select')
    || el.isContentEditable)

const quickAmounts = [25, 50, 100, 250]

const StickyDonationBar = () => {
  const [isEnabled, setIsEnabled] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isDismissed, setIsDismissed] = useState(false)
  // True while the donor types into a form elsewhere on the page.
  const [pageFieldFocused, setPageFieldFocused] = useState(false)
  const [amount, setAmount] = useState<string>('')
  const [frequency, setFrequency] = useState<string>('One-Time')
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const t = useT()
  const { money } = useFormat()
  const pastHomeForm = usePastHomeForm(pathname === '/')

  useEffect(() => {
    fetchSetting()
    // Check if user has dismissed the bar in this session
    const dismissed = sessionStorage.getItem('sticky_donation_bar_dismissed')
    if (dismissed === 'true') {
      setIsDismissed(true)
    }
  }, [])

  useEffect(() => {
    if (isEnabled && !isDismissed) {
      // Show bar after a short delay
      const timer = setTimeout(() => {
        setIsVisible(true)
      }, 1000)
      return () => clearTimeout(timer)
    }
  }, [isEnabled, isDismissed])

  // On a phone the open keyboard leaves little room, and a fixed bar would
  // cover the very field being typed in (contact, volunteer, newsletter
  // forms…). Step aside while a field outside the bar has focus.
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-sticky-donation-bar]')) return
      setPageFieldFocused(isTypingTarget(target))
    }
    const onFocusOut = (e: FocusEvent) => {
      if (!isTypingTarget(e.relatedTarget)) setPageFieldFocused(false)
    }
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [])

  const fetchSetting = async () => {
    try {
      const settings = await settingsAPI.getAll()
      const setting = settings.find((s: any) => s.key === 'sticky_donation_bar_enabled')
      setIsEnabled(setting?.value === 'true')
    } catch (error) {
      console.error('Error fetching sticky donation bar setting:', error)
    }
  }

  const handleDismiss = () => {
    setIsVisible(false)
    setIsDismissed(true)
    sessionStorage.setItem('sticky_donation_bar_dismissed', 'true')
  }

  const handleDonate = () => {
    const params = new URLSearchParams()

    if (amount && parseFloat(amount) > 0) {
      params.set('amount', amount)
    }

    if (frequency && ['One-Time', 'Monthly', 'Annually'].includes(frequency)) {
      params.set('frequency', frequency)
    }

    navigate(`/donate${params.toString() ? `?${params.toString()}` : ''}`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (!isEnabled || isDismissed || !isVisible || isHiddenOn(pathname) || !pastHomeForm) {
    return null
  }

  return (
    <>
      {/* In-flow spacer so the fixed bar never covers the end of the footer. */}
      <div aria-hidden="true" className="h-16 pb-[env(safe-area-inset-bottom)]" />

      <aside
        aria-label={t(C.quickDonation)}
        data-sticky-donation-bar=""
        className={clsx(
          'fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur',
          'shadow-[0_-6px_20px_-8px_rgba(14,18,50,0.18)]',
          // Phones only: hidden (not unmounted) while typing elsewhere, so an amount typed here survives.
          pageFieldFocused && 'max-sm:hidden',
        )}
      >
        <form
          className="section-container flex h-16 items-center gap-2 sm:gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            handleDonate()
          }}
        >
          <p className="hidden shrink-0 font-heading text-base font-semibold text-primary-950 min-[380px]:block">
            {t(C.giveNow)}
          </p>

          {/* Quick amounts: from sm up only, to keep the bar one row (64px) on phones. */}
          <div className="hidden flex-1 items-center justify-center gap-2 sm:flex">
            {quickAmounts.map((quickAmount) => (
              <button
                key={quickAmount}
                type="button"
                onClick={() => setAmount(quickAmount.toString())}
                aria-pressed={amount === quickAmount.toString()}
                className={clsx(
                  'min-h-[40px] rounded-full border px-4 text-sm font-semibold transition-colors',
                  amount === quickAmount.toString()
                    ? 'border-primary-800 bg-primary-900 text-white'
                    : 'border-gray-300 bg-white text-gray-800 hover:border-primary-400 hover:bg-primary-50',
                )}
              >
                {money(quickAmount * 100)}
              </button>
            ))}
          </div>

          <div className="ms-auto flex min-w-0 items-center gap-2">
            <div className="relative w-28">
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-sm text-gray-500">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                inputMode="decimal"
                placeholder={t(C.amount)}
                aria-label={t(C.donationAmount)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-10 w-full rounded-full border border-gray-300 bg-white ps-6 pe-3 text-sm text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>

            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              aria-label={t(C.frequency)}
              className="hidden h-10 cursor-pointer rounded-full border border-gray-300 bg-white pe-2 ps-3 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500 sm:block"
            >
              <option value="One-Time">{t(C.oneTime)}</option>
              <option value="Monthly">{t(C.monthly)}</option>
              <option value="Annually">{t(C.annually)}</option>
            </select>

            {/* Without an amount it still goes to /donate, where the amount is chosen. */}
            <button type="submit" className="btn-primary btn-sm min-h-[40px] px-5">
              {t(C.donate)}
            </button>

            <button
              type="button"
              onClick={handleDismiss}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
              aria-label={t(C.dismiss)}
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </form>
      </aside>
    </>
  )
}

export default StickyDonationBar
