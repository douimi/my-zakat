/**
 * Drive folders to file: the list, the empty state, attaching (with the
 * "already has a folder" refusal and the move-inside offer), and creating a
 * completed project. The API module is mocked; describeCounts is the real one.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminDriveFoldersToFile from '../AdminDriveFoldersToFile'
import { describeCounts } from '../../../utils/driveFilingApi'

const showSuccess = vi.fn()
const showError = vi.fn()
vi.mock('../../../contexts/ToastContext', () => ({
  useToast: () => ({ showError, showSuccess }),
}))

const list = vi.fn()
const file = vi.fn()
vi.mock('../../../utils/driveFilingApi', async () => {
  const actual = await vi.importActual<typeof import('../../../utils/driveFilingApi')>('../../../utils/driveFilingApi')
  return {
    ...actual,
    driveFilingAPI: {
      list: (...args: unknown[]) => list(...args),
      file: (...args: unknown[]) => file(...args),
      thumbnailUrl: (id: string) => `/thumb/${id}`,
    },
  }
})

const FOLDER = {
  id: 'f1', name: 'Winter 2025 blankets', created_time: '2026-11-02T09:00:00Z',
  modified_time: '2026-11-03T10:00:00Z', web_view_link: 'https://drive.google.com/drive/folders/f1',
  images: 37, videos: 4, more: false, samples: [{ file_id: 'x1', name: 'a.jpg', kind: 'image' }], error: null,
}
const LISTING = {
  enabled: true, folders: [FOLDER], loose_files: 2, not_counted: 0, checked_at: null, recent: [],
  targets: [
    { kind: 'fundraising', id: 12, code: 'A-0012', name: 'Winter blankets', status: 'completed', has_folder: false },
    { kind: 'proposal', id: 7, code: 'P-0007', name: 'Water well', status: 'completed', has_folder: true },
  ],
}

beforeEach(() => {
  list.mockReset()
  file.mockReset()
  showSuccess.mockReset()
})

describe('AdminDriveFoldersToFile', () => {
  it('shows each folder with its counts, dates and a link to Drive', async () => {
    list.mockResolvedValue(LISTING)
    render(<AdminDriveFoldersToFile />)
    expect(await screen.findByRole('heading', { name: 'Winter 2025 blankets' })).toBeInTheDocument()
    expect(screen.getByText('37 photos · 4 videos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /open in drive/i })).toHaveAttribute('href', FOLDER.web_view_link)
    expect(screen.getByText(/2 files lying at the top of the Drive/)).toBeInTheDocument()
  })

  it('says so when every folder is filed', async () => {
    list.mockResolvedValue({ ...LISTING, folders: [], loose_files: 0 })
    render(<AdminDriveFoldersToFile />)
    expect(await screen.findByText('Every folder in the Drive is filed.')).toBeInTheDocument()
  })

  it('attaches to a project without a folder and tells what happens next', async () => {
    list.mockResolvedValue(LISTING)
    file.mockResolvedValue({
      filing_id: 1, action: 'attach', code: 'A-0012', kind: 'fundraising', record_id: 12, title: 'Winter blankets',
      destination: '2. Donation appeals/A-0012 — Winter blankets', publish: false, public_page: '/projects/winter',
      images: 37, videos: 4, more: false,
      message: 'The folder will be moved to 2. Donation appeals/A-0012 — Winter blankets within a few minutes. '
        + '37 photos and 4 videos will be imported for review.',
    })
    const user = userEvent.setup()
    render(<AdminDriveFoldersToFile />)
    await user.click(await screen.findByRole('button', { name: /attach to an existing project/i }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByRole('searchbox'), 'a12')
    await user.click(within(dialog).getByRole('button', { name: /A-0012/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Attach' }))
    expect(file).toHaveBeenCalledWith('f1', { attach_to: 'A-0012', merge: false, publish: false })
    expect(await screen.findByText(/37 photos and 4 videos will be imported for review/)).toBeInTheDocument()
  })

  it('offers to move the folder inside when the project already has one', async () => {
    list.mockResolvedValue({ ...LISTING, targets: [{ ...LISTING.targets[0], has_folder: false, code: 'A-0012' }] })
    file.mockRejectedValueOnce({
      response: { status: 409, data: { detail: 'A-0012 already has its own Drive folder.', reason: 'has_folder' } },
    }).mockResolvedValueOnce({
      filing_id: 2, action: 'merge', code: 'A-0012', kind: 'fundraising', record_id: 12, title: 'Winter blankets',
      destination: 'x', publish: true, public_page: '/projects/winter', images: 1, videos: 0, more: false,
      message: 'The folder was moved into somewhere.',
    })
    const user = userEvent.setup()
    render(<AdminDriveFoldersToFile />)
    await user.click(await screen.findByRole('button', { name: /attach to an existing project/i }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /A-0012/ }))
    await user.click(within(dialog).getByRole('checkbox'))
    await user.click(within(dialog).getByRole('button', { name: 'Attach' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already has its own Drive folder')
    await user.click(within(dialog).getByRole('button', { name: /move it into its photos & videos/i }))
    expect(file).toHaveBeenLastCalledWith('f1', { attach_to: 'A-0012', merge: true, publish: true })
    expect(await screen.findByText('The folder was moved into somewhere.')).toBeInTheDocument()
  })

  it('creates a completed project from the folder', async () => {
    list.mockResolvedValue(LISTING)
    file.mockResolvedValue({
      filing_id: 3, action: 'create', code: 'A-0013', kind: 'fundraising', record_id: 13, title: 'Blankets',
      destination: 'x', publish: false, public_page: '/projects/blankets', images: 37, videos: 4, more: false,
      message: 'Done.',
    })
    const user = userEvent.setup()
    render(<AdminDriveFoldersToFile />)
    await user.click(await screen.findByRole('button', { name: /create a completed project/i }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/completed donation appeal with its own public page/)).toBeInTheDocument()
    const title = within(dialog).getByLabelText('Title')
    await user.clear(title)
    await user.type(title, 'Blankets')
    await user.type(within(dialog).getByLabelText('Short description'), 'For 200 families.')
    await user.type(within(dialog).getByLabelText(/Amount spent/), '1200')
    await user.click(within(dialog).getByRole('button', { name: /create and file/i }))
    expect(file).toHaveBeenCalledWith('f1', {
      publish: false,
      create: { title: 'Blankets', short_description: 'For 200 families.', location: null, completed_on: null, spent_usd: 1200 },
    })
  })
})

describe('describeCounts', () => {
  it('reads naturally', () => {
    expect(describeCounts(1, 0)).toBe('1 photo')
    expect(describeCounts(500, 2, true)).toBe('500+ photos · 2+ videos')
    expect(describeCounts(0, 0)).toBe('No photos or videos')
  })
})
