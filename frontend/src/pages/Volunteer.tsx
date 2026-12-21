import { Fragment, useState, type ReactNode } from 'react'
import { useMutation } from 'react-query'
import { ArrowRight, CalendarDays, CheckCircle, GraduationCap, Megaphone, Package } from 'lucide-react'
import { volunteersAPI } from '../utils/api'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { ORG } from '../utils/org'
import { defineMessages, useT, type Message } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  title: { en: 'Volunteer with us', ar: 'تطوّع معنا' },
  seoDescription: {
    en: 'Volunteer with MyZakat: help with food distributions, outreach, children’s education and fundraising events. Tell us what you would like to do.',
    ar: 'تطوّع مع MyZakat: ساعد في توزيع الطعام، والتواصل مع المجتمع، وتعليم الأطفال، وفعاليات جمع التبرعات. أخبرنا بما تودّ القيام به.',
  },
  lead: {
    en: 'Give some of your time: pack and hand out food, help at our events, or reach families in your community. Tell us what you would like to do and we will be in touch.',
    ar: 'امنحنا شيئًا من وقتك: جهّز الطرود الغذائية ووزّعها، أو ساعد في فعالياتنا، أو تواصل مع الأسر في مجتمعك. أخبرنا بما تودّ القيام به، وسنتواصل معك.',
  },
  thankYou: { en: 'Thank you for offering your time', ar: 'جزاك الله خيرًا على وقتك' },
  sent: {
    en: 'We have received your application and emailed you a confirmation. We will be in touch about next steps.',
    ar: 'وصلنا طلبك، وأرسلنا إليك تأكيدًا بالبريد الإلكتروني، وسنتواصل معك بشأن الخطوات التالية.',
  },
  another: { en: 'Send another application', ar: 'أرسل طلبًا آخر' },
  formTitle: { en: 'Your application', ar: 'طلب التطوع' },
  allRequired: { en: 'All fields are required.', ar: 'جميع الحقول مطلوبة.' },
  fullName: { en: 'Full name', ar: 'الاسم الكامل' },
  fullNamePlaceholder: { en: 'Your full name', ar: 'اسمك الكامل' },
  email: { en: 'Email', ar: 'البريد الإلكتروني' },
  emailPlaceholder: { en: 'you@example.com', ar: 'you@example.com' },
  interest: { en: 'How would you like to help?', ar: 'كيف تودّ أن تساعد؟' },
  interestPlaceholder: { en: 'Choose one', ar: 'اختر مجالًا' },
  error: {
    en: 'We could not send your application. Please try again, or email us at {email}.',
    ar: 'تعذّر إرسال طلبك. يُرجى المحاولة مرة أخرى، أو مراسلتنا على {email}.',
  },
  submitting: { en: 'Sending…', ar: 'جارٍ الإرسال…' },
  submit: { en: 'Send my application', ar: 'أرسل طلبي' },
  questions: { en: 'Questions first? Email {email}.', ar: 'لديك أسئلة أولًا؟ راسلنا على {email}.' },
  waysToHelp: { en: 'Ways to help', ar: 'مجالات المساعدة' },

  // Roles and interests
  foodDistribution: { en: 'Food distribution', ar: 'توزيع الطعام' },
  foodDistributionDesc: {
    en: 'Pack meals and food parcels, and hand them out to families in need.',
    ar: 'تجهيز الوجبات والسلال الغذائية وتوزيعها على الأسر المحتاجة.',
  },
  communityOutreach: { en: 'Community outreach', ar: 'التواصل المجتمعي' },
  communityOutreachDesc: {
    en: 'Help us find the families in your area who need support.',
    ar: 'ساعدنا في الوصول إلى الأسر المحتاجة إلى الدعم في منطقتك.',
  },
  educationalSupport: { en: 'Education', ar: 'التعليم' },
  educationalSupportDesc: {
    en: 'Help with educational programs and mentoring for children.',
    ar: 'المساعدة في البرامج التعليمية ومرافقة الأطفال وتوجيههم.',
  },
  eventOrganization: { en: 'Events', ar: 'الفعاليات' },
  eventOrganizationDesc: {
    en: 'Help run fundraising events and awareness campaigns.',
    ar: 'المساعدة في تنظيم فعاليات جمع التبرعات وحملات التوعية.',
  },
  administrativeSupport: { en: 'Office and admin support', ar: 'الدعم الإداري' },
  socialMedia: { en: 'Social media and communications', ar: 'وسائل التواصل الاجتماعي والإعلام' },
  fundraising: { en: 'Fundraising', ar: 'جمع التبرعات' },
  other: { en: 'Something else', ar: 'مجال آخر' },
})

const VOLUNTEER_ROLES: { Icon: typeof Package; title: Message; description: Message }[] = [
  { Icon: Package, title: M.foodDistribution, description: M.foodDistributionDesc },
  { Icon: Megaphone, title: M.communityOutreach, description: M.communityOutreachDesc },
  { Icon: GraduationCap, title: M.educationalSupport, description: M.educationalSupportDesc },
  { Icon: CalendarDays, title: M.eventOrganization, description: M.eventOrganizationDesc },
]

/**
 * The submitted value stays the original English name (it is what the team
 * reads in the admin list and the acknowledgement email quotes); only the
 * label shown to the visitor is translated.
 */
const INTEREST_OPTIONS: { value: string; label: Message }[] = [
  { value: 'Food Distribution', label: M.foodDistribution },
  { value: 'Community Outreach', label: M.communityOutreach },
  { value: 'Educational Support', label: M.educationalSupport },
  { value: 'Event Organization', label: M.eventOrganization },
  { value: 'Administrative Support', label: M.administrativeSupport },
  { value: 'Social Media & Marketing', label: M.socialMedia },
  { value: 'Fundraising', label: M.fundraising },
  { value: 'Other', label: M.other },
]

/** Put React nodes into the `{slot}`s of a translated sentence (word order differs per language). */
const fill = (text: string, slots: Record<string, ReactNode>) =>
  text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <Fragment key={i}>{slots[part]}</Fragment> : part))

const Volunteer = () => {
  const [formData, setFormData] = useState({ name: '', email: '', interest: '' })
  const [submitted, setSubmitted] = useState(false)
  const t = useT()

  const submitMutation = useMutation(volunteersAPI.create, {
    onSuccess: () => {
      setSubmitted(true)
      setFormData({ name: '', email: '', interest: '' })
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    submitMutation.mutate(formData)
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const emailLink = <a href={`mailto:${ORG.email}`} className="link">{ORG.email}</a>

  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={t(M.title)} description={t(M.seoDescription)} canonicalPath="/volunteer" />
      <PageHeader crumbs={[{ to: '/about', label: t(C.about) }]} title={t(M.title)} description={t(M.lead)} />

      <div className="section">
        <div className="section-container grid grid-cols-1 gap-10 lg:grid-cols-5 lg:gap-14">
          {/* The form comes first: it is the one thing to do on this page. */}
          <div className="lg:col-span-3">
            {submitted ? (
              <div className="card text-center sm:p-10" role="status">
                <CheckCircle className="mx-auto mb-4 h-12 w-12 text-accent-700" aria-hidden="true" />
                <h2 className="font-heading text-2xl font-semibold text-primary-950">{t(M.thankYou)}</h2>
                <p className="mx-auto mt-2 max-w-md text-gray-600">{t(M.sent)}</p>
                <button type="button" onClick={() => setSubmitted(false)} className="btn-secondary mt-6">
                  {t(M.another)}
                </button>
              </div>
            ) : (
              <div className="card sm:p-8">
                <h2 className="font-heading text-2xl font-semibold text-primary-950">{t(M.formTitle)}</h2>
                <p className="mt-1 text-sm text-gray-600">{t(M.allRequired)}</p>
                <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="name" className="label">{t(M.fullName)}</label>
                      <input type="text" id="name" name="name" value={formData.name} onChange={handleChange}
                        required autoComplete="name" className="input-field" placeholder={t(M.fullNamePlaceholder)} />
                    </div>
                    <div>
                      <label htmlFor="email" className="label">{t(M.email)}</label>
                      <input type="email" id="email" name="email" value={formData.email} onChange={handleChange}
                        required autoComplete="email" className="input-field" placeholder={t(M.emailPlaceholder)} />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="interest" className="label">{t(M.interest)}</label>
                    <select id="interest" name="interest" value={formData.interest} onChange={handleChange}
                      required className="input-field">
                      <option value="">{t(M.interestPlaceholder)}</option>
                      {INTEREST_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{t(option.label)}</option>
                      ))}
                    </select>
                  </div>

                  {submitMutation.isError && (
                    <p className="alert-error" role="alert">{t(M.error, { email: ORG.email })}</p>
                  )}

                  <button type="submit" disabled={submitMutation.isLoading} className="btn-primary w-full gap-2 sm:w-auto">
                    {submitMutation.isLoading ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-b-2 border-white" aria-hidden="true" />
                        {t(M.submitting)}
                      </>
                    ) : (
                      <>
                        {t(M.submit)}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}

            <p className="mt-6 text-sm text-gray-600">{fill(t(M.questions), { email: emailLink })}</p>
          </div>

          <section className="lg:col-span-2" aria-labelledby="volunteer-roles">
            <h2 id="volunteer-roles" className="font-heading text-2xl font-semibold text-primary-950">{t(M.waysToHelp)}</h2>
            <ul className="mt-5 space-y-3">
              {VOLUNTEER_ROLES.map(({ Icon, title, description }) => (
                <li key={title.en} className="card-tinted flex gap-4 p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-primary-800">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-semibold text-gray-900">{t(title)}</h3>
                    <p className="mt-1 text-sm text-gray-600">{t(description)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}

export default Volunteer
