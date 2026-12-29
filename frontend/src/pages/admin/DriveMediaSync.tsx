/**
 * "Sync with Drive": the projects' Drive folders are the source of truth for
 * their photos and videos (backend drive_media_sync.py). The worker syncs on
 * its own every ten minutes; this panel shows what a sync would change, and
 * applies it now on request.
 *
 * Folded by default (the admin's "light screens" rule): one line saying what
 * would change, and the details behind a click.
 */
import { useState } from 'react'
import { RefreshCw, Loader2, Download, ArrowRightLeft, EyeOff, Undo2, AlertTriangle } from 'lucide-react'
import { Collapsible } from '../../components/admin'
import { useToast } from '../../contexts/ToastContext'
import { driveFilingAPI, type MediaSyncPlan, type SyncItem } from '../../utils/driveFilingApi'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const errorText = (err: unknown) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : 'Google Drive could not be reached. Try again in a minute.'
}

const ItemList = ({ items, line }: { items: SyncItem[]; line: (item: SyncItem) => string }) => (
  <ul className="space-y-1 text-sm text-gray-700">
    {items.map((item, i) => (
      <li key={`${item.asset_id ?? item.import_id ?? 'f'}-${i}`} className="break-words">
        <span className="font-medium text-gray-900">{item.filename}</span> — {line(item)}
      </li>
    ))}
  </ul>
)

const DriveMediaSync = () => {
  const { showSuccess, showError } = useToast()
  const [plan, setPlan] = useState<MediaSyncPlan | null>(null)
  const [busy, setBusy] = useState<'preview' | 'apply' | null>(null)

  const preview = async () => {
    setBusy('preview')
    try {
      setPlan(await driveFilingAPI.mediaSyncPreview())
    } catch (err) {
      showError('Drive', errorText(err))
    } finally {
      setBusy(null)
    }
  }

  const apply = async (forceHides = false) => {
    setBusy('apply')
    try {
      const result = await driveFilingAPI.mediaSyncApply(forceHides)
      const a = result.applied!
      showSuccess('Synced with Drive', [
        a.imported && `${plural(a.imported, 'new file', 'new files')} sent for review`,
        a.moved && `${plural(a.moved, 'file', 'files')} moved to another project`,
        a.hidden && `${plural(a.hidden, 'file', 'files')} hidden`,
        a.restored && `${plural(a.restored, 'file', 'files')} back on the site`,
      ].filter(Boolean).join(' · ') || 'Nothing to change: the site matches the Drive.')
      setPlan(await driveFilingAPI.mediaSyncPreview())
    } catch (err) {
      showError('Drive', errorText(err))
    } finally {
      setBusy(null)
    }
  }

  const changes = plan ? plan.imports + plan.moves + plan.hides + plan.restores : 0
  const summary = !plan ? 'Compare the site with the projects’ Drive folders'
    : changes === 0 ? 'The site matches the Drive'
      : [
        plan.imports && plural(plan.imports, 'new file', 'new files'),
        plan.moves && `${plan.moves} moved`,
        plan.hides && `${plan.hides} to hide`,
        plan.restores && `${plan.restores} to bring back`,
      ].filter(Boolean).join(' · ')

  return (
    <section aria-labelledby="drive-sync-title" className="rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h2 id="drive-sync-title" className="text-base font-semibold text-gray-900">Sync photos and videos with Drive</h2>
          <p className="mt-0.5 text-sm text-gray-600">
            Each project’s Drive folder decides its photos and videos. New files wait in the review queue, files moved
            to another project follow, files taken out of every project folder are hidden (never deleted).
            {plan && !plan.worker_enabled && ' The automatic sync runs only on the production server; here, apply it by hand.'}
          </p>
          <p className="mt-1 text-sm font-medium text-gray-900" aria-live="polite">{summary}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={preview} disabled={!!busy}>
            {busy === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            {plan ? 'Check again' : 'Check the Drive'}
          </button>
          {plan && changes > 0 && (
            <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => apply(false)} disabled={!!busy}>
              {busy === 'apply' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Apply now
            </button>
          )}
        </div>
      </div>

      {plan && (plan.problems.length > 0 || changes > 0) && (
        <div className="border-t border-gray-100 px-4 sm:px-5">
          {plan.problems.length > 0 && (
            <div className="my-3 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                {plan.problems.map((p) => <p key={p}>{p}</p>)}
                {plan.hides_held_back && (
                  <button type="button" className="font-semibold underline" onClick={() => apply(true)} disabled={!!busy}>
                    I checked the Drive: hide them
                  </button>
                )}
              </div>
            </div>
          )}
          {plan.imports > 0 && (
            <Collapsible title="New files, to review" preview={plural(plan.imports, 'file', 'files')}>
              <p className="mb-2 flex items-center gap-1.5 text-xs text-gray-500"><Download className="h-3.5 w-3.5" aria-hidden="true" />
                Imported into Media › All media, waiting for someone to publish them.</p>
              <ItemList items={plan.lists.imports} line={(i) => `into ${i.to}`} />
            </Collapsible>
          )}
          {plan.moves > 0 && (
            <Collapsible title="Moved to another project" preview={plural(plan.moves, 'file', 'files')}>
              <p className="mb-2 flex items-center gap-1.5 text-xs text-gray-500"><ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                They keep their status (published stays published).</p>
              <ItemList items={plan.lists.moves} line={(i) => `${i.from} → ${i.to}`} />
            </Collapsible>
          )}
          {plan.hides > 0 && (
            <Collapsible title="No longer in any project folder" preview={plural(plan.hides, 'file', 'files')}>
              <p className="mb-2 flex items-center gap-1.5 text-xs text-gray-500"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                Hidden from the site, never deleted. Put the file back in a project folder and it returns.</p>
              <ItemList items={plan.lists.hides} line={(i) => `from ${i.from} (${i.status})`} />
            </Collapsible>
          )}
          {plan.restores > 0 && (
            <Collapsible title="Back in a project folder" preview={plural(plan.restores, 'file', 'files')}>
              <p className="mb-2 flex items-center gap-1.5 text-xs text-gray-500"><Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                They return as they were.</p>
              <ItemList items={plan.lists.restores} line={(i) => `${i.to}, ${i.back_to}`} />
            </Collapsible>
          )}
        </div>
      )}
    </section>
  )
}

export default DriveMediaSync
