/**
 * Homepage invitation to the zakat calculator: what zakat is in two lines,
 * three rules of thumb, and the way to the calculator and the nisab page.
 * The three figures are rules of zakat, not claims about the organisation.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator } from 'lucide-react'
import { defineMessages, useT } from '../../i18n'

const M = defineMessages({
  eyebrow: { en: 'Zakat', ar: 'الزكاة' },
  title: { en: 'Work out the zakat you owe', ar: 'احسب الزكاة الواجبة عليك' },
  lead: {
    en: 'Zakat is one of the five pillars of Islam. Once a year, a Muslim whose wealth has stayed above the nisab gives 2.5% of it to the people entitled to receive it.',
    ar: 'الزكاة ركن من أركان الإسلام الخمسة؛ يُخرج المسلم كل عام ربع العشر (2.5%) من ماله إذا بلغ النصاب وحال عليه الحول، ويدفعه إلى مستحقيه.',
  },
  calculate: { en: 'Calculate my zakat', ar: 'احسب زكاتي' },
  nisab: { en: 'What is the nisab today?', ar: 'كم يبلغ النصاب اليوم؟' },
  rulesLabel: { en: 'Zakat in three figures', ar: 'الزكاة في ثلاثة أرقام' },
  rateFigure: { en: '2.5%', ar: '2.5%' },
  rateText: {
    en: 'of your cash, savings, gold, silver, shares and trade goods',
    ar: 'من النقود والمدخرات والذهب والفضة والأسهم وعروض التجارة',
  },
  yearFigure: { en: '1 lunar year', ar: 'حول قمري' },
  yearText: {
    en: 'is how long your wealth must stay at or above the nisab',
    ar: 'يجب أن يمضي على مالك وهو بالغ النصاب أو يزيد عليه',
  },
  groupsFigure: { en: '8 groups', ar: '8 أصناف' },
  groupsText: {
    en: 'of people may receive zakat, as named in the Qur’an (9:60)',
    ar: 'يستحقون الزكاة، حدّدتهم الآية 60 من سورة التوبة',
  },
})

const ZakatInvite = ({ className = 'section' }: { className?: string }) => {
  const t = useT()
  const rules = [
    { figure: t(M.rateFigure), text: t(M.rateText) },
    { figure: t(M.yearFigure), text: t(M.yearText) },
    { figure: t(M.groupsFigure), text: t(M.groupsText) },
  ]

  return (
    <section aria-labelledby="home-zakat-title" className={className}>
      <div className="section-container grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <p className="eyebrow">{t(M.eyebrow)}</p>
          <h2 id="home-zakat-title" className="section-title mt-2">{t(M.title)}</h2>
          <p className="section-lead">{t(M.lead)}</p>
          <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
            <Link to="/zakat-calculator" className="btn-secondary btn-lg gap-2">
              <Calculator aria-hidden="true" className="h-5 w-5" /> {t(M.calculate)}
            </Link>
            <Link to="/nisab" className="link inline-flex min-h-[44px] items-center gap-1">
              {t(M.nisab)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <dl aria-label={t(M.rulesLabel)} className="card-tinted divide-y divide-sand-200 p-0">
          {rules.map(({ figure, text }) => (
            <div key={figure} className="flex flex-col gap-1 px-6 py-5 sm:flex-row sm:items-baseline sm:gap-5">
              <dt className="shrink-0 font-heading text-2xl font-semibold text-primary-900 sm:w-40">{figure}</dt>
              <dd className="text-gray-700">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

export default ZakatInvite
