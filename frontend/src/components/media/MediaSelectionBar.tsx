import { useCallback, useState } from 'react'
import { Download, X } from 'lucide-react'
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
}

/** Actions on the checked cards. Hidden while nothing is checked. */
const MediaSelectionBar = ({ selectedIds, pageItems, onSelectAll, onClear }: MediaSelectionBarProps) => {
  const count = selectedIds.size
  if (count === 0) return null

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
      <div className="flex-1" />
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
