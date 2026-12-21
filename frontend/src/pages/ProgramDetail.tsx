/**
 * One program (/programs/<slug>): header with its photo, its area in the
 * breadcrumb and a Donate button (/donate?purpose=<title>), its video, what it
 * does (long text starts collapsed), any admin-authored HTML (with its own
 * CSS/JS, injected as is), how a gift travels, and the other programs in the
 * same area.
 */
import { useEffect, useRef } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { programCategoriesAPI, programsAPI, getStaticFileUrl } from '../utils/api'
import { IMAGE_WIDTHS } from '../utils/mediaHelpers'
import type { Program, ProgramCategory } from '../types'
import { PlayableVideo } from '../components/VideoThumbnail'
import SEOHead from '../components/SEOHead'
import PageHeader, { type Crumb } from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import { repairText } from '../components/CompletedProjectCard'
import { CollapsibleHtml, ProgramCard, sizedImage } from './Programs'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  loading: { en: 'Loading', ar: 'جارٍ التحميل' },
  notFound: { en: 'We could not find this program', ar: 'لم نعثر على هذا البرنامج' },
  seeAll: { en: 'See all programs', ar: 'عرض كل البرامج' },
  donate: { en: 'Donate to this program', ar: 'تبرّع لهذا البرنامج' },
  about: { en: 'About this program', ar: 'عن البرنامج' },
  impact: { en: 'Impact', ar: 'الأثر' },
  more: { en: 'More in {title}', ar: 'المزيد في {title}' },
  moreLead: { en: 'Other programs in the same area.', ar: 'برامج أخرى في المجال نفسه.' },
})


const ProgramDetail = () => {
  const { slug } = useParams<{ slug: string }>()
  const jsRef = useRef<HTMLScriptElement | null>(null)
  const cssRef = useRef<HTMLStyleElement | null>(null)
  const t = useT()

  const { data: program, isLoading, error } = useQuery(
    ['program', slug],
    () => programsAPI.getBySlug(slug!),
    {
      enabled: !!slug,
      retry: false,
    }
  )

  // The program's area, for the breadcrumb (same cache as /programs).
  const { data: categories } = useQuery<ProgramCategory[]>('program-categories', () => programCategoriesAPI.getAll(true), {
    enabled: !!program,
    retry: false,
  })
  const { data: siblings } = useQuery<Program[]>(
    ['category-programs', program?.category_id],
    () => programsAPI.getAll(program?.category_id, true),
    { enabled: !!program?.category_id, retry: false },
  )

  useEffect(() => {
    // Clean up any existing program CSS/JS from previous visits
    const existingStyles = document.querySelectorAll('style[id^="program-css-"]')
    existingStyles.forEach((style) => {
      style.remove()
    })

    const existingScripts = document.querySelectorAll('script[data-program]')
    existingScripts.forEach((script) => {
      script.remove()
    })

    // Inject CSS
    if (program?.css_content) {
      const styleId = `program-css-${program.id}`
      const styleElement = document.createElement('style')
      styleElement.id = styleId
      styleElement.textContent = program.css_content
      document.head.appendChild(styleElement)
      cssRef.current = styleElement
    }

    // Inject JS
    if (program?.js_content) {
      const script = document.createElement('script')
      script.setAttribute('data-program', 'true')
      script.textContent = program.js_content
      document.body.appendChild(script)
      jsRef.current = script
    }

    // Cleanup function
    return () => {
      if (cssRef.current && cssRef.current.parentNode) {
        cssRef.current.parentNode.removeChild(cssRef.current)
        cssRef.current = null
      }

      if (jsRef.current && jsRef.current.parentNode) {
        jsRef.current.parentNode.removeChild(jsRef.current)
        jsRef.current = null
      }
    }
  }, [program])

  const getVideoUrl = (filename?: string) => {
    if (!filename) return null
    if (filename.startsWith('http://') || filename.startsWith('https://')) {
      return filename
    }
    return getStaticFileUrl(`/api/uploads/programs/${filename}`)
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary-600" aria-hidden="true"></div>
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }

  if (error || !program) {
    return (
      <>
        <SEOHead title={t(M.notFound)} noindex />
        <PageHeader title={t(M.notFound)} crumbs={[{ to: '/programs', label: t(C.programs) }]}
          actions={<Link to="/programs" className="btn-secondary">{t(M.seeAll)}</Link>} />
      </>
    )
  }

  const title = repairText(program.title)
  const category = categories?.find((c) => c.id === program.category_id)
  const crumbs: Crumb[] = [{ to: '/programs', label: t(C.programs) }]
  if (category) crumbs.push({ to: `/categories/${category.slug}`, label: repairText(category.title) })
  const videoUrl = getVideoUrl(program.video_filename)
  const imageUrl = sizedImage(program.image_url, IMAGE_WIDTHS.LARGE)
  const donateHref = `/donate?purpose=${encodeURIComponent(program.title)}`
  const html = program.html_content && program.html_content.trim() ? program.html_content : null
  const others = (siblings || []).filter((p) => p.id !== program.id).slice(0, 3)

  return (
    <>
      <SEOHead
        title={title}
        description={program.short_description || undefined}
        canonicalPath={`/programs/${slug}`}
        ogImage={imageUrl || undefined}
      />

      <PageHeader
        crumbs={crumbs}
        eyebrow={category ? repairText(category.title) : undefined}
        title={title}
        description={program.short_description ? repairText(program.short_description) : undefined}
        image={imageUrl && !videoUrl ? { src: imageUrl, alt: '' } : null}
        actions={(
          <>
            <Link to={donateHref} className="btn-primary btn-lg">{t(M.donate)}</Link>
            <Link to="/volunteer" className="btn-ghost">{t(C.volunteer)}</Link>
          </>
        )}
      />

      <section className="section" aria-labelledby="about-title">
        <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
          <div className="min-w-0 space-y-8">
            <h2 id="about-title" className="text-2xl font-semibold text-primary-950 sm:text-3xl">{t(M.about)}</h2>
            {videoUrl && (
              <div className="aspect-video overflow-hidden rounded-2xl bg-primary-950">
                <PlayableVideo videoSrc={videoUrl} title={title} className="h-full w-full" />
              </div>
            )}

            {/* Long text starts collapsed (owner rule). */}
            {program.description && <CollapsibleHtml html={program.description} />}

            {/* Admin-authored HTML (may carry its own CSS/JS): rendered as is. */}
            {html && <div dir="auto" dangerouslySetInnerHTML={{ __html: html }} />}

            {program.impact_text && program.impact_text.trim() && (
              <div className="card-tinted">
                <h3 className="eyebrow">{t(M.impact)}</h3>
                <p className="mt-1 text-lg font-semibold text-gray-900">{program.impact_text}</p>
              </div>
            )}

            <Link to={donateHref} className="btn-primary">{t(M.donate)}</Link>
          </div>

          <aside>
            <div className="lg:sticky lg:top-24">
              <GiftJourney variant="compact" headingId="journey-side" />
            </div>
          </aside>
        </div>
      </section>

      {category && others.length > 0 && (
        <section className="section-alt" aria-labelledby="more-title">
          <div className="section-container">
            <div className="section-head">
              <div>
                <h2 id="more-title" className="section-title">{t(M.more, { title: repairText(category.title) })}</h2>
                <p className="section-lead">{t(M.moreLead)}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {others.map((p) => (
                <ProgramCard
                  key={p.id}
                  to={`/programs/${p.slug}`}
                  title={p.title}
                  summary={p.short_description}
                  image={sizedImage(p.image_url, IMAGE_WIDTHS.THUMB)}
                  video={p.video_filename ? getStaticFileUrl(`/api/uploads/programs/${p.video_filename}`) : null}
                  videoAsThumbnail
                  impact={p.impact_text}
                  donateHref={`/donate?purpose=${encodeURIComponent(p.title)}`}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  )
}

export default ProgramDetail
