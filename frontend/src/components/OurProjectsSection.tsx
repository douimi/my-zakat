/**
 * Homepage: every project in one section, project proposals and fundraising
 * projects side by side (GET /api/field-projects).
 *
 * Each card is tagged: a proposal Completed or In progress, a fundraising
 * project with its own state (open, urgent, fully funded, completed…). Any
 * project with published photos or videos, completed or not, opens its own
 * page where they are. Fundraising cards keep their progress bar and Donate
 * button.
 *
 * The server orders them: projects with photos first, then appeals open for
 * donations, then the rest. The first few show; the others are one click away,
 * on the same page, so the screen stays light.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { clsx } from 'clsx'
import CompletedProjectCard from './CompletedProjectCard'
import { ProjectCard } from './FundraisingProjectsSection'
import { fetchProjects, type ProjectItem } from '../utils/fieldProjectsApi'
import { defineMessages, useT } from '../i18n'

const M = defineMessages({
  eyebrow: { en: 'From our field teams', ar: 'من فرقنا الميدانية' },
  title: { en: 'Our projects', ar: 'مشاريعنا' },
  lead: {
    en: 'Projects you can fund today and projects already delivered, with photos and videos from the ground.',
    ar: 'مشاريع يمكنك تمويلها اليوم وأخرى أُنجزت، مع صور ومقاطع فيديو من الميدان.',
  },
  showAll: { en: 'Show all projects ({count})', ar: 'عرض كل المشاريع ({count})' },
  seeDelivered: { en: 'See completed projects', ar: 'المشاريع المنجزة' },
  loading: { en: 'Loading projects', ar: 'جارٍ تحميل المشاريع' },
})

/** How many cards show before "Show all". */
export const PREVIEW_COUNT = 6

/** One card, whichever kind of project it is. */
export const ProjectItemCard = ({ item }: { item: ProjectItem }) =>
  item.kind === 'fundraising' && item.fundraising ? (
    <ProjectCard project={item.fundraising} media={item} />
  ) : (
    <CompletedProjectCard project={item} />
  )

export const ProjectItemGrid = ({ items }: { items: ProjectItem[] }) => (
  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
    {items.map((item) => <ProjectItemCard key={item.key} item={item} />)}
  </div>
)

/** Placeholder cards while the list loads. */
export const ProjectGridSkeleton = ({ label }: { label: string }) => (
  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" role="status">
    <span className="sr-only">{label}</span>
    {[0, 1, 2].map((i) => (
      <div key={i} className={clsx('h-[28rem] animate-pulse rounded-2xl bg-sand-100', i > 0 && 'hidden md:block', i > 1 && 'md:hidden lg:block')} />
    ))}
  </div>
)

/** `className` sets the band (default `section`; pass `section-alt` for the sand ground). */
const OurProjectsSection = ({ className = 'section' }: { className?: string } = {}) => {
  const t = useT()
  const [items, setItems] = useState<ProjectItem[] | null>(null)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((data) => { if (!cancelled) setItems(Array.isArray(data.items) ? data.items : []) })
      .catch(() => { if (!cancelled) setItems([]) /* the section is a bonus; the page works without it */ })
    return () => { cancelled = true }
  }, [])

  if (items !== null && items.length === 0) return null
  const visible = items === null ? [] : showAll ? items : items.slice(0, PREVIEW_COUNT)

  return (
    <section id="fund-projects" className={className} aria-labelledby="our-projects-title">
      <div className="section-container">
        <div className="section-head">
          <div>
            <p className="eyebrow">{t(M.eyebrow)}</p>
            <h2 id="our-projects-title" className="section-title mt-2">{t(M.title)}</h2>
            <p className="section-lead">{t(M.lead)}</p>
          </div>
          <Link to="/completed-projects" className="link inline-flex shrink-0 items-center gap-1.5">
            {t(M.seeDelivered)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {items === null ? (
          <ProjectGridSkeleton label={t(M.loading)} />
        ) : (
          <>
            <ProjectItemGrid items={visible} />
            {items.length > visible.length && (
              <div className="mt-10 text-center">
                <button type="button" className="btn-secondary" onClick={() => setShowAll(true)}>
                  {t(M.showAll, { count: items.length })}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}

export default OurProjectsSection
