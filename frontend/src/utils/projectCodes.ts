/**
 * The two kinds of project staff handle, and the codes that name them.
 *
 * - Partner projects (code P-0007): a partner association asks MyZakat to fund
 *   its work, signs an agreement, delivers and reports. In the code and the API
 *   these are "project proposals" (`/api/project-proposals`, proposal id 7).
 * - Donation appeals (code A-0003): a public page where donors give toward a
 *   goal. In the code and the API, "fundraising projects" (id 3).
 *
 * The same codes name the Google Drive folders ("1. Partner projects/P-0007 …",
 * "2. Donation appeals/A-0003 …"), so staff can match a row here to a folder
 * there. The admin API may send the code itself (`code`); when it does not, it
 * is computed from the id, so the two always agree.
 */
import type { ProjectFolder } from './mediaLibraryApi'

export const PARTNER_PROJECTS = 'Partner projects'
export const DONATION_APPEALS = 'Donation appeals'

const pad = (id: number) => String(id).padStart(4, '0')

/** "P-0007" for proposal 7. A code sent by the server wins. */
export const partnerProjectCode = (id: number, code?: string | null): string => code || `P-${pad(id)}`

/** "A-0003" for fundraising project 3. A code sent by the server wins. */
export const donationAppealCode = (id: number, code?: string | null): string => code || `A-${pad(id)}`

/** Whether a media folder is a donation appeal ("f3") rather than a partner project ("7"). */
export const isAppealFolder = (folder: ProjectFolder): boolean =>
  folder.kind === 'fundraising'
  || (folder.kind == null && typeof folder.folder_id === 'string' && folder.folder_id.startsWith('f'))

/** A media folder's code, or null for Unassigned. */
export const folderCode = (folder: ProjectFolder): string | null => {
  if (folder.code) return folder.code
  if (isAppealFolder(folder)) {
    const id = folder.fundraising_project_id ?? Number(String(folder.folder_id).slice(1))
    return Number.isFinite(id) && id > 0 ? donationAppealCode(id) : null
  }
  const id = folder.project_id ?? (folder.folder_id ? Number(folder.folder_id) : NaN)
  return Number.isFinite(id) && id > 0 ? partnerProjectCode(id) : null
}

/** "P-0007 · Water well", for pickers that hold plain text (a <select>). */
export const folderLabel = (folder: ProjectFolder): string => {
  const code = folderCode(folder)
  return code ? `${code} · ${folder.name}` : folder.name
}

/**
 * Whether a search box entry names this code. Forgiving, because people type
 * what they remember: "P-0007", "p7", "P 7", "0007" and "7" all find P-0007,
 * and "A3" finds A-0003 but not P-0003.
 */
export const matchesCode = (query: string, code: string): boolean => {
  const q = query.trim().toUpperCase().replace(/[\s#-]/g, '')
  const m = /^([A-Z])?0*(\d+)$/.exec(q)
  const c = /^([A-Z])-?0*(\d+)$/.exec(code.toUpperCase())
  if (!m || !c) return false
  return (!m[1] || m[1] === c[1]) && m[2] === c[2]
}
