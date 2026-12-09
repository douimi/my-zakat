/**
 * Homepage: the three most recently completed field projects, in their own
 * highlighted band above the fundraising projects, with a link to all of them.
 * Hidden until at least one completed project has published photos or videos.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Camera } from 'lucide-react'
import CompletedProjectCard from './CompletedProjectCard'
import { fetchCompletedProjects, type CompletedProject } from '../utils/fieldProjectsApi'
import { defineMessages, useT } from '../i18n'

const M = defineMessages({
  eyebrow: { en: 'Delivered on the ground', ar: 'أُنجز على أرض الواقع' },
  title: { en: 'Completed projects', ar: 'مشاريع مكتملة' },
  lead: {
    en: 'What your donations built, in photos and videos from our field teams.',
    ar: 'ما بنته تبرعاتكم، بالصور ومقاطع الفيديو من فرقنا الميدانية.',
  },
  viewAll: { en: 'View all completed projects ({count})', ar: 'عرض كل المشاريع المكتملة ({count})' },
})

const CompletedProjectsSection = () => {
  const t = useT()
  const [items, setItems] = useState<CompletedProject[]>([])
  const [total, setTotal] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetchCompletedProjects(3)
      .then((data) => { if (!cancelled) { setItems(data.items); setTotal(data.total) } })
      .catch(() => { /* the section is a bonus; the page works without it */ })
    return () => { cancelled = true }
  }, [])

  if (items.length === 0) return null

  return (
    <section className="section bg-gradient-to-b from-primary-50 to-white" aria-labelledby="completed-projects-title">
      <div className="section-container">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-primary-700">
            <Camera className="w-4 h-4" aria-hidden="true" /> {t(M.eyebrow)}
          </p>
          <h2 id="completed-projects-title" className="section-title mt-2">{t(M.title)}</h2>
          <p className="section-lead mx-auto">{t(M.lead)}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((p) => <CompletedProjectCard key={p.id} project={p} />)}
        </div>
        <div className="mt-10 text-center">
          <Link to="/completed-projects" className="btn-primary inline-flex items-center gap-2">
            {t(M.viewAll, { count: total })} <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}

export default CompletedProjectsSection
