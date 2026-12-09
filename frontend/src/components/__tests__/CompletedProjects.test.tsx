/**
 * Completed field projects: the homepage band (three newest, View all) and a
 * project's page with its photos and videos.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import CompletedProjectsSection from '../CompletedProjectsSection'
import CompletedProjectDetail from '../../pages/CompletedProjectDetail'

const item = (id: number, title: string) => ({
  id, title, location: 'Khan Younis', beneficiaries: 48, beneficiaries_label: 'families',
  amount_usd: 4500, completed_at: '2026-11-30T00:00:00', photos: 3, videos: 1,
  cover_url: `/api/media-library/${id}/thumb`,
})

const stubFetch = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body }))

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('CompletedProjectsSection', () => {
  it('shows the newest completed projects, each opening its page, and a View all', async () => {
    stubFetch({ total: 7, items: [item(1, 'Water well'), item(2, 'Food parcels'), item(3, 'School repair')] })
    render(<MemoryRouter><CompletedProjectsSection /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Completed projects' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Water well/ })).toHaveAttribute('href', '/completed-projects/1')
    expect(screen.getByRole('link', { name: /view all completed projects \(7\)/i })).toHaveAttribute('href', '/completed-projects')
    expect(vi.mocked(fetch).mock.calls[0][0]).toMatch(/limit=3$/)
  })

  it('stays hidden while no completed project has published media', async () => {
    stubFetch({ total: 0, items: [] })
    const { container } = render(<MemoryRouter><CompletedProjectsSection /></MemoryRouter>)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})

describe('CompletedProjectDetail', () => {
  const renderPage = () => render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/completed-projects/1']}>
        <Routes><Route path="/completed-projects/:id" element={<CompletedProjectDetail />} /></Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )

  it('shows the project with its photos and videos, photos in a lightbox', async () => {
    stubFetch({
      ...item(1, 'Water well'),
      media: [
        { id: 11, media_type: 'image', url: '/api/media-library/11/file', thumbnail_url: '/api/media-library/11/thumb', title: 'Water flowing', description: null },
        { id: 12, media_type: 'video', url: '/api/media-library/12/file', thumbnail_url: null, title: null, description: null },
      ],
    })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Water well' })).toBeInTheDocument()
    expect(screen.getByText('48 families')).toBeInTheDocument()
    expect(document.querySelector('video')).not.toBeNull()
    fireEvent.click(screen.getByAltText('Water flowing'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says when the project is not found', async () => {
    stubFetch({ detail: 'Project not found' }, 404)
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Project not found' })).toBeInTheDocument()
  })
})
