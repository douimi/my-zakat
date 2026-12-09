/**
 * The field team's photo and video sender on the portal.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import FieldMediaUploader from '../FieldMediaUploader'
import { fetchSentMedia } from '../../../utils/proposalPortalApi'
import { fetchUploadMode, shrinkPhoto, uploadFiles } from '../../../utils/resumableUpload'

vi.mock('../../../utils/resumableUpload', async (importActual) => ({
  ...(await importActual<typeof import('../../../utils/resumableUpload')>()),
  fetchUploadMode: vi.fn(),
  uploadFiles: vi.fn(),
  shrinkPhoto: vi.fn(async (f: File) => f),
  keepScreenOn: vi.fn(async () => () => {}),
}))
vi.mock('../../../utils/proposalPortalApi', async (importActual) => ({
  ...(await importActual<typeof import('../../../utils/proposalPortalApi')>()),
  fetchSentMedia: vi.fn(),
}))

const DRIVE = { mode: 'drive' as const, chunk_bytes: 1 << 20, granule_bytes: 1 << 18 }
const photo = () => new File(['x'.repeat(2000)], 'well.jpg', { type: 'image/jpeg' })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchUploadMode).mockResolvedValue(DRIVE)
  vi.mocked(fetchSentMedia).mockResolvedValue({ items: [], counts: {} })
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
  globalThis.URL.revokeObjectURL = vi.fn()
})

describe('FieldMediaUploader', () => {
  it('is hidden while files are not stored in Drive', async () => {
    vi.mocked(fetchUploadMode).mockResolvedValue({ mode: 'legacy' })
    const { container } = render(<FieldMediaUploader proposalId={7} />)
    await waitFor(() => expect(fetchUploadMode).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('starts sending as soon as files are chosen, photos made smaller first', async () => {
    vi.mocked(uploadFiles).mockImplementation(async (_id, files, _mode, onFile) => {
      onFile(0, { sent: 500, total: 2000, phase: 'offline' })
      return { stored: [], refused: 0 }
    })
    render(<FieldMediaUploader proposalId={7} />)
    const input = await screen.findByTestId('field-media-input')
    fireEvent.change(input, { target: { files: [photo()] } })
    await waitFor(() => expect(uploadFiles).toHaveBeenCalled())
    expect(shrinkPhoto).toHaveBeenCalled()
    expect(vi.mocked(uploadFiles).mock.calls[0][0]).toBe(7)
    expect(await screen.findByText(/no connection — will continue by itself/i)).toBeInTheDocument()
  })

  it('can send photos at full size', async () => {
    vi.mocked(uploadFiles).mockResolvedValue({ stored: [], refused: 0 })
    render(<FieldMediaUploader proposalId={7} />)
    fireEvent.click(await screen.findByLabelText(/make photos smaller/i))
    fireEvent.change(screen.getByTestId('field-media-input'), { target: { files: [photo()] } })
    await waitFor(() => expect(uploadFiles).toHaveBeenCalled())
    expect(shrinkPhoto).not.toHaveBeenCalled()
  })

  it('shows where each file already sent stands, and why one was not published', async () => {
    vi.mocked(fetchSentMedia).mockResolvedValue({
      counts: {},
      items: [
        { id: 1, filename: 'a.jpg', kind: 'image', size_bytes: 1, sent_at: '', status: 'published', error: null, note: null },
        { id: 2, filename: 'b.jpg', kind: 'image', size_bytes: 1, sent_at: '', status: 'not_published', error: null, note: 'Too blurry' },
      ],
    })
    render(<FieldMediaUploader proposalId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: /already sent \(2\)/i }))
    expect(screen.getByText('On the project page')).toBeInTheDocument()
    expect(screen.getByText('Too blurry')).toBeInTheDocument()
  })
})
