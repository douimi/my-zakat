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
import { Link } from 'react-router-dom'
import { ArrowRight, HeartHandshake, Home as HomeIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { ProjectGridSkeleton, ProjectItemGrid } from '../OurProjectsSection'
import { hasMedia, type ProjectItem } from '../../utils/fieldProjectsApi'
import { isOpenAppeal, useProjects } from '../../utils/openAppeals'
import { ProjectCard } from '../FundraisingProjectsSection'
import { defineMessages, useFormat, useT } from '../../i18n'
import { C } from '../../i18n/common'
import { useSponsorshipStats } from '../../hooks/useSponsorshipStats'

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
  noAppealTitle: { en: 'Where you can give today', ar: 'أين يمكنك أن تعطي اليوم' },
  noAppealLead: {
    en: 'No appeal is collecting at this moment. Your gift can still reach families now.',
    ar: 'لا توجد حملة مفتوحة في هذه اللحظة، لكن تبرعك يمكن أن يصل إلى الأسر الآن.',
  },
  greatestNeedTitle: { en: 'Give where the need is greatest', ar: 'تبرّع حيث تشتدّ الحاجة' },
  greatestNeedBody: {
    en: 'We send it to the families our teams are helping right now.',
    ar: 'نوجّهه إلى الأسر التي تساعدها فرقنا الآن.',
  },
  familiesTitle: { en: 'Sponsor a family each month', ar: 'اكفل أسرة كل شهر' },
  familiesWaiting: { en: 'Families waiting for a sponsor: {count}', ar: 'أسر بانتظار كافل: {count}' },
  familiesBody: {
    en: 'Families our team has checked, with a set monthly need.',
    ar: 'أسر تحقّق فريقنا من وضعها، ولكلٍّ منها احتياج شهري محدد.',
  },
})

/** Fewer open appeals than this and the section offers other ways to give beside them (audit E15). */
const MIN_OPEN_APPEALS = 2

/** Two doors that are always open: the general fund, and families waiting for a sponsor. */
const OtherWaysToGive = () => {
  const t = useT()
  const { number } = useFormat()
  const { data: stats } = useSponsorshipStats()
  const familiesOpen = !stats || stats.family.published > 0
  const waiting = stats?.family.waiting ?? 0
  const doors = [
    { to: '/donate', Icon: HeartHandshake, title: t(M.greatestNeedTitle), body: t(M.greatestNeedBody), cta: t(C.donate) },
    ...(familiesOpen
      ? [{
        to: '/sponsor/families',
        Icon: HomeIcon,
        title: t(M.familiesTitle),
        body: waiting > 0 ? t(M.familiesWaiting, { count: number(waiting) }) : t(M.familiesBody),
        cta: t(C.sponsorAFamily),
      }]
      : []),
  ]
  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2">
      {doors.map(({ to, Icon, title, body, cta }) => (
        <li key={to}>
          <Link
            to={to}
            className="group flex h-full items-start gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition-colors hover:border-primary-300"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-700">
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block font-heading text-lg font-semibold text-primary-950">{title}</span>
              <span className="mt-1 block text-gray-600">{body}</span>
              <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary-700 group-hover:underline">
                {cta} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

const PREVIEW = 3

// Kept here as re-exports: the widget and tests import them from this module.
export { useProjects, isOpenAppeal }

interface BlockProps {
  id: string
  eyebrow: string
  title: string
  lead: string
  link: { to: string; label: string }
  items: ProjectItem[] | null
  className: string
  /** Shown after the cards; with it, the section stays even when there are no cards. */
  extra?: ReactNode
  /** How a lone card is shown, when it should not sit alone in a three-column grid. */
  single?: (item: ProjectItem) => ReactNode
}

const Block = ({ id, eyebrow, title, lead, link, items, className, extra, single }: BlockProps) => {
  const t = useT()
  const [showAll, setShowAll] = useState(false)
  if (items !== null && items.length === 0 && !extra) return null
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
            {visible.length === 1 && single ? single(visible[0])
              : visible.length > 0 && <ProjectItemGrid items={visible} />}
            {items.length > visible.length && (
              <div className="mt-10 text-center">
                <button type="button" className="btn-secondary" onClick={() => setShowAll(true)}>
                  {t(M.showAll, { count: items.length })}
                </button>
              </div>
            )}
            {extra}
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
  // Never an empty "appeals" section: with fewer than two open, offer the doors that are always open.
  const thin = items !== null && items.length < MIN_OPEN_APPEALS
  const none = items !== null && items.length === 0
  return (
    <Block
      id="home-appeals-title"
      eyebrow={t(M.appealsEyebrow)}
      title={t(none ? M.noAppealTitle : M.appealsTitle)}
      lead={t(none ? M.noAppealLead : M.appealsLead)}
      link={{ to: '/projects', label: t(M.allAppeals) }}
      items={items}
      className={className}
      extra={thin ? <OtherWaysToGive /> : undefined}
      // One appeal: shown wide (its poster in full beside the figures), not as a lone small card.
      single={(item) => item.fundraising
        ? <ProjectCard project={item.fundraising} media={item} layout="wide" />
        : <ProjectItemGrid items={[item]} />}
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
