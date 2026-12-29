/**
 * The homepage additions from the December audit: appeals that never leave an
 * empty section, the sponsorship figures, the orphan door that steps aside
 * when no orphan is published, the email sign-up, its confirmation page, and
 * campaign tags kept from any landing page.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'
import type { ReactNode } from 'react'

vi.mock('../../utils/api', () => ({
  subscriptionsAPI: { emailSignup: vi.fn(), emailConfirm: vi.fn() },
  settingsAPI: { getAll: vi.fn(async () => []) },
  programCategoriesAPI: { getAll: vi.fn(async () => []) },
}))
vi.mock('../../utils/sponsorshipApi', () => ({ fetchStats: vi.fn() }))
vi.mock('../../utils/fieldProjectsApi', () => ({ fetchProjects: vi.fn(), hasMedia: () => false }))
// The cards themselves are tested elsewhere; here only which ones appear matters.
vi.mock('../OurProjectsSection', () => ({
  ProjectItemGrid: ({ items }: { items: { title: string }[] }) => <ul>{items.map((i) => <li key={i.title}>{i.title}</li>)}</ul>,
  ProjectGridSkeleton: () => <p>Loading</p>,
}))
vi.mock('../i18n/LanguageSwitcher', () => ({ default: () => null }))

import { OpenAppeals } from '../home/HomeProjects'
import SponsorInvite from '../home/SponsorInvite'
import EmailSignup from '../home/EmailSignup'
import UtilityBar from '../nav/UtilityBar'
import SubscribeConfirm from '../../pages/SubscribeConfirm'
import { subscriptionsAPI } from '../../utils/api'
import { fetchStats } from '../../utils/sponsorshipApi'
import { fetchProjects } from '../../utils/fieldProjectsApi'
import { ATTRIBUTION_KEY, captureAttribution, readAttribution } from '../../utils/attribution'
import { HelmetProvider } from 'react-helmet-async'

const wrap = (ui: ReactNode, route = '/') =>
  render(
    <HelmetProvider>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path="*" element={ui} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  )

const stats = (families: number, orphans: number, remaining = 85000) => ({
  family: { published: families, waiting: families, fully_sponsored: 0, remaining_monthly_cents: families ? remaining : 0 },
  orphan: { published: orphans, waiting: orphans, fully_sponsored: 0, remaining_monthly_cents: 0 },
  active_sponsorships: 0,
  distributed_cents: 0,
})

const appeal = (slug: string) => ({
  kind: 'fundraising', key: slug, id: 1, title: `Appeal ${slug}`, completed: false, completed_at: null,
  photos: 0, videos: 0, cover_url: null, page: `/projects/${slug}`, location: null,
  beneficiaries: null, beneficiaries_label: null, amount_usd: null,
  fundraising: { slug, title: `Appeal ${slug}`, status: 'active', progress_percent: 30 },
})

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  vi.mocked(fetchStats).mockResolvedValue(stats(4, 0))
})
afterEach(cleanup)

describe('Open appeals', () => {
  it('with none open, still offers the doors that are always open', async () => {
    vi.mocked(fetchProjects).mockResolvedValue({ total: 0, items: [] } as never)
    wrap(<OpenAppeals />)
    expect(await screen.findByRole('heading', { name: 'Where you can give today' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Give where the need is greatest/ })).toHaveAttribute('href', '/donate')
    const families = screen.getByRole('link', { name: /Sponsor a family each month/ })
    expect(families).toHaveAttribute('href', '/sponsor/families')
    expect(await screen.findByText('Families waiting for a sponsor: 4')).toBeInTheDocument()
  })

  it('with one open, shows it and the doors beside it', async () => {
    vi.mocked(fetchProjects).mockResolvedValue({ total: 1, items: [appeal('a')] } as never)
    wrap(<OpenAppeals />)
    expect(await screen.findByText('Appeal a')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Appeals you can give to today' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Give where the need is greatest/ })).toBeInTheDocument()
  })

  it('with two open, shows only the appeals', async () => {
    vi.mocked(fetchProjects).mockResolvedValue({ total: 2, items: [appeal('a'), appeal('b')] } as never)
    wrap(<OpenAppeals />)
    expect(await screen.findByText('Appeal b')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Give where the need is greatest/ })).toBeNull()
  })
})

describe('Sponsorship invitation', () => {
  it('says how many families wait and what they still need each month', async () => {
    wrap(<SponsorInvite />)
    expect(await screen.findByText('$850')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('families waiting for a sponsor')).toBeInTheDocument()
    expect(screen.getByText('still needed each month')).toBeInTheDocument()
  })

  it('never shows a zero', async () => {
    vi.mocked(fetchStats).mockResolvedValue({
      ...stats(2, 0),
      family: { published: 2, waiting: 0, fully_sponsored: 2, remaining_monthly_cents: 0 },
    })
    wrap(<SponsorInvite />)
    await screen.findByRole('heading', { name: 'Sponsor a family, month after month' })
    expect(screen.queryByText('still needed each month')).toBeNull()
    expect(screen.queryByText(/waiting for a sponsor/)).toBeNull()
  })
})

describe('Orphan door', () => {
  it('gives way to the family door while no orphan profile is published', async () => {
    wrap(<UtilityBar />)
    await waitFor(() => expect(fetchStats).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Sponsor an orphan' })).toBeNull())
    expect(screen.getByRole('link', { name: 'Sponsor a family' })).toHaveAttribute('href', '/sponsor/families')
  })

  it('stays when orphans are published', async () => {
    vi.mocked(fetchStats).mockResolvedValue(stats(4, 2))
    wrap(<UtilityBar />)
    await waitFor(() => expect(fetchStats).toHaveBeenCalled())
    expect(screen.getByRole('link', { name: 'Sponsor an orphan' })).toHaveAttribute('href', '/sponsor/orphans')
  })
})

describe('Email sign-up', () => {
  it('refuses an address that is not one, then signs up and asks to confirm', async () => {
    vi.mocked(subscriptionsAPI.emailSignup).mockResolvedValue({ ok: true })
    wrap(<EmailSignup />)
    const field = screen.getByLabelText('Your email address')
    fireEvent.change(field, { target: { value: 'not-an-address' } })
    fireEvent.click(screen.getByRole('button', { name: 'Keep me informed' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.')
    expect(subscriptionsAPI.emailSignup).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: ' donor@example.org ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Keep me informed' }))
    expect(await screen.findByText('Check your inbox')).toBeInTheDocument()
    expect(subscriptionsAPI.emailSignup).toHaveBeenCalledWith({ email: 'donor@example.org', source: 'home', lang: 'en' })
  })

  it('explains a refusal for too many sign-ups', async () => {
    vi.mocked(subscriptionsAPI.emailSignup).mockRejectedValue({ response: { status: 429 } })
    wrap(<EmailSignup />)
    fireEvent.change(screen.getByLabelText('Your email address'), { target: { value: 'a@example.org' } })
    fireEvent.click(screen.getByRole('button', { name: 'Keep me informed' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many sign-ups from your connection.')
  })
})

describe('Confirmation page', () => {
  const token = 'a'.repeat(43)

  it('confirms once with the token from the link', async () => {
    vi.mocked(subscriptionsAPI.emailConfirm).mockResolvedValue({ ok: true })
    wrap(<SubscribeConfirm />, `/subscribe/confirm?token=${token}`)
    expect(await screen.findByRole('heading', { name: 'You are on the list' })).toBeInTheDocument()
    expect(subscriptionsAPI.emailConfirm).toHaveBeenCalledTimes(1)
    expect(subscriptionsAPI.emailConfirm).toHaveBeenCalledWith(token)
  })

  it('says so when the link was used already', async () => {
    vi.mocked(subscriptionsAPI.emailConfirm).mockRejectedValue({ response: { status: 404 } })
    wrap(<SubscribeConfirm />, `/subscribe/confirm?token=${token}`)
    expect(await screen.findByRole('heading', { name: 'This link did not work' })).toBeInTheDocument()
  })
})

describe('Campaign tags', () => {
  it('are kept from the landing page for the rest of the visit, and replaced by a newer campaign', () => {
    captureAttribution('?utm_source=instagram&utm_campaign=winter&utm_medium=social')
    // A later page without tags keeps them.
    expect(captureAttribution('?page=2')).toEqual({
      utm_source: 'instagram', utm_medium: 'social', utm_campaign: 'winter', utm_content: '',
    })
    captureAttribution('?utm_source=newsletter&utm_campaign=ramadan')
    expect(readAttribution().utm_campaign).toBe('ramadan')
    expect(readAttribution().utm_medium).toBe('')
  })

  it('survive a broken stored value', () => {
    sessionStorage.setItem(ATTRIBUTION_KEY, '{not json')
    expect(readAttribution().utm_source).toBe('')
  })
})
