/**
 * The homepage's two project sections, kept apart on purpose (the owner's
 * request): what you can still give to, and what has been done.
 *
 *   OpenAppeals    donation appeals still collecting (open or about to open, short
 *                  of their goal): progress bar and Donate button.
 *   FieldProjects  every other project with published photos or videos, whichever
 *                  its kind (a partner project, a funded or completed appeal): the
 *                  media field teams send to the Drive, after review.
 *
 * Both read GET /api/field-projects once, through the same react-query key.
 */
import { useState } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { ProjectGridSkeleton, ProjectItemGrid } from '../OurProjectsSection'
import { fetchProjects, hasMedia, type ProjectItem } from '../../utils/fieldProjectsApi'
import { defineMessages, useT } from '../../i18n'

const M = defineMessages({
  appealsEyebrow: { en: 'Open for donations', ar: 'مفتوحة للتبرع' },
  appealsTitle: { en: 'Appeals you can give to today', ar: 'حملات يمكنك دعمها اليوم' },
  appealsLead: {
    en: 'Each appeal has a goal and shows what has been raised so far. Choose one, or give where the need is greatest.',
    ar: 'لكل حملة هدف يظهر معه ما جُمع حتى الآن. اختر حملة، أو تبرّع حيث تشتدّ الحاجة.',
  },
  allAppeals: { en: 'All appeals', ar: 'كل الحملات' },
  fieldEyebrow: { en: 'You see the result', ar: 'ترى النتيجة بعينك' },
  fieldTitle: { en: 'Our projects in the field', ar: 'مشاريعنا في الميدان' },
  fieldLead: {
    en: 'Projects delivered and under way, with the photos and videos our teams send from the ground.',
    ar: 'مشاريع أُنجزت وأخرى قيد التنفيذ، مع الصور ومقاطع الفيديو التي ترسلها فرقنا من الميدان.',
  },
  allCompleted: { en: 'All completed projects', ar: 'كل المشاريع المنجزة' },
  showAll: { en: 'Show all ({count})', ar: 'عرض الكل ({count})' },
  loading: { en: 'Loading projects', ar: 'جارٍ تحميل المشاريع' },
})

const PREVIEW = 3
const OPEN_STATUSES = ['active', 'upcoming']

const useProjects = () =>
  useQuery('field-projects', () => fetchProjects(), { retry: 1, staleTime: 5 * 60 * 1000 })

const isFullyFunded = (item: ProjectItem) => !!item.fundraising && item.fundraising.progress_percent >= 100

/** Still collecting: open (or about to open) and short of its goal. */
const isOpenAppeal = (item: ProjectItem) =>
  item.kind === 'fundraising' && !!item.fundraising && !item.completed
  && OPEN_STATUSES.includes(item.fundraising.status) && !isFullyFunded(item)

interface BlockProps {
  id: string
  eyebrow: string
  title: string
  lead: string
  link: { to: string; label: string }
  items: ProjectItem[] | null
  className: string
}

const Block = ({ id, eyebrow, title, lead, link, items, className }: BlockProps) => {
  const t = useT()
  const [showAll, setShowAll] = useState(false)
  if (items !== null && items.length === 0) return null
  const visible = items === null ? [] : showAll ? items : items.slice(0, PREVIEW)
  return (
    <section className={className} aria-labelledby={id}>
      <div className="section-container">
        <div className="section-head">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id={id} className="section-title mt-2">{title}</h2>
            <p className="section-lead">{lead}</p>
          </div>
          <Link to={link.to} className="link inline-flex shrink-0 items-center gap-1.5">
            {link.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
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

export const OpenAppeals = ({ className = 'section' }: { className?: string }) => {
  const t = useT()
  const { data, isError } = useProjects()
  const items = isError ? [] : data
    ? data.items.filter(isOpenAppeal)
    : null
  return (
    <Block
      id="home-appeals-title"
      eyebrow={t(M.appealsEyebrow)}
      title={t(M.appealsTitle)}
      lead={t(M.appealsLead)}
      link={{ to: '/projects', label: t(M.allAppeals) }}
      items={items}
      className={className}
    />
  )
}

export const FieldProjects = ({ className = 'section' }: { className?: string }) => {
  const t = useT()
  const { data, isError } = useProjects()
  const items = isError ? [] : data
    ? data.items
      .filter((item) => hasMedia(item) && !isOpenAppeal(item))
      // Completed first, most recent first; then those under way.
      .sort((a, b) => Number(b.completed) - Number(a.completed)
        || (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
    : null
  return (
    <Block
      id="home-field-title"
      eyebrow={t(M.fieldEyebrow)}
      title={t(M.fieldTitle)}
      lead={t(M.fieldLead)}
      link={{ to: '/completed-projects', label: t(M.allCompleted) }}
      items={items}
      className={className}
    />
  )
}
