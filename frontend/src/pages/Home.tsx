/**
 * Homepage, one idea per section, grounds alternating, kept short on purpose
 * (the owner's "light screens" rule, and the leading zakat sites' eight or so
 * sections):
 *
 *   slideshow + donation widget → trust strip → appeals open today (never an
 *   empty section) → families waiting for a sponsor → who we are → how a gift
 *   travels (navy) → projects done in the field → zakat → stories and
 *   testimonials (each only when there is content) → email sign-up →
 *   questions. Layout's ClosingCta ends the page; do not add a donate band here.
 *
 * Programs, events, the gallery, monthly giving and "ways to help" live on
 * their own pages and in the menu; the widget already offers monthly giving.
 * The impact figures stay behind the admin toggle `home_impact_enabled`.
 */
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Star } from 'lucide-react'
import { donationsAPI, storiesAPI, testimonialsAPI, getStaticFileUrl, galleryAPI } from '../utils/api'
import { getOptimizedImageUrl, IMAGE_WIDTHS } from '../utils/mediaHelpers'
import SEOHead from '../components/SEOHead'
import { getFaqJsonLd } from '../utils/seo'
import type { DonationStats, Story, Testimonial } from '../types'
import { PlayableVideo } from '../components/VideoThumbnail'
import CampaignPopup from '../components/CampaignPopup'
import { OpenAppeals, FieldProjects } from '../components/home/HomeProjects'
import TrustStrip from '../components/trust/TrustStrip'
import GiftJourney from '../components/trust/GiftJourney'
import HomeHero from '../components/home/HomeHero'
import SponsorInvite from '../components/home/SponsorInvite'
import ZakatInvite from '../components/home/ZakatInvite'
import WhoWeAre from '../components/home/WhoWeAre'
import EmailSignup from '../components/home/EmailSignup'
import HomeFaq, { useHomeFaqs } from '../components/home/HomeFaq'
import { useSiteSettings } from '../hooks/useSiteSettings'
import { defineMessages, useFormat, useLocale, useT } from '../i18n'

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
  storiesTitle: { en: 'Stories from the field', ar: 'قصص من الميدان' },
  allStories: { en: 'All stories', ar: 'جميع القصص' },
  readStory: { en: 'Read the story', ar: 'اقرأ القصة' },
  testimonialsTitle: { en: 'What donors say', ar: 'آراء المتبرعين' },
  testimonialVideo: { en: '{name}’s testimonial', ar: 'شهادة {name}' },
  rated: { en: 'Rated {rating} out of 5', ar: 'التقييم: {rating} من 5' },
  quote: { en: '“{text}”', ar: '«{text}»' },
  teamPhotoAlt: { en: 'From our work in the field', ar: 'من عملنا في الميدان' },
})

interface GalleryItem {
  id: number
  media_filename: string
  thumbnail_url?: string | null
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

/** A gallery file name or URL, as a URL, and whether it is a video. */
const getMediaUrl = (filename: string): { url: string; isVideo: boolean } => {
  if (filename.startsWith('http://') || filename.startsWith('https://')) {
    const actualFilename = filename.split('/').pop() || ''
    const isVideo = filename.includes('/videos/')
      || filename.includes('youtube.com')
      || filename.includes('youtu.be')
      || filename.includes('vimeo.com')
      || /\.(mp4|webm|ogg|avi|mov)$/i.test(actualFilename)
    return { url: filename, isVideo }
  }
  const isVideo = /\.(mp4|webm|ogg|avi|mov)$/i.test(filename)
  const url = isVideo
    ? getStaticFileUrl(`/api/uploads/media/videos/${filename}`)
    : getStaticFileUrl(`/api/uploads/media/images/${filename}`)
  return { url, isVideo }
}

const Home = () => {
  const t = useT()
  const locale = useLocale()
  const { number, money } = useFormat()
  const faqs = useHomeFaqs()
  const { settings, get: getSetting } = useSiteSettings()

  const queryOptions = { retry: 1, staleTime: 5 * 60 * 1000 }
  // Only the impact figures read the stats; nothing else on the page waits for them.
  const { data: donationStats } = useQuery('donation-stats', donationsAPI.getStats, queryOptions)
  const { data: featuredStories } = useQuery<Story[]>('featured-stories', () => storiesAPI.getAll(true, false), queryOptions)
  const { data: testimonials } = useQuery<Testimonial[]>('testimonials', () => testimonialsAPI.getAll(true), queryOptions)
  // The gallery is no longer a section here; its first photo is the team at work in "Who we are".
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
  // whichever of them have content; the sign-up and the questions take the next grounds.
  const hasStories = !!featuredStories && featuredStories.length > 0
  const hasTestimonials = !!testimonials && testimonials.length > 0
  const teamPhoto = (() => {
    const first = galleryItems?.map((item) => getMediaUrl(item.media_filename)).find((m) => !m.isVideo && m.url)
    if (!first) return null
    // Our upload server resizes on ?w=, absolute URL or not.
    return first.url.includes('/api/uploads/') ? `${first.url}${first.url.includes('?') ? '&' : '?'}w=1000` : first.url
  })()
  const GROUNDS = ['section', 'section-alt'] as const
  let groundIndex = 0
  const nextGround = () => GROUNDS[groundIndex++ % 2]
  const storiesGround = hasStories ? nextGround() : 'section'
  const testimonialsGround = hasTestimonials ? nextGround() : 'section'
  const signupGround = nextGround()
  const faqGround = nextGround()

  return (
    <div className="min-h-screen">
      <CampaignPopup />
      <SEOHead description={t(M.seoDescription)} canonicalPath="/" jsonLd={getFaqJsonLd(faqs)} />

      {/* The admin's slideshow, the page h1, and the donation widget. */}
      <HomeHero />

      {/* Five checkable facts, right under the first screen. */}
      <div className="border-b border-gray-200 bg-white">
        <div className="section-container py-5">
          <TrustStrip className="justify-center" />
        </div>
      </div>

      {/* What you can give to today: open appeals, and never an empty section. */}
      <OpenAppeals className="section-alt" />

      {/* Families waiting for a monthly sponsor, with what they still need. */}
      <SponsorInvite className="section" />

      {/* Who we are, our mission, and the 100% promise. */}
      <WhoWeAre className="section-alt" photoUrl={teamPhoto} photoAlt={t(M.teamPhotoAlt)} />

      {/* Impact numbers (admin toggle: home_impact_enabled) */}
      {homeImpactEnabled && impactStats.length > 0 && (
        <section className="section" aria-labelledby="home-impact-title">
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

      {/* What zakat is, and the calculator. */}
      <ZakatInvite className="section-alt" />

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
                            alt={story.title}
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

      {/* News from the field: email sign-up with confirmation. */}
      <EmailSignup className={signupGround} />

      {/* The questions behind the FAQ JSON-LD, collapsed. */}
      <HomeFaq className={faqGround} />
    </div>
  )
}

export default Home
