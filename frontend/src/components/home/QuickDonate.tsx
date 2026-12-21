/**
 * The homepage's inline donation widget: pick how often and how much, then
 * continue on /donate with both filled in (?amount=..&frequency=..). It does
 * not take payment itself; the donate page does, through Stripe.
 */
import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Lock } from 'lucide-react'
import { clsx } from 'clsx'
import { defineMessages, useFormat, useT } from '../../i18n'
import { C } from '../../i18n/common'
import { TRUST } from '../trust/TrustStrip'

export const QD = defineMessages({
  title: { en: 'Make a donation', ar: 'قدّم تبرعك' },
  amountLegend: { en: 'Amount', ar: 'المبلغ' },
  other: { en: 'Other', ar: 'آخر' },
  otherLabel: { en: 'Other amount, in US dollars', ar: 'مبلغ آخر بالدولار الأمريكي' },
  donate: { en: 'Donate', ar: 'تبرّع' },
  donateAmount: { en: 'Donate {amount}', ar: 'تبرّع بـ {amount}' },
  donateMonthly: { en: 'Donate {amount} a month', ar: 'تبرّع بـ {amount} شهريًا' },
  amountError: { en: 'Enter an amount of $1 or more.', ar: 'أدخل مبلغًا لا يقل عن دولار واحد.' },
})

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
      </fieldset>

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
