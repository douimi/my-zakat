import { clsx } from 'clsx'
import { Folder, FolderOpen, Inbox } from 'lucide-react'
import type { ProjectFolder } from '../../utils/mediaLibraryApi'
import { folderIdOf } from '../../utils/mediaFolders'
import { DONATION_APPEALS, PARTNER_PROJECTS, folderCode, isAppealFolder } from '../../utils/projectCodes'

/** A folder id ("7", "f3"), 'unassigned', or null for everything. */
export type FolderSelection = string | 'unassigned' | null

interface ProjectFolderListProps {
  folders: ProjectFolder[]
  /** null is "everything", not Unassigned — Unassigned is its own folder. */
  selected: FolderSelection
  onSelect: (value: FolderSelection) => void
  allLabel?: string
}

function summary(folder: ProjectFolder): string {
  if (folder.asset_count === 0) return 'Empty'
  const parts: string[] = []
  if (folder.image_count) parts.push(`${folder.image_count} photo${folder.image_count === 1 ? '' : 's'}`)
  if (folder.video_count) parts.push(`${folder.video_count} video${folder.video_count === 1 ? '' : 's'}`)
  if (folder.submitted_count) parts.push(`${folder.submitted_count} in review`)
  return parts.join(' · ')
}

const chip = (active: boolean) => clsx(
  'shrink-0 max-w-[16rem] md:max-w-none md:w-full text-left px-3 py-2 rounded-lg text-sm flex gap-2 border md:border-0',
  active ? 'bg-primary-50 text-primary-800 font-medium border-primary-200' : 'border-gray-200 hover:bg-gray-50',
)

/**
 * The library browsed by project: Unassigned, then the partner projects, then
 * the donation appeals, under those two headings (the order of the Drive
 * folders: both kinds sit in 1. Projects, told apart by their codes). Each folder shows its
 * code first, "P-0007 · Water well", the name of its Drive folder too.
 */
const ProjectFolderList = ({
  folders, selected, onSelect, allLabel = 'Every project',
}: ProjectFolderListProps) => {
  const unassigned = folders.filter((f) => folderIdOf(f) === null)
  const partner = folders.filter((f) => folderIdOf(f) !== null && !isAppealFolder(f))
  const appeals = folders.filter((f) => folderIdOf(f) !== null && isAppealFolder(f))

  const renderFolder = (folder: ProjectFolder) => {
    const id = folderIdOf(folder)
    const value: FolderSelection = id ?? 'unassigned'
    const active = selected === value
    const Icon = id === null ? Inbox : active ? FolderOpen : Folder
    const code = folderCode(folder)
    return (
      <button key={String(value)} type="button" onClick={() => onSelect(value)} className={chip(active)}
        aria-current={active ? 'true' : undefined}>
        <Icon className="w-4 h-4 mt-0.5 shrink-0 text-gray-400" aria-hidden />
        <span className="min-w-0">
          {/* "P-0007 · Water well", wrapping to two lines rather than cutting
              the name: the column is narrow and names are long. */}
          <span className="block line-clamp-2 break-words" title={code ? `${code} · ${folder.name}` : folder.name}>
            {code && <><span className="font-mono text-[11px] font-semibold text-gray-500">{code}</span>{' · '}</>}
            <span>{folder.name}</span>
          </span>
          <span className="block text-xs text-gray-500 font-normal">{summary(folder)}</span>
        </span>
      </button>
    )
  }

  // Phones: a heading is a small label inside the scrolling row of chips.
  // From md up: a heading above its part of the vertical list.
  const heading = (label: string, count: number) => (
    <p className="shrink-0 self-center md:self-auto px-3 pt-2 md:pt-3 text-[11px] font-semibold uppercase tracking-wide text-gray-500 whitespace-nowrap">
      {label} <span className="font-normal">({count})</span>
    </p>
  )

  return (
    // Below md: one horizontally scrolling row of chips, so the grid keeps the
    // full width of a phone. From md up: the usual vertical folder list.
    <div className="flex gap-2 overflow-x-auto pb-1 md:block md:space-y-1 md:overflow-visible md:pb-0">
      <button type="button" onClick={() => onSelect(null)}
        aria-current={selected === null ? 'true' : undefined}
        className={clsx('shrink-0 md:w-full text-left px-3 py-2 rounded-lg text-sm border md:border-0 whitespace-nowrap md:whitespace-normal',
          selected === null ? 'bg-primary-50 text-primary-800 font-medium border-primary-200' : 'border-gray-200 hover:bg-gray-50')}>
        {allLabel}
      </button>
      {unassigned.map(renderFolder)}
      {partner.length === 0 && appeals.length === 0 && (
        <p className="shrink-0 px-3 py-2 text-xs text-gray-500">
          No project folders yet. One appears when a partner project is approved or a donation appeal is created.
        </p>
      )}
      {partner.length > 0 && heading(PARTNER_PROJECTS, partner.length)}
      {partner.map(renderFolder)}
      {appeals.length > 0 && heading(DONATION_APPEALS, appeals.length)}
      {appeals.map(renderFolder)}
    </div>
  )
}

export default ProjectFolderList
