import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import MediaUploader from '../MediaUploader'
import { mediaLibraryApi } from '../../../utils/mediaLibraryApi'

vi.mock('../../../utils/mediaLibraryApi', () => ({
  mediaLibraryApi: { upload: vi.fn() },
}))

// Multipart unless a test says files go to Drive.
vi.mock('../../../utils/resumableUpload', async (importActual) => ({
  ...(await importActual<typeof import('../../../utils/resumableUpload')>()),
  fetchUploadMode: vi.fn().mockResolvedValue({ mode: 'legacy' }),
  uploadFiles: vi.fn(),
  shrinkPhoto: vi.fn(async (f: File) => f),
  keepScreenOn: vi.fn(async () => () => {}),
}))

const file = (name: string) => new File(['bytes'], name, { type: 'image/jpeg' })

describe('MediaUploader', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uploads each selected file and reports completion once', async () => {
    vi.mocked(mediaLibraryApi.upload).mockResolvedValue({ id: 1 } as never)
    const onUploaded = vi.fn()
    render(<MediaUploader onUploaded={onUploaded} />)

    fireEvent.change(screen.getByTestId('media-file-input'), {
      target: { files: [file('a.jpg'), file('b.jpg')] },
    })

    await waitFor(() => expect(mediaLibraryApi.upload).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1))
  })

  it('offers partner projects and donation appeals by code, and files under the one chosen', async () => {
    vi.mocked(mediaLibraryApi.upload).mockResolvedValue({ id: 1 } as never)
    const folder = (folder_id: string, kind: 'proposal' | 'fundraising', name: string, code: string) => ({
      folder_id, kind, name, code, project_id: kind === 'proposal' ? Number(folder_id) : null,
      status: 'active', fileable: true, asset_count: 0, image_count: 0, video_count: 0, submitted_count: 0,
    })
    render(<MediaUploader onUploaded={vi.fn()} projects={[
      folder('f3', 'fundraising', 'Winter blankets', 'P5'), folder('7', 'proposal', 'Water well', 'P2'),
    ]} />)

    const select = screen.getByLabelText('File under') as HTMLSelectElement
    expect(screen.getByRole('group', { name: 'Donation appeals' })).toHaveTextContent('P5 · Winter blankets')
    expect(screen.getByRole('group', { name: 'Partner projects' })).toHaveTextContent('P2 · Water well')
    // Same order as the Drive folders: 1. Partner projects, 2. Donation appeals.
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('label'))).toEqual(['Partner projects', 'Donation appeals'])
    fireEvent.change(select, { target: { value: 'f3' } })
    fireEvent.change(screen.getByTestId('media-file-input'), { target: { files: [file('a.jpg')] } })
    await waitFor(() => expect(mediaLibraryApi.upload)
      .toHaveBeenCalledWith(expect.any(File), { projectId: 'f3' }, expect.any(Function)))
  })

  it('shows a duplicate as an explanation, not a crash', async () => {
    vi.mocked(mediaLibraryApi.upload).mockRejectedValue({
      response: { status: 409, data: { detail: { message: 'This file is already in your workspace.' } } },
    })
    render(<MediaUploader onUploaded={vi.fn()} />)

    fireEvent.change(screen.getByTestId('media-file-input'), { target: { files: [file('a.jpg')] } })

    expect(await screen.findByText(/already in your workspace/i)).toBeInTheDocument()
  })

  it('surfaces a size rejection from the server', async () => {
    vi.mocked(mediaLibraryApi.upload).mockRejectedValue({
      response: { status: 413, data: { detail: 'File is larger than the 100 MB limit.' } },
    })
    render(<MediaUploader onUploaded={vi.fn()} />)

    fireEvent.change(screen.getByTestId('media-file-input'), { target: { files: [file('big.jpg')] } })

    expect(await screen.findByText(/larger than the 100 MB limit/i)).toBeInTheDocument()
  })

  it('surfaces the HEIC hint so an iPhone user knows how to fix it', async () => {
    vi.mocked(mediaLibraryApi.upload).mockRejectedValue({
      response: {
        status: 400,
        data: { detail: "HEIC photos aren't supported yet. On iPhone: Settings → Camera → Formats → Most Compatible." },
      },
    })
    render(<MediaUploader onUploaded={vi.fn()} />)

    fireEvent.change(screen.getByTestId('media-file-input'), { target: { files: [file('IMG_1.heic')] } })

    expect(await screen.findByText(/most compatible/i)).toBeInTheDocument()
  })

  it('continues the rest of the queue after one file fails, attributing the failure to it', async () => {
    vi.mocked(mediaLibraryApi.upload)
      .mockRejectedValueOnce({ response: { status: 413, data: { detail: 'File is larger than the 100 MB limit.' } } })
      .mockResolvedValueOnce({ id: 2 } as never)
    const onUploaded = vi.fn()
    render(<MediaUploader onUploaded={onUploaded} />)

    fireEvent.change(screen.getByTestId('media-file-input'), {
      target: { files: [file('big.jpg'), file('ok.jpg')] },
    })

    await waitFor(() => expect(mediaLibraryApi.upload).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/larger than the 100 MB limit/i)).toBeInTheDocument()
    // The failing file's row names it; the row for the succeeding file shows no error.
    const bigRow = screen.getByText('big.jpg').closest('li')
    const okRow = screen.getByText('ok.jpg').closest('li')
    expect(bigRow).toHaveTextContent(/larger than the 100 MB limit/i)
    expect(okRow).not.toHaveTextContent(/larger than the 100 MB limit/i)
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1))
  })

  it('sends resumably into review when files are stored in Drive', async () => {
    const resumable = await import('../../../utils/resumableUpload')
    vi.mocked(resumable.fetchUploadMode).mockResolvedValue({ mode: 'drive', chunk_bytes: 1 << 20, granule_bytes: 1 << 18 })
    vi.mocked(resumable.uploadFiles).mockImplementation(async (_id, _files, _mode, onFile) => {
      onFile(0, { sent: 1, total: 5, phase: 'offline' })
      onFile(0, { done: { id: 1, filename: 'a.jpg', content_type: 'image/jpeg', kind: 'image', size_bytes: 5 } })
      return { stored: [], refused: 0 }
    })
    const onUploaded = vi.fn()
    render(<MediaUploader onUploaded={onUploaded} />)
    await screen.findByText(/any size/i)
    fireEvent.change(screen.getByTestId('media-file-input'), { target: { files: [file('a.jpg')] } })
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1))
    expect(mediaLibraryApi.upload).not.toHaveBeenCalled()
    expect(screen.getByText(/waiting for review/i)).toBeInTheDocument()
  })
})
