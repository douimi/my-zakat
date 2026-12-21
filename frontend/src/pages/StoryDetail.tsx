import { useParams, Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { ArrowLeft, Heart } from 'lucide-react'
import { storiesAPI, getStaticFileUrl } from '../utils/api'
import { getOptimizedImageUrl, IMAGE_WIDTHS } from '../utils/mediaHelpers'
import LazyVideo from '../components/LazyVideo'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  allStories: { en: 'All stories', ar: 'جميع القصص' },
  story: { en: 'Story', ar: 'القصة' },
  loading: { en: 'Loading story', ar: 'جارٍ تحميل القصة' },
  notFoundSeo: { en: 'Story not found', ar: 'القصة غير موجودة' },
  notFound: { en: 'We can’t find this story', ar: 'لم نعثر على هذه القصة' },
  notFoundLead: {
    en: 'It may have been removed, or the link may be wrong.',
    ar: 'ربما حُذفت، أو أن الرابط غير صحيح.',
  },
  returnToStories: { en: 'See all stories', ar: 'اطّلع على جميع القصص' },
  featured: { en: 'Featured', ar: 'قصة مميزة' },
  helpTitle: { en: 'Support families like this one', ar: 'ادعم أسرًا مثل هذه الأسرة' },
  helpBody: {
    en: 'Your gift is recorded against this story, and you receive a receipt by email.',
    ar: 'يُسجَّل تبرعك باسم هذه القصة، ويصلك إيصال عبر البريد الإلكتروني.',
  },
})

const BackToStories = () => {
  const t = useT()
  return (
    <Link to="/stories" className="link inline-flex items-center gap-1 text-sm">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t(M.allStories)}
    </Link>
  )
}

/** Story videos are served from /api/uploads/stories/, or are already full URLs. */
const getVideoUrl = (videoFilename?: string) => {
  if (!videoFilename) return null
  if (/^https?:\/\//.test(videoFilename)) return videoFilename
  return getStaticFileUrl(`/api/uploads/stories/${videoFilename}`)
}

const StoryDetail = () => {
  const t = useT()
  const { id } = useParams<{ id: string }>()
  const crumbs = [
    { to: '/about', label: t(C.about) },
    { to: '/stories', label: t(C.stories) },
  ]

  const { data: story, isLoading, error } = useQuery(
    ['story', id],
    () => storiesAPI.getById(Number(id!)),
    { enabled: !!id, retry: false },
  )

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white" role="status">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary-600" aria-hidden="true" />
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }

  if (error || !story) {
    return (
      <div className="min-h-screen bg-white">
        <SEOHead title={t(M.notFoundSeo)} noindex />
        <PageHeader
          crumbs={crumbs}
          crumbLabel={t(M.notFoundSeo)}
          title={t(M.notFound)}
          description={t(M.notFoundLead)}
          actions={<Link to="/stories" className="btn-secondary">{t(M.returnToStories)}</Link>}
        />
      </div>
    )
  }

  const imageUrl = getOptimizedImageUrl(story.image_filename, IMAGE_WIDTHS.HERO, 'stories')
  const videoUrl = getVideoUrl(story.video_filename)
  const paragraphs = (story.content || '')
    .split('\n')
    .map((p: string) => p.trim())
    .filter(Boolean)
  const donateHref = `/donate?purpose=${encodeURIComponent(story.title)}`

  return (
    <div className="min-h-screen bg-white">
      <SEOHead
        title={story.title}
        description={story.summary || undefined}
        canonicalPath={`/stories/${story.id}`}
        ogType="article"
        ogImage={imageUrl && /^https?:\/\//.test(imageUrl) ? imageUrl : undefined}
      />
      <PageHeader
        crumbs={crumbs}
        crumbLabel={t(M.story)}
        eyebrow={story.is_featured ? t(M.featured) : undefined}
        title={<span dir="auto">{story.title}</span>}
        description={story.summary ? <span dir="auto">{story.summary}</span> : undefined}
      />

      <div className="section">
        <div className="section-container max-w-4xl">
          {/* The story's video (playable) or its photo, full width. */}
          {(videoUrl || imageUrl) && (
            <div className="relative mb-10 aspect-video overflow-hidden rounded-3xl bg-sand-100">
              {videoUrl ? (
                <LazyVideo src={videoUrl} poster={imageUrl ?? undefined} className="h-full w-full" controls autoPlay={false} playsInline />
              ) : (
                <img
                  src={imageUrl!}
                  alt=""
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              )}
            </div>
          )}

          {paragraphs.length > 0 && (
            <div className="prose prose-lg mx-auto" dir="auto">
              {paragraphs.map((paragraph: string, index: number) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )}

          {/* The story text asks readers to give: the link it refers to, recorded against this story. */}
          <div className="card-tinted mx-auto mt-12 flex max-w-[65ch] flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="card-title">{t(M.helpTitle)}</h2>
              <p className="mt-1 text-sm text-gray-700">{t(M.helpBody)}</p>
            </div>
            <Link to={donateHref} className="btn-primary shrink-0 gap-2">
              <Heart className="h-4 w-4" aria-hidden="true" /> {t(C.donate)}
            </Link>
          </div>

          <div className="mx-auto mt-8 max-w-[65ch]">
            <BackToStories />
          </div>
        </div>
      </div>
    </div>
  )
}

export default StoryDetail
