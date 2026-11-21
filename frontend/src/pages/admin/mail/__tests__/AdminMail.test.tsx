/**
 * The mail console against the API contract of routers/mail.py.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from 'react-query'
import AdminMail from '../AdminMail'
import MessageBody from '../MessageBody'
import { draftFor } from '../Composer'
import type { Message } from '../api'

const showError = vi.fn()
const showSuccess = vi.fn()
vi.mock('../../../../contexts/ToastContext', () => ({
  useToast: () => ({ showError, showSuccess }),
}))
vi.mock('../../../../store/authStore', () => ({
  useAuthStore: (selector: (s: { token: string | null }) => unknown) => selector({ token: 't' }),
}))

const ORG = 'info@myzakat.org'
const msg = (over: Partial<Message>): Message => ({
  id: 1, direction: 'in', from_email: 'aisha@example.com', from_name: 'Aisha', to: [{ name: null, email: ORG }],
  cc: [], reply_to: [], subject: 'Zakat on gold', sent_at: '2026-11-20T10:00:00Z', snippet: 'Salam',
  body_text: 'Salam, is gold zakatable?', body_html: null, attachments: [], is_read: false,
  message_id: '<q1@ex>', delivery: null, sent_by: null, in_sent_folder: true, ...over,
})

describe('who a reply goes to', () => {
  it('answers the sender, or their Reply-To when they set one', () => {
    expect(draftFor('reply', ORG, 1, msg({})).to).toBe('aisha@example.com')
    const viaForm = msg({ from_email: 'noreply@myzakat.org', reply_to: [{ name: 'Visitor', email: 'visitor@example.com' }] })
    expect(draftFor('reply', ORG, 1, viaForm).to).toBe('visitor@example.com')
    expect(draftFor('reply', ORG, 1, msg({})).subject).toBe('Re: Zakat on gold')
    expect(draftFor('reply', ORG, 1, msg({ subject: 'RE: Zakat' })).subject).toBe('RE: Zakat')
  })

  it('reply all copies everyone else, never our own address twice', () => {
    const m = msg({ to: [{ name: null, email: ORG }, { name: 'Omar', email: 'omar@example.com' }],
      cc: [{ name: null, email: 'hana@example.com' }, { name: null, email: 'aisha@example.com' }] })
    const d = draftFor('reply_all', ORG, 1, m)
    expect(d.to).toBe('aisha@example.com')
    expect(d.cc).toBe('omar@example.com, hana@example.com')
  })

  it('a follow-up goes back to the people we wrote to, with a gentle reminder', () => {
    const ours = msg({ direction: 'out', from_email: ORG, to: [{ name: null, email: 'partner@example.org' }], subject: 'Proposal' })
    const d = draftFor('follow_up', ORG, 1, ours)
    expect(d.to).toBe('partner@example.org')
    expect(d.subject).toBe('Re: Proposal')
    expect(d.body).toMatch(/following up on my message below/)
  })

  it('a forward starts empty with Fwd:', () => {
    const d = draftFor('forward', ORG, 1, msg({}))
    expect(d.to).toBe('')
    expect(d.subject).toBe('Fwd: Zakat on gold')
  })
})

describe('an email body', () => {
  it('cannot run scripts, and hides remote images until asked', async () => {
    const user = userEvent.setup()
    render(<MessageBody html={'<p>Hi</p><img src="https://tracker.example/p.gif"><script>alert(1)</script>'} text={null} />)
    const frame = screen.getByTitle('Email content') as HTMLIFrameElement
    expect(frame.getAttribute('sandbox')).not.toMatch(/allow-scripts/)
    expect(frame.getAttribute('srcdoc')).toMatch(/img-src data: cid:;/)
    await user.click(screen.getByRole('button', { name: 'Show images' }))
    expect((screen.getByTitle('Email content') as HTMLIFrameElement).getAttribute('srcdoc')).toMatch(/img-src data: cid: https:/)
  })

  it('falls back to the text when there is no HTML', () => {
    render(<MessageBody html={null} text={'Line one\nLine two'} />)
    expect(screen.getByText(/Line one/)).toBeInTheDocument()
  })
})

// ── the page ──────────────────────────────────────────────────────────────

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body })
const MAILBOX = {
  id: 1, email: ORG, display_name: 'MyZakat', signature: null, imap_host: 'h', imap_port: 993, imap_username: ORG,
  sent_folder: 'Sent Items', import_since: '2026-08-01', is_active: true, last_sync_at: '2026-11-21T09:00:00Z',
  last_sync_error: null, syncing: false, counts: { unread: 1 },
}
const THREAD = {
  id: 9, mailbox_id: 1, subject: 'Zakat on gold', counterpart_email: 'aisha@example.com', counterpart_name: 'Aisha',
  last_message_at: '2026-11-20T10:00:00Z', last_direction: 'in', message_count: 1, unread_count: 1,
  snippet: 'Salam, is gold zakatable?', is_closed: false, follow_up_at: null, state: 'needs_reply',
}
const COUNTS = { needs_reply: 1, awaiting: 0, follow_up: 0, closed: 0, all: 1, unread: 1 }

let fetchMock: ReturnType<typeof vi.fn>
const setup = (mailboxes: unknown[]) => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/mail/mailboxes')) return json(mailboxes)
    if (url.includes('/api/mail/threads?')) return json({ items: [THREAD], total: 1, counts: COUNTS })
    if (url.endsWith('/api/mail/threads/9/read')) return json({ ...THREAD, unread_count: 0 })
    if (url.endsWith('/api/mail/threads/9')) {
      return json({ thread: THREAD, mailbox: { id: 1, email: ORG, display_name: 'MyZakat' }, messages: [msg({ id: 5 })] })
    }
    if (url.endsWith('/api/mail/send') && init?.method === 'POST') return json({ thread_id: 9, copied_to_sent: true }, 201)
    return json({}, 404)
  }) as unknown as ReturnType<typeof vi.fn>
  vi.stubGlobal('fetch', fetchMock)
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminMail />
    </QueryClientProvider>,
  )
}

beforeEach(() => { showError.mockReset(); showSuccess.mockReset() })

describe('the mail console', () => {
  it('invites to connect a mailbox when there is none', async () => {
    setup([])
    expect(await screen.findByText('Connect your first mailbox')).toBeInTheDocument()
  })

  it('lists what needs a reply, opens it, marks it read, and replies from the right mailbox', async () => {
    const user = userEvent.setup({ delay: null })
    setup([MAILBOX])

    const item = await screen.findByRole('button', { name: /Aisha.*Zakat on gold/s })
    await user.click(item)
    expect(await screen.findByRole('heading', { name: 'Zakat on gold' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/mail/threads/9/read'), expect.objectContaining({ method: 'POST' }))

    // The header's Reply answers the last message.
    await user.click(screen.getAllByRole('button', { name: 'Reply' })[0])
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('To')).toHaveValue('aisha@example.com')
    expect(within(dialog).getByLabelText('Subject')).toHaveValue('Re: Zakat on gold')
    expect(within(dialog).getByLabelText('From')).toBeDisabled()

    await user.type(within(dialog).getByLabelText('Message'), 'Wa alaikum assalam, yes.')
    await user.click(within(dialog).getByRole('button', { name: 'Send' }))

    const sendCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/mail/send'))!
    const form = sendCall[1].body as FormData
    expect(form.get('mode')).toBe('reply')
    expect(form.get('mailbox_id')).toBe('1')
    expect(form.get('source_message_id')).toBe('5')
    expect(form.get('to')).toBe('aisha@example.com')
    expect(form.get('body')).toBe('Wa alaikum assalam, yes.')
    expect(showSuccess).toHaveBeenCalledWith('Sent', 'Your email was sent.')
  }, 30_000)
})
