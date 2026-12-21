/**
 * The homepage's first screen: one real field photograph (the first active
 * slide the admin uploaded under Admin → Slideshow), the page h1 written here
 * in both languages, one plain fact, and the donation widget.
 *
 * Only the slide's photo is used: its title and description are admin slogans
 * in English, which read wrong on /ar and say nothing a donor can check. No
 * rotation. Without a usable photo the hero is a plain navy band.
 */
import { useState } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator } from 'lucide-react'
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
})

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

/** The first active slide (admin order) that has a photo, as a base URL. */
export const heroPhotoFrom = (slides: Slide[] | undefined): { url: string; version?: string } | null => {
  if (!Array.isArray(slides)) return null
  const slide = [...slides]
    .sort((a, b) => a.display_order - b.display_order)
    .find((s) => (s.image_url && s.image_url.trim()) || (s.image_filename && s.image_filename.trim()))
  if (!slide) return null
  const raw = slide.image_url?.trim()
    || (isAbsolute(slide.image_filename!.trim())
      ? slide.image_filename!.trim()
      : getStaticFileUrl(`/api/uploads/media/images/${slide.image_filename!.trim()}`))
  const version = slide.updated_at ? String(new Date(slide.updated_at).getTime()) : undefined
  return { url: safeUrl(raw), version }
}

const HomeHero = () => {
  const t = useT()
  const dir = useDir()
  const [photoFailed, setPhotoFailed] = useState(false)
  const { data: slides, isLoading } = useQuery<Slide[]>('home-hero-slides', () => slideshowAPI.getAll(true), {
    retry: 1,
    staleTime: 10 * 60 * 1000,
  })
  const photo = photoFailed ? null : heroPhotoFrom(slides)
  // Keep the photo's place while the slides load, so the text does not jump on phones.
  const framed = Boolean(photo) || isLoading

  return (
    <section aria-labelledby="home-hero-title" className="relative isolate overflow-hidden bg-primary-950 text-white">
      {framed && (
        <div className="relative h-64 bg-primary-900 sm:h-80 lg:absolute lg:inset-y-0 lg:end-0 lg:h-auto lg:w-[60%]">
          {photo && <img
            src={sized(photo.url, 1200, photo.version)}
            srcSet={`${sized(photo.url, 800, photo.version)} 800w, ${sized(photo.url, 1200, photo.version)} 1200w`}
            sizes="(min-width: 1024px) 60vw, 100vw"
            alt=""
            {...{ fetchpriority: 'high' } /* React 18.2 does not know fetchPriority yet; the lowercase attribute passes through */}
            decoding="async"
            onError={() => setPhotoFailed(true)}
            className="h-full w-full object-cover"
          />}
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
