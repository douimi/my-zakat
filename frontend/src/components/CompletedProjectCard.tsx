/**
 * A project proposal carried out by a field team: its photo, a Completed or
 * In progress tag, where, for how many people, and when it was finished. When
 * it has published photos or videos, or a published impact report (then an
 * "Impact report" badge too), the whole card opens its page, where they are;
 * otherwise it is a plain card with no link.
 *
 * Also home to the display helpers every project view shares: titles typed in
 * capitals shown in sentence case, mis-encoded punctuation repaired, a
 * beneficiary count with a properly plural noun in English and Arabic, and
 * locations that are really a truncated sentence left out.
 */
import { Link } from 'react-router-dom'
import { ArrowRight, Camera, CheckCircle2, Film, Hourglass, MapPin, Users } from 'lucide-react'
import { getStaticFileUrl } from '../utils/api'
import { hasMedia, type ProjectItem } from '../utils/fieldProjectsApi'
import { defineMessages, useFormat, useT } from '../i18n'
import { IMPACT_BADGE_MESSAGES, ImpactReportBadge } from './ImpactReportBadge'

export const COMPLETED_MESSAGES = defineMessages({
  completedOn: { en: 'Completed {date}', ar: 'أُنجز في {date}' },
  completed: { en: 'Completed', ar: 'مكتمل' },
  inProgress: { en: 'In progress', ar: 'قيد التنفيذ' },
  seePhotos: { en: 'See the photos and videos', ar: 'شاهد الصور والفيديوهات' },
  funding: { en: 'Funding: {amount}', ar: 'التمويل: {amount}' },
  photosLabel: { en: 'Photos', ar: 'صور' },
  videosLabel: { en: 'Videos', ar: 'فيديوهات' },
})
const M = COMPLETED_MESSAGES

// ── Display helpers (admin-entered text we cannot rewrite, only tidy) ─────────

/** UTF-8 punctuation that was saved as Windows-1252 ("â€“" for "–"), put back. */
const MOJIBAKE: [string, string][] = [
  ['\u00e2\u20ac\u201c', '\u2013'], // –
  ['\u00e2\u20ac\u201d', '\u2014'], // —
  ['\u00e2\u20ac\u2122', '\u2019'], // ’
  ['\u00e2\u20ac\u02dc', '\u2018'], // ‘
  ['\u00e2\u20ac\u0153', '\u201c'], // “
  ['\u00e2\u20ac\u009d', '\u201d'], // ”
  ['\u00e2\u20ac\u00a6', '\u2026'], // …
  ['\u00c2\u00a0', ' '],
]

export const repairText = (text: string | null | undefined): string => {
  let out = (text || '').trim()
  for (const [bad, good] of MOJIBAKE) out = out.split(bad).join(good)
  return out
}

/** Names that keep their capital letter when an ALL-CAPS title is put in sentence case. */
const PROPER = [
  'Gaza', 'Afghanistan', 'Yemen', 'Sudan', 'Syria', 'Palestine', 'Lebanon', 'Jordan', 'Egypt', 'Somalia',
  'Turkey', 'Pakistan', 'Bangladesh', 'Kenya', 'Morocco', 'Iraq', 'Khan', 'Yunis', 'Younis', 'Rafah',
  'Ramadan', 'Eid', 'Muslim', 'Islamic', 'Quran', 'Allah', 'American', 'America',
]
const PROPER_MAP = new Map(PROPER.map((w) => [w.toLowerCase(), w]))
/** Acronyms that are never ordinary words ("US" is left out: "help us"). */
const ACRONYMS = new Set(['usa', 'ngo', 'ngos', 'wfp', 'unicef', 'unhcr'])

/** A title typed in capitals ("TARGETED ZAKAT ASSISTANCE…") shown in sentence case; any other title as typed. */
export const tidyTitle = (text: string | null | undefined): string => {
  const title = repairText(text)
  const letters = title.replace(/[^A-Za-z]/g, '')
  if (letters.length < 4 || letters !== letters.toUpperCase()) return title
  const words = title.toLowerCase().split(/(\s+)/).map((word) => {
    const bare = word.replace(/[^a-z]/g, '')
    // "(NIO)": an acronym in brackets stays in capitals.
    if (ACRONYMS.has(bare) || /^\([a-z]{2,6}\)\W*$/.test(word)) return word.toUpperCase()
    const proper = PROPER_MAP.get(bare)
    return proper ? word.replace(bare, proper) : word
  })
  const joined = words.join('')
  return joined.charAt(0).toUpperCase() + joined.slice(1)
}

/**
 * A location worth showing. The proposal form sometimes holds a sentence cut at
 * 120 characters ("The project will be implemented in…"): that is left out.
 */
export const cleanLocation = (text: string | null | undefined): string | null => {
  const location = repairText(text).replace(/[.\s]+$/, '')
  if (!location) return null
  if (location.length > 90 || /\b(will|propose[sd]?|targeting|aims?)\b/i.test(location)) return null
  return location
}

type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }

/** The beneficiary nouns we know, in both languages and every plural form. */
const NOUNS: { match: RegExp; en: Forms; ar: Forms }[] = [
  {
    match: /^(famil(y|ies)|households?)$/i,
    en: { one: '{count} family', other: '{count} families' },
    ar: { one: 'أسرة واحدة', two: 'أسرتان', few: '{count} أسر', many: '{count} أسرة', other: '{count} أسرة' },
  },
  {
    match: /^(child(ren)?|kids?)$/i,
    en: { one: '{count} child', other: '{count} children' },
    ar: { one: 'طفل واحد', two: 'طفلان', few: '{count} أطفال', many: '{count} طفلًا', other: '{count} طفل' },
  },
  {
    match: /^orphans?$/i,
    en: { one: '{count} orphan', other: '{count} orphans' },
    ar: { one: 'يتيم واحد', two: 'يتيمان', few: '{count} أيتام', many: '{count} يتيمًا', other: '{count} يتيم' },
  },
  {
    match: /^students?$/i,
    en: { one: '{count} student', other: '{count} students' },
    ar: { one: 'طالب واحد', two: 'طالبان', few: '{count} طلاب', many: '{count} طالبًا', other: '{count} طالب' },
  },
  {
    match: /^(wom[ae]n)$/i,
    en: { one: '{count} woman', other: '{count} women' },
    ar: { one: 'امرأة واحدة', two: 'امرأتان', few: '{count} نساء', many: '{count} امرأة', other: '{count} امرأة' },
  },
  {
    match: /^(people|persons?|individuals?|beneficiar(y|ies)|patients?)$/i,
    en: { one: '{count} person', other: '{count} people' },
    ar: { one: 'شخص واحد', two: 'شخصان', few: '{count} أشخاص', many: '{count} شخصًا', other: '{count} شخص' },
  },
]
const GENERIC: { en: Forms; ar: Forms } = {
  en: { one: '{count} person helped', other: '{count} people helped' },
  ar: { one: 'مستفيد واحد', two: 'مستفيدان', few: '{count} مستفيدين', many: '{count} مستفيدًا', other: '{count} مستفيد' },
}

/** "50 families" / "٥٠ أسرة": the count with its noun in the right plural form, or '' when there is none. */
export const useBeneficiaries = () => {
  const { plural, tag } = useFormat()
  const ar = tag.startsWith('ar')
  return (count: number | null | undefined, label: string | null | undefined): string => {
    if (!count || count <= 0) return ''
    const bare = repairText(label).toLowerCase()
    const noun = NOUNS.find((n) => n.match.test(bare))
    if (noun) return plural(count, ar ? noun.ar : noun.en)
    // A noun we do not know: English keeps the admin's word, Arabic says "beneficiaries".
    if (bare && !ar) return plural(count, { other: `{count} ${bare}` })
    return plural(count, ar ? GENERIC.ar : GENERIC.en)
  }
}

/** Prefer a photograph to a poster for a header image (posters are usually PNGs with text on them). */
export const isLikelyPhoto = (url: string | null | undefined) => !!url && !/\.png($|\?)/i.test(url)

// ── Small shared pieces ──────────────────────────────────────────────────────

/** Photo and video counts over a card's image. */
export const MediaCounts = ({ photos, videos }: { photos: number; videos: number }) => {
  const t = useT()
  return (
    <span className="absolute bottom-3 end-3 inline-flex items-center gap-2.5 rounded-full bg-primary-950/75 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
      {photos > 0 && (
        <span className="inline-flex items-center gap-1">
          <Camera className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">{t(M.photosLabel)}</span>{photos}
        </span>
      )}
      {videos > 0 && (
        <span className="inline-flex items-center gap-1">
          <Film className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">{t(M.videosLabel)}</span>{videos}
        </span>
      )}
    </span>
  )
}

/** The Completed / In progress tag. */
export const ProgressTag = ({ completed }: { completed: boolean }) => {
  const t = useT()
  return completed ? (
    <span className="badge-success shadow-sm">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {t(M.completed)}
    </span>
  ) : (
    <span className="badge-primary shadow-sm">
      <Hourglass className="h-3.5 w-3.5" aria-hidden="true" /> {t(M.inProgress)}
    </span>
  )
}

const CompletedProjectCard = ({ project }: { project: ProjectItem }) => {
  const t = useT()
  const { date, money } = useFormat()
  const beneficiaries = useBeneficiaries()
  const withMedia = hasMedia(project)
  const withReport = !!project.has_impact_report
  // The page is worth opening for its photos and videos, or for its report.
  const linked = withMedia || withReport
  const cta = withMedia ? t(M.seePhotos) : t(IMPACT_BADGE_MESSAGES.readReport)
  const title = tidyTitle(project.title)
  const location = cleanLocation(project.location)
  const people = beneficiaries(project.beneficiaries, project.beneficiaries_label)

  const body = (
    <>
      <div className="relative aspect-[4/3] overflow-hidden bg-sand-100">
        {project.cover_url ? (
          <img src={getStaticFileUrl(`${project.cover_url}?w=800`)} alt={title} loading="lazy"
            className="photo-zoom h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center"><Camera className="h-12 w-12 text-sand-300" aria-hidden="true" /></div>
        )}
        <span className="absolute top-3 start-3"><ProgressTag completed={project.completed} /></span>
        {withMedia && <MediaCounts photos={project.photos} videos={project.videos} />}
      </div>
      <div className="card-body">
        {location && (
          <p className="mb-2 flex items-center gap-1.5 text-sm text-gray-600">
            <MapPin className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            <span className="truncate" dir="auto">{location}</span>
          </p>
        )}
        <h3 className={`card-title text-xl leading-snug line-clamp-2 rtl:text-right ${linked ? 'group-hover:text-primary-700' : ''}`} dir="auto">{title}</h3>
        {withReport && <p className="mt-2"><ImpactReportBadge /></p>}
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700">
          {people && (
            <li className="inline-flex items-center gap-1.5"><Users className="h-4 w-4 text-gray-500" aria-hidden="true" />{people}</li>
          )}
          {project.amount_usd ? <li>{t(M.funding, { amount: money(Math.round(project.amount_usd * 100)) })}</li> : null}
        </ul>
        {project.completed && project.completed_at && (
          <p className="mt-2 text-sm text-gray-600">{t(M.completedOn, { date: date(project.completed_at, 'long') })}</p>
        )}
        {linked && (
          <p className="mt-auto pt-5 inline-flex items-center gap-1.5 font-semibold text-primary-700">
            {cta} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </p>
        )}
      </div>
    </>
  )

  if (!linked) return <div className="card-media flex flex-col">{body}</div>
  return (
    <Link to={project.page}
      className="card-media group flex flex-col focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-300"
      aria-label={withReport && withMedia ? `${title}: ${cta}, ${t(IMPACT_BADGE_MESSAGES.badge)}` : `${title}: ${cta}`}>
      {body}
    </Link>
  )
}

export default CompletedProjectCard
