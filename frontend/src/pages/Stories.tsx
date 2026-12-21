import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Play } from 'lucide-react'
import { clsx } from 'clsx'
import { storiesAPI } from '../utils/api'
import { getOptimizedImageUrl, IMAGE_WIDTHS } from '../utils/mediaHelpers'
import type { Story } from '../types'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  pageTitle: { en: 'Stories from the field', ar: 'قصص من الميدان' },
  pageLead: {
    en: 'News from the places where we work, and the families your support reaches there.',
    ar: 'أخبار من الأماكن التي نعمل فيها، ومن الأسر التي يصلها دعمكم هناك.',
  },
  seoTitle: { en: 'Stories from the field', ar: 'قصص من الميدان' },
  seoDescription: {
    en: 'Stories from the places where MyZakat works, and from the families that zakat and sadaqah reach there.',
    ar: 'قصص من الأماكن التي تعمل فيها MyZakat، ومن الأسر التي تصلها الزكاة والصدقات هناك.',
  },
  loading: { en: 'Loading stories', ar: 'جارٍ تحميل القصص' },
  loadError: { en: 'We could not load the stories. Please try again later.', ar: 'تعذّر تحميل القصص. يُرجى المحاولة لاحقًا.' },
  moreStories: { en: 'More stories', ar: 'مزيد من القصص' },
  allStories: { en: 'All stories', ar: 'جميع القصص' },
  noStories: { en: 'We haven’t published any stories yet.', ar: 'لم ننشر أي قصة بعد.' },
  seeProjects: { en: 'In the meantime, see the photos from our completed projects.', ar: 'وإلى ذلك الحين، شاهد صور مشاريعنا المنجزة.' },
  projectsLink: { en: 'Our projects', ar: 'مشاريعنا' },
  featured: { en: 'Featured', ar: 'قصة مميزة' },
  video: { en: 'Video', ar: 'فيديو' },
  readStory: { en: 'Read the story', ar: 'اقرأ القصة' },
})

const Stories = () => {
  const t = useT()
  const { data: stories, isLoading, error } = useQuery('public-stories', () =>
    storiesAPI.getAll(true, false), // active stories, featured or not
  )

  const seo = <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/stories" />
  const header = (
    <PageHeader crumbs={[{ to: '/about', label: t(C.about) }]} title={t(M.pageTitle)} description={t(M.pageLead)} />
  )

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white">
        {seo}
        {header}
        <div className="flex items-center justify-center py-20" role="status">
          <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary-600" aria-hidden="true" />
          <span className="sr-only">{t(M.loading)}</span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white">
        {seo}
        {header}
        <div className="section-container section">
          <p className="alert-error" role="alert">{t(M.loadError)}</p>
        </div>
      </div>
    )
  }

  const list = (Array.isArray(stories) ? stories : []) as Story[]
  const featured = list.filter((story) => story.is_featured)
  const regular = list.filter((story) => !story.is_featured)

  return (
    <div className="min-h-screen bg-white">
      {seo}
      {header}

      <div className="section-container section space-y-14">
        {/* Featured stories lead, each across the full width (never repeated below). */}
        {featured.length > 0 && (
          <div className="space-y-8">
            {featured.map((story) => (
              <StoryCard key={story.id} story={story} featured />
            ))}
          </div>
        )}

        {regular.length > 0 && (
          <section aria-labelledby="all-stories">
            <h2 id="all-stories" className="section-title mb-8">
              {featured.length > 0 ? t(M.moreStories) : t(M.allStories)}
            </h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {regular.map((story) => (
                <StoryCard key={story.id} story={story} />
              ))}
            </div>
          </section>
        )}

        {list.length === 0 && (
          <div className="card-tinted mx-auto max-w-2xl text-center sm:p-10">
            <h2 className="text-xl font-semibold text-gray-900">{t(M.noStories)}</h2>
            <p className="mt-2 text-gray-700">{t(M.seeProjects)}</p>
            <Link to="/completed-projects" className="btn-secondary mt-5">{t(M.projectsLink)}</Link>
          </div>
        )}
      </div>
    </div>
  )
}

const StoryCard = ({ story, featured = false }: { story: Story; featured?: boolean }) => {
  const t = useT()
  const imageUrl = getOptimizedImageUrl(
    story.image_filename,
    featured ? IMAGE_WIDTHS.HERO : IMAGE_WIDTHS.CARD,
    'stories',
  )

  return (
    <article className={clsx('card-media group relative', featured && 'lg:flex-row')}>
      {imageUrl && (
        <div className={clsx('relative overflow-hidden bg-sand-100', featured ? 'aspect-[3/2] lg:aspect-auto lg:w-3/5 lg:min-h-[24rem]' : 'aspect-[3/2]')}>
          <img
            src={imageUrl}
            alt=""
            loading={featured ? 'eager' : 'lazy'}
            className="photo-zoom absolute inset-0 h-full w-full object-cover"
            crossOrigin={/^https?:\/\//.test(imageUrl) ? 'anonymous' : undefined}
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
          {story.video_filename && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/25" aria-hidden="true">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90">
                <Play className="ms-0.5 h-6 w-6 text-primary-800" />
              </div>
            </div>
          )}
        </div>
      )}

      <div className={clsx('card-body', featured && 'lg:justify-center lg:p-10')}>
        {(featured || story.video_filename) && (
          <div className="mb-3 flex flex-wrap gap-2">
            {featured && <span className="badge-accent">{t(M.featured)}</span>}
            {story.video_filename && <span className="badge-neutral">{t(M.video)}</span>}
          </div>
        )}
        <h3 className={clsx('card-title group-hover:text-primary-700', featured ? 'text-2xl sm:text-3xl' : 'text-xl')} dir="auto">
          <Link
            to={`/stories/${story.id}`}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary-600"
          >
            {story.title}
          </Link>
        </h3>
        {story.summary && (
          <p className={clsx('mt-3 text-gray-600', featured ? 'text-lg' : 'line-clamp-3')} dir="auto">{story.summary}</p>
        )}
        <span className="mt-auto inline-flex items-center gap-1 pt-5 font-semibold text-primary-700" aria-hidden="true">
          {t(M.readStory)} <ArrowRight className="h-4 w-4" />
        </span>
      </div>
    </article>
  )
}

export default Stories
