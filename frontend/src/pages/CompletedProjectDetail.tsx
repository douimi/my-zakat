/**
 * One project carried out by a field team (/completed-projects/<id>), completed
 * or under way. The proof comes first: the impact report staff published, when
 * there is one, then the photos and videos the team sent.
 * Beside them, the facts staff reviewed: where, for how many people, the
 * funding, and when it was completed. Then other projects.
 */
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarCheck, HeartHandshake, Loader2, MapPin, Users } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import FieldGallery from '../components/FieldGallery'
import ImpactReportSection, { ImpactReportBadge } from '../components/ImpactReportSection'
import { ProgressTag, cleanLocation, tidyTitle, useBeneficiaries } from '../components/CompletedProjectCard'
import { ProjectItemGrid } from '../components/OurProjectsSection'
import {
  fetchCompletedProject, fetchProjects, type CompletedProjectDetail as Detail, type ProjectItem,
} from '../utils/fieldProjectsApi'
import { getStaticFileUrl } from '../utils/api'
import { defineMessages, useFormat, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  notFound: { en: 'Project not found', ar: 'المشروع غير موجود' },
  notFoundBody: { en: 'It may have been renamed or removed.', ar: 'ربما تغيّر اسمه أو حُذف.' },
  seeAll: { en: 'See all projects', ar: 'عرض كل المشاريع' },
  loading: { en: 'Loading the project', ar: 'جارٍ تحميل المشروع' },
  fromTheField: { en: 'Photos and videos from the field', ar: 'صور وفيديوهات من الميدان' },
  fromTheFieldLead: {
    en: 'Sent by the team that carried out the project, and published here after review.',
    ar: 'أرسلها الفريق الذي نفّذ المشروع، ونشرناها هنا بعد مراجعتها.',
  },
  noMedia: {
    en: 'Photos and videos from the field will appear here once the team sends them.',
    ar: 'ستظهر هنا صور الميدان ومقاطعه فور وصولها من الفريق.',
  },
  facts: { en: 'The project in brief', ar: 'المشروع في سطور' },
  where: { en: 'Where', ar: 'المكان' },
  forWhom: { en: 'Reached', ar: 'المستفيدون' },
  funding: { en: 'Funding', ar: 'التمويل' },
  fundedBy: { en: '{amount}, given by our donors', ar: '{amount} من تبرعات المحسنين' },
  completedOn: { en: 'Completed', ar: 'تاريخ الإنجاز' },
  fundNext: { en: 'Fund the next project', ar: 'موّل المشروع القادم' },
  others: { en: 'Other projects', ar: 'مشاريع أخرى' },
})

const CompletedProjectDetail = () => {
  const { id } = useParams<{ id: string }>()
  const t = useT()
  const { date, money } = useFormat()
  const beneficiaries = useBeneficiaries()
  const [project, setProject] = useState<Detail | null | undefined>(undefined)
  const [related, setRelated] = useState<ProjectItem[]>([])

  useEffect(() => {
    let cancelled = false
    setProject(undefined)
    fetchCompletedProject(id || '')
      .then((d) => {
        if (cancelled) return
        setProject(d)
        if (!d) return
        fetchProjects()
          .then((list) => {
            if (cancelled || !Array.isArray(list.items)) return
            const rest = list.items.filter((i) => i.key !== d.key)
            // Projects with photos first: the proof is what this page is about.
            setRelated([...rest.filter((i) => i.photos + i.videos > 0), ...rest.filter((i) => i.photos + i.videos === 0)].slice(0, 3))
          })
          .catch(() => { /* optional row */ })
      })
      .catch(() => { if (!cancelled) setProject(null) })
    return () => { cancelled = true }
  }, [id])

  if (project === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-primary-600" aria-hidden="true" />
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }
  if (project === null) {
    return (
      <>
        <SEOHead title={t(M.notFound)} noindex />
        <PageHeader title={t(M.notFound)} description={t(M.notFoundBody)}
          crumbs={[{ to: '/completed-projects', label: t(C.completedProjects) }]}
          actions={<Link to="/completed-projects" className="btn-secondary">{t(M.seeAll)}</Link>} />
      </>
    )
  }

  const title = tidyTitle(project.title)
  const location = cleanLocation(project.location)
  const people = beneficiaries(project.beneficiaries, project.beneficiaries_label)
  const shortCrumb = title.length > 42 ? `${title.slice(0, 40).trimEnd()}…` : title
  const firstPhoto = project.media.find((m) => m.media_type === 'image')

  const facts = [
    location && { Icon: MapPin, label: t(M.where), value: location },
    people && { Icon: Users, label: t(M.forWhom), value: people },
    project.amount_usd ? { Icon: HeartHandshake, label: t(M.funding), value: t(M.fundedBy, { amount: money(Math.round(project.amount_usd * 100)) }) } : null,
    project.completed && project.completed_at
      ? { Icon: CalendarCheck, label: t(M.completedOn), value: date(project.completed_at, 'long') } : null,
  ].filter(Boolean) as { Icon: typeof MapPin; label: string; value: string }[]

  return (
    <>
      <SEOHead title={title} canonicalPath={`/completed-projects/${project.id}`}
        ogImage={firstPhoto ? getStaticFileUrl(`${firstPhoto.thumbnail_url || firstPhoto.url}?w=1200`) : undefined} />
      <PageHeader
        crumbs={[{ to: '/completed-projects', label: t(C.completedProjects) }]}
        crumbLabel={shortCrumb}
        title={<span dir="auto">{title}</span>}
      >
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <ProgressTag completed={project.completed} />
          {project.impact_report && (
            <a href="#impact-report" className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
              <ImpactReportBadge className="shadow-sm" />
            </a>
          )}
        </div>
      </PageHeader>

      <div className="section !pt-8 sm:!pt-12">
        <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
          <div className="min-w-0 space-y-12">
            <ImpactReportSection report={project.impact_report} />
            <section aria-labelledby="field-title" className="min-w-0">
              <h2 id="field-title" className="text-2xl font-semibold text-primary-950 sm:text-3xl">{t(M.fromTheField)}</h2>
              {project.media.length > 0 ? (
                <>
                  <p className="mt-2 mb-5 text-gray-600">{t(M.fromTheFieldLead)}</p>
                  <FieldGallery items={project.media} />
                </>
              ) : (
                <p className="mt-3 rounded-2xl border border-dashed border-sand-300 bg-sand-50 p-6 text-gray-700">{t(M.noMedia)}</p>
              )}
            </section>
          </div>

          <aside className="space-y-6">
            {facts.length > 0 && (
              <section aria-labelledby="facts-title" className="card">
                <h2 id="facts-title" className="text-lg font-semibold text-primary-950">{t(M.facts)}</h2>
                <dl className="mt-4 space-y-4">
                  {facts.map(({ Icon, label, value }) => (
                    <div key={label} className="flex gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sand-100 text-primary-800">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <dt className="text-xs font-medium uppercase tracking-wide text-gray-600">{label}</dt>
                        <dd className="mt-0.5 font-medium text-gray-900 rtl:text-right" dir="auto">{value}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
                <Link to="/projects" className="btn-primary mt-6 w-full">{t(M.fundNext)}</Link>
              </section>
            )}
            <GiftJourney variant="compact" headingId="journey-side" />
          </aside>
        </div>
      </div>

      {related.length > 0 && (
        <section className="section-alt" aria-labelledby="others-title">
          <div className="section-container">
            <div className="section-head">
              <h2 id="others-title" className="section-title">{t(M.others)}</h2>
              <Link to="/completed-projects" className="link shrink-0">{t(M.seeAll)}</Link>
            </div>
            <ProjectItemGrid items={related} />
          </div>
        </section>
      )}
    </>
  )
}

export default CompletedProjectDetail
