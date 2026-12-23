/**
 * The "Impact report" panel on a Partner project or a Donation appeal (P7, the
 * project number both share): what the project achieved, written here and shown with the project
 * on the public site once published.
 *
 *   no report  → a short explanation and "Write the impact report"
 *   a report   → its status, title and summary; Edit, Publish / Unpublish,
 *                Delete; "Show preview" renders it exactly as the site does
 *                (in English, or in Arabic)
 *   editing    → title, summary, the report, the key figures, and the Arabic
 *                version folded under "Arabic version (optional)"; Save draft,
 *                Publish (or Save changes once published), Cancel
 *
 * The text is plain text: a blank line starts a new paragraph. The API is
 * routers/impact_reports.py; `onStatusChange` lets the page update the
 * "Report published" badge on its list without reloading it.
 */
import { useEffect, useState } from 'react'
import { ChevronRight, Eye, EyeOff, FileCheck2, Globe, Loader2, Pencil, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import { useAuthStore } from '../../store/authStore'
import { useToast } from '../../contexts/ToastContext'
import ImpactReportSection from '../ImpactReportSection'
import { LocaleProvider } from '../../i18n'
import type { PublicImpactReport } from '../../utils/fieldProjectsApi'
import StatusBadge from './StatusBadge'

export type ImpactReportStatus = 'draft' | 'published'
export type ImpactReportTarget = 'partner' | 'appeal'

export interface AdminImpactReport {
  id: number
  status: ImpactReportStatus
  published_at: string | null
  updated_at: string | null
  title: string
  title_ar: string | null
  summary: string | null
  summary_ar: string | null
  body: string | null
  body_ar: string | null
  people_reached: number | null
  people_unit: string | null
  amount_spent_cents: number | null
  amount_spent_usd: number | null
  delivered_on: string | null
  location: string | null
}

const BASE: Record<ImpactReportTarget, string> = {
  partner: '/api/project-proposals',
  appeal: '/api/fundraising-projects',
}

export const PEOPLE_UNITS: [string, string][] = [
  ['families', 'Families'], ['people', 'People'], ['children', 'Children'], ['orphans', 'Orphans'],
  ['students', 'Students'], ['women', 'Women'], ['patients', 'Patients'],
]

interface Form {
  title: string; title_ar: string; summary: string; summary_ar: string; body: string; body_ar: string
  people_reached: string; people_unit: string; amount_spent: string; delivered_on: string; location: string
}

const EMPTY: Form = {
  title: '', title_ar: '', summary: '', summary_ar: '', body: '', body_ar: '',
  people_reached: '', people_unit: 'families', amount_spent: '', delivered_on: '', location: '',
}

const formFrom = (r: AdminImpactReport): Form => ({
  title: r.title || '', title_ar: r.title_ar || '', summary: r.summary || '', summary_ar: r.summary_ar || '',
  body: r.body || '', body_ar: r.body_ar || '',
  people_reached: r.people_reached != null ? String(r.people_reached) : '',
  people_unit: r.people_unit || 'families',
  amount_spent: r.amount_spent_usd != null ? String(r.amount_spent_usd) : '',
  delivered_on: r.delivered_on || '', location: r.location || '',
})

const payloadFrom = (f: Form) => ({
  title: f.title.trim(), title_ar: f.title_ar, summary: f.summary, summary_ar: f.summary_ar,
  body: f.body, body_ar: f.body_ar, location: f.location,
  people_reached: f.people_reached.trim() === '' ? null : Math.max(0, Math.round(Number(f.people_reached))),
  people_unit: f.people_reached.trim() === '' ? null : f.people_unit,
  amount_spent: f.amount_spent.trim() === '' ? null : Math.max(0, Number(f.amount_spent)),
  delivered_on: f.delivered_on || null,
})

/** What the public site would receive for this report. */
const asPublic = (r: AdminImpactReport | Form, publishedAt: string | null): PublicImpactReport => {
  if ('amount_spent' in r) {
    const p = payloadFrom(r)
    return {
      title: p.title, title_ar: r.title_ar || null, summary: r.summary || null, summary_ar: r.summary_ar || null,
      body: r.body || null, body_ar: r.body_ar || null, people_reached: p.people_reached, people_unit: p.people_unit,
      amount_spent_cents: p.amount_spent != null ? Math.round(p.amount_spent * 100) : null,
      delivered_on: p.delivered_on, location: r.location || null, published_at: publishedAt,
    }
  }
  return { ...r, published_at: publishedAt }
}

const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500'

const formatDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : ''

/** The "Report published" / "Report draft" badge for a list row. Nothing when there is no report. */
export const ImpactReportStatusBadge = ({ status }: { status: ImpactReportStatus | null | undefined }) => {
  if (status === 'published') return <StatusBadge tone="success" icon={FileCheck2}>Report published</StatusBadge>
  if (status === 'draft') return <StatusBadge tone="neutral" icon={FileCheck2}>Report draft</StatusBadge>
  return null
}

const ImpactReportPanel = ({ target, projectId, projectTitle, onStatusChange }: {
  target: ImpactReportTarget
  projectId: number
  /** Used as the suggested title placeholder. */
  projectTitle?: string | null
  onStatusChange?: (status: ImpactReportStatus | null) => void
}) => {
  const token = useAuthStore((s) => s.token)
  const { showSuccess, showError } = useToast()
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
  const url = `${API_URL}${BASE[target]}/${projectId}/impact-report`

  const [report, setReport] = useState<AdminImpactReport | null | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [showArabic, setShowArabic] = useState(false)
  const [preview, setPreview] = useState<'en' | 'ar' | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  const load = async () => {
    setLoadFailed(false)
    try {
      const resp = await fetch(url, { headers })
      if (!resp.ok) throw new Error(String(resp.status))
      const body = await resp.json()
      setReport(body && body.exists && body.report ? body.report : null)
    } catch {
      setReport(null)
      setLoadFailed(true)
    }
  }

  useEffect(() => {
    setReport(undefined); setForm(null); setPreview(null); setConfirmDelete(false)
    load()
  }, [url])  // eslint-disable-line react-hooks/exhaustive-deps

  const accept = (next: AdminImpactReport | null) => {
    setReport(next)
    onStatusChange?.(next ? next.status : null)
  }

  const call = async (method: string, path: string, body?: unknown): Promise<AdminImpactReport | null | false> => {
    const resp = await fetch(`${url}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      showError('Impact report', (data && typeof data.detail === 'string' && data.detail) || 'Could not save the impact report.')
      return false
    }
    return data && data.report ? data.report : null
  }

  const save = async (publish: boolean) => {
    if (!form) return
    if (!form.title.trim()) { showError('Impact report', 'Give the report a title.'); return }
    if (publish && !form.summary.trim()) { showError('Impact report', 'Write a summary before publishing: one or two sentences.'); return }
    setBusy(true)
    try {
      let saved = await call('PUT', '', payloadFrom(form))
      if (saved && publish && saved.status !== 'published') saved = await call('POST', '/publish')
      if (saved) {
        accept(saved)
        setForm(null)
        showSuccess('Impact report', saved.status === 'published'
          ? (publish && report?.status !== 'published' ? 'Published. It now shows on the project page.' : 'Saved. The project page shows the new version.')
          : 'Draft saved. It is not on the website until you publish it.')
      }
    } catch { showError('Impact report', 'Network error') }
    finally { setBusy(false) }
  }

  const setPublished = async (publish: boolean) => {
    setBusy(true)
    try {
      const saved = await call('POST', publish ? '/publish' : '/unpublish')
      if (saved) {
        accept(saved)
        showSuccess('Impact report', publish ? 'Published. It now shows on the project page.' : 'Unpublished. It is no longer on the website.')
      }
    } catch { showError('Impact report', 'Network error') }
    finally { setBusy(false) }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const resp = await fetch(url, { method: 'DELETE', headers })
      if (resp.ok) { accept(null); setConfirmDelete(false); setPreview(null); showSuccess('Impact report', 'Deleted.') }
      else showError('Impact report', 'Could not delete the impact report.')
    } catch { showError('Impact report', 'Network error') }
    finally { setBusy(false) }
  }

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => (f ? { ...f, [key]: e.target.value } : f))

  const id = (name: string) => `impact-${target}-${projectId}-${name}`

  if (report === undefined) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-600" role="status">
        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading the impact report…
      </div>
    )
  }

  // ── Editor ─────────────────────────────────────────────────────────
  if (form) {
    const published = report?.status === 'published'
    return (
      <div className="space-y-4" data-testid="impact-report-editor">
        <p className="text-sm text-gray-600">
          Plain text: leave a blank line between paragraphs. Figures you leave empty are not shown.
        </p>
        <div>
          <label htmlFor={id('title')} className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
          <input id={id('title')} value={form.title} onChange={set('title')} maxLength={200} className={inputClass}
            placeholder={projectTitle ? `e.g. ${projectTitle}: what was delivered` : 'e.g. 48 families received food parcels'} />
        </div>
        <div>
          <label htmlFor={id('summary')} className="block text-sm font-medium text-gray-700 mb-1">Summary * <span className="font-normal text-gray-500">(one or two sentences)</span></label>
          <textarea id={id('summary')} rows={2} value={form.summary} onChange={set('summary')} maxLength={600} className={inputClass}
            placeholder="What was done, for whom, and when." />
          <p className="text-xs text-gray-500 mt-0.5 text-right">{form.summary.length}/600</p>
        </div>
        <div>
          <label htmlFor={id('body')} className="block text-sm font-medium text-gray-700 mb-1">The report</label>
          <textarea id={id('body')} rows={8} value={form.body} onChange={set('body')} maxLength={20000} className={inputClass}
            placeholder={'How the project went, what was bought and handed out, what the people said.\n\nA blank line starts a new paragraph. The site shows the first two, then "Read the full report".'} />
        </div>

        <fieldset className="rounded-lg border border-gray-200 p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-gray-600">Key figures (optional)</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={id('people')} className="block text-xs text-gray-600 mb-1">People reached</label>
              <div className="flex gap-2">
                <input id={id('people')} type="number" min="0" step="1" value={form.people_reached} onChange={set('people_reached')}
                  className={clsx(inputClass, 'max-w-[8rem]')} placeholder="48" />
                <select aria-label="Who was reached" value={form.people_unit} onChange={set('people_unit')} className={inputClass}>
                  {PEOPLE_UNITS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor={id('amount')} className="block text-xs text-gray-600 mb-1">Amount spent (USD)</label>
              <input id={id('amount')} type="number" min="0" step="0.01" value={form.amount_spent} onChange={set('amount_spent')}
                className={inputClass} placeholder="4320" />
            </div>
            <div>
              <label htmlFor={id('delivered')} className="block text-xs text-gray-600 mb-1">Delivered on</label>
              <input id={id('delivered')} type="date" value={form.delivered_on} onChange={set('delivered_on')} className={inputClass} />
            </div>
            <div>
              <label htmlFor={id('location')} className="block text-xs text-gray-600 mb-1">Location</label>
              <input id={id('location')} value={form.location} onChange={set('location')} maxLength={200} className={inputClass} placeholder="Khan Younis, Gaza" />
            </div>
          </div>
        </fieldset>

        <div className="rounded-lg border border-gray-200">
          <button type="button" onClick={() => setShowArabic((o) => !o)} aria-expanded={showArabic}
            className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold text-gray-800 hover:bg-gray-50 rounded-lg">
            <ChevronRight className={clsx('w-4 h-4 text-gray-400 transition-transform', showArabic && 'rotate-90')} aria-hidden="true" />
            Arabic version (optional)
            {!showArabic && (form.title_ar || form.summary_ar || form.body_ar) && <span className="font-normal text-xs text-gray-500">· filled in</span>}
          </button>
          {showArabic && (
            <div className="px-3 pb-3 space-y-3">
              <p className="text-xs text-gray-500">Shown on the Arabic site (/ar). Anything left empty shows in English there.</p>
              <div>
                <label htmlFor={id('title-ar')} className="block text-xs text-gray-600 mb-1">Title in Arabic</label>
                <input id={id('title-ar')} dir="rtl" lang="ar" value={form.title_ar} onChange={set('title_ar')} maxLength={200} className={inputClass} />
              </div>
              <div>
                <label htmlFor={id('summary-ar')} className="block text-xs text-gray-600 mb-1">Summary in Arabic</label>
                <textarea id={id('summary-ar')} dir="rtl" lang="ar" rows={2} value={form.summary_ar} onChange={set('summary_ar')} maxLength={600} className={inputClass} />
              </div>
              <div>
                <label htmlFor={id('body-ar')} className="block text-xs text-gray-600 mb-1">The report in Arabic</label>
                <textarea id={id('body-ar')} dir="rtl" lang="ar" rows={6} value={form.body_ar} onChange={set('body_ar')} maxLength={20000} className={inputClass} />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {published ? (
            <button type="button" onClick={() => save(false)} disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-50">
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />} Save changes
            </button>
          ) : (
            <>
              <button type="button" onClick={() => save(false)} disabled={busy}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 disabled:opacity-50">
                Save draft
              </button>
              <button type="button" onClick={() => save(true)} disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-accent-600 hover:bg-accent-700 text-white disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Globe className="w-4 h-4" aria-hidden="true" />} Publish
              </button>
            </>
          )}
          <button type="button" onClick={() => setPreview(preview ? null : 'en')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-gray-700 rounded-lg hover:bg-gray-100">
            <Eye className="w-4 h-4" aria-hidden="true" /> {preview ? 'Hide preview' : 'Preview'}
          </button>
          <button type="button" onClick={() => { setForm(null); setPreview(null) }} disabled={busy}
            className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900">Cancel</button>
        </div>
        {preview && <Preview report={asPublic(form, report?.published_at || new Date().toISOString())} lang={preview} onLang={setPreview} />}
      </div>
    )
  }

  // ── No report yet ─────────────────────────────────────────────────
  if (!report) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-5 text-center" data-testid="impact-report-empty">
        <FileCheck2 className="w-8 h-8 text-gray-400 mx-auto" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold text-gray-900">No impact report yet</p>
        <p className="mt-1 text-sm text-gray-600 max-w-md mx-auto">
          Tell donors what this project achieved: a short summary, a few figures, and the story. It shows on the project's public page once you publish it.
        </p>
        {loadFailed && <p className="mt-2 text-xs text-red-700">Could not check for an existing report. <button type="button" className="underline" onClick={load}>Try again</button></p>}
        <button type="button" onClick={() => { setForm({ ...EMPTY }); setShowArabic(false) }} disabled={loadFailed}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-primary-600 hover:bg-primary-700 text-white disabled:opacity-50">
          <Pencil className="w-4 h-4" aria-hidden="true" /> Write the impact report
        </button>
      </div>
    )
  }

  // ── A report ──────────────────────────────────────────────────────
  const published = report.status === 'published'
  return (
    <div className="space-y-3" data-testid="impact-report-view">
      <div className="flex flex-wrap items-center gap-2">
        <ImpactReportStatusBadge status={report.status} />
        <span className="text-xs text-gray-500">
          {published
            ? `On the website since ${formatDate(report.published_at)}`
            : 'Not on the website. Publish it when it is ready.'}
          {report.updated_at ? ` · last edited ${formatDate(report.updated_at)}` : ''}
        </span>
      </div>
      <div>
        <p className="font-semibold text-gray-900">{report.title}</p>
        {report.summary && <p className="text-sm text-gray-700 line-clamp-2 mt-0.5">{report.summary}</p>}
        {(report.title_ar || report.summary_ar || report.body_ar) && <p className="text-xs text-gray-500 mt-1">Arabic version included</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => { setForm(formFrom(report)); setShowArabic(false); setPreview(null) }} disabled={busy}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 disabled:opacity-50">
          <Pencil className="w-4 h-4" aria-hidden="true" /> Edit
        </button>
        {published ? (
          <button type="button" onClick={() => setPublished(false)} disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 disabled:opacity-50">
            <EyeOff className="w-4 h-4" aria-hidden="true" /> Unpublish
          </button>
        ) : (
          <button type="button" onClick={() => setPublished(true)} disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg bg-accent-600 hover:bg-accent-700 text-white disabled:opacity-50">
            <Globe className="w-4 h-4" aria-hidden="true" /> Publish
          </button>
        )}
        <button type="button" onClick={() => setPreview(preview ? null : 'en')}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-gray-700 rounded-lg hover:bg-gray-100">
          <Eye className="w-4 h-4" aria-hidden="true" /> {preview ? 'Hide preview' : 'Show preview'}
        </button>
        <span className="flex-1" />
        {confirmDelete ? (
          <span className="inline-flex items-center gap-2 text-sm">
            <span className="text-gray-700">Delete this report?</span>
            <button type="button" onClick={remove} disabled={busy} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium">Delete</button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="px-2 py-1.5 text-gray-600">Keep it</button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} disabled={busy}
            className="inline-flex items-center gap-1.5 px-2 py-2 text-sm text-red-700 rounded-lg hover:bg-red-50" aria-label="Delete the impact report">
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {preview && <Preview report={asPublic(report, report.published_at || new Date().toISOString())} lang={preview} onLang={setPreview} />}
    </div>
  )
}

/** The report as the public site renders it, in either language. */
const Preview = ({ report, lang, onLang }: { report: PublicImpactReport; lang: 'en' | 'ar'; onLang: (l: 'en' | 'ar') => void }) => (
  <div className="rounded-lg border border-gray-200 bg-white p-3" data-testid="impact-report-preview">
    <div className="mb-3 flex items-center justify-between gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">How it looks on the project page</p>
      <div className="inline-flex rounded-lg border border-gray-200 p-0.5 text-xs" role="group" aria-label="Preview language">
        {(['en', 'ar'] as const).map((l) => (
          <button key={l} type="button" onClick={() => onLang(l)} aria-pressed={lang === l}
            className={clsx('px-2.5 py-1 rounded-md', lang === l ? 'bg-primary-600 text-white' : 'text-gray-700 hover:bg-gray-100')}>
            {l === 'en' ? 'English' : 'Arabic'}
          </button>
        ))}
      </div>
    </div>
    <LocaleProvider locale={lang}>
      <div dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
        <ImpactReportSection report={report} headingId={`impact-preview-${lang}`} />
      </div>
    </LocaleProvider>
  </div>
)

export default ImpactReportPanel
