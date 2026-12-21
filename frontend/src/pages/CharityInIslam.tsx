/**
 * /charity-in-islam: kept as a route. Its longer content lives on
 * /zakat-education ("Zakat and sadaqah"); this page keeps the short version
 * and points there and to the calculator.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator, HeartHandshake, Scale } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  title: { en: 'Charity in Islam', ar: 'العطاء في الإسلام' },
  guidesCrumb: { en: 'Guides to giving', ar: 'أدلة العطاء' },
  seoDescription: {
    en: 'Zakat and sadaqah in Islam: what each one is, when it is given, and how they differ.',
    ar: 'الزكاة والصدقة في الإسلام: ما كلٌّ منهما، ومتى تُعطى، وما الفرق بينهما.',
  },
  lead: { en: 'The two kinds of giving we handle: zakat and sadaqah.', ar: 'نوعا العطاء اللذان نتولّاهما: الزكاة والصدقة.' },
  zakat: { en: 'Zakat', ar: 'الزكاة' },
  zakatTag: { en: 'Obligatory', ar: 'فريضة' },
  zakatBody: {
    en: 'Zakat is one of the five pillars of Islam: an obligatory charity that purifies wealth and meets the needs of people in need.',
    ar: 'الزكاة ركن من أركان الإسلام الخمسة، وهي فريضة مالية تطهّر المال وتسدّ حاجة المحتاجين.',
  },
  zakatPoint: {
    en: '2.5% of qualifying wealth held for a lunar year at or above the nisab.',
    ar: 'ربع العشر (2.5%) من المال الزكوي الذي بلغ النصاب وحال عليه حول قمري.',
  },
  sadaqah: { en: 'Sadaqah', ar: 'الصدقة' },
  sadaqahTag: { en: 'Voluntary', ar: 'تطوّع' },
  sadaqahBody: {
    en: 'Voluntary charity that can be given at any time and in any amount, and it brings blessing and reward.',
    ar: 'عطاء تطوّعي يُبذل في أي وقت وبأي مقدار، وفيه البركة والأجر.',
  },
  sadaqahPoint: {
    en: 'No minimum and no set rate: any amount, to anyone in need.',
    ar: 'لا حدّ أدنى لها ولا نسبة محددة: أي مبلغ، لكل محتاج.',
  },
  inDetail: { en: 'Zakat in detail', ar: 'الزكاة بالتفصيل' },
  workOut: { en: 'Work out your zakat', ar: 'احسب زكاتك' },
})

const CharityInIslam = () => {
  const t = useT()
  const cards = [
    { id: 'charity-zakat', title: M.zakat, tag: M.zakatTag, body: M.zakatBody, point: M.zakatPoint, icon: Scale },
    { id: 'charity-sadaqah', title: M.sadaqah, tag: M.sadaqahTag, body: M.sadaqahBody, point: M.sadaqahPoint, icon: HeartHandshake },
  ]
  return (
    <div className="bg-white">
      <SEOHead title={t(M.title)} description={t(M.seoDescription)} canonicalPath="/charity-in-islam" />
      <PageHeader
        title={t(M.title)}
        crumbs={[{ to: '/islamic-knowledge', label: t(M.guidesCrumb) }]}
        description={t(M.lead)}
      />

      <div className="section">
        <div className="section-container">
          <div className="grid max-w-4xl grid-cols-1 gap-5 md:grid-cols-2">
            {cards.map((card) => (
              <section key={card.id} className="card flex flex-col sm:p-8" aria-labelledby={card.id}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-50">
                    <card.icon className="h-5 w-5 text-primary-700" aria-hidden="true" />
                  </span>
                  <span className="badge-neutral">{t(card.tag)}</span>
                </div>
                <h2 id={card.id} className="mt-4 font-heading text-2xl font-semibold text-primary-950">{t(card.title)}</h2>
                <p className="mt-2 leading-relaxed text-gray-700">{t(card.body)}</p>
                <p className="mt-4 border-t border-gray-100 pt-4 text-sm text-gray-600">{t(card.point)}</p>
              </section>
            ))}
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link to="/zakat-calculator" className="btn-secondary gap-2">
              <Calculator className="h-5 w-5" aria-hidden="true" />
              {t(M.workOut)}
            </Link>
            <Link to="/zakat-education" className="link inline-flex items-center gap-1.5 sm:ms-4">
              {t(M.inDetail)}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default CharityInIslam
