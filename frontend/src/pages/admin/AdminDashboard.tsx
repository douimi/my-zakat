/**
 * The admin landing page: what needs someone first, the figures after.
 *
 * Every count comes from an endpoint the console already uses (the proposals
 * list and its unread count, the media workspaces, the sponsorship overview,
 * the dashboard stats). Each source loads on its own: one that fails leaves
 * its row without a number and says so, rather than showing a made-up zero.
 */
import type { ReactNode } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import api, { adminAPI } from '../../utils/api'
import { mediaLibraryApi } from '../../utils/mediaLibraryApi'
import { sponsorshipAdmin } from '../../utils/sponsorshipApi'
import {
  BarChart3, Users, Heart, Calendar, LayoutDashboard, ChevronRight, FolderKanban, MessageSquare, Star, BookOpen,
  ClipboardCheck, Banknote, Film, HelpingHand, CheckCircle2,
  type LucideIcon,
} from 'lucide-react'
import { clsx } from 'clsx'
import { PageHeader, LoadingBlock, ErrorState } from '../../components/admin'
import { PARTNER_PROJECTS } from '../../utils/projectCodes'

const StatLink = ({ to, icon: Icon, label, value, hint }: {
  to: string; icon: LucideIcon; label: string; value: ReactNode; hint?: string
}) => (
  <Link to={to} className="card flex items-center gap-4 hover:border-primary-200 hover:shadow-md transition-shadow">
    <Icon className="w-7 h-7 text-primary-600 shrink-0" aria-hidden="true" />
    <div className="min-w-0">
      <p className="text-sm font-medium text-gray-600">{label}</p>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </div>
  </Link>
)

/** One line of the to-do list. `count` undefined means "could not be counted". */
const TodoRow = ({ to, icon: Icon, label, count, hint, loading }: {
  to: string; icon: LucideIcon; label: string; count?: number; hint?: string; loading?: boolean
}) => {
  const waiting = (count ?? 0) > 0
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 px-4 py-3 min-h-[44px] hover:bg-gray-50">
        <Icon className={clsx('w-5 h-5 shrink-0', waiting ? 'text-amber-600' : 'text-gray-400')} aria-hidden="true" />
        <span className="flex-1 min-w-0">
          <span className={clsx('block text-sm', waiting ? 'font-semibold text-gray-900' : 'font-medium text-gray-600')}>{label}</span>
          {hint && <span className="block text-xs text-gray-500">{hint}</span>}
        </span>
        {loading ? (
          <span className="text-xs text-gray-400">…</span>
        ) : count === undefined ? (
          <span className="text-xs text-gray-400" title="This count could not be loaded">n/a</span>
        ) : (
          <span className={waiting ? 'badge-warning' : 'badge-neutral'}>{count}</span>
        )}
        <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" aria-hidden="true" />
      </Link>
    </li>
  )
}

/** How many partner projects sit in each status that asks something of the team. */
const PROPOSAL_STATUSES = ['submitted', 'under_review', 'approved', 'report_submitted'] as const
type ProposalCounts = Record<(typeof PROPOSAL_STATUSES)[number], number> & { unread: number }

const fetchProposalCounts = async (): Promise<ProposalCounts> => {
  // limit=1: only `total` is read, so the rows themselves are not worth sending.
  const [totals, unread] = await Promise.all([
    Promise.all(PROPOSAL_STATUSES.map((s) =>
      api.get('/api/project-proposals/', { params: { status_filter: s, limit: 1 } }).then((r) => Number(r.data.total) || 0))),
    api.get('/api/project-proposals/unread-count').then((r) => Number(r.data.count) || 0),
  ])
  const counts = Object.fromEntries(PROPOSAL_STATUSES.map((s, i) => [s, totals[i]])) as Record<(typeof PROPOSAL_STATUSES)[number], number>
  return { ...counts, unread }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const AdminDashboard = () => {
  const { data: stats, isLoading, isError, refetch } = useQuery('admin-dashboard', adminAPI.getDashboardStats)
  const quiet = { retry: false, refetchOnWindowFocus: false }
  const proposals = useQuery('admin-dashboard-proposals', fetchProposalCounts, quiet)
  const media = useQuery('admin-dashboard-media', () => mediaLibraryApi.workspaces(), quiet)
  const sponsorship = useQuery('admin-dashboard-sponsorship', sponsorshipAdmin.overview, quiet)

  const p = proposals.data
  const toDecide = p ? p.submitted + p.under_review : undefined
  const mediaWaiting = media.data ? media.data.workspaces.reduce((n, w) => n + w.submitted_count, 0) : undefined
  const pipeline = sponsorship.data?.pipeline
  const casesToReview = pipeline
    ? pipeline.family.submitted + pipeline.family.under_review + pipeline.orphan.submitted + pipeline.orphan.under_review
    : undefined
  const sponsorshipUnread = sponsorship.data?.unread ?? 0

  const counts = [toDecide, p?.approved, p?.report_submitted, mediaWaiting, casesToReview,
    stats?.contacts.pending, stats?.content.pending_testimonials]
  const allLoaded = !proposals.isLoading && !media.isLoading && !sponsorship.isLoading && !!stats
  const allClear = allLoaded && counts.every((c) => c === 0)

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" icon={LayoutDashboard}
        description="What is waiting on the team first, then the figures." />

      <section className="bg-white rounded-lg border border-gray-200 overflow-hidden" aria-labelledby="needs-attention">
        <div className="px-4 py-3 border-b border-gray-200">
          <h2 id="needs-attention" className="text-base font-semibold text-gray-900">Needs your attention</h2>
          <p className="text-xs text-gray-500">Open a line to go straight to its list.</p>
        </div>
        {allClear && (
          <p className="flex items-center gap-2 px-4 py-3 text-sm text-gray-700 bg-gray-50 border-b border-gray-100">
            <CheckCircle2 className="w-4 h-4 text-accent-600" aria-hidden="true" /> Nothing is waiting on the team right now.
          </p>
        )}
        <ul className="divide-y divide-gray-100">
          <TodoRow to="/admin/project-proposals" icon={FolderKanban}
            label={`${PARTNER_PROJECTS} awaiting a decision`}
            loading={proposals.isLoading} count={toDecide}
            hint={p && p.unread > 0
              ? `${plural(p.unread, 'application or report', 'applications or reports')} not opened yet`
              : 'Applications to approve, send back for changes, or decline'} />
          <TodoRow to="/admin/project-proposals?status=approved" icon={Banknote}
            label="Partner projects approved, funds not released yet"
            loading={proposals.isLoading} count={p?.approved}
            hint="Prepare the funding agreement, then mark the project funded" />
          <TodoRow to="/admin/project-proposals?status=report_submitted" icon={ClipboardCheck}
            label="Completion reports to check"
            loading={proposals.isLoading} count={p?.report_submitted}
            hint="Accept the report to close the project, or send it back" />
          <TodoRow to="/admin/media/all?tab=review" icon={Film}
            label="Photos and videos waiting for review"
            loading={media.isLoading} count={mediaWaiting}
            hint="Sent by staff and field teams; publish or reject them" />
          <TodoRow to="/admin/sponsorship" icon={HelpingHand}
            label="Sponsorship cases to review"
            loading={sponsorship.isLoading} count={casesToReview}
            hint={sponsorshipUnread > 0
              ? `${plural(sponsorshipUnread, 'case')} with new activity from the applicant`
              : 'Families and orphans asking to be sponsored'} />
          <TodoRow to="/admin/contacts?status=pending" icon={MessageSquare} label="Contact messages to answer"
            loading={isLoading} count={stats?.contacts.pending} />
          <TodoRow to="/admin/testimonials" icon={Star} label="Testimonials to approve"
            loading={isLoading} count={stats?.content.pending_testimonials} />
        </ul>
      </section>

      {isLoading && <LoadingBlock label="Loading the figures…" />}
      {isError && <ErrorState message="Could not load the dashboard figures." onRetry={() => refetch()} />}

      {stats && (
        <section aria-labelledby="figures" className="space-y-3">
          <h2 id="figures" className="text-base font-semibold text-gray-900">Figures</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <StatLink to="/admin/donations" icon={Heart} label="Total donations"
              value={`$${stats.donations.total_amount.toLocaleString()}`} />
            <StatLink to="/admin/donations" icon={Users} label="Donors" value={stats.donations.total_donors} />
            <StatLink to="/admin/stories" icon={BookOpen} label="Stories live"
              value={stats.content.active_stories} hint={`of ${stats.content.stories}`} />
            <StatLink to="/admin/events" icon={Calendar} label="Events" value={stats.content.events} />
            <StatLink to="/admin/volunteers" icon={BarChart3} label="Volunteers" value={stats.volunteers.total} />
          </div>
        </section>
      )}
    </div>
  )
}

export default AdminDashboard
