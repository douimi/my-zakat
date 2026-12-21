/**
 * /how-we-work — the transparency page: what happens to a gift, how projects
 * are chosen and checked, how zakat is kept apart, where to see the results,
 * and the legal facts a donor can verify.
 *
 * Every claim here is something the system actually does:
 * - partners apply through the proposal form (SubmitProposal), are reviewed,
 *   sign an agreement (ProposalAgreement) before funds go out, and file a
 *   completion report with receipts, invoices, photos and videos
 *   (ProposalReport + attachments), which staff accept or send back; a team
 *   cannot apply again until its report is accepted (proposal_service);
 * - field photos and videos land in a review queue and are published only
 *   once staff approve them (media_imports.py, field media);
 * - sponsorship profiles are checked against documents before publication
 *   (SponsorLanding's promises);
 * - the donor ticks "This is my zakat" on the donate page (DonationDestination).
 * Do not add figures (program-spending ratios, totals) or credentials the
 * organisation has not documented.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import {
  ArrowRight, BadgeCheck, Camera, ClipboardCheck, EyeOff, FileSignature, FileText, Coins, Search,
} from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import { PROMISE } from '../components/home/WhoWeAre'
import CompletedProjectCard, { isLikelyPhoto } from '../components/CompletedProjectCard'
import { fetchProjects, hasMedia } from '../utils/fieldProjectsApi'
import { getStaticFileUrl } from '../utils/api'
import { ORG } from '../utils/org'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'How we work', ar: 'كيف نعمل' },
  seoDescription: {
    en: 'How MyZakat chooses and checks the projects it funds, keeps zakat for those eligible to receive it, and shows you the results with photos from the field.',
    ar: 'كيف تختار MyZakat المشاريع التي تموّلها وتتحقق منها، وكيف تصرف الزكاة لمستحقيها وحدهم، وتريك النتائج بصور من الميدان.',
  },
  title: { en: 'How we work', ar: 'كيف نعمل' },
  lead: {
    en: 'What happens to your gift, how we choose the projects we fund, and how you can check the results for yourself.',
    ar: 'ماذا يحدث لتبرعك، وكيف نختار المشاريع التي نموّلها، وكيف تتحقق من النتائج بنفسك.',
  },
  headerAlt: { en: 'A distribution carried out by one of our field teams', ar: 'توزيع نفّذه أحد فرقنا الميدانية' },

  // How projects are chosen
  chooseTitle: { en: 'How we choose and check projects', ar: 'كيف نختار المشاريع ونتابعها' },
  chooseLead: {
    en: 'Most of our projects are carried out by partner organisations and field teams close to the families they serve. Each one goes through the same steps.',
    ar: 'تنفّذ معظمَ مشاريعنا جمعياتٌ شريكة وفرق ميدانية قريبة من الأسر التي تخدمها، ويمرّ كل مشروع بالخطوات نفسها.',
  },
  s1Title: { en: 'The partner applies', ar: 'الشريك يتقدّم بطلبه' },
  s1Body: {
    en: 'Through our proposal form, the team describes the problem, who will benefit, where, the plan, the materials and the budget, and how the work will continue afterwards.',
    ar: 'يصف الفريق عبر نموذج المقترحات المشكلةَ والمستفيدين والمكان والخطة والمواد والميزانية، وكيف سيستمر العمل بعد انتهاء المشروع.',
  },
  s2Title: { en: 'We review it', ar: 'نراجع الطلب' },
  s2Body: {
    en: 'Our review team studies every proposal. We ask for changes when something is unclear, and when we decline a project we give the reason.',
    ar: 'يدرس فريق المراجعة كل مقترح، ويطلب تعديلات إذا كان فيه ما يحتاج إلى توضيح، وإذا رفضنا مشروعًا بيّنّا السبب.',
  },
  s3Title: { en: 'An agreement is signed', ar: 'توقيع اتفاقية' },
  s3Body: {
    en: 'Before any money is sent, we issue a written agreement: the approved amount, the number of people to be helped, what each will receive, and what the funds may be spent on.',
    ar: 'قبل إرسال أي مبلغ نُصدر اتفاقية مكتوبة تحدّد المبلغ المعتمد، وعدد المستفيدين، وما سيحصل عليه كلٌّ منهم، وأوجه الصرف المسموح بها.',
  },
  s4Title: { en: 'The team reports back', ar: 'الفريق يرفع تقريره' },
  s4Body: {
    en: 'When the work is done, the team sends a completion report with receipts, invoices, photos and videos. We check it against the agreement and send it back if anything is missing. A team cannot apply for new funding until its report is accepted.',
    ar: 'عند انتهاء العمل يرسل الفريق تقرير إنجاز مرفقًا بالإيصالات والفواتير والصور ومقاطع الفيديو، فنطابقه مع الاتفاقية ونعيده إليه إن نقصه شيء. ولا يحق للفريق طلب تمويل جديد قبل قبول تقريره.',
  },
  s5Title: { en: 'Photos are reviewed, then published', ar: 'نراجع الصور ثم ننشرها' },
  s5Body: {
    en: 'Field teams send photos and videos from the distributions. Our staff review each one before it appears on the project’s page.',
    ar: 'ترسل الفرق الميدانية صورًا ومقاطع فيديو من التوزيعات، ويراجعها فريقنا واحدةً واحدة قبل أن تظهر على صفحة المشروع.',
  },
  applyCta: { en: 'Run a project? Submit a proposal', ar: 'لديك مشروع؟ قدّم مقترحك' },

  // Sponsorship
  sponsorTitle: { en: 'How sponsorship cases are checked', ar: 'كيف نتحقق من حالات الكفالة' },
  sponsorLead: {
    en: 'Children and families are listed for sponsorship only after our team has checked their situation.',
    ar: 'لا يُعرض طفل أو أسرة للكفالة إلا بعد أن يتحقق فريقنا من وضعه.',
  },
  verifiedTitle: { en: 'Checked against documents', ar: 'تحقّق بالوثائق' },
  verifiedBody: {
    en: 'Every profile is checked against identity papers, death and birth certificates and proof of need before it is published.',
    ar: 'تتم مراجعة كل ملف بالاستناد إلى وثائق الهوية وشهادات الوفاة والميلاد وإثبات الحاجة قبل نشره.',
  },
  anonymousTitle: { en: 'Anonymous both ways', ar: 'سرية من الطرفين' },
  anonymousBody: {
    en: 'Profiles show a first name or pseudonym, an age and a region, never a full name or an address. The family never learns who you are.',
    ar: 'لا تُظهر الملفات إلا اسمًا أول أو اسمًا مستعارًا والعمر والمنطقة، دون اسم كامل أو عنوان، ولا تعرف الأسرة هويتك أبدًا.',
  },
  recordedTitle: { en: 'Every payment recorded', ar: 'كل عملية صرف مسجّلة' },
  recordedBody: {
    en: 'Each distribution (food, rent, school fees, care) is recorded with its amount and date, and shown to the sponsor.',
    ar: 'تُسجَّل كل عملية صرف، من غذاء وإيجار ورسوم دراسية وعلاج، بمبلغها وتاريخها، وتُعرض على الكفيل.',
  },
  sponsorLink: { en: 'How sponsorship works', ar: 'كيف تعمل الكفالة' },

  // Zakat
  zakatTitle: { en: 'How we handle your zakat', ar: 'كيف نتعامل مع زكاتك' },
  zakatP1: {
    en: 'Zakat may be given only to the categories of people the Qur’an names (9:60), such as the poor and the needy. Sadaqah has no such limit.',
    ar: 'لا تُصرف الزكاة إلا في المصارف التي حدّدها القرآن الكريم (سورة التوبة، الآية 60)، ومنها الفقراء والمساكين، أما الصدقة فلا تقيّدها هذه الحدود.',
  },
  zakatP2: {
    en: 'When your gift is zakat, tick “This is my zakat” on the donate page. We then give it only to people eligible to receive zakat.',
    ar: 'إذا كان تبرعك من الزكاة، فاختر «هذا التبرع من زكاتي» في صفحة التبرع، وعندها لا نصرفه إلا لمستحقي الزكاة.',
  },
  zakatP3: {
    en: 'Zakat al-fitr and kaffarah have their own calculators; a gift made from them is recorded as what it is. Sponsorships are recorded as sadaqah: if you want yours given as zakat, contact us before you start.',
    ar: 'لزكاة الفطر والكفارة حاسبتان خاصتان، والتبرع الذي يأتي منهما يُسجَّل على حقيقته. أما الكفالات فتُسجَّل صدقةً، فإن أردت أن تكون كفالتك من الزكاة فتواصل معنا قبل البدء.',
  },
  zakatCalc: { en: 'Calculate my zakat', ar: 'احسب زكاتي' },
  zakatGuide: { en: 'Zakat explained', ar: 'دليل الزكاة' },

  // Results
  resultsTitle: { en: 'See the results', ar: 'شاهد النتائج' },
  resultsLead: {
    en: 'Completed projects, with the photos and videos our field teams sent from the distributions.',
    ar: 'مشاريع منجزة، مع الصور ومقاطع الفيديو التي أرسلتها فرقنا الميدانية من التوزيعات.',
  },
  resultsAll: { en: 'All our projects', ar: 'جميع مشاريعنا' },

  // Legal
  legalTitle: { en: 'Legal and financial information', ar: 'معلومات قانونية ومالية' },
  legalLead: {
    en: 'The facts printed on every donation receipt, so you can check them.',
    ar: 'البيانات المطبوعة على كل إيصال تبرع، لتتمكن من التحقق منها.',
  },
  legalName: { en: 'Legal name', ar: 'الاسم القانوني' },
  useOfFunds: { en: 'Use of donations', ar: 'استخدام التبرعات' },
  legalNameValue: { en: '{name} (operating as {brand})', ar: '{name} (تعمل باسم {brand})' },
  taxStatus: { en: 'Tax status', ar: 'الوضع الضريبي' },
  taxStatusValue: {
    en: 'Tax-exempt nonprofit under Section 501(c)(3) of the US Internal Revenue Code',
    ar: 'مؤسسة غير ربحية معفاة من الضرائب بموجب المادة ⁦501(c)(3)⁩ من قانون الضرائب الأمريكي',
  },
  ein: { en: 'EIN (tax ID)', ar: 'الرقم الضريبي (EIN)' },
  address: { en: 'Mailing address', ar: 'العنوان البريدي' },
  contactLabel: { en: 'Email and phone', ar: 'البريد الإلكتروني والهاتف' },
  receiptNote: {
    en: 'Your receipt states that no goods or services were provided in exchange for your gift, so it may be tax-deductible as allowed by law.',
    ar: 'يذكر إيصالك أنك لم تحصل على أي سلع أو خدمات مقابل تبرعك، ولذلك قد يكون قابلًا للخصم الضريبي في حدود ما يسمح به القانون.',
  },
  policies: { en: 'Our policies', ar: 'سياساتنا' },

  // Questions
  questionsTitle: { en: 'Still have a question?', ar: 'هل لديك سؤال آخر؟' },
  questionsBody: {
    en: 'Read the answers to the questions donors ask most, or write to us.',
    ar: 'اطّلع على إجابات أكثر الأسئلة التي يطرحها المتبرعون، أو راسلنا.',
  },
  readFaq: { en: 'Questions and answers', ar: 'أسئلة وأجوبة' },
  contactUs: { en: 'Contact us', ar: 'تواصل معنا' },
})

const STEPS = [
  { Icon: FileText, title: M.s1Title, body: M.s1Body },
  { Icon: Search, title: M.s2Title, body: M.s2Body },
  { Icon: FileSignature, title: M.s3Title, body: M.s3Body },
  { Icon: ClipboardCheck, title: M.s4Title, body: M.s4Body },
  { Icon: Camera, title: M.s5Title, body: M.s5Body },
]

const SPONSOR_CHECKS = [
  { Icon: BadgeCheck, title: M.verifiedTitle, body: M.verifiedBody },
  { Icon: Coins, title: M.recordedTitle, body: M.recordedBody },
  { Icon: EyeOff, title: M.anonymousTitle, body: M.anonymousBody },
]

const HowWeWork = () => {
  const t = useT()
  const { data } = useQuery('field-projects', () => fetchProjects(), { retry: false, staleTime: 5 * 60 * 1000 })
  const completed = (data?.items ?? []).filter((p) => p.completed && hasMedia(p))
  const cover = completed.find((p) => isLikelyPhoto(p.cover_url))?.cover_url
  const headerImage = cover ? { src: getStaticFileUrl(`${cover}?w=1200`), alt: t(M.headerAlt) } : null

  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/how-we-work" />

      <PageHeader
        crumbs={[{ to: '/about', label: t(C.about) }]}
        title={t(M.title)}
        description={t(M.lead)}
        image={headerImage}
      />

      {/* 1. The thread: the same three steps as the home and donate pages. */}
      <GiftJourney showLink={false} />

      {/* 2. How projects are chosen and checked. */}
      <section className="section" aria-labelledby="hww-choose">
        <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <h2 id="hww-choose" className="section-title">{t(M.chooseTitle)}</h2>
            <p className="section-lead">{t(M.chooseLead)}</p>
            <Link to="/submit-proposal" className="btn-secondary mt-6 gap-2">
              {t(M.applyCta)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
          <ol className="relative space-y-8">
            <span aria-hidden="true" className="absolute start-6 top-6 bottom-6 w-px bg-sand-300" />
            {STEPS.map(({ Icon, title, body }, i) => (
              <li key={title.en} className="relative flex gap-5">
                <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-900 text-white ring-8 ring-white">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <div className="pt-1.5">
                  <h3 className="font-heading text-xl font-semibold text-primary-950">
                    <span className="ltr-nums text-accent-700">{i + 1}.</span> {t(title)}
                  </h3>
                  <p className="mt-2 leading-relaxed text-gray-700">{t(body)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 3. Sponsorship checks. */}
      <section className="section-alt" aria-labelledby="hww-sponsor">
        <div className="section-container">
          <div className="section-head">
            <div>
              <h2 id="hww-sponsor" className="section-title">{t(M.sponsorTitle)}</h2>
              <p className="section-lead">{t(M.sponsorLead)}</p>
            </div>
            <Link to="/sponsor" className="link inline-flex shrink-0 items-center gap-1">
              {t(M.sponsorLink)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
          <ul className="grid gap-6 md:grid-cols-3">
            {SPONSOR_CHECKS.map(({ Icon, title, body }) => (
              <li key={title.en} className="card">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-50 text-primary-800">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <h3 className="card-title mt-4">{t(title)}</h3>
                <p className="mt-2 leading-relaxed text-gray-700">{t(body)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Zakat. */}
      <section className="section" aria-labelledby="hww-zakat">
        <div className="section-container max-w-3xl">
          <h2 id="hww-zakat" className="section-title">{t(M.zakatTitle)}</h2>
          <div className="mt-6 space-y-4 text-lg leading-relaxed text-gray-700">
            <p>{t(M.zakatP1)}</p>
            <p className="rounded-2xl border-s-4 border-accent-600 bg-accent-50 px-5 py-4 text-gray-900">{t(M.zakatP2)}</p>
            <p>{t(M.zakatP3)}</p>
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/zakat-calculator" className="btn-secondary">{t(M.zakatCalc)}</Link>
            <Link to="/zakat-education" className="btn-ghost">{t(M.zakatGuide)}</Link>
          </div>
        </div>
      </section>

      {/* 5. Results: completed projects with field photos (hidden when there are none yet). */}
      {completed.length > 0 && (
        <section className="section-alt" aria-labelledby="hww-results">
          <div className="section-container">
            <div className="section-head">
              <div>
                <h2 id="hww-results" className="section-title">{t(M.resultsTitle)}</h2>
                <p className="section-lead">{t(M.resultsLead)}</p>
              </div>
              <Link to="/completed-projects" className="link inline-flex shrink-0 items-center gap-1">
                {t(M.resultsAll)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {completed.slice(0, 3).map((project) => (
                <CompletedProjectCard key={project.key} project={project} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 6. Legal and financial facts (from ORG, the same values as the receipt). */}
      <section className={completed.length > 0 ? 'section' : 'section-alt'} aria-labelledby="hww-legal">
        <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-16">
          <div>
            <h2 id="hww-legal" className="section-title">{t(M.legalTitle)}</h2>
            <p className="section-lead">{t(M.legalLead)}</p>
            <dl className="mt-8 divide-y divide-gray-200 border-y border-gray-200">
              <LegalRow label={t(M.useOfFunds)} value={`${t(PROMISE.figure)} ${t(PROMISE.line)} ${t(PROMISE.detail)}`} />
              <LegalRow label={t(M.legalName)} value={t(M.legalNameValue, { name: ORG.legalName, brand: ORG.brand })} />
              <LegalRow label={t(M.taxStatus)} value={t(M.taxStatusValue)} />
              <LegalRow label={t(M.ein)} value={<span className="ltr-nums">{ORG.ein}</span>} />
              <LegalRow label={t(M.address)} value={t(C.address)} />
              <LegalRow
                label={t(M.contactLabel)}
                value={
                  <span className="flex flex-col gap-1">
                    <a href={`mailto:${ORG.email}`} className="link">{ORG.email}</a>
                    <a href={ORG.phoneHref} className="link ltr-nums self-start" dir="ltr">{ORG.phoneDisplay}</a>
                  </span>
                }
              />
            </dl>
            <p className="mt-5 text-sm leading-relaxed text-gray-600">{t(M.receiptNote)}</p>
          </div>

          <div className="space-y-6 lg:pt-16">
            <div className="card-tinted">
              <h3 className="card-title">{t(M.policies)}</h3>
              <ul className="mt-3 space-y-2">
                <li><Link to="/donation-policy" className="link">{t(C.donationPolicy)}</Link></li>
                <li><Link to="/privacy-policy" className="link">{t(C.privacyPolicy)}</Link></li>
                <li><Link to="/terms-of-service" className="link">{t(C.termsOfService)}</Link></li>
              </ul>
            </div>
            <div className="card">
              <h3 className="card-title">{t(M.questionsTitle)}</h3>
              <p className="mt-2 text-gray-700">{t(M.questionsBody)}</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link to="/faq" className="btn-secondary btn-sm">{t(M.readFaq)}</Link>
                <Link to="/contact" className="btn-ghost btn-sm">{t(M.contactUs)}</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

const LegalRow = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="grid gap-1 py-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-6">
    <dt className="text-sm font-medium text-gray-600">{label}</dt>
    <dd className="text-gray-900">{value}</dd>
  </div>
)

export default HowWeWork
