/**
 * The impact report on the public site: the section on a project page, the
 * badge on the cards, and both project pages showing it.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import ImpactReportSection from '../ImpactReportSection'
import CompletedProjectCard from '../CompletedProjectCard'
import { ProjectCard, type Project } from '../FundraisingProjectsSection'
import CompletedProjectDetail from '../../pages/CompletedProjectDetail'
import FundraisingProjectDetail from '../../pages/FundraisingProjectDetail'
import { LocaleProvider, type Locale } from '../../i18n'
import type { ProjectItem, PublicImpactReport } from '../../utils/fieldProjectsApi'

const REPORT: PublicImpactReport = {
  title: '48 families received food parcels',
  title_ar: 'وصلت السلال الغذائية إلى 48 أسرة',
  summary: 'Every family on the list received a parcel in the first week of December.',
  summary_ar: null,
  body: 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph with <script>alert(1)</script>.',
  body_ar: null,
  people_reached: 48,
  people_unit: 'families',
  amount_spent_cents: 432050,
  delivered_on: '2026-12-05',
  location: 'Khan Younis',
  published_at: '2026-12-10T09:00:00',
}

const renderIn = (node: React.ReactNode, locale: Locale = 'en') =>
  render(<LocaleProvider locale={locale}><MemoryRouter>{node}</MemoryRouter></LocaleProvider>)

const stubFetch = (body: unknown) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }))

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('ImpactReportSection', () => {
  it('shows the title, the date, the summary and the key figures', () => {
    renderIn(<ImpactReportSection report={REPORT} />)
    expect(screen.getByRole('heading', { level: 2, name: REPORT.title })).toBeInTheDocument()
    expect(screen.getByText('Impact report')).toBeInTheDocument()
    expect(screen.getByText('Published December 10, 2026')).toBeInTheDocument()
    expect(screen.getByText(REPORT.summary!)).toBeInTheDocument()
    expect(within(screen.getByTestId('impact-figure-reached')).getByText('48 families')).toBeInTheDocument()
    expect(within(screen.getByTestId('impact-figure-spent')).getByText('$4,320.50')).toBeInTheDocument()
    expect(within(screen.getByTestId('impact-figure-delivered')).getByText('December 5, 2026')).toBeInTheDocument()
    expect(within(screen.getByTestId('impact-figure-where')).getByText('Khan Younis')).toBeInTheDocument()
  })

  it('never shows a zero or an empty figure', () => {
    renderIn(<ImpactReportSection report={{ ...REPORT, people_reached: 0, amount_spent_cents: 0, delivered_on: null, location: '' }} />)
    expect(screen.queryByTestId(/impact-figure-/)).toBeNull()
    expect(screen.queryByText(/\$0/)).toBeNull()
    expect(screen.queryByRole('definition')).toBeNull()
  })

  it('shows the first paragraphs, then the rest on request, as text', () => {
    renderIn(<ImpactReportSection report={REPORT} />)
    expect(screen.getByText('First paragraph.')).toBeInTheDocument()
    expect(screen.getByText('Second paragraph.')).toBeInTheDocument()
    expect(screen.queryByText(/Third paragraph/)).toBeNull()
    const more = screen.getByRole('button', { name: 'Read the full report' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(more)
    // Markup typed in the admin is shown as typed, never run.
    expect(screen.getByText('Third paragraph with <script>alert(1)</script>.')).toBeInTheDocument()
    expect(document.querySelector('[data-testid="impact-report"] script')).toBeNull()
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('has no toggle when the report is short', () => {
    renderIn(<ImpactReportSection report={{ ...REPORT, body: 'Only one paragraph.' }} />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('uses the Arabic fields on /ar when they are filled, and the English marked as such when not', () => {
    renderIn(<ImpactReportSection report={REPORT} />, 'ar')
    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading).toHaveTextContent(REPORT.title_ar!)
    expect(heading).not.toHaveAttribute('lang')
    expect(screen.getByText('تقرير الأثر')).toBeInTheDocument()
    // No Arabic summary: the English one, marked English, direction from its text.
    const summary = screen.getByText(REPORT.summary!)
    expect(summary).toHaveAttribute('lang', 'en')
    expect(summary).toHaveAttribute('dir', 'auto')
  })

  it('renders nothing without a report', () => {
    const { container } = renderIn(<ImpactReportSection report={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

const item = (extra: Partial<ProjectItem> = {}): ProjectItem => ({
  kind: 'proposal', key: 'p1', id: 1, title: 'Water well', location: 'Khan Younis', beneficiaries: 48,
  beneficiaries_label: 'families', amount_usd: 4500, completed: true, completed_at: '2026-11-30T00:00:00',
  photos: 0, videos: 0, cover_url: null, page: '/completed-projects/1', fundraising: null, ...extra,
})

const appealProject = (overrides: Partial<Project> = {}): Project => ({
  id: 5, title: 'Winter blankets', slug: 'winter-blankets', short_description: 'Blankets for families',
  image_url: null, goal_amount: 1000, spent_amount: 1000, remaining_amount: 0, progress_percent: 100,
  currency: 'USD', suggested_donation: null, deadline: null, status: 'completed', is_active: true,
  is_featured: false, category: 'Relief', ...overrides,
})

describe('the cards', () => {
  it('a partner project with a report and no photos opens its page and says so', () => {
    renderIn(<CompletedProjectCard project={item({ has_impact_report: true })} />)
    expect(screen.getByTestId('impact-report-badge')).toHaveTextContent('Impact report')
    const link = screen.getByRole('link', { name: 'Water well: Read the impact report' })
    expect(link).toHaveAttribute('href', '/completed-projects/1')
  })

  it('a card without a report has no badge, and stays unlinked without photos', () => {
    renderIn(<CompletedProjectCard project={item()} />)
    expect(screen.queryByTestId('impact-report-badge')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('a funded appeal with a report links to its page', () => {
    renderIn(<ProjectCard project={appealProject()}
      media={{ photos: 0, videos: 0, cover_url: null, page: '/projects/winter-blankets', has_impact_report: true }} />)
    expect(screen.getByTestId('impact-report-badge')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Winter blankets' })).toHaveAttribute('href', '/projects/winter-blankets')
    expect(screen.getByText('Read the impact report')).toBeInTheDocument()
  })

  it('the appeal card is unchanged without a report', () => {
    renderIn(<ProjectCard project={appealProject()} />)
    expect(screen.queryByTestId('impact-report-badge')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('the project pages', () => {
  it('a partner project page shows its report before the photos', async () => {
    stubFetch({ ...item({ has_impact_report: true }), impact_report: REPORT, media: [] })
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/completed-projects/1']}>
          <Routes><Route path="/completed-projects/:id" element={<CompletedProjectDetail />} /></Routes>
        </MemoryRouter>
      </HelmetProvider>,
    )
    const heading = await screen.findByRole('heading', { level: 2, name: REPORT.title })
    const field = screen.getByRole('heading', { level: 2, name: 'Photos and videos from the field' })
    expect(heading.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Impact report' })).toHaveAttribute('href', '#impact-report')
  })

  it('a donation appeal page shows its report', async () => {
    const f = appealProject()
    stubFetch({
      ...item({ kind: 'fundraising', key: 'f5', id: 5, title: f.title, page: '/projects/winter-blankets', fundraising: f }),
      has_impact_report: true, impact_report: REPORT, media: [],
    })
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/projects/winter-blankets']}>
          <Routes><Route path="/projects/:slug" element={<FundraisingProjectDetail />} /></Routes>
        </MemoryRouter>
      </HelmetProvider>,
    )
    expect(await screen.findByRole('heading', { level: 2, name: REPORT.title })).toBeInTheDocument()
    expect(screen.getByTestId('impact-figure-reached')).toHaveTextContent('48 families')
  })

  it('a page without a report has no report section', async () => {
    stubFetch({ ...item(), media: [] })
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/completed-projects/1']}>
          <Routes><Route path="/completed-projects/:id" element={<CompletedProjectDetail />} /></Routes>
        </MemoryRouter>
      </HelmetProvider>,
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Water well' })).toBeInTheDocument()
    expect(screen.queryByTestId('impact-report')).toBeNull()
  })
})
