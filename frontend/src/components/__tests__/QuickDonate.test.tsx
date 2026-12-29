/**
 * The homepage donation widget hands amount, frequency and destination to
 * /donate; it never sends a donor on without a usable amount, and it says what
 * an amount does only in the words staff wrote for it.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'

vi.mock('../../utils/api', () => ({ settingsAPI: { getAll: vi.fn() } }))
vi.mock('../../utils/fieldProjectsApi', () => ({ fetchProjects: vi.fn(), hasMedia: () => false }))

import QuickDonate from '../home/QuickDonate'
import { settingsAPI } from '../../utils/api'
import { fetchProjects } from '../../utils/fieldProjectsApi'

const appeal = (slug: string, title: string, status = 'active') => ({
  kind: 'fundraising', key: `f-${slug}`, id: 1, title, completed: false, completed_at: null,
  photos: 0, videos: 0, cover_url: null, page: `/projects/${slug}`, location: null,
  beneficiaries: null, beneficiaries_label: null, amount_usd: null,
  fundraising: { slug, title, status, progress_percent: 40 },
})

const DonatePage = () => {
  const { search } = useLocation()
  return <p data-testid="donate-search">{search}</p>
}

const renderWidget = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<QuickDonate />} />
          <Route path="/donate" element={<DonatePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

const params = () => new URLSearchParams(screen.getByTestId('donate-search').textContent || '')

describe('QuickDonate', () => {
  beforeEach(() => {
    vi.mocked(settingsAPI.getAll).mockResolvedValue([])
    vi.mocked(fetchProjects).mockResolvedValue({ total: 0, items: [] } as never)
  })
  afterEach(cleanup)

  it('starts on a one-time $100 gift and continues to /donate with it', () => {
    renderWidget()
    expect(screen.getByRole('radio', { name: '$100' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'One-time' })).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Donate $100' }))
    expect(params().get('amount')).toBe('100')
    expect(params().get('frequency')).toBe('One-Time')
  })

  it('passes a monthly preset', () => {
    renderWidget()
    fireEvent.click(screen.getByRole('radio', { name: 'Monthly' }))
    fireEvent.click(screen.getByRole('radio', { name: '$250' }))

    fireEvent.click(screen.getByRole('button', { name: 'Donate $250 a month' }))
    expect(params().get('amount')).toBe('250')
    expect(params().get('frequency')).toBe('Monthly')
  })

  it('takes another amount, and refuses an empty one', () => {
    renderWidget()
    const other = screen.getByLabelText('Other amount, in US dollars')

    fireEvent.change(other, { target: { value: '' } })
    fireEvent.focus(other)
    // Typing then clearing leaves no amount at all.
    fireEvent.change(other, { target: { value: '5' } })
    fireEvent.change(other, { target: { value: '' } })
    expect(screen.getByRole('radio', { name: '$100' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Donate' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount of $1 or more.')
    expect(screen.queryByTestId('donate-search')).toBeNull()

    fireEvent.change(other, { target: { value: '75.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Donate $75.50' }))
    expect(params().get('amount')).toBe('75.5')
  })

  it('sends the gift where the donor chose: the greatest need by default, zakat, or an open appeal', async () => {
    vi.mocked(fetchProjects).mockResolvedValue({
      total: 2, items: [appeal('winter-blankets', 'Winter blankets'), appeal('later', 'Opens next week', 'upcoming')],
    } as never)
    renderWidget()
    const where = screen.getByRole('combobox', { name: 'Where your gift goes' })
    expect(where).toHaveValue('general')
    // Only appeals taking donations today are offered.
    expect(await screen.findByRole('option', { name: 'Winter blankets' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Opens next week' })).toBeNull()

    fireEvent.change(where, { target: { value: 'winter-blankets' } })
    fireEvent.click(screen.getByRole('button', { name: 'Donate $100' }))
    expect(params().get('project')).toBe('winter-blankets')
    expect(params().get('purpose')).toBeNull()
  })

  it('marks a zakat gift as zakat', () => {
    renderWidget()
    fireEvent.change(screen.getByRole('combobox', { name: 'Where your gift goes' }), { target: { value: 'zakat' } })
    fireEvent.click(screen.getByRole('button', { name: 'Donate $100' }))
    expect(params().get('purpose')).toBe('Zakat')
  })

  it('says what an amount does only when staff wrote it', async () => {
    vi.mocked(settingsAPI.getAll).mockResolvedValue([
      { key: 'quick_donate_example_100', value: 'buys blankets for two families' },
    ] as never)
    renderWidget()
    expect(await screen.findByText('buys blankets for two families')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: '$250' }))
    expect(screen.queryByText('buys blankets for two families')).toBeNull()
  })
})
