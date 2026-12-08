import { useCallback, useState } from 'react'
import { CheckCircle2, Download, Loader2, X, XCircle } from 'lucide-react'
import { mediaLibraryApi, type MediaAsset } from '../../utils/mediaLibraryApi'

/** The set of checked cards. Survives paging, so a selection can span pages. */
export function useMediaSelection() {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())

  const toggle = useCallback((asset: MediaAsset) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(asset.id)) next.delete(asset.id)
      else next.add(asset.id)
      return next
    })
  }, [])

  const selectAll = useCallback((items: MediaAsset[]) => {
    setSelectedIds((current) => new Set([...current, ...items.map((item) => item.id)]))
  }, [])

  const clear = useCallback(() => setSelectedIds(new Set()), [])

  return { selectedIds, toggle, selectAll, clear }
}

interface MediaSelectionBarProps {
  selectedIds: Set<number>
  pageItems: MediaAsset[]
  onSelectAll: (items: MediaAsset[]) => void
  onClear: () => void
  /** Reviewers only: publish or reject everything checked, in one go. */
  onPublish?: () => Promise<void>
  onReject?: (note: string) => Promise<void>
  /** "Select all N" beyond this page, when the caller can fetch them. */
  totalAvailable?: number
  onSelectEverything?: () => Promise<void>
}

/** Actions on the checked cards. Hidden while nothing is checked. */
const MediaSelectionBar = ({
  selectedIds, pageItems, onSelectAll, onClear, onPublish, onReject, totalAvailable, onSelectEverything,
}: MediaSelectionBarProps) => {
  const [busy, setBusy] = useState<'publish' | 'reject' | 'select' | null>(null)
  const count = selectedIds.size
  if (count === 0) return null

  const run = async (kind: 'publish' | 'reject' | 'select', action: () => Promise<void>) => {
    setBusy(kind)
    try { await action() } finally { setBusy(null) }
  }
  const reject = () => {
    // One reason for the whole batch: it is what the uploaders read.
    const note = window.prompt(`Why are these ${count} items rejected? The uploaders will see this.`)
    if (note && note.trim() && onReject) void run('reject', () => onReject(note.trim()))
  }

  const allOnPage = pageItems.length > 0 && pageItems.every((item) => selectedIds.has(item.id))

  return (
    <div
      role="region"
      aria-label="Selected media"
      className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 bg-gray-900 text-white rounded-xl shadow-lg px-4 py-3"
    >
      <span className="text-sm font-medium">{count} selected</span>
      {!allOnPage && (
        <button type="button" onClick={() => onSelectAll(pageItems)} className="text-sm underline text-gray-200 hover:text-white">
          Select this page
        </button>
      )}
      {onSelectEverything && totalAvailable !== undefined && totalAvailable > count && (
        <button type="button" disabled={busy !== null} onClick={() => void run('select', onSelectEverything)}
          className="text-sm underline text-gray-200 hover:text-white disabled:opacity-60">
          Select all {totalAvailable}
        </button>
      )}
      <div className="flex-1" />
      {onPublish && (
        <button type="button" disabled={busy !== null} onClick={() => void run('publish', onPublish)}
          className="inline-flex items-center gap-2 bg-green-500 text-white rounded-lg px-3 py-1.5 text-sm font-semibold hover:bg-green-600 disabled:opacity-60">
          {busy === 'publish' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          Publish {count}
        </button>
      )}
      {onReject && (
        <button type="button" disabled={busy !== null} onClick={reject}
          className="inline-flex items-center gap-2 bg-white/10 text-white rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-white/20 disabled:opacity-60">
          {busy === 'reject' ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
          Reject {count}
        </button>
      )}
      <a
        href={mediaLibraryApi.originalsZipUrl({ ids: [...selectedIds] })}
        download
        className="inline-flex items-center gap-2 bg-white text-gray-900 rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-gray-100"
      >
        <Download className="w-4 h-4" />
        Download originals (ZIP)
      </a>
      <button type="button" onClick={onClear} aria-label="Clear selection" className="p-1.5 rounded hover:bg-white/10">
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}

export default MediaSelectionBar
