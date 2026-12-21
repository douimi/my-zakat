import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'
import { HelmetProvider } from 'react-helmet-async'
import { LocaleProvider } from '../../../i18n'
import SponsorBrowse from '../SponsorBrowse'
import type { Stats } from '../../../utils/sponsorshipApi'

const api = vi.hoisted(() => ({ stats: null as Stats | null }))

vi.mock('../../../utils/sponsorshipApi', async () => {
  const actual = await vi.importActual<typeof import('../../../utils/sponsorshipApi')>('../../../utils/sponsorshipApi')
  return {
    ...actual,
    fetchStats: vi.fn(async () => api.stats),
    fetchCases: vi.fn(async () => ({ total: 0, countries: [], items: [] })),
  }
})

vi.mock('../../../utils/api', () => ({
  programCategoriesAPI: { getAll: vi.fn(async () => [{ slug: 'orphan-care' }]) },
}))

const renderAt = (path = '/sponsor/orphans') => render(
  <HelmetProvider>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocaleProvider locale="en">
        <MemoryRouter initialEntries={[path]}><SponsorBrowse kind="orphan" /></MemoryRouter>
      </LocaleProvider>
    </QueryClientProvider>
  </HelmetProvider>,
)

describe('SponsorBrowse empty states', () => {
  beforeEach(() => {
    api.stats = {
      family: { published: 4, waiting: 4, fully_sponsored: 0 },
      orphan: { published: 0, waiting: 0, fully_sponsored: 0 },
      active_sponsorships: 0,
      distributed_cents: 0,
    }
  })

  it('explains that no orphan profile is published yet and offers other ways to help, never "0 results"', async () => {
    renderAt()
    expect(await screen.findByRole('heading', { name: 'No orphan profiles are open for sponsorship yet' })).toBeInTheDocument()
    expect(await screen.findByText('4 families are waiting for a sponsor')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Sponsor a family/ })).toHaveAttribute('href', '/sponsor/families')
    expect(await screen.findByRole('link', { name: 'Give to our orphan care program' })).toHaveAttribute('href', '/categories/orphan-care')
    expect(screen.getByRole('link', { name: 'Give where the need is greatest' })).toHaveAttribute('href', '/donate')
    expect(screen.queryByText(/\b0\b/)).toBeNull()
    expect(screen.queryByLabelText('Filter the profiles')).toBeNull()
  })

  it('says everyone is sponsored when profiles exist but none is waiting', async () => {
    api.stats!.orphan = { published: 3, waiting: 0, fully_sponsored: 3 }
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Every orphan listed is fully sponsored' })).toBeInTheDocument()
  })

  it('offers to clear the filters when they are what empties the list', async () => {
    renderAt('/sponsor/orphans?age=teen')
    expect(await screen.findByRole('heading', { name: 'No profile matches these filters' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Clear filters' }).length).toBeGreaterThan(0)
  })
})
