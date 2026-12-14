/**
 * Homepage: every project in one section, project proposals and fundraising
 * projects side by side (GET /api/field-projects).
 *
 * Each card is tagged: a proposal Completed or In progress, a fundraising
 * project Completed (or its usual open / fully funded / upcoming state). Any
 * project with published photos or videos, completed or not, opens its own
 * page where they are. Fundraising cards keep their progress bar and Donate
 * button.
 *
 * The server orders them: projects with photos first, then appeals open for
 * donations, then the rest. The first few show; the others are one click away,
 * on the same page, so the screen stays light.
 */
import { useEffect, useState } from 'react'
import { Camera } from 'lucide-react'
import CompletedProjectCard from './CompletedProjectCard'
import { ProjectCard } from './FundraisingProjectsSection'
import { fetchProjects, type ProjectItem } from '../utils/fieldProjectsApi'
import { defineMessages, useT } from '../i18n'

const M = defineMessages({
  eyebrow: { en: 'From our field teams', ar: 'من فرقنا الميدانية' },
  title: { en: 'Our projects', ar: 'مشاريعنا' },
  lead: {
    en: 'Projects you can fund and projects already delivered, with photos and videos from the ground where we have them.',
    ar: 'مشاريع يمكنك تمويلها ومشاريع أُنجزت، مع صور ومقاطع فيديو من الميدان حيثما توفّرت.',
  },
  showAll: { en: 'Show all projects ({count})', ar: 'عرض كل المشاريع ({count})' },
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
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
    {items.map((item) => <ProjectItemCard key={item.key} item={item} />)}
  </div>
)

const OurProjectsSection = () => {
  const t = useT()
  const [items, setItems] = useState<ProjectItem[] | null>(null)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((data) => { if (!cancelled) setItems(data.items) })
      .catch(() => { if (!cancelled) setItems([]) /* the section is a bonus; the page works without it */ })
    return () => { cancelled = true }
  }, [])

  if (items !== null && items.length === 0) return null
  const visible = items === null ? [] : showAll ? items : items.slice(0, PREVIEW_COUNT)

  return (
    <section id="fund-projects" className="section bg-gradient-to-b from-primary-50 to-white" aria-labelledby="our-projects-title">
      <div className="section-container">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-primary-700">
            <Camera className="w-4 h-4" aria-hidden="true" /> {t(M.eyebrow)}
          </p>
          <h2 id="our-projects-title" className="section-title mt-2">{t(M.title)}</h2>
          <p className="section-lead mx-auto">{t(M.lead)}</p>
        </div>
        {items === null ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" role="status">
            <span className="sr-only">{t(M.loading)}</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className={`h-96 rounded-xl bg-gray-100 ${i > 0 ? 'hidden md:block' : ''} ${i > 1 ? 'md:hidden lg:block' : ''}`} />
            ))}
          </div>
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
