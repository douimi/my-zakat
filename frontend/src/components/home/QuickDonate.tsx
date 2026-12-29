/**
 * The homepage's inline donation widget: pick how often, how much and where it
 * goes, then continue on /donate with all three filled in
 * (?amount=..&frequency=..&project=..|purpose=Zakat). It does not take payment
 * itself; the donate page does, through Stripe.
 *
 * Where it goes: where the need is greatest (the default), zakat, or one of the
 * appeals open today (the same list as the homepage's appeals section).
 *
 * Under the amounts, a line says what the chosen amount does, when staff have
 * written one for it in Admin → Settings → Homepage donation form
 * (quick_donate_example_<amount>, and _ar). No line is invented: an amount
 * without an approved example shows none (audit E14).
 *
 * Marked data-quick-donate: the sticky donation bar waits until it has
 * scrolled out of view.
 */
import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Lock } from 'lucide-react'
import { clsx } from 'clsx'
import { defineMessages, useFormat, useLocale, useT } from '../../i18n'
import { C } from '../../i18n/common'
import { TRUST } from '../trust/TrustStrip'
import { useSiteSettings } from '../../hooks/useSiteSettings'
import { isOpenAppeal, useProjects } from './HomeProjects'

export const QD = defineMessages({
  title: { en: 'Make a donation', ar: 'قدّم تبرعك' },
  amountLegend: { en: 'Amount', ar: 'المبلغ' },
  other: { en: 'Other', ar: 'آخر' },
  otherLabel: { en: 'Other amount, in US dollars', ar: 'مبلغ آخر بالدولار الأمريكي' },
  donate: { en: 'Donate', ar: 'تبرّع' },
  donateAmount: { en: 'Donate {amount}', ar: 'تبرّع بـ {amount}' },
  donateMonthly: { en: 'Donate {amount} a month', ar: 'تبرّع بـ {amount} شهريًا' },
  amountError: { en: 'Enter an amount of $1 or more.', ar: 'أدخل مبلغًا لا يقل عن دولار واحد.' },
  destination: { en: 'Where your gift goes', ar: 'وجهة تبرعك' },
  greatestNeed: { en: 'Where the need is greatest', ar: 'حيث تشتدّ الحاجة' },
  zakat: { en: 'My zakat', ar: 'زكاتي' },
  appeals: { en: 'Open appeals', ar: 'الحملات المفتوحة' },
})

/** The admin-written line for an amount, in the page's language; '' when none. */
export const exampleKey = (amount: number, locale: 'en' | 'ar') =>
  `quick_donate_example_${amount}${locale === 'ar' ? '_ar' : ''}`

const GENERAL = 'general'
const ZAKAT = 'zakat'

export const PRESET_AMOUNTS = [50, 100, 250] as const
type Frequency = 'One-Time' | 'Monthly'

const FREQUENCIES: { value: Frequency; label: typeof C.oneTime }[] = [
  { value: 'One-Time', label: C.oneTime },
  { value: 'Monthly', label: C.monthly },
]

const QuickDonate = ({ className }: { className?: string }) => {
  const t = useT()
  const { money } = useFormat()
  const navigate = useNavigate()
  const otherRef = useRef<HTMLInputElement>(null)
  const [frequency, setFrequency] = useState<Frequency>('One-Time')
  const [preset, setPreset] = useState<number | null>(100)
  const [other, setOther] = useState('')
  const [showError, setShowError] = useState(false)
  const [destination, setDestination] = useState(GENERAL)
  const locale = useLocale()
  const { get: getSetting } = useSiteSettings()
  const { data: projects } = useProjects()
  // Appeals taking donations now (upcoming ones cannot be given to yet).
  const appeals = (projects?.items ?? [])
    .filter((item) => isOpenAppeal(item) && item.fundraising?.status === 'active' && item.fundraising.slug)
    .map((item) => ({ slug: item.fundraising!.slug, title: item.fundraising!.title || item.title }))
  const example = preset ? (getSetting(exampleKey(preset, locale)) || '').trim() : ''

  const typed = Number.parseFloat(other)
  const amount = preset ?? (Number.isFinite(typed) ? Math.round(typed * 100) / 100 : 0)
  const valid = amount >= 1

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!valid) {
      setShowError(true)
      otherRef.current?.focus()
      return
    }
    const params = new URLSearchParams({ amount: String(amount), frequency })
    if (destination === ZAKAT) params.set('purpose', 'Zakat')
    else if (destination !== GENERAL) params.set('project', destination)
    navigate(`/donate?${params.toString()}`)
  }

  const label = !valid
    ? t(QD.donate)
    : t(frequency === 'Monthly' ? QD.donateMonthly : QD.donateAmount, { amount: money(Math.round(amount * 100)) })

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby="quick-donate-title"
      data-quick-donate=""
      className={clsx('rounded-2xl bg-white p-5 text-gray-900 shadow-xl ring-1 ring-black/5 sm:p-6', className)}
    >
      <h2 id="quick-donate-title" className="font-heading text-xl font-semibold text-primary-950">
        {t(QD.title)}
      </h2>

      <fieldset className="mt-4">
        <legend className="sr-only">{t(C.frequency)}</legend>
        <div className="grid grid-cols-2 gap-1 rounded-full bg-sand-100 p-1">
          {FREQUENCIES.map(({ value, label: text }) => (
            <label key={value} className="relative cursor-pointer">
              <input
                type="radio"
                name="quick-donate-frequency"
                value={value}
                checked={frequency === value}
                onChange={() => setFrequency(value)}
                className="peer sr-only"
              />
              <span
                className={clsx(
                  'flex min-h-[44px] items-center justify-center rounded-full px-3 text-sm font-semibold transition-colors',
                  'text-gray-700 hover:text-primary-900',
                  'peer-checked:bg-primary-900 peer-checked:text-white peer-checked:shadow-sm',
                  'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-600',
                )}
              >
                {t(text)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-4">
        <legend className="sr-only">{t(QD.amountLegend)}</legend>
        <div className="grid grid-cols-4 gap-2">
          {PRESET_AMOUNTS.map((value) => (
            <label key={value} className="relative cursor-pointer">
              <input
                type="radio"
                name="quick-donate-amount"
                value={value}
                checked={preset === value}
                onChange={() => {
                  setPreset(value)
                  setOther('')
                  setShowError(false)
                }}
                className="peer sr-only"
              />
              <span
                className={clsx(
                  'flex min-h-[48px] items-center justify-center rounded-xl border border-gray-300 bg-white text-base font-semibold tabular-nums text-gray-900 transition-colors',
                  'hover:border-primary-400',
                  'peer-checked:border-primary-900 peer-checked:bg-primary-900 peer-checked:text-white',
                  'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-600',
                )}
              >
                {money(value * 100)}
              </span>
            </label>
          ))}
          <div className="relative" dir="ltr">
            <label htmlFor="quick-donate-other" className="sr-only">{t(QD.otherLabel)}</label>
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-2.5 text-sm text-gray-500">
              $
            </span>
            <input
              ref={otherRef}
              id="quick-donate-other"
              type="number"
              min="1"
              step="any"
              inputMode="decimal"
              placeholder={t(QD.other)}
              value={other}
              aria-invalid={showError && !valid ? true : undefined}
              aria-describedby={showError && !valid ? 'quick-donate-error' : undefined}
              onChange={(e) => {
                setOther(e.target.value)
                setPreset(null)
                setShowError(false)
              }}
              onFocus={() => {
                if (other) setPreset(null)
              }}
              className={clsx(
                'h-full min-h-[48px] w-full rounded-xl border bg-white ps-6 pe-1.5 text-base font-semibold text-gray-900 placeholder:font-normal placeholder:text-gray-500',
                'focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500',
                '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
                preset === null && other ? 'border-primary-900 ring-1 ring-primary-900' : 'border-gray-300',
              )}
            />
          </div>
        </div>
        {showError && !valid && (
          <p id="quick-donate-error" className="field-error" role="alert">{t(QD.amountError)}</p>
        )}
        {example && (
          <p className="mt-3 rounded-lg bg-accent-50 px-3 py-2 text-sm text-accent-900" aria-live="polite" dir="auto">
            <span className="font-semibold">{money(preset! * 100)}</span>{' '}
            <span>{example}</span>
          </p>
        )}
      </fieldset>

      <div className="mt-4">
        <label htmlFor="quick-donate-destination" className="text-sm font-medium text-gray-700">{t(QD.destination)}</label>
        <select
          id="quick-donate-destination"
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          className="mt-1 block min-h-[44px] w-full cursor-pointer rounded-xl border border-gray-300 bg-white px-3 text-base text-gray-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value={GENERAL}>{t(QD.greatestNeed)}</option>
          <option value={ZAKAT}>{t(QD.zakat)}</option>
          {appeals.length > 0 && (
            <optgroup label={t(QD.appeals)}>
              {appeals.map((appeal) => (
                <option key={appeal.slug} value={appeal.slug}>{appeal.title}</option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      <button type="submit" className="btn-primary btn-lg mt-5 w-full gap-2">
        {label} <ArrowRight aria-hidden="true" className="h-5 w-5" />
      </button>

      <p className="mt-3 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-center text-xs text-gray-600">
        <Lock aria-hidden="true" className="h-3.5 w-3.5 text-accent-700" />
        <span>{t(TRUST.stripe)}</span>
        <span aria-hidden="true">·</span>
        <span>{t(TRUST.receipt)}</span>
      </p>
    </form>
  )
}

export default QuickDonate
