/**
 * Homepage invitation to monthly sponsorship (kafala), with the two doors:
 * orphans and families. A door is hidden when the public stats say nothing is
 * published behind it (an empty list would hurt more than help); while the
 * stats are unknown both doors show.
 *
 * Above the doors, two live figures when there is something to say: how many
 * profiles are waiting for a sponsor and what they still need each month, all
 * together ("4 families are waiting · $850 a month still needed", the audit's
 * week-one message). A figure at zero is never shown.
 *
 * The photo is the family (or orphan) program's own photo from the API. A
 * sponsorship profile photo is never used here: it would present one real
 * family as the face of the whole programme.
 */
import { useQuery } from 'react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck, EyeOff, RefreshCw } from 'lucide-react'
import { defineMessages, useFormat, useT } from '../../i18n'
import { C } from '../../i18n/common'
import { useSponsorshipStats } from '../../hooks/useSponsorshipStats'
import { programCategoriesAPI } from '../../utils/api'
import type { ProgramCategory } from '../../types'

const M = defineMessages({
  eyebrow: { en: 'Monthly sponsorship', ar: 'الكفالة الشهرية' },
  titleBoth: { en: 'Sponsor an orphan or a family', ar: 'اكفل يتيمًا أو أسرة' },
  titleFamily: { en: 'Sponsor a family, month after month', ar: 'اكفل أسرة شهرًا بعد شهر' },
  titleOrphan: { en: 'Sponsor an orphan, month after month', ar: 'اكفل يتيمًا شهرًا بعد شهر' },
  lead: {
    en: 'Choose a child or a family whose situation our team has checked, and give a set amount every month.',
    ar: 'اختر طفلًا أو أسرة تحقّق فريقنا من وضعها، وقدّم مبلغًا ثابتًا كل شهر.',
  },
  verified: { en: 'Every profile is checked against documents before it is published.', ar: 'يُراجَع كل ملف بالاستناد إلى الوثائق قبل نشره.' },
  anonymous: { en: 'The family never learns who you are.', ar: 'لا تعرف الأسرة هويتك أبدًا.' },
  stop: { en: 'You can stop at any time, with no commitment period.', ar: 'يمكنك التوقف متى شئت، دون مدة التزام.' },
  waitingLabel: { en: 'waiting for a sponsor', ar: 'بانتظار كافل' },
  familyOne: { en: 'family', ar: 'أسرة' },
  familyMany: { en: 'families', ar: 'أسر' },
  orphanOne: { en: 'orphan', ar: 'يتيم' },
  orphanMany: { en: 'orphans', ar: 'أيتام' },
  neededLabel: { en: 'still needed each month', ar: 'ما زال مطلوبًا كل شهر' },
  figures: { en: 'Sponsorship today', ar: 'الكفالة اليوم' },
})

/** Program slugs whose photo can stand for sponsorship, in order of preference. */
const PHOTO_SLUGS = ['helping-families', 'orphan-care']

const SponsorInvite = ({ categories: given, className = 'section' }: { categories?: ProgramCategory[]; className?: string }) => {
  const t = useT()
  // The programs list (same cache key as the programs pages), for the photo, unless the page passes it.
  const { data: fetched } = useQuery<ProgramCategory[]>('program-categories', () => programCategoriesAPI.getAll(true), {
    retry: 1, staleTime: 5 * 60 * 1000, enabled: !given,
  })
  const categories = given ?? fetched
  const { money, number } = useFormat()
  const { data: stats } = useSponsorshipStats()

  const showOrphans = !stats || stats.orphan.published > 0
  const showFamilies = !stats || stats.family.published > 0
  if (!showOrphans && !showFamilies) return null

  const photo = PHOTO_SLUGS
    .map((slug) => categories?.find((c) => c.slug === slug)?.image_url)
    .find((url): url is string => Boolean(url && url.trim()))

  const title = showOrphans && showFamilies ? M.titleBoth : showFamilies ? M.titleFamily : M.titleOrphan

  // Live figures, zeros left out.
  const waiting = [
    { count: stats?.family.waiting ?? 0, one: M.familyOne, many: M.familyMany },
    { count: stats?.orphan.waiting ?? 0, one: M.orphanOne, many: M.orphanMany },
  ].filter((w) => w.count > 0)
  const neededCents = (stats?.family.remaining_monthly_cents ?? 0) + (stats?.orphan.remaining_monthly_cents ?? 0)
  const points = [
    { Icon: BadgeCheck, text: t(M.verified) },
    { Icon: EyeOff, text: t(M.anonymous) },
    { Icon: RefreshCw, text: t(M.stop) },
  ]

  return (
    <section aria-labelledby="home-sponsor-title" className={className}>
      <div className="section-container grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        {photo && (
          <div className="overflow-hidden rounded-2xl bg-sand-200 shadow-sm">
            <img src={photo} alt="" loading="lazy" className="aspect-[4/3] h-full w-full object-cover" />
          </div>
        )}
        <div className={photo ? undefined : 'lg:col-span-2 max-w-2xl'}>
          <p className="eyebrow">{t(M.eyebrow)}</p>
          <h2 id="home-sponsor-title" className="section-title mt-2">{t(title)}</h2>
          <p className="section-lead">{t(M.lead)}</p>
          {(waiting.length > 0 || neededCents > 0) && (
            <dl aria-label={t(M.figures)} className="mt-6 inline-flex flex-wrap gap-x-10 gap-y-4 rounded-2xl bg-accent-50 px-5 py-4 ring-1 ring-accent-100">
              {/* Label first for screen readers ("families waiting for a sponsor: 4"), shown under the figure. */}
              {waiting.map((w) => (
                <div key={w.one.en} className="flex flex-col-reverse">
                  <dt className="text-sm text-gray-700">{t(w.count === 1 ? w.one : w.many)} {t(M.waitingLabel)}</dt>
                  <dd className="font-heading text-3xl font-semibold text-primary-950 tabular-nums">{number(w.count)}</dd>
                </div>
              ))}
              {neededCents > 0 && (
                <div className="flex flex-col-reverse">
                  <dt className="text-sm text-gray-700">{t(M.neededLabel)}</dt>
                  <dd className="font-heading text-3xl font-semibold text-primary-950 tabular-nums">{money(neededCents)}</dd>
                </div>
              )}
            </dl>
          )}
          <ul className="mt-6 space-y-3">
            {points.map(({ Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-gray-700">
                <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent-700" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {showOrphans && (
              <Link to="/sponsor/orphans" className="btn-primary">
                {t(C.sponsorAnOrphan)}
              </Link>
            )}
            {showFamilies && (
              <Link to="/sponsor/families" className={showOrphans ? 'btn-secondary' : 'btn-primary'}>
                {t(C.sponsorAFamily)}
              </Link>
            )}
          </div>
          <p className="mt-6">
            <Link to="/sponsor" className="link inline-flex items-center gap-1">
              {t(C.howSponsorshipWorks)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </p>
        </div>
      </div>
    </section>
  )
}

export default SponsorInvite
