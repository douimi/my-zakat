/**
 * "News from the field": the email sign-up (audit E8), with confirmation.
 *
 * The address goes to POST /api/subscriptions/email-signup, which stores it
 * unconfirmed and mails a link; only the click on that link
 * (/subscribe/confirm) puts it on the list. The answer is the same whether or
 * not the address was already subscribed. Every email we send carries an
 * unsubscribe link.
 *
 * Homepage only: the Layout keeps "Email" out of every accessible name on the
 * other pages, because the e2e suite's getByLabel('Email') is a substring match.
 */
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Mail } from 'lucide-react'
import { clsx } from 'clsx'
import { subscriptionsAPI } from '../../utils/api'
import { defineMessages, useLocale, useT } from '../../i18n'

const M = defineMessages({
  eyebrow: { en: 'News from the field', ar: 'أخبار من الميدان' },
  title: { en: 'See where your gifts go', ar: 'تابع أين تذهب تبرعاتك' },
  lead: {
    en: 'Photos from the projects you fund, the appeals that open, and a zakat reminder before Ramadan. A few emails a month at most.',
    ar: 'صور من المشاريع التي تموّلها، والحملات حين تُفتح، وتذكير بالزكاة قبل رمضان. بضع رسائل في الشهر على الأكثر.',
  },
  label: { en: 'Your email address', ar: 'بريدك الإلكتروني' },
  placeholder: { en: 'you@example.com', ar: 'you@example.com' },
  submit: { en: 'Keep me informed', ar: 'أبقني على اطّلاع' },
  sending: { en: 'Sending…', ar: 'جارٍ الإرسال…' },
  invalid: { en: 'Enter a valid email address.', ar: 'أدخل بريدًا إلكترونيًا صحيحًا.' },
  failed: {
    en: 'We could not sign you up just now. Please try again in a moment.',
    ar: 'تعذّر تسجيلك الآن. يُرجى المحاولة بعد قليل.',
  },
  tooMany: {
    en: 'Too many sign-ups from your connection. Please try again later.',
    ar: 'محاولات كثيرة من اتصالك. يُرجى المحاولة لاحقًا.',
  },
  doneTitle: { en: 'Check your inbox', ar: 'تفقّد بريدك' },
  doneBody: {
    en: 'We sent you a link. Click it to confirm, and you are on the list.',
    ar: 'أرسلنا إليك رابطًا. اضغط عليه للتأكيد، وتنضمّ إلى القائمة.',
  },
  privacy: {
    en: 'We never share your address. Unsubscribe at any time.',
    ar: 'لا نشارك عنوانك مع أحد، ويمكنك إلغاء الاشتراك في أي وقت.',
  },
  privacyLink: { en: 'Privacy policy', ar: 'سياسة الخصوصية' },
})

const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())

const EmailSignup = ({ className = 'section', source = 'home' }: { className?: string; source?: string }) => {
  const t = useT()
  const locale = useLocale()
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!looksLikeEmail(email)) {
      setError(t(M.invalid))
      return
    }
    setError(null)
    setState('sending')
    try {
      await subscriptionsAPI.emailSignup({ email: email.trim(), source, lang: locale })
      setState('done')
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status
      setError(t(status === 429 ? M.tooMany : status === 422 ? M.invalid : M.failed))
      setState('idle')
    }
  }

  return (
    <section aria-labelledby="home-signup-title" className={className}>
      <div className="section-container">
        <div className="grid items-center gap-8 rounded-3xl bg-primary-900 px-6 py-10 text-white sm:px-10 lg:grid-cols-2 lg:gap-12">
          <div>
            <p className="eyebrow !text-accent-300">{t(M.eyebrow)}</p>
            <h2 id="home-signup-title" className="mt-2 font-heading text-3xl font-semibold leading-tight">{t(M.title)}</h2>
            <p className="mt-3 text-primary-100">{t(M.lead)}</p>
          </div>

          {state === 'done' ? (
            <div className="flex items-start gap-4 rounded-2xl bg-white/10 p-5" role="status">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-6 w-6 shrink-0 text-accent-300" />
              <div>
                <p className="font-semibold">{t(M.doneTitle)}</p>
                <p className="mt-1 text-primary-100">{t(M.doneBody)}</p>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <label htmlFor="home-signup-email" className="block text-sm font-medium text-primary-100">{t(M.label)}</label>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Mail aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 my-auto h-5 w-5 text-gray-400" />
                  <input
                    id="home-signup-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    dir="ltr"
                    value={email}
                    placeholder={t(M.placeholder)}
                    onChange={(e) => { setEmail(e.target.value); setError(null) }}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? 'home-signup-error' : 'home-signup-privacy'}
                    className={clsx(
                      'h-12 w-full rounded-xl border bg-white ps-11 pe-3 text-base text-gray-900 placeholder:text-gray-400',
                      'focus:outline-none focus:ring-2 focus:ring-accent-400',
                      error ? 'border-red-400' : 'border-transparent',
                    )}
                  />
                </div>
                <button type="submit" disabled={state === 'sending'} className="btn-primary h-12 shrink-0 px-6">
                  {t(state === 'sending' ? M.sending : M.submit)}
                </button>
              </div>
              {error && <p id="home-signup-error" role="alert" className="mt-2 text-sm font-medium text-red-200">{error}</p>}
              <p id="home-signup-privacy" className="mt-3 text-sm text-primary-200">
                {t(M.privacy)}{' '}
                <Link to="/privacy-policy" className="underline underline-offset-2 hover:text-white">{t(M.privacyLink)}</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  )
}

export default EmailSignup
