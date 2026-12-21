/**
 * "Where should your donation go?": step 2 of the Donate page.
 *
 * It replaces two fields that asked the same thing (a static "Purpose" list
 * and a project picker). What a donor actually decides is where the money goes:
 *
 *   - the cause they arrived from (a program, an urgent need, a pop-up), if any;
 *   - "where the need is greatest", the default: giving must not require choosing;
 *   - one of the projects open for donations.
 *
 * Built to stay light however many projects are open: at most three appear as
 * rows (featured first, as the API orders them), the rest sit in one
 * "More projects" dropdown.
 *
 * What the old purpose list also carried, whether this is zakat, is a
 * religious distinction, not a destination, so it is one checkbox here. A
 * donor arriving from the zakat al-fitr or kaffarah calculator is paying that
 * specific obligation; it is shown as a fixed line instead.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { isProjectOpen, type Project } from './FundraisingProjectsSection'
import { defineMessages, useFormat, useT } from '../i18n'

const M = defineMessages({
  legend: { en: 'Where should your donation go?', ar: 'إلى أين يذهب تبرعك؟' },
  anywhere: { en: 'Where the need is greatest', ar: 'حيث تشتد الحاجة' },
  anywhereHint: {
    en: 'Our team sends it to the most urgent need.',
    ar: 'يوجّهه فريقنا إلى أشد الاحتياجات إلحاحًا.',
  },
  causeHint: { en: 'Your choice', ar: 'اختيارك' },
  raisedOf: { en: '{raised} raised of {goal}', ar: 'جُمع {raised} من أصل {goal}' },
  moreProjects: { en: 'More projects ({count})', ar: 'مشاريع أخرى ({count})' },
  percentFunded: { en: '{percent}% funded', ar: 'مُوِّل {percent}%' },
  chooseProject: { en: 'Choose a project…', ar: 'اختر مشروعًا…' },
  projectHint: {
    en: 'Your gift counts toward this project’s goal as soon as the payment goes through.',
    ar: 'يُحتسب تبرعك ضمن هدف هذا المشروع فور إتمام الدفع.',
  },
  isZakat: { en: 'This is my zakat', ar: 'هذا التبرع من زكاتي' },
  isZakatHint: {
    en: 'We will give it only to people eligible to receive zakat.',
    ar: 'لن نصرفه إلا لمن تحق لهم الزكاة.',
  },
  paying: { en: 'You are paying: {type}', ar: 'أنت تؤدي: {type}' },
  notThis: { en: 'This is not {type}', ar: 'ليس هذا {type}' },
  zakatAlFitr: { en: 'Zakat al-fitr', ar: 'زكاة الفطر' },
  kaffarah: { en: 'Kaffarah', ar: 'الكفارة' },
  fidya: { en: 'Fidya', ar: 'الفدية' },
})

/** Obligations with their own rules, set by the calculator the donor came from. */
export const FIXED_GIVING_TYPES = { 'Zakat al-Fitr': M.zakatAlFitr, Kaffarah: M.kaffarah, Fidya: M.fidya } as const
export type FixedGivingType = keyof typeof FIXED_GIVING_TYPES

export type Destination =
  | { kind: 'general' }
  | { kind: 'cause'; title: string }
  | { kind: 'project'; id: number; title: string }

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
const CARDS = 3

/**
 * The numbered heading of one step of the Donate form. Lives here because this
 * component renders step 2's heading inside its own <legend>.
 */
export const StepTitle = ({ n, id, children }: { n: number; id?: string; children: ReactNode }) => (
  <h2 id={id} className="flex items-center gap-3 font-heading text-xl font-semibold text-primary-950 sm:text-2xl">
    <span
      aria-hidden="true"
      className="ltr-nums flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-900 font-sans text-sm font-semibold text-white"
    >
      {n}
    </span>
    {children}
  </h2>
)

interface Props {
  value: Destination
  onChange: (d: Destination) => void
  /** A cause named by the link the donor arrived with (not a project). */
  cause: string | null
  /** A project slug, or a title from older links, to preselect. */
  preselect: string | null
  isZakat: boolean
  onZakatChange: (v: boolean) => void
  givingType: FixedGivingType | null
  onClearGivingType: () => void
  /** When set, the legend is rendered as the numbered heading of that step. */
  step?: number
}

const DonationDestination = ({
  value, onChange, cause, preselect, isZakat, onZakatChange, givingType, onClearGivingType, step,
}: Props) => {
  const t = useT()
  const { money } = useFormat()
  const [projects, setProjects] = useState<Project[]>([])
  const [causeIsProject, setCauseIsProject] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(`${API_URL}/api/fundraising-projects/`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data: Project[]) => {
        if (cancelled || !Array.isArray(data)) return
        const open = data.filter(isProjectOpen)
        setProjects(open)
        const wanted = (preselect || '').trim().toLowerCase()
        const match = wanted && open.find((p) => p.slug === wanted || p.title.trim().toLowerCase() === wanted)
        if (match) {
          // A program/need title that is in fact a project: offer it once, as the project.
          setCauseIsProject(Boolean(cause) && match.title.trim().toLowerCase() === cause!.trim().toLowerCase())
          onChange({ kind: 'project', id: match.id, title: match.title })
        }
      })
      .catch(() => { /* the donation works without a project */ })
    return () => { cancelled = true }
    // Preselect once, from the link the donor arrived with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselect])

  const cards = projects.slice(0, CARDS)
  const more = projects.slice(CARDS)
  const selectedMore = value.kind === 'project' && more.some((p) => p.id === value.id) ? value.id : ''

  // One row per option inside a single box: a list, not a stack of cards, so
  // the question stays light however many projects are open.
  const option = (
    key: string, checked: boolean, pick: () => void, title: string,
    opts: { meta?: string; metaLabel?: string; hint?: string } = {},
  ) => (
    <label
      key={key}
      className={clsx(
        'flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors',
        checked ? 'bg-primary-50' : 'hover:bg-sand-50',
      )}
    >
      <input type="radio" name="donate-destination" className="h-4 w-4 shrink-0 accent-primary-800" checked={checked} onChange={pick} />
      <span className="min-w-0 flex-1">
        <span className={clsx('block truncate', checked ? 'font-semibold text-primary-950' : 'text-gray-900')} dir="auto">
          {title}
        </span>
        {opts.hint && <span className="block text-sm text-gray-600">{opts.hint}</span>}
      </span>
      {opts.meta && <span className="shrink-0 text-xs font-medium text-gray-600" title={opts.metaLabel}>{opts.meta}</span>}
    </label>
  )

  const raised = (p: Project) => t(M.raisedOf, {
    raised: money(Math.round(p.spent_amount * 100)), goal: money(Math.round(p.goal_amount * 100)),
  })

  return (
    <fieldset data-testid="donate-destination" className="min-w-0">
      <legend className="mb-4 w-full">
        {step ? <StepTitle n={step}>{t(M.legend)}</StepTitle> : (
          <span className="text-lg font-semibold text-gray-900">{t(M.legend)}</span>
        )}
      </legend>

      <div className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200">
        {cause && !causeIsProject && option('cause', value.kind === 'cause',
          () => onChange({ kind: 'cause', title: cause }), cause, { meta: t(M.causeHint) })}
        {option('general', value.kind === 'general', () => onChange({ kind: 'general' }), t(M.anywhere),
          { hint: t(M.anywhereHint) })}
        {cards.map((p) => option(`p${p.id}`, value.kind === 'project' && value.id === p.id,
          () => onChange({ kind: 'project', id: p.id, title: p.title }), p.title,
          { meta: t(M.percentFunded, { percent: Math.round(p.progress_percent) }), metaLabel: raised(p) }))}

        {more.length > 0 && (
          <div className={clsx('flex flex-wrap items-center gap-2 px-4 py-2.5', selectedMore && 'bg-primary-50')}>
            <label htmlFor="donate-more-projects" className="shrink-0 text-sm text-gray-700">
              {t(M.moreProjects, { count: more.length })}
            </label>
            <select
              id="donate-more-projects"
              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm"
              value={selectedMore}
              onChange={(e) => {
                const p = more.find((x) => x.id === Number(e.target.value))
                if (p) onChange({ kind: 'project', id: p.id, title: p.title })
              }}
            >
              <option value="" disabled>{t(M.chooseProject)}</option>
              {more.map((p) => <option key={p.id} value={p.id}>{p.title} — {t(M.percentFunded, { percent: Math.round(p.progress_percent) })}</option>)}
            </select>
          </div>
        )}
      </div>
      {value.kind === 'project' && <p className="help-text">{t(M.projectHint)}</p>}

      <div className="mt-4">
        {givingType ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-accent-200 bg-accent-50 px-4 py-3 text-sm font-medium text-accent-800" data-testid="donate-giving-type">
            {t(M.paying, { type: t(FIXED_GIVING_TYPES[givingType]) })}
            <button type="button" className="inline-flex min-h-[32px] items-center gap-1 text-xs font-normal underline underline-offset-2" onClick={onClearGivingType}>
              <X aria-hidden="true" className="h-3 w-3" />
              {t(M.notThis, { type: t(FIXED_GIVING_TYPES[givingType]) })}
            </button>
          </p>
        ) : (
          <label className={clsx(
            'flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
            isZakat ? 'border-primary-300 bg-primary-50' : 'border-gray-200 hover:bg-sand-50',
          )}>
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-primary-800" data-testid="donate-zakat"
              checked={isZakat} onChange={(e) => onZakatChange(e.target.checked)} />
            <span>
              <span className="block font-semibold text-gray-900">{t(M.isZakat)}</span>
              <span className="block text-sm text-gray-600">{t(M.isZakatHint)}</span>
            </span>
          </label>
        )}
      </div>
    </fieldset>
  )
}

/**
 * The text sent as the donation's purpose (Stripe line item, receipts,
 * recurring-gift records): the giving type, then where it goes.
 */
export const purposeOf = (dest: Destination, isZakat: boolean, givingType: FixedGivingType | null): string => {
  const type = givingType ?? (isZakat ? 'Zakat' : null)
  const where = dest.kind === 'general' ? null : dest.title
  return ([type, where].filter(Boolean).join(' · ') || 'General Donation').slice(0, 100)
}

export default DonationDestination
