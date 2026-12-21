/**
 * /sponsor — what sponsorship is, why it can be trusted, and the two doors.
 *
 * The page answers, in order, the questions a hesitating donor actually has:
 * who would I be helping and what does it pay for, who is waiting now, how does
 * it work, how do I know it is real, and can I stop. Long answers are folded
 * (FAQ) so the page stays light.
 *
 * Figures are shown only when they mean something: a "0 children waiting" or
 * "$0 distributed" tile reads as an empty charity, so a zero figure is hidden
 * and the row disappears when fewer than two figures are left.
 */
import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { ArrowRight, BadgeCheck, Check, EyeOff, Home, ListChecks, RefreshCw, User, Users } from 'lucide-react'
import SEOHead from '../../components/SEOHead'
import PageHeader from '../../components/ui/PageHeader'
import Disclosure from '../../components/ui/Disclosure'
import CaseCard from '../../components/sponsorship/CaseCard'
import { useCounts } from '../../components/sponsorship/useCounts'
import { defineMessages, useFormat, useT, type Message } from '../../i18n'
import { C } from '../../i18n/common'
import { ORG } from '../../utils/org'
import { programCategoriesAPI } from '../../utils/api'
import { fetchCases, fetchStats } from '../../utils/sponsorshipApi'

/** The smallest monthly share the profile page accepts (SponsorProfile MIN_CENTS). */
const MIN_SHARE_CENTS = 1000

const M = defineMessages({
  seoTitle: { en: 'Sponsor an orphan or a family', ar: 'اكفل يتيمًا أو أسرة' },
  seoDescription: {
    en: 'Sponsor a verified orphan or family in need every month. Your name stays private, and you see how every distribution is used.',
    ar: 'اكفل يتيمًا أو أسرة محتاجة تحقّق فريقنا من وضعها، بمبلغ شهري. اسمك يبقى مستورًا، وتطّلع على كل ما يُصرف من كفالتك.',
  },
  eyebrow: { en: 'Kafala', ar: 'كفالة الأيتام والأسر' },
  title: { en: 'Sponsor an orphan or a family in need', ar: 'اكفل يتيمًا أو أسرة محتاجة' },
  lead: {
    en: 'Choose a child or a family our team has verified, give a set amount every month, and see exactly what it pays for. Your name stays private, and so does theirs.',
    ar: 'اختر طفلًا أو أسرة تحقّق فريقنا من وضعها، وخصّص لها مبلغًا كل شهر، واطّلع على ما يُصرف فيه بالتفصيل. اسمك يبقى مستورًا، وكذلك أسماؤهم.',
  },
  alreadySponsor: { en: 'Already a sponsor? Open My sponsorships', ar: 'أنت كافل؟ افتح صفحة «كفالاتي»' },
  photoAlt: { en: 'From our field work with families', ar: 'من عملنا الميداني مع الأسر' },
  figures: { en: 'Sponsorship in figures', ar: 'الكفالة بالأرقام' },
  childrenWaiting: { en: 'children waiting for a sponsor', ar: 'أطفال ينتظرون كفيلًا' },
  familiesWaiting: { en: 'families waiting for a sponsor', ar: 'أسر تنتظر كفيلًا' },
  activeSponsorships: { en: 'sponsorships under way', ar: 'كفالات جارية' },
  distributed: { en: 'distributed to date', ar: 'صُرفت حتى اليوم' },

  doorsTitle: { en: 'Two ways to sponsor', ar: 'طريقتان للكفالة' },
  doorsLead: {
    en: 'Each profile shows its own monthly need. You can cover all of it or a share.',
    ar: 'لكل ملف احتياجه الشهري المحدد، ولك أن تغطيه كاملًا أو أن تساهم بجزء منه.',
  },
  orphanBody: {
    en: 'A child under 18 who has lost their father, their mother or both. The sponsorship covers what is the child’s own:',
    ar: 'طفل دون الثامنة عشرة فقد أباه أو أمه أو كليهما. وتغطي الكفالة ما يخصّه هو:',
  },
  orphanCovers1: { en: 'School costs', ar: 'مصاريف الدراسة' },
  orphanCovers2: { en: 'Clothing', ar: 'الملابس' },
  orphanCovers3: { en: 'Health care', ar: 'الرعاية الصحية' },
  orphanCovers4: { en: 'Their share of the family’s food', ar: 'نصيبه من طعام الأسرة' },
  familyBody: {
    en: 'A household that cannot meet its basic needs on its own. The sponsorship covers the home:',
    ar: 'أسرة لا تقدر وحدها على تأمين حاجاتها الأساسية. وتغطي الكفالة حاجات البيت:',
  },
  familyCovers1: { en: 'Rent', ar: 'الإيجار' },
  familyCovers2: { en: 'Food', ar: 'الطعام' },
  familyCovers3: { en: 'Water and electricity', ar: 'الماء والكهرباء' },
  noOverlap: {
    en: 'A child can be sponsored inside a family that is sponsored too. The two needs are kept apart, so nothing is paid twice.',
    ar: 'يمكن كفالة طفل من أسرة مكفولة هي أيضًا، فالاحتياجان منفصلان ولا يُدفع شيء مرتين.',
  },

  hadith: {
    en: '“The one who looks after an orphan and I will be like this in Paradise,” and he pointed with his index and middle fingers.',
    ar: '«أنا وكافل اليتيم في الجنة هكذا»، وأشار بالسبابة والوسطى.',
  },
  hadithSource: { en: 'The Prophet ﷺ, Sahih al-Bukhari', ar: 'النبي ﷺ، صحيح البخاري' },

  waitingTitle: { en: 'Waiting for a sponsor', ar: 'ينتظرون كفيلًا' },
  waitingLead: { en: 'Verified profiles. Those who have waited longest come first.', ar: 'ملفات موثّقة، يتقدّمها الأطول انتظارًا.' },
  seeAllFamilies: { en: 'See all families', ar: 'عرض كل الأسر' },
  seeAllOrphans: { en: 'See all orphans', ar: 'عرض كل الأيتام' },

  howTitle: { en: 'How sponsorship works', ar: 'كيف تتم الكفالة' },
  step1Title: { en: 'Choose a child or a family', ar: 'اختر طفلًا أو أسرة' },
  step1Body: {
    en: 'Read the profiles our team has verified. Those who have waited longest are shown first.',
    ar: 'تصفّح الملفات التي تحقّق منها فريقنا، ويظهر أولًا من طال انتظاره.',
  },
  step2Title: { en: 'Give every month', ar: 'ادفع كل شهر' },
  step2Body: {
    en: 'Cover the whole monthly need or a share of it, from {min} a month. Your card is charged once a month, and you can stop at any time.',
    ar: 'غطِّ الاحتياج الشهري كاملًا أو ساهم بجزء منه، ابتداءً من {min} شهريًا. تُخصم الكفالة من بطاقتك مرة في الشهر، ولك أن توقفها متى شئت.',
  },
  step3Title: { en: 'See where it goes', ar: 'تابع أين يذهب عطاؤك' },
  step3Body: {
    en: 'In My sponsorships you see each payment, each distribution made for them, and news from our team.',
    ar: 'في صفحة «كفالاتي» تجد كل دفعة، وكل ما صُرف لمن تكفله، وأخبار فريقنا عنه.',
  },

  promiseTitle: { en: 'Our promises to you, and to them', ar: 'عهدنا إليك وإليهم' },
  verifiedTitle: { en: 'Verified', ar: 'ملفات موثّقة' },
  verifiedBody: {
    en: 'Before a profile is published, our team checks identity papers, birth and death certificates and proof of need.',
    ar: 'قبل نشر أي ملف، يراجع فريقنا وثائق الهوية وشهادات الميلاد والوفاة وما يثبت الحاجة.',
  },
  anonymousTitle: { en: 'Anonymous both ways', ar: 'سرّية من الطرفين' },
  anonymousBody: {
    en: 'Profiles show a first name or a pseudonym, an age and a region. Never a full name or an address, and never a face without consent. The family never learns your name.',
    ar: 'لا يظهر في الملف إلا اسم أول أو اسم مستعار، والعمر، والمنطقة. لا اسم كامل ولا عنوان، ولا صورة وجه دون موافقة. ولا تعرف الأسرة اسمك أبدًا.',
  },
  transparentTitle: { en: 'Transparent', ar: 'شفافية كاملة' },
  transparentBody: {
    en: 'Every distribution (food, rent, school fees, care) is recorded with its amount and date, and you can see it.',
    ar: 'يُسجَّل كل صرف، من طعام وإيجار ورسوم دراسية وعلاج، بمبلغه وتاريخه، وتطّلع عليه بنفسك.',
  },
  flexibleTitle: { en: 'Free to stop', ar: 'حرية التوقف' },
  flexibleBody: {
    en: 'No minimum period. Stop in two clicks from My sponsorships, and you will not be charged again.',
    ar: 'لا مدة التزام دنيا. أوقف الكفالة بنقرتين من صفحة «كفالاتي»، ولن يُخصم منك شيء بعدها.',
  },

  faqTitle: { en: 'Questions donors ask', ar: 'أسئلة يطرحها المتبرعون' },
  q0: { en: 'How much does a sponsorship cost?', ar: 'كم تبلغ الكفالة؟' },
  a0: {
    en: 'Each profile shows its own monthly need, set by our team after review. You can cover all of it or give a share, from {min} a month.',
    ar: 'يعرض كل ملف احتياجه الشهري الذي يحدده فريقنا بعد الدراسة. ولك أن تغطيه كاملًا أو أن تساهم بجزء منه، ابتداءً من {min} شهريًا.',
  },
  q1: { en: 'Can I write to or meet the child?', ar: 'هل يمكنني مراسلة الطفل أو لقاؤه؟' },
  a1: {
    en: 'Not for now. To protect the children and the families, all contact goes through our team, who send you news. If there is something you would like to pass on, write to us.',
    ar: 'ليس في الوقت الحالي. حمايةً للأطفال والأسر، يمرّ كل تواصل عبر فريقنا الذي يوافيك بأخبارهم. وإن أردت إيصال شيء إليهم، فراسلنا.',
  },
  q2: { en: 'Can my sponsorship count as zakat?', ar: 'هل يمكن أن تُحتسب الكفالة من الزكاة؟' },
  a2: {
    en: 'Sponsorships are recorded as sadaqah. If you want yours to count as zakat, contact us before you start, so that we direct it only to people eligible for zakat.',
    ar: 'تُسجَّل الكفالات صدقةً. فإن أردت أن تكون كفالتك من زكاتك، فتواصل معنا قبل البدء لنوجّهها إلى مستحقي الزكاة دون غيرهم.',
  },
  q3: { en: 'What happens when the child turns 18, or the family no longer needs help?', ar: 'ماذا يحدث إذا بلغ الطفل الثامنة عشرة أو استغنت الأسرة عن المساعدة؟' },
  a3: {
    en: 'We close the profile, stop your payments automatically and let you know. You can then choose someone who is still waiting.',
    ar: 'نُغلق الملف ونوقف دفعاتك تلقائيًا ونُعلمك بذلك، ثم يمكنك أن تختار من لا يزال ينتظر كفيلًا.',
  },
  q4: { en: 'Do I get a receipt?', ar: 'هل أحصل على إيصال؟' },
  a4: {
    en: 'Yes. A receipt arrives by email for every monthly payment, and you can download it from My sponsorships. {legalName} (MyZakat) is a US 501(c)(3) nonprofit, EIN {ein}.',
    ar: 'نعم، يصلك إيصال بالبريد الإلكتروني عن كل دفعة شهرية، ويمكنك تنزيله من صفحة «كفالاتي». ومؤسسة توزيع الزكاة (MyZakat) مؤسسة أمريكية غير ربحية وفق البند 501(c)(3)، رقمها الضريبي {ein}.',
  },
  q5: { en: 'Can several people sponsor the same family?', ar: 'هل يمكن أن يشترك عدة أشخاص في كفالة الأسرة نفسها؟' },
  a5: {
    en: 'Yes. Several sponsors can share one profile’s need. We never accept more than what is still needed.',
    ar: 'نعم، يمكن أن يتقاسم عدة كفلاء احتياج الملف الواحد، ولا نقبل أبدًا أكثر مما بقي منه.',
  },

  requestTitle: { en: 'Is your family in need, or do you support one?', ar: 'هل أسرتك محتاجة، أو ترعى أسرة محتاجة؟' },
  requestBody: {
    en: 'Families, guardians and associations can request sponsorship for a family or an orphan. Every request is reviewed in confidence.',
    ar: 'يمكن للأسر والأوصياء والجمعيات طلب كفالة لأسرة أو ليتيم، وندرس كل طلب بسرية تامة.',
  },
  requestSponsorship: { en: 'Request sponsorship', ar: 'اطلب كفالة' },
  followRequest: { en: 'Follow a request you have filed', ar: 'تابع طلبًا قدّمته' },
})

interface Category { slug: string; image_url?: string | null }

const SponsorLanding = () => {
  const t = useT()
  const { money, number } = useFormat()
  const counts = useCounts()
  const { data: stats } = useQuery('sponsorship-stats', fetchStats, { retry: false, staleTime: 60_000 })
  const { data: waiting } = useQuery(
    ['sponsorship-cases', 'landing'],
    () => fetchCases({ needs_sponsor: true, sort: 'waiting', limit: 3 }),
    { retry: false, staleTime: 60_000 },
  )
  // Same key and call as the home and programs pages, so the cache is shared.
  const { data: categories } = useQuery<Category[]>('program-categories', () => programCategoriesAPI.getAll(true), {
    retry: false, staleTime: 5 * 60_000,
  })
  // A real field photo of families (adults, aid being handed over). Never a child's face here.
  const photo = categories?.find((c) => c.slug === 'helping-families')?.image_url || null

  const min = money(MIN_SHARE_CENTS)

  const figures: { value: string; label: Message }[] = stats ? [
    stats.orphan.waiting > 0 && { value: number(stats.orphan.waiting), label: M.childrenWaiting },
    stats.family.waiting > 0 && { value: number(stats.family.waiting), label: M.familiesWaiting },
    stats.active_sponsorships > 0 && { value: number(stats.active_sponsorships), label: M.activeSponsorships },
    stats.distributed_cents > 0 && { value: money(stats.distributed_cents), label: M.distributed },
  ].filter(Boolean) as { value: string; label: Message }[] : []

  const doors = [
    {
      kind: 'orphan' as const, Icon: User, title: C.sponsorAnOrphan, body: M.orphanBody,
      covers: [M.orphanCovers1, M.orphanCovers2, M.orphanCovers3, M.orphanCovers4],
      waiting: stats && stats.orphan.waiting > 0 ? counts.waitingChildren(stats.orphan.waiting) : null,
      to: '/sponsor/orphans',
    },
    {
      kind: 'family' as const, Icon: Home, title: C.sponsorAFamily, body: M.familyBody,
      covers: [M.familyCovers1, M.familyCovers2, M.familyCovers3],
      waiting: stats && stats.family.waiting > 0 ? counts.waitingFamilies(stats.family.waiting) : null,
      to: '/sponsor/families',
    },
  ]

  const steps = [
    { title: M.step1Title, body: t(M.step1Body) },
    { title: M.step2Title, body: t(M.step2Body, { min }) },
    { title: M.step3Title, body: t(M.step3Body) },
  ]
  const promises = [
    { Icon: BadgeCheck, title: M.verifiedTitle, body: M.verifiedBody },
    { Icon: EyeOff, title: M.anonymousTitle, body: M.anonymousBody },
    { Icon: ListChecks, title: M.transparentTitle, body: M.transparentBody },
    { Icon: RefreshCw, title: M.flexibleTitle, body: M.flexibleBody },
  ]
  const faq = [
    [M.q0, t(M.a0, { min })],
    [M.q1, t(M.a1)],
    [M.q2, t(M.a2)],
    [M.q3, t(M.a3)],
    [M.q4, t(M.a4, { legalName: ORG.legalName, ein: ORG.ein })],
    [M.q5, t(M.a5)],
  ] as const

  const cases = waiting?.items || []
  const kindsWaiting = {
    family: stats ? stats.family.waiting > 0 : cases.some((c) => c.kind === 'family'),
    orphan: stats ? stats.orphan.waiting > 0 : cases.some((c) => c.kind === 'orphan'),
  }
  // Sections alternate white and sand; the optional "waiting" section shifts the ones after it.
  const ground = (i: number) => ((cases.length > 0 ? i : i + 1) % 2 === 0 ? 'section' : 'section-alt')

  return (
    <div>
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/sponsor" />

      <PageHeader
        eyebrow={t(M.eyebrow)}
        title={t(M.title)}
        crumbLabel={t(C.sponsor)}
        description={t(M.lead)}
        image={photo ? { src: photo, alt: t(M.photoAlt) } : null}
        actions={(
          <>
            <Link to="/sponsor/orphans" className="btn-primary btn-lg gap-2">
              <User aria-hidden="true" className="h-5 w-5" />{t(C.sponsorAnOrphan)}
            </Link>
            <Link to="/sponsor/families" className="btn-secondary btn-lg gap-2">
              <Home aria-hidden="true" className="h-5 w-5" />{t(C.sponsorAFamily)}
            </Link>
          </>
        )}
      >
        {figures.length >= 2 && (
          <dl aria-label={t(M.figures)} className="mt-8 flex max-w-2xl flex-wrap gap-x-10 gap-y-4">
            {figures.map(({ value, label }) => (
              <div key={label.en} className="flex flex-col-reverse">
                <dt className="text-sm text-gray-600">{t(label)}</dt>
                <dd className="font-heading text-3xl font-semibold text-primary-950">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </PageHeader>

      {/* The two doors */}
      <section className="section" aria-labelledby="doors-title">
        <div className="section-container">
          <h2 id="doors-title" className="section-title">{t(M.doorsTitle)}</h2>
          <p className="section-lead">{t(M.doorsLead)}</p>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            {doors.map(({ kind, Icon, title, body, covers, waiting: waitingLine, to }) => (
              <article key={kind} className="card flex flex-col p-7 sm:p-9">
                <div className="flex items-center gap-4">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-sand-100 text-primary-800">
                    <Icon aria-hidden="true" className="h-7 w-7" />
                  </span>
                  <h3 className="font-heading text-2xl font-semibold text-primary-950 sm:text-3xl">{t(title)}</h3>
                </div>
                <p className="mt-5 text-gray-700">{t(body)}</p>
                <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  {covers.map((c) => (
                    <li key={c.en} className="flex items-start gap-2.5 text-gray-800">
                      <Check aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent-700" />
                      <span>{t(c)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-3 pt-8">
                  <Link to={to} className="btn-primary gap-2">
                    {t(title)}<ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                  {waitingLine && <p className="text-sm font-medium text-gray-700">{waitingLine}</p>}
                </div>
              </article>
            ))}
          </div>
          <p className="mt-6 flex max-w-3xl items-start gap-2.5 text-sm text-gray-600">
            <Users aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" />
            {t(M.noOverlap)}
          </p>
        </div>
      </section>

      {/* The hadith: the reason behind kafala, kept short and quiet. */}
      <section className="band-navy py-14 sm:py-16">
        <figure className="section-container max-w-3xl text-center">
          <blockquote className="font-heading text-2xl leading-snug text-white sm:text-3xl">{t(M.hadith)}</blockquote>
          <figcaption className="mt-4 text-sm text-primary-100">{t(M.hadithSource)}</figcaption>
        </figure>
      </section>

      {cases.length > 0 && (
        <section className={ground(0)} aria-labelledby="waiting-title">
          <div className="section-container">
            <div className="section-head">
              <div>
                <h2 id="waiting-title" className="section-title">{t(M.waitingTitle)}</h2>
                <p className="section-lead">{t(M.waitingLead)}</p>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {kindsWaiting.family && (
                  <Link to="/sponsor/families" className="link inline-flex items-center gap-1.5 font-semibold">
                    {t(M.seeAllFamilies)}<ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                )}
                {kindsWaiting.orphan && (
                  <Link to="/sponsor/orphans" className="link inline-flex items-center gap-1.5 font-semibold">
                    {t(M.seeAllOrphans)}<ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {cases.map((card) => <CaseCard key={card.reference} card={card} />)}
            </div>
          </div>
        </section>
      )}

      <section className={ground(1)} aria-labelledby="how-title">
        <div className="section-container">
          <h2 id="how-title" className="section-title">{t(M.howTitle)}</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {steps.map(({ title, body }, i) => (
              <li key={title.en} className="border-t-2 border-primary-800 pt-5">
                <span aria-hidden="true" className="font-heading text-4xl font-semibold text-accent-700">{number(i + 1)}</span>
                <h3 className="mt-2 text-xl font-heading font-semibold text-primary-950">{t(title)}</h3>
                <p className="mt-2 text-gray-700">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={ground(2)} aria-labelledby="promise-title">
        <div className="section-container">
          <h2 id="promise-title" className="section-title">{t(M.promiseTitle)}</h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {promises.map(({ Icon, title, body }) => (
              <div key={title.en} className="card">
                <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <h3 className="card-title">{t(title)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-700">{t(body)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={ground(3)} aria-labelledby="faq-title">
        <div className="section-container">
          <h2 id="faq-title" className="section-title">{t(M.faqTitle)}</h2>
          <div className="mt-8 max-w-3xl space-y-3">
            {faq.map(([q, a]) => (
              <Disclosure key={q.en} title={t(q)}>
                <p>{a}</p>
              </Disclosure>
            ))}
          </div>
        </div>
      </section>

      <section className={ground(4)} aria-labelledby="request-title">
        <div className="section-container">
          <div className={`${ground(4) === 'section' ? 'card-tinted' : 'card'} flex flex-col gap-6 p-7 sm:p-10 lg:flex-row lg:items-center lg:justify-between`}>
            <div className="max-w-2xl">
              <h2 id="request-title" className="font-heading text-2xl font-semibold text-primary-950 sm:text-3xl">{t(M.requestTitle)}</h2>
              <p className="mt-2 text-gray-700">{t(M.requestBody)}</p>
            </div>
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <Link to="/sponsor/apply" className="btn-secondary">{t(M.requestSponsorship)}</Link>
              <Link to="/my-requests" className="link text-sm">{t(M.followRequest)}</Link>
            </div>
          </div>
          <p className="mt-6 text-sm text-gray-700">
            <Link to="/my-sponsorships" className="link">{t(M.alreadySponsor)}</Link>
          </p>
        </div>
      </section>
    </div>
  )
}

export default SponsorLanding
