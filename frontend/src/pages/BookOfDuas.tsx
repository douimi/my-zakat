/**
 * /book-of-duas: the route stays, but the page does not promise a collection
 * it does not hold. It used to announce "a comprehensive collection of
 * authentic supplications" above five title-only cards.
 *
 * Owner decision pending: supply real duas (Arabic, transliteration,
 * translation, source), or drop the route from the sitemap and noindex it.
 * When duas arrive, the Arabic text is the primary content on /ar and the
 * transliteration belongs to the English site only. Never write the Arabic of
 * a dua from memory: it must come, with its source, from the foundation.
 */
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  title: { en: 'Book of duas', ar: 'كتاب الأدعية' },
  guidesCrumb: { en: 'Guides to giving', ar: 'أدلة العطاء' },
  seoDescription: {
    en: 'A collection of duas (supplications) from MyZakat is in preparation. In the meantime, read our guides to zakat and charity.',
    ar: 'نُعِدّ في MyZakat مجموعة من الأدعية. وإلى حين اكتمالها، اطّلع على أدلتنا في الزكاة والعطاء.',
  },
  lead: { en: 'This collection is not ready yet.', ar: 'هذه المجموعة لم تكتمل بعد.' },
  meantime: {
    en: 'We will publish it only with each dua’s source. In the meantime, these guides explain zakat and charity:',
    ar: 'لن ننشرها إلا مقرونةً بمصدر كل دعاء. وإلى حين ذلك، تشرح هذه الأدلة الزكاة والعطاء:',
  },
  charity: { en: 'Charity in Islam', ar: 'العطاء في الإسلام' },
  allGuides: { en: 'All guides', ar: 'جميع الأدلة' },
})

const BookOfDuas = () => {
  const t = useT()
  const links = [
    { to: '/zakat-education', label: t(C.zakatEducation) },
    { to: '/charity-in-islam', label: t(M.charity) },
    { to: '/zakat-calculator', label: t(C.zakatCalculator) },
    { to: '/islamic-knowledge', label: t(M.allGuides) },
  ]
  return (
    <div className="bg-white">
      <SEOHead title={t(M.title)} description={t(M.seoDescription)} canonicalPath="/book-of-duas" />
      <PageHeader
        title={t(M.title)}
        crumbs={[{ to: '/islamic-knowledge', label: t(M.guidesCrumb) }]}
        description={t(M.lead)}
      />

      <div className="section">
        <div className="section-container">
          <div className="max-w-2xl">
            <p className="text-lg leading-relaxed text-gray-700">{t(M.meantime)}</p>
            <ul className="mt-6 divide-y divide-gray-200 rounded-2xl border border-gray-200">
              {links.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="flex min-h-[44px] items-center justify-between gap-4 px-5 py-4 font-medium text-gray-900 transition-colors hover:bg-sand-50"
                  >
                    {link.label}
                    <ArrowRight className="h-4 w-4 shrink-0 text-primary-700" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

export default BookOfDuas
