/**
 * A program area (/categories/<slug>): header with its photo and a Donate
 * button (/donate?purpose=<title>), its video, what it is (long text starts
 * collapsed), any admin-authored HTML (with its own CSS/JS, injected as is),
 * and the programs in it, each a photo-led card with its own Donate button.
 */
import { useEffect, useRef } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { programCategoriesAPI, programsAPI, getStaticFileUrl } from '../utils/api'
import { IMAGE_WIDTHS } from '../utils/mediaHelpers'
import type { Program } from '../types'
import { PlayableVideo } from '../components/VideoThumbnail'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import { repairText } from '../components/CompletedProjectCard'
import { CollapsibleHtml, PROGRAM_MESSAGES as PM, ProgramCard, sizedImage } from './Programs'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  loading: { en: 'Loading', ar: 'جارٍ التحميل' },
  notFound: { en: 'We could not find this program area', ar: 'لم نعثر على هذا المجال' },
  seeAll: { en: 'See all programs', ar: 'عرض كل البرامج' },
  about: { en: 'About this area', ar: 'عن هذا المجال' },
  ourImpact: { en: 'Our impact', ar: 'أثرنا' },
  programsIn: { en: 'Programs in {title}', ar: 'برامج {title}' },
  programsLead: {
    en: 'Give to the area as a whole, or to one of its programs.',
    ar: 'تبرّع للمجال كله، أو لأحد برامجه.',
  },
  video: { en: 'Watch', ar: 'شاهد' },
})


const CategoryDetail = () => {
  const { slug } = useParams<{ slug: string }>()
  const jsRef = useRef<HTMLScriptElement | null>(null)
  const cssRef = useRef<HTMLStyleElement | null>(null)
  const t = useT()

  const { data: category, isLoading, error } = useQuery(
    ['category', slug],
    () => programCategoriesAPI.getBySlug(slug!),
    {
      enabled: !!slug,
      retry: false,
    }
  )

  const { data: categoryPrograms } = useQuery<Program[]>(
    ['category-programs', category?.id],
    () => programsAPI.getAll(category?.id, true),
    {
      enabled: !!category?.id,
      retry: false,
    }
  )

  useEffect(() => {
    // Clean up ALL existing category CSS/JS (not just from this category)
    const existingStyles = document.querySelectorAll('style[id^="category-css-"]')
    existingStyles.forEach((style) => {
      style.remove()
    })

    const existingScripts = document.querySelectorAll('script[data-category]')
    existingScripts.forEach((script) => {
      script.remove()
    })

    // Reset refs
    cssRef.current = null
    jsRef.current = null

    // Inject CSS if it exists
    if (category?.css_content) {
      const styleId = `category-css-${category.id}`
      const styleElement = document.createElement('style')
      styleElement.id = styleId
      styleElement.textContent = category.css_content
      document.head.appendChild(styleElement)
      cssRef.current = styleElement
    }

    // Inject JS if it exists
    if (category?.js_content) {
      const script = document.createElement('script')
      script.setAttribute('data-category', 'true')
      script.setAttribute('data-category-id', category.id.toString())
      script.textContent = category.js_content
      document.body.appendChild(script)
      jsRef.current = script
    }

    // Cleanup function - always clean up on unmount or category change
    return () => {
      // Remove CSS
      const stylesToRemove = document.querySelectorAll('style[id^="category-css-"]')
      stylesToRemove.forEach((style) => {
        style.remove()
      })

      // Remove scripts
      const scriptsToRemove = document.querySelectorAll('script[data-category]')
      scriptsToRemove.forEach((script) => {
        script.remove()
      })

      cssRef.current = null
      jsRef.current = null
    }
  }, [category?.id, category?.css_content, category?.js_content])

  const getVideoUrl = (filename?: string) => {
    if (!filename) return null
    if (filename.startsWith('http://') || filename.startsWith('https://')) {
      return filename
    }
    return getStaticFileUrl(`/api/uploads/program_categories/${filename}`)
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary-600" aria-hidden="true"></div>
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }

  if (error || !category) {
    return (
      <>
        <SEOHead title={t(M.notFound)} noindex />
        <PageHeader title={t(M.notFound)} crumbs={[{ to: '/programs', label: t(C.programs) }]}
          actions={<Link to="/programs" className="btn-secondary">{t(M.seeAll)}</Link>} />
      </>
    )
  }

  const title = repairText(category.title)
  const videoUrl = getVideoUrl(category.video_filename)
  const imageUrl = sizedImage(category.image_url, IMAGE_WIDTHS.LARGE)
  const donateHref = `/donate?purpose=${encodeURIComponent(category.title)}`
  const html = category.html_content && category.html_content.trim() ? category.html_content : null

  return (
    <>
      <SEOHead
        title={title}
        description={category.short_description || undefined}
        canonicalPath={`/categories/${slug}`}
        ogImage={imageUrl || undefined}
      />

      <PageHeader
        crumbs={[{ to: '/programs', label: t(C.programs) }]}
        title={title}
        description={category.short_description ? repairText(category.short_description) : undefined}
        image={imageUrl && !videoUrl ? { src: imageUrl, alt: '' } : null}
        actions={<Link to={donateHref} className="btn-primary btn-lg">{t(PM.donateTo, { title })}</Link>}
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
            {category.description && <CollapsibleHtml html={category.description} />}

            {/* Admin-authored HTML (may carry its own CSS/JS): rendered as is. */}
            {html && <div dir="auto" dangerouslySetInnerHTML={{ __html: html }} />}

            {category.impact_text && category.impact_text.trim() && (
              <div className="card-tinted">
                <h3 className="eyebrow">{t(M.ourImpact)}</h3>
                <p className="mt-1 text-lg font-semibold text-gray-900">{category.impact_text}</p>
              </div>
            )}
          </div>

          <aside>
            <div className="lg:sticky lg:top-24">
              <GiftJourney variant="compact" headingId="journey-side" />
            </div>
          </aside>
        </div>
      </section>

      {categoryPrograms && categoryPrograms.length > 0 && (
        <section className="section-alt" aria-labelledby="category-programs-title">
          <div className="section-container">
            <div className="mb-8">
              <h2 id="category-programs-title" className="section-title">{t(M.programsIn, { title })}</h2>
              <p className="section-lead">{t(M.programsLead)}</p>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {categoryPrograms.map((program) => (
                <ProgramCard
                  key={program.id}
                  to={`/programs/${program.slug}`}
                  title={program.title}
                  summary={program.short_description}
                  image={sizedImage(program.image_url, IMAGE_WIDTHS.THUMB)}
                  // A still only: the video plays on the program's page.
                  video={program.video_filename ? getStaticFileUrl(`/api/uploads/programs/${program.video_filename}`) : null}
                  videoAsThumbnail
                  impact={program.impact_text}
                  donateHref={`/donate?purpose=${encodeURIComponent(program.title)}`}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  )
}

export default CategoryDetail
