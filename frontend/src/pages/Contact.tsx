import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { ArrowRight, Mail, MapPin, Phone } from 'lucide-react'
import { contactAPI } from '../utils/api'
import { useToast } from '../contexts/ToastContext'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import SocialLinks from '../components/trust/SocialLinks'
import { useSocialLinks } from '../hooks/useSiteSettings'
import { ORG } from '../utils/org'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  title: { en: 'Contact us', ar: 'اتصل بنا' },
  seoDescription: {
    en: 'Contact MyZakat by form, email or phone about zakat, a donation, sponsorship, volunteering or a partnership.',
    ar: 'تواصل مع MyZakat عبر النموذج أو البريد الإلكتروني أو الهاتف بشأن الزكاة أو تبرع أو كفالة أو التطوع أو الشراكة.',
  },
  lead: {
    en: 'Questions about zakat, a donation, sponsorship or a partnership? Write to us or call, and a member of our team will reply.',
    ar: 'لديك سؤال عن الزكاة أو عن تبرع أو كفالة أو شراكة؟ راسلنا أو اتصل بنا، وسيردّ عليك أحد أعضاء فريقنا.',
  },
  sentTitle: { en: 'Message sent', ar: 'تم إرسال رسالتك' },
  sentBody: {
    en: 'Thank you. We have emailed you a copy of your message, and we will reply as soon as we can.',
    ar: 'شكرًا لك. أرسلنا إليك نسخة من رسالتك بالبريد الإلكتروني، وسنردّ عليك في أقرب وقت ممكن بإذن الله.',
  },
  errorTitle: { en: 'Message not sent', ar: 'لم تُرسَل الرسالة' },
  errorBody: {
    en: 'We could not send your message. Please try again, or email us at {email}.',
    ar: 'تعذّر إرسال رسالتك. يُرجى المحاولة مرة أخرى، أو مراسلتنا على {email}.',
  },
  formTitle: { en: 'Send us a message', ar: 'راسلنا' },
  name: { en: 'Name', ar: 'الاسم' },
  namePlaceholder: { en: 'Your name', ar: 'اسمك' },
  email: { en: 'Email', ar: 'البريد الإلكتروني' },
  emailPlaceholder: { en: 'you@example.com', ar: 'you@example.com' },
  message: { en: 'Message', ar: 'الرسالة' },
  messagePlaceholder: { en: 'How can we help?', ar: 'كيف يمكننا مساعدتك؟' },
  sending: { en: 'Sending…', ar: 'جارٍ الإرسال…' },
  send: { en: 'Send message', ar: 'إرسال الرسالة' },
  afterSend: {
    en: 'You will receive an email with a copy of your message. To add anything, simply reply to it.',
    ar: 'سيصلك بريد إلكتروني فيه نسخة من رسالتك، وإن أردت إضافة شيء فما عليك إلا الرد عليه.',
  },
  otherWays: { en: 'Other ways to reach us', ar: 'طرق أخرى للتواصل معنا' },
  emailLabel: { en: 'Email', ar: 'البريد الإلكتروني' },
  phoneLabel: { en: 'Phone', ar: 'الهاتف' },
  mailLabel: { en: 'Mail', ar: 'البريد العادي' },
  followUs: { en: 'Follow us', ar: 'تابعنا' },
  quickTitle: { en: 'Looking for a quick answer?', ar: 'تبحث عن إجابة سريعة؟' },
  faq: { en: 'Questions and answers', ar: 'أسئلة وأجوبة' },
  myProposals: { en: 'Follow a funding application', ar: 'تابع طلب تمويل' },
  myRequest: { en: 'Follow a sponsorship request', ar: 'تابع طلب كفالة' },
})

interface ContactForm {
  name: string
  email: string
  message: string
}

const Contact = () => {
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<ContactForm>()
  const { showSuccess, showError } = useToast()
  const t = useT()
  const hasSocial = useSocialLinks().length > 0

  const onSubmit = async (data: ContactForm) => {
    try {
      await contactAPI.create(data)
      showSuccess(t(M.sentTitle), t(M.sentBody))
      reset()
    } catch (error) {
      showError(t(M.errorTitle), t(M.errorBody, { email: ORG.email }))
    }
  }

  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={t(M.title)} description={t(M.seoDescription)} canonicalPath="/contact" />
      <PageHeader crumbs={[{ to: '/about', label: t(C.about) }]} title={t(M.title)} description={t(M.lead)} />

      <div className="section">
        <div className="section-container grid grid-cols-1 gap-8 lg:grid-cols-5 lg:gap-12">
          <div className="card sm:p-8 lg:col-span-3">
            <h2 className="font-heading text-2xl font-semibold text-primary-950">{t(M.formTitle)}</h2>
            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-name" className="label">{t(M.name)}</label>
                  <input
                    id="contact-name"
                    autoComplete="name"
                    {...register('name', { required: true })}
                    className="input-field"
                    placeholder={t(M.namePlaceholder)}
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="label">{t(M.email)}</label>
                  <input
                    id="contact-email"
                    type="email"
                    autoComplete="email"
                    {...register('email', { required: true })}
                    className="input-field"
                    placeholder={t(M.emailPlaceholder)}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="contact-message" className="label">{t(M.message)}</label>
                <textarea
                  id="contact-message"
                  {...register('message', { required: true })}
                  rows={7}
                  className="input-field"
                  placeholder={t(M.messagePlaceholder)}
                />
              </div>
              <button type="submit" disabled={isSubmitting} className="btn-primary w-full sm:w-auto">
                {isSubmitting ? t(M.sending) : t(M.send)}
              </button>
              <p className="help-text">{t(M.afterSend)}</p>
            </form>
          </div>

          <aside className="space-y-6 lg:col-span-2">
            <div className="card">
              <h2 className="card-title">{t(M.otherWays)}</h2>
              <ul className="mt-4 space-y-4 text-gray-700">
                <li className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-800">
                    <Mail className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm text-gray-600">{t(M.emailLabel)}</p>
                    <a href={`mailto:${ORG.email}`} className="link">{ORG.email}</a>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-800">
                    <Phone className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm text-gray-600">{t(M.phoneLabel)}</p>
                    <a href={ORG.phoneHref} className="link" dir="ltr">{ORG.phoneDisplay}</a>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-800">
                    <MapPin className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm text-gray-600">{t(M.mailLabel)}</p>
                    <p>{ORG.legalName}</p>
                    <p>{t(C.address)}</p>
                  </div>
                </li>
              </ul>
            </div>

            {hasSocial && (
              <div className="card-tinted">
                <h2 className="card-title mb-4">{t(M.followUs)}</h2>
                <SocialLinks />
              </div>
            )}

            <div className="card-tinted">
              <h2 className="card-title">{t(M.quickTitle)}</h2>
              <ul className="mt-3 space-y-2">
                {[
                  { to: '/faq', label: M.faq },
                  { to: '/my-proposals', label: M.myProposals },
                  { to: '/my-requests', label: M.myRequest },
                ].map((item) => (
                  <li key={item.to}>
                    <Link to={item.to} className="link inline-flex items-center gap-1">
                      {t(item.label)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

export default Contact
