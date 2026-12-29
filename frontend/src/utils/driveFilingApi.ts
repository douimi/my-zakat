/**
 * Drive folders to file: folders staff made by hand at the top of the Google
 * Drive, outside the project folders. Admin only. Backend: routers/drive_filing.py.
 */
import api, { getStaticFileUrl } from './api'

export interface UnfiledSample {
  file_id: string
  name: string | null
  kind: 'image' | 'video'
}

export interface UnfiledFolder {
  id: string
  name: string
  created_time: string | null
  modified_time: string | null
  web_view_link: string
  images: number
  videos: number
  /** Counting stopped at the cap: there are at least this many. */
  more: boolean
  samples: UnfiledSample[]
  /** Set when the folder could not be looked into just now. */
  error: string | null
}

/** A partner project (P-…) or donation appeal (A-…) a folder can go under. */
export interface FilingTarget {
  kind: 'proposal' | 'fundraising'
  id: number
  code: string
  name: string
  status: string
  /** Already has its own Drive folder: the folder can only be moved inside it. */
  has_folder: boolean
}

export interface RecentFiling {
  id: number
  folder_id: string
  folder_name: string
  action: 'attach' | 'merge' | 'create'
  code: string | null
  status: 'pending' | 'scanning' | 'done' | 'failed'
  publish: boolean
  images_queued: number
  videos_queued: number
  skipped: number
  error: string | null
  imports: { pending: number; processing: number; done: number; failed: number }
  created_at: string
}

export interface UnfiledListing {
  enabled: boolean
  folders: UnfiledFolder[]
  /** Files lying directly at the top of the Drive, not in any folder. */
  loose_files: number
  /** Folders beyond the ones counted in one go. */
  not_counted: number
  checked_at: string | null
  targets: FilingTarget[]
  recent: RecentFiling[]
}

export interface CreateProjectFields {
  title: string
  short_description: string
  location?: string | null
  completed_on?: string | null
  spent_usd?: number | null
}

export interface FileRequest {
  attach_to?: string
  merge?: boolean
  create?: CreateProjectFields
  publish?: boolean
}

export interface FilingOutcome {
  filing_id: number
  action: 'attach' | 'merge' | 'create'
  code: string
  kind: 'proposal' | 'fundraising'
  record_id: number
  title: string
  destination: string
  publish: boolean
  public_page: string
  images: number | null
  videos: number | null
  more: boolean
  /** One or two plain sentences saying what happens next. */
  message: string
}

/** One line of the Drive → site media sync plan (drive_media_sync.py). */
export interface SyncItem {
  asset_id?: number
  import_id?: number
  filename: string
  media_type?: string
  kind?: string
  status?: string
  from?: string
  to?: string
  back_to?: string
}

export interface MediaSyncPlan {
  complete: boolean
  problems: string[]
  projects: number
  files_seen: number
  imports: number
  moves: number
  hides: number
  restores: number
  hides_held_back: boolean
  lists: { imports: SyncItem[]; moves: SyncItem[]; hides: SyncItem[]; restores: SyncItem[] }
  worker_enabled?: boolean
  applied?: { imported: number; moved: number; hidden: number; restored: number }
}

export const driveFilingAPI = {
  list: async (refresh = false): Promise<UnfiledListing> =>
    (await api.get('/api/drive-folders/unfiled', { params: refresh ? { refresh: true } : undefined })).data,

  file: async (folderId: string, body: FileRequest): Promise<FilingOutcome> =>
    (await api.post(`/api/drive-folders/unfiled/${encodeURIComponent(folderId)}/file`, body)).data,

  /** What syncing the site with the projects' Drive folders would change. Changes nothing. */
  mediaSyncPreview: async (): Promise<MediaSyncPlan> => (await api.get('/api/drive-folders/media-sync')).data,

  /** Sync now; `forceHides` confirms hides the safety limit held back. */
  mediaSyncApply: async (forceHides = false): Promise<MediaSyncPlan> =>
    (await api.post('/api/drive-folders/media-sync/apply', { force_hides: forceHides })).data,

  /** A preview the list showed, through our API (never a Drive link). */
  thumbnailUrl: (fileId: string): string =>
    getStaticFileUrl(`/api/drive-folders/unfiled/thumbnails/${encodeURIComponent(fileId)}`),
}

/** "37 photos · 4 videos", "500+ photos", or "No photos or videos". */
export const describeCounts = (images: number, videos: number, more = false): string => {
  const plus = more ? '+' : ''
  const parts = [
    images ? `${images}${plus} photo${images === 1 && !more ? '' : 's'}` : '',
    videos ? `${videos}${plus} video${videos === 1 && !more ? '' : 's'}` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'No photos or videos'
}
