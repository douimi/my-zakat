/**
 * The admin "Impact report" panel against routers/impact_reports.py: the empty
 * state, writing and saving a draft, publishing, unpublishing, the preview,
 * and the list badge.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react'
import ImpactReportPanel, { ImpactReportStatusBadge, type AdminImpactReport } from '../ImpactReportPanel'

const showError = vi.fn()
const showSuccess = vi.fn()
vi.mock('../../../contexts/ToastContext', () => ({
  useToast: () => ({ showError, showSuccess }),
}))
vi.mock('../../../store/authStore', () => ({
  useAuthStore: (selector: (s: { token: string | null }) => unknown) => selector({ token: 'test-token' }),
}))

const REPORT: AdminImpactReport = {
  id: 1, status: 'draft', published_at: null, updated_at: '2026-12-10T09:00:00',
  title: '48 families received food parcels', title_ar: null,
  summary: 'Every family on the list received a parcel.', summary_ar: null,
  body: 'First.\n\nSecond.', body_ar: null,
  people_reached: 48, people_unit: 'families', amount_spent_cents: 432050, amount_spent_usd: 4320.5,
  delivered_on: '2026-12-05', location: 'Khan Younis',
}

type Route = (url: string, init?: RequestInit) => { status?: number; body: unknown }

/** fetch answered by `route`, every call recorded. */
const mockApi = (route: Route) => {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const { status = 200, body } = route(url, init)
    return { ok: status < 400, status, json: async () => body }
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const calls = (fn: ReturnType<typeof mockApi>) =>
  fn.mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method || 'GET'} ${String(url).replace(/^.*\/api/, '/api')}`)

beforeEach(() => { vi.clearAllMocks() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('ImpactReportPanel', () => {
  it('offers to write one when there is none, and saves a draft', async () => {
    let saved: Record<string, unknown> | null = null
    const api = mockApi((url, init) => {
      if (init?.method === 'PUT') {
        saved = JSON.parse(String(init.body))
        return { body: { exists: true, report: { ...REPORT, title: 'Wells dug', summary: null, body: null } } }
      }
      return { body: { exists: false, report: null } }
    })
    const onStatusChange = vi.fn()
    render(<ImpactReportPanel target="partner" projectId={7} onStatusChange={onStatusChange} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Write the impact report' }))
    fireEvent.change(screen.getByLabelText('Title *'), { target: { value: 'Wells dug' } })
    fireEvent.change(screen.getByLabelText('People reached'), { target: { value: '120' } })
    fireEvent.change(screen.getByLabelText('Who was reached'), { target: { value: 'people' } })
    fireEvent.change(screen.getByLabelText('Amount spent (USD)'), { target: { value: '2500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(onStatusChange).toHaveBeenCalledWith('draft'))
    expect(calls(api)).toEqual(['GET /api/project-proposals/7/impact-report', 'PUT /api/project-proposals/7/impact-report'])
    expect(saved).toMatchObject({ title: 'Wells dug', people_reached: 120, people_unit: 'people', amount_spent: 2500, delivered_on: null })
    expect(await screen.findByTestId('impact-report-view')).toBeInTheDocument()
    expect(screen.getByText('Report draft')).toBeInTheDocument()
  })

  it('keeps the Arabic version folded, right to left when opened', async () => {
    mockApi(() => ({ body: { exists: false, report: null } }))
    render(<ImpactReportPanel target="appeal" projectId={3} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Write the impact report' }))
    const toggle = screen.getByRole('button', { name: /Arabic version \(optional\)/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('Title in Arabic')).toBeNull()
    fireEvent.click(toggle)
    expect(screen.getByLabelText('Title in Arabic')).toHaveAttribute('dir', 'rtl')
    expect(screen.getByLabelText('The report in Arabic')).toHaveAttribute('dir', 'rtl')
  })

  it('will not publish without a summary', async () => {
    const api = mockApi(() => ({ body: { exists: false, report: null } }))
    render(<ImpactReportPanel target="partner" projectId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Write the impact report' }))
    fireEvent.change(screen.getByLabelText('Title *'), { target: { value: 'Wells dug' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    expect(showError).toHaveBeenCalledWith('Impact report', expect.stringContaining('summary'))
    expect(calls(api)).toEqual(['GET /api/project-proposals/7/impact-report'])
  })

  it('publishes a draft from the editor: saves, then publishes', async () => {
    const api = mockApi((url, init) => {
      if (url.endsWith('/publish')) return { body: { exists: true, report: { ...REPORT, status: 'published', published_at: '2026-12-11T10:00:00' } } }
      if (init?.method === 'PUT') return { body: { exists: true, report: REPORT } }
      return { body: { exists: true, report: REPORT } }
    })
    const onStatusChange = vi.fn()
    render(<ImpactReportPanel target="appeal" projectId={3} onStatusChange={onStatusChange} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    expect(screen.getByLabelText('Title *')).toHaveValue(REPORT.title)
    expect(screen.getByLabelText('Amount spent (USD)')).toHaveValue(4320.5)
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(onStatusChange).toHaveBeenCalledWith('published'))
    expect(calls(api)).toEqual([
      'GET /api/fundraising-projects/3/impact-report',
      'PUT /api/fundraising-projects/3/impact-report',
      'POST /api/fundraising-projects/3/impact-report/publish',
    ])
    expect(await screen.findByText('Report published')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeInTheDocument()
  })

  it('unpublishes a published report', async () => {
    const api = mockApi((url) => url.endsWith('/unpublish')
      ? { body: { exists: true, report: { ...REPORT, status: 'draft', published_at: '2026-12-11T10:00:00' } } }
      : { body: { exists: true, report: { ...REPORT, status: 'published', published_at: '2026-12-11T10:00:00' } } })
    const onStatusChange = vi.fn()
    render(<ImpactReportPanel target="partner" projectId={7} onStatusChange={onStatusChange} />)
    expect(await screen.findByText(/On the website since/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
    await waitFor(() => expect(onStatusChange).toHaveBeenCalledWith('draft'))
    expect(calls(api)).toContain('POST /api/project-proposals/7/impact-report/unpublish')
    expect(await screen.findByRole('button', { name: 'Publish' })).toBeInTheDocument()
  })

  it('previews it as the site shows it, in English or Arabic', async () => {
    mockApi(() => ({ body: { exists: true, report: { ...REPORT, title_ar: 'حفر الآبار' } } }))
    render(<ImpactReportPanel target="partner" projectId={7} />)
    expect(screen.queryByTestId('impact-report-preview')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Show preview' }))
    const preview = screen.getByTestId('impact-report-preview')
    expect(within(preview).getByRole('heading', { name: REPORT.title })).toBeInTheDocument()
    expect(within(preview).getByText('48 families')).toBeInTheDocument()
    fireEvent.click(within(preview).getByRole('button', { name: 'Arabic' }))
    expect(within(preview).getByRole('heading', { name: 'حفر الآبار' })).toBeInTheDocument()
    expect(within(preview).getByText('تقرير الأثر')).toBeInTheDocument()
  })

  it('shows the server refusal', async () => {
    mockApi((url, init) => init?.method === 'PUT'
      ? { status: 400, body: { detail: 'Choose who was reached: families, people.' } }
      : { body: { exists: false, report: null } })
    render(<ImpactReportPanel target="partner" projectId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Write the impact report' }))
    fireEvent.change(screen.getByLabelText('Title *'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(showError).toHaveBeenCalledWith('Impact report', 'Choose who was reached: families, people.'))
    expect(screen.getByTestId('impact-report-editor')).toBeInTheDocument()
  })
})

describe('ImpactReportStatusBadge', () => {
  it('says published, draft, or nothing', () => {
    const { rerender, container } = render(<ImpactReportStatusBadge status="published" />)
    expect(screen.getByText('Report published')).toBeInTheDocument()
    rerender(<ImpactReportStatusBadge status="draft" />)
    expect(screen.getByText('Report draft')).toBeInTheDocument()
    rerender(<ImpactReportStatusBadge status={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
