/**
 * /quick-links: the single "Guides and tools" index. Only real pages: the
 * Book of duas (not ready) is not listed.
 */
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useT, type Message } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoDescription: {
    en: 'Every MyZakat calculator and guide in one place: zakat, nisab, zakat on gold, zakat al-fitr and kaffarah, plus ways to give.',
    ar: 'جميع حاسبات MyZakat وأدلتها في مكان واحد: الزكاة، والنصاب، وزكاة الذهب، وزكاة الفطر، والكفارة، وطرق التبرع.',
  },
  title: { en: 'Guides and tools', ar: 'أدلة وأدوات' },
  lead: { en: 'Every calculator and guide on the site, in one place.', ar: 'جميع الحاسبات والأدلة في الموقع، في مكان واحد.' },
  calculators: { en: 'Calculators', ar: 'الحاسبات' },
  guides: { en: 'Guides', ar: 'الأدلة' },
  give: { en: 'Give', ar: 'العطاء' },
  charity: { en: 'Charity in Islam', ar: 'العطاء في الإسلام' },
  umrah: { en: 'Umrah guidelines', ar: 'إرشادات العمرة' },
})

const GROUPS: { title: Message; links: { name: Message; href: string }[] }[] = [
  {
    title: M.calculators,
    links: [
      { name: C.zakatCalculator, href: '/zakat-calculator' },
      { name: C.zakatAlFitrCalculator, href: '/zakat-al-fitr-calculator' },
      { name: C.kaffarahCalculator, href: '/kaffarah-calculator' },
    ],
  },
  {
    title: M.guides,
    links: [
      { name: C.zakatEducation, href: '/zakat-education' },
      { name: C.nisab, href: '/nisab' },
      { name: C.zakatOnGold, href: '/zakat-on-gold' },
      { name: M.charity, href: '/charity-in-islam' },
      { name: M.umrah, href: '/umrah-guidelines' },
    ],
  },
  {
    title: M.give,
    links: [
      { name: C.projects, href: '/projects' },
      { name: C.programs, href: '/programs' },
      { name: C.donate, href: '/donate' },
    ],
  },
]

const QuickLinks = () => {
  const t = useT()
  return (
    <div className="bg-white">
      <SEOHead title={t(C.quickLinks)} description={t(M.seoDescription)} canonicalPath="/quick-links" />
      <PageHeader title={t(M.title)} description={t(M.lead)} />

      <div className="section">
        <div className="section-container">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {GROUPS.map((group, index) => (
              <section key={group.title.en} aria-labelledby={`quick-links-${index}`}>
                <h2 id={`quick-links-${index}`} className="mb-3 font-heading text-xl font-semibold text-primary-950">
                  {t(group.title)}
                </h2>
                <ul className="divide-y divide-gray-200 rounded-2xl border border-gray-200">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        to={link.href}
                        className="flex min-h-[44px] items-center justify-between gap-4 px-5 py-3.5 font-medium text-gray-900 transition-colors hover:bg-sand-50"
                      >
                        {t(link.name)}
                        <ArrowRight className="h-4 w-4 shrink-0 text-primary-700" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default QuickLinks
