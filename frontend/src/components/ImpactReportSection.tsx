/**
 * A project's impact report on the public site: what the project achieved, as
 * staff wrote it in the admin and published it.
 *
 *   - "Impact report" eyebrow, the report's title, the date it was published
 *   - the summary (one or two sentences)
 *   - the key figures as tiles: people reached, amount spent, delivered on,
 *     where. A figure that is empty or 0 is left out, and so is the row.
 *   - the body: the first paragraphs, then "Read the full report"
 *
 * On /ar the Arabic fields are used when staff filled them; otherwise the
 * English, marked lang="en" and dir="auto" so it still reads left to right.
 * The text is plain text rendered as text: markup typed in the admin shows as
 * typed and never runs.
 *
 * The small "Impact report" badge the project cards show is in
 * ImpactReportBadge.tsx, re-exported here.
 */
import { useState } from 'react'
import { CalendarCheck, FileCheck2, MapPin, Users, Wallet } from 'lucide-react'
import { clsx } from 'clsx'
import { repairText, useBeneficiaries } from './CompletedProjectCard'
import type { PublicImpactReport } from '../utils/fieldProjectsApi'
import { defineMessages, useFormat, useLocale, useT } from '../i18n'

export { ImpactReportBadge, IMPACT_BADGE_MESSAGES } from './ImpactReportBadge'

export const IMPACT_MESSAGES = defineMessages({
  eyebrow: { en: 'Impact report', ar: 'تقرير الأثر' },
  published: { en: 'Published {date}', ar: 'نُشر في {date}' },
  figures: { en: 'Key figures', ar: 'أبرز الأرقام' },
  reached: { en: 'Reached', ar: 'المستفيدون' },
  spent: { en: 'Amount spent', ar: 'المبلغ المُنفَق' },
  delivered: { en: 'Delivered', ar: 'تاريخ التنفيذ' },
  where: { en: 'Where', ar: 'المكان' },
  readFull: { en: 'Read the full report', ar: 'اقرأ التقرير كاملًا' },
  showLess: { en: 'Show less', ar: 'عرض أقل' },
})
const M = IMPACT_MESSAGES

/** How many paragraphs show before "Read the full report". */
export const VISIBLE_PARAGRAPHS = 2

export const splitParagraphs = (text: string | null | undefined): string[] =>
  repairText(text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)

/** The Arabic field on /ar when it is filled, else the English one, and whether that is a fallback. */
const usePickText = () => {
  const locale = useLocale()
  return (en: string | null | undefined, ar: string | null | undefined) => {
    const arabic = repairText(ar)
    if (locale === 'ar' && arabic) return { text: arabic, lang: undefined }
    return { text: repairText(en), lang: locale === 'ar' ? 'en' : undefined }
  }
}

const ImpactReportSection = ({ report, className, headingId = 'impact-report-title' }: {
  report: PublicImpactReport | null | undefined
  className?: string
  headingId?: string
}) => {
  const t = useT()
  const { date, money } = useFormat()
  const beneficiaries = useBeneficiaries()
  const pick = usePickText()
  const [expanded, setExpanded] = useState(false)

  if (!report) return null
  const title = pick(report.title, report.title_ar)
  if (!title.text) return null
  const summary = pick(report.summary, report.summary_ar)
  const body = pick(report.body, report.body_ar)
  const paragraphs = splitParagraphs(body.text)
  const shown = expanded ? paragraphs : paragraphs.slice(0, VISIBLE_PARAGRAPHS)
  const people = beneficiaries(report.people_reached, report.people_unit)
  const location = repairText(report.location)
  const published = date(report.published_at, 'long')

  // Never a 0 or an empty tile: what is unknown is left out.
  const figures = [
    people && { key: 'reached', Icon: Users, label: t(M.reached), value: people },
    report.amount_spent_cents && report.amount_spent_cents > 0
      ? { key: 'spent', Icon: Wallet, label: t(M.spent), value: money(report.amount_spent_cents) } : null,
    report.delivered_on && date(report.delivered_on, 'long')
      ? { key: 'delivered', Icon: CalendarCheck, label: t(M.delivered), value: date(report.delivered_on, 'long') } : null,
    location && { key: 'where', Icon: MapPin, label: t(M.where), value: location },
  ].filter(Boolean) as { key: string; Icon: typeof Users; label: string; value: string }[]

  return (
    <section id="impact-report" aria-labelledby={headingId} data-testid="impact-report"
      className={clsx('scroll-mt-24 rounded-2xl border border-sand-200 bg-sand-50 p-5 sm:p-8', className)}>
      <p className="eyebrow inline-flex items-center gap-1.5">
        <FileCheck2 className="h-4 w-4" aria-hidden="true" /> {t(M.eyebrow)}
      </p>
      <h2 id={headingId} className="mt-2 text-2xl font-semibold text-primary-950 sm:text-3xl rtl:text-right"
        dir="auto" lang={title.lang}>
        {title.text}
      </h2>
      {published && <p className="mt-1 text-sm text-gray-600">{t(M.published, { date: published })}</p>}
      {summary.text && (
        <p className="mt-4 text-lg leading-relaxed text-gray-800 rtl:text-right" dir="auto" lang={summary.lang}>
          {summary.text}
        </p>
      )}

      {figures.length > 0 && (
        <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t(M.figures)}>
          {figures.map(({ key, Icon, label, value }) => (
            <div key={key} className="min-w-0 rounded-xl border border-sand-200 bg-white p-4" data-testid={`impact-figure-${key}`}>
              <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-gray-600">
                <Icon className="h-4 w-4 shrink-0 text-primary-700" aria-hidden="true" /> {label}
              </dt>
              <dd className="mt-1.5 break-words font-heading text-lg font-semibold sm:text-xl leading-snug text-primary-950 rtl:text-right" dir="auto">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {paragraphs.length > 0 && (
        <div className="mt-6 space-y-4 leading-relaxed text-gray-700 rtl:text-right" dir="auto" lang={body.lang}>
          {shown.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
        </div>
      )}
      {paragraphs.length > VISIBLE_PARAGRAPHS && (
        <button type="button" className="link mt-4 inline-flex min-h-[44px] items-center text-sm"
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t(M.showLess) : t(M.readFull)}
        </button>
      )}
    </section>
  )
}

export default ImpactReportSection
