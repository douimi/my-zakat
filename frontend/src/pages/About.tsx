/**
 * /about — who we are, what we do, where we work, how, and the legal facts.
 *
 * Everything shown comes from the API or from ORG: programs are the active
 * program categories, the header photo is the first photograph of the public
 * gallery, and "Where we work" lists only the places that appear in real
 * project records (titles and locations of /api/field-projects), never a
 * hand-written list. Impact totals are not shown here: the old About figures
 * were removed as unbacked, and the `about_impact_enabled` setting has no
 * section to switch on today.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { ArrowRight, FileText, HeartHandshake, MapPin, UserPlus, Users } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import { isLikelyPhoto } from '../components/CompletedProjectCard'
import { galleryAPI, getStaticFileUrl, programCategoriesAPI } from '../utils/api'
import { fetchProjects, type ProjectItem } from '../utils/fieldProjectsApi'
import { IMAGE_WIDTHS } from '../utils/mediaHelpers'
import { ORG } from '../utils/org'
import type { ProgramCategory } from '../types'
import { defineMessages, useFormat, useLocale, useT, type Message } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'About us', ar: 'من نحن' },
  seoDescription: {
    en: 'MyZakat is the public name of Zakat Distribution Foundation, a US 501(c)(3) nonprofit in Winchester, Virginia, that turns zakat and sadaqah into food, water, shelter, schooling and care.',
    ar: 'MyZakat هو الاسم العام لمؤسسة توزيع الزكاة، وهي مؤسسة أمريكية غير ربحية وفق البند ⁦501(c)(3)⁩ مقرّها وينشستر بولاية فيرجينيا، تحوّل الزكاة والصدقات إلى طعام وماء ومأوى وتعليم ورعاية.',
  },
  title: { en: 'About MyZakat', ar: 'عن MyZakat' },
  lead: {
    en: 'A zakat foundation based in Winchester, Virginia. We collect zakat and sadaqah and turn them into specific help for people in need, then show you what your gift paid for.',
    ar: 'مؤسسة زكاة مقرّها مدينة وينشستر بولاية فيرجينيا، نجمع الزكاة والصدقات ونحوّلها إلى عون ملموس لمن هم في حاجة إليه، ثم نريك ما حققه عطاؤك.',
  },
  headerAlt: { en: 'A member of the MyZakat team at a distribution', ar: 'أحد أعضاء فريق MyZakat خلال عملية توزيع' },

  // Who we are
  whoTitle: { en: 'Who we are', ar: 'من نحن' },
  who1: {
    en: 'MyZakat began as personal giving: a few people meeting urgent needs they knew of, with their own money. It became a foundation so that others could give through it too, and it still works the same way, one specific need at a time.',
    ar: 'بدأت MyZakat عطاءً شخصيًا: أفرادًا يسدّون من أموالهم الخاصة حاجات عاجلة يعرفونها. ثم صارت مؤسسة ليتمكن غيرهم من العطاء من خلالها أيضًا، وما زالت تعمل بالطريقة نفسها: حاجةً محددةً في كل مرة.',
  },
  who2: {
    en: 'We are registered in the United States as {legalName}, a 501(c)(3) tax-exempt nonprofit. We work through our own field teams and through partner organisations close to the families they serve.',
    ar: 'نحن مسجّلون في الولايات المتحدة باسم «مؤسسة توزيع الزكاة» ({legalName})، وهي مؤسسة غير ربحية معفاة من الضرائب وفق البند ⁦501(c)(3)⁩. ونعمل من خلال فرقنا الميدانية ومن خلال جمعيات شريكة قريبة من الأسر التي تخدمها.',
  },
  who3: {
    en: 'Zakat goes only to people who are eligible to receive it.',
    ar: 'ولا تُصرف الزكاة إلا لمستحقيها.',
  },

  // What we do
  whatTitle: { en: 'What we do', ar: 'ما نقوم به' },
  whatLead: {
    en: 'Our programs turn zakat and sadaqah into food, clean water, shelter, schooling and care for orphans.',
    ar: 'تحوّل برامجنا الزكاة والصدقات إلى طعام وماء نظيف ومأوى وتعليم ورعاية للأيتام.',
  },
  allPrograms: { en: 'All programs', ar: 'جميع البرامج' },
  seeProgram: { en: 'See this program', ar: 'اطّلع على البرنامج' },

  // Where we work
  whereTitle: { en: 'Where we work', ar: 'أين نعمل' },
  whereLead: {
    en: 'The places where our projects have been carried out, taken from our project records.',
    ar: 'الأماكن التي نُفّذت فيها مشاريعنا، كما تظهر في سجلات مشاريعنا.',
  },
  seeProjects: { en: 'See all our projects', ar: 'شاهد جميع مشاريعنا' },

  // How we work
  howTitle: { en: 'How we work', ar: 'كيف نعمل' },
  how1: {
    en: 'Partners apply through our proposal form and are reviewed. Before any money is sent, they sign an agreement that sets the amount, the number of people helped and how the funds may be spent.',
    ar: 'يتقدّم الشركاء بطلباتهم عبر نموذج المقترحات ويخضعون للمراجعة، وقبل إرسال أي مبلغ يوقّعون اتفاقية تحدد المبلغ وعدد المستفيدين وأوجه الصرف.',
  },
  how2: {
    en: 'When the work is done, they report back with receipts, photos and videos. We review the photos before publishing them on the project’s page.',
    ar: 'وعند انتهاء العمل يرفعون تقريرًا مرفقًا بالإيصالات والصور ومقاطع الفيديو، ونراجع الصور قبل نشرها على صفحة المشروع.',
  },
  howLink: { en: 'Read how we work', ar: 'اقرأ كيف نعمل' },

  // Legal
  legalTitle: { en: 'Legal information', ar: 'المعلومات القانونية' },
  legalName: { en: 'Legal name', ar: 'الاسم القانوني' },
  taxStatus: { en: 'Tax status', ar: 'الوضع الضريبي' },
  taxStatusValue: { en: '501(c)(3) tax-exempt nonprofit', ar: 'مؤسسة غير ربحية معفاة من الضرائب وفق البند ⁦501(c)(3)⁩' },
  ein: { en: 'EIN', ar: 'الرقم الضريبي (EIN)' },
  address: { en: 'Mailing address', ar: 'العنوان البريدي' },
  legalMore: { en: 'Legal and financial information', ar: 'المعلومات القانونية والمالية' },

  // Get involved
  involvedTitle: { en: 'Ways to get involved', ar: 'كيف تشارك معنا' },
  donateTitle: { en: 'Donate', ar: 'تبرّع' },
  donateBody: { en: 'Give your zakat or sadaqah to a project, or where the need is greatest.', ar: 'قدّم زكاتك أو صدقتك لمشروع بعينه، أو حيث تشتد الحاجة.' },
  sponsorTitle: { en: 'Sponsor', ar: 'اكفل' },
  sponsorBody: { en: 'Support a verified orphan or family every month.', ar: 'ادعم يتيمًا أو أسرة موثّقة كل شهر.' },
  volunteerTitle: { en: 'Volunteer', ar: 'تطوّع' },
  volunteerBody: { en: 'Help with food distributions, events and outreach.', ar: 'ساعد في توزيع الطعام وتنظيم الفعاليات والتواصل مع المجتمع.' },
  applyTitle: { en: 'Apply for funding', ar: 'اطلب تمويلًا' },
  applyBody: { en: 'Run a project for families in need? Send us a proposal.', ar: 'تدير مشروعًا لصالح أسر محتاجة؟ أرسل إلينا مقترحك.' },
})

/**
 * Places we recognise in a project's title or location. Only the ones that
 * actually match a project are shown; add an entry when projects start in a
 * new country.
 */
const REGIONS: { key: string; match: RegExp; name: Message }[] = [
  { key: 'gaza', match: /\b(gaza|palestin\w*|khan\s*y[ou]u?nis|rafah|mawasi|west bank)\b/i, name: { en: 'Gaza, Palestine', ar: 'غزة، فلسطين' } },
  { key: 'afghanistan', match: /\bafghan\w*/i, name: { en: 'Afghanistan', ar: 'أفغانستان' } },
  { key: 'yemen', match: /\byemen\w*/i, name: { en: 'Yemen', ar: 'اليمن' } },
  { key: 'sudan', match: /\bsudan\w*/i, name: { en: 'Sudan', ar: 'السودان' } },
  { key: 'syria', match: /\bsyria\w*/i, name: { en: 'Syria', ar: 'سوريا' } },
  { key: 'lebanon', match: /\bleban(on|ese)\b/i, name: { en: 'Lebanon', ar: 'لبنان' } },
  { key: 'somalia', match: /\bsomali\w*/i, name: { en: 'Somalia', ar: 'الصومال' } },
  { key: 'pakistan', match: /\bpakistan\w*/i, name: { en: 'Pakistan', ar: 'باكستان' } },
  { key: 'bangladesh', match: /\bbangladesh\w*/i, name: { en: 'Bangladesh', ar: 'بنغلاديش' } },
  { key: 'egypt', match: /\begypt\w*/i, name: { en: 'Egypt', ar: 'مصر' } },
  { key: 'jordan', match: /\bjordan\w*/i, name: { en: 'Jordan', ar: 'الأردن' } },
  { key: 'iraq', match: /\biraq\w*/i, name: { en: 'Iraq', ar: 'العراق' } },
  { key: 'morocco', match: /\bmorocc\w*/i, name: { en: 'Morocco', ar: 'المغرب' } },
  { key: 'kenya', match: /\bkenya\w*/i, name: { en: 'Kenya', ar: 'كينيا' } },
  { key: 'usa', match: /\b(united states|virginia|usa)\b/i, name: { en: 'United States', ar: 'الولايات المتحدة' } },
]

interface Region {
  key: string
  name: Message
  count: number
  cover: string | null
}

/** Group the projects by the places named in them; most projects first. */
const deriveRegions = (projects: Pick<ProjectItem, 'title' | 'location' | 'cover_url'>[]): Region[] => {
  const found = new Map<string, Region>()
  for (const project of projects) {
    const text = `${project.title ?? ''} ${project.location ?? ''}`
    for (const region of REGIONS) {
      if (!region.match.test(text)) continue
      const entry = found.get(region.key) ?? { key: region.key, name: region.name, count: 0, cover: null }
      entry.count += 1
      if (!entry.cover && isLikelyPhoto(project.cover_url)) entry.cover = project.cover_url
      found.set(region.key, entry)
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count)
}

interface GalleryItem {
  id: number
  media_filename: string
}

const isVideo = (url: string) => /\/videos\/|\.(mp4|mov|webm|m4v)($|\?)/i.test(url)

/** Program image: an absolute URL as stored, or a path under our uploads. */
const programImage = (category: ProgramCategory) => {
  const url = category.image_url
  if (!url) return null
  return /^https?:\/\//.test(url) ? url : getStaticFileUrl(url)
}

const INVOLVED = [
  { to: '/donate', Icon: HeartHandshake, title: M.donateTitle, body: M.donateBody, giving: true },
  { to: '/sponsor', Icon: Users, title: M.sponsorTitle, body: M.sponsorBody, giving: false },
  { to: '/volunteer', Icon: UserPlus, title: M.volunteerTitle, body: M.volunteerBody, giving: false },
  { to: '/submit-proposal', Icon: FileText, title: M.applyTitle, body: M.applyBody, giving: false },
]

const About = () => {
  const t = useT()
  const locale = useLocale()
  const { plural } = useFormat()

  const { data: gallery } = useQuery<GalleryItem[]>('about-gallery', () => galleryAPI.getAll(true), { retry: false, staleTime: 5 * 60 * 1000 })
  const { data: categories } = useQuery<ProgramCategory[]>('program-categories-active', () => programCategoriesAPI.getAll(true), { retry: false, staleTime: 5 * 60 * 1000 })
  const { data: projects } = useQuery('field-projects', () => fetchProjects(), { retry: false, staleTime: 5 * 60 * 1000 })

  const photo = (Array.isArray(gallery) ? gallery : [])
    .map((item) => item.media_filename)
    .find((url) => url && !isVideo(url) && isLikelyPhoto(url))
  const headerImage = photo
    ? { src: /^https?:\/\//.test(photo) ? photo : getStaticFileUrl(`${photo}?w=${IMAGE_WIDTHS.HERO}`), alt: t(M.headerAlt) }
    : null
  const programs = Array.isArray(categories) ? categories : []
  const regions = deriveRegions(projects?.items ?? [])
  const projectsCount = (count: number) =>
    locale === 'ar'
      ? plural(count, { one: 'مشروع واحد', two: 'مشروعان', few: '{count} مشاريع', many: '{count} مشروعًا', other: '{count} مشروع' })
      : plural(count, { one: '{count} project', other: '{count} projects' })

  // Sections alternate white and sand, whichever of them have content.
  const sections: { key: string; render: (tone: string) => ReactNode }[] = [
    {
      key: 'who',
      render: (tone) => (
        <section key="who" className={tone} aria-labelledby="about-who">
          <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
            <h2 id="about-who" className="section-title">{t(M.whoTitle)}</h2>
            <div className="max-w-2xl space-y-4 text-lg leading-relaxed text-gray-700">
              <p>{t(M.who1)}</p>
              <p>{t(M.who2, { legalName: ORG.legalName })}</p>
              <p className="font-medium text-primary-950">{t(M.who3)}</p>
            </div>
          </div>
        </section>
      ),
    },
    ...(programs.length > 0 ? [{
      key: 'what',
      render: (tone: string) => (
        <section key="what" className={tone} aria-labelledby="about-what">
          <div className="section-container">
            <div className="section-head">
              <div>
                <h2 id="about-what" className="section-title">{t(M.whatTitle)}</h2>
                <p className="section-lead">{t(M.whatLead)}</p>
              </div>
              <Link to="/programs" className="link inline-flex shrink-0 items-center gap-1">
                {t(M.allPrograms)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {programs.map((category) => {
                const image = programImage(category)
                return (
                  <li key={category.id}>
                    <Link to={`/categories/${category.slug}`} className="card-media group h-full">
                      <div className="aspect-[3/2] overflow-hidden bg-sand-100">
                        {image && <img src={image} alt="" loading="lazy" className="photo-zoom h-full w-full object-cover" />}
                      </div>
                      <div className="card-body">
                        <h3 className="card-title group-hover:text-primary-700" dir="auto">{category.title}</h3>
                        {(category.short_description || category.description) && (
                          <p className="mt-2 line-clamp-2 text-gray-600" dir="auto">{category.short_description || category.description}</p>
                        )}
                        <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-primary-700">
                          {t(M.seeProgram)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
                        </span>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      ),
    }] : []),
    ...(regions.length > 0 ? [{
      key: 'where',
      render: (tone: string) => (
        <section key="where" className={tone} aria-labelledby="about-where">
          <div className="section-container">
            <div className="section-head">
              <div>
                <h2 id="about-where" className="section-title">{t(M.whereTitle)}</h2>
                <p className="section-lead">{t(M.whereLead)}</p>
              </div>
              <Link to="/completed-projects" className="link inline-flex shrink-0 items-center gap-1">
                {t(M.seeProjects)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {regions.map((region) => (
                <li key={region.key} className="card-media">
                  {region.cover && (
                    <div className="aspect-[3/2] overflow-hidden bg-sand-100">
                      <img src={getStaticFileUrl(`${region.cover}?w=800`)} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </div>
                  )}
                  <div className="card-body flex-row items-center gap-3">
                    <MapPin aria-hidden="true" className="h-5 w-5 shrink-0 text-primary-700" />
                    <div>
                      <h3 className="card-title">{t(region.name)}</h3>
                      <p className="text-sm text-gray-600">{projectsCount(region.count)}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ),
    }] : []),
    {
      key: 'how',
      render: (tone) => (
        <section key="how" className={tone} aria-labelledby="about-how">
          <div className="section-container grid items-start gap-10 lg:grid-cols-2 lg:gap-16">
            <div>
              <h2 id="about-how" className="section-title">{t(M.howTitle)}</h2>
              <div className="mt-5 space-y-4 text-lg leading-relaxed text-gray-700">
                <p>{t(M.how1)}</p>
                <p>{t(M.how2)}</p>
              </div>
              <Link to="/how-we-work" className="btn-secondary mt-7 gap-2">
                {t(M.howLink)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
            <GiftJourney variant="compact" showLink={false} headingId="about-journey" />
          </div>
        </section>
      ),
    },
    {
      key: 'legal',
      render: (tone) => (
        <section key="legal" className={tone} aria-labelledby="about-legal">
          <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
            <div>
              <h2 id="about-legal" className="section-title">{t(M.legalTitle)}</h2>
              <Link to="/how-we-work" className="link mt-4 inline-flex items-center gap-1">
                {t(M.legalMore)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
            <dl className="card grid gap-5 sm:grid-cols-2">
              <Fact label={t(M.legalName)} value={ORG.legalName} />
              <Fact label={t(M.taxStatus)} value={t(M.taxStatusValue)} />
              <Fact label={t(M.ein)} value={<span className="ltr-nums">{ORG.ein}</span>} />
              <Fact label={t(M.address)} value={t(C.address)} />
            </dl>
          </div>
        </section>
      ),
    },
    {
      key: 'involved',
      render: (tone) => (
        <section key="involved" className={tone} aria-labelledby="about-involved">
          <div className="section-container">
            <h2 id="about-involved" className="section-title mb-8">{t(M.involvedTitle)}</h2>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {INVOLVED.map(({ to, Icon, title, body, giving }) => (
                <li key={to}>
                  <Link to={to} className="card-media group h-full p-6">
                    <span className={`flex h-11 w-11 items-center justify-center rounded-full ${giving ? 'bg-accent-50 text-accent-700' : 'bg-primary-50 text-primary-800'}`}>
                      <Icon aria-hidden="true" className="h-5 w-5" />
                    </span>
                    <h3 className="card-title mt-4 inline-flex items-center gap-1.5 group-hover:text-primary-700">
                      {t(title)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </h3>
                    <p className="mt-2 text-gray-600">{t(body)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ),
    },
  ]

  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/about" />
      <PageHeader title={t(M.title)} crumbLabel={t(C.aboutUs)} description={t(M.lead)} image={headerImage} />
      {sections.map((section, i) => section.render(i % 2 ? 'section-alt' : 'section'))}
    </div>
  )
}

const Fact = ({ label, value }: { label: string; value: ReactNode }) => (
  <div>
    <dt className="text-sm font-medium text-gray-600">{label}</dt>
    <dd className="mt-1 text-gray-900">{value}</dd>
  </div>
)

export default About
