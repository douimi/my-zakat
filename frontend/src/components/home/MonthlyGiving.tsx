/**
 * Monthly giving, as the client's first site had it ("Join our monthly
 * donors"). Each amount opens the donate page set to a monthly gift; the
 * cancellation line matches the donate page and Terms §4.3–4.4.
 */
import { Link } from 'react-router-dom'
import { CalendarCheck, Mail, Settings2 } from 'lucide-react'
import { defineMessages, useFormat, useT } from '../../i18n'

const M = defineMessages({
  eyebrow: { en: 'Monthly giving', ar: 'العطاء الشهري' },
  title: { en: 'Give a little every month', ar: 'تبرّع بقليل كل شهر' },
  lead: {
    en: 'A monthly gift lets us plan ahead, so families can count on help that arrives every month, not once.',
    ar: 'التبرع الشهري يتيح لنا التخطيط مسبقًا، فتجد الأسر عونًا تعتمد عليه كل شهر، لا مرة واحدة فقط.',
  },
  choose: { en: 'You choose the amount, charged on the same date each month.', ar: 'أنت تختار المبلغ، ويُخصم في التاريخ نفسه من كل شهر.' },
  change: { en: 'Stop it at any time, from your account or by email.', ar: 'يمكنك إيقافه متى شئت، من حسابك أو عبر البريد الإلكتروني.' },
  receipt: { en: 'A tax receipt arrives by email for every payment.', ar: 'يصلك إيصال ضريبي بالبريد الإلكتروني عن كل دفعة.' },
  perMonth: { en: '{amount} a month', ar: '{amount} شهريًا' },
  other: { en: 'Another amount', ar: 'مبلغ آخر' },
  amountsLabel: { en: 'Choose a monthly amount', ar: 'اختر مبلغًا شهريًا' },
})

const AMOUNTS = [25, 50, 100]

const MonthlyGiving = ({ className = 'section' }: { className?: string }) => {
  const t = useT()
  const { money } = useFormat()
  const points = [
    { Icon: CalendarCheck, text: t(M.choose) },
    { Icon: Settings2, text: t(M.change) },
    { Icon: Mail, text: t(M.receipt) },
  ]
  return (
    <section aria-labelledby="home-monthly-title" className={className}>
      <div className="section-container grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="eyebrow">{t(M.eyebrow)}</p>
          <h2 id="home-monthly-title" className="section-title mt-2">{t(M.title)}</h2>
          <p className="section-lead">{t(M.lead)}</p>
          <ul className="mt-6 space-y-3">
            {points.map(({ Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-gray-700">
                <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent-700" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card sm:p-8">
          <p id="home-monthly-amounts" className="font-heading text-xl font-semibold text-primary-950">{t(M.amountsLabel)}</p>
          <div role="group" aria-labelledby="home-monthly-amounts" className="mt-5 grid gap-3 sm:grid-cols-3">
            {AMOUNTS.map((amount) => (
              <Link
                key={amount}
                to={`/donate?amount=${amount}&frequency=Monthly`}
                className="btn-secondary !px-3 text-base"
              >
                {t(M.perMonth, { amount: money(amount * 100) })}
              </Link>
            ))}
          </div>
          <Link to="/donate?frequency=Monthly" className="btn-primary mt-4 w-full">
            {t(M.other)}
          </Link>
        </div>
      </div>
    </section>
  )
}

export default MonthlyGiving
