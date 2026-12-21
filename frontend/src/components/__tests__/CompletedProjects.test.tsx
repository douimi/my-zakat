/**
 * "Our projects": proposals and fundraising projects in one homepage section,
 * each tagged Completed or not, opening its page where it has photos; and the
 * two project pages.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import OurProjectsSection from '../OurProjectsSection'
import CompletedProjectDetail from '../../pages/CompletedProjectDetail'
import FundraisingProjectDetail from '../../pages/FundraisingProjectDetail'
import type { Project } from '../FundraisingProjectsSection'
import { cleanLocation, repairText, tidyTitle, useBeneficiaries } from '../CompletedProjectCard'
import { LocaleProvider, type Locale } from '../../i18n'

const proposal = (id: number, title: string, extra: Record<string, unknown> = {}) => ({
  kind: 'proposal', key: `p${id}`, id, title, location: 'Khan Younis', beneficiaries: 48,
  beneficiaries_label: 'families', amount_usd: 4500, completed: true, completed_at: '2026-11-30T00:00:00',
  photos: 3, videos: 1, cover_url: `/api/media-library/${id}/thumb`, page: `/completed-projects/${id}`,
  fundraising: null, ...extra,
})

const fundraisingProject = (overrides: Partial<Project> = {}): Project => ({
  id: 5, title: 'Winter blankets', slug: 'winter-blankets', short_description: 'Blankets for families',
  image_url: null, goal_amount: 1000, spent_amount: 400, remaining_amount: 600, progress_percent: 40,
  currency: 'USD', suggested_donation: null, deadline: null, status: 'active', is_active: true,
  is_featured: false, category: 'Relief', ...overrides,
})

const appeal = (extra: Record<string, unknown> = {}, overrides: Partial<Project> = {}) => {
  const f = fundraisingProject(overrides)
  return {
    kind: 'fundraising', key: `f${f.id}`, id: f.id, title: f.title, location: null, beneficiaries: null,
    beneficiaries_label: null, amount_usd: null, completed: f.status === 'completed', completed_at: null,
    photos: 0, videos: 0, cover_url: null, page: `/projects/${f.slug}`, fundraising: f, ...extra,
  }
}

const stubFetch = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body }))

const cardOf = async (title: string) =>
  (await screen.findByRole('heading', { name: title })).closest('.card-media') as HTMLElement

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('OurProjectsSection', () => {
  const renderSection = () => render(<MemoryRouter><OurProjectsSection /></MemoryRouter>)

  it('shows proposals and fundraising projects together, each tagged', async () => {
    stubFetch({ total: 3, items: [
      proposal(1, 'Water well'),
      appeal(),
      proposal(2, 'School repair', { completed: false, completed_at: null, photos: 0, videos: 0, cover_url: null }),
    ] })
    renderSection()
    expect(await screen.findByRole('heading', { name: 'Our projects' })).toBeInTheDocument()
    expect(within(await cardOf('Water well')).getByText('Completed')).toBeInTheDocument()
    expect(within(await cardOf('School repair')).getByText('In progress')).toBeInTheDocument()
    const donate = within(await cardOf('Winter blankets')).getByRole('link', { name: 'Donate to this project' })
    expect(donate).toHaveAttribute('href', expect.stringContaining('project=winter-blankets'))
  })

  it('opens a project page only where there are photos or videos, completed or not', async () => {
    stubFetch({ total: 3, items: [
      proposal(1, 'Water well'),
      proposal(2, 'School repair', { completed: false, completed_at: null, photos: 0, videos: 0, cover_url: null }),
      proposal(3, 'Clinic', { completed: false, completed_at: null, photos: 2, videos: 0 }),
    ] })
    renderSection()
    expect(await screen.findByRole('link', { name: /Water well/ })).toHaveAttribute('href', '/completed-projects/1')
    expect(screen.getByRole('link', { name: /Clinic/ })).toHaveAttribute('href', '/completed-projects/3')
    expect(within(await cardOf('School repair')).queryByRole('link')).toBeNull()
  })

  it('a fundraising project with photos opens its page and keeps its Donate button', async () => {
    stubFetch({ total: 1, items: [appeal({ photos: 4, videos: 1, cover_url: '/api/media-library/9/thumb' })] })
    renderSection()
    const card = await cardOf('Winter blankets')
    expect(within(card).getByRole('link', { name: 'Winter blankets' })).toHaveAttribute('href', '/projects/winter-blankets')
    expect(within(card).getByRole('link', { name: 'Donate to this project' })).toBeInTheDocument()
    expect(within(card).getByText('4')).toBeInTheDocument()
  })

  it('tags a completed fundraising project Completed', async () => {
    stubFetch({ total: 1, items: [appeal({}, { status: 'completed', progress_percent: 100, remaining_amount: 0 })] })
    renderSection()
    const card = await cardOf('Winter blankets')
    expect(within(card).getByText('Completed')).toBeInTheDocument()
    expect(within(card).queryByRole('link', { name: 'Donate to this project' })).toBeNull()
  })

  it('shows the first six, and the rest on request', async () => {
    const items = Array.from({ length: 8 }, (_, i) => proposal(i + 1, `Project ${i + 1}`))
    stubFetch({ total: 8, items })
    renderSection()
    expect(await screen.findByRole('heading', { name: 'Project 6' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Project 7' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show all projects (8)' }))
    expect(screen.getByRole('heading', { name: 'Project 8' })).toBeInTheDocument()
  })

  it('stays hidden when there is no project', async () => {
    stubFetch({ total: 0, items: [] })
    const { container } = renderSection()
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})

const media = [
  { id: 11, media_type: 'image', url: '/api/media-library/11/file', thumbnail_url: '/api/media-library/11/thumb', title: 'Water flowing', description: null },
  { id: 12, media_type: 'video', url: '/api/media-library/12/file', thumbnail_url: null, title: null, description: null },
]

describe('CompletedProjectDetail', () => {
  const renderPage = () => render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/completed-projects/1']}>
        <Routes><Route path="/completed-projects/:id" element={<CompletedProjectDetail />} /></Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )

  it('shows the project with its photos and videos, photos in a lightbox', async () => {
    stubFetch({ ...proposal(1, 'Water well'), media })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Water well' })).toBeInTheDocument()
    expect(screen.getByText('48 families')).toBeInTheDocument()
    expect(document.querySelector('video')).not.toBeNull()
    fireEvent.click(screen.getByAltText('Water flowing'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says a project under way is in progress', async () => {
    stubFetch({ ...proposal(1, 'Water well', { completed: false, completed_at: null, photos: 0, videos: 0 }), media: [] })
    renderPage()
    expect(await screen.findByText('In progress')).toBeInTheDocument()
    expect(screen.getByText('Photos and videos from the field will appear here once the team sends them.')).toBeInTheDocument()
  })

  it('says when the project is not found', async () => {
    stubFetch({ detail: 'Project not found' }, 404)
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument()
  })
})

describe('FundraisingProjectDetail', () => {
  const renderPage = () => render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/projects/winter-blankets']}>
        <Routes><Route path="/projects/:slug" element={<FundraisingProjectDetail />} /></Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )

  it('shows the appeal, a Donate button while open, and its photos', async () => {
    stubFetch({ ...appeal({ photos: 1, videos: 1 }, { description: 'Long story' }), media })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Winter blankets' })).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls[0][0]).toMatch(/\/api\/field-projects\/fundraising\/winter-blankets$/)
    expect(screen.getByRole('link', { name: 'Donate to this project' })).toBeInTheDocument()
    expect(screen.getByText('40% funded')).toBeInTheDocument()
    // The long description starts collapsed.
    expect(screen.queryByText('Long story')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Read more' }))
    expect(screen.getByText('Long story')).toBeInTheDocument()
    expect(screen.getByAltText('Water flowing')).toBeInTheDocument()
  })

  it('a completed appeal is tagged and takes no donation', async () => {
    stubFetch({ ...appeal({}, { status: 'completed', progress_percent: 100, remaining_amount: 0 }), media: [] })
    renderPage()
    expect(await screen.findByText('Completed')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Donate to this project' })).toBeNull()
  })
})

describe('display helpers for admin-entered text', () => {
  it('puts an ALL-CAPS title in sentence case and keeps place names', () => {
    expect(tidyTitle('TARGETED ZAKAT ASSISTANCE FOR VULNERABLE FAMILIES IN AFGHANISTAN'))
      .toBe('Targeted zakat assistance for vulnerable families in Afghanistan')
    expect(tidyTitle('Clothing Aid for 150 Children in Gaza')).toBe('Clothing Aid for 150 Children in Gaza')
  })

  it('repairs punctuation saved in the wrong encoding', () => {
    expect(repairText('Wrap Gaza in Warmth \u00e2\u20ac\u201c Help Us')).toBe('Wrap Gaza in Warmth \u2013 Help Us')
  })

  it('leaves out a location that is really a truncated sentence', () => {
    expect(cleanLocation('Displacement camps in Khan Yunis, Gaza Strip, Palestine.')).toBe('Displacement camps in Khan Yunis, Gaza Strip, Palestine')
    expect(cleanLocation('The project will be implemented in Khan Yunis, Gaza Strip, Palestine, targeting 50 vulnerable households within the loca')).toBeNull()
  })

  it('pluralises the beneficiary noun in English and Arabic', () => {
    const Probe = ({ count, label }: { count: number; label: string }) => <span>{useBeneficiaries()(count, label)}</span>
    const say = (locale: Locale, count: number, label: string) => {
      const { container, unmount } = render(<LocaleProvider locale={locale}><Probe count={count} label={label} /></LocaleProvider>)
      const text = container.textContent
      unmount()
      return text
    }
    expect(say('en', 100, 'family')).toBe('100 families')
    expect(say('en', 1, 'families')).toBe('1 family')
    expect(say('en', 150, 'children')).toBe('150 children')
    expect(say('ar', 2, 'family')).toBe('أسرتان')
    expect(say('ar', 5, 'families')).toMatch(/أسر$/)
    expect(say('ar', 50, 'families')).toMatch(/أسرة$/)
  })
})
