/**
 * A fundraising project's card, shared by the homepage "Our projects" section
 * (OurProjectsSection) and the /projects catalog:
 *   - Image (its own, else its first published field photo, else a placeholder)
 *   - At most two badges: category + one status (completed / urgent / fully funded / past / featured)
 *   - Title + short description
 *   - "{n}% funded" + progress bar with milestone marks (25/50/75%)
 *   - One stats row: Goal · Raised · Still needed
 *   - Optional deadline countdown
 *   - Donate CTA that pre-fills the Donate form with amount + purpose (open projects only)
 *
 * When the project has published photos or videos, the card also opens the
 * project's page (/projects/<slug>), where they are; the Donate button stays
 * a separate link above it.
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Clock, HeartHandshake, CheckCircle2 } from 'lucide-react'
import { getStaticFileUrl } from '../utils/api'
import { COMPLETED_MESSAGES, MediaCounts } from './CompletedProjectCard'
import { defineMessages, useDir, useFormat, useLocale, useT, type Dir } from '../i18n'

const M = defineMessages({
  pastProject: { en: 'Past project', ar: 'مشروع سابق' },
  fullyFunded: { en: 'Fully funded', ar: 'اكتمل تمويله' },
  urgent: { en: 'Urgent', ar: 'عاجل' },
  featured: { en: 'Featured', ar: 'مميّز' },
  percentFunded: { en: '{percent}% funded', ar: 'تم تمويل {percent}%' },
  progressLabel: { en: '{title}: {percent}% funded', ar: '{title}: تم تمويل {percent}%' },
  goal: { en: 'Goal', ar: 'الهدف' },
  raised: { en: 'Raised', ar: 'ما جُمع' },
  stillNeeded: { en: 'Still needed', ar: 'المتبقي' },
  endsToday: { en: 'Ends today', ar: 'ينتهي اليوم' },
  oneDayLeft: { en: '1 day left', ar: 'بقي يوم واحد' },
  daysLeft: { en: '{count} days left', ar: 'بقي {count} يوم' },
  closed: { en: 'No longer taking donations.', ar: 'لم يعد يستقبل التبرعات.' },
  fundedThanks: { en: 'Fully funded. Thank you!', ar: 'اكتمل التمويل، جزى الله المتبرعين خيرًا!' },
  donate: { en: 'Donate to this project', ar: 'تبرّع لهذا المشروع' },
  comingSoon: { en: 'Coming soon', ar: 'قريبًا' },
  opensOn: { en: 'Opens for donations on {date}', ar: 'يُفتح للتبرع بتاريخ {date}' },
  opensSoon: { en: 'Opens for donations soon', ar: 'يُفتح للتبرع قريبًا' },
  giveNow: { en: 'Give where the need is greatest', ar: 'تبرّع حيث تشتد الحاجة' },
})

/** Arabic needs all six CLDR plural forms for a day count; 0 is "Ends today" above. */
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
}

// Card title link whose ::after covers the whole card, so the card opens the
// project's page with a single link; the Donate button sits above it (z-10).
const STRETCHED_LINK = 'after:absolute after:inset-0 after:content-[""] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary-600 focus-visible:after:rounded-xl'

// ── Helpers ──────────────────────────────────────────────────────────
const formatMoney = (amount: number, currency = 'USD', tag = 'en-US') => {
  try {
    return new Intl.NumberFormat(tag, {
      style: 'currency', currency, maximumFractionDigits: amount < 100 ? 2 : 0,
    }).format(amount)
  } catch {
    return `$${amount.toLocaleString()}`
  }
}

const daysUntil = (iso: string | null): number | null => {
  if (!iso) return null
  const d = new Date(iso).getTime()
  if (isNaN(d)) return null
  const now = Date.now()
  return Math.ceil((d - now) / (1000 * 60 * 60 * 24))
}

/** Announced, not yet taking donations. */
export const isProjectUpcoming = (p: Project) => p.is_active !== false && p.status === 'upcoming'

/** Still taking donations: active, not marked completed or upcoming, and under 100%. */
export const isProjectOpen = (p: Project) =>
  p.is_active !== false && p.status !== 'completed' && p.status !== 'upcoming' && p.progress_percent < 100

/** Upcoming projects soonest first; those with no date yet go last. */
export const byOpeningDate = (a: Project, b: Project) =>
  (a.starts_at ? Date.parse(a.starts_at) : Infinity) - (b.starts_at ? Date.parse(b.starts_at) : Infinity)

// ── Progress bar with milestone ticks ────────────────────────────────
const ProgressBar = ({ percent, animate, label, dir = 'ltr' }: { percent: number; animate: boolean; label: string; dir?: Dir }) => {
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <div
      className="relative"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
    >
      <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
        <div
          className={`h-full rounded-full bg-accent-500 transition-all ease-out ${animate ? 'duration-[1400ms]' : 'duration-0'}`}
          style={{ width: `${animate ? clamped : 0}%` }}
        />
      </div>
      {/* Milestone ticks — 25 / 50 / 75 % */}
      <div className="absolute inset-y-0 start-0 w-full pointer-events-none" aria-hidden="true">
        {[25, 50, 75].map((tick) => (
          <div
            key={tick}
            className={`absolute top-0 h-2.5 w-px ${clamped >= tick ? 'bg-white/70' : 'bg-gray-300'}`}
            style={dir === 'rtl' ? { right: `${tick}%` } : { left: `${tick}%` }}
          />
        ))}
      </div>
    </div>
  )
}

// ── Single project card ─────────────────────────────────────────────
export const ProjectCard = ({ project, media }: { project: Project; media?: ProjectMedia }) => {
  const [animate, setAnimate] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const t = useT()
  const locale = useLocale()
  const dir = useDir()
  const { plural, tag, date } = useFormat()

  // Trigger the progress-bar animation when the card scrolls into view.
  useEffect(() => {
    if (!ref.current) return
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => { if (e.isIntersecting) { setAnimate(true); io.disconnect() } })
      },
      { threshold: 0.25 },
    )
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])

  const days = daysUntil(project.deadline)
  const isArchived = project.is_active === false
  const isUpcoming = !isArchived && project.status === 'upcoming'
  const isDone = project.status === 'completed'
  const isCompleted = !isUpcoming && (project.progress_percent >= 100 || isDone)
  const withMedia = !!media && media.photos + media.videos > 0
  const image = project.image_url || (media?.cover_url ? getStaticFileUrl(`${media.cover_url}?w=800`) : null)
  const isUrgent = !isArchived && !isCompleted && !isUpcoming && (
    (project.progress_percent >= 75 && project.progress_percent < 100)
    || (days !== null && days >= 0 && days <= 14)
  )

  // One status badge at most (with the category, two badges in total).
  const status = isDone
    ? { label: t(COMPLETED_MESSAGES.completed), className: 'badge-success' }
    : isArchived
    ? { label: t(M.pastProject), className: 'badge-neutral' }
    : isUpcoming
      ? { label: t(M.comingSoon), className: 'badge-primary' }
    : isCompleted
      ? { label: t(M.fullyFunded), className: 'badge-success' }
      : isUrgent
        ? { label: t(M.urgent), className: 'badge-danger' }
        : project.is_featured
          ? { label: t(M.featured), className: 'badge-primary' }
          : null

  // Build the Donate link — pre-fill amount + purpose so the form is one click away.
  const donationAmount = project.suggested_donation
    || Math.min(project.remaining_amount, 50) // sensible default: whatever's smaller
    || project.remaining_amount
  const donateHref = `/donate?amount=${Math.max(1, Math.round(donationAmount))}&project=${encodeURIComponent(project.slug)}`

  return (
    <div ref={ref} className="card-media group relative">
      {/* Image */}
      <div className="relative h-44 sm:h-48 overflow-hidden bg-gray-100">
        {image ? (
          <img
            src={image}
            alt={project.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center" aria-hidden="true">
            <HeartHandshake className="w-12 h-12 text-gray-300" />
          </div>
        )}

        {(project.category || status) && (
          <div className="absolute top-3 start-3 end-3 flex flex-wrap gap-2">
            {project.category && (
              <span className="badge bg-white/95 text-gray-800 shadow-sm">{project.category}</span>
            )}
            {status && <span className={`${status.className} shadow-sm`}>{status.label}</span>}
          </div>
        )}
        {withMedia && <MediaCounts photos={media.photos} videos={media.videos} />}
      </div>

      {/* Body */}
      <div className="card-body">
        <h3 className="card-title mb-1.5 line-clamp-2">
          {withMedia ? (
            <Link to={media.page} className={`hover:text-primary-700 ${STRETCHED_LINK}`}>{project.title}</Link>
          ) : project.title}
        </h3>
        <p className="text-sm text-gray-600 mb-4 line-clamp-2">{project.short_description}</p>

        {isUpcoming ? (
          <>
            <p className="text-sm text-gray-700 mb-1">
              {t(M.goal)}: <span className="font-semibold text-gray-900">{formatMoney(project.goal_amount, project.currency, tag)}</span>
            </p>
            <p className="text-sm text-primary-700 mb-5 inline-flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
              {project.starts_at ? t(M.opensOn, { date: date(project.starts_at, 'long') }) : t(M.opensSoon)}
            </p>
          </>
        ) : (<>
        <p className="text-sm font-semibold text-gray-900 mb-2">{t(M.percentFunded, { percent: project.progress_percent })}</p>
        <ProgressBar
          percent={project.progress_percent}
          animate={animate}
          label={t(M.progressLabel, { title: project.title, percent: project.progress_percent })}
          dir={dir}
        />

        <dl className="grid grid-cols-3 gap-2 text-center mt-4 mb-5">
          <div>
            <dt className="text-xs text-gray-500">{t(M.goal)}</dt>
            <dd className="text-sm font-semibold text-gray-900">{formatMoney(project.goal_amount, project.currency, tag)}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">{t(M.raised)}</dt>
            <dd className="text-sm font-semibold text-gray-900">{formatMoney(project.spent_amount, project.currency, tag)}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">{t(M.stillNeeded)}</dt>
            <dd className="text-sm font-semibold text-gray-900">{formatMoney(project.remaining_amount, project.currency, tag)}</dd>
          </div>
        </dl>
        </>)}

        {days !== null && days >= 0 && !isCompleted && !isArchived && !isUpcoming && (
          <p className="text-xs text-gray-600 mb-3 inline-flex items-center gap-1.5">
            <Clock className={`w-3.5 h-3.5 ${days <= 7 ? 'text-red-600' : 'text-gray-500'}`} aria-hidden="true" />
            {days === 0
              ? t(M.endsToday)
              : locale === 'ar'
                ? plural(days, AR_DAYS_LEFT)
                : days === 1 ? t(M.oneDayLeft) : t(M.daysLeft, { count: days })}
          </p>
        )}

        {withMedia && (
          <p className="text-sm font-semibold text-primary-700 mb-3" aria-hidden="true">{t(COMPLETED_MESSAGES.seePhotos)} →</p>
        )}

        <div className="mt-auto relative z-10">
          {isArchived ? (
            <p className="text-sm text-gray-600">{t(M.closed)}</p>
          ) : isUpcoming ? (
            // Nothing to give to here yet, so the one action is the general fund.
            <Link to="/donate" className="btn-secondary w-full">{t(M.giveNow)}</Link>
          ) : isCompleted ? (
            <p className="text-sm font-medium text-green-800 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {t(M.fundedThanks)}
            </p>
          ) : (
            <Link to={donateHref} className="btn-primary w-full">
              {t(M.donate)}
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
