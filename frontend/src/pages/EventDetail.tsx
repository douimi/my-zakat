import { useParams, Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { ArrowLeft, Calendar, MapPin } from 'lucide-react'
import { eventsAPI } from '../utils/api'
import { getOptimizedImageUrl, IMAGE_WIDTHS } from '../utils/mediaHelpers'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { defineMessages, useFormat, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  allEvents: { en: 'All events', ar: 'جميع الفعاليات' },
  loading: { en: 'Loading event', ar: 'جارٍ تحميل الفعالية' },
  notFoundSeo: { en: 'Event not found', ar: 'الفعالية غير موجودة' },
  notFound: { en: 'We can’t find this event', ar: 'لم نعثر على هذه الفعالية' },
  notFoundLead: {
    en: 'It may have been removed, or the link may be wrong.',
    ar: 'ربما حُذفت، أو أن الرابط غير صحيح.',
  },
  returnToEvents: { en: 'See all events', ar: 'اطّلع على جميع الفعاليات' },
  today: { en: 'Today', ar: 'اليوم' },
  upcoming: { en: 'Upcoming', ar: 'قادمة' },
  past: { en: 'Past event', ar: 'فعالية سابقة' },
  date: { en: 'Date', ar: 'التاريخ' },
  location: { en: 'Location', ar: 'المكان' },
  details: { en: 'Details', ar: 'التفاصيل' },
  passed: { en: 'This event has already taken place.', ar: 'أُقيمت هذه الفعالية بالفعل.' },
})

const BackToEvents = () => {
  const t = useT()
  return (
    <Link to="/events" className="link inline-flex items-center gap-1 text-sm">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t(M.allEvents)}
    </Link>
  )
}

const EventDetail = () => {
  const t = useT()
  const { tag } = useFormat()
  const { id } = useParams<{ id: string }>()
  const crumbs = [
    { to: '/about', label: t(C.about) },
    { to: '/events', label: t(C.events) },
  ]

  const { data: event, isLoading, error } = useQuery(
    ['event', id],
    () => eventsAPI.getById(Number(id!)),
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

  if (error || !event) {
    return (
      <div className="min-h-screen bg-white">
        <SEOHead title={t(M.notFoundSeo)} noindex />
        <PageHeader
          crumbs={crumbs}
          crumbLabel={t(M.notFoundSeo)}
          title={t(M.notFound)}
          description={t(M.notFoundLead)}
          actions={<Link to="/events" className="btn-secondary">{t(M.returnToEvents)}</Link>}
        />
      </div>
    )
  }

  const imageUrl = getOptimizedImageUrl(event.image, IMAGE_WIDTHS.HERO, 'events')
  const eventDate = new Date(event.date)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  // An event dated today stays "upcoming" for the whole day.
  const isUpcoming = eventDate >= today
  const isToday = eventDate.toDateString() === new Date().toDateString()
  const longDate = eventDate.toLocaleDateString(tag, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  const paragraphs = (event.description || '')
    .split('\n')
    .map((p: string) => p.trim())
    .filter(Boolean)

  return (
    <div className="min-h-screen bg-white">
      <SEOHead
        title={event.title}
        description={paragraphs[0]?.slice(0, 160) || undefined}
        canonicalPath={`/events/${event.id}`}
        ogImage={imageUrl && /^https?:\/\//.test(imageUrl) ? imageUrl : undefined}
      />
      <PageHeader
        crumbs={crumbs}
        crumbLabel={t(M.details)}
        eyebrow={isToday ? t(M.today) : isUpcoming ? t(M.upcoming) : t(M.past)}
        title={<span dir="auto">{event.title}</span>}
      >
        <ul className="mt-5 flex flex-col gap-2 text-gray-700 sm:flex-row sm:flex-wrap sm:gap-6">
          <li className="flex items-center gap-2">
            <Calendar className="h-5 w-5 shrink-0 text-primary-700" aria-hidden="true" />
            <span className="sr-only">{t(M.date)}: </span>{longDate}
          </li>
          {event.location && (
            <li className="flex items-center gap-2">
              <MapPin className="h-5 w-5 shrink-0 text-primary-700" aria-hidden="true" />
              <span className="sr-only">{t(M.location)}: </span><span dir="auto">{event.location}</span>
            </li>
          )}
        </ul>
      </PageHeader>

      <div className="section">
        <div className="section-container max-w-4xl space-y-8">
          {imageUrl && (
            <div className="overflow-hidden rounded-3xl bg-sand-100">
              <img
                src={imageUrl}
                alt=""
                className="max-h-[36rem] w-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            </div>
          )}

          {!isUpcoming && <p className="alert-info">{t(M.passed)}</p>}

          {paragraphs.length > 0 && (
            <div className="prose prose-lg" dir="auto">
              {paragraphs.map((paragraph: string, index: number) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )}

          <div className="border-t border-gray-200 pt-6">
            <BackToEvents />
          </div>
        </div>
      </div>
    </div>
  )
}

export default EventDetail
