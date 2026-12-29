/**
 * The homepage's first screen: the slideshow the admin manages under
 * Admin → Slideshow, beside a donation widget that never moves.
 *
 * Each active slide brings its photo, its title, a line of text and an optional
 * button. The photos cross-fade one after another; the slide's words fade with
 * them in the start column, above the donation widget. On the Arabic site a
 * slide uses its Arabic words (title_ar, description_ar, cta_text_ar); a slide
 * without an Arabic title shows its photo under the fixed Arabic heading, so an
 * English slogan never lands on /ar.
 *
 * The page's one h1 is written here in both languages. While slides carry their
 * own words it is read by screen readers and search engines only, and each
 * slide's title is shown in its place; with no slide words (or no slides) it is
 * the visible heading, as before. All slides' words sit stacked in one grid
 * cell, so the tallest sets the height and the widget below never jumps.
 *
 * A slide's button is shown only when it leads somewhere the widget does not:
 * a plain "/donate" button would repeat the form right under it.
 *
 * The public list already leaves out slides outside their run of dates
 * (starts_at / ends_at, server side). A pause button and one dot per slide
 * control the rotation; with reduced motion it does not advance on its own.
 * Without a usable photo the hero is a plain navy band.
 */
import { useEffect, useState } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator, Pause, Play } from 'lucide-react'
import { clsx } from 'clsx'
import { slideshowAPI, getStaticFileUrl } from '../../utils/api'
import { defineMessages, useDir, useLocale, useT } from '../../i18n'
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
  pause: { en: 'Pause the slideshow', ar: 'إيقاف العرض مؤقتًا' },
  play: { en: 'Play the slideshow', ar: 'تشغيل العرض' },
  showPhoto: { en: 'Show slide {n} of {total}', ar: 'عرض الشريحة {n} من {total}' },
  photos: { en: 'Slideshow', ar: 'عرض الشرائح' },
})

/** Seconds each slide stays before the next fades in. */
const SLIDE_SECONDS = 7

export interface Slide {
  id: number
  title?: string | null
  description?: string | null
  cta_text?: string | null
  cta_url?: string | null
  title_ar?: string | null
  description_ar?: string | null
  cta_text_ar?: string | null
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

const clean = (text?: string | null) => (text || '').trim()

interface SlideWords { title: string; description: string; cta: { text: string; url: string } | null }

/** The slide's words in this language; null when it has no title in it. */
export const slideWords = (slide: Slide, locale: 'en' | 'ar'): SlideWords | null => {
  const ar = locale === 'ar'
  const title = clean(ar ? slide.title_ar : slide.title)
  if (!title) return null
  const ctaText = clean(ar ? slide.cta_text_ar : slide.cta_text)
  const ctaUrl = clean(slide.cta_url)
  // The donation widget sits under every slide: a bare /donate button would repeat it.
  const repeatsWidget = /^\/donate\/?$/i.test(ctaUrl)
  return {
    title,
    description: clean(ar ? slide.description_ar : slide.description),
    cta: ctaText && ctaUrl && !repeatsWidget ? { text: ctaText, url: ctaUrl } : null,
  }
}

interface HeroPhoto { id: number; url: string; version?: string; slide: Slide }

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
      return { id: slide.id, url: safeUrl(raw), version, slide }
    })
}

/** The first of them (kept for callers that want a single photo). */
export const heroPhotoFrom = (slides: Slide[] | undefined): HeroPhoto | null => heroPhotosFrom(slides)[0] ?? null

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const SlideButton = ({ cta, hidden }: { cta: { text: string; url: string }; hidden: boolean }) => {
  const className = 'mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/50 px-5 text-sm font-semibold text-white transition-colors hover:border-white hover:bg-white/10'
  const content = <>{cta.text} <ArrowRight aria-hidden="true" className="h-4 w-4" /></>
  const common = { className, tabIndex: hidden ? -1 : undefined, dir: 'auto' as const }
  return cta.url.startsWith('/')
    ? <Link to={cta.url} {...common}>{content}</Link>
    : <a href={cta.url} rel="noopener noreferrer" {...common}>{content}</a>
}

const HomeHero = () => {
  const t = useT()
  const dir = useDir()
  const locale = useLocale()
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
  const words = photos.map((photo) => slideWords(photo.slide, locale))
  // Slides speak only when at least one has words in this language.
  const slidesSpeak = words.some(Boolean)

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
              alt={words[i]?.title ?? ''}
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

          {/* Pause and one dot per slide: on phones above the heading, on desktop at the photo's foot. */}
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
          'relative section-container pb-12 lg:flex lg:min-h-[640px] lg:items-center lg:py-16',
          framed ? '-mt-20 sm:-mt-24 lg:mt-0' : 'pt-12',
        )}
      >
        <div className="max-w-xl lg:w-[46%] lg:max-w-none">
          {slidesSpeak ? (
            <>
              <h1 id="home-hero-title" className="sr-only">{t(HERO.title)}</h1>
              {/* Every slide's words in one grid cell: the tallest sets the height. */}
              <div className="grid">
                {photos.map((photo, i) => {
                  const own = words[i]
                  const shown = i === current
                  return (
                    <div
                      key={photo.id}
                      aria-hidden={shown ? undefined : true}
                      className={clsx(
                        '[grid-area:1/1] transition-opacity duration-700 ease-in-out',
                        shown ? 'opacity-100' : 'pointer-events-none opacity-0',
                      )}
                    >
                      <p
                        className="font-heading text-[2rem] font-semibold leading-tight text-white line-clamp-3 sm:text-[2.75rem] lg:text-5xl"
                        dir="auto"
                      >
                        {own?.title ?? t(HERO.title)}
                      </p>
                      {/* The 501(c)(3) line stays under the widget, so a slide without words adds none here. */}
                      {own?.description && (
                        <p className="mt-4 max-w-lg text-lg leading-relaxed text-primary-100 line-clamp-3" dir="auto">
                          {own.description}
                        </p>
                      )}
                      {own?.cta && <SlideButton cta={own.cta} hidden={!shown} />}
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <>
              <h1 id="home-hero-title" className="font-heading text-[2.125rem] font-semibold leading-tight text-white sm:text-5xl lg:text-[3.25rem]">
                {t(HERO.title)}
              </h1>
              <p className="mt-4 max-w-lg text-lg leading-relaxed text-primary-100">{t(HERO.lead)}</p>
            </>
          )}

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
          {slidesSpeak && <p className="mt-2 max-w-md text-sm text-primary-200">{t(HERO.lead)}</p>}
        </div>
      </div>
    </section>
  )
}

export default HomeHero
