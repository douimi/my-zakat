import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AdminLayout from '../AdminLayout'

const state = {
  token: null as string | null,
  user: { name: 'Amina', email: 'amina@example.org' },
  role: 'admin',
  logout: vi.fn(),
}
vi.mock('../../store/authStore', () => ({
  useAuthStore: (selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state),
}))

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/*" element={<AdminLayout />}>
          <Route path="*" element={<h1>Page heading</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>
  )

describe('AdminLayout', () => {
  beforeEach(() => {
    window.localStorage.clear()
    state.role = 'admin'
  })

  it('leaves the single h1 to the page: the top-bar title is not a heading', () => {
    renderAt('/admin/media')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByText('Media / My workspace')).toBeInTheDocument()
  })

  it('marks only the most specific link current (All media, not also My workspace)', () => {
    renderAt('/admin/media/all')
    const nav = screen.getByRole('navigation', { name: 'Admin' })
    expect(within(nav).getByRole('link', { name: 'All media' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'My workspace' })).not.toHaveAttribute('aria-current')
  })

  it('opens the Projects group on a first visit, so Partner projects (and its badge) is in view; keeps the People group', () => {
    renderAt('/admin')
    const nav = screen.getByRole('navigation', { name: 'Admin' })
    expect(within(nav).getByRole('button', { name: /^projects$/i })).toHaveAttribute('aria-expanded', 'true')
    expect(within(nav).getByRole('link', { name: 'Partner projects' })).toBeVisible()
    expect(within(nav).getByRole('link', { name: 'Donation appeals' })).toHaveAttribute('href', '/admin/fundraising-projects')
    expect(within(nav).getByRole('button', { name: /^people$/i })).toBeInTheDocument()
  })

  it('explains the easily confused entries in one line, outside the link name', () => {
    window.localStorage.setItem('myzakat_admin_nav_expanded', JSON.stringify(['projects', 'content']))
    renderAt('/admin')
    // Found through the hint text: role queries over the whole sidebar are slow.
    const link = screen.getByText('Partners asking us to fund their work').closest('a')
    expect(link).toHaveAccessibleName('Partner projects')
    expect(link).toHaveAccessibleDescription('Partners asking us to fund their work')
    const urgent = screen.getByText(/no goal or progress bar/i).closest('a')
    expect(urgent).toHaveAccessibleName('Urgent needs')
    expect(urgent).toHaveAttribute('href', '/admin/urgent-needs')
  })

  it('shows the unread partner projects on the item, and on the Projects group once it is folded', async () => {
    state.token = 'tok'
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (String(url).includes('project-proposals') ? { count: 3 } : { unread: 0 }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      renderAt('/admin')
      const nav = screen.getByRole('navigation', { name: 'Admin' })
      expect(await within(nav).findByLabelText('3 awaiting review')).toBeInTheDocument()
      fireEvent.click(within(nav).getByRole('button', { name: /^projects/i }))
      expect(within(nav).queryByRole('link', { name: 'Partner projects' })).not.toBeInTheDocument()
      expect(within(nav).getByLabelText('3 awaiting review')).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
      state.token = null
    }
  })

  it('names the two campaign pages apart', () => {
    window.localStorage.setItem('myzakat_admin_nav_expanded', JSON.stringify(['content', 'marketing']))
    renderAt('/admin')
    expect(screen.getByRole('link', { name: 'Homepage popups' })).toHaveAttribute('href', '/admin/campaigns')
    expect(screen.getByRole('link', { name: 'Email campaigns' })).toHaveAttribute('href', '/admin/marketing-campaigns')
  })

  it('has no button named "close" in the chrome (the media drawer owns that name)', () => {
    renderAt('/admin/media/all')
    expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide navigation' })).toBeInTheDocument()
  })
})
