import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'
import { HelmetProvider } from 'react-helmet-async'
import { LocaleProvider } from '../../../i18n'
import SponsorLanding from '../SponsorLanding'
import type { PublicCard, Stats } from '../../../utils/sponsorshipApi'

const api = vi.hoisted(() => ({
  stats: null as Stats | null,
  cases: [] as PublicCard[],
}))

vi.mock('../../../utils/sponsorshipApi', async () => {
  const actual = await vi.importActual<typeof import('../../../utils/sponsorshipApi')>('../../../utils/sponsorshipApi')
  return {
    ...actual,
    fetchStats: vi.fn(async () => api.stats),
    fetchCases: vi.fn(async () => ({ total: api.cases.length, countries: [], items: api.cases })),
  }
})

vi.mock('../../../utils/api', () => ({
  programCategoriesAPI: { getAll: vi.fn(async () => []) },
}))

const stats = (over: Partial<Stats> = {}): Stats => ({
  family: { published: 4, waiting: 4, fully_sponsored: 0 },
  orphan: { published: 0, waiting: 0, fully_sponsored: 0 },
  active_sponsorships: 0,
  distributed_cents: 0,
  ...over,
})

const family: PublicCard = {
  reference: 'F-BL52X5', kind: 'family', display_name: 'M. Abu Rida', title: 'Family in need', title_ar: null,
  country: 'Palestine', region: 'Gaza Strip, Khan Yunis Governorate', monthly_need_cents: 15000,
  coverage: { committed_cents: 0, remaining_cents: 15000, available_cents: 15000, percent: 0, state: 'unfunded', sponsors: 0 },
  waiting_since: '2026-11-29T19:38:14', verified_at: '2026-11-29T19:33:32', photo_url: null,
  needs: [{ category: 'food', monthly_cents: 15000 }], household_size: 3,
}

const renderAt = (locale: 'en' | 'ar' = 'en') => render(
  <HelmetProvider>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider locale={locale}>
        <MemoryRouter><SponsorLanding /></MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  </HelmetProvider>,
)

describe('SponsorLanding', () => {
  beforeEach(() => {
    api.stats = stats()
    api.cases = []
  })

  it('hides the figures row when only one figure is above zero, and never shows $0', async () => {
    renderAt()
    expect(await screen.findByText('4 families are waiting for a sponsor')).toBeInTheDocument()
    expect(screen.queryByRole('definition')).toBeNull()
    expect(screen.queryByText('$0')).toBeNull()
    expect(screen.queryByText(/children waiting/)).toBeNull()
  })

  it('shows only the figures above zero once at least two remain', async () => {
    api.stats = stats({ active_sponsorships: 3 })
    renderAt()
    expect(await screen.findByText('sponsorships under way')).toBeInTheDocument()
    expect(screen.getByText('families waiting for a sponsor')).toBeInTheDocument()
    expect(screen.queryByText('children waiting for a sponsor')).toBeNull()
    expect(screen.queryByText('distributed to date')).toBeNull()
  })

  it('previews the profiles still waiting, and leaves the section out when there are none', async () => {
    const { unmount } = renderAt()
    await screen.findByText('4 families are waiting for a sponsor')
    expect(screen.queryByRole('heading', { name: 'Waiting for a sponsor' })).toBeNull()
    unmount()

    api.cases = [family]
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Waiting for a sponsor' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'M. Abu Rida' })).toBeInTheDocument()
  })

  it('keeps the hadith’s Arabic text and its reference in Arabic', async () => {
    renderAt('ar')
    await waitFor(() => expect(screen.getByText('«أنا وكافل اليتيم في الجنة هكذا»، وأشار بالسبابة والوسطى.')).toBeInTheDocument())
    expect(screen.getByText('النبي ﷺ، صحيح البخاري')).toBeInTheDocument()
  })
})
