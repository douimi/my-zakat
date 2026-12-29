/**
 * The appeal pop-up: one open appeal at random, never on arrival, once a visit,
 * and it stays away for the admin's number of days after "Not now".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes, Link, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'

vi.mock('../../utils/api', () => ({
  settingsAPI: { getAll: vi.fn(async () => []) },
  getStaticFileUrl: (p: string) => p,
}))
vi.mock('../../utils/fieldProjectsApi', () => ({ fetchProjects: vi.fn(), hasMedia: () => false }))

import AppealSpotlightGate, { SHOW_AFTER_MS } from '../AppealSpotlightGate'
import { settingsAPI } from '../../utils/api'
import { fetchProjects } from '../../utils/fieldProjectsApi'
import { pickAppeal, readMemory, rememberShown, snooze, mayShow, STORAGE_KEY, SESSION_KEY } from '../../utils/appealSpotlight'

const appeal = (slug: string, title: string) => ({
  kind: 'fundraising', key: slug, id: 1, title, completed: false, completed_at: null,
  photos: 0, videos: 0, cover_url: null, page: `/projects/${slug}`, location: null,
  beneficiaries: null, beneficiaries_label: null, amount_usd: null,
  fundraising: {
    id: 1, slug, title, status: 'active', progress_percent: 76, goal_amount: 10000, spent_amount: 7610,
    remaining_amount: 2390, currency: 'USD', suggested_donation: null, deadline: null, is_active: true,
    image_url: null, short_description: '', is_featured: false, category: null,
  },
})

const Where = () => <output data-testid="where">{useLocation().pathname + useLocation().search}</output>

const renderAt = (path = '/') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="*" element={<><Link to="/donate">to donate</Link><Where /><AppealSpotlightGate /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

const findCard = () => screen.findByRole('dialog', { name: 'Wrap Gaza in warmth' }, { timeout: 3000 })
const noCard = () => expect(screen.queryByRole('dialog')).toBeNull()

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(settingsAPI.getAll).mockResolvedValue([] as never)
  vi.mocked(fetchProjects).mockResolvedValue({ total: 1, items: [appeal('winter', 'Wrap Gaza in warmth')] } as never)
  global.fetch = vi.fn(async () => ({ ok: true, json: async () => null })) as never
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Appeal pop-up', () => {
  it('waits, then shows an open appeal with amounts that go straight to the form', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderAt('/')
    // Settings and the campaign check arrive first; the clock starts then.
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    await act(async () => { await vi.advanceTimersByTimeAsync(SHOW_AFTER_MS - 2000) })
    noCard()
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    const card = await findCard()
    expect(card).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('link', { name: /See the appeal/ })).toHaveAttribute('href', '/projects/winter')
    // Remembered as shown this visit.
    expect(sessionStorage.getItem(SESSION_KEY)).toBe('1')
    // $50 is picked; another amount, then the button opens the form with the appeal chosen.
    expect(screen.getByRole('radio', { name: '$50' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: '$100' }))
    fireEvent.click(screen.getByRole('button', { name: /Donate \$100 to this appeal/ }))
    expect(screen.getByTestId('where')).toHaveTextContent('/donate?project=winter&amount=100')
    noCard()
  })

  it('closing it (Escape, Not now, outside) keeps it away for the admin\'s number of days', async () => {
    vi.mocked(settingsAPI.getAll).mockResolvedValue([{ key: 'appeal_spotlight_snooze_days', value: '5' }] as never)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderAt('/')
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    await act(async () => { await vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + 100) })
    await findCard()
    const before = Date.now()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    const until = readMemory().snoozedUntil
    expect(until - before).toBeGreaterThan(4.9 * 24 * 3600 * 1000)
    expect(until - before).toBeLessThan(5.1 * 24 * 3600 * 1000)
  })

  it('stays off when the admin switched it off', async () => {
    vi.mocked(settingsAPI.getAll).mockResolvedValue([{ key: 'appeal_spotlight_enabled', value: 'false' }] as never)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderAt('/')
    await act(async () => { await vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + 1000) })
    noCard()
  })

  it('never shows on the donation form, nor while a campaign pop-up runs', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderAt('/donate')
    await act(async () => { await vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + 1000) })
    noCard()
    cleanup()

    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ id: 3 }) })) as never
    renderAt('/')
    await act(async () => { await vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + 1000) })
    noCard()
  })

  it('does not come back during a snooze, nor twice in a visit', async () => {
    snooze(3)
    expect(mayShow()).toBe(false)
    localStorage.removeItem(STORAGE_KEY)
    expect(mayShow()).toBe(true)
    rememberShown('winter')
    expect(mayShow()).toBe(false)
  })

  it('prefers an appeal the visitor has not seen lately', () => {
    rememberShown('winter')
    expect(pickAppeal(['winter', 'water'], Date.now(), () => 0)).toBe('water')
    // With only one open appeal, that one comes back once allowed.
    expect(pickAppeal(['winter'])).toBe('winter')
    expect(pickAppeal([])).toBeNull()
  })
})
