import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from 'react-query'
import {
  AlarmClock, ArrowLeft, CheckCircle2, CornerUpLeft, CornerUpRight, Download, Forward, Paperclip,
  RotateCcw, Reply, ReplyAll,
} from 'lucide-react'
import { LoadingBlock, ErrorState, StatusBadge, type StatusTone } from '../../../components/admin'
import { useToast } from '../../../contexts/ToastContext'
import { useAuthStore } from '../../../store/authStore'
import {
  call, downloadAttachment, formatSize, STATE_LABEL, who,
  type Message, type Mode, type Thread, type ThreadDetail, type ThreadState,
} from './api'
import MessageBody from './MessageBody'

export const STATE_TONE: Record<ThreadState, StatusTone> = {
  needs_reply: 'warning', awaiting: 'info', follow_up: 'danger', closed: 'neutral',
}

const DELIVERY: Record<string, { label: string; tone: StatusTone }> = {
  accepted: { label: 'Sent', tone: 'neutral' },
  delivered: { label: 'Delivered', tone: 'success' },
  bounce: { label: 'Bounced', tone: 'danger' },
  complaint: { label: 'Marked as spam', tone: 'danger' },
  failed: { label: 'Failed', tone: 'danger' },
}

function MessageCard({ m, open, onToggle, onAction }: {
  m: Message
  open: boolean
  onToggle: () => void
  onAction: (mode: Mode, m: Message) => void
}) {
  const token = useAuthStore((s) => s.token)
  const { showError } = useToast()
  const delivery = m.delivery ? DELIVERY[m.delivery.status] : null
  const recipients = [...m.to, ...m.cc]

  return (
    <article className={`rounded-lg border ${m.direction === 'out' ? 'border-primary-100 bg-primary-50/30' : 'border-gray-200 bg-white'}`}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left">
        <div className="min-w-0">
          <p className={`truncate text-sm ${m.is_read ? 'text-gray-900' : 'font-semibold text-gray-900'}`}>
            {m.direction === 'out' ? <span className="text-primary-700">You · </span> : null}
            {m.from_name || m.from_email}
            {open && m.from_name && <span className="font-normal text-gray-500"> &lt;{m.from_email}&gt;</span>}
          </p>
          {open ? (
            <p className="mt-0.5 text-xs text-gray-500 break-words">
              to {recipients.map((a) => who(a.name, a.email)).join(', ') || '—'}
              {m.sent_by && <> · sent by {m.sent_by}</>}
            </p>
          ) : (
            <p className="truncate text-xs text-gray-500">{m.snippet}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="text-xs text-gray-500">{m.sent_at ? new Date(m.sent_at).toLocaleString() : ''}</span>
          <span className="flex items-center gap-1">
            {m.attachments.length > 0 && <Paperclip className="h-3.5 w-3.5 text-gray-400" aria-label="Has attachments" />}
            {delivery && <StatusBadge tone={delivery.tone}>{delivery.label}</StatusBadge>}
          </span>
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100 px-4 pb-4 pt-3">
          <MessageBody html={m.body_html} text={m.body_text} />
          {m.attachments.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {m.attachments.map((a) => (
                <button key={a.index} type="button"
                  onClick={() => downloadAttachment(token, m.id, a).catch((e) => showError('Attachment', e.message))}
                  className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {a.filename} <span className="text-gray-400">{formatSize(a.size)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => onAction('reply', m)} className="btn-secondary btn-sm gap-1.5">
              <Reply className="h-4 w-4" aria-hidden="true" /> Reply
            </button>
            {recipients.length + 1 > 2 && (
              <button type="button" onClick={() => onAction('reply_all', m)} className="btn-secondary btn-sm gap-1.5">
                <ReplyAll className="h-4 w-4" aria-hidden="true" /> Reply all
              </button>
            )}
            <button type="button" onClick={() => onAction('forward', m)} className="btn-secondary btn-sm gap-1.5">
              <Forward className="h-4 w-4" aria-hidden="true" /> Forward
            </button>
          </div>
        </div>
      )}
    </article>
  )
}

export default function Conversation({ threadId, onAction, onBack, onChanged }: {
  threadId: number
  onAction: (mode: Mode, message: Message, mailbox: ThreadDetail['mailbox']) => void
  onBack: () => void
  onChanged: () => void
}) {
  const token = useAuthStore((s) => s.token)
  const { showError } = useToast()
  const queryClient = useQueryClient()
  const { data, isLoading, error, refetch } = useQuery(
    ['mail-thread', threadId],
    () => call<ThreadDetail>(token, `/threads/${threadId}`),
    { refetchInterval: 60_000 },
  )
  const [openIds, setOpenIds] = useState<Set<number>>(new Set())

  // Open the last message and anything unread; mark the conversation read.
  useEffect(() => {
    if (!data) return
    const msgs = data.messages
    setOpenIds((prev) => {
      if (prev.size) return prev
      const ids = new Set(msgs.filter((m) => !m.is_read).map((m) => m.id))
      if (msgs.length) ids.add(msgs[msgs.length - 1].id)
      return ids
    })
    if (data.thread.unread_count > 0) {
      call(token, `/threads/${threadId}/read`, { method: 'POST' }).then(onChanged).catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.thread.id, data?.messages.length])

  useEffect(() => setOpenIds(new Set()), [threadId])

  const update = async (body: Partial<Pick<Thread, 'is_closed'>> & { follow_up_at?: string | null }) => {
    try {
      await call(token, `/threads/${threadId}`, { method: 'PATCH', body: JSON.stringify(body) })
      await queryClient.invalidateQueries(['mail-thread', threadId])
      onChanged()
    } catch (e) {
      showError('Mail', (e as Error).message)
    }
  }

  if (isLoading) return <LoadingBlock label="Loading the conversation…" />
  if (error || !data) return <ErrorState message="Could not load this conversation." onRetry={() => refetch()} />

  const { thread, messages, mailbox } = data
  const lastOut = [...messages].reverse().find((m) => m.direction === 'out')
  const last = messages[messages.length - 1]
  const remind = (days: number | null) => update({
    follow_up_at: days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString(),
  })

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-gray-200 px-4 py-3">
        <button type="button" onClick={onBack} className="mb-2 inline-flex items-center gap-1 text-sm text-gray-600 lg:hidden">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </button>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-gray-900 break-words">{thread.subject}</h2>
            <p className="text-sm text-gray-500 break-words">
              {who(thread.counterpart_name, thread.counterpart_email)} · in {mailbox.email}
            </p>
          </div>
          <StatusBadge tone={STATE_TONE[thread.state]}>{STATE_LABEL[thread.state]}</StatusBadge>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {last && last.direction === 'in' && !thread.is_closed && (
            <button type="button" onClick={() => onAction('reply', last, mailbox)} className="btn-primary btn-sm gap-1.5">
              <CornerUpLeft className="h-4 w-4" aria-hidden="true" /> Reply
            </button>
          )}
          {lastOut && last?.direction === 'out' && !thread.is_closed && (
            <button type="button" onClick={() => onAction('follow_up', lastOut, mailbox)} className="btn-primary btn-sm gap-1.5">
              <CornerUpRight className="h-4 w-4" aria-hidden="true" /> Follow up
            </button>
          )}
          {thread.is_closed ? (
            <button type="button" onClick={() => update({ is_closed: false })} className="btn-secondary btn-sm gap-1.5">
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reopen
            </button>
          ) : (
            <button type="button" onClick={() => update({ is_closed: true })} className="btn-secondary btn-sm gap-1.5">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Mark done
            </button>
          )}
          <label className="inline-flex items-center gap-1.5 text-sm text-gray-600">
            <AlarmClock className="h-4 w-4" aria-hidden="true" />
            <select
              aria-label="Remind me"
              value=""
              onChange={(e) => remind(e.target.value === 'clear' ? null : Number(e.target.value))}
              className="rounded-md border border-gray-300 py-1 text-sm"
            >
              <option value="" disabled>
                {thread.follow_up_at ? `Reminder: ${new Date(thread.follow_up_at).toLocaleDateString()}` : 'Remind me…'}
              </option>
              <option value="1">Tomorrow</option>
              <option value="3">In 3 days</option>
              <option value="7">In a week</option>
              <option value="14">In 2 weeks</option>
              {thread.follow_up_at && <option value="clear">Clear the reminder</option>}
            </select>
          </label>
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto bg-gray-50 p-4">
        {messages.map((m) => (
          <MessageCard
            key={m.id}
            m={m}
            open={openIds.has(m.id)}
            onToggle={() => setOpenIds((prev) => {
              const next = new Set(prev)
              if (next.has(m.id)) next.delete(m.id)
              else next.add(m.id)
              return next
            })}
            onAction={(mode, msg) => onAction(mode, msg, mailbox)}
          />
        ))}
      </div>
    </div>
  )
}
