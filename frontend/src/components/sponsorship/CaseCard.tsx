import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck, Home, MapPin, User } from 'lucide-react'
import { clsx } from 'clsx'
import { defineMessages, useFormat, useLocale, usePick, useT, type Locale } from '../../i18n'
import { assetUrl, type Coverage, type PublicCard } from '../../utils/sponsorshipApi'
import { FUNDING_LABELS, GENDER_LABELS, NEED_LABELS } from './labels'
import { useCounts } from './useCounts'

export const CARD_MESSAGES = defineMessages({
  perMonth: { en: '{amount} a month', ar: '{amount} شهريًا' },
  stillNeeded: { en: '{amount} a month still needed', ar: 'يلزم {amount} شهريًا' },
  stillNeededOf: { en: '{amount} of {need} a month still needed', ar: 'يلزم {amount} من أصل {need} شهريًا' },
  covered: { en: '{percent}% covered', ar: 'تمت تغطية {percent}%' },
  waitingSince: { en: 'Listed {when}', ar: 'نُشر {when}' },
  verified: { en: 'Verified', ar: 'موثّق' },
  sponsor: { en: 'Sponsor', ar: 'اكفل' },
  view: { en: 'Sponsor {name}: see the profile', ar: 'اكفل {name}: اطّلع على الملف' },
})

/**
 * "Region, Country", without saying the same place twice
 * (some profiles were entered with the region in the country field too).
 */
export const placeLine = (region: string | null | undefined, country: string | null | undefined, locale: Locale) => {
  const r = (region || '').trim()
  const c = (country || '').trim()
  const parts = !r ? [c] : !c || r.toLowerCase().includes(c.toLowerCase()) ? [r] : c.toLowerCase().includes(r.toLowerCase()) ? [c] : [r, c]
  // Place names come from the database, usually in Latin script: the Arabic comma only between Arabic names.
  const arabicNames = locale === 'ar' && /[\u0600-\u06FF]/.test(parts.join(''))
  return parts.filter(Boolean).join(arabicNames ? '، ' : ', ')
}

/** Monthly need, coverage and its bar. The bar's label carries the numbers, so the colour is never the only signal. */
export const CoverageBar = ({ coverage, need, className }: { coverage: Coverage; need: number; className?: string }) => {
  const t = useT()
  const { money } = useFormat()
  const label = coverage.state === 'full'
    ? t(FUNDING_LABELS.full)
    : coverage.state === 'partial' && need > 0
      ? t(CARD_MESSAGES.stillNeededOf, { amount: money(coverage.remaining_cents), need: money(need) })
      : t(CARD_MESSAGES.stillNeeded, { amount: money(coverage.remaining_cents) })
  return (
    <div className={className}>
      <div
        className="h-2 overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={coverage.percent}
        aria-label={t(CARD_MESSAGES.covered, { percent: coverage.percent })}
      >
        <div
          className={clsx('h-full rounded-full transition-all', coverage.state === 'full' ? 'bg-accent-600' : 'bg-accent-500')}
          style={{ width: `${Math.max(coverage.percent, coverage.percent > 0 ? 4 : 0)}%` }}
        />
      </div>
      <p className={clsx('mt-1.5 text-sm', coverage.state === 'full' ? 'font-semibold text-accent-700' : 'font-medium text-gray-800')}>
        {label}
      </p>
    </div>
  )
}

/** Initials avatar used when no photo was published — most profiles, by design. */
export const ProfileAvatar = ({ card, size = 'md' }: { card: Pick<PublicCard, 'kind' | 'display_name' | 'photo_url'>; size?: 'md' | 'lg' }) => {
  const photo = assetUrl(card.photo_url)
  const dims = size === 'lg' ? 'h-20 w-20 text-3xl' : 'h-14 w-14 text-xl'
  if (photo) {
    return <img src={photo} alt="" className={clsx(dims, 'flex-shrink-0 rounded-2xl object-cover')} loading="lazy" />
  }
  const Icon = card.kind === 'family' ? Home : User
  const initial = (card.display_name || '').trim().charAt(0)
  return (
    <div
      aria-hidden="true"
      className={clsx(dims, 'flex flex-shrink-0 items-center justify-center rounded-2xl font-heading font-semibold',
        card.kind === 'family' ? 'bg-primary-50 text-primary-700' : 'bg-sand-100 text-primary-800')}
    >
      {initial || <Icon className="h-1/2 w-1/2" />}
    </div>
  )
}

/** One verified profile in a list. The whole card opens the profile; its single link is the "Sponsor" button. */
const CaseCard = ({ card }: { card: PublicCard }) => {
  const t = useT()
  const pick = usePick()
  const locale = useLocale()
  const { relativeDays } = useFormat()
  const counts = useCounts()
  const name = card.display_name || card.reference
  const title = pick(card.title, card.title_ar)
  const place = placeLine(card.region, card.country, locale)
  const facts: string[] = []
  if (card.kind === 'orphan') {
    if (card.age != null) facts.push(counts.age(card.age))
    if (card.gender) facts.push(t(GENDER_LABELS[card.gender]))
  } else if (card.household_size) {
    facts.push(counts.household(card.household_size))
  }
  // "Other" tells a donor nothing; the named needs do.
  const needs = Array.from(new Set(card.needs.map((n) => n.category))).filter((c) => c !== 'other').slice(0, 3)

  return (
    <article className="card-media group relative">
      <div className="card-body gap-4">
        <div className="flex items-start gap-4">
          <ProfileAvatar card={card} />
          <div className="min-w-0 flex-1">
            <h3 className="card-title truncate">{name}</h3>
            {facts.length > 0 && <p className="text-sm text-gray-700">{facts.join(' · ')}</p>}
            {place && (
              <p className="mt-0.5 flex items-start gap-1 text-sm text-gray-600">
                <MapPin aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <span className="line-clamp-2">{place}</span>
              </p>
            )}
          </div>
          {card.verified_at && (
            <span className="badge-success flex-shrink-0" title={t(CARD_MESSAGES.verified)}>
              <BadgeCheck aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only">{t(CARD_MESSAGES.verified)}</span>
            </span>
          )}
        </div>

        {title && <p className="line-clamp-2 text-gray-800" dir="auto">{title}</p>}

        {needs.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {needs.map((c) => <li key={c} className="badge-neutral">{t(NEED_LABELS[c])}</li>)}
          </ul>
        )}

        <CoverageBar coverage={card.coverage} need={card.monthly_need_cents} className="mt-auto" />

        <div className="flex items-center justify-between gap-3 border-t border-gray-100 pt-4">
          {card.waiting_since && card.coverage.state !== 'full' && (
            <span className="text-xs text-gray-600">{t(CARD_MESSAGES.waitingSince, { when: relativeDays(card.waiting_since) })}</span>
          )}
          <Link
            to={`/sponsor/${card.reference}`}
            className="btn-secondary btn-sm ms-auto gap-1.5 after:absolute after:inset-0 after:rounded-2xl after:content-['']"
            aria-label={t(CARD_MESSAGES.view, { name })}
          >
            {t(CARD_MESSAGES.sponsor)}
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </article>
  )
}

export default CaseCard
