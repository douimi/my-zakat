/**
 * /islamic-knowledge: kept as a route, but no longer a "knowledge base".
 *
 * It used to show four unlinked cards promising content that does not exist.
 * It now points to the guides we actually publish, and is the parent of the
 * smaller guides (Charity in Islam, Umrah guidelines, Book of duas) in their
 * breadcrumbs. The route stays because it is linked from outside.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, Calculator, Coins, HeartHandshake, Scale, Wallet, Wheat } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'Guides to giving', ar: 'أدلة العطاء' },
  seoDescription: {
    en: 'Short guides to zakat, the nisab, zakat on gold, zakat al-fitr, kaffarah and sadaqah, with calculators.',
    ar: 'أدلة مختصرة في الزكاة والنصاب وزكاة الذهب وزكاة الفطر والكفارة والصدقة، مع حاسبات.',
  },
  title: { en: 'Guides to giving', ar: 'أدلة العطاء' },
  lead: {
    en: 'Short, sourced guides to the kinds of giving we handle, each with a calculator where there is something to work out.',
    ar: 'أدلة مختصرة وموثّقة لأنواع العطاء التي نتولّاها، ومع كلٍّ منها حاسبة حيث يلزم الحساب.',
  },
  basicsName: { en: 'Zakat explained', ar: 'دليل الزكاة' },
  basicsBlurb: {
    en: 'What zakat is, who owes it, on what, and who receives it.',
    ar: 'ما الزكاة، ومن تجب عليه، وفي أي الأموال تجب، ومن يستحقها.',
  },
  nisabName: { en: 'The nisab today', ar: 'النصاب اليوم' },
  nisabBlurb: {
    en: 'The current threshold at which zakat is due, and how it is worked out.',
    ar: 'الحدّ الذي تجب عنده الزكاة في الوقت الحاضر، وكيف يُحسب.',
  },
  goldName: { en: 'Zakat on gold', ar: 'زكاة الذهب' },
  goldBlurb: {
    en: 'What is due on jewelry, coins and bars, from their weight and karat.',
    ar: 'الزكاة الواجبة في الحُليّ والعملات والسبائك بحسب الوزن والعيار.',
  },
  fitrName: { en: 'Zakat al-fitr', ar: 'زكاة الفطر' },
  fitrBlurb: {
    en: 'The amount due for each person before the Eid prayer at the end of Ramadan.',
    ar: 'المقدار الواجب عن كل فرد قبل صلاة العيد في ختام رمضان.',
  },
  kaffarahName: { en: 'Kaffarah', ar: 'الكفارة' },
  kaffarahBlurb: {
    en: 'The expiation for a fast or an oath broken on purpose, worked out by the number of days.',
    ar: 'كفارة الإفطار المتعمَّد في رمضان أو الحنث في اليمين، محسوبة بعدد الأيام.',
  },
  charityName: { en: 'Charity in Islam', ar: 'العطاء في الإسلام' },
  charityBlurb: {
    en: 'Zakat and sadaqah: what each one is, and how they differ.',
    ar: 'الزكاة والصدقة: ما كلٌّ منهما، وما الفرق بينهما.',
  },
  umrahName: { en: 'Umrah guidelines', ar: 'إرشادات العمرة' },
  umrahBlurb: {
    en: 'The four steps of umrah, and reminders before you travel.',
    ar: 'خطوات العمرة الأربع، وتنبيهات قبل السفر.',
  },
})

const GUIDES = [
  { path: '/zakat-education', name: M.basicsName, blurb: M.basicsBlurb, icon: BookOpen },
  { path: '/nisab', name: M.nisabName, blurb: M.nisabBlurb, icon: Scale },
  { path: '/zakat-on-gold', name: M.goldName, blurb: M.goldBlurb, icon: Coins },
  { path: '/zakat-al-fitr-calculator', name: M.fitrName, blurb: M.fitrBlurb, icon: Wheat },
  { path: '/kaffarah-calculator', name: M.kaffarahName, blurb: M.kaffarahBlurb, icon: Wallet },
  { path: '/charity-in-islam', name: M.charityName, blurb: M.charityBlurb, icon: HeartHandshake },
  { path: '/umrah-guidelines', name: M.umrahName, blurb: M.umrahBlurb, icon: BookOpen },
]

const IslamicKnowledge = () => {
  const t = useT()
  return (
    <div className="bg-white">
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/islamic-knowledge" />
      <PageHeader
        title={t(M.title)}
        description={t(M.lead)}
        actions={
          <Link to="/zakat-calculator" className="btn-secondary gap-2">
            <Calculator className="h-5 w-5" aria-hidden="true" />
            {t(C.zakatCalculator)}
          </Link>
        }
      />

      <div className="section">
        <div className="section-container">
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {GUIDES.map((guide) => (
              <li key={guide.path} className="flex">
                <Link to={guide.path} className="card-media group w-full flex-row items-start gap-4 p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50">
                    <guide.icon className="h-5 w-5 text-primary-700" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-semibold text-gray-900 group-hover:text-primary-800">
                      {t(guide.name)}
                      <ArrowRight className="h-4 w-4 text-primary-700" aria-hidden="true" />
                    </span>
                    <span className="mt-1 block text-sm text-gray-600">{t(guide.blurb)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

export default IslamicKnowledge
