/**
 * One fundraising project's public page: what it is, what was raised, and —
 * once the project is completed — what was done with the money, in the
 * photos and videos the field team sent and an admin published.
 *
 * The gallery comes from GET /api/fundraising-projects/by-slug/{slug}/media,
 * which returns nothing until the project is marked completed, and only media
 * a reviewer published. Images open in a lightbox (arrow keys, Esc); videos
 * play in place and load only when played, which matters on a phone.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Camera, ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import { ProjectCard, type Project } from '../components/FundraisingProjectsSection'
import { getStaticFileUrl } from '../utils/api'
import { defineMessages, useDir, useT } from '../i18n'

const M = defineMessages({
  back: { en: 'All projects', ar: 'كل المشاريع' },
  loading: { en: 'Loading the project', ar: 'جارٍ تحميل المشروع' },
  notFound: { en: 'Project not found', ar: 'المشروع غير موجود' },
  onTheGround: { en: 'On the ground', ar: 'من الميدان' },
  onTheGroundLead: {
    en: 'Photos and videos from our field team, showing what your donations made possible.',
    ar: 'صور ومقاطع فيديو من فريقنا الميداني، تُظهر ما تحقق بفضل تبرعاتكم.',
  },
  comingSoon: {
    en: 'Photos from the field will appear here soon.',
    ar: 'ستظهر هنا قريبًا صور من الميدان.',
  },
  close: { en: 'Close', ar: 'إغلاق' },
  previous: { en: 'Previous photo', ar: 'الصورة السابقة' },
  next: { en: 'Next photo', ar: 'الصورة التالية' },
  photoOf: { en: 'Photo {n} of {total}', ar: 'الصورة {n} من {total}' },
})

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

interface FieldMedia {
  id: number
  media_type: 'image' | 'video'
  url: string
  thumbnail_url: string | null
  title: string | null
  description: string | null
}

interface ProjectDetailData extends Project {
  description: string | null
  has_field_media?: boolean
}

const ProjectDetail = () => {
  const { slug } = useParams<{ slug: string }>()
  const t = useT()
  const [project, setProject] = useState<ProjectDetailData | null>(null)
  const [media, setMedia] = useState<FieldMedia[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const resp = await fetch(`${API_URL}/api/fundraising-projects/by-slug/${encodeURIComponent(slug || '')}`)
        if (!resp.ok) { if (!cancelled) setState('missing'); return }
        const data: ProjectDetailData = await resp.json()
        if (cancelled) return
        setProject(data)
        setState('ready')
        if (data.status === 'completed') {
          const m = await fetch(`${API_URL}/api/fundraising-projects/by-slug/${encodeURIComponent(data.slug)}/media`)
          if (m.ok && !cancelled) setMedia((await m.json()).items || [])
        }
      } catch {
        if (!cancelled) setState('missing')
      }
    })()
    return () => { cancelled = true }
  }, [slug])

  if (state === 'loading') {
    return (
      <div className="min-h-[50vh] flex items-center justify-center" role="status">
        <Loader2 className="w-6 h-6 animate-spin text-primary-600" aria-hidden="true" />
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }

  if (state === 'missing' || !project) {
    return (
      <div className="section-container py-16 text-center">
        <SEOHead title={t(M.notFound)} noindex />
        <h1 className="text-2xl font-bold text-gray-900 mb-4">{t(M.notFound)}</h1>
        <Link to="/projects" className="link">{t(M.back)}</Link>
      </div>
    )
  }

  const completed = project.status === 'completed'

  return (
    <div className="min-h-screen bg-gray-50">
      <SEOHead
        title={project.title}
        description={project.short_description?.slice(0, 160)}
        canonicalPath={`/projects/${project.slug}`}
        ogImage={project.image_url && /^https?:\/\//.test(project.image_url) ? project.image_url : undefined}
      />
      <div className="section-container py-8 sm:py-10">
        <Link to="/projects" className="inline-flex items-center gap-1.5 text-sm text-primary-700 hover:text-primary-900 mb-6">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {t(M.back)}
        </Link>

        <div className="grid lg:grid-cols-3 gap-8 items-start">
          <article className="lg:col-span-2 space-y-6">
            <h1 className="text-3xl sm:text-4xl font-bold text-gray-900">{project.title}</h1>
            {project.description && (
              <div className="prose max-w-none text-gray-700 whitespace-pre-line">{project.description}</div>
            )}

            {completed && (
              <section aria-labelledby="field-media" className="pt-4">
                <h2 id="field-media" className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                  <Camera className="w-6 h-6 text-primary-600" aria-hidden="true" /> {t(M.onTheGround)}
                </h2>
                {media.length > 0 ? (
                  <>
                    <p className="text-gray-600 mt-1 mb-4">{t(M.onTheGroundLead)}</p>
                    <FieldGallery items={media} />
                  </>
                ) : (
                  <p className="text-gray-600 mt-1">{t(M.comingSoon)}</p>
                )}
              </section>
            )}
          </article>

          <aside className="lg:sticky lg:top-24">
            <ProjectCard project={project} onItsPage />
          </aside>
        </div>
      </div>
    </div>
  )
}

/** Photos open in a lightbox; videos play in their tile and load only when played. */
const FieldGallery = ({ items }: { items: FieldMedia[] }) => {
  const photos = items.filter((m) => m.media_type === 'image')
  const [open, setOpen] = useState<number | null>(null)

  return (
    <>
      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {items.map((item) => (
          <li key={item.id} className="relative aspect-square rounded-xl overflow-hidden bg-gray-200">
            {item.media_type === 'video' ? (
              <video
                controls
                preload="none"
                playsInline
                poster={item.thumbnail_url ? getStaticFileUrl(`${item.thumbnail_url}?w=600`) : undefined}
                className="w-full h-full object-cover bg-black"
                aria-label={item.title || undefined}
              >
                <source src={getStaticFileUrl(item.url)} />
              </video>
            ) : (
              <button type="button" onClick={() => setOpen(photos.indexOf(item))}
                className="w-full h-full focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-400">
                <img
                  src={getStaticFileUrl(`${item.thumbnail_url || item.url}?w=600`)}
                  alt={item.title || ''}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
                />
              </button>
            )}
          </li>
        ))}
      </ul>
      {open !== null && photos[open] && (
        <Lightbox photos={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  )
}

const Lightbox = ({ photos, index, onIndex, onClose }: {
  photos: FieldMedia[]; index: number; onIndex: (i: number) => void; onClose: () => void
}) => {
  const t = useT()
  const dir = useDir()
  const go = useCallback((step: number) => onIndex((index + step + photos.length) % photos.length),
    [index, photos.length, onIndex])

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
  return (
    <div role="dialog" aria-modal="true" aria-label={t(M.photoOf, { n: index + 1, total: photos.length })}
      className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={onClose}>
      <img src={getStaticFileUrl(photo.url)} alt={photo.title || ''}
        className="max-h-[85vh] max-w-full object-contain rounded-lg" onClick={(e) => e.stopPropagation()} />
      {(photo.title || photo.description) && (
        <p className="absolute bottom-6 inset-x-6 text-center text-white text-sm">
          {photo.title}{photo.title && photo.description ? ' — ' : ''}{photo.description}
        </p>
      )}
      <button type="button" onClick={onClose} aria-label={t(M.close)}
        className="absolute top-4 end-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20">
        <X className="w-6 h-6" />
      </button>
      {photos.length > 1 && (
        <>
          <button type="button" onClick={(e) => { e.stopPropagation(); go(-1) }} aria-label={t(M.previous)}
            className="absolute start-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 text-white hover:bg-white/20">
            <ChevronLeft className="w-7 h-7 rtl:rotate-180" />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); go(1) }} aria-label={t(M.next)}
            className="absolute end-4 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/10 text-white hover:bg-white/20">
            <ChevronRight className="w-7 h-7 rtl:rotate-180" />
          </button>
        </>
      )}
    </div>
  )
}

export default ProjectDetail
