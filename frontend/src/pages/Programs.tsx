/**
 * /programs: the areas we fund (program categories), each a photo-led card
 * that opens the area's page, with a Donate button that pre-selects it
 * (/donate?purpose=<title>). Below, the bridge to specific projects, where a
 * gift can be followed to the photos from the field.
 *
 * Also exports ProgramCard, shared with the category and program pages.
 */
import { Fragment, useState, type ReactNode } from 'react'
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Camera, Heart, HeartHandshake } from 'lucide-react'
import { programCategoriesAPI, getStaticFileUrl } from '../utils/api'
import { IMAGE_WIDTHS } from '../utils/mediaHelpers'
import type { ProgramCategory } from '../types'
import LazyVideo from '../components/LazyVideo'
import VideoThumbnail from '../components/VideoThumbnail'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { isLikelyPhoto, repairText } from '../components/CompletedProjectCard'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

export const PROGRAM_MESSAGES = defineMessages({
  donate: { en: 'Donate', ar: 'تبرّع' },
  donateTo: { en: 'Donate to {title}', ar: 'تبرّع لصالح {title}' },
  explore: { en: 'Learn more', ar: 'اعرف المزيد' },
  readMore: { en: 'Read more', ar: 'اقرأ المزيد' },
  readLess: { en: 'Show less', ar: 'عرض أقل' },
})
const PM = PROGRAM_MESSAGES

const M = defineMessages({
  eyebrow: { en: 'What we fund', ar: 'ما نموّله' },
  title: { en: 'Our programs', ar: 'برامجنا' },
  lead: {
    en: 'The areas your zakat and sadaqah go to. Open one to see its programs, or give to it directly.',
    ar: 'المجالات التي تذهب إليها زكاتك وصدقتك. افتح أيًّا منها لتطّلع على برامجه، أو تبرّع له مباشرة.',
  },
  imageAlt: { en: 'Aid delivered through one of our programs', ar: 'مساعدات قُدّمت ضمن أحد برامجنا' },
  areas: { en: 'Areas we fund', ar: 'مجالات عملنا' },
  loading: { en: 'Loading programs', ar: 'جارٍ تحميل البرامج' },
  loadError: {
    en: 'We could not load the programs. Please try again in a moment.',
    ar: 'تعذّر تحميل البرامج. يُرجى المحاولة بعد قليل.',
  },
  seoTitle: { en: 'Our programs', ar: 'برامجنا' },
  seoDescription: {
    en: 'The areas MyZakat funds with your zakat and sadaqah: emergency relief, clean water, orphan care, food, education and family support.',
    ar: 'المجالات التي تموّلها MyZakat بزكاتك وصدقتك: الإغاثة العاجلة، والمياه النظيفة، ورعاية الأيتام، والغذاء، والتعليم، ودعم الأسر.',
  },
  emptyTitle: { en: 'No programs yet', ar: 'لا توجد برامج بعد' },
  empty: {
    en: 'Programs will appear here once they are added. You can still {link}.',
    ar: 'ستظهر البرامج هنا فور إضافتها، ويمكنك مع ذلك {link}.',
  },
  giveWhereNeeded: { en: 'give where the need is greatest', ar: 'التبرّع حيث تشتد الحاجة' },
  followTitle: { en: 'Follow a gift to the end', ar: 'تابع عطاءك حتى يصل' },
  followLead: {
    en: 'Programs are the areas we work in. Projects are specific distributions you can fund and follow, with photos from the field.',
    ar: 'البرامج هي مجالات عملنا، أما المشاريع فهي توزيعات محددة يمكنك تمويلها ومتابعتها بالصور من الميدان.',
  },
  fundProject: { en: 'Fund a project', ar: 'موّل مشروعًا' },
  fundProjectBody: {
    en: 'Choose a specific appeal and see what it has raised and what it still needs.',
    ar: 'اختر نداءً بعينه، واطّلع على ما جُمع له وما يزال يحتاج إليه.',
  },
  seeDelivered: { en: 'See completed projects', ar: 'المشاريع المنجزة' },
  seeDeliveredBody: {
    en: 'Photos and videos from distributions our field teams have already carried out.',
    ar: 'صور ومقاطع فيديو من توزيعات نفّذتها فرقنا الميدانية.',
  },
})

/** Put React nodes into the `{slot}`s of a translated sentence (word order differs per language). */
const fill = (text: string, slots: Record<string, ReactNode>) =>
  text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <Fragment key={i}>{slots[part]}</Fragment> : part))

/** Our own uploads take a width hint; images on other hosts are used as they are. */
export const sizedImage = (url: string | null | undefined, width: number) => {
  if (!url) return null
  if (url.startsWith('http://') || url.startsWith('https://')) return url
  return `${url}${url.includes('?') ? '&' : '?'}w=${width}`
}

/** Plain-text length past which a description starts collapsed (owner rule: long text collapsed). */
const LONG_TEXT_CHARS = 320

const toPlainText = (html: string) =>
  html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

/** Admin-written HTML: the first lines show, the rest behind "Read more" when it is long. */
export const CollapsibleHtml = ({ html }: { html: string }) => {
  const t = useT()
  const [expanded, setExpanded] = useState(false)
  const long = toPlainText(html).length > LONG_TEXT_CHARS
  return (
    <div>
      <div className={`prose prose-lg max-w-none rtl:text-right ${long && !expanded ? 'line-clamp-5' : ''}`} dir="auto"
        dangerouslySetInnerHTML={{ __html: html }} />
      {long && (
        <button type="button" className="link mt-3 text-sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t(PM.readLess) : t(PM.readMore)}
        </button>
      )}
    </div>
  )
}

// Card title link whose ::after covers the whole card (one link per card). The
// Donate button and a video player sit above it (z-10).
const STRETCHED_LINK = 'after:absolute after:inset-0 after:content-[""] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary-600 focus-visible:after:rounded-2xl'

export interface ProgramCardProps {
  to: string
  title: string
  summary?: string | null
  image?: string | null
  /** A video plays in the card (its controls sit above the card link). */
  video?: string | null
  /** Show the video as a still with a play mark instead (the video plays on the page). */
  videoAsThumbnail?: boolean
  impact?: string | null
  donateHref: string
  headingLevel?: 'h2' | 'h3'
}

/** A program or program area: photo, title, one line, Learn more + Donate. */
export const ProgramCard = ({
  to, title, summary, image, video, videoAsThumbnail, impact, donateHref, headingLevel = 'h3',
}: ProgramCardProps) => {
  const t = useT()
  const Heading = headingLevel
  const cleanTitle = repairText(title)
  return (
    <article className="card-media group relative flex flex-col">
      <div className="relative aspect-[4/3] overflow-hidden bg-sand-100">
        {video && !videoAsThumbnail ? (
          <div className="relative z-10 h-full">
            <LazyVideo src={video} className="h-full w-full object-cover" controls playsInline />
          </div>
        ) : video ? (
          <VideoThumbnail videoSrc={video} className="h-full w-full" alt="" />
        ) : image ? (
          <img src={image} alt="" className="photo-zoom h-full w-full object-cover" loading="lazy"
            onError={(e) => { e.currentTarget.style.display = 'none' }} />
        ) : (
          <div className="flex h-full w-full items-center justify-center" aria-hidden="true">
            <Heart className="h-12 w-12 text-sand-300" />
          </div>
        )}
      </div>
      <div className="card-body">
        <Heading className="card-title text-xl leading-snug rtl:text-right" dir="auto">
          <Link to={to} className={`hover:text-primary-700 ${STRETCHED_LINK}`}>{cleanTitle}</Link>
        </Heading>
        {impact && impact.trim() && <p className="mt-2"><span className="badge-accent">{impact}</span></p>}
        {summary && <p className="mt-2 leading-relaxed text-gray-600 line-clamp-2 rtl:text-right" dir="auto">{repairText(summary)}</p>}
        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-primary-700" aria-hidden="true">
            {t(PM.explore)} <ArrowRight className="h-4 w-4" />
          </span>
          <Link to={donateHref} className="btn-primary btn-sm relative z-10" aria-label={t(PM.donateTo, { title: cleanTitle })}>
            {t(PM.donate)}
          </Link>
        </div>
      </div>
    </article>
  )
}

const Programs = () => {
  const t = useT()
  const { data: categories, isLoading, error } = useQuery<ProgramCategory[]>('program-categories', () =>
    programCategoriesAPI.getAll(true)
  )

  // A photograph for the header that is not also the first card's (cards below the first row first).
  const images = (categories || []).map((c) => c.image_url)
  const headerImage = [...images.slice(3), ...images.slice(1, 3), ...images.slice(0, 1)].find(isLikelyPhoto)

  const header = (
    <PageHeader
      eyebrow={t(M.eyebrow)}
      title={t(M.title)}
      crumbLabel={t(C.programs)}
      description={t(M.lead)}
      image={headerImage ? { src: sizedImage(headerImage, IMAGE_WIDTHS.LARGE) || headerImage, alt: t(M.imageAlt) } : null}
    />
  )

  return (
    <>
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/programs" />
      {header}

      <section className="section" aria-labelledby="areas-title">
        <div className="section-container">
          <h2 id="areas-title" className="sr-only">{t(M.areas)}</h2>
          {isLoading ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" role="status">
              <span className="sr-only">{t(M.loading)}</span>
              {[0, 1, 2].map((i) => <div key={i} className="h-96 animate-pulse rounded-2xl bg-sand-100" />)}
            </div>
          ) : error ? (
            <p className="alert-error" role="alert">{t(M.loadError)}</p>
          ) : categories && categories.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {categories.map((category) => (
                <ProgramCard
                  key={category.id}
                  to={`/categories/${category.slug}`}
                  title={category.title}
                  summary={category.short_description || category.description}
                  image={sizedImage(category.image_url, IMAGE_WIDTHS.THUMB)}
                  video={category.video_filename ? getStaticFileUrl(`/api/uploads/program_categories/${category.video_filename}`) : null}
                  impact={category.impact_text}
                  donateHref={`/donate?purpose=${encodeURIComponent(category.title)}`}
                />
              ))}
            </div>
          ) : (
            <div className="py-16 text-center">
              <p className="text-xl font-semibold text-gray-900">{t(M.emptyTitle)}</p>
              <p className="mt-2 text-gray-600">
                {fill(t(M.empty), { link: <Link to="/donate" className="link">{t(M.giveWhereNeeded)}</Link> })}
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="section-alt" aria-labelledby="follow-title">
        <div className="section-container">
          <h2 id="follow-title" className="section-title">{t(M.followTitle)}</h2>
          <p className="section-lead">{t(M.followLead)}</p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {[
              { to: '/projects', Icon: HeartHandshake, title: M.fundProject, body: M.fundProjectBody },
              { to: '/completed-projects', Icon: Camera, title: M.seeDelivered, body: M.seeDeliveredBody },
            ].map(({ to, Icon, title, body }) => (
              <Link key={to} to={to} className="card group flex items-start gap-4 transition-shadow hover:shadow-md">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="flex items-center gap-1.5 font-heading text-xl font-semibold text-primary-950 group-hover:text-primary-700">
                    {t(title)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="mt-1 block text-gray-600">{t(body)}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

export default Programs
