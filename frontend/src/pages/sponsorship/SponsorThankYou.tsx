/**
 * /sponsor/thank-you?session_id=… — where Stripe sends a donor back.
 *
 * Stripe's webhook, not this page, is what starts a sponsorship. The page asks
 * for a few seconds whether it has arrived, so it can say "started" honestly
 * rather than assume it; if it has not arrived yet, it says the payment is
 * being confirmed and that an email will follow.
 */
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from 'react-query'
import { CheckCircle2, Clock, HeartHandshake, Mail, ListChecks } from 'lucide-react'
import SEOHead from '../../components/SEOHead'
import PageHeader from '../../components/ui/PageHeader'
import { defineMessages, useFormat, useT } from '../../i18n'
import { C } from '../../i18n/common'
import { fetchCheckoutResult } from '../../utils/sponsorshipApi'

const M = defineMessages({
  title: { en: 'Thank you for your sponsorship', ar: 'جزاك الله خيرًا على كفالتك' },
  crumb: { en: 'Thank you', ar: 'شكرًا لك' },
  started: {
    en: 'Your sponsorship of {name} has started: {amount} a month. May Allah reward you and bless what you give.',
    ar: 'بدأت كفالتك لـ{name} بمبلغ {amount} شهريًا. جزاك الله خيرًا وبارك في عطائك.',
  },
  confirming: {
    en: 'Your payment is being confirmed. We will email you as soon as your sponsorship of {name} has started.',
    ar: 'جارٍ تأكيد الدفع، وسنراسلك بالبريد الإلكتروني فور بدء كفالتك لـ{name}.',
  },
  unknown: {
    en: 'If you completed the payment, an email confirming your sponsorship will reach you shortly.',
    ar: 'إن كنت أتممت الدفع، فستصلك قريبًا رسالة بالبريد الإلكتروني تؤكد كفالتك.',
  },
  next: { en: 'What happens next', ar: 'ماذا بعد؟' },
  next1: { en: 'A receipt reaches you by email for every monthly payment.', ar: 'يصلك إيصال بالبريد الإلكتروني عن كل دفعة شهرية.' },
  next2: { en: 'Our team delivers the support and records each distribution.', ar: 'يوصل فريقنا الدعم ويسجّل كل ما يُصرف.' },
  next3: {
    en: 'You follow everything in My sponsorships, signing in with a code sent to your email. You can stop at any time.',
    ar: 'تتابع كل شيء من صفحة «كفالاتي» برمز يصل إلى بريدك، ولك أن توقف الكفالة متى شئت.',
  },
  mySponsorships: { en: 'Open My sponsorships', ar: 'افتح صفحة «كفالاتي»' },
  another: { en: 'Sponsor someone else', ar: 'اكفل شخصًا آخر' },
})

const SponsorThankYou = () => {
  const t = useT()
  const { money } = useFormat()
  const [params] = useSearchParams()
  const sessionId = params.get('session_id') || ''
  const [attempts, setAttempts] = useState(0)

  const { data } = useQuery(['sponsorship-checkout', sessionId, attempts], () => fetchCheckoutResult(sessionId), {
    enabled: Boolean(sessionId),
    retry: false,
  })

  // Ask again a few times while the webhook is on its way.
  useEffect(() => {
    if (!data || data.status !== 'pending' || attempts >= 5) return
    const timer = setTimeout(() => setAttempts((a) => a + 1), 2500)
    return () => clearTimeout(timer)
  }, [data, attempts])

  const name = data?.display_name || data?.reference || ''
  const started = data && (data.status === 'active' || data.status === 'past_due')
  const message = !data
    ? t(M.unknown)
    : started
      ? t(M.started, { name, amount: money(data.monthly_amount_cents) })
      : t(M.confirming, { name })

  const steps = [
    { Icon: Mail, text: M.next1 },
    { Icon: HeartHandshake, text: M.next2 },
    { Icon: ListChecks, text: M.next3 },
  ]

  return (
    <div>
      <SEOHead title={t(M.title)} noindex />
      <PageHeader
        title={t(M.title)}
        crumbs={[{ to: '/sponsor', label: t(C.sponsor) }]}
        crumbLabel={t(M.crumb)}
        actions={<Link to="/my-sponsorships" className="btn-primary btn-lg">{t(M.mySponsorships)}</Link>}
      >
        <p className="page-lead flex items-start gap-3" aria-live="polite">
          {started || !data
            ? <CheckCircle2 aria-hidden="true" className="mt-1 h-6 w-6 flex-shrink-0 text-accent-700" />
            : <Clock aria-hidden="true" className="mt-1 h-6 w-6 flex-shrink-0 text-accent-700" />}
          <span>{message}</span>
        </p>
      </PageHeader>

      <section className="section" aria-labelledby="next-title">
        <div className="section-container">
          <h2 id="next-title" className="section-title">{t(M.next)}</h2>
          <ol className="mt-8 grid max-w-5xl gap-6 md:grid-cols-3">
            {steps.map(({ Icon, text }) => (
              <li key={text.en} className="card">
                <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <p className="text-gray-800">{t(text)}</p>
              </li>
            ))}
          </ol>
          <p className="mt-8">
            <Link to="/sponsor" className="link font-semibold">{t(M.another)}</Link>
          </p>
        </div>
      </section>
    </div>
  )
}

export default SponsorThankYou
