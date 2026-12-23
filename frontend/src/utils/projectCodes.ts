/**
 * The two kinds of project staff handle, and the one number that names them.
 *
 * - Partner projects: a partner association asks MyZakat to fund its work,
 *   signs an agreement, delivers and reports. In the code and the API these
 *   are "project proposals" (`/api/project-proposals`).
 * - Donation appeals: a public page where donors give toward a goal. In the
 *   code and the API, "fundraising projects".
 *
 * Every project, of either kind, has one project number from one shared
 * sequence: P1, P2, P3… (the owner's decision, 2026-12-23). The same code
 * starts its Google Drive folder's name ("1. Projects/P7 — …"), so staff can
 * match a row here to a folder there.
 *
 * The number is given by the server (a donation appeal when it is created, a
 * partner project when it is approved) and cannot be worked out from an id:
 * always use the `code` the API sends. It is null for an application not yet
 * approved, which has no number; show nothing then.
 */
import type { ProjectFolder } from './mediaLibraryApi'

export const PARTNER_PROJECTS = 'Partner projects'
export const DONATION_APPEALS = 'Donation appeals'

/** "P7 · Water well", or just the name when there is no code. */
export const withCode = (code: string | null | undefined, name: string): string =>
  code ? `${code} · ${name}` : name

/** Whether a media folder is a donation appeal ("f3") rather than a partner project ("7"). */
export const isAppealFolder = (folder: ProjectFolder): boolean =>
  folder.kind === 'fundraising'
  || (folder.kind == null && typeof folder.folder_id === 'string' && folder.folder_id.startsWith('f'))

/** A media folder's code, as the server sent it; null for Unassigned or no number. */
export const folderCode = (folder: ProjectFolder): string | null => folder.code || null

/** "P7 · Water well", for pickers that hold plain text (a <select>). */
export const folderLabel = (folder: ProjectFolder): string => withCode(folderCode(folder), folder.name)

/**
 * Whether a search box entry names this code. Forgiving, because people type
 * what they remember: "P7", "p7", "P 7", "#7" and "7" all find P7 (a bare
 * number is the project number, never a database id). An old-style "P-0007"
 * is read as 7 too. Nothing matches a missing code.
 */
export const matchesCode = (query: string, code: string | null | undefined): boolean => {
  if (!code) return false
  const q = query.trim().toUpperCase().replace(/[\s#-]/g, '')
  const m = /^P?0*(\d+)$/.exec(q)
  const c = /^P-?0*(\d+)$/.exec(code.toUpperCase())
  if (!m || !c) return false
  return m[1] === c[1]
}
