/**
 * Homepage: one h1 written in code, the admin's slides (photo, title, text and
 * button) beside it, the questions behind the FAQ JSON-LD shown collapsed, the
 * impact figures behind the admin toggle, and no donor names anywhere.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'
import { HelmetProvider } from 'react-helmet-async'

vi.mock('../../utils/api', () => ({
  donationsAPI: { getStats: vi.fn() },
  settingsAPI: { getAll: vi.fn() },
  slideshowAPI: { getAll: vi.fn() },
  storiesAPI: { getAll: vi.fn() },
  eventsAPI: { getAll: vi.fn() },
  testimonialsAPI: { getAll: vi.fn() },
  galleryAPI: { getAll: vi.fn() },
  programCategoriesAPI: { getAll: vi.fn() },
  getStaticFileUrl: (path: string) => `http://localhost:8000${path}`,
}))
vi.mock('../../utils/sponsorshipApi', () => ({ fetchStats: vi.fn() }))
vi.mock('../../utils/fieldProjectsApi', () => ({ fetchProjects: vi.fn(async () => ({ total: 0, items: [] })) }))
vi.mock('../../components/CampaignPopup', () => ({ default: () => null }))

import Home from '../Home'
import { donationsAPI, settingsAPI, slideshowAPI, storiesAPI, eventsAPI, testimonialsAPI, galleryAPI, programCategoriesAPI } from '../../utils/api'
import { fetchStats } from '../../utils/sponsorshipApi'

const renderHome = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Home />
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  )
}

const settings = (impact: 'true' | 'false') => [{ key: 'home_impact_enabled', value: impact }]

describe('Home', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // The real endpoint also returns recent donors' names; the page must never show them.
    vi.mocked(donationsAPI.getStats).mockResolvedValue({
      total_donations: 1000,
      total_donors: 12,
      recent_donations: [{ id: 1, name: 'Irfan K.', email: 'x@example.org', amount: 50, frequency: 'One-Time', donated_at: '2026-12-17' }],
      total_raised: 156000,
      impact: { meals: 15000, families: 500, orphans: 0 },
    } as unknown as Awaited<ReturnType<typeof donationsAPI.getStats>>)
    vi.mocked(settingsAPI.getAll).mockResolvedValue(settings('false'))
    vi.mocked(slideshowAPI.getAll).mockResolvedValue([
      { id: 2, title: 'Winter in Gaza', cta_text: 'See the winter appeal', cta_url: '/projects/winter', image_url: 'https://example.org/b.jpg', display_order: 1 },
      { id: 4, title: 'Your Zakat, Their Lifeline', description: 'Delivering hope to families', cta_text: 'Donate Now', cta_url: '/donate', image_url: 'https://myzakat.org/api/uploads/media/images/Field photo.png', display_order: 0, updated_at: '2026-06-30T19:20:40' },
    ])
    vi.mocked(storiesAPI.getAll).mockResolvedValue([])
    vi.mocked(eventsAPI.getAll).mockResolvedValue([])
    vi.mocked(testimonialsAPI.getAll).mockResolvedValue([])
    vi.mocked(galleryAPI.getAll).mockResolvedValue([])
    vi.mocked(programCategoriesAPI.getAll).mockResolvedValue([])
    vi.mocked(fetchStats).mockResolvedValue({
      family: { published: 4, waiting: 4, fully_sponsored: 0 },
      orphan: { published: 0, waiting: 0, fully_sponsored: 0 },
      active_sponsorships: 0,
      distributed_cents: 0,
    })
  })

  it('has one h1 of its own and shows the first slide, photo and words, beside the widget', async () => {
    const { container } = renderHome()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('We deliver your zakat and sadaqah to families in need')

    await waitFor(() => expect(container.querySelector('section[aria-labelledby="home-hero-title"] img')).not.toBeNull())
    const src = container.querySelector('section[aria-labelledby="home-hero-title"] img')!.getAttribute('src')!
    expect(src).toContain('Field%20photo.png')
    expect(src).toContain('w=1200')

    // The slide's title and text are shown; its "/donate" button is not (the widget is right there).
    const title = await screen.findByText('Your Zakat, Their Lifeline', { selector: 'p' })
    expect(title.closest('[aria-hidden]')).toBeNull()
    expect(screen.getByText('Delivering hope to families')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Donate Now/ })).toBeNull()
    // The next slide waits, hidden, with its button out of the tab order.
    const next = screen.getByRole('link', { name: /See the winter appeal/, hidden: true })
    expect(next).toHaveAttribute('href', '/projects/winter')
    expect(next).toHaveAttribute('tabindex', '-1')
    // The h1 stays (for readers and search engines) while the slides speak.
    expect(h1s[0]).toHaveClass('sr-only')
  })

  it('keeps the h1 visible when no slide has words', async () => {
    vi.mocked(slideshowAPI.getAll).mockResolvedValue([
      { id: 4, title: '', image_url: 'https://example.org/a.jpg', display_order: 0 },
    ])
    const { container } = renderHome()
    await waitFor(() => expect(container.querySelector('section[aria-labelledby="home-hero-title"] img')).not.toBeNull())
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveClass('sr-only')
  })

  it('shows the donation widget, the trust strip and the questions, collapsed', async () => {
    renderHome()
    expect(screen.getByRole('button', { name: 'Donate $100' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Why donors trust us' })).toBeInTheDocument()

    const question = screen.getByText('Is my donation tax-deductible?')
    expect(question.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('link', { name: /All questions and answers/ })).toHaveAttribute('href', '/faq')
  })

  it('keeps the impact figures hidden when the admin turned them off, and never names a donor', async () => {
    renderHome()
    await waitFor(() => expect(settingsAPI.getAll).toHaveBeenCalled())
    await waitFor(() => expect(donationsAPI.getStats).toHaveBeenCalled())
    expect(screen.queryByText('Since we started')).toBeNull()
    expect(screen.queryByText(/Irfan/)).toBeNull()
  })

  it('shows the impact figures when enabled, without the ones at zero', async () => {
    vi.mocked(settingsAPI.getAll).mockResolvedValue(settings('true'))
    renderHome()
    expect(await screen.findByText('Since we started')).toBeInTheDocument()
    expect(await screen.findByText('Meals provided')).toBeInTheDocument()
    expect(screen.queryByText('Orphans cared for')).toBeNull()
  })

  it('offers only the sponsorship door that has profiles behind it', async () => {
    renderHome()
    expect(await screen.findByRole('heading', { name: 'Sponsor a family, month after month' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sponsor a family' })).toHaveAttribute('href', '/sponsor/families')
    expect(screen.queryByRole('link', { name: 'Sponsor an orphan' })).toBeNull()
  })
})
