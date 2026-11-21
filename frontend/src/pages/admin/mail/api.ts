/** The mail console API (/api/mail), typed. Raw fetch + bearer token, like the rest of the admin. */

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export type View = 'needs_reply' | 'awaiting' | 'follow_up' | 'closed' | 'all'
export type ThreadState = 'needs_reply' | 'awaiting' | 'follow_up' | 'closed'
export type Mode = 'new' | 'reply' | 'reply_all' | 'forward' | 'follow_up'

export interface Address { name: string | null; email: string }

export interface Counts {
  needs_reply: number
  awaiting: number
  follow_up: number
  closed: number
  all: number
  unread: number
}

export interface Mailbox {
  id: number
  email: string
  display_name: string | null
  signature: string | null
  imap_host: string
  imap_port: number
  imap_username: string
  sent_folder: string | null
  import_since: string | null
  is_active: boolean
  last_sync_at: string | null
  last_sync_error: string | null
  syncing: boolean
  counts: Partial<Counts>
}

export interface Thread {
  id: number
  mailbox_id: number
  subject: string
  counterpart_email: string | null
  counterpart_name: string | null
  last_message_at: string | null
  last_direction: 'in' | 'out' | null
  message_count: number
  unread_count: number
  snippet: string | null
  is_closed: boolean
  follow_up_at: string | null
  state: ThreadState
}

export interface Attachment { index: number; filename: string; content_type: string; size: number }

export interface Message {
  id: number
  direction: 'in' | 'out'
  from_email: string | null
  from_name: string | null
  to: Address[]
  cc: Address[]
  reply_to: Address[]
  subject: string | null
  sent_at: string | null
  snippet: string | null
  body_text: string | null
  body_html: string | null
  attachments: Attachment[]
  is_read: boolean
  message_id: string | null
  delivery: { status: string; at: string | null } | null
  sent_by: string | null
  in_sent_folder: boolean
}

export interface ThreadDetail {
  thread: Thread
  mailbox: { id: number; email: string; display_name: string | null }
  messages: Message[]
}

export interface ThreadList { items: Thread[]; total: number; counts: Counts }

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function call<T>(token: string | null, path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (init.body && !(init.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  const resp = await fetch(`${API_URL}/api/mail${path}`, { ...init, headers: { ...headers, ...(init.headers as any) } })
  if (resp.status === 204) return undefined as T
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : 'Something went wrong'
    throw new ApiError(resp.status, detail)
  }
  return data as T
}

export async function downloadAttachment(token: string | null, messageId: number, a: Attachment) {
  const resp = await fetch(`${API_URL}/api/mail/messages/${messageId}/attachments/${a.index}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}))
    throw new ApiError(resp.status, data.detail || 'Could not download the attachment')
  }
  const blob = await resp.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = a.filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** "Aisha <aisha@x.org>" or just the address. */
export const who = (name: string | null | undefined, email: string | null | undefined) =>
  name ? `${name} <${email}>` : email || ''

export const addrList = (list: Address[]) => list.map((a) => a.email).join(', ')

export function formatWhen(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
  return d.toLocaleDateString()
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export const VIEW_LABEL: Record<View, string> = {
  needs_reply: 'Needs reply',
  awaiting: 'Awaiting their reply',
  follow_up: 'Follow-ups due',
  closed: 'Done',
  all: 'All conversations',
}

export const STATE_LABEL: Record<ThreadState, string> = {
  needs_reply: 'Needs reply',
  awaiting: 'Awaiting reply',
  follow_up: 'Follow up',
  closed: 'Done',
}
