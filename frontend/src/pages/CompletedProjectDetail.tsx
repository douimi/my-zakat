/** One project proposal, completed or under way: what, where, for whom, and its photos and videos. */
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, HeartHandshake, Hourglass, Loader2, MapPin, Users } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import FieldGallery from '../components/FieldGallery'
import { COMPLETED_MESSAGES as CM } from '../components/CompletedProjectCard'
import { fetchCompletedProject, type CompletedProjectDetail as Detail } from '../utils/fieldProjectsApi'
import { defineMessages, useFormat, useT } from '../i18n'

const M = defineMessages({
  back: { en: 'All projects', ar: 'كل المشاريع' },
  noMedia: { en: 'Photos and videos from the field will appear here.', ar: 'ستظهر هنا الصور ومقاطع الفيديو من الميدان.' },
  notFound: { en: 'Project not found', ar: 'المشروع غير موجود' },
  funded: { en: '{amount} funded by our donors', ar: 'موّل المتبرعون {amount}' },
  loading: { en: 'Loading the project', ar: 'جارٍ تحميل المشروع' },
  onTheGround: { en: 'On the ground', ar: 'من الميدان' },
})

const CompletedProjectDetail = () => {
  const { id } = useParams<{ id: string }>()
  const t = useT()
  const { date, money } = useFormat()
  const [project, setProject] = useState<Detail | null | undefined>(undefined)

  useEffect(() => {
    fetchCompletedProject(id || '').then(setProject).catch(() => setProject(null))
  }, [id])

  if (project === undefined) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center" role="status">
        <Loader2 className="w-6 h-6 animate-spin text-primary-600" aria-hidden="true" />
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }
  if (project === null) {
    return (
      <div className="section-container py-16 text-center">
        <SEOHead title={t(M.notFound)} noindex />
        <h1 className="text-2xl font-bold text-gray-900 mb-4">{t(M.notFound)}</h1>
        <Link to="/completed-projects" className="link">{t(M.back)}</Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <SEOHead title={project.title} canonicalPath={`/completed-projects/${project.id}`} />
      <div className="section-container py-8 sm:py-10">
        <Link to="/completed-projects" className="inline-flex items-center gap-1.5 text-sm text-primary-700 hover:text-primary-900 mb-6">
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden="true" /> {t(M.back)}
        </Link>
        <header className="mb-8">
          {project.completed ? (
            <span className="badge-success inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {project.completed_at ? t(CM.completedOn, { date: date(project.completed_at, 'long') }) : t(CM.completed)}
            </span>
          ) : (
            <span className="badge-primary inline-flex items-center gap-1">
              <Hourglass className="w-3.5 h-3.5" aria-hidden="true" /> {t(CM.inProgress)}
            </span>
          )}
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 mt-3">{project.title}</h1>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-gray-700">
            {project.location && <li className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4 text-gray-400" aria-hidden="true" />{project.location}</li>}
            {project.beneficiaries ? (
              <li className="inline-flex items-center gap-1.5"><Users className="w-4 h-4 text-gray-400" aria-hidden="true" />
                {t(CM.beneficiaries, { count: project.beneficiaries, label: project.beneficiaries_label || '' })}</li>
            ) : null}
            {project.amount_usd ? (
              <li className="inline-flex items-center gap-1.5"><HeartHandshake className="w-4 h-4 text-gray-400" aria-hidden="true" />
                {t(M.funded, { amount: money(Math.round(project.amount_usd * 100)) })}</li>
            ) : null}
          </ul>
        </header>
        <section aria-labelledby="on-the-ground">
          <h2 id="on-the-ground" className="text-2xl font-bold text-gray-900 mb-4">{t(M.onTheGround)}</h2>
          {project.media.length > 0
            ? <FieldGallery items={project.media} />
            : <p className="text-gray-600">{t(M.noMedia)}</p>}
        </section>
      </div>
    </div>
  )
}

export default CompletedProjectDetail
