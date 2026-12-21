/**
 * The homepage's first screen: one real field photograph (the first active
 * slide the admin uploaded under Admin → Slideshow), the page h1 written here
 * in both languages, one plain fact, and the donation widget.
 *
 * Only the slides' photos are used: their titles and descriptions are admin
 * slogans in English, which read wrong on /ar. The photos cross-fade one after
 * another (the owner asked to keep the moving slideshow), behind a heading and
 * a donation widget that never move. A pause button and one dot per photo
 * control it; with reduced motion it does not advance on its own. Without a
 * usable photo the hero is a plain navy band.
 */
import { useEffect, useState } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator, Pause, Play } from 'lucide-react'
import { clsx } from 'clsx'
import { slideshowAPI, getStaticFileUrl } from '../../utils/api'
import { defineMessages, useDir, useT } from '../../i18n'
import QuickDonate from './QuickDonate'

export const HERO = defineMessages({
  title: {
    en: 'We deliver your zakat and sadaqah to families in need',
    ar: 'نوصل زكاتك وصدقتك إلى الأسر المحتاجة',
  },
  lead: {
    en: 'Zakat Distribution Foundation is a US 501(c)(3) nonprofit. Your zakat goes only to people entitled to receive it.',
    ar: 'مؤسسة توزيع الزكاة (MyZakat) جمعية أمريكية غير ربحية مسجّلة وفق البند \u2066501(c)(3)\u2069، ولا تُصرف زكاتك إلا لمستحقيها.',
  },
  calculatePrompt: { en: 'Not sure how much you owe?', ar: 'لا تعرف مقدار زكاتك؟' },
  calculate: { en: 'Calculate my zakat', ar: 'احسب زكاتي' },
  pause: { en: 'Pause the photos', ar: 'إيقاف الصور مؤقتًا' },
  play: { en: 'Play the photos', ar: 'تشغيل الصور' },
  showPhoto: { en: 'Show photo {n} of {total}', ar: 'عرض الصورة {n} من {total}' },
  photos: { en: 'Photos from the field', ar: 'صور من الميدان' },
})

/** Seconds each photo stays before the next fades in. */
const SLIDE_SECONDS = 6

interface Slide {
  id: number
  image_filename?: string | null
  image_url?: string | null
  display_order: number
  updated_at?: string
}

const isAbsolute = (url: string) => /^https?:\/\//.test(url)

/** Spaces in uploaded file names break the URL; encode once, never twice. */
const safeUrl = (url: string) => (/%[0-9a-f]{2}/i.test(url) ? url : encodeURI(url))

/** Our upload server resizes on ?w=; anything else is used as it is. */
const sized = (url: string, width: number, version?: string) => {
  if (!url.includes('/api/uploads/')) return url
  const params = [`w=${width}`]
  if (version) params.push(`v=${encodeURIComponent(version)}`)
  return `${url}${url.includes('?') ? '&' : '?'}${params.join('&')}`
}

interface HeroPhoto { id: number; url: string; version?: string }

/** Every active slide (admin order) that has a photo, as base URLs. */
export const heroPhotosFrom = (slides: Slide[] | undefined): HeroPhoto[] => {
  if (!Array.isArray(slides)) return []
  return [...slides]
    .sort((a, b) => a.display_order - b.display_order)
    .filter((s) => (s.image_url && s.image_url.trim()) || (s.image_filename && s.image_filename.trim()))
    .map((slide) => {
      const raw = slide.image_url?.trim()
        || (isAbsolute(slide.image_filename!.trim())
          ? slide.image_filename!.trim()
          : getStaticFileUrl(`/api/uploads/media/images/${slide.image_filename!.trim()}`))
      const version = slide.updated_at ? String(new Date(slide.updated_at).getTime()) : undefined
      return { id: slide.id, url: safeUrl(raw), version }
    })
}

/** The first of them (kept for callers that want a single photo). */
export const heroPhotoFrom = (slides: Slide[] | undefined): HeroPhoto | null => heroPhotosFrom(slides)[0] ?? null

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const HomeHero = () => {
  const t = useT()
  const dir = useDir()
  const [failed, setFailed] = useState<number[]>([])
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(prefersReducedMotion)
  const { data: slides, isLoading } = useQuery<Slide[]>('home-hero-slides', () => slideshowAPI.getAll(true), {
    retry: 1,
    staleTime: 10 * 60 * 1000,
  })
  const photos = heroPhotosFrom(slides).filter((p) => !failed.includes(p.id))
  const current = photos.length > 0 ? index % photos.length : 0
  // Keep the photo's place while the slides load, so the text does not jump on phones.
  const framed = photos.length > 0 || isLoading

  useEffect(() => {
    if (paused || photos.length < 2) return undefined
    const timer = window.setInterval(() => setIndex((i) => i + 1), SLIDE_SECONDS * 1000)
    return () => window.clearInterval(timer)
  }, [paused, photos.length])

  return (
    <section aria-labelledby="home-hero-title" className="relative isolate overflow-hidden bg-primary-950 text-white">
      {framed && (
        <div className="relative h-64 bg-primary-900 sm:h-80 lg:absolute lg:inset-y-0 lg:end-0 lg:h-auto lg:w-[60%]">
          {photos.map((photo, i) => (
            <img
              key={photo.id}
              src={sized(photo.url, 1200, photo.version)}
              srcSet={`${sized(photo.url, 800, photo.version)} 800w, ${sized(photo.url, 1200, photo.version)} 1200w`}
              sizes="(min-width: 1024px) 60vw, 100vw"
              alt=""
              {...(i === 0 ? { fetchpriority: 'high' } : {}) /* React 18.2 does not know fetchPriority yet */}
              loading={i === 0 ? 'eager' : 'lazy'}
              decoding="async"
              onError={() => setFailed((ids) => [...ids, photo.id])}
              aria-hidden={i === current ? undefined : true}
              className={clsx(
                'absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ease-in-out',
                i === current ? 'opacity-100' : 'opacity-0',
              )}
            />
          ))}
          {/* Scrim: the photo fades into the navy where the text sits (below on phones, at the start on desktop). */}
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-primary-950 via-primary-950/25 to-transparent lg:hidden" />
          <div
            aria-hidden="true"
            className={clsx(
              'absolute inset-0 hidden from-primary-950 via-primary-950/40 to-transparent to-60% lg:block',
              dir === 'rtl' ? 'bg-gradient-to-l' : 'bg-gradient-to-r',
            )}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-black/10" />

          {/* Pause and one dot per photo: on phones above the heading, on desktop at the photo's foot. */}
          {photos.length > 1 && (
            <div
              role="group"
              aria-label={t(HERO.photos)}
              className="absolute end-3 top-3 z-10 flex items-center gap-1 rounded-full bg-primary-950/60 px-1.5 backdrop-blur-sm lg:bottom-5 lg:end-5 lg:top-auto"
            >
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={t(paused ? HERO.play : HERO.pause)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15"
              >
                {paused ? <Play aria-hidden="true" className="h-4 w-4" /> : <Pause aria-hidden="true" className="h-4 w-4" />}
              </button>
              {photos.map((photo, i) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => { setIndex(i); setPaused(true) }}
                  aria-label={t(HERO.showPhoto, { n: i + 1, total: photos.length })}
                  aria-current={i === current ? 'true' : undefined}
                  className="group flex h-11 w-7 items-center justify-center"
                >
                  <span
                    className={clsx(
                      'block h-2 rounded-full transition-all duration-300',
                      i === current ? 'w-5 bg-white' : 'w-2 bg-white/50 group-hover:bg-white/80',
                    )}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        className={clsx(
          'relative section-container pb-12 lg:flex lg:min-h-[620px] lg:items-center lg:py-16',
          framed ? '-mt-20 sm:-mt-24 lg:mt-0' : 'pt-12',
        )}
      >
        <div className="max-w-xl lg:w-[46%] lg:max-w-none">
          <h1 id="home-hero-title" className="font-heading text-[2.125rem] font-semibold leading-tight text-white sm:text-5xl lg:text-[3.25rem]">
            {t(HERO.title)}
          </h1>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-primary-100">{t(HERO.lead)}</p>

          <QuickDonate className="mt-7 max-w-md" />

          <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-primary-100">
            <span>{t(HERO.calculatePrompt)}</span>
            <Link
              to="/zakat-calculator"
              className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-white underline decoration-white/40 decoration-2 underline-offset-4 hover:decoration-white"
            >
              <Calculator aria-hidden="true" className="h-4 w-4" />
              {t(HERO.calculate)}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </p>
        </div>
      </div>
    </section>
  )
}

export default HomeHero
