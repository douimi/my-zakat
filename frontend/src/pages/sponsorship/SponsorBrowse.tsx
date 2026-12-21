/**
 * /sponsor/orphans and /sponsor/families — the verified profiles.
 *
 * Filters live in the URL, so a filtered list can be shared and survives the
 * back button. "Still needs a sponsor" is on by default and the order is
 * longest-waiting first: fairness to whoever has been listed longest is a
 * choice the platform makes, not an accident of insertion order.
 *
 * An empty list is never a bare "0 results": it says why (filters, everyone
 * sponsored, or no profile published yet) and offers the next useful door.
 */
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from 'react-query'
import { ArrowRight, HeartHandshake, SearchX } from 'lucide-react'
import SEOHead from '../../components/SEOHead'
import PageHeader from '../../components/ui/PageHeader'
import CaseCard from '../../components/sponsorship/CaseCard'
import { useCounts } from '../../components/sponsorship/useCounts'
import { defineMessages, useT } from '../../i18n'
import { C } from '../../i18n/common'
import { programCategoriesAPI } from '../../utils/api'
import { fetchCases, fetchStats, type Kind, type ListParams } from '../../utils/sponsorshipApi'

const M = defineMessages({
  orphansLead: {
    en: 'Each child here has lost a parent, and our team has verified their situation. A monthly sponsorship covers their schooling, care and daily needs.',
    ar: 'كل طفل هنا فقد أحد والديه، وقد تحقّق فريقنا من وضعه. وتغطي الكفالة الشهرية دراسته ورعايته وحاجاته اليومية.',
  },
  familiesLead: {
    en: 'Households whose situation our team has verified. A monthly sponsorship helps them with rent, food and other essentials.',
    ar: 'أسر تحقّق فريقنا من أوضاعها. وتعينها الكفالة الشهرية على الإيجار والطعام وسائر الضروريات.',
  },
  howItWorks: { en: 'How sponsorship works', ar: 'كيف تتم الكفالة' },
  filters: { en: 'Filter the profiles', ar: 'تصفية الملفات' },
  country: { en: 'Country', ar: 'البلد' },
  allCountries: { en: 'All countries', ar: 'كل البلدان' },
  gender: { en: 'Child', ar: 'الطفل' },
  anyChild: { en: 'Boys and girls', ar: 'أولادًا وبنات' },
  boys: { en: 'Boys', ar: 'الأولاد' },
  girls: { en: 'Girls', ar: 'البنات' },
  age: { en: 'Age', ar: 'العمر' },
  anyAge: { en: 'Any age', ar: 'كل الأعمار' },
  age0to5: { en: 'Under 6', ar: 'دون السادسة' },
  age6to11: { en: '6 to 11', ar: 'من 6 إلى 11 سنة' },
  age12to17: { en: '12 to 17', ar: 'من 12 إلى 17 سنة' },
  sort: { en: 'Sort by', ar: 'الترتيب' },
  sortWaiting: { en: 'Waiting longest', ar: 'الأطول انتظارًا' },
  sortNewest: { en: 'Newest', ar: 'الأحدث' },
  sortNeed: { en: 'Largest need', ar: 'الاحتياج الأكبر' },
  needsSponsor: { en: 'Only those who still need a sponsor', ar: 'من لا يزال يحتاج إلى كفيل فقط' },
  clear: { en: 'Clear filters', ar: 'إلغاء التصفية' },
  loadError: { en: 'We could not load the profiles.', ar: 'تعذّر تحميل الملفات.' },
  more: { en: 'Show more', ar: 'عرض المزيد' },

  // Empty states
  emptyFilteredTitle: { en: 'No profile matches these filters', ar: 'لا يوجد ملف يطابق هذه التصفية' },
  emptyFilteredBody: {
    en: 'Try a wider age range or another country, or clear the filters to see everyone who is waiting.',
    ar: 'جرّب فئة عمرية أوسع أو بلدًا آخر، أو ألغِ التصفية لترى كل من ينتظر كفيلًا.',
  },
  fullOrphansTitle: { en: 'Every orphan listed is fully sponsored', ar: 'كل الأيتام المعروضين مكفولون بالكامل' },
  fullFamiliesTitle: { en: 'Every family listed is fully sponsored', ar: 'كل الأسر المعروضة مكفولة بالكامل' },
  fullBody: {
    en: 'Thanks to our sponsors, no one on this list is waiting right now. New profiles are added as our team verifies them.',
    ar: 'بفضل الله ثم الكفلاء، لا أحد في هذه القائمة ينتظر الآن. وتُضاف ملفات جديدة كلما أتمّ فريقنا التحقق منها.',
  },
  noneOrphansTitle: { en: 'No orphan profiles are open for sponsorship yet', ar: 'لا توجد ملفات أيتام متاحة للكفالة بعد' },
  noneFamiliesTitle: { en: 'No family profiles are open for sponsorship yet', ar: 'لا توجد ملفات أسر متاحة للكفالة بعد' },
  noneBody: {
    en: 'We publish a profile only after our team has checked the documents and the need. Until then, you can help in another way:',
    ar: 'لا ننشر أي ملف إلا بعد أن يتحقق فريقنا من الوثائق ومن الحاجة. وإلى أن يحين ذلك، يمكنك المساعدة بطريقة أخرى:',
  },
  giveOrphanCare: { en: 'Give to our orphan care program', ar: 'تبرّع لبرنامج رعاية الأيتام' },
  giveFamilies: { en: 'Give to our family support program', ar: 'تبرّع لبرنامج دعم الأسر' },
  giveGeneral: { en: 'Give where the need is greatest', ar: 'تبرّع حيث تشتدّ الحاجة' },
  knowSomeone: {
    en: 'Know a family or an orphan who needs a sponsor?',
    ar: 'هل تعرف أسرة أو يتيمًا بحاجة إلى كفالة؟',
  },
  requestSponsorship: { en: 'Request sponsorship', ar: 'اطلب كفالة' },
})

const AGE_RANGES: Record<string, [number, number]> = { young: [0, 5], middle: [6, 11], teen: [12, 17] }

interface Category { slug: string }

const SponsorBrowse = ({ kind }: { kind: Kind }) => {
  const t = useT()
  const counts = useCounts()
  const [params, setParams] = useSearchParams()
  const isOrphan = kind === 'orphan'

  const country = params.get('country') || ''
  const gender = (params.get('gender') || '') as '' | 'male' | 'female'
  const ageKey = params.get('age') || ''
  const sort = (params.get('sort') || 'waiting') as ListParams['sort']
  const needsSponsor = params.get('all') !== '1'
  const limit = Math.min(Number(params.get('n')) || 24, 200)

  const query: ListParams = useMemo(() => ({
    kind,
    country: country || undefined,
    gender: isOrphan && gender ? gender : undefined,
    age_min: isOrphan && AGE_RANGES[ageKey] ? AGE_RANGES[ageKey][0] : undefined,
    age_max: isOrphan && AGE_RANGES[ageKey] ? AGE_RANGES[ageKey][1] : undefined,
    needs_sponsor: needsSponsor,
    sort,
    limit,
  }), [kind, country, gender, ageKey, sort, needsSponsor, limit, isOrphan])

  const { data, isLoading, isError, refetch } = useQuery(['sponsorship-cases', query], () => fetchCases(query), {
    keepPreviousData: true,
    staleTime: 30_000,
  })
  const { data: stats } = useQuery('sponsorship-stats', fetchStats, { retry: false, staleTime: 60_000 })
  const { data: categories } = useQuery<Category[]>('program-categories', () => programCategoriesAPI.getAll(true), {
    retry: false, staleTime: 5 * 60_000,
  })

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete('n')
    setParams(next, { replace: true })
  }
  const clearFilters = () => setParams(new URLSearchParams(), { replace: true })

  const filtered = Boolean(country || gender || ageKey || !needsSponsor)
  const other = isOrphan ? 'family' : 'orphan'
  const otherWaiting = stats ? stats[other].waiting > 0 : false
  const published = stats ? stats[kind].published > 0 : false
  const programSlug = isOrphan ? 'orphan-care' : 'helping-families'
  const program = categories?.find((c) => c.slug === programSlug)
  const title = t(isOrphan ? C.sponsorAnOrphan : C.sponsorAFamily)

  const emptyState = () => {
    if (filtered) {
      return (
        <div className="card mx-auto max-w-2xl p-8 text-center sm:p-10">
          <SearchX aria-hidden="true" className="mx-auto h-10 w-10 text-gray-500" />
          <h2 className="mt-4 text-2xl font-heading font-semibold text-primary-950">{t(M.emptyFilteredTitle)}</h2>
          <p className="mx-auto mt-2 max-w-lg text-gray-700">{t(M.emptyFilteredBody)}</p>
          <button type="button" className="btn-primary mt-6" onClick={clearFilters}>{t(M.clear)}</button>
        </div>
      )
    }
    const fullySponsored = published
    return (
      <div className="card mx-auto max-w-3xl p-8 sm:p-10">
        <HeartHandshake aria-hidden="true" className="h-10 w-10 text-accent-700" />
        <h2 className="mt-4 text-2xl font-heading font-semibold text-primary-950 sm:text-3xl">
          {t(fullySponsored
            ? (isOrphan ? M.fullOrphansTitle : M.fullFamiliesTitle)
            : (isOrphan ? M.noneOrphansTitle : M.noneFamiliesTitle))}
        </h2>
        <p className="mt-3 text-gray-700">{t(fullySponsored ? M.fullBody : M.noneBody)}</p>
        <ul className="mt-6 space-y-3">
          {otherWaiting && (
            <li className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-gray-800">{stats && (isOrphan ? counts.waitingFamilies(stats.family.waiting) : counts.waitingChildren(stats.orphan.waiting))}</span>
              <Link to={isOrphan ? '/sponsor/families' : '/sponsor/orphans'} className="btn-primary btn-sm gap-1.5">
                {t(isOrphan ? C.sponsorAFamily : C.sponsorAnOrphan)}<ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </li>
          )}
          <li className="flex flex-wrap gap-3">
            {program && (
              <Link to={`/categories/${programSlug}`} className="btn-secondary btn-sm">{t(isOrphan ? M.giveOrphanCare : M.giveFamilies)}</Link>
            )}
            <Link to="/donate" className="btn-secondary btn-sm">{t(M.giveGeneral)}</Link>
          </li>
        </ul>
        <p className="mt-6 border-t border-gray-100 pt-4 text-sm text-gray-700">
          {t(M.knowSomeone)}{' '}
          <Link to="/sponsor/apply" className="link font-semibold">{t(M.requestSponsorship)}</Link>
        </p>
      </div>
    )
  }

  const selectClass = 'input py-2.5'
  // Nothing to filter when nothing is published: the empty state says why instead.
  const showFilters = filtered || !data || data.total > 0

  return (
    <div>
      <SEOHead
        title={title}
        description={t(isOrphan ? M.orphansLead : M.familiesLead)}
        canonicalPath={isOrphan ? '/sponsor/orphans' : '/sponsor/families'}
      />
      <PageHeader
        title={title}
        crumbs={[{ to: '/sponsor', label: t(C.sponsor) }]}
        description={t(isOrphan ? M.orphansLead : M.familiesLead)}
      >
        <Link to="/sponsor" className="link mt-4 inline-block text-sm">{t(M.howItWorks)}</Link>
      </PageHeader>

      <div className="section-container py-10 sm:py-12">
        {showFilters && (
        <form
          className="mb-8 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5"
          onSubmit={(e) => e.preventDefault()}
          aria-label={t(M.filters)}
        >
          <div className={`grid gap-4 sm:grid-cols-2 ${isOrphan ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
            <div>
              <label htmlFor="f-country" className="label">{t(M.country)}</label>
              <select id="f-country" className={selectClass} value={country} onChange={(e) => set('country', e.target.value)}>
                <option value="">{t(M.allCountries)}</option>
                {(data?.countries || []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {isOrphan && (
              <>
                <div>
                  <label htmlFor="f-gender" className="label">{t(M.gender)}</label>
                  <select id="f-gender" className={selectClass} value={gender} onChange={(e) => set('gender', e.target.value)}>
                    <option value="">{t(M.anyChild)}</option>
                    <option value="male">{t(M.boys)}</option>
                    <option value="female">{t(M.girls)}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-age" className="label">{t(M.age)}</label>
                  <select id="f-age" className={selectClass} value={ageKey} onChange={(e) => set('age', e.target.value)}>
                    <option value="">{t(M.anyAge)}</option>
                    <option value="young">{t(M.age0to5)}</option>
                    <option value="middle">{t(M.age6to11)}</option>
                    <option value="teen">{t(M.age12to17)}</option>
                  </select>
                </div>
              </>
            )}
            <div>
              <label htmlFor="f-sort" className="label">{t(M.sort)}</label>
              <select id="f-sort" className={selectClass} value={sort} onChange={(e) => set('sort', e.target.value === 'waiting' ? '' : e.target.value)}>
                <option value="waiting">{t(M.sortWaiting)}</option>
                <option value="newest">{t(M.sortNewest)}</option>
                <option value="need">{t(M.sortNeed)}</option>
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
            <label className="flex min-h-[44px] items-center gap-2.5 text-sm text-gray-800">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300 text-primary-700"
                checked={needsSponsor}
                onChange={(e) => set('all', e.target.checked ? '' : '1')}
              />
              {t(M.needsSponsor)}
            </label>
            {filtered && (
              <button type="button" className="btn-ghost btn-sm" onClick={clearFilters}>{t(M.clear)}</button>
            )}
          </div>
        </form>
        )}

        {isLoading && <p role="status" className="py-12 text-center text-gray-600">{t(C.loading)}</p>}

        {isError && (
          <div role="alert" className="alert-error justify-between">
            <span>{t(M.loadError)}</span>
            <button type="button" className="btn-secondary btn-sm" onClick={() => refetch()}>{t(C.tryAgain)}</button>
          </div>
        )}

        {data && (
          <>
            {data.items.length === 0 ? emptyState() : (
              <>
                <p className="mb-4 text-sm font-medium text-gray-700" aria-live="polite">{counts.profiles(data.total, kind)}</p>
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {data.items.map((card) => <CaseCard key={card.reference} card={card} />)}
                </div>
              </>
            )}
            {data.total > data.items.length && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => { const next = new URLSearchParams(params); next.set('n', String(limit + 24)); setParams(next, { replace: true }) }}
                >
                  {t(M.more)}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default SponsorBrowse
