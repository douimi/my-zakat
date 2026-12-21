/**
 * Any public URL that matches no route (registered last inside the public
 * Layout, so /login, /register and /admin keep their own routes). Says plainly
 * that the page is not here and offers the pages people usually came for.
 * noindex: a missing page must never be indexed.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator, FolderOpen, HeartHandshake, Home, Mail } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useT, type Message } from '../i18n'

const M = defineMessages({
  seoTitle: { en: 'Page not found', ar: 'الصفحة غير موجودة' },
  title: { en: 'We can’t find that page', ar: 'لم نجد هذه الصفحة' },
  lead: {
    en: 'The link may be out of date, or the address may have a typo. These pages should help you find what you were looking for.',
    ar: 'ربما انتهت صلاحية الرابط، أو في العنوان خطأ مطبعي. قد تساعدك هذه الصفحات في الوصول إلى ما تبحث عنه.',
  },
  home: { en: 'Home page', ar: 'الصفحة الرئيسية' },
  homeSub: { en: 'Start again from the beginning', ar: 'ابدأ من جديد' },
  projects: { en: 'Our projects', ar: 'مشاريعنا' },
  projectsSub: { en: 'Projects open for donations, and the ones already completed', ar: 'المشاريع المفتوحة للتبرع، وتلك التي أنجزناها' },
  donate: { en: 'Donate', ar: 'تبرّع' },
  donateSub: { en: 'Give your zakat or sadaqah securely', ar: 'أدِّ زكاتك أو صدقتك بأمان' },
  calculator: { en: 'Zakat calculator', ar: 'حاسبة الزكاة' },
  calculatorSub: { en: 'Work out how much zakat you owe', ar: 'احسب مقدار الزكاة الواجبة عليك' },
  contact: { en: 'Contact us', ar: 'اتصل بنا' },
  contactSub: { en: 'Tell us what you were looking for', ar: 'أخبرنا بما كنت تبحث عنه' },
})

const LINKS: { to: string; Icon: typeof Home; title: Message; sub: Message }[] = [
  { to: '/', Icon: Home, title: M.home, sub: M.homeSub },
  { to: '/projects', Icon: FolderOpen, title: M.projects, sub: M.projectsSub },
  { to: '/donate', Icon: HeartHandshake, title: M.donate, sub: M.donateSub },
  { to: '/zakat-calculator', Icon: Calculator, title: M.calculator, sub: M.calculatorSub },
  { to: '/contact', Icon: Mail, title: M.contact, sub: M.contactSub },
]

const NotFound = () => {
  const t = useT()
  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={t(M.seoTitle)} noindex />
      <PageHeader crumbs={false} eyebrow="404" title={t(M.title)} description={t(M.lead)} />
      <div className="section">
        <div className="section-container">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LINKS.map(({ to, Icon, title, sub }) => (
              <li key={to}>
                <Link to={to} className="card-media group h-full flex-row items-start gap-4 p-5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-800">
                    <Icon aria-hidden="true" className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-semibold text-primary-950 group-hover:text-primary-700">
                      {t(title)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </span>
                    <span className="mt-1 block text-sm text-gray-600">{t(sub)}</span>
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

export default NotFound
