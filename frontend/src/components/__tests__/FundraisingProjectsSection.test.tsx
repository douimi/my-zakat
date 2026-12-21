/**
 * The fundraising project card (homepage "Our projects" and /projects): one
 * status badge, Donate only while open, and its page only when it has photos.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ProjectCard, type Project } from '../FundraisingProjectsSection'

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

const renderCard = (p: Project, media?: Parameters<typeof ProjectCard>[0]['media']) =>
  render(<MemoryRouter><ProjectCard project={p} media={media} /></MemoryRouter>)

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('ProjectCard', () => {
  it('without photos the only link is Donate', () => {
    const { container } = renderCard(project({ id: 2, title: 'Winter blankets', slug: 'winter-blankets' }))
    const card = container.querySelector('.card-media') as HTMLElement
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['Donate to this project'])
    expect(screen.getByRole('link', { name: 'Donate to this project' }))
      .toHaveAttribute('href', expect.stringContaining('project=winter-blankets'))
  })

  it('shows at most two badges per card and no overhead claim', () => {
    const { container } = renderCard(project({ id: 3, title: 'Clinic', progress_percent: 80, is_featured: true, category: 'Health' }))
    const card = container.querySelector('.card-media') as HTMLElement
    expect(within(card).getByText('Health')).toBeInTheDocument()
    expect(within(card).getByText('Urgent')).toBeInTheDocument()
    expect(within(card).queryByText('Featured')).not.toBeInTheDocument()
    expect(container.textContent).not.toMatch(/overhead/i)
  })

  it('says Fully funded at 100%, and Completed once staff mark it so', () => {
    renderCard(project({ progress_percent: 100, remaining_amount: 0 }))
    expect(screen.getByText('Fully funded')).toBeInTheDocument()
    cleanup()
    renderCard(project({ status: 'completed', progress_percent: 100, remaining_amount: 0 }))
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(screen.queryByText('Fully funded')).toBeNull()
  })

  it('opens its page when it has photos or videos', () => {
    renderCard(project({ title: 'Wells', slug: 'wells' }), { photos: 2, videos: 0, cover_url: null, page: '/projects/wells' })
    expect(screen.getByRole('link', { name: 'Wells' })).toHaveAttribute('href', '/projects/wells')
    expect(screen.getByRole('link', { name: 'Donate to this project' })).toBeInTheDocument()
  })
})

describe('ProjectCard: upcoming projects (on /projects)', () => {
  const winter = project({ id: 2, title: 'Winter coats', status: 'upcoming', progress_percent: 0, starts_at: '2026-12-01T00:00:00' })
  const ramadan = project({ id: 3, title: 'Ramadan baskets', status: 'upcoming', progress_percent: 0, starts_at: null })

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
})

describe('ProjectCard: figures', () => {
  it('shows raised of goal and what is still needed', () => {
    renderCard(project({ spent_amount: 400, remaining_amount: 600, progress_percent: 40 }))
    expect(screen.getByText('$400 raised')).toBeInTheDocument()
    expect(screen.getByText('$600 still needed')).toBeInTheDocument()
    expect(screen.getByText('40% funded')).toBeInTheDocument()
  })

  it('hides zero figures: no "$0 raised", no "$0 still needed"', () => {
    const { container } = renderCard(project({ spent_amount: 0, remaining_amount: 1000, progress_percent: 0 }))
    expect(screen.getByText('Goal: $1,000')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/\$0/)
    cleanup()
    const funded = renderCard(project({ spent_amount: 1000, remaining_amount: 0, progress_percent: 100 }))
    expect(screen.getByText('Goal reached')).toBeInTheDocument()
    expect(funded.container.textContent).not.toMatch(/still needed/)
  })
})
