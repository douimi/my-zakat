/**
 * The photos and videos from a field project: the first one large, the rest in
 * a grid. Photos open in a lightbox (arrow keys follow the reading direction,
 * Esc closes, focus returns to the photo); videos play in their tile and load
 * only when played, which matters on a phone. Past `initialCount` items, the
 * rest wait behind a "Show all" button so the page stays light.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react'
import { clsx } from 'clsx'
import { getStaticFileUrl } from '../utils/api'
import { defineMessages, useDir, useT } from '../i18n'

const M = defineMessages({
  close: { en: 'Close', ar: 'إغلاق' },
  previous: { en: 'Previous photo', ar: 'الصورة السابقة' },
  next: { en: 'Next photo', ar: 'الصورة التالية' },
  photoOf: { en: 'Photo {n} of {total}', ar: 'الصورة {n} من {total}' },
  openPhoto: { en: 'Open photo {n}', ar: 'فتح الصورة {n}' },
  showAll: { en: 'Show all photos and videos ({count})', ar: 'عرض كل الصور والفيديوهات ({count})' },
})

export interface FieldMedia {
  id: number
  media_type: 'image' | 'video'
  url: string
  thumbnail_url: string | null
  title: string | null
  description: string | null
}

/** Photos open in a lightbox; videos play in their tile and load only when played. */
export const FieldGallery = ({ items, initialCount = 9 }: { items: FieldMedia[]; initialCount?: number }) => {
  const t = useT()
  const photos = items.filter((m) => m.media_type === 'image')
  const [open, setOpen] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)
  const opener = useRef<HTMLButtonElement | null>(null)
  const visible = showAll ? items : items.slice(0, initialCount)
  // The first item spans two columns and two rows once there are enough to fill around it.
  const feature = items.length >= 3

  const close = useCallback(() => {
    setOpen(null)
    opener.current?.focus()
  }, [])

  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        {visible.map((item, i) => (
          <li key={item.id}
            className={clsx('relative overflow-hidden rounded-xl bg-sand-100', feature && i === 0 ? 'col-span-2 row-span-2 aspect-square sm:aspect-auto' : 'aspect-square')}>
            {item.media_type === 'video' ? (
              <video
                controls
                preload="none"
                playsInline
                poster={item.thumbnail_url ? getStaticFileUrl(`${item.thumbnail_url}?w=800`) : undefined}
                className="h-full w-full bg-primary-950 object-cover"
                aria-label={item.title || undefined}
              >
                <source src={getStaticFileUrl(item.url)} />
              </video>
            ) : (
              <button type="button"
                onClick={(e) => { opener.current = e.currentTarget; setOpen(photos.indexOf(item)) }}
                aria-label={item.title ? undefined : t(M.openPhoto, { n: photos.indexOf(item) + 1 })}
                className="group block h-full w-full focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-primary-400">
                <img
                  src={getStaticFileUrl(`${item.thumbnail_url || item.url}?w=${feature && i === 0 ? 1200 : 600}`)}
                  alt={item.title || ''}
                  loading={i < 3 ? 'eager' : 'lazy'}
                  className="photo-zoom h-full w-full object-cover"
                />
                <span className="pointer-events-none absolute bottom-2 end-2 hidden rounded-full bg-primary-950/70 p-1.5 text-white group-hover:block" aria-hidden="true">
                  <Expand className="h-4 w-4" />
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {items.length > visible.length && (
        <div className="mt-6">
          <button type="button" className="btn-secondary" onClick={() => setShowAll(true)}>
            {t(M.showAll, { count: items.length })}
          </button>
        </div>
      )}
      {open !== null && photos[open] && (
        <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={close} />
      )}
    </>
  )
}

const Lightbox = ({ photos, index, onIndex, onClose }: {
  photos: FieldMedia[]; index: number; onIndex: (i: number) => void; onClose: () => void
}) => {
  const t = useT()
  const dir = useDir()
  const closeRef = useRef<HTMLButtonElement>(null)
  const go = useCallback((step: number) => onIndex((index + step + photos.length) % photos.length),
    [index, photos.length, onIndex])

  useEffect(() => { closeRef.current?.focus() }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      // Arrow keys follow the reading direction.
      if (e.key === 'ArrowRight') go(dir === 'rtl' ? -1 : 1)
      if (e.key === 'ArrowLeft') go(dir === 'rtl' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [go, onClose, dir])

  const photo = photos[index]
  const caption = [photo.title, photo.description].filter(Boolean).join(': ')
  return (
    <div role="dialog" aria-modal="true" aria-label={t(M.photoOf, { n: index + 1, total: photos.length })}
      className="fixed inset-0 z-50 flex items-center justify-center bg-primary-950/95 p-4" onClick={onClose}>
      <img src={getStaticFileUrl(photo.url)} alt={photo.title || ''}
        className="max-h-[82vh] max-w-full rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
      <div className="absolute inset-x-6 bottom-5 text-center text-sm text-white/90">
        {caption && <p dir="auto">{caption}</p>}
        {photos.length > 1 && <p className="ltr-nums mt-1 text-white/70" aria-hidden="true">{index + 1} / {photos.length}</p>}
      </div>
      <button ref={closeRef} type="button" onClick={onClose} aria-label={t(M.close)}
        className="absolute top-4 end-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
        <X className="h-6 w-6" aria-hidden="true" />
      </button>
      {photos.length > 1 && (
        <>
          {/* Chevrons mirror in RTL through the global lucide rule in index.css. */}
          <button type="button" onClick={(e) => { e.stopPropagation(); go(-1) }} aria-label={t(M.previous)}
            className="absolute start-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
            <ChevronLeft className="h-7 w-7" aria-hidden="true" />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); go(1) }} aria-label={t(M.next)}
            className="absolute end-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20">
            <ChevronRight className="h-7 w-7" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  )
}

export default FieldGallery
