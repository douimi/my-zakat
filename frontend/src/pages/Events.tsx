import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Calendar, CalendarDays, MapPin } from 'lucide-react'
import { eventsAPI } from '../utils/api'
import { getOptimizedImageUrl, IMAGE_WIDTHS } from '../utils/mediaHelpers'
import type { Event } from '../types'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import Disclosure from '../components/ui/Disclosure'
import { defineMessages, useFormat, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  pageTitle: { en: 'Events', ar: 'الفعاليات' },
  pageLead: {
    en: 'Fundraisers and community gatherings we hold or take part in.',
    ar: 'فعاليات لجمع التبرعات ولقاءات مجتمعية ننظّمها أو نشارك فيها.',
  },
  seoTitle: { en: 'Events', ar: 'الفعاليات' },
  seoDescription: {
    en: 'MyZakat fundraisers and community gatherings: dates, places and details of upcoming and past events.',
    ar: 'فعاليات MyZakat لجمع التبرعات ولقاءاتها المجتمعية: مواعيد الفعاليات القادمة والسابقة وأماكنها وتفاصيلها.',
  },
  loading: { en: 'Loading events', ar: 'جارٍ تحميل الفعاليات' },
  loadError: { en: 'We could not load the events. Please try again later.', ar: 'تعذّر تحميل الفعاليات. يُرجى المحاولة لاحقًا.' },
  upcomingEvents: { en: 'Upcoming events', ar: 'الفعاليات القادمة' },
  noUpcoming: { en: 'There are no upcoming events right now.', ar: 'لا توجد فعاليات قادمة في الوقت الحالي.' },
  /** {link} is replaced by the "Contact us" link. */
  hostOne: { en: 'Would you like to hold a fundraiser with us in your community? {link}.', ar: 'هل تودّ تنظيم فعالية لجمع التبرعات معنا في مجتمعك؟ {link}.' },
  contactUs: { en: 'Contact us', ar: 'تواصل معنا' },
  pastEventsLabel: { en: 'Past events', ar: 'الفعاليات السابقة' },
  pastEventsCount: { en: 'Past events ({count})', ar: 'الفعاليات السابقة ({count})' },
  mostRecent: { en: 'Most recent: {date}', ar: 'آخرها: {date}' },
  today: { en: 'Today', ar: 'اليوم' },
  upcoming: { en: 'Upcoming', ar: 'قادمة' },
  date: { en: 'Date', ar: 'التاريخ' },
  location: { en: 'Location', ar: 'المكان' },
  eventDetails: { en: 'Event details', ar: 'تفاصيل الفعالية' },
})

const startOfToday = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

// `tag` comes from useFormat(): 'en-US' on the English site.
const formatLong = (date: Date, tag: string) =>
  date.toLocaleDateString(tag, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

const formatShort = (date: Date, tag: string) =>
  date.toLocaleDateString(tag, { year: 'numeric', month: 'short', day: 'numeric' })

const Events = () => {
  const t = useT()
  const { tag } = useFormat()
  const { data: events, isLoading, error } = useQuery('public-events', () =>
    eventsAPI.getAll(false), // all events, not only upcoming ones
  )

  const seo = <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/events" />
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

  // An event dated today still counts as upcoming for the whole day.
  const today = startOfToday()
  const all = (events || []) as Event[]
  const upcomingEvents = all
    .filter((event) => new Date(event.date) >= today)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()) // soonest first
  const pastEvents = all
    .filter((event) => new Date(event.date) < today)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()) // newest first
  const [hostBefore, hostAfter = ''] = t(M.hostOne).split('{link}')

  return (
    <div className="min-h-screen bg-white">
      {seo}
      {header}

      <div className="section-container section space-y-12">
        <section aria-labelledby="upcoming-events">
          <h2 id="upcoming-events" className="section-title mb-8">{t(M.upcomingEvents)}</h2>
          {upcomingEvents.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {upcomingEvents.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          ) : (
            <div className="card-tinted flex flex-col gap-4 sm:flex-row sm:items-center sm:p-8">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-primary-800">
                <CalendarDays className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-gray-900">{t(M.noUpcoming)}</p>
                <p className="mt-1 text-gray-700">
                  {hostBefore}<Link to="/contact" className="link">{t(M.contactUs)}</Link>{hostAfter}
                </p>
              </div>
            </div>
          )}
        </section>

        {pastEvents.length > 0 && (
          <section aria-label={t(M.pastEventsLabel)}>
            <Disclosure
              title={t(M.pastEventsCount, { count: pastEvents.length })}
              summary={t(M.mostRecent, { date: formatShort(new Date(pastEvents[0].date), tag) })}
            >
              <ul className="divide-y divide-gray-200">
                {pastEvents.map((event) => (
                  <PastEventRow key={event.id} event={event} />
                ))}
              </ul>
            </Disclosure>
          </section>
        )}
      </div>
    </div>
  )
}

const EventCard = ({ event }: { event: Event }) => {
  const t = useT()
  const { tag } = useFormat()
  const eventDate = new Date(event.date)
  const isToday = eventDate.toDateString() === new Date().toDateString()
  const imageUrl = getOptimizedImageUrl(event.image, IMAGE_WIDTHS.CARD, 'events')

  return (
    <article className="card-media group relative">
      {imageUrl && (
        <div className="aspect-[3/2] overflow-hidden bg-sand-100">
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            className="photo-zoom h-full w-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        </div>
      )}

      <div className="card-body">
        <div className="mb-3">
          <span className={isToday ? 'badge-accent' : 'badge-primary'}>{isToday ? t(M.today) : t(M.upcoming)}</span>
        </div>
        <h3 className="card-title text-xl" dir="auto">{event.title}</h3>
        <dl className="mt-3 space-y-2 text-sm text-gray-700">
          <div>
            <dt className="sr-only">{t(M.date)}</dt>
            <dd className="flex items-start gap-2">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" aria-hidden="true" />
              {formatLong(eventDate, tag)}
            </dd>
          </div>
          {event.location && (
            <div>
              <dt className="sr-only">{t(M.location)}</dt>
              <dd className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" aria-hidden="true" />
                <span dir="auto">{event.location}</span>
              </dd>
            </div>
          )}
        </dl>
        <p className="mt-3 line-clamp-3 text-gray-600" dir="auto">{event.description}</p>

        <div className="mt-auto pt-5">
          <Link to={`/events/${event.id}`} className="btn-secondary w-full gap-2">
            {t(M.eventDetails)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">: {event.title}</span>
          </Link>
        </div>
      </div>
    </article>
  )
}

const PastEventRow = ({ event }: { event: Event }) => {
  const { tag } = useFormat()
  const eventDate = new Date(event.date)
  const imageUrl = getOptimizedImageUrl(event.image, IMAGE_WIDTHS.THUMB, 'events')
  return (
    <li className="flex items-center gap-4 py-4">
      {imageUrl && (
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          className="h-16 w-24 shrink-0 rounded-lg object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none'
          }}
        />
      )}
      <div className="min-w-0">
        <time dateTime={isNaN(eventDate.getTime()) ? undefined : eventDate.toISOString()} className="text-sm text-gray-600">
          {formatShort(eventDate, tag)}
        </time>
        <p>
          <Link to={`/events/${event.id}`} className="font-medium text-gray-900 hover:text-primary-700 hover:underline" dir="auto">
            {event.title}
          </Link>
        </p>
        {event.location && <p className="truncate text-sm text-gray-600" dir="auto">{event.location}</p>}
      </div>
    </li>
  )
}

export default Events
