/**
 * A fundraising project's card, shared by the homepage "Our projects" section
 * (OurProjectsSection), /projects and /completed-projects:
 *   - A big photo (its own, else its first published field photo) with one status
 *     badge (Completed / Closed / Coming soon / Fully funded / Urgent / Open for donations)
 *   - Category, the title (capitals tidied), a one-line summary
 *   - Raised of goal, a green progress bar, what is still needed, days left
 *     (figures that are zero or unknown are left out)
 *   - One action: Donate while it is open (pre-filled amount + project)
 *
 * When the project has published photos or videos, or a published impact
 * report (then an "Impact report" badge too), the title also opens the
 * project's page (/projects/<slug>) and the card says so; the Donate button
 * stays a separate link above it.
 *
 * Also exports the pieces the project page reuses (status, progress, donate link).
 */
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarClock, CheckCircle2, Clock, HeartHandshake } from 'lucide-react'
import { clsx } from 'clsx'
import { getStaticFileUrl } from '../utils/api'
import { COMPLETED_MESSAGES, MediaCounts, repairText, tidyTitle } from './CompletedProjectCard'
import { IMPACT_BADGE_MESSAGES, ImpactReportBadge } from './ImpactReportBadge'
import { defineMessages, useFormat, useLocale, useT, type Message } from '../i18n'

export const FUNDRAISING_MESSAGES = defineMessages({
  closed: { en: 'Closed', ar: 'مُغلق' },
  fullyFunded: { en: 'Fully funded', ar: 'اكتمل تمويله' },
  urgent: { en: 'Urgent', ar: 'عاجل' },
  open: { en: 'Open for donations', ar: 'مفتوح للتبرع' },
  comingSoon: { en: 'Coming soon', ar: 'قريبًا' },
  percentFunded: { en: '{percent}% funded', ar: 'مُوِّل بنسبة {percent}%' },
  progressLabel: { en: '{title}: {percent}% funded', ar: '{title}: مُوِّل بنسبة {percent}%' },
  raised: { en: '{amount} raised', ar: 'جُمع {amount}' },
  ofGoal: { en: 'of {goal}', ar: 'من أصل {goal}' },
  goal: { en: 'Goal: {goal}', ar: 'الهدف: {goal}' },
  stillNeeded: { en: '{amount} still needed', ar: 'يلزم {amount} لبلوغ الهدف' },
  goalReached: { en: 'Goal reached', ar: 'بلغ المشروع هدفه' },
  endsToday: { en: 'Last day to give', ar: 'اليوم آخر يوم للتبرع' },
  oneDayLeft: { en: '1 day left', ar: 'بقي يوم واحد' },
  daysLeft: { en: '{count} days left', ar: 'بقي {count} يوم' },
  noLongerOpen: { en: 'No longer taking donations.', ar: 'لم يعد المشروع يستقبل التبرعات.' },
  fundedThanks: { en: 'Fully funded. Thank you to every donor.', ar: 'اكتمل تمويله، فجزى الله المتبرعين خيرًا.' },
  donate: { en: 'Donate to this project', ar: 'تبرّع لهذا المشروع' },
  opensOn: { en: 'Opens for donations on {date}', ar: 'يُفتح باب التبرع في {date}' },
  opensSoon: { en: 'Opens for donations soon', ar: 'يُفتح باب التبرع قريبًا' },
  giveNow: { en: 'Give where the need is greatest', ar: 'تبرّع حيث تشتد الحاجة' },
})
const M = FUNDRAISING_MESSAGES

/** Arabic needs all six CLDR plural forms for a day count; 0 is "Last day to give". */
const AR_DAYS_LEFT = {
  one: 'بقي يوم واحد',
  two: 'بقي يومان',
  few: 'بقيت {count} أيام',
  many: 'بقي {count} يومًا',
  other: 'بقي {count} يوم',
}

export interface Project {
  id: number
  title: string
  slug: string
  short_description: string
  /** The long text, shown collapsed on the project's page. */
  description?: string | null
  image_url: string | null
  goal_amount: number
  spent_amount: number
  remaining_amount: number
  progress_percent: number
  currency: string
  suggested_donation: number | null
  deadline: string | null
  /** Expected opening date of an upcoming project. */
  starts_at?: string | null
  status: string
  is_active: boolean
  is_featured: boolean
  category: string | null
}

/** A project's published field photos and videos, and its page. */
export interface ProjectMedia {
  photos: number
  videos: number
  cover_url: string | null
  page: string
  /** A published impact report is on its page (older servers: absent). */
  has_impact_report?: boolean
}

// Card title link whose ::after covers the whole card, so the card opens the
// project's page with a single link; the Donate button sits above it (z-10).
const STRETCHED_LINK = 'after:absolute after:inset-0 after:content-[""] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary-600 focus-visible:after:rounded-2xl'

// ── Helpers ──────────────────────────────────────────────────────────

const daysUntil = (iso: string | null): number | null => {
  if (!iso) return null
  const d = new Date(iso).getTime()
  if (isNaN(d)) return null
  return Math.ceil((d - Date.now()) / (1000 * 60 * 60 * 24))
}

/** Announced, not yet taking donations. */
export const isProjectUpcoming = (p: Project) => p.is_active !== false && p.status === 'upcoming'

/** Still taking donations: active, not marked completed or upcoming, and under 100%. */
export const isProjectOpen = (p: Project) =>
  p.is_active !== false && p.status !== 'completed' && p.status !== 'upcoming' && p.progress_percent < 100

/** Upcoming projects soonest first; those with no date yet go last. */
export const byOpeningDate = (a: Project, b: Project) =>
  (a.starts_at ? Date.parse(a.starts_at) : Infinity) - (b.starts_at ? Date.parse(b.starts_at) : Infinity)

/** The Donate form, pre-filled with this project and a sensible amount. */
export const donateHrefFor = (project: Project) => {
  const amount = project.suggested_donation
    || Math.min(project.remaining_amount, 50) // whichever is smaller
    || project.remaining_amount
  return `/donate?amount=${Math.max(1, Math.round(amount))}&project=${encodeURIComponent(project.slug)}`
}

/** Whole percent, never rounded up to 100 before the goal is met. */
const wholePercent = (p: Project) => {
  const value = Math.max(0, p.progress_percent || 0)
  return value >= 100 ? 100 : Math.floor(value)
}

export type ProjectState = 'completed' | 'closed' | 'upcoming' | 'funded' | 'urgent' | 'open'

export const projectState = (p: Project): ProjectState => {
  const days = daysUntil(p.deadline)
  if (p.status === 'completed') return 'completed'
  if (p.is_active === false) return 'closed'
  if (p.status === 'upcoming') return 'upcoming'
  if (p.progress_percent >= 100) return 'funded'
  if (p.progress_percent >= 75 || (days !== null && days >= 0 && days <= 14)) return 'urgent'
  return 'open'
}

const STATE_BADGE: Record<ProjectState, { label: Message; className: string }> = {
  completed: { label: COMPLETED_MESSAGES.completed, className: 'badge-success' },
  closed: { label: M.closed, className: 'badge-neutral' },
  upcoming: { label: M.comingSoon, className: 'badge-primary' },
  funded: { label: M.fullyFunded, className: 'badge-success' },
  urgent: { label: M.urgent, className: 'badge-danger' },
  open: { label: M.open, className: 'badge-accent' },
}

/** The project's one status badge. */
export const ProjectStatusBadge = ({ project, className }: { project: Project; className?: string }) => {
  const t = useT()
  const badge = STATE_BADGE[projectState(project)]
  return <span className={clsx(badge.className, className)}>{t(badge.label)}</span>
}

/** "12 days left" in either language, or null when there is no deadline ahead. */
export const useDaysLeft = () => {
  const t = useT()
  const locale = useLocale()
  const { plural } = useFormat()
  return (project: Project): string | null => {
    const days = daysUntil(project.deadline)
    const state = projectState(project)
    if (days === null || days < 0 || (state !== 'open' && state !== 'urgent')) return null
    if (days === 0) return t(M.endsToday)
    if (locale === 'ar') return plural(days, AR_DAYS_LEFT)
    return days === 1 ? t(M.oneDayLeft) : t(M.daysLeft, { count: days })
  }
}

// ── Progress ──────────────────────────────────────────────────────────

export const ProgressBar = ({ percent, label, className }: { percent: number; label: string; className?: string }) => {
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <div
      className={clsx('h-2.5 w-full overflow-hidden rounded-full bg-gray-100', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
    >
      <div className="h-full rounded-full bg-accent-600" style={{ width: `${clamped}%` }} />
    </div>
  )
}

/**
 * Raised of goal, the bar, and what is still needed. Zero figures are left out:
 * no "$0 raised", no "$0.00 still needed".
 */
export const FundingProgress = ({ project, size = 'md' }: { project: Project; size?: 'md' | 'lg' }) => {
  const t = useT()
  const { money } = useFormat()
  const daysLeft = useDaysLeft()
  const amount = (value: number) => money(Math.round(value * 100))
  const percent = wholePercent(project)
  const goalMet = percent >= 100
  const left = daysLeft(project)

  if (!project.goal_amount || project.goal_amount <= 0) return null

  return (
    <div>
      {project.spent_amount > 0 ? (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="text-gray-600">
            <span className={clsx('font-semibold text-gray-900', size === 'lg' ? 'text-3xl font-heading' : 'text-lg')}>
              {t(M.raised, { amount: amount(project.spent_amount) })}
            </span>{' '}
            <span className={size === 'lg' ? 'text-base' : 'text-sm'}>{t(M.ofGoal, { goal: amount(project.goal_amount) })}</span>
          </p>
          <span className="text-sm font-semibold text-accent-800">{t(M.percentFunded, { percent })}</span>
        </div>
      ) : (
        <p className={clsx('font-semibold text-gray-900', size === 'lg' ? 'text-2xl font-heading' : 'text-lg')}>
          {t(M.goal, { goal: amount(project.goal_amount) })}
        </p>
      )}
      {project.spent_amount > 0 && (
        <ProgressBar
          className="mt-2.5"
          percent={percent}
          label={t(M.progressLabel, { title: tidyTitle(project.title), percent })}
        />
      )}
      {(goalMet || project.remaining_amount > 0 || left) && (
        <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-700">
          {goalMet ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-accent-800">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {t(M.goalReached)}
            </span>
          ) : project.remaining_amount > 0 && project.spent_amount > 0 ? (
            <span className="font-medium">{t(M.stillNeeded, { amount: amount(project.remaining_amount) })}</span>
          ) : null}
          {left && (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-gray-500" aria-hidden="true" /> {left}
            </span>
          )}
        </p>
      )}
    </div>
  )
}

// ── Single project card ─────────────────────────────────────────────
export const ProjectCard = ({ project, media, layout = 'grid' }: {
  project: Project
  media?: ProjectMedia
  /** `wide` puts the photo beside the text on tablets and up (a lone open appeal). */
  layout?: 'grid' | 'wide'
}) => {
  const t = useT()
  const { date } = useFormat()
  const state = projectState(project)
  const withMedia = !!media && media.photos + media.videos > 0
  const withReport = !!media?.has_impact_report
  // The page is worth opening for its photos and videos, or for its report.
  const linked = withMedia || withReport
  const cta = withMedia ? t(COMPLETED_MESSAGES.seePhotos) : t(IMPACT_BADGE_MESSAGES.readReport)
  const image = project.image_url || (media?.cover_url ? getStaticFileUrl(`${media.cover_url}?w=800`) : null)
  const title = tidyTitle(project.title)
  const summary = repairText(project.short_description)
  const category = repairText(project.category)
  const wide = layout === 'wide'

  return (
    <div className={clsx('card-media group relative flex flex-col', wide && 'md:flex-row')}>
      {/* Photo */}
      <div className={clsx('relative aspect-[4/3] overflow-hidden bg-sand-100', wide && 'bg-primary-950 md:aspect-auto md:w-1/2 md:min-h-[24rem]')}>
        {image && wide ? (
          // Wide: the whole image (appeal posters carry text), over a blurred copy of itself.
          <>
            <img src={image} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl" />
            <img src={image} alt={title} className="relative h-full w-full object-contain" loading="lazy" />
          </>
        ) : image ? (
          <img src={image} alt={title} className="photo-zoom h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center" aria-hidden="true">
            <HeartHandshake className="h-12 w-12 text-sand-300" />
          </div>
        )}
        <span className="absolute top-3 start-3"><ProjectStatusBadge project={project} className="shadow-sm" /></span>
        {withMedia && <MediaCounts photos={media.photos} videos={media.videos} />}
      </div>

      {/* Text */}
      <div className={clsx('card-body', wide && 'md:w-1/2 md:p-8')}>
        {category && <p className="mb-1.5 truncate text-sm font-medium text-gray-600 rtl:text-right" dir="auto">{category}</p>}
        <h3 className={clsx('card-title leading-snug line-clamp-2 rtl:text-right', wide ? 'text-2xl' : 'text-xl')} dir="auto">
          {linked && media ? (
            <Link to={media.page} className={`hover:text-primary-700 ${STRETCHED_LINK}`}>{title}</Link>
          ) : title}
        </h3>
        {withReport && <p className="mt-2"><ImpactReportBadge /></p>}
        {summary && (
          <p className={clsx('mt-2 text-gray-600 rtl:text-right', wide ? 'line-clamp-3' : 'line-clamp-1')} dir="auto">{summary}</p>
        )}

        <div className="mt-5">
          {state === 'upcoming' ? (
            <p className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-800">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              {project.starts_at ? t(M.opensOn, { date: date(project.starts_at, 'long') }) : t(M.opensSoon)}
            </p>
          ) : (
            <FundingProgress project={project} />
          )}
        </div>

        <div className="relative z-10 mt-auto pt-6">
          {state === 'open' || state === 'urgent' ? (
            <>
              <Link to={donateHrefFor(project)} className={clsx('btn-primary', !wide && 'w-full')}>{t(M.donate)}</Link>
              {linked && (
                <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700" aria-hidden="true">
                  {cta} <ArrowRight className="h-4 w-4" />
                </p>
              )}
            </>
          ) : linked ? (
            // The title link (stretched over the card) is the real link.
            <p className="inline-flex items-center gap-1.5 font-semibold text-primary-700" aria-hidden="true">
              {cta} <ArrowRight className="h-4 w-4" />
            </p>
          ) : state === 'upcoming' ? (
            // Nothing to give to here yet, so the one action is the general fund.
            <Link to="/donate" className="btn-secondary w-full">{t(M.giveNow)}</Link>
          ) : state === 'closed' ? (
            <p className="text-sm text-gray-600">{t(M.noLongerOpen)}</p>
          ) : null /* funded or completed: the badge and "Goal reached" already say it */}
        </div>
      </div>
    </div>
  )
}
