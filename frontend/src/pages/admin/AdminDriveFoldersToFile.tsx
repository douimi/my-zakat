/**
 * Drive folders to file: folders someone made by hand at the top of the
 * Google Drive, outside "1. Projects" and "2. Website", which
 * the site knows nothing about. Each one is filed under a project, existing or
 * new, and its photos and videos come into the media library. Admin only.
 *
 * Backend: routers/drive_filing.py, drive_filing.py.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  FolderInput, ExternalLink, RefreshCw, CheckCircle2, FolderSymlink, FolderPlus, Loader2, Image as ImageIcon,
  Video, Info,
} from 'lucide-react'
import { PageHeader, LoadingBlock, ErrorState, EmptyState, Modal, CodeBadge, Collapsible } from '../../components/admin'
import { useToast } from '../../contexts/ToastContext'
import {
  driveFilingAPI, describeCounts,
  type UnfiledFolder, type UnfiledListing, type FilingTarget, type FilingOutcome, type RecentFiling,
} from '../../utils/driveFilingApi'
import { matchesCode, PARTNER_PROJECTS, DONATION_APPEALS } from '../../utils/projectCodes'
import DriveMediaSync from './DriveMediaSync'

const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

const errorDetail = (err: unknown): { status?: number; detail: string; reason?: string; merge_into?: string } => {
  const response = (err as { response?: { status?: number; data?: Record<string, unknown> } })?.response
  const data = response?.data ?? {}
  return {
    status: response?.status,
    detail: typeof data.detail === 'string' ? data.detail : 'Something went wrong. Please try again.',
    reason: typeof data.reason === 'string' ? data.reason : undefined,
    merge_into: typeof data.merge_into === 'string' ? data.merge_into : undefined,
  }
}

const PublishOption = ({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex items-start gap-2 text-sm text-gray-700">
    <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>
      Publish the photos right away
      <span className="block text-xs text-gray-500">
        Off: they wait in the review queue (Media › All media) until someone publishes them.
      </span>
    </span>
  </label>
)

// ── One folder ────────────────────────────────────────────────────────

const Thumb = ({ fileId, kind, name }: { fileId: string; kind: 'image' | 'video'; name: string | null }) => {
  const [failed, setFailed] = useState(false)
  if (failed) {
    const Icon = kind === 'video' ? Video : ImageIcon
    return (
      <div className="h-16 w-16 rounded-md bg-gray-100 flex items-center justify-center" title={name ?? undefined}>
        <Icon className="h-5 w-5 text-gray-400" aria-hidden="true" />
      </div>
    )
  }
  return (
    <img src={driveFilingAPI.thumbnailUrl(fileId)} alt={name ?? ''} loading="lazy" onError={() => setFailed(true)}
      className="h-16 w-16 rounded-md object-cover bg-gray-100" />
  )
}

const FolderCard = ({ folder, onAttach, onCreate }: {
  folder: UnfiledFolder
  onAttach: () => void
  onCreate: () => void
}) => (
  <li className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-gray-900 break-words">{folder.name}</h2>
        <p className="mt-0.5 text-sm text-gray-700">
          {folder.error ? <span className="text-amber-700">{folder.error}</span>
            : describeCounts(folder.images, folder.videos, folder.more)}
        </p>
        <p className="mt-0.5 text-xs text-gray-500">
          Created {shortDate(folder.created_time)} · Last changed {shortDate(folder.modified_time)}
        </p>
      </div>
      <a href={folder.web_view_link} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 hover:underline shrink-0">
        Open in Drive <ExternalLink className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
    {folder.samples.length > 0 && (
      <div className="mt-3 flex gap-2" aria-label="A few of its photos and videos">
        {folder.samples.map((s) => <Thumb key={s.file_id} fileId={s.file_id} kind={s.kind} name={s.name} />)}
      </div>
    )}
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={onAttach}>
        <FolderSymlink className="h-4 w-4" aria-hidden="true" /> Attach to an existing project
      </button>
      <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={onCreate}>
        <FolderPlus className="h-4 w-4" aria-hidden="true" /> Create a completed project
      </button>
    </div>
  </li>
)

// ── Attach ────────────────────────────────────────────────────────────

const TargetRow = ({ target, selected, onSelect }: {
  target: FilingTarget; selected: boolean; onSelect: () => void
}) => (
  <li>
    <button type="button" onClick={onSelect} aria-pressed={selected}
      className={`w-full flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${
        selected ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:bg-gray-50'}`}>
      <CodeBadge code={target.code} />
      <span className="min-w-0 flex-1 truncate text-gray-900">{target.name}</span>
      <span className="text-xs text-gray-500 shrink-0">
        {target.kind === 'proposal' ? 'Partner project' : 'Donation appeal'}
      </span>
    </button>
  </li>
)

const AttachModal = ({ folder, targets, onClose, onDone }: {
  folder: UnfiledFolder
  targets: FilingTarget[]
  onClose: () => void
  onDone: (outcome: FilingOutcome) => void
}) => {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<FilingTarget | null>(null)
  const [showWithFolder, setShowWithFolder] = useState(false)
  const [publish, setPublish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ detail: string; canMerge: boolean } | null>(null)

  const matches = (t: FilingTarget) => {
    const q = query.trim()
    return !q || matchesCode(q, t.code) || t.name.toLowerCase().includes(q.toLowerCase())
  }
  const free = targets.filter((t) => !t.has_folder && matches(t))
  const withFolder = targets.filter((t) => t.has_folder && matches(t))
  const merging = !!chosen?.has_folder

  const submit = async (merge: boolean) => {
    if (!chosen) return
    setBusy(true)
    setProblem(null)
    try {
      onDone(await driveFilingAPI.file(folder.id, { attach_to: chosen.code, merge, publish }))
    } catch (err) {
      const e = errorDetail(err)
      setProblem({ detail: e.detail, canMerge: e.reason === 'has_folder' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`Attach “${folder.name}”`} onClose={onClose} size="lg" footer={<>
      <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      {problem?.canMerge ? (
        <button type="button" className="btn-primary inline-flex items-center gap-2" disabled={busy}
          onClick={() => submit(true)}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Move it into its Photos &amp; videos
        </button>
      ) : (
        <button type="button" className="btn-primary inline-flex items-center gap-2" disabled={!chosen || busy}
          onClick={() => submit(merging)}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {merging ? 'Move it into its Photos & videos' : 'Attach'}
        </button>
      )}
    </>}>
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          Pick the project this folder belongs to. It becomes that project's Drive folder.
        </p>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus
          placeholder="Search by name or number (P7, or just 7)" aria-label="Search projects"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        {free.length > 0 ? (
          <ul className="space-y-1.5 max-h-64 overflow-y-auto">
            {free.map((t) => (
              <TargetRow key={t.code} target={t} selected={chosen?.code === t.code}
                onSelect={() => { setChosen(t); setProblem(null) }} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-500">
            No {PARTNER_PROJECTS.toLowerCase()} or {DONATION_APPEALS.toLowerCase()} without a Drive folder
            {query ? ' match your search' : ''}.
          </p>
        )}
        {withFolder.length > 0 && (
          <div>
            <button type="button" className="text-sm font-medium text-primary-700 hover:underline"
              onClick={() => setShowWithFolder((v) => !v)} aria-expanded={showWithFolder}>
              {showWithFolder ? 'Hide' : 'Show'} projects that already have a Drive folder ({withFolder.length})
            </button>
            {showWithFolder && (
              <ul className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
                {withFolder.map((t) => (
                  <TargetRow key={t.code} target={t} selected={chosen?.code === t.code}
                    onSelect={() => { setChosen(t); setProblem(null) }} />
                ))}
              </ul>
            )}
          </div>
        )}
        {merging && !problem && (
          <p className="flex gap-2 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
            <Info className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            {chosen.code} already has its own Drive folder. This folder will be moved, as it is, into its
            “Photos &amp; videos”.
          </p>
        )}
        {problem && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">{problem.detail}</p>
        )}
        <PublishOption checked={publish} onChange={setPublish} />
      </div>
    </Modal>
  )
}

// ── Create ────────────────────────────────────────────────────────────

const CreateModal = ({ folder, onClose, onDone }: {
  folder: UnfiledFolder
  onClose: () => void
  onDone: (outcome: FilingOutcome) => void
}) => {
  const [form, setForm] = useState({
    title: folder.name, short_description: '', location: '', completed_on: '', spent_usd: '',
  })
  const [publish, setPublish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const set = (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    try {
      onDone(await driveFilingAPI.file(folder.id, {
        publish,
        create: {
          title: form.title.trim(),
          short_description: form.short_description.trim(),
          location: form.location.trim() || null,
          completed_on: form.completed_on || null,
          spent_usd: form.spent_usd ? Number(form.spent_usd) : null,
        },
      }))
    } catch (err) {
      setProblem(errorDetail(err).detail)
    } finally {
      setBusy(false)
    }
  }

  const field = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm'
  return (
    <Modal title="Create a completed project" onClose={onClose} size="lg" footer={<>
      <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
      <button type="submit" form="create-completed-project" className="btn-primary inline-flex items-center gap-2"
        disabled={busy || !form.title.trim() || !form.short_description.trim()}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Create and file the folder
      </button>
    </>}>
      <form id="create-completed-project" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-600">
          It becomes a completed donation appeal with its own public page, where its photos and videos are shown.
        </p>
        <div>
          <label htmlFor="ccp-title" className="block text-sm font-medium text-gray-700">Title</label>
          <input id="ccp-title" className={field} value={form.title} onChange={set('title')} maxLength={200} required />
        </div>
        <div>
          <label htmlFor="ccp-short" className="block text-sm font-medium text-gray-700">Short description</label>
          <textarea id="ccp-short" className={field} rows={3} value={form.short_description}
            onChange={set('short_description')} required placeholder="What was done, for whom. Donors read this first." />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="ccp-place" className="block text-sm font-medium text-gray-700">Place (optional)</label>
            <input id="ccp-place" className={field} value={form.location} onChange={set('location')} maxLength={200} />
          </div>
          <div>
            <label htmlFor="ccp-date" className="block text-sm font-medium text-gray-700">Finished on (optional)</label>
            <input id="ccp-date" type="date" className={field} value={form.completed_on} onChange={set('completed_on')}
              max={new Date().toISOString().slice(0, 10)} />
          </div>
          <div>
            <label htmlFor="ccp-spent" className="block text-sm font-medium text-gray-700">Amount spent, USD (optional)</label>
            <input id="ccp-spent" type="number" min="0" step="1" className={field} value={form.spent_usd}
              onChange={set('spent_usd')} />
          </div>
        </div>
        <PublishOption checked={publish} onChange={setPublish} />
        {problem && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">{problem}</p>}
      </form>
    </Modal>
  )
}

// ── Recent filings ────────────────────────────────────────────────────

const filingState = (f: RecentFiling): string => {
  if (f.status === 'pending' || f.status === 'scanning') return 'Looking for photos and videos…'
  if (f.status === 'failed') return f.error || 'Could not be imported.'
  const queued = f.images_queued + f.videos_queued
  if (queued === 0) return f.skipped ? 'Nothing new: its photos were already in the library.' : 'No photos or videos in it.'
  const parts = [`${f.imports.done} of ${queued} ready`]
  const waiting = f.imports.pending + f.imports.processing
  if (waiting) parts.push(`${waiting} being prepared`)
  if (f.imports.failed) parts.push(`${f.imports.failed} could not be imported`)
  return parts.join(', ') + (f.publish ? ' (published)' : ' (for review)')
}

const RecentFilings = ({ items }: { items: RecentFiling[] }) => (
  <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
    <Collapsible title={`Recently filed (${items.length})`} preview="What happened to the folders filed lately">
      <ul className="divide-y divide-gray-100">
        {items.map((f) => (
          <li key={f.id} className="py-2 text-sm">
            <span className="font-medium text-gray-900">{f.folder_name}</span>
            {f.code && <> → <CodeBadge code={f.code} /></>}
            <span className="block text-xs text-gray-600">{filingState(f)}</span>
          </li>
        ))}
      </ul>
    </Collapsible>
  </div>
)

// ── Page ──────────────────────────────────────────────────────────────

const AdminDriveFoldersToFile = () => {
  const [data, setData] = useState<UnfiledListing | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [attaching, setAttaching] = useState<UnfiledFolder | null>(null)
  const [creating, setCreating] = useState<UnfiledFolder | null>(null)
  const [outcome, setOutcome] = useState<FilingOutcome | null>(null)
  const { showSuccess } = useToast()

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true)
    else setLoading(true)
    setLoadError(null)
    try {
      setData(await driveFilingAPI.list(refresh))
    } catch (err) {
      setLoadError(errorDetail(err).detail)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => { load() }, [])

  const onDone = (result: FilingOutcome) => {
    setAttaching(null)
    setCreating(null)
    setOutcome(result)
    showSuccess('Folder filed', `${result.code} — ${result.title}`)
    load()
  }

  const targets = useMemo(() => data?.targets ?? [], [data])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Drive folders to file"
        icon={FolderInput}
        count={data?.enabled ? data.folders.length : undefined}
        description="Folders made by hand at the top of the Google Drive. File each one under a project so its photos and videos reach the site."
        actions={data?.enabled ? (
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => load(true)}
            disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" /> Check the Drive again
          </button>
        ) : undefined}
        help={<>
          <p>
            The site keeps every project's files in <em>1. Projects</em>, one folder per project, named with its project number (<em>P7 — …</em>).
            A folder someone created next to it, at the top of the Drive, is invisible to the site until you file it.
          </p>
          <p>
            <strong>Attach to an existing project</strong>: the folder becomes that project's Drive folder. Within a
            few minutes it is moved into 1. Projects and renamed with the project's number. If the project already
            has a folder, this one is moved inside its “Photos &amp; videos” instead, keeping its name.
          </p>
          <p>
            <strong>Create a completed project</strong>: for work already done that the site does not know about. It
            becomes a completed donation appeal, with its own public page and no donate button.
          </p>
          <p>
            Either way, every photo and video in the folder (subfolders included) is copied into the media library,
            a few per minute. They wait for review unless you tick “Publish the photos right away”. The files stay in
            Drive where they are; nothing is deleted.
          </p>
        </>}
      />

      {data?.enabled && <DriveMediaSync />}

      {outcome && (
        <div className="flex gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900" role="status">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-green-700" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p>{outcome.message}</p>
            <p className="mt-1">
              <a href={outcome.public_page} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                Open its public page
              </a>
            </p>
          </div>
          <button type="button" className="text-green-800 hover:underline self-start" onClick={() => setOutcome(null)}>
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <LoadingBlock />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={() => load()} />
      ) : !data?.enabled ? (
        <EmptyState icon={FolderInput} title="Google Drive is not connected on this site."
          body="Once it is, folders made by hand in the Drive show up here." />
      ) : (
        <>
          {data.folders.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Every folder in the Drive is filed." />
          ) : (
            <ul className="space-y-4">
              {data.folders.map((f) => (
                <FolderCard key={f.id} folder={f} onAttach={() => setAttaching(f)} onCreate={() => setCreating(f)} />
              ))}
            </ul>
          )}
          {data.not_counted > 0 && (
            <p className="text-sm text-gray-600">
              {data.not_counted} more folder{data.not_counted === 1 ? '' : 's'} will show once these are filed.
            </p>
          )}
          {data.loose_files > 0 && (
            <p className="text-sm text-gray-600">
              There {data.loose_files === 1 ? 'is also 1 file' : `are also ${data.loose_files} files`} lying at the
              top of the Drive, outside any folder. Put them in a folder to file them here.
            </p>
          )}
          {data.recent.length > 0 && <RecentFilings items={data.recent} />}
        </>
      )}

      {attaching && (
        <AttachModal folder={attaching} targets={targets} onClose={() => setAttaching(null)} onDone={onDone} />
      )}
      {creating && <CreateModal folder={creating} onClose={() => setCreating(null)} onDone={onDone} />}
    </div>
  )
}

export default AdminDriveFoldersToFile
