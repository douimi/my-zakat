/**
 * The thread that runs through the site: what happens to a gift, in three
 * steps, each backed by something real on the site (Stripe checkout and the
 * emailed receipt; reviewed partners with signed agreements; field photos and
 * videos published on project pages). Shown on the home page, the donate page
 * and "How we work", always with the same words.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, Camera, HeartHandshake, Truck } from 'lucide-react'
import { clsx } from 'clsx'
import { defineMessages, useT } from '../../i18n'

export const JOURNEY = defineMessages({
  eyebrow: { en: 'Where your gift goes', ar: 'أين يذهب عطاؤك' },
  title: { en: 'From your donation to a family’s door', ar: 'من تبرعك إلى باب الأسرة' },
  step1Title: { en: 'You give', ar: 'أنت تتبرّع' },
  step1Body: {
    en: 'You pay securely by card through Stripe. Your tax receipt, with our EIN, arrives by email.',
    ar: 'تدفع بأمان بالبطاقة عبر Stripe، ويصلك إيصالك الضريبي متضمّنًا رقمنا الضريبي (EIN) عبر البريد الإلكتروني.',
  },
  step2Title: { en: 'We deliver', ar: 'نحن نوصل' },
  step2Body: {
    en: 'Our field teams and partner organizations buy and hand out the aid. Every partner is reviewed and signs an agreement first. Zakat goes only to people entitled to it.',
    ar: 'تشتري فرقنا الميدانية والجمعيات الشريكة المساعدات وتوزّعها، وكل شريك يخضع للمراجعة ويوقّع اتفاقية قبل البدء. ولا تُصرف الزكاة إلا لمستحقيها.',
  },
  step3Title: { en: 'You see the result', ar: 'ترى النتيجة بعينك' },
  step3Body: {
    en: 'The teams send photos and videos from the distributions, and we publish them on the project’s page.',
    ar: 'ترسل الفرق صورًا ومقاطع فيديو من التوزيعات، وننشرها على صفحة المشروع.',
  },
  howWeWork: { en: 'How we work', ar: 'كيف نعمل' },
})

const STEPS = [
  { Icon: HeartHandshake, title: JOURNEY.step1Title, body: JOURNEY.step1Body },
  { Icon: Truck, title: JOURNEY.step2Title, body: JOURNEY.step2Body },
  { Icon: Camera, title: JOURNEY.step3Title, body: JOURNEY.step3Body },
]

interface GiftJourneyProps {
  /** `section` renders its own heading and band; `compact` is a stacked list for a sidebar. */
  variant?: 'section' | 'compact'
  /** Show the link to the "How we work" page. */
  showLink?: boolean
  headingId?: string
  className?: string
}

const GiftJourney = ({ variant = 'section', showLink = true, headingId = 'gift-journey-title', className }: GiftJourneyProps) => {
  const t = useT()

  if (variant === 'compact') {
    return (
      <section aria-labelledby={headingId} className={clsx('card', className)}>
        <h2 id={headingId} className="text-lg font-heading font-semibold text-primary-950">{t(JOURNEY.eyebrow)}</h2>
        <ol className="mt-4 space-y-4">
          {STEPS.map(({ Icon, title, body }, i) => (
            <li key={title.en} className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                <Icon aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-gray-900">
                  <span className="ltr-nums text-accent-700">{i + 1}.</span> {t(title)}
                </p>
                <p className="mt-0.5 text-sm leading-relaxed text-gray-600">{t(body)}</p>
              </div>
            </li>
          ))}
        </ol>
        {showLink && (
          <Link to="/how-we-work" className="link mt-4 inline-flex items-center gap-1 text-sm">
            {t(JOURNEY.howWeWork)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        )}
      </section>
    )
  }

  return (
    <section aria-labelledby={headingId} className={clsx('section band-navy', className)}>
      <div className="section-container">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow !text-accent-300">{t(JOURNEY.eyebrow)}</p>
            <h2 id={headingId} className="mt-2 text-3xl font-heading font-semibold text-white sm:text-4xl">
              {t(JOURNEY.title)}
            </h2>
          </div>
          {showLink && (
            <Link to="/how-we-work" className="btn-inverse-outline btn-sm shrink-0 gap-1.5 self-start sm:self-auto">
              {t(JOURNEY.howWeWork)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          )}
        </div>

        <ol className="relative mt-10 grid gap-8 md:grid-cols-3 md:gap-6">
          {/* The line that joins the three steps (desktop). */}
          <span aria-hidden="true" className="absolute start-6 end-6 top-6 hidden h-px bg-white/20 md:block" />
          {STEPS.map(({ Icon, title, body }, i) => (
            <li key={title.en} className="relative">
              <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-accent-500 text-primary-950 ring-8 ring-primary-900">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <h3 className="mt-5 font-heading text-xl font-semibold text-white">
                <span className="ltr-nums text-accent-300">{i + 1}.</span> {t(title)}
              </h3>
              <p className="mt-2 max-w-sm leading-relaxed text-primary-100">{t(body)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export default GiftJourney
