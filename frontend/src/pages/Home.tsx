/**
 * Homepage, one idea per section, grounds alternating:
 *   hero (real field photo, h1, donation widget) → trust strip → projects →
 *   where your gift goes (navy) → programs → sponsorship → zakat calculator →
 *   stories, testimonials, events, gallery (each only when there is content) →
 *   questions. Layout's ClosingCta ends the page; do not add a donate band here.
 * The impact figures stay behind the admin toggle `home_impact_enabled`.
 */
import { useEffect, useRef, useState } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Play,
  Star,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
  MapPin,
} from 'lucide-react'
import { donationsAPI, storiesAPI, eventsAPI, testimonialsAPI, getStaticFileUrl, galleryAPI, programCategoriesAPI } from '../utils/api'
import { getOptimizedImageUrl, IMAGE_WIDTHS } from '../utils/mediaHelpers'
import SEOHead from '../components/SEOHead'
import { getFaqJsonLd } from '../utils/seo'
import type { DonationStats, Event, ProgramCategory, Story, Testimonial } from '../types'
import LazyVideo from '../components/LazyVideo'
import VideoThumbnail, { PlayableVideo } from '../components/VideoThumbnail'
import CampaignPopup from '../components/CampaignPopup'
import { OpenAppeals, FieldProjects } from '../components/home/HomeProjects'
import TrustStrip from '../components/trust/TrustStrip'
import GiftJourney from '../components/trust/GiftJourney'
import HomeHero from '../components/home/HomeHero'
import SponsorInvite from '../components/home/SponsorInvite'
import ZakatInvite from '../components/home/ZakatInvite'
import WhoWeAre from '../components/home/WhoWeAre'
import MonthlyGiving from '../components/home/MonthlyGiving'
import WaysToHelp from '../components/home/WaysToHelp'
import HomeFaq, { useHomeFaqs } from '../components/home/HomeFaq'
import { useSiteSettings } from '../hooks/useSiteSettings'
import { defineMessages, useDir, useFormat, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  // Impact numbers (admin toggle)
  sinceWeStarted: { en: 'Since we started', ar: 'منذ انطلاقتنا' },
  mealsProvided: { en: 'Meals provided', ar: 'وجبات قُدِّمت' },
  familiesSupported: { en: 'Families supported', ar: 'أسر دعمناها' },
  orphansCaredFor: { en: 'Orphans cared for', ar: 'أيتام شملتهم رعايتنا' },
  totalRaised: { en: 'Total raised', ar: 'إجمالي ما جُمع' },

  // SEO
  seoDescription: {
    en: 'MyZakat (Zakat Distribution Foundation) is a US 501(c)(3) nonprofit. Give your zakat and sadaqah online, calculate your zakat, and see photos from the projects you fund.',
    ar: 'MyZakat (مؤسسة توزيع الزكاة) جمعية أمريكية غير ربحية مسجّلة وفق البند 501(c)(3). أدِّ زكاتك وصدقتك عبر الإنترنت، واحسب زكاتك، وشاهد صورًا من المشاريع التي تموّلها.',
  },

  // Sections
  ourPrograms: { en: 'Our programs', ar: 'برامجنا' },
  programsLead: { en: 'Choose the kind of aid you want to fund.', ar: 'اختر نوع العون الذي تريد أن تموّله.' },
  allPrograms: { en: 'All programs', ar: 'جميع البرامج' },
  seeProgram: { en: 'See the program', ar: 'اطّلع على البرنامج' },
  storiesTitle: { en: 'Stories from the field', ar: 'قصص من الميدان' },
  allStories: { en: 'All stories', ar: 'جميع القصص' },
  readStory: { en: 'Read the story', ar: 'اقرأ القصة' },
  eventsTitle: { en: 'Upcoming events', ar: 'الفعاليات القادمة' },
  allEvents: { en: 'All events', ar: 'جميع الفعاليات' },
  today: { en: 'Today', ar: 'اليوم' },
  testimonialsTitle: { en: 'What donors say', ar: 'آراء المتبرعين' },
  testimonialVideo: { en: '{name}’s testimonial', ar: 'شهادة {name}' },
  rated: { en: 'Rated {rating} out of 5', ar: 'التقييم: {rating} من 5' },
  quote: { en: '“{text}”', ar: '«{text}»' },

  // Gallery
  galleryTitle: { en: 'Photos and videos from our work', ar: 'صور ومقاطع فيديو من عملنا' },
  playVideo: { en: 'Play video {n}', ar: 'تشغيل الفيديو {n}' },
  openPhoto: { en: 'Open photo {n}', ar: 'فتح الصورة {n}' },
  showAll: { en: 'Show all ({count})', ar: 'عرض الكل ({count})' },
  galleryDialog: { en: 'Gallery, item {n} of {total}', ar: 'معرض الصور، العنصر {n} من {total}' },
  previous: { en: 'Previous', ar: 'السابق' },
  galleryImage: { en: 'Gallery image {n}', ar: 'صورة المعرض {n}' },
  counter: { en: '{n} / {total}', ar: '{n} من {total}' },
})

interface GalleryItem {
  id: number
  media_filename: string
  thumbnail_url?: string | null
}

/** Number of gallery tiles shown before "Show all" (two rows on desktop, three on phones). */
const GALLERY_PREVIEW_COUNT = 6

// Helper to append width param to a URL for optimization
const withWidth = (url: string | null, width: number): string | null => {
  if (!url || url.startsWith('http://') || url.startsWith('https://')) return url
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}w=${width}`
}

// Helper to get category media - checks video first, then image
const getCategoryMedia = (category: ProgramCategory) => {
  if (category.video_filename) {
    const videoUrl = getStaticFileUrl(`/api/uploads/program_categories/${category.video_filename}`)
    return { url: videoUrl, type: 'video' as const }
  }
  if (category.image_url) {
    return { url: category.image_url, type: 'image' as const }
  }
  return { url: null, type: 'image' as const }
}

// Story videos are served from /api/uploads/stories/ (or are already full S3 URLs)
const getStoryVideoUrl = (videoFilename?: string) => {
  if (!videoFilename) return null
  if (videoFilename.startsWith('http://') || videoFilename.startsWith('https://')) return videoFilename
  return getStaticFileUrl(`/api/uploads/stories/${videoFilename}`)
}

const getTestimonialVideoUrl = (videoFilename?: string) => {
  if (!videoFilename) return null
  return getStaticFileUrl(`/api/uploads/testimonials/${videoFilename}`)
}

/** Section heading row: one-line h2, optional one-sentence lead, optional "View all" link on the end side. */
const SectionHead = ({ id, title, lead, viewAll }: { id: string; title: string; lead?: string; viewAll?: { to: string; label: string } }) => (
  <div className="section-head">
    <div>
      <h2 id={id} className="section-title">{title}</h2>
      {lead && <p className="section-lead">{lead}</p>}
    </div>
    {viewAll && (
      <Link to={viewAll.to} className="link inline-flex items-center gap-1 shrink-0">
        {viewAll.label} <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </Link>
    )}
  </div>
)

// Card title link whose ::after covers the whole card, so the card is clickable
// with a single link (no nested links/buttons). Media buttons sit above it with z-10.
const STRETCHED_LINK = 'after:absolute after:inset-0 after:content-[""] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary-600 focus-visible:after:rounded-2xl'

const hideOnError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.display = 'none'
}

// Helper function to get media URL - check if it's a filename or URL
const getMediaUrl = (filename: string): { url: string; isVideo: boolean } => {
  if (filename.startsWith('http://') || filename.startsWith('https://')) {
    const urlParts = filename.split('/')
    const actualFilename = urlParts[urlParts.length - 1]
    const isVideo = filename.includes('/videos/') ||
                   filename.includes('youtube.com') ||
                   filename.includes('youtu.be') ||
                   filename.includes('vimeo.com') ||
                   actualFilename.match(/\.(mp4|webm|ogg|avi|mov)$/i)
    return { url: filename, isVideo: !!isVideo }
  }
  const isVideo = filename.match(/\.(mp4|webm|ogg|avi|mov)$/i)
  const url = isVideo
    ? getStaticFileUrl(`/api/uploads/media/videos/${filename}`)
    : getStaticFileUrl(`/api/uploads/media/images/${filename}`)
  return { url, isVideo: !!isVideo }
}

const Home = () => {
  const t = useT()
  const locale = useLocale()
  const { number, money, tag } = useFormat()
  const faqs = useHomeFaqs()
  const { settings, get: getSetting } = useSiteSettings()

  const queryOptions = { retry: 1, staleTime: 5 * 60 * 1000 }
  // Only the impact figures read the stats; nothing else on the page waits for them.
  const { data: donationStats } = useQuery('donation-stats', donationsAPI.getStats, queryOptions)
  const { data: categories } = useQuery<ProgramCategory[]>('program-categories', () => programCategoriesAPI.getAll(true), queryOptions)
  const { data: featuredStories } = useQuery<Story[]>('featured-stories', () => storiesAPI.getAll(true, false), queryOptions)
  const { data: upcomingEvents } = useQuery<Event[]>('upcoming-events', () => eventsAPI.getAll(true), queryOptions)
  const { data: testimonials } = useQuery<Testimonial[]>('testimonials', () => testimonialsAPI.getAll(true), queryOptions)
  const { data: galleryItems } = useQuery<GalleryItem[]>('public-gallery', () => galleryAPI.getAll(true), queryOptions)

  // Hidden until the settings say otherwise, so figures never flash when the admin has turned them off.
  const homeImpactEnabled = Array.isArray(settings) && getSetting('home_impact_enabled') !== 'false'
  // The stats endpoint also returns total_raised, which the DonationStats type does not declare.
  const stats = donationStats as (DonationStats & { total_raised?: number }) | undefined
  const totalRaised = stats?.total_raised || 0
  const impactStats = [
    { raw: stats?.impact?.meals || 0, value: number(stats?.impact?.meals || 0), label: t(M.mealsProvided) },
    { raw: stats?.impact?.families || 0, value: number(stats?.impact?.families || 0), label: t(M.familiesSupported) },
    { raw: stats?.impact?.orphans || 0, value: number(stats?.impact?.orphans || 0), label: t(M.orphansCaredFor) },
    {
      raw: totalRaised,
      value: locale === 'ar' ? money(Math.round(totalRaised * 100)) : `$${totalRaised.toLocaleString('en-US')}`,
      label: t(M.totalRaised),
    },
  ].filter((stat) => stat.raw > 0) // never "0 meals"

  // The optional sections after the zakat block alternate grounds among themselves,
  // whichever of them have content; the questions take the next ground.
  const hasStories = !!featuredStories && featuredStories.length > 0
  const hasTestimonials = !!testimonials && testimonials.length > 0
  const hasEvents = !!upcomingEvents && upcomingEvents.length > 0
  const hasGallery = !!galleryItems && galleryItems.length > 0
  // The team at work, for "Who we are": the first gallery photo (not a video).
  const teamPhoto = (() => {
    const first = galleryItems?.map((item) => getMediaUrl(item.media_filename)).find((m) => !m.isVideo && m.url)
    if (!first) return null
    // Our upload server resizes on ?w=, absolute URL or not.
    return first.url.includes('/api/uploads/') ? `${first.url}${first.url.includes('?') ? '&' : '?'}w=1000` : first.url
  })()
  const GROUNDS = ['section-alt', 'section'] as const
  let groundIndex = 0
  const nextGround = () => GROUNDS[groundIndex++ % 2]
  const storiesGround = hasStories ? nextGround() : 'section'
  const testimonialsGround = hasTestimonials ? nextGround() : 'section'
  const eventsGround = hasEvents ? nextGround() : 'section'
  const galleryGround = hasGallery ? nextGround() : 'section'
  const helpGround = nextGround()
  const faqGround = nextGround()

  return (
    <div className="min-h-screen">
      <CampaignPopup />
      <SEOHead description={t(M.seoDescription)} canonicalPath="/" jsonLd={getFaqJsonLd(faqs)} />

      {/* Real field photo, the page h1, one fact, the donation widget. */}
      <HomeHero />

      {/* Five checkable facts, right under the first screen. */}
      <div className="border-b border-gray-200 bg-white">
        <div className="section-container py-5">
          <TrustStrip className="justify-center" />
        </div>
      </div>

      {/* Who we are, our mission, and the 100% promise. */}
      <WhoWeAre className="section-alt" photoUrl={teamPhoto} />

      {/* What you can still give to: open donation appeals. */}
      <OpenAppeals className="section" />

      {/* Impact numbers (admin toggle: home_impact_enabled) */}
      {homeImpactEnabled && impactStats.length > 0 && (
        <section className="section-alt" aria-labelledby="home-impact-title">
          <div className="section-container">
            <h2 id="home-impact-title" className="eyebrow mb-6">{t(M.sinceWeStarted)}</h2>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              {impactStats.map((stat) => (
                <div key={stat.label}>
                  <dt className="text-sm text-gray-600">{stat.label}</dt>
                  <dd className="mt-1 text-3xl font-bold text-gray-900">{stat.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {/* The thread: you give, we deliver, you see the result. */}
      <GiftJourney headingId="home-journey-title" />

      {/* What has been done: every project with photos or videos from the field. */}
      <FieldProjects className="section" />

      {/* Programs */}
      {categories && categories.length > 0 && (
        <section className="section-alt" aria-labelledby="home-programs-title">
          <div className="section-container">
            <SectionHead
              id="home-programs-title"
              title={t(M.ourPrograms)}
              lead={t(M.programsLead)}
              viewAll={{ to: '/programs', label: t(M.allPrograms) }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {categories.map((category) => {
                const media = getCategoryMedia(category)
                return (
                  <article key={category.id} className="card-media group relative">
                    <div className="relative aspect-[3/2] overflow-hidden bg-sand-200">
                      {media.type === 'video' && media.url ? (
                        <div className="relative z-10 h-full">
                          <PlayableVideo videoSrc={media.url} title={category.title} className="w-full h-full" />
                        </div>
                      ) : media.url ? (
                        <img
                          src={withWidth(media.url, IMAGE_WIDTHS.CARD) || media.url}
                          alt=""
                          className="photo-zoom w-full h-full object-cover"
                          loading="lazy"
                          onError={hideOnError}
                        />
                      ) : null}
                    </div>

                    <div className="card-body">
                      <h3 className="card-title" dir="auto">
                        <Link to={`/categories/${category.slug}`} className={`hover:text-primary-700 ${STRETCHED_LINK}`}>
                          {category.title}
                        </Link>
                      </h3>
                      {category.impact_text && (
                        <p className="mt-2"><span className="badge-primary" dir="auto">{category.impact_text}</span></p>
                      )}
                      <p className="mt-2 text-gray-600 line-clamp-2" dir="auto">
                        {category.short_description || category.description || ''}
                      </p>
                      <span className="mt-auto pt-4 text-sm font-medium text-primary-700 inline-flex items-center gap-1" aria-hidden="true">
                        {t(M.seeProgram)} <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Monthly sponsorship: orphans and families. */}
      <SponsorInvite categories={categories} className="section" />

      {/* A monthly gift, at the amount the donor chooses. */}
      <MonthlyGiving className="section-alt" />

      {/* What zakat is, and the calculator. */}
      <ZakatInvite className="section" />

      {/* Stories */}
      {hasStories && (
        <section className={storiesGround} aria-labelledby="home-stories-title">
          <div className="section-container">
            <SectionHead id="home-stories-title" title={t(M.storiesTitle)} viewAll={{ to: '/stories', label: t(M.allStories) }} />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredStories!.slice(0, 3).map((story) => {
                const imageUrl = getOptimizedImageUrl(story.image_filename, IMAGE_WIDTHS.CARD, 'stories')
                const videoUrl = getStoryVideoUrl(story.video_filename)

                return (
                  <article key={story.id} className="card-media group relative">
                    {(imageUrl || videoUrl) && (
                      <div className="relative aspect-[3/2] overflow-hidden bg-sand-200">
                        {videoUrl ? (
                          <div className="relative z-10 h-full">
                            <PlayableVideo videoSrc={videoUrl} poster={imageUrl || undefined} title={story.title} className="w-full h-full" />
                          </div>
                        ) : (
                          <img
                            src={imageUrl || ''}
                            alt=""
                            className="photo-zoom w-full h-full object-cover"
                            loading="lazy"
                            onError={hideOnError}
                          />
                        )}
                      </div>
                    )}

                    <div className="card-body">
                      <h3 className="card-title line-clamp-2" dir="auto">
                        <Link to={`/stories/${story.id}`} className={`hover:text-primary-700 ${STRETCHED_LINK}`}>
                          {story.title}
                        </Link>
                      </h3>
                      <p className="mt-2 text-gray-600 line-clamp-3" dir="auto">
                        {story.summary || story.content || ''}
                      </p>
                      <span className="mt-auto pt-4 text-sm font-medium text-primary-700 inline-flex items-center gap-1" aria-hidden="true">
                        {t(M.readStory)} <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Testimonials (only when there are some) */}
      {hasTestimonials && (
        <section className={testimonialsGround} aria-labelledby="home-testimonials-title">
          <div className="section-container">
            <SectionHead id="home-testimonials-title" title={t(M.testimonialsTitle)} />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials!.slice(0, 3).map((testimonial) => {
                const imageUrl = getOptimizedImageUrl(testimonial.image, IMAGE_WIDTHS.THUMB, 'testimonials')
                const videoUrl = getTestimonialVideoUrl(testimonial.video_filename)
                const rating = testimonial.rating ? Math.max(0, Math.min(5, Math.round(testimonial.rating))) : 0

                return (
                  <figure key={testimonial.id} className="card flex flex-col">
                    {videoUrl && (
                      <div className="mb-5 rounded-lg overflow-hidden bg-gray-900 aspect-video">
                        <PlayableVideo videoSrc={videoUrl} title={t(M.testimonialVideo, { name: testimonial.name })} className="w-full h-full" />
                      </div>
                    )}
                    {rating > 0 && (
                      <div className="flex mb-4" role="img" aria-label={t(M.rated, { rating })}>
                        {Array.from({ length: rating }).map((_, i) => (
                          <Star key={i} className="w-4 h-4 text-amber-500 fill-current" aria-hidden="true" />
                        ))}
                      </div>
                    )}
                    <blockquote className="text-gray-700 leading-relaxed flex-1" dir="auto">
                      <p>{t(M.quote, { text: testimonial.text })}</p>
                    </blockquote>
                    <figcaption className="mt-5 pt-4 border-t border-gray-100 flex items-center gap-3">
                      {!videoUrl && imageUrl && (
                        <img src={imageUrl} alt="" className="w-12 h-12 rounded-full object-cover" loading="lazy" onError={hideOnError} />
                      )}
                      <span>
                        <span className="block font-semibold text-gray-900">{testimonial.name}</span>
                        {testimonial.country && (
                          <span className="block text-sm text-gray-500">{testimonial.country}</span>
                        )}
                      </span>
                    </figcaption>
                  </figure>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Upcoming events (only when there are some) */}
      {hasEvents && (
        <section className={eventsGround} aria-labelledby="home-events-title">
          <div className="section-container">
            <SectionHead id="home-events-title" title={t(M.eventsTitle)} viewAll={{ to: '/events', label: t(M.allEvents) }} />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {upcomingEvents!.slice(0, 3).map((event) => {
                const eventDate = new Date(event.date)
                const isToday = eventDate.toDateString() === new Date().toDateString()
                const imageUrl = getOptimizedImageUrl(event.image, IMAGE_WIDTHS.CARD, 'events')

                return (
                  <article key={event.id} className="card-media group relative">
                    {imageUrl && (
                      <div className="relative aspect-[3/2] overflow-hidden bg-sand-200">
                        <img src={imageUrl} alt="" className="photo-zoom w-full h-full object-cover" loading="lazy" onError={hideOnError} />
                        {isToday && (
                          <span className="badge-danger absolute top-3 start-3 shadow-sm">{t(M.today)}</span>
                        )}
                      </div>
                    )}

                    <div className="card-body">
                      <h3 className="card-title" dir="auto">
                        <Link to={`/events/${event.id}`} className={`hover:text-primary-700 ${STRETCHED_LINK}`}>
                          {event.title}
                        </Link>
                      </h3>
                      <p className="mt-2 text-gray-600 line-clamp-2" dir="auto">{event.description}</p>
                      <div className="mt-4 space-y-1.5 text-sm text-gray-600">
                        <p className="flex items-center">
                          <Calendar className="w-4 h-4 me-2 text-gray-500 flex-shrink-0" aria-hidden="true" />
                          {eventDate.toLocaleDateString(tag, {
                            weekday: 'short',
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric'
                          })}
                        </p>
                        {event.location && (
                          <p className="flex items-center">
                            <MapPin className="w-4 h-4 me-2 text-gray-500 flex-shrink-0" aria-hidden="true" />
                            <span className="truncate" dir="auto">{event.location}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Gallery (hidden when there is nothing to show) */}
      {hasGallery && <GallerySection items={galleryItems!} className={galleryGround} />}

      {/* Volunteer, hold a fundraiser, apply for funding, spread the word. */}
      <WaysToHelp className={helpGround} />

      {/* The questions behind the FAQ JSON-LD, collapsed. */}
      <HomeFaq className={faqGround} />
    </div>
  )
}

const GallerySection = ({ items, className }: { items: GalleryItem[]; className: string }) => {
  const [selectedMediaIndex, setSelectedMediaIndex] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const t = useT()
  const dir = useDir()

  const processedItems = items.map((item) => {
    const mediaInfo = getMediaUrl(item.media_filename)
    // For image gallery items, append ?w= for thumbnail optimization
    const thumbUrl = !mediaInfo.isVideo && mediaInfo.url && !mediaInfo.url.startsWith('http://') && !mediaInfo.url.startsWith('https://')
      ? `${mediaInfo.url}${mediaInfo.url.includes('?') ? '&' : '?'}w=${IMAGE_WIDTHS.THUMB}`
      : mediaInfo.url
    return {
      id: item.id,
      url: mediaInfo.url,
      type: mediaInfo.isVideo ? 'video' : 'image' as 'image' | 'video',
      thumbnail: mediaInfo.isVideo ? (item.thumbnail_url || null) : thumbUrl, // backend-generated thumbnail for videos
    }
  })

  const selectedMedia = selectedMediaIndex !== null ? processedItems[selectedMediaIndex] : null
  const isOpen = selectedMedia !== null

  const goToPrevious = () => {
    if (selectedMediaIndex === null) return
    setSelectedMediaIndex(selectedMediaIndex > 0 ? selectedMediaIndex - 1 : processedItems.length - 1)
  }

  const goToNext = () => {
    if (selectedMediaIndex === null) return
    setSelectedMediaIndex(selectedMediaIndex < processedItems.length - 1 ? selectedMediaIndex + 1 : 0)
  }

  const close = () => setSelectedMediaIndex(null)

  // Move focus into the viewer when it opens, and back to the tile that opened it when it closes.
  useEffect(() => {
    if (isOpen) {
      dialogRef.current?.focus()
    } else if (openerRef.current) {
      openerRef.current.focus()
      openerRef.current = null
    }
  }, [isOpen])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (selectedMediaIndex === null) return
    const back = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft'
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    if (e.key === back) goToPrevious()
    if (e.key === forward) goToNext()
    if (e.key === 'Escape') close()
  }

  const visibleItems = showAll ? processedItems : processedItems.slice(0, GALLERY_PREVIEW_COUNT)
  const hiddenCount = processedItems.length - visibleItems.length

  return (
    <section id="our-work-in-action" className={`${className} scroll-mt-20`} aria-labelledby="home-gallery-title">
      <div className="section-container">
        <SectionHead id="home-gallery-title" title={t(M.galleryTitle)} />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {visibleItems.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className="group relative aspect-[4/3] bg-sand-200 rounded-2xl overflow-hidden"
              onClick={(e) => {
                openerRef.current = e.currentTarget
                setSelectedMediaIndex(index)
              }}
              aria-label={item.type === 'video' ? t(M.playVideo, { n: index + 1 }) : t(M.openPhoto, { n: index + 1 })}
            >
              {item.type === 'video' ? (
                item.thumbnail ? (
                  <img src={item.thumbnail} alt="" className="photo-zoom w-full h-full object-cover" loading="lazy" onError={hideOnError} />
                ) : (
                  <VideoThumbnail videoSrc={item.url} className="w-full h-full" alt="" />
                )
              ) : (
                <img src={item.thumbnail || item.url} alt="" className="photo-zoom w-full h-full object-cover" loading="lazy" onError={hideOnError} />
              )}
              {item.type === 'video' && item.thumbnail && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/20" aria-hidden="true">
                  <span className="bg-white/90 rounded-full p-3 shadow-md">
                    <Play className="w-7 h-7 text-primary-700 ms-0.5" />
                  </span>
                </span>
              )}
            </button>
          ))}
        </div>

        {hiddenCount > 0 && (
          <div className="mt-6 text-center">
            <button type="button" className="btn-secondary" onClick={() => setShowAll(true)}>
              {t(M.showAll, { count: processedItems.length })}
            </button>
          </div>
        )}

        {/* Media viewer with navigation */}
        {selectedMedia && selectedMediaIndex !== null && (
          <div
            ref={dialogRef}
            className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4 outline-none"
            role="dialog"
            aria-modal="true"
            aria-label={t(M.galleryDialog, { n: selectedMediaIndex + 1, total: processedItems.length })}
            onClick={close}
            onKeyDown={handleKeyDown}
            tabIndex={-1}
          >
            <div className="relative max-w-6xl max-h-full w-full flex items-center">
              {processedItems.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    goToPrevious()
                  }}
                  className="absolute start-4 text-white bg-black/50 rounded-full p-3 hover:bg-black/75 transition-colors z-10"
                  aria-label={t(M.previous)}
                >
                  <ChevronLeft className="w-8 h-8" aria-hidden="true" />
                </button>
              )}

              <div className="flex-1 flex items-center justify-center">
                {selectedMedia.type === 'video' ? (
                  <div className="aspect-video bg-black rounded-lg overflow-hidden w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
                    <LazyVideo src={selectedMedia.url} className="w-full h-full" controls={true} autoPlay={true} playsInline={true} />
                  </div>
                ) : (
                  <img
                    src={selectedMedia.url}
                    alt={t(M.galleryImage, { n: selectedMediaIndex + 1 })}
                    className="max-w-full max-h-[90vh] object-contain rounded-lg"
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
              </div>

              {processedItems.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    goToNext()
                  }}
                  className="absolute end-4 text-white bg-black/50 rounded-full p-3 hover:bg-black/75 transition-colors z-10"
                  aria-label={t(C.next)}
                >
                  <ChevronRight className="w-8 h-8" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={close}
                className="absolute top-4 end-4 text-white bg-black/50 rounded-full p-2.5 hover:bg-black/75 transition-colors z-10"
                aria-label={t(C.close)}
              >
                <X className="w-6 h-6" aria-hidden="true" />
              </button>

              {processedItems.length > 1 && (
                <div className="absolute bottom-4 inset-x-0 mx-auto w-fit text-white bg-black/50 rounded-full px-4 py-2 text-sm">
                  {t(M.counter, { n: selectedMediaIndex + 1, total: processedItems.length })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

export default Home
