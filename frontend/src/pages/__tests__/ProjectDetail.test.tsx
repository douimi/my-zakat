/**
 * A project's public page: the field gallery appears only once the project is
 * completed, and photos open in a lightbox.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import ProjectDetail from '../ProjectDetail'

const project = (status: string) => ({
  id: 3, title: 'Water well in Khan Younis', slug: 'well', short_description: 'A well.',
  description: 'Clean water for 40 families.', image_url: null, goal_amount: 1000,
  spent_amount: 1000, remaining_amount: 0, progress_percent: 100, currency: 'USD',
  suggested_donation: null, deadline: null, status, is_active: true, is_featured: false, category: null,
})

const MEDIA = {
  completed: true,
  items: [
    { id: 11, media_type: 'image', url: '/api/media-library/11/file', thumbnail_url: '/api/media-library/11/thumb', title: 'Water flowing', description: null },
    { id: 12, media_type: 'video', url: '/api/media-library/12/file', thumbnail_url: '/api/media-library/12/thumb', title: 'Opening day', description: null },
  ],
}

const mockApi = (status: string) => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => (url.endsWith('/media') ? MEDIA : project(status)),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const renderPage = () => render(
  <HelmetProvider>
    <MemoryRouter initialEntries={['/projects/well']}>
      <Routes><Route path="/projects/:slug" element={<ProjectDetail />} /></Routes>
    </MemoryRouter>
  </HelmetProvider>,
)

describe('ProjectDetail', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('shows the field photos and videos of a completed project', async () => {
    mockApi('completed')
    renderPage()
    expect(await screen.findByRole('heading', { name: /on the ground/i })).toBeInTheDocument()
    expect(screen.getByAltText('Water flowing')).toBeInTheDocument()
    expect(document.querySelector('video')).not.toBeNull()
  })

  it('does not ask for the gallery while the project is still running', async () => {
    const fetchMock = mockApi('active')
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Water well in Khan Younis' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /on the ground/i })).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/media'))).toBe(false)
  })

  it('opens a photo in a lightbox and closes it with Escape', async () => {
    mockApi('completed')
    renderPage()
    fireEvent.click(await screen.findByAltText('Water flowing'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
