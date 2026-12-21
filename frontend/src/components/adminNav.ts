import {
  LayoutDashboard,
  Users,
  Heart,
  Calendar,
  BookOpen,
  MessageSquare,
  Star,
  CreditCard,
  Settings,
  Image as ImageIcon,
  UserCog,
  UserPlus,
  Film,
  AlertCircle,
  TrendingUp,
  Trash2,
  FolderOpen,
  Layers,
  Newspaper,
  Megaphone,
  Mail,
  Inbox,
  ShieldOff,
  Send,
  FileText,
  Filter,
  Rocket,
  HeartHandshake,
  FolderKanban,
  HelpingHand,
  PieChart,
  Briefcase,
  Target,
  Home,
  Baby,
  FolderInput,
  type LucideIcon,
} from 'lucide-react'
import type { Role } from '../store/authStore'

// ─────────────────────────────────────────────────────────────────────
// Navigation structure
// ─────────────────────────────────────────────────────────────────────

export type NavLink = {
  kind: 'link'
  name: string
  href: string
  icon: LucideIcon
  /** One plain line under the name, for the entries newcomers mix up. */
  hint?: string
}

export type NavGroup = {
  kind: 'group'
  id: string
  label: string
  icon: LucideIcon
  items: NavLink[]
}

export type NavEntry = NavLink | NavGroup

/** Groups open on a first visit (nothing saved yet): Projects, so the partner
 *  projects badge is on screen from the start. */
export const DEFAULT_EXPANDED: readonly string[] = ['projects']

export const NAV: readonly NavEntry[] = [
  { kind: 'link', name: 'Dashboard', href: '/admin', icon: LayoutDashboard },

  // The two kinds of project, side by side so nobody confuses them. Same names
  // and codes as the Drive folders: 1. Partner projects (P-0007), 2. Donation
  // appeals (A-0003). See utils/projectCodes.ts.
  {
    kind: 'group',
    id: 'projects',
    label: 'Projects',
    icon: Briefcase,
    items: [
      // The main review workflow; carries the unread badge (AdminLayout).
      {
        kind: 'link', name: 'Partner projects', href: '/admin/project-proposals', icon: FolderKanban,
        hint: 'Partners asking us to fund their work',
      },
      {
        kind: 'link', name: 'Donation appeals', href: '/admin/fundraising-projects', icon: Target,
        hint: 'Public pages with a goal donors give to',
      },
      // Admin only (not in ROLE_ALLOWED): files folders made by hand in the
      // Drive's root under a project (routers/drive_filing.py).
      {
        kind: 'link', name: 'Drive folders to file', href: '/admin/drive-folders', icon: FolderInput,
        hint: 'Folders made by hand in Google Drive',
      },
    ],
  },

  // The other review workflow: families and orphans asking to be sponsored.
  {
    kind: 'group',
    id: 'sponsorship',
    label: 'Sponsorship',
    icon: HelpingHand,
    items: [
      { kind: 'link', name: 'Overview', href: '/admin/sponsorship', icon: PieChart },
      { kind: 'link', name: 'Families', href: '/admin/sponsorship/families', icon: Home },
      { kind: 'link', name: 'Orphans', href: '/admin/sponsorship/orphans', icon: Baby },
      { kind: 'link', name: 'Sponsors', href: '/admin/sponsorship/sponsors', icon: HeartHandshake },
      // Admin only (not in ROLE_ALLOWED.manager): it moves money.
      { kind: 'link', name: 'Monthly transfers', href: '/admin/sponsorship/transfers', icon: Send },
    ],
  },

  // The organisation's mailboxes, read and answered in one place. Admin only
  // (not in ROLE_ALLOWED): donors' and partners' correspondence lives here.
  { kind: 'link', name: 'Mail', href: '/admin/mail', icon: Inbox },

  {
    kind: 'group',
    id: 'donations',
    label: 'Donations',
    icon: Heart,
    items: [
      { kind: 'link', name: 'All donations', href: '/admin/donations', icon: Heart },
      { kind: 'link', name: 'Subscriptions', href: '/admin/subscriptions', icon: CreditCard },
    ],
  },

  {
    kind: 'group',
    id: 'people',
    // Label pinned by e2e (/^people$/i).
    label: 'People',
    icon: Users,
    items: [
      { kind: 'link', name: 'Users', href: '/admin/users', icon: UserCog },
      { kind: 'link', name: 'Contacts', href: '/admin/contacts', icon: MessageSquare },
      { kind: 'link', name: 'Volunteers', href: '/admin/volunteers', icon: UserPlus },
    ],
  },

  // Everything else the public reads. Id kept as 'content' so the open/closed
  // state people already saved survives the rename.
  {
    kind: 'group',
    id: 'content',
    label: 'Website',
    icon: Newspaper,
    items: [
      {
        kind: 'link', name: 'Urgent needs', href: '/admin/urgent-needs', icon: AlertCircle,
        hint: 'Emergency pages, no goal or progress bar',
      },
      {
        kind: 'link', name: 'Programs', href: '/admin/programs', icon: TrendingUp,
        hint: 'Ongoing causes on the Programs page',
      },
      { kind: 'link', name: 'Program categories', href: '/admin/program-categories', icon: Layers },
      { kind: 'link', name: 'Stories', href: '/admin/stories', icon: BookOpen },
      { kind: 'link', name: 'Events', href: '/admin/events', icon: Calendar },
      { kind: 'link', name: 'Testimonials', href: '/admin/testimonials', icon: Star },
      { kind: 'link', name: 'Slideshow', href: '/admin/slideshow', icon: ImageIcon },
      { kind: 'link', name: 'Homepage popups', href: '/admin/campaigns', icon: Megaphone },
    ],
  },

  {
    kind: 'group',
    id: 'media',
    label: 'Media',
    icon: Film,
    items: [
      { kind: 'link', name: 'My workspace', href: '/admin/media', icon: FolderOpen },
      { kind: 'link', name: 'All media', href: '/admin/media/all', icon: Layers },
      { kind: 'link', name: 'Gallery', href: '/admin/gallery', icon: Film },
      { kind: 'link', name: 'Cleanup', href: '/admin/cleanup', icon: Trash2 },
    ],
  },

  {
    kind: 'group',
    id: 'marketing',
    label: 'Marketing',
    icon: Send,
    items: [
      { kind: 'link', name: 'Email campaigns', href: '/admin/marketing-campaigns', icon: Rocket },
      { kind: 'link', name: 'Templates', href: '/admin/email-templates', icon: FileText },
      { kind: 'link', name: 'Audiences', href: '/admin/audiences', icon: Filter },
      { kind: 'link', name: 'Email log', href: '/admin/email-log', icon: Mail },
      { kind: 'link', name: 'Suppressions', href: '/admin/suppressions', icon: ShieldOff },
    ],
  },

  { kind: 'link', name: 'Settings', href: '/admin/settings', icon: Settings },
]

// Items each non-admin role is allowed to access. Admins see everything, so
// they have no entry here (the early return in filterNavForRole makes one
// dead). `user` is listed explicitly, even though the `?? new Set()`
// fallback would cover it too, to document that donors deliberately get no
// admin nav items.
export const ROLE_ALLOWED: Partial<Record<Role, ReadonlySet<string>>> = {
  manager: new Set([
    '/admin/contacts',
    '/admin/volunteers',
    '/admin/stories',
    '/admin/project-proposals',
    // Managers review sponsorship cases; money-moving actions inside are admin-only server-side.
    '/admin/sponsorship',
    '/admin/sponsorship/families',
    '/admin/sponsorship/orphans',
    '/admin/sponsorship/sponsors',
    '/admin/media',
    '/admin/media/all',
  ]),
  field_staff: new Set(['/admin/media']),
  user: new Set<string>(),
}

// ─────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────

export function filterNavForRole(nav: readonly NavEntry[], role: Role): readonly NavEntry[] {
  if (role === 'admin') return nav
  const allowed = ROLE_ALLOWED[role] ?? new Set<string>()
  return nav
    .map((entry) => {
      if (entry.kind === 'link') {
        return allowed.has(entry.href) ? entry : null
      }
      const items = entry.items.filter((i) => allowed.has(i.href))
      return items.length > 0 ? { ...entry, items } : null
    })
    .filter((e): e is NavEntry => e !== null)
}
