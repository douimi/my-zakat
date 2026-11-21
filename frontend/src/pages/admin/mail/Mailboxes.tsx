import { useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Plus, RefreshCw } from 'lucide-react'
import { Modal, StatusBadge } from '../../../components/admin'
import { useToast } from '../../../contexts/ToastContext'
import { useConfirmation } from '../../../hooks/useConfirmation'
import { useAuthStore } from '../../../store/authStore'
import { call, type Mailbox } from './api'

const field = 'w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-500'

function ConnectForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const token = useAuthStore((s) => s.token)
  const { showSuccess, showError } = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [importDays, setImportDays] = useState('90')
  const [advanced, setAdvanced] = useState(false)
  const [host, setHost] = useState('')
  const [port, setPort] = useState('')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await call(token, '/mailboxes', {
        method: 'POST',
        body: JSON.stringify({
          email, password, display_name: displayName || null, import_days: Number(importDays),
          imap_host: host || null, imap_port: port ? Number(port) : null, imap_username: username || null,
        }),
      })
      showSuccess('Mailbox connected', `${email} is being imported. The first messages appear within a minute or two.`)
      onDone()
    } catch (err) {
      showError('Could not connect', (err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-gray-200 bg-gray-50 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="text-gray-600">Email address</span>
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} placeholder="info@myzakat.org" />
        </label>
        <label className="text-sm">
          <span className="text-gray-600">Mailbox password</span>
          <input required type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        </label>
        <label className="text-sm">
          <span className="text-gray-600">Sender name (optional)</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={field} placeholder="Naser Hdieb" />
        </label>
        <label className="text-sm">
          <span className="text-gray-600">Import mail from the last</span>
          <select value={importDays} onChange={(e) => setImportDays(e.target.value)} className={field}>
            <option value="30">30 days</option>
            <option value="90">3 months</option>
            <option value="365">12 months</option>
            <option value="730">2 years</option>
          </select>
        </label>
      </div>
      <button type="button" onClick={() => setAdvanced((v) => !v)} className="text-xs text-primary-700 underline">
        {advanced ? 'Hide server settings' : 'Server settings (only if not Network Solutions)'}
      </button>
      {advanced && (
        <div className="grid gap-3 sm:grid-cols-3">
          <input value={host} onChange={(e) => setHost(e.target.value)} className={field} placeholder="IMAP server (default: Network Solutions)" aria-label="IMAP server" />
          <input value={port} onChange={(e) => setPort(e.target.value)} className={field} placeholder="Port (993)" aria-label="IMAP port" />
          <input value={username} onChange={(e) => setUsername(e.target.value)} className={field} placeholder="Username (the address)" aria-label="IMAP username" />
        </div>
      )}
      <p className="text-xs text-gray-500">
        The console signs in to the mailbox to read it (IMAP must be enabled for it at Network Solutions). The
        password is stored encrypted and never shown again. Replies are sent through Resend from this address.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary btn-sm">Cancel</button>
        <button type="submit" disabled={busy} className="btn-primary btn-sm">{busy ? 'Checking the password…' : 'Connect'}</button>
      </div>
    </form>
  )
}

function MailboxRow({ m, onChanged }: { m: Mailbox; onChanged: () => void }) {
  const token = useAuthStore((s) => s.token)
  const { showSuccess, showError } = useToast()
  const { confirm, ConfirmationDialog } = useConfirmation()
  const [editing, setEditing] = useState(false)
  const [displayName, setDisplayName] = useState(m.display_name || '')
  const [signature, setSignature] = useState(m.signature || '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const patch = async (body: Record<string, unknown>, done: string) => {
    setBusy(true)
    try {
      await call(token, `/mailboxes/${m.id}`, { method: 'PATCH', body: JSON.stringify(body) })
      showSuccess('Mailbox', done)
      setPassword('')
      onChanged()
    } catch (e) {
      showError('Mailbox', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const syncNow = async () => {
    try {
      await call(token, `/mailboxes/${m.id}/sync`, { method: 'POST' })
      showSuccess('Mailbox', `Checking ${m.email} for new mail…`)
      setTimeout(onChanged, 1500)
    } catch (e) {
      showError('Mailbox', (e as Error).message)
    }
  }

  const disconnect = async () => {
    const ok = await confirm({
      title: `Disconnect ${m.email}?`,
      message: 'Its conversations leave the console. The mailbox itself and all its mail stay untouched at '
        + 'Network Solutions, and you can connect it again later.',
      confirmText: 'Disconnect',
      variant: 'danger',
    })
    if (!ok) return
    try {
      await call(token, `/mailboxes/${m.id}`, { method: 'DELETE' })
      onChanged()
    } catch (e) {
      showError('Mailbox', (e as Error).message)
    }
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-gray-900">{m.display_name ? `${m.display_name} · ` : ''}{m.email}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-gray-500">
            {!m.is_active ? <StatusBadge tone="neutral">Paused</StatusBadge>
              : m.last_sync_error ? <StatusBadge tone="danger" icon={AlertTriangle}>Cannot read</StatusBadge>
                : m.syncing ? <StatusBadge tone="info" icon={RefreshCw}>Syncing</StatusBadge>
                  : <StatusBadge tone="success" icon={CheckCircle2}>Connected</StatusBadge>}
            {m.last_sync_at && <span>Last checked {new Date(m.last_sync_at).toLocaleString()}</span>}
            {m.sent_folder && <span>· Sent folder: {m.sent_folder}</span>}
          </p>
          {m.last_sync_error && <p className="mt-1 text-xs text-red-700">{m.last_sync_error}</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={syncNow} disabled={!m.is_active} className="btn-secondary btn-sm">Check now</button>
          <button type="button" onClick={() => setEditing((v) => !v)} className="btn-secondary btn-sm">{editing ? 'Close' : 'Edit'}</button>
        </div>
      </div>

      {editing && (
        <div className="mt-3 space-y-3 rounded-md border border-gray-200 bg-gray-50 p-3">
          <label className="block text-sm">
            <span className="text-gray-600">Sender name</span>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={field} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-600">Signature (added under every message sent from this mailbox)</span>
            <textarea rows={3} value={signature} onChange={(e) => setSignature(e.target.value)} className={field} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={busy} className="btn-primary btn-sm"
              onClick={() => patch({ display_name: displayName || null, signature: signature || null }, 'Saved.')}>
              Save
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-2 border-t border-gray-200 pt-3">
            <label className="flex-1 text-sm">
              <span className="text-gray-600">New password (if it changed at Network Solutions)</span>
              <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
            </label>
            <button type="button" disabled={busy || !password} className="btn-secondary btn-sm"
              onClick={() => patch({ password }, 'Password updated and checked.')}>
              Update password
            </button>
          </div>
          <div className="flex flex-wrap justify-between gap-2 border-t border-gray-200 pt-3">
            <button type="button" className="btn-secondary btn-sm"
              onClick={() => patch({ is_active: !m.is_active }, m.is_active ? 'Paused.' : 'Resumed.')}>
              {m.is_active ? 'Pause syncing' : 'Resume syncing'}
            </button>
            <button type="button" onClick={disconnect} className="btn-sm rounded-md px-3 text-red-700 hover:bg-red-50">
              Disconnect
            </button>
          </div>
        </div>
      )}
      {createPortal(<ConfirmationDialog />, document.body)}
    </li>
  )
}

export default function Mailboxes({ mailboxes, onClose, onChanged }: {
  mailboxes: Mailbox[]
  onClose: () => void
  onChanged: () => void
}) {
  const [adding, setAdding] = useState(mailboxes.length === 0)
  return (
    <Modal title="Mailboxes" onClose={onClose} size="lg">
      {mailboxes.length > 0 && (
        <ul className="divide-y divide-gray-200">
          {mailboxes.map((m) => <MailboxRow key={m.id} m={m} onChanged={onChanged} />)}
        </ul>
      )}
      <div className="mt-4">
        {adding ? (
          <ConnectForm onCancel={() => setAdding(false)} onDone={() => { setAdding(false); onChanged() }} />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="btn-primary btn-sm gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" /> Connect a mailbox
          </button>
        )}
      </div>
    </Modal>
  )
}
