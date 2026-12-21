/**
 * The same closing band at the foot of every public page (rendered once, by
 * Layout), so whichever page a donor ends on, the next step is the same: give,
 * or work out what you owe first. Pages that are themselves a giving or
 * application flow hide it (HIDDEN_ON below).
 */
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Calculator } from 'lucide-react'
import { defineMessages, useT } from '../../i18n'
import { matchesPath } from '../nav/navLinks'

export const CLOSING = defineMessages({
  title: { en: 'Give your zakat or sadaqah today', ar: 'أدِّ زكاتك أو صدقتك اليوم' },
  lead: {
    en: 'Choose a project, or give where the need is greatest. Every gift is receipted by email.',
    ar: 'اختر مشروعًا، أو تبرّع حيث تشتدّ الحاجة. يصلك إيصال عن كل تبرع عبر البريد الإلكتروني.',
  },
  donate: { en: 'Donate now', ar: 'تبرّع الآن' },
  calculate: { en: 'Calculate my zakat', ar: 'احسب زكاتي' },
})

/** Flows that already end in their own action. */
const HIDDEN_ON = [
  '/donate', '/donation-success', '/sponsor/thank-you', '/sponsor/apply', '/submit-proposal',
  '/my-proposals', '/my-requests', '/my-sponsorships', '/unsubscribe', '/sms-opt-in',
]

const ClosingCta = () => {
  const t = useT()
  const { pathname } = useLocation()
  if (HIDDEN_ON.some((path) => matchesPath(pathname, path))) return null

  return (
    <section aria-labelledby="closing-cta-title" className="bg-primary-950 text-white">
      <div className="section-container flex flex-col gap-8 py-14 sm:py-16 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl">
          <h2 id="closing-cta-title" className="font-heading text-3xl font-semibold text-white sm:text-4xl">
            {t(CLOSING.title)}
          </h2>
          <p className="mt-3 text-lg text-primary-100">{t(CLOSING.lead)}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
          <Link to="/donate" className="btn-primary btn-lg gap-2">
            {t(CLOSING.donate)} <ArrowRight aria-hidden="true" className="h-5 w-5" />
          </Link>
          <Link to="/zakat-calculator" className="btn-inverse-outline btn-lg gap-2">
            <Calculator aria-hidden="true" className="h-5 w-5" /> {t(CLOSING.calculate)}
          </Link>
        </div>
      </div>
    </section>
  )
}

export default ClosingCta
