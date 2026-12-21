import { Fragment, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Camera, Check, Heart, Mail, Share2, Users } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import SocialLinks from '../components/trust/SocialLinks'
import { useSocialLinks } from '../hooks/useSiteSettings'
import { defineMessages, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'
import { ORG } from '../utils/org'

const M = defineMessages({
  seoTitle: { en: 'Thank you for your donation', ar: 'شكرًا لتبرعك' },
  seoDescription: {
    en: 'Thank you for giving through MyZakat. Your tax receipt is on its way by email.',
    ar: 'شكرًا لعطائك عبر MyZakat. إيصالك الضريبي في طريقه إليك بالبريد الإلكتروني.',
  },
  crumb: { en: 'Thank you', ar: 'شكرًا لك' },
  eyebrow: { en: 'Payment received', ar: 'تم استلام الدفع' },
  title: { en: 'Thank you for your donation', ar: 'جزاك الله خيرًا على تبرعك' },
  lead: {
    en: 'Your payment went through. May Allah accept it from you.',
    ar: 'تمّت عملية الدفع بنجاح. تقبّل الله منك وأجزل لك الأجر.',
  },

  nextTitle: { en: 'What happens next', ar: 'ماذا يحدث بعد ذلك' },
  nextLead: {
    en: 'Nothing more to do on your side. Here is what to expect.',
    ar: 'لا شيء مطلوب منك بعد الآن، وإليك ما يمكنك توقّعه.',
  },
  receiptTitle: { en: 'Your receipt arrives by email', ar: 'يصلك إيصالك بالبريد الإلكتروني' },
  receiptBody: {
    en: 'Your tax receipt, with our EIN {ein}, is sent to the address you gave. Keep it for your tax return. Not there in a few minutes? Check your spam folder, or write to {email}.',
    ar: 'نرسل إيصالك الضريبي، وفيه رقمنا الضريبي {ein}، إلى البريد الذي أدخلته، فاحتفظ به لإقرارك الضريبي. إن لم يصلك خلال دقائق فتحقّق من مجلد الرسائل غير المرغوب فيها، أو راسلنا على {email}.',
  },
  recurringNote: {
    en: 'Set up a monthly or yearly gift? You can cancel it any time from your account, or by emailing us.',
    ar: 'هل اخترت تبرعًا شهريًا أو سنويًا؟ يمكنك إلغاؤه في أي وقت من حسابك أو بمراسلتنا.',
  },
  myAccount: { en: 'Go to my account', ar: 'الانتقال إلى حسابي' },
  resultTitle: { en: 'See where gifts go', ar: 'شاهد أين يذهب العطاء' },
  resultBody: {
    en: 'Our field teams send photos and videos from the distributions. We publish them on each completed project’s page.',
    ar: 'ترسل فرقنا الميدانية صورًا ومقاطع فيديو من التوزيعات، وننشرها على صفحة كل مشروع مكتمل.',
  },
  resultLink: { en: 'View completed projects', ar: 'تصفّح المشاريع المنجزة' },
  followTitle: { en: 'Follow our work', ar: 'تابع عملنا' },
  followBody: {
    en: 'We share news from the field on social media.',
    ar: 'ننشر أخبار الميدان على وسائل التواصل الاجتماعي.',
  },
  shareTitle: { en: 'Tell a friend', ar: 'أخبر صديقًا' },
  shareBody: {
    en: 'Know someone working out their zakat? Send them our page.',
    ar: 'هل تعرف من يحسب زكاته؟ أرسل إليه صفحتنا.',
  },
  shareButton: { en: 'Share MyZakat', ar: 'شارك MyZakat' },
  shareText: {
    en: 'I gave my zakat and sadaqah through MyZakat, a US nonprofit that shows you where your gift goes.',
    ar: 'أدّيت زكاتي وصدقتي عبر MyZakat، وهي مؤسسة أمريكية غير ربحية تريك أين يذهب عطاؤك.',
  },
  copied: { en: 'Link copied', ar: 'تم نسخ الرابط' },

  moreTitle: { en: 'Keep giving', ar: 'واصل العطاء' },
  moreLead: {
    en: 'Back a project with a clear goal, or support one child or one family every month.',
    ar: 'ادعم مشروعًا له هدف واضح، أو اكفل طفلًا أو أسرة كل شهر.',
  },
  projectsTitle: { en: 'Open projects', ar: 'المشاريع المفتوحة' },
  projectsBody: { en: 'Choose a project and follow it to the end.', ar: 'اختر مشروعًا وتابعه حتى اكتماله.' },
  sponsorTitle: { en: 'Sponsor an orphan or a family', ar: 'اكفل يتيمًا أو أسرة' },
  sponsorBody: { en: 'A monthly gift for one child or one household.', ar: 'عطاء شهري لطفل واحد أو أسرة واحدة.' },
  donateAgain: { en: 'Make another donation', ar: 'تبرّع مرة أخرى' },
})

/** A left-to-right code (EIN, email) kept whole and in order inside Arabic text. */
const Ltr = ({ children }: { children: ReactNode }) => (
  <span dir="ltr" className="whitespace-nowrap [unicode-bidi:isolate]">{children}</span>
)

/** Fill {placeholders} in a translated sentence with elements instead of strings. */
const fill = (text: string, parts: Record<string, ReactNode>): ReactNode[] =>
  text.split(/(\{\w+\})/).map((chunk, i) => {
    const key = chunk.match(/^\{(\w+)\}$/)?.[1]
    return key && key in parts ? <Fragment key={i}>{parts[key]}</Fragment> : chunk
  })

const DonationSuccess = () => {
  const t = useT()
  const locale = useLocale()
  const hasSocial = useSocialLinks().length > 0
  const [copied, setCopied] = useState(false)

  const share = async () => {
    // The localized home page: /ar/ for Arabic readers.
    const url = window.location.origin + (locale === 'ar' ? '/ar/' : '/')
    const data = { title: ORG.brand, text: t(M.shareText), url }
    try {
      if (navigator.share) {
        await navigator.share(data)
        return
      }
      await navigator.clipboard.writeText(`${data.text} ${url}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      /* the donor closed the share sheet */
    }
  }

  const steps = [
    {
      Icon: Mail,
      title: t(M.receiptTitle),
      body: (
        <>
          <p>{fill(t(M.receiptBody), { ein: <Ltr>{ORG.ein}</Ltr>, email: <Ltr>{ORG.email}</Ltr> })}</p>
          <p className="mt-2">
            {t(M.recurringNote)}{' '}
            <Link to="/dashboard" className="link">{t(M.myAccount)}</Link>
          </p>
        </>
      ),
    },
    {
      Icon: Camera,
      title: t(M.resultTitle),
      body: (
        <>
          <p>{t(M.resultBody)}</p>
          <Link to="/completed-projects" className="link mt-2 inline-flex items-center gap-1">
            {t(M.resultLink)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </>
      ),
    },
    ...(hasSocial ? [{
      Icon: Users,
      title: t(M.followTitle),
      body: (
        <>
          <p>{t(M.followBody)}</p>
          <SocialLinks className="mt-3" />
        </>
      ),
    }] : []),
    {
      Icon: Share2,
      title: t(M.shareTitle),
      body: (
        <>
          <p>{t(M.shareBody)}</p>
          <button type="button" onClick={share} className="btn-secondary btn-sm mt-3 gap-2">
            {copied ? <Check aria-hidden="true" className="h-4 w-4" /> : <Share2 aria-hidden="true" className="h-4 w-4" />}
            {copied ? t(M.copied) : t(M.shareButton)}
          </button>
          <span role="status" className="sr-only">{copied ? t(M.copied) : ''}</span>
        </>
      ),
    },
  ]

  return (
    <div>
      <SEOHead
        noindex={true}
        title={t(M.seoTitle)}
        description={t(M.seoDescription)}
      />
      <PageHeader
        eyebrow={t(M.eyebrow)}
        title={t(M.title)}
        description={t(M.lead)}
        crumbLabel={t(M.crumb)}
        actions={(
          <Link to="/" className="btn-secondary">{t(C.backToHome)}</Link>
        )}
      />

      <section aria-labelledby="success-next-title" className="section">
        <div className="section-container"><div className="max-w-4xl">
          <h2 id="success-next-title" className="section-title">{t(M.nextTitle)}</h2>
          <p className="section-lead">{t(M.nextLead)}</p>
          <ol className="mt-8 space-y-4">
            {steps.map(({ Icon, title, body }, i) => (
              <li key={title} className="card flex gap-4 sm:gap-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-heading text-lg font-semibold text-primary-950">
                    <span className="ltr-nums text-accent-700">{i + 1}.</span> {title}
                  </h3>
                  <div className="mt-1 text-gray-700 leading-relaxed">{body}</div>
                </div>
              </li>
            ))}
          </ol>
        </div></div>
      </section>

      <section aria-labelledby="success-more-title" className="section-alt">
        <div className="section-container"><div className="max-w-4xl">
          <h2 id="success-more-title" className="section-title">{t(M.moreTitle)}</h2>
          <p className="section-lead">{t(M.moreLead)}</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <Link to="/projects" className="card-media group p-6">
              <Heart aria-hidden="true" className="h-6 w-6 text-accent-700" />
              <h3 className="mt-3 font-heading text-lg font-semibold text-primary-950">{t(M.projectsTitle)}</h3>
              <p className="mt-1 text-gray-700">{t(M.projectsBody)}</p>
              <span className="link mt-3 inline-flex items-center gap-1 text-sm">
                {t(C.allProjects)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </span>
            </Link>
            <Link to="/sponsor" className="card-media group p-6">
              <Users aria-hidden="true" className="h-6 w-6 text-accent-700" />
              <h3 className="mt-3 font-heading text-lg font-semibold text-primary-950">{t(M.sponsorTitle)}</h3>
              <p className="mt-1 text-gray-700">{t(M.sponsorBody)}</p>
              <span className="link mt-3 inline-flex items-center gap-1 text-sm">
                {t(C.howSponsorshipWorks)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </span>
            </Link>
          </div>
          <Link to="/donate" className="btn-primary mt-8 gap-2">
            <Heart aria-hidden="true" className="h-5 w-5" /> {t(M.donateAgain)}
          </Link>
        </div></div>
      </section>
    </div>
  )
}

export default DonationSuccess
