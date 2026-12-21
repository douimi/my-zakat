/**
 * /umrah-guidelines: the four steps of umrah and a few reminders. Out of the
 * main nav; reached from /islamic-knowledge ("Guides to giving").
 */
import { Link } from 'react-router-dom'
import { ArrowRight, Info } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useFormat, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  title: { en: 'Umrah guidelines', ar: 'إرشادات العمرة' },
  guidesCrumb: { en: 'Guides to giving', ar: 'أدلة العطاء' },
  seoDescription: {
    en: 'The four steps of umrah, from ihram to shaving or trimming the hair, with reminders before you travel.',
    ar: 'خطوات العمرة الأربع، من الإحرام إلى الحلق أو التقصير، مع تنبيهات قبل السفر.',
  },
  lead: { en: 'The four steps of umrah, the lesser pilgrimage to Makkah.', ar: 'الخطوات الأربع للعمرة إلى مكة المكرمة.' },
  stepsTitle: { en: 'The four steps', ar: 'الخطوات الأربع' },
  ihram: { en: 'Ihram', ar: 'الإحرام' },
  ihramBody: {
    en: 'Enter the state of ihram at the miqat, the designated point, before you reach Makkah.',
    ar: 'الدخول في الإحرام من الميقات المحدَّد قبل الوصول إلى مكة.',
  },
  tawaf: { en: 'Tawaf', ar: 'الطواف' },
  tawafBody: {
    en: 'Walk seven circuits around the Kaaba, starting and ending at the Black Stone.',
    ar: 'الطواف حول الكعبة سبعة أشواط، يبدأ من الحجر الأسود وينتهي عنده.',
  },
  sai: { en: 'Sa’i', ar: 'السعي' },
  saiBody: { en: 'Walk seven times between the hills of Safa and Marwah.', ar: 'السعي بين الصفا والمروة سبعة أشواط.' },
  halq: { en: 'Halq or taqsir', ar: 'الحلق أو التقصير' },
  halqBody: {
    en: 'Shave the head (halq) or trim the hair (taqsir). This completes umrah.',
    ar: 'حلق شعر الرأس أو تقصيره، وبه يكون التحلل وتمام العمرة.',
  },
  reminders: { en: 'Important reminders', ar: 'تنبيهات مهمة' },
  r1: { en: 'Umrah can be performed at any time of year.', ar: 'تُؤدّى العمرة في أي وقت من أوقات السنة.' },
  r2: { en: 'Check that your travel documents and visa are valid.', ar: 'تأكّد من صلاحية وثائق السفر والتأشيرة.' },
  r3: { en: 'Follow all health and safety guidance.', ar: 'التزم بجميع الإرشادات الصحية وتعليمات السلامة.' },
  r4: { en: 'Respect the sanctity of the holy sites.', ar: 'راعِ حرمة البقاع المقدسة.' },
  r5: {
    en: 'Ask a knowledgeable guide or scholar about the details of each rite.',
    ar: 'استرشد بأهل العلم أو المرشدين المختصين لمعرفة تفاصيل المناسك.',
  },
  related: { en: 'Related guides', ar: 'أدلة ذات صلة' },
  charity: { en: 'Charity in Islam', ar: 'العطاء في الإسلام' },
})

const STEPS = [
  { step: 1, title: M.ihram, description: M.ihramBody },
  { step: 2, title: M.tawaf, description: M.tawafBody },
  { step: 3, title: M.sai, description: M.saiBody },
  { step: 4, title: M.halq, description: M.halqBody },
]

const REMINDERS = [M.r1, M.r2, M.r3, M.r4, M.r5]

const UmrahGuidelines = () => {
  const t = useT()
  const { number } = useFormat()
  return (
    <div className="bg-white">
      <SEOHead title={t(M.title)} description={t(M.seoDescription)} canonicalPath="/umrah-guidelines" />
      <PageHeader
        title={t(M.title)}
        crumbs={[{ to: '/islamic-knowledge', label: t(M.guidesCrumb) }]}
        description={t(M.lead)}
      />

      <div className="section">
        <div className="section-container">
          <div className="max-w-3xl space-y-12">
            <section aria-labelledby="umrah-steps">
              <h2 id="umrah-steps" className="section-title">{t(M.stepsTitle)}</h2>
              <ol className="mt-6 space-y-0">
                {STEPS.map((item, index) => (
                  <li key={item.step} className="relative flex gap-5 pb-8 last:pb-0">
                    {index < STEPS.length - 1 && (
                      <span aria-hidden="true" className="absolute start-[1.1875rem] top-11 h-[calc(100%-2.75rem)] w-px bg-sand-300" />
                    )}
                    <span
                      aria-hidden="true"
                      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-900 font-semibold text-white"
                    >
                      {number(item.step)}
                    </span>
                    <div className="pt-1.5">
                      <h3 className="font-heading text-xl font-semibold text-gray-900">{t(item.title)}</h3>
                      <p className="mt-1 leading-relaxed text-gray-700">{t(item.description)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="card-tinted sm:p-8" aria-labelledby="umrah-reminders">
              <h2 id="umrah-reminders" className="flex items-center gap-2 font-heading text-2xl font-semibold text-primary-950">
                <Info className="h-5 w-5 shrink-0 text-primary-700" aria-hidden="true" />
                {t(M.reminders)}
              </h2>
              <ul className="mt-4 list-disc space-y-2 ps-5 text-gray-700">
                {REMINDERS.map((reminder) => (
                  <li key={reminder.en}>{t(reminder)}</li>
                ))}
              </ul>
            </section>

            <nav aria-label={t(M.related)} className="flex flex-col gap-3 border-t border-gray-200 pt-8 sm:flex-row sm:gap-8">
              <Link to="/charity-in-islam" className="link inline-flex items-center gap-1.5">
                {t(M.charity)}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link to="/zakat-calculator" className="link inline-flex items-center gap-1.5">
                {t(C.zakatCalculator)}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </div>
  )
}

export default UmrahGuidelines
