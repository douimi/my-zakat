import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from 'react-query'
import {
  AlarmClock, AlertTriangle, CheckCircle2, Clock, Inbox, Layers, Mail, PenSquare, RefreshCw, RotateCcw,
  Search, Settings2, type LucideIcon,
} from 'lucide-react'
import { EmptyState, ErrorState, LoadingBlock, StatusBadge } from '../../../components/admin'
import { useToast } from '../../../contexts/ToastContext'
import { useAuthStore } from '../../../store/authStore'
import {
  call, formatWhen, STATE_LABEL, VIEW_LABEL,
  type Mailbox, type Message, type Mode, type ThreadDetail, type ThreadList, type View,
} from './api'
import Composer, { draftFor, type DraftInit } from './Composer'
import Conversation, { STATE_TONE } from './Conversation'
import Mailboxes from './Mailboxes'

const VIEWS: { view: View; icon: LucideIcon }[] = [
  { view: 'needs_reply', icon: Inbox },
  { view: 'awaiting', icon: Clock },
  { view: 'follow_up', icon: AlarmClock },
  { view: 'closed', icon: CheckCircle2 },
  { view: 'all', icon: Layers },
]

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/**
 * The mail console: every connected mailbox in one place. Conversations are
 * sorted into what staff act on: needs a reply, waiting on them, follow-ups
 * due, done.
 */
export default function AdminMail() {
  const token = useAuthStore((s) => s.token)
  const { showError } = useToast()
  const queryClient = useQueryClient()
  const [mailboxId, setMailboxId] = useState<number | null>(null)
  const [view, setView] = useState<View>('needs_reply')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [threadId, setThreadId] = useState<number | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [composer, setComposer] = useState<DraftInit | null>(null)
  const [showMailboxes, setShowMailboxes] = useState(false)
  const q = useDebounced(search)

  const mailboxesQuery = useQuery(['mail-mailboxes'], () => call<Mailbox[]>(token, '/mailboxes'),
    { refetchInterval: 30_000 })
  const mailboxes = mailboxesQuery.data || []

  const params = useMemo(() => {
    const p = new URLSearchParams({ view, page: String(page), page_size: '50' })
    if (mailboxId) p.set('mailbox_id', String(mailboxId))
    if (q.trim()) p.set('q', q.trim())
    if (dateFrom) p.set('date_from', dateFrom)
    if (dateTo) p.set('date_to', dateTo)
    if (unreadOnly) p.set('unread', 'true')
    return p.toString()
  }, [view, page, mailboxId, q, dateFrom, dateTo, unreadOnly])

  const threadsQuery = useQuery(['mail-threads', params], () => call<ThreadList>(token, `/threads?${params}`),
    { keepPreviousData: true, refetchInterval: 60_000, enabled: mailboxes.length > 0 })

  useEffect(() => { setPage(1); setSelected(new Set()) }, [view, mailboxId, q, dateFrom, dateTo, unreadOnly])

  const refresh = () => {
    queryClient.invalidateQueries(['mail-threads'])
    queryClient.invalidateQueries(['mail-mailboxes'])
  }

  const openComposer = (mode: Mode, message: Message | null, mailbox: ThreadDetail['mailbox'] | null) => {
    const box = mailbox || mailboxes.find((m) => m.id === mailboxId) || mailboxes.find((m) => m.is_active)
    if (!box) return showError('Mail', 'Connect a mailbox first.')
    setComposer(draftFor(mode, box.email, box.id, message))
  }

  const bulk = async (isClosed: boolean) => {
    try {
      await call(token, '/threads/bulk', { method: 'POST', body: JSON.stringify({ ids: [...selected], is_closed: isClosed }) })
      setSelected(new Set())
      refresh()
    } catch (e) {
      showError('Mail', (e as Error).message)
    }
  }

  if (mailboxesQuery.isLoading) return <LoadingBlock label="Loading the mail console…" />
  if (mailboxesQuery.error) return <ErrorState message="Could not load the mailboxes." onRetry={() => mailboxesQuery.refetch()} />

  if (mailboxes.length === 0) {
    return (
      <>
        <EmptyState
          icon={Mail}
          title="Connect your first mailbox"
          body="Read and answer the organisation's mailboxes (info@, nhdieb@, …) from here. They keep working as usual in Outlook and on phones."
          action={<button type="button" onClick={() => setShowMailboxes(true)} className="btn-primary">Connect a mailbox</button>}
        />
        {showMailboxes && <Mailboxes mailboxes={mailboxes} onClose={() => setShowMailboxes(false)} onChanged={refresh} />}
      </>
    )
  }

  const data = threadsQuery.data
  const counts = data?.counts
  const failing = mailboxes.filter((m) => m.is_active && m.last_sync_error)
  const pages = data ? Math.max(1, Math.ceil(data.total / 50)) : 1

  return (
    <div className="flex h-[calc(100vh-6.5rem)] min-h-[32rem] overflow-hidden rounded-lg border border-gray-200 bg-white">
      <h1 className="sr-only">Mail</h1>
      {/* ── Mailboxes and views ── */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-gray-200 bg-gray-50 xl:flex">
        <div className="p-3">
          <button type="button" onClick={() => openComposer('new', null, null)} className="btn-primary w-full gap-2">
            <PenSquare className="h-4 w-4" aria-hidden="true" /> New message
          </button>
        </div>
        <nav aria-label="Conversation views" className="space-y-0.5 px-2">
          {VIEWS.map(({ view: v, icon: Icon }) => (
            <button key={v} type="button" onClick={() => { setView(v); setThreadId(null) }}
              aria-current={view === v ? 'page' : undefined}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm ${view === v ? 'bg-primary-100 font-medium text-primary-900' : 'text-gray-700 hover:bg-gray-100'}`}>
              <span className="flex items-center gap-2"><Icon className="h-4 w-4" aria-hidden="true" />{VIEW_LABEL[v]}</span>
              {counts && v !== 'closed' && v !== 'all' && counts[v] > 0 && (
                <span className="rounded-full bg-white px-2 text-xs text-gray-700">{counts[v]}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="mt-4 border-t border-gray-200 px-2 pt-3">
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Mailboxes</p>
          <button type="button" onClick={() => setMailboxId(null)}
            className={`flex w-full items-center rounded-md px-3 py-1.5 text-sm ${mailboxId === null ? 'bg-gray-200 font-medium' : 'hover:bg-gray-100'}`}>
            All mailboxes
          </button>
          {mailboxes.map((m) => (
            <button key={m.id} type="button" onClick={() => setMailboxId(m.id)} title={m.last_sync_error || m.email}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-sm ${mailboxId === m.id ? 'bg-gray-200 font-medium' : 'hover:bg-gray-100'}`}>
              <span className="truncate">{m.email}</span>
              {m.last_sync_error ? <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" aria-label="Cannot read this mailbox" />
                : m.syncing ? <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-gray-400" aria-label="Syncing" />
                  : (m.counts.unread || 0) > 0 && <span className="text-xs text-gray-600">{m.counts.unread}</span>}
            </button>
          ))}
          <button type="button" onClick={() => setShowMailboxes(true)}
            className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100">
            <Settings2 className="h-4 w-4" aria-hidden="true" /> Manage mailboxes
          </button>
        </div>
      </aside>

      {/* ── Conversation list ── */}
      <section className={`w-full shrink-0 flex-col border-r border-gray-200 lg:flex lg:w-[24rem] ${threadId ? 'hidden' : 'flex'}`}>
        <div className="space-y-2 border-b border-gray-200 p-3">
          {/* Narrow screens have no sidebar: views and mailbox as selects. */}
          <div className="flex gap-2 xl:hidden">
            <select aria-label="View" value={view} onChange={(e) => setView(e.target.value as View)} className="min-w-0 flex-1 rounded-md border border-gray-300 py-1.5 text-sm">
              {VIEWS.map(({ view: v }) => <option key={v} value={v}>{VIEW_LABEL[v]}{counts && v !== 'all' && v !== 'closed' ? ` (${counts[v]})` : ''}</option>)}
            </select>
            <select aria-label="Mailbox" value={mailboxId ?? ''} onChange={(e) => setMailboxId(e.target.value ? Number(e.target.value) : null)} className="min-w-0 flex-1 rounded-md border border-gray-300 py-1.5 text-sm">
              <option value="">All mailboxes</option>
              {mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}</option>)}
            </select>
            <button type="button" aria-label="New message" onClick={() => openComposer('new', null, null)} className="btn-primary btn-sm">
              <PenSquare className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" aria-label="Manage mailboxes" onClick={() => setShowMailboxes(true)} className="btn-secondary btn-sm">
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-gray-400" aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search mail"
              placeholder="Search address, subject, text…" className="w-full rounded-md border border-gray-300 py-1.5 pl-8 pr-3 text-sm" />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
            <input type="date" aria-label="From date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded border border-gray-300 px-1.5 py-1 text-xs" />
            <span>to</span>
            <input type="date" aria-label="To date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded border border-gray-300 px-1.5 py-1 text-xs" />
            <label className="ml-auto flex items-center gap-1">
              <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} /> Unread
            </label>
          </div>
          {failing.length > 0 && (
            <button type="button" onClick={() => setShowMailboxes(true)} className="flex w-full items-start gap-2 rounded-md bg-red-50 p-2 text-left text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {failing.map((m) => m.email).join(', ')}: cannot be read. Check the password.
            </button>
          )}
          {selected.size > 0 && (
            <div className="flex items-center justify-between rounded-md bg-primary-50 px-2 py-1.5 text-sm">
              <span>{selected.size} selected</span>
              <span className="flex gap-1.5">
                {view === 'closed' ? (
                  <button type="button" onClick={() => bulk(false)} className="btn-secondary btn-sm gap-1"><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Reopen</button>
                ) : (
                  <button type="button" onClick={() => bulk(true)} className="btn-secondary btn-sm gap-1"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Mark done</button>
                )}
              </span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {threadsQuery.isLoading ? <LoadingBlock label="Loading conversations…" />
            : threadsQuery.error ? <ErrorState message="Could not load the conversations." onRetry={() => threadsQuery.refetch()} />
              : data && data.items.length === 0 ? (
                <EmptyState icon={Inbox} title={q || dateFrom || dateTo || unreadOnly ? 'Nothing matches' : `Nothing in “${VIEW_LABEL[view]}”`}
                  body={view === 'needs_reply' && !q ? 'Every conversation has been answered.' : undefined} />
              ) : (
                <ul className="divide-y divide-gray-100">
                  {data?.items.map((t) => (
                    <li key={t.id} className={`flex gap-2 px-3 py-2.5 ${threadId === t.id ? 'bg-primary-50' : 'hover:bg-gray-50'}`}>
                      <input type="checkbox" aria-label={`Select ${t.subject}`} className="mt-1"
                        checked={selected.has(t.id)}
                        onChange={() => setSelected((prev) => {
                          const next = new Set(prev)
                          if (next.has(t.id)) next.delete(t.id)
                          else next.add(t.id)
                          return next
                        })} />
                      <button type="button" onClick={() => setThreadId(t.id)} className="min-w-0 flex-1 text-left">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-sm ${t.unread_count ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>
                            {t.last_direction === 'out' && <span className="text-gray-500">To: </span>}
                            {t.counterpart_name || t.counterpart_email || '—'}
                            {t.message_count > 1 && <span className="ml-1 text-xs font-normal text-gray-400">{t.message_count}</span>}
                          </span>
                          <span className="shrink-0 text-xs text-gray-500">{formatWhen(t.last_message_at)}</span>
                        </div>
                        <p className={`truncate text-sm ${t.unread_count ? 'font-medium text-gray-900' : 'text-gray-700'}`}>{t.subject}</p>
                        <p className="truncate text-xs text-gray-500">{t.snippet}</p>
                        {(view === 'all' || t.state === 'follow_up') && (
                          <span className="mt-1 inline-block"><StatusBadge tone={STATE_TONE[t.state]}>{STATE_LABEL[t.state]}</StatusBadge></span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
        </div>
        {data && pages > 1 && (
          <div className="flex items-center justify-between border-t border-gray-200 px-3 py-2 text-sm text-gray-600">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn-secondary btn-sm">Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="btn-secondary btn-sm">Next</button>
          </div>
        )}
      </section>

      {/* ── Conversation ── */}
      <section className={`min-w-0 flex-1 flex-col ${threadId ? 'flex' : 'hidden lg:flex'}`}>
        {threadId ? (
          <Conversation
            key={threadId}
            threadId={threadId}
            onAction={(mode, message, mailbox) => openComposer(mode, message, mailbox)}
            onBack={() => setThreadId(null)}
            onChanged={refresh}
          />
        ) : (
          <EmptyState icon={Mail} title="Select a conversation" body="Or write a new message." className="m-auto" />
        )}
      </section>

      {composer && (
        <Composer
          init={composer}
          mailboxes={mailboxes}
          onClose={() => setComposer(null)}
          onSent={(id) => {
            setComposer(null)
            refresh()
            queryClient.invalidateQueries(['mail-thread', id])
            setThreadId(id)
          }}
        />
      )}
      {showMailboxes && <Mailboxes mailboxes={mailboxes} onClose={() => setShowMailboxes(false)} onChanged={refresh} />}
    </div>
  )
}
