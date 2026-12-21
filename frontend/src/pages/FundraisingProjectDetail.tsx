/**
 * One fundraising project (/projects/<slug>), laid out as an appeal page:
 *   - header: breadcrumb, status, category, title
 *   - the project's photo, large (posters shown whole over a blurred copy of themselves)
 *   - beside it on desktop, a sticky card: raised of goal, progress, Donate
 *     (→ /donate?amount=…&project=<slug>), how a gift travels (GiftJourney compact)
 *   - the impact report staff published, when there is one (what the project
 *     achieved: summary, key figures, the report itself, collapsed after the
 *     first paragraphs)
 *   - the story (the long text starts collapsed), the photos and videos from
 *     the field, the location when there is one
 *   - other projects
 */
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loader2, MapPin } from 'lucide-react'
import { clsx } from 'clsx'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import FieldGallery from '../components/FieldGallery'
import ImpactReportSection, { ImpactReportBadge } from '../components/ImpactReportSection'
import { cleanLocation, repairText, tidyTitle } from '../components/CompletedProjectCard'
import {
  FUNDRAISING_MESSAGES as FM, FundingProgress, ProjectStatusBadge, donateHrefFor, projectState,
} from '../components/FundraisingProjectsSection'
import { ProjectItemGrid } from '../components/OurProjectsSection'
import { fetchFundraisingProject, fetchProjects, type ProjectDetail, type ProjectItem } from '../utils/fieldProjectsApi'
import { getStaticFileUrl } from '../utils/api'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  notFound: { en: 'We could not find this project', ar: 'لم نعثر على هذا المشروع' },
  notFoundBody: { en: 'It may have been renamed or closed.', ar: 'ربما تغيّر اسمه أو أُغلق.' },
  seeAll: { en: 'See all projects', ar: 'عرض كل المشاريع' },
  loading: { en: 'Loading the project', ar: 'جارٍ تحميل المشروع' },
  about: { en: 'About this project', ar: 'عن المشروع' },
  readMore: { en: 'Read more', ar: 'اقرأ المزيد' },
  readLess: { en: 'Show less', ar: 'عرض أقل' },
  fromTheField: { en: 'Photos and videos from the field', ar: 'صور وفيديوهات من الميدان' },
  fromTheFieldLead: {
    en: 'Sent by the team on the ground and published here after review.',
    ar: 'أرسلها الفريق الميداني، ونشرناها هنا بعد مراجعتها.',
  },
  noMedia: {
    en: 'Photos and videos from the field will appear here once the team sends them.',
    ar: 'ستظهر هنا صور الميدان ومقاطعه فور وصولها من الفريق.',
  },
  where: { en: 'Where', ar: 'المكان' },
  giveHeading: { en: 'Give to this project', ar: 'تبرّع لهذا المشروع' },
  secure: {
    en: 'Secure card payment through Stripe. Your tax receipt arrives by email.',
    ar: 'دفع آمن بالبطاقة عبر Stripe، ويصلك إيصالك الضريبي بالبريد الإلكتروني.',
  },
  doneHeading: { en: 'This project is funded', ar: 'اكتمل تمويل هذا المشروع' },
  closedHeading: { en: 'This project is closed', ar: 'أُغلق هذا المشروع' },
  upcomingHeading: { en: 'Opening soon', ar: 'يُفتح قريبًا' },
  otherOpen: { en: 'See projects open for donations', ar: 'مشاريع مفتوحة للتبرع' },
  others: { en: 'Other projects', ar: 'مشاريع أخرى' },
  othersLead: {
    en: 'Appeals open now and projects our teams have delivered.',
    ar: 'نداءات مفتوحة الآن، ومشاريع أنجزتها فرقنا.',
  },
})

/** Other projects worth showing: open appeals first, then any with photos. */
const pickRelated = (items: ProjectItem[], currentKey: string) => {
  const rest = items.filter((i) => i.key !== currentKey)
  const open = rest.filter((i) => i.fundraising && !['completed', 'upcoming'].includes(i.fundraising.status)
    && i.fundraising.is_active !== false && i.fundraising.progress_percent < 100)
  const withPhotos = rest.filter((i) => !open.includes(i) && i.photos + i.videos > 0)
  const others = rest.filter((i) => !open.includes(i) && !withPhotos.includes(i))
  return [...open, ...withPhotos, ...others].slice(0, 3)
}

const FundraisingProjectDetail = () => {
  const { slug } = useParams<{ slug: string }>()
  const t = useT()
  const [detail, setDetail] = useState<ProjectDetail | null | undefined>(undefined)
  const [expanded, setExpanded] = useState(false)
  const [related, setRelated] = useState<ProjectItem[]>([])

  useEffect(() => {
    let cancelled = false
    setDetail(undefined)
    fetchFundraisingProject(slug || '')
      .then((d) => {
        if (cancelled) return
        setDetail(d)
        if (!d) return
        fetchProjects()
          .then((list) => { if (!cancelled) setRelated(Array.isArray(list.items) ? pickRelated(list.items, d.key) : []) })
          .catch(() => { /* the related row is optional */ })
      })
      .catch(() => { if (!cancelled) setDetail(null) })
    return () => { cancelled = true }
  }, [slug])

  if (detail === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-primary-600" aria-hidden="true" />
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }
  if (detail === null || !detail.fundraising) {
    return (
      <>
        <SEOHead title={t(M.notFound)} noindex />
        <PageHeader title={t(M.notFound)} description={t(M.notFoundBody)} crumbs={[{ to: '/projects', label: t(C.projects) }]}
          actions={<Link to="/projects" className="btn-secondary">{t(M.seeAll)}</Link>} />
      </>
    )
  }

  const project = detail.fundraising
  const state = projectState(project)
  const open = state === 'open' || state === 'urgent'
  const title = tidyTitle(project.title)
  const summary = repairText(project.short_description)
  const story = repairText(project.description)
  const category = repairText(project.category)
  const location = cleanLocation(detail.location)
  const image = project.image_url || (detail.cover_url ? getStaticFileUrl(`${detail.cover_url}?w=1600`) : null)
  const shortCrumb = title.length > 42 ? `${title.slice(0, 40).trimEnd()}…` : title

  const giveCard = (
    <section aria-labelledby="give-title" className="card">
      <h2 id="give-title" className="sr-only">
        {open ? t(M.giveHeading) : state === 'upcoming' ? t(M.upcomingHeading) : state === 'closed' ? t(M.closedHeading) : t(M.doneHeading)}
      </h2>
      {state === 'upcoming' ? (
        <p className="font-semibold text-gray-900">{t(FM.opensSoon)}</p>
      ) : (
        <FundingProgress project={project} size="lg" />
      )}
      {open ? (
        <>
          <Link to={donateHrefFor(project)} className="btn-primary btn-lg mt-6 w-full">{t(FM.donate)}</Link>
          <p className="mt-3 text-center text-xs leading-relaxed text-gray-600">{t(M.secure)}</p>
        </>
      ) : (
        <>
          <p className="mt-4 text-sm text-gray-700">
            {state === 'closed' ? t(FM.noLongerOpen) : state === 'upcoming' ? '' : t(FM.fundedThanks)}
          </p>
          <Link to="/projects" className="btn-secondary mt-5 w-full">{t(M.otherOpen)}</Link>
        </>
      )}
    </section>
  )

  return (
    <>
      <SEOHead title={title} description={summary} canonicalPath={`/projects/${project.slug}`} ogImage={image || undefined} />
      <PageHeader
        crumbs={[{ to: '/projects', label: t(C.projects) }]}
        crumbLabel={shortCrumb}
        eyebrow={category || undefined}
        title={<span dir="auto">{title}</span>}
      >
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <ProjectStatusBadge project={project} />
          {detail.impact_report && (
            <a href="#impact-report" className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
              <ImpactReportBadge />
            </a>
          )}
        </div>
      </PageHeader>

      <div className="section !pt-8 sm:!pt-12">
        <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-12">
          {image && (
            <figure className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-primary-950 sm:aspect-[16/10] lg:col-start-1">
              {/* A blurred copy fills the frame so a poster can be shown whole, text and all. */}
              <img src={image} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl" />
              <img src={image} alt={title} className="relative h-full w-full object-contain" />
            </figure>
          )}

          {/* Side column: right after the photo on phones, sticky beside the story on desktop. */}
          <aside className={clsx('lg:col-start-2 lg:row-start-1', detail.impact_report ? 'lg:row-span-4' : 'lg:row-span-3')}>
            <div className="space-y-6 lg:sticky lg:top-24">
              {giveCard}
              <GiftJourney variant="compact" headingId="journey-side" className="hidden lg:block" />
            </div>
          </aside>

          {detail.impact_report && <ImpactReportSection report={detail.impact_report} className="min-w-0 lg:col-start-1" />}

          <section aria-labelledby="about-title" className="min-w-0 lg:col-start-1">
            <h2 id="about-title" className="text-2xl font-semibold text-primary-950 sm:text-3xl">{t(M.about)}</h2>
            {summary && <p className="mt-4 text-lg leading-relaxed text-gray-700 rtl:text-right" dir="auto">{summary}</p>}
            {story && story !== summary && (
              <div className="mt-3">
                {expanded && <p className="mb-3 whitespace-pre-line leading-relaxed text-gray-700 rtl:text-right" dir="auto">{story}</p>}
                <button type="button" className="link text-sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  {expanded ? t(M.readLess) : t(M.readMore)}
                </button>
              </div>
            )}
            {location && (
              <p className="mt-5 inline-flex items-center gap-2 text-gray-700">
                <MapPin className="h-5 w-5 text-gray-500" aria-hidden="true" />
                <span className="sr-only">{t(M.where)}:</span>{location}
              </p>
            )}
          </section>

          <section aria-labelledby="field-title" className="min-w-0 lg:col-start-1">
            <h2 id="field-title" className="text-2xl font-semibold text-primary-950 sm:text-3xl">{t(M.fromTheField)}</h2>
            {detail.media.length > 0 ? (
              <>
                <p className="mt-2 mb-5 text-gray-600">{t(M.fromTheFieldLead)}</p>
                <FieldGallery items={detail.media} />
              </>
            ) : (
              <p className="mt-3 rounded-2xl border border-dashed border-sand-300 bg-sand-50 p-6 text-gray-700">{t(M.noMedia)}</p>
            )}
          </section>

          <GiftJourney variant="compact" headingId="journey-mobile" className="lg:hidden" />
        </div>
      </div>

      {related.length > 0 && (
        <section className="section-alt" aria-labelledby="others-title">
          <div className="section-container">
            <div className="section-head">
              <div>
                <h2 id="others-title" className="section-title">{t(M.others)}</h2>
                <p className="section-lead">{t(M.othersLead)}</p>
              </div>
              <Link to="/projects" className="link shrink-0">{t(M.seeAll)}</Link>
            </div>
            <ProjectItemGrid items={related} />
          </div>
        </section>
      )}
    </>
  )
}

export default FundraisingProjectDetail
