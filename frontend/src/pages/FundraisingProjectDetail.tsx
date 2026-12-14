/**
 * One fundraising project (/projects/<slug>): what it is, how much is raised,
 * a Donate button while it is open, and the photos and videos published from
 * the field under it. The long description starts collapsed.
 */
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import FieldGallery from '../components/FieldGallery'
import { COMPLETED_MESSAGES as CM } from '../components/CompletedProjectCard'
import { isProjectOpen } from '../components/FundraisingProjectsSection'
import { fetchFundraisingProject, type ProjectDetail } from '../utils/fieldProjectsApi'
import { defineMessages, useFormat, useT } from '../i18n'

const M = defineMessages({
  back: { en: 'All projects', ar: 'كل المشاريع' },
  notFound: { en: 'Project not found', ar: 'المشروع غير موجود' },
  loading: { en: 'Loading the project', ar: 'جارٍ تحميل المشروع' },
  onTheGround: { en: 'On the ground', ar: 'من الميدان' },
  noMedia: { en: 'Photos and videos from the field will appear here.', ar: 'ستظهر هنا الصور ومقاطع الفيديو من الميدان.' },
  raisedOf: { en: '{raised} raised of {goal}', ar: 'جُمع {raised} من أصل {goal}' },
  percentFunded: { en: '{percent}% funded', ar: 'تم تمويل {percent}%' },
  donate: { en: 'Donate to this project', ar: 'تبرّع لهذا المشروع' },
  readMore: { en: 'Read more', ar: 'اقرأ المزيد' },
  readLess: { en: 'Show less', ar: 'عرض أقل' },
})

const FundraisingProjectDetail = () => {
  const { slug } = useParams<{ slug: string }>()
  const t = useT()
  const { money } = useFormat()
  const [detail, setDetail] = useState<ProjectDetail | null | undefined>(undefined)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    fetchFundraisingProject(slug || '').then(setDetail).catch(() => setDetail(null))
  }, [slug])

  if (detail === undefined) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center" role="status">
        <Loader2 className="w-6 h-6 animate-spin text-primary-600" aria-hidden="true" />
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }
  if (detail === null || !detail.fundraising) {
    return (
      <div className="section-container py-16 text-center">
        <SEOHead title={t(M.notFound)} noindex />
        <h1 className="text-2xl font-bold text-gray-900 mb-4">{t(M.notFound)}</h1>
        <Link to="/completed-projects" className="link">{t(M.back)}</Link>
      </div>
    )
  }

  const project = detail.fundraising
  const open = isProjectOpen(project)
  const amount = (value: number) => money(Math.round(value * 100))
  const donateHref = `/donate?amount=${Math.max(1, Math.round(project.suggested_donation || Math.min(project.remaining_amount, 50) || project.remaining_amount))}&project=${encodeURIComponent(project.slug)}`
  const description = project.description

  return (
    <div className="min-h-screen bg-gray-50">
      <SEOHead title={project.title} description={project.short_description} canonicalPath={`/projects/${project.slug}`} />
      <div className="section-container py-8 sm:py-10">
        <Link to="/completed-projects" className="inline-flex items-center gap-1.5 text-sm text-primary-700 hover:text-primary-900 mb-6">
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" /> {t(M.back)}
        </Link>
        <header className="mb-8 max-w-3xl">
          <div className="flex flex-wrap gap-2">
            {project.category && <span className="badge bg-white text-gray-800 shadow-sm">{project.category}</span>}
            {detail.completed && (
              <span className="badge-success inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> {t(CM.completed)}
              </span>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-3">{project.title}</h1>
          <p className="mt-3 text-gray-700">{project.short_description}</p>
          {description && (
            <div className="mt-2">
              {expanded && <p className="text-gray-700 whitespace-pre-line">{description}</p>}
              <button type="button" className="link text-sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? t(M.readLess) : t(M.readMore)}
              </button>
            </div>
          )}
          {project.status !== 'upcoming' && (
            <p className="mt-4 text-sm text-gray-700">
              <span className="font-semibold text-gray-900">{t(M.percentFunded, { percent: project.progress_percent })}</span>
              {' · '}{t(M.raisedOf, { raised: amount(project.spent_amount), goal: amount(project.goal_amount) })}
            </p>
          )}
          {open && <Link to={donateHref} className="btn-primary mt-5 inline-flex">{t(M.donate)}</Link>}
        </header>
        <section aria-labelledby="on-the-ground">
          <h2 id="on-the-ground" className="text-2xl font-bold text-gray-900 mb-4">{t(M.onTheGround)}</h2>
          {detail.media.length > 0
            ? <FieldGallery items={detail.media} />
            : <p className="text-gray-600">{t(M.noMedia)}</p>}
        </section>
      </div>
    </div>
  )
}

export default FundraisingProjectDetail
