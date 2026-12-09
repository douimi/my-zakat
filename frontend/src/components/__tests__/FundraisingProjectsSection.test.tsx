/**
 * The homepage projects section must not present funded projects as open ones:
 * open projects come first, and when none is open the heading says so.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FundraisingProjectsSection, { ProjectCard, type Project } from '../FundraisingProjectsSection'

const project = (overrides: Partial<Project>): Project => ({
  id: 1,
  title: 'Project',
  slug: 'project',
  short_description: 'Short description',
  image_url: null,
  goal_amount: 1000,
  spent_amount: 500,
  remaining_amount: 500,
  progress_percent: 50,
  currency: 'USD',
  suggested_donation: null,
  deadline: null,
  status: 'active',
  is_active: true,
  is_featured: false,
  category: 'Food',
  ...overrides,
})

const mockFetch = (projects: Project[]) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => projects }))
}

const renderSection = () =>
  render(
    <MemoryRouter>
      <FundraisingProjectsSection />
    </MemoryRouter>,
  )

describe('FundraisingProjectsSection', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows only the projects open for donations, with a View all button', async () => {
    mockFetch([
      project({ id: 1, title: 'Funded wells', progress_percent: 100, remaining_amount: 0, spent_amount: 1000, is_featured: true }),
      project({ id: 2, title: 'Winter blankets', slug: 'winter-blankets', progress_percent: 40 }),
    ])
    renderSection()

    expect(await screen.findByRole('heading', { name: 'Projects you can fund' })).toBeInTheDocument()
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles).toEqual(['Winter blankets'])

    const donate = screen.getByRole('link', { name: 'Donate to this project' })
    // The project itself is chosen on the Donate page, so its gift counts towards its total.
    expect(donate).toHaveAttribute('href', expect.stringContaining('project=winter-blankets'))
    expect(screen.getByRole('link', { name: /view all projects/i })).toHaveAttribute('href', '/projects')
  })

  it('says so when no project is open, and still offers all projects', async () => {
    mockFetch([
      project({ id: 1, title: 'Funded wells', progress_percent: 100, remaining_amount: 0, is_featured: true }),
    ])
    renderSection()

    expect(await screen.findByText(/No project is open for donations right now/)).toBeInTheDocument()
    expect(screen.queryByText('Funded wells')).toBeNull()
    expect(screen.getByRole('link', { name: 'give where the need is greatest' })).toHaveAttribute('href', '/donate')
    expect(screen.getByRole('link', { name: /view all projects/i })).toHaveAttribute('href', '/projects')
  })

  it('cards are not links: a fundraising project has no page of its own', async () => {
    mockFetch([project({ id: 2, title: 'Winter blankets' })])
    renderSection()
    const card = (await screen.findByRole('heading', { name: 'Winter blankets' })).closest('.card-media') as HTMLElement
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['Donate to this project'])
  })

  it('shows at most two badges per card and no overhead claim', async () => {
    mockFetch([project({ id: 3, title: 'Clinic', progress_percent: 80, is_featured: true, category: 'Health' })])
    const { container } = renderSection()

    const card = (await screen.findByRole('heading', { name: 'Clinic' })).closest('.card-media') as HTMLElement
    expect(within(card).getByText('Health')).toBeInTheDocument()
    expect(within(card).getByText('Urgent')).toBeInTheDocument()
    expect(within(card).queryByText('Featured')).not.toBeInTheDocument()
    expect(container.textContent).not.toMatch(/overhead/i)
  })

  it('renders nothing when there are no projects', async () => {
    mockFetch([])
    const { container } = renderSection()
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})

describe('ProjectCard: upcoming projects (on /projects)', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  const winter = project({ id: 2, title: 'Winter coats', status: 'upcoming', progress_percent: 0, starts_at: '2026-12-01T00:00:00' })
  const ramadan = project({ id: 3, title: 'Ramadan baskets', status: 'upcoming', progress_percent: 0, starts_at: null })
  const renderCard = (p: Project) => render(<MemoryRouter><ProjectCard project={p} /></MemoryRouter>)

  it('says when an upcoming project opens, or that it opens soon', () => {
    renderCard(winter)
    expect(screen.getByText(/Opens for donations on December 1, 2026/)).toBeInTheDocument()
    cleanup()
    renderCard(ramadan)
    expect(screen.getByText('Opens for donations soon')).toBeInTheDocument()
  })

  it('never offers to donate to a project that is not open yet', () => {
    renderCard(winter)
    expect(screen.queryByRole('link', { name: 'Donate to this project' })).toBeNull()
    expect(screen.queryByText(/% funded/)).toBeNull()
    expect(screen.getByRole('link', { name: 'Give where the need is greatest' })).toHaveAttribute('href', '/donate')
  })

  it('keeps upcoming projects off the homepage', async () => {
    mockFetch([project({ id: 4, title: 'Food parcels' }), winter])
    renderSection()
    expect(await screen.findByRole('heading', { name: 'Projects you can fund', level: 2 })).toBeInTheDocument()
    expect(screen.queryByText('Winter coats')).toBeNull()
  })
})
