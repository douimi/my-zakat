/**
 * Ways to help beyond a donation, as the client's first site had them
 * ("Get involved"): volunteer, hold a fundraiser, apply for funding as an
 * association, spread the word. Each card leads to a page that exists.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, Megaphone, Share2, Users } from 'lucide-react'
import { defineMessages, useT } from '../../i18n'

const M = defineMessages({
  title: { en: 'Other ways to help', ar: 'طرق أخرى للمساعدة' },
  lead: { en: 'Not every gift is money. Here is what else you can do.', ar: 'ليس كل عطاء مالًا. إليك ما يمكنك فعله أيضًا.' },
  volunteerTitle: { en: 'Volunteer', ar: 'تطوّع معنا' },
  volunteerBody: { en: 'Give your time at events, in your community or from home.', ar: 'امنحنا من وقتك في الفعاليات أو في مجتمعك أو من بيتك.' },
  volunteerCta: { en: 'Become a volunteer', ar: 'كن متطوعًا' },
  fundraiserTitle: { en: 'Hold a fundraiser', ar: 'نظّم حملة تبرعات' },
  fundraiserBody: { en: 'Gather your mosque, school or friends around a project, and we will help you.', ar: 'اجمع مسجدك أو مدرستك أو أصدقاءك حول مشروع، وسنساعدك في ذلك.' },
  fundraiserCta: { en: 'Contact us', ar: 'تواصل معنا' },
  applyTitle: { en: 'Apply for funding', ar: 'اطلب تمويلًا' },
  applyBody: { en: 'An association working with families in need? Tell us about your project.', ar: 'جمعية تعمل مع الأسر المحتاجة؟ عرّفنا بمشروعك.' },
  applyCta: { en: 'Submit a project', ar: 'قدّم مشروعك' },
  shareTitle: { en: 'Spread the word', ar: 'عرّف الناس بنا' },
  shareBody: { en: 'Tell someone who pays zakat about us. Word of mouth is how we grow.', ar: 'حدّث من يُخرج زكاته عنّا، فبالكلمة الطيبة ننمو.' },
  shareCta: { en: 'See our stories', ar: 'اطّلع على قصصنا' },
})

const STRETCHED = 'after:absolute after:inset-0 after:content-[""] focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary-600'

const WaysToHelp = ({ className = 'section' }: { className?: string }) => {
  const t = useT()
  const cards = [
    { Icon: Users, title: M.volunteerTitle, body: M.volunteerBody, cta: M.volunteerCta, to: '/volunteer' },
    { Icon: Megaphone, title: M.fundraiserTitle, body: M.fundraiserBody, cta: M.fundraiserCta, to: '/contact' },
    { Icon: Building2, title: M.applyTitle, body: M.applyBody, cta: M.applyCta, to: '/submit-proposal' },
    { Icon: Share2, title: M.shareTitle, body: M.shareBody, cta: M.shareCta, to: '/stories' },
  ]
  return (
    <section aria-labelledby="home-help-title" className={className}>
      <div className="section-container">
        <div className="mb-8">
          <h2 id="home-help-title" className="section-title">{t(M.title)}</h2>
          <p className="section-lead">{t(M.lead)}</p>
        </div>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map(({ Icon, title, body, cta, to }) => (
            <li key={to} className="card-media relative p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <h3 className="card-title mt-4">{t(title)}</h3>
              <p className="mt-2 flex-1 text-gray-600">{t(body)}</p>
              <Link to={to} className={`mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary-700 ${STRETCHED}`}>
                {t(cta)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default WaysToHelp
