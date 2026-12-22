import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'
import Footer from '../Footer'

const api = vi.hoisted(() => ({ settings: [] as { key: string; value: string }[] }))

vi.mock('../../utils/api', () => ({
  settingsAPI: { getAll: vi.fn(async () => api.settings) },
}))

const renderFooter = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Footer', () => {
  beforeEach(() => {
    api.settings = []
  })

  it('renders the brand: logo linking home, the tagline and the mission', () => {
    renderFooter()

    expect(screen.getByRole('link', { name: /myzakat home/i })).toHaveAttribute('href', '/')
    expect(screen.getByText(/zakat and sadaqah, delivered to families in need/i)).toBeInTheDocument()
    expect(screen.getByText(/shows you where it went/i)).toBeInTheDocument()
  })

  it('groups the links along a donor’s path, without a redundant Home', () => {
    renderFooter()

    for (const heading of ['Give', 'Zakat', 'About us', 'Apply for funding']) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    }
    const expected: Record<string, string> = {
      Donate: '/donate',
      Projects: '/projects',
      Programs: '/programs',
      'Sponsor an orphan': '/sponsor/orphans',
      'Zakat calculator': '/zakat-calculator',
      Nisab: '/nisab',
      About: '/about',
      'How we work': '/how-we-work',
      'Completed projects': '/completed-projects',
      Stories: '/stories',
      'Questions and answers': '/faq',
      Contact: '/contact',
    }
    for (const [name, href] of Object.entries(expected)) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
    }
    expect(screen.queryByRole('link', { name: /^home$/i })).toBeNull()
  })

  it('renders the funding and legal links', () => {
    renderFooter()

    expect(screen.getByRole('link', { name: /submit a project proposal/i })).toHaveAttribute('href', '/submit-proposal')
    expect(screen.getByRole('link', { name: /check my application/i })).toHaveAttribute('href', '/my-proposals')
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy-policy')
    expect(screen.getByRole('link', { name: 'Donation policy' })).toHaveAttribute('href', '/donation-policy')
    expect(screen.getByRole('link', { name: 'Terms of service' })).toHaveAttribute('href', '/terms-of-service')
    expect(screen.getByRole('link', { name: 'Text message updates' })).toHaveAttribute('href', '/sms-opt-in')
  })

  it('renders the real contact details as actionable links', () => {
    renderFooter()

    expect(screen.getByRole('link', { name: 'info@myzakat.org' })).toHaveAttribute('href', 'mailto:info@myzakat.org')
    expect(screen.getByRole('link', { name: '1-833-MYZAKAT' })).toHaveAttribute('href', 'tel:+18336992528')
    expect(screen.getByText(/P\.O\. Box 2250/)).toBeInTheDocument()
  })

  it('states the 501(c)(3) status, and never the tax ID (the owner asked to keep it off the site)', () => {
    const { container } = renderFooter()

    expect(screen.getByRole('list', { name: /why donors trust us/i })).toBeInTheDocument()
    expect(container).not.toHaveTextContent(/33-2494058|\bEIN\b/)
    expect(screen.getByText(/501\(c\)\(3\) tax-exempt nonprofit/)).toBeInTheDocument()
  })

  it('shows the official social profiles by default', async () => {
    renderFooter()
    expect(await screen.findByRole('link', { name: 'MyZakat on Instagram' })).toHaveAttribute('href', 'https://www.instagram.com/myzakat.foundation')
    expect(screen.getByRole('link', { name: 'MyZakat on Facebook' })).toHaveAttribute('href', 'https://www.facebook.com/myzakatZDF')
    expect(screen.getByRole('link', { name: 'MyZakat on YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/@zakatDistribution')
    expect(screen.queryByRole('link', { name: 'MyZakat on TikTok' })).toBeNull()
  })

  it('lets the admin replace a profile, and ignores a bare home page', async () => {
    api.settings = [
      { key: 'social_tiktok', value: 'https://www.tiktok.com/@myzakat' },
      { key: 'social_facebook', value: 'https://facebook.com/' },
    ]
    renderFooter()

    const tiktok = await screen.findByRole('link', { name: 'MyZakat on TikTok' })
    expect(tiktok).toHaveAttribute('href', 'https://www.tiktok.com/@myzakat')
    expect(tiktok).toHaveAttribute('target', '_blank')
    // A bare home page is not a profile: the official default stays.
    expect(screen.getByRole('link', { name: 'MyZakat on Facebook' })).toHaveAttribute('href', 'https://www.facebook.com/myzakatZDF')

    const bare = /^https?:\/\/(www\.)?(facebook|twitter|instagram|youtube)\.com\/?$/
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href') ?? '').not.toMatch(bare)
    }
  })

  it('has no newsletter form and nothing named "Email" (it subscribed nobody, and collides with e2e selectors)', () => {
    renderFooter()

    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByPlaceholderText(/enter your email/i)).toBeNull()
    expect(screen.queryAllByLabelText(/email/i)).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /subscribe/i })).toBeNull()
  })

  it('renders the copyright notice for the current year, with the legal name', () => {
    renderFooter()

    const year = new Date().getFullYear()
    expect(screen.getByText(new RegExp(`${year} Zakat Distribution Foundation \\(MyZakat\\)`))).toBeInTheDocument()
    expect(screen.getByText(/All rights reserved/)).toBeInTheDocument()
  })
})
