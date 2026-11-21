import { useRef, useState } from 'react'
import { Paperclip, Send, X } from 'lucide-react'
import { Modal } from '../../../components/admin'
import { useToast } from '../../../contexts/ToastContext'
import { useAuthStore } from '../../../store/authStore'
import { call, formatSize, type Address, type Mailbox, type Message, type Mode } from './api'

export interface DraftInit {
  mode: Mode
  mailboxId: number | null
  source: Message | null
  to: string
  cc: string
  subject: string
  body: string
}

const strip = (list: Address[], drop: string[]) => {
  const seen = new Set(drop.map((d) => d.toLowerCase()))
  return list.filter((a) => {
    const e = a.email.toLowerCase()
    if (seen.has(e)) return false
    seen.add(e)
    return true
  })
}
const join = (list: Address[]) => list.map((a) => a.email).join(', ')

const withPrefix = (subject: string | null, prefix: 'Re:' | 'Fwd:') => {
  const s = subject || ''
  return s.toLowerCase().startsWith(prefix.toLowerCase()) ? s : `${prefix} ${s}`.trim()
}

/** Who a reply, reply-all, forward or follow-up goes to, worked out from the message it answers. */
export function draftFor(mode: Mode, mailboxEmail: string, mailboxId: number, source: Message | null): DraftInit {
  const own = mailboxEmail.toLowerCase()
  const base: DraftInit = { mode, mailboxId, source, to: '', cc: '', subject: '', body: '' }
  if (!source || mode === 'new') return { ...base, source: null }

  if (mode === 'forward') return { ...base, subject: withPrefix(source.subject, 'Fwd:') }

  // Answering their message goes to Reply-To when they set one (contact forms,
  // no-reply senders); answering our own message goes back to its recipients.
  const toList = source.direction === 'in'
    ? (source.reply_to.length ? source.reply_to : [{ name: source.from_name, email: source.from_email || '' }])
    : source.to
  const to = strip(toList.filter((a) => a.email), [own])
  const subject = withPrefix(source.subject, 'Re:')

  if (mode === 'reply') return { ...base, to: join(to), subject }

  const ccList = strip([...(source.direction === 'in' ? source.to : []), ...source.cc],
    [own, ...to.map((a) => a.email)])
  if (mode === 'reply_all') return { ...base, to: join(to), cc: join(ccList), subject }

  // follow_up: a gentle reminder, answering our own last message.
  return {
    ...base,
    to: join(to),
    cc: join(ccList),
    subject,
    body: 'Assalamu alaikum,\n\nI am following up on my message below, in case it did not reach you. '
      + 'We would be glad to hear back from you whenever you have a moment.\n\nJazakAllahu khayran,',
  }
}

const TITLE: Record<Mode, string> = {
  new: 'New message', reply: 'Reply', reply_all: 'Reply all', forward: 'Forward', follow_up: 'Follow up',
}

export default function Composer({ init, mailboxes, onClose, onSent }: {
  init: DraftInit
  mailboxes: Mailbox[]
  onClose: () => void
  onSent: (threadId: number) => void
}) {
  const token = useAuthStore((s) => s.token)
  const { showSuccess, showError } = useToast()
  const usable = mailboxes.filter((m) => m.is_active)
  const [mailboxId, setMailboxId] = useState<number | null>(init.mailboxId ?? usable[0]?.id ?? null)
  const [to, setTo] = useState(init.to)
  const [cc, setCc] = useState(init.cc)
  const [bcc, setBcc] = useState('')
  const [showCopies, setShowCopies] = useState(!!init.cc)
  const [subject, setSubject] = useState(init.subject)
  const [body, setBody] = useState(init.body)
  const [files, setFiles] = useState<File[]>([])
  const [includeOriginal, setIncludeOriginal] = useState(true)
  const [followUpDays, setFollowUpDays] = useState(init.mode === 'follow_up' ? '7' : '')
  const [sending, setSending] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const fromLocked = init.mode !== 'new'
  const originalAttachments = init.mode === 'forward' ? init.source?.attachments.length || 0 : 0

  const send = async () => {
    if (!mailboxId) return showError('Mail', 'Choose the mailbox to send from.')
    if (!to.trim()) return showError('Mail', 'Add at least one recipient.')
    setSending(true)
    try {
      const form = new FormData()
      form.append('mailbox_id', String(mailboxId))
      form.append('mode', init.mode)
      if (init.source) form.append('source_message_id', String(init.source.id))
      form.append('to', to)
      form.append('cc', cc)
      form.append('bcc', bcc)
      form.append('subject', subject)
      form.append('body', body)
      form.append('include_attachments', String(includeOriginal))
      if (followUpDays) form.append('follow_up_days', followUpDays)
      files.forEach((f) => form.append('files', f))
      const result = await call<{ thread_id: number; copied_to_sent: boolean }>(token, '/send', { method: 'POST', body: form })
      showSuccess('Sent', result.copied_to_sent
        ? 'Your email was sent.'
        : 'Your email was sent, but no copy could be saved in the mailbox\'s Sent folder.')
      onSent(result.thread_id)
    } catch (e) {
      showError('Not sent', (e as Error).message)
    } finally {
      setSending(false)
    }
  }

  const field = 'w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-500'

  return (
    <Modal
      title={TITLE[init.mode]}
      onClose={onClose}
      size="xl"
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-600">
            Remind me if no reply in
            <select value={followUpDays} onChange={(e) => setFollowUpDays(e.target.value)} className="rounded-md border border-gray-300 py-1 text-sm">
              <option value="">never</option>
              <option value="3">3 days</option>
              <option value="7">7 days</option>
              <option value="14">14 days</option>
            </select>
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-secondary btn-sm">Cancel</button>
            <button type="button" onClick={send} disabled={sending} className="btn-primary btn-sm gap-2">
              <Send className="h-4 w-4" aria-hidden="true" />
              {sending ? 'Sending...' : 'Send'}
            </button>
          </div>
        </div>
      )}
    >
      <div
        className="space-y-3"
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send() } }}
      >
        <div className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
          <label htmlFor="mail-from" className="text-sm text-gray-500">From</label>
          <select id="mail-from" value={mailboxId ?? ''} disabled={fromLocked}
            onChange={(e) => setMailboxId(Number(e.target.value))} className={field}>
            {usable.map((m) => (
              <option key={m.id} value={m.id}>{m.display_name ? `${m.display_name} <${m.email}>` : m.email}</option>
            ))}
          </select>

          <label htmlFor="mail-to" className="text-sm text-gray-500">To</label>
          <div className="flex gap-2">
            <input id="mail-to" value={to} onChange={(e) => setTo(e.target.value)} className={field}
              placeholder="name@example.com, another@example.com" autoFocus={!to} />
            {!showCopies && (
              <button type="button" onClick={() => setShowCopies(true)} className="shrink-0 text-sm text-primary-700 hover:underline">
                Cc/Bcc
              </button>
            )}
          </div>

          {showCopies && (
            <>
              <label htmlFor="mail-cc" className="text-sm text-gray-500">Cc</label>
              <input id="mail-cc" value={cc} onChange={(e) => setCc(e.target.value)} className={field} />
              <label htmlFor="mail-bcc" className="text-sm text-gray-500">Bcc</label>
              <input id="mail-bcc" value={bcc} onChange={(e) => setBcc(e.target.value)} className={field} />
            </>
          )}

          <label htmlFor="mail-subject" className="text-sm text-gray-500">Subject</label>
          <input id="mail-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={field} />
        </div>

        <textarea
          aria-label="Message"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={12}
          autoFocus={!!to}
          className={`${field} font-sans leading-relaxed`}
          placeholder="Write your message…"
        />
        {init.source && init.mode !== 'new' && (
          <p className="text-xs text-gray-500">
            {init.mode === 'forward' ? 'The original message' : 'The message you are answering'} is added below
            your text, with the mailbox signature.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => fileInput.current?.click()} className="btn-secondary btn-sm gap-2">
            <Paperclip className="h-4 w-4" aria-hidden="true" /> Attach files
          </button>
          <input ref={fileInput} type="file" multiple hidden
            onChange={(e) => { setFiles((f) => [...f, ...Array.from(e.target.files || [])]); e.target.value = '' }} />
          {files.map((f, i) => (
            <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700">
              {f.name} · {formatSize(f.size)}
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}>
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
          {originalAttachments > 0 && (
            <label className="flex items-center gap-1.5 text-sm text-gray-600">
              <input type="checkbox" checked={includeOriginal} onChange={(e) => setIncludeOriginal(e.target.checked)} />
              Include the original's {originalAttachments} attachment{originalAttachments > 1 ? 's' : ''}
            </label>
          )}
        </div>
      </div>
    </Modal>
  )
}
