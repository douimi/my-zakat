import { useState, useMemo, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from 'react-query'
import { Heart, Download, RefreshCw, ArrowUpDown, ArrowUp, ArrowDown, Plus, Eye, FileText, Mail, FileDown, Pencil, Trash2, AlertTriangle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { donationsAPI } from '../../utils/api'
import type { Donation } from '../../types'
import { useToast } from '../../contexts/ToastContext'
import { useAuthStore } from '../../store/authStore'
import { useConfirmation } from '../../hooks/useConfirmation'
import {
  PageHeader, FilterBar, Modal, LoadingBlock, ErrorState, EmptyState, StatusBadge, type StatusTone,
} from '../../components/admin'
import { withCode } from '../../utils/projectCodes'

type SortField = 'donated_at' | 'amount' | 'name' | 'email' | 'frequency'
type SortDir = 'asc' | 'desc'

function getStatusInfo(frequency: string) {
  const f = frequency.toLowerCase()
  if (f.startsWith('failed')) return { status: 'failed', label: frequency, color: 'bg-red-100 text-red-800' }
  if (f === 'abandoned') return { status: 'abandoned', label: 'Abandoned', color: 'bg-gray-100 text-gray-600' }
  if (f.includes('pending')) return { status: 'pending', label: frequency, color: 'bg-yellow-100 text-yellow-800' }
  if (f === 'manual') return { status: 'manual', label: 'Manual', color: 'bg-purple-100 text-purple-800' }
  if (f.includes('recurring')) return { status: 'confirmed', label: frequency, color: 'bg-green-100 text-green-800' }
  return { status: 'confirmed', label: frequency, color: 'bg-blue-100 text-blue-800' }
}

function followupLine(d: Donation): string | null {
  const at = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : '')
  switch (d.followup_status) {
    case 'scheduled': return `A help email to the donor is scheduled for ${at(d.followup_due_at)}.`
    case 'sent': return `Help email sent to the donor on ${at(d.followup_sent_at)}.`
    case 'not_needed': return 'No help email: the donor completed a donation afterwards.'
    case 'skipped': return 'No help email: the donor was already contacted recently, or is unsubscribed.'
    default: return null
  }
}

interface TimelineStep {
  at: string | null
  tone: 'info' | 'danger' | 'success' | 'neutral'
  label: string
  detail?: string | null
}
interface StripeTimeline {
  summary: string
  steps: TimelineStep[]
  failure_explanation?: string | null
  failure_detail?: string | null
}

const STEP_DOT: Record<TimelineStep['tone'], string> = {
  info: 'bg-blue-500', danger: 'bg-red-500', success: 'bg-green-500', neutral: 'bg-gray-400',
}

/**
 * Why a payment did not go through: the reason up front, what Stripe saw step
 * by step on demand, and the one action that matters: offering the donor help.
 */
function FailureDetails({ donation, onUpdated }: { donation: Donation; onUpdated: (d: Donation) => void }) {
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
  const token = useAuthStore((state) => state.token)
  const { showSuccess, showError } = useToast()
  const { confirm, ConfirmationDialog } = useConfirmation()
  const [open, setOpen] = useState(false)
  const [timeline, setTimeline] = useState<StripeTimeline | null>(null)
  const [loadingTimeline, setLoadingTimeline] = useState(false)
  const [sending, setSending] = useState(false)
  const followup = followupLine(donation)

  const askStripe = async () => {
    setLoadingTimeline(true)
    try {
      const resp = await fetch(`${API_URL}/api/donations/${donation.id}/stripe-timeline`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await resp.json().catch(() => ({} as any))
      if (!resp.ok) {
        showError('Stripe', data.detail || 'Could not ask Stripe')
        return
      }
      setTimeline(data)
      if (data.failure_detail !== donation.failure_detail || data.failure_explanation !== donation.failure_explanation) {
        onUpdated({ ...donation, failure_detail: data.failure_detail, failure_explanation: data.failure_explanation })
      }
    } catch {
      showError('Stripe', 'Network error while asking Stripe')
    } finally {
      setLoadingTimeline(false)
    }
  }

  const sendHelpEmail = async () => {
    const again = donation.followup_status === 'sent'
    const previously = again && donation.followup_sent_at
      ? ` One was already sent on ${new Date(donation.followup_sent_at).toLocaleString()}.`
      : ''
    const ok = await confirm({
      title: again ? 'Send the help email again?' : 'Send the help email?',
      message: `${donation.email} will receive the email from nhdieb@myzakat.org thanking them for their intention `
        + `and offering help to complete the donation (email, phone and WhatsApp).${previously}`,
      confirmText: 'Send',
      variant: 'info',
    })
    if (!ok) return
    setSending(true)
    try {
      const post = (force: boolean) => fetch(
        `${API_URL}/api/donations/${donation.id}/send-followup${force ? '?force=true' : ''}`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      )
      let resp = await post(false)
      let data = await resp.json().catch(() => ({} as any))
      if (resp.status === 409) {
        const anyway = await confirm({
          title: 'This donor already gave',
          message: data.detail || 'This donor completed a donation afterwards. Send the email anyway?',
          confirmText: 'Send anyway',
          variant: 'warning',
        })
        if (!anyway) return
        resp = await post(true)
        data = await resp.json().catch(() => ({} as any))
      }
      if (resp.ok) {
        onUpdated(data as Donation)
        showSuccess('Email sent', `Help email sent to ${donation.email}`)
      } else {
        showError('Error', data.detail || 'Could not send the email')
      }
    } catch {
      showError('Error', 'Network error while sending the email')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mb-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm">
      <div className="flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 mt-0.5 text-red-600 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-red-900">Why it didn&apos;t go through</p>
          <p className="text-red-900">{donation.failure_explanation}</p>
          {followup && (
            <p className="mt-2 flex items-center gap-1.5 text-gray-700">
              <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {followup}
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={sendHelpEmail} disabled={sending || !donation.email} className="btn-primary btn-sm gap-2">
              <Mail className="w-4 h-4" aria-hidden="true" />
              {sending ? 'Sending...' : donation.followup_status === 'sent' ? 'Send help email again' : 'Send help email'}
            </button>
            {donation.stripe_session_id && !timeline && (
              <button type="button" onClick={askStripe} disabled={loadingTimeline} className="btn-secondary btn-sm gap-2">
                <RefreshCw className={`w-4 h-4 ${loadingTimeline ? 'animate-spin' : ''}`} aria-hidden="true" />
                {loadingTimeline ? 'Asking Stripe...' : 'What happened exactly?'}
              </button>
            )}
          </div>

          {timeline && (
            <div className="mt-4 rounded border border-red-100 bg-white p-3">
              <p className="font-medium text-gray-900">{timeline.summary}</p>
              <ol className="mt-3 space-y-2">
                {timeline.steps.map((step, i) => (
                  <li key={i} className="flex gap-2">
                    <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${STEP_DOT[step.tone] || STEP_DOT.neutral}`} aria-hidden="true" />
                    <div className="min-w-0">
                      {step.at && <span className="block text-xs text-gray-500">{new Date(step.at).toLocaleString()}</span>}
                      <span className="text-gray-900">{step.label}</span>
                      {step.detail && <span className="block text-xs text-gray-600 break-words">{step.detail}</span>}
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-xs text-gray-400">Read live from Stripe.</p>
            </div>
          )}

          {!timeline && donation.failure_detail && (
            <>
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="mt-3 block text-xs font-medium text-red-700 hover:text-red-900 underline"
              >
                {open ? 'Hide Stripe details' : 'Show Stripe details'}
              </button>
              {open && (
                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-xs text-gray-700 bg-white/70 p-2 rounded border border-red-100">
                  {donation.failure_detail}
                </pre>
              )}
            </>
          )}
        </div>
      </div>
      {/* Portalled so it sits above the details modal, which defers to the top layer. */}
      {createPortal(<ConfirmationDialog />, document.body)}
    </div>
  )
}

const AdminDonations = () => {
  const [searchTerm, setSearchTerm] = useState('')
  const [frequencyFilter, setFrequencyFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'pending' | 'failed' | 'abandoned' | 'manual'>('all')
  const [sortField, setSortField] = useState<SortField>('donated_at')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [syncing, setSyncing] = useState(false)
  // Pagination — client-side over the already-filtered set so search, sort
  // and CSV export keep operating on every matching row, not just the
  // currently visible page.
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  // Manual donation modal
  const [showManualModal, setShowManualModal] = useState(false)
  const [manualForm, setManualForm] = useState({
    name: '',
    email: '',
    amount: '',
    payment_method: 'Cash',
    notes: '',
    donated_at: new Date().toISOString().slice(0, 10),
    fundraising_project_id: '',
  })
  const [manualProof, setManualProof] = useState<File | null>(null)
  const [submittingManual, setSubmittingManual] = useState(false)
  // Details modal
  const [detailsDonation, setDetailsDonation] = useState<Donation | null>(null)
  const [proofBlobUrl, setProofBlobUrl] = useState<string | null>(null)
  const [proofMimeType, setProofMimeType] = useState<string | null>(null)
  // Receipt action loading states (per donation)
  const [downloadingReceipt, setDownloadingReceipt] = useState(false)
  const [emailingReceipt, setEmailingReceipt] = useState(false)
  // Edit donation modal
  const [editDonation, setEditDonation] = useState<Donation | null>(null)
  const [editForm, setEditForm] = useState({
    name: '', email: '', amount: '', payment_method: '', notes: '', donated_at: '', fundraising_project_id: '',
  })
  const [savingEdit, setSavingEdit] = useState(false)
  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Donation | null>(null)
  const [deleting, setDeleting] = useState(false)

  const token = useAuthStore((state) => state.token)
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

  const queryClient = useQueryClient()
  const { showSuccess, showError } = useToast()

  // Load the proof file with auth when the details modal opens
  useEffect(() => {
    if (!detailsDonation || !detailsDonation.proof_filename) {
      setProofBlobUrl(null)
      setProofMimeType(null)
      return
    }
    let cancelled = false
    let blobUrl: string | null = null
    ;(async () => {
      try {
        const resp = await fetch(`${API_URL}/api/donations/${detailsDonation.id}/proof`, {
          headers: { 'Authorization': `Bearer ${token}` },
        })
        if (!resp.ok) return
        const blob = await resp.blob()
        blobUrl = URL.createObjectURL(blob)
        if (!cancelled) {
          setProofBlobUrl(blobUrl)
          setProofMimeType(blob.type)
        }
      } catch {
        /* ignore */
      }
    })()
    return () => {
      cancelled = true
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [detailsDonation, API_URL, token])

  const { data: donations, isLoading, isError, refetch } = useQuery(
    ['admin-donations'],
    () => donationsAPI.getAll()
  )

  const { data: stats } = useQuery('donation-stats', donationsAPI.getStats)
  // Every project, closed ones included: cash can arrive for a project after it closed.
  const { data: projects = [] } = useQuery<{ id: number; code?: string | null; title: string; status: string; is_active: boolean }[]>(
    'admin-donation-projects',
    async () => {
      const resp = await fetch(`${API_URL}/api/fundraising-projects/?include_inactive=true`)
      return resp.ok ? resp.json() : []
    },
    { staleTime: 60_000 },
  )
  // Shown as "P3 · title" (the project number the server sends): these are
  // donation appeals (fundraising projects in the API).
  const projectTitle = (id?: number | null) => {
    const p = id ? projects.find((x) => x.id === id) : undefined
    return p ? withCode(p.code, p.title) : undefined
  }
  const projectSelect = (value: string, onChange: (v: string) => void, id: string) => (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">Counts toward a donation appeal</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input-field">
        <option value="">None — where most needed</option>
        {projects.map((p) => (
          <option key={p.id} value={String(p.id)}>
            {withCode(p.code, p.title)}{!p.is_active || p.status === 'completed' ? ' (closed)' : p.status === 'upcoming' ? ' (upcoming)' : ''}
          </option>
        ))}
      </select>
      <p className="text-xs text-gray-500 mt-1">The amount is added to that appeal's raised total.</p>
    </div>
  )

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('desc')
    }
  }

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 ml-1 text-gray-400" />
    return sortDir === 'asc'
      ? <ArrowUp className="w-3 h-3 ml-1 text-primary-600" />
      : <ArrowDown className="w-3 h-3 ml-1 text-primary-600" />
  }

  const filteredDonations = useMemo(() => {
    if (!donations) return []

    return donations
      .filter((donation: Donation) => {
        const matchesSearch = !searchTerm ||
          donation.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          donation.email.toLowerCase().includes(searchTerm.toLowerCase())

        const freq = donation.frequency.toLowerCase()
        // "Recurring" covers monthly/annual gifts and monthly sponsorships alike.
        const matchesFrequency = !frequencyFilter ||
          (frequencyFilter === 'Recurring' ? freq.includes('recurring') || freq.startsWith('sponsorship')
            : freq.includes(frequencyFilter.toLowerCase()))

        const { status } = getStatusInfo(donation.frequency)
        const matchesStatus = statusFilter === 'all' || statusFilter === status

        return matchesSearch && matchesFrequency && matchesStatus
      })
      .sort((a: Donation, b: Donation) => {
        let cmp = 0
        switch (sortField) {
          case 'donated_at':
            cmp = new Date(a.donated_at).getTime() - new Date(b.donated_at).getTime()
            break
          case 'amount':
            cmp = a.amount - b.amount
            break
          case 'name':
            cmp = a.name.localeCompare(b.name)
            break
          case 'email':
            cmp = a.email.localeCompare(b.email)
            break
          case 'frequency':
            cmp = a.frequency.localeCompare(b.frequency)
            break
        }
        return sortDir === 'asc' ? cmp : -cmp
      })
  }, [donations, searchTerm, frequencyFilter, statusFilter, sortField, sortDir])

  // Snap back to page 1 whenever the underlying filter shrinks the result set
  // so the admin doesn't stare at an empty "page 7 of 3".
  useEffect(() => {
    setPage(1)
  }, [searchTerm, frequencyFilter, statusFilter, pageSize])

  const totalPages = Math.max(1, Math.ceil(filteredDonations.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pageStart = (currentPage - 1) * pageSize
  const pagedDonations = filteredDonations.slice(pageStart, pageStart + pageSize)
  const rangeFrom = filteredDonations.length === 0 ? 0 : pageStart + 1
  const rangeTo = Math.min(pageStart + pageSize, filteredDonations.length)

  const [importing, setImporting] = useState(false)
  const handleImportRecurring = async () => {
    setImporting(true)
    try {
      const r = await donationsAPI.syncRecurringPayments()
      const added = r.imported + r.sponsorship_payments
      showSuccess('Recurring payments imported', added === 0
        ? `Checked ${r.checked} Stripe payments: nothing was missing.`
        : `${added} missing payment${added === 1 ? '' : 's'} added (out of ${r.checked} checked).`)
      queryClient.invalidateQueries(['admin-donations'])
      queryClient.invalidateQueries('donation-stats')
    } catch (error: any) {
      showError('Import failed', error?.response?.data?.detail || 'Could not reach Stripe.')
    } finally {
      setImporting(false)
    }
  }

  const handleSyncStripeData = async () => {
    setSyncing(true)
    try {
      const result = await donationsAPI.syncStripeData()
      showSuccess('Sync Complete', `Successfully synced ${result.synced} records from Stripe`)
      queryClient.invalidateQueries(['admin-donations'])
      queryClient.invalidateQueries('donation-stats')
    } catch (error) {
      showError('Sync Failed', 'Failed to sync data from Stripe')
    } finally {
      setSyncing(false)
    }
  }

  const exportToCsv = () => {
    const csvContent = [
      ['ID', 'Name', 'Email', 'Amount', 'Frequency', 'Date', 'Why it failed'].join(','),
      ...filteredDonations.map((donation: Donation) => [
        donation.id,
        `"${donation.name}"`,
        donation.email,
        donation.amount,
        `"${donation.frequency}"`,
        new Date(donation.donated_at).toLocaleDateString(),
        `"${(donation.failure_explanation || '').replace(/"/g, '""')}"`,
      ].join(','))
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'donations.csv'
    a.click()
  }

  // --- Manual donation submission ---
  const submitManualDonation = async (e: React.FormEvent) => {
    e.preventDefault()
    const amount = parseFloat(manualForm.amount)
    if (!manualForm.name.trim()) {
      showError('Validation', 'Donor name is required')
      return
    }
    if (!manualForm.email.trim()) {
      showError('Validation', 'Email is required')
      return
    }
    if (isNaN(amount) || amount <= 0) {
      showError('Validation', 'Amount must be greater than zero')
      return
    }

    setSubmittingManual(true)
    try {
      const formData = new FormData()
      formData.append('name', manualForm.name.trim())
      formData.append('email', manualForm.email.trim())
      formData.append('amount', String(amount))
      formData.append('payment_method', manualForm.payment_method)
      if (manualForm.notes.trim()) formData.append('notes', manualForm.notes.trim())
      if (manualForm.donated_at) formData.append('donated_at', manualForm.donated_at)
      if (manualForm.fundraising_project_id) formData.append('fundraising_project_id', manualForm.fundraising_project_id)
      if (manualProof) formData.append('proof', manualProof)

      const response = await fetch(`${API_URL}/api/donations/manual`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData,
      })

      if (response.ok) {
        showSuccess('Success', 'Manual donation recorded')
        setShowManualModal(false)
        setManualForm({
          name: '', email: '', amount: '',
          payment_method: 'Cash', notes: '',
          donated_at: new Date().toISOString().slice(0, 10),
          fundraising_project_id: '',
        })
        setManualProof(null)
        queryClient.invalidateQueries(['admin-donations'])
        queryClient.invalidateQueries('donation-stats')
      } else {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to create donation' }))
        showError('Error', errorData.detail || 'Failed to create donation')
      }
    } catch (err) {
      showError('Error', 'Network error while creating donation')
    } finally {
      setSubmittingManual(false)
    }
  }

  // --- Receipt actions ---

  const downloadReceipt = async (donation: Donation) => {
    setDownloadingReceipt(true)
    try {
      const resp = await fetch(`${API_URL}/api/donations/${donation.id}/receipt`, {
        headers: { 'Authorization': `Bearer ${token}` },
      })
      if (!resp.ok) {
        const errorData = await resp.json().catch(() => ({ detail: 'Failed to download receipt' }))
        showError('Error', errorData.detail || 'Failed to download receipt')
        return
      }
      const blob = await resp.blob()
      const url = URL.createObjectURL(blob)
      const safeName = (donation.name || 'donor').replace(/\s+/g, '_')
      const dateStr = new Date(donation.donated_at).toISOString().slice(0, 10).replace(/-/g, '')
      const a = document.createElement('a')
      a.href = url
      a.download = `ZDF_Donation_Receipt_${safeName}_${dateStr}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      showSuccess('Success', 'Receipt downloaded')
    } catch {
      showError('Error', 'Network error while downloading receipt')
    } finally {
      setDownloadingReceipt(false)
    }
  }

  const emailReceipt = async (donation: Donation) => {
    setEmailingReceipt(true)
    try {
      const resp = await fetch(`${API_URL}/api/donations/${donation.id}/email-receipt`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
      })
      const data = await resp.json().catch(() => ({} as any))
      if (resp.ok) {
        showSuccess('Success', data.message || `Receipt emailed to ${donation.email}`)
      } else {
        showError('Error', data.detail || 'Failed to send receipt')
      }
    } catch {
      showError('Error', 'Network error while sending receipt')
    } finally {
      setEmailingReceipt(false)
    }
  }

  // --- Edit / Delete actions ---

  const openEditModal = (donation: Donation) => {
    setEditDonation(donation)
    setEditForm({
      name: donation.name || '',
      email: donation.email || '',
      amount: String(donation.amount ?? ''),
      payment_method: donation.payment_method || '',
      notes: donation.notes || '',
      donated_at: donation.donated_at ? new Date(donation.donated_at).toISOString().slice(0, 10) : '',
      fundraising_project_id: donation.fundraising_project_id ? String(donation.fundraising_project_id) : '',
    })
  }

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editDonation) return
    const amount = parseFloat(editForm.amount)
    if (isNaN(amount) || amount <= 0) {
      showError('Validation', 'Amount must be greater than zero')
      return
    }
    setSavingEdit(true)
    try {
      const body: Record<string, any> = {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        amount,
        notes: editForm.notes.trim() || null,
      }
      // Only send payment_method/date if present (avoid wiping Stripe metadata)
      if (editForm.payment_method) body.payment_method = editForm.payment_method
      if (editForm.donated_at) body.donated_at = new Date(editForm.donated_at).toISOString()
      // Sent every time: choosing "None" must be able to unlink a donation.
      body.fundraising_project_id = editForm.fundraising_project_id ? Number(editForm.fundraising_project_id) : null

      const response = await fetch(`${API_URL}/api/donations/${editDonation.id}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })
      if (response.ok) {
        showSuccess('Success', 'Donation updated')
        setEditDonation(null)
        queryClient.invalidateQueries(['admin-donations'])
        queryClient.invalidateQueries('donation-stats')
      } else {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to update donation' }))
        showError('Error', errorData.detail || 'Failed to update donation')
      }
    } catch {
      showError('Error', 'Network error while updating donation')
    } finally {
      setSavingEdit(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const response = await fetch(`${API_URL}/api/donations/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      })
      if (response.ok) {
        showSuccess('Success', 'Donation deleted')
        setDeleteTarget(null)
        setDetailsDonation(null)
        queryClient.invalidateQueries(['admin-donations'])
        queryClient.invalidateQueries('donation-stats')
      } else {
        const errorData = await response.json().catch(() => ({ detail: 'Failed to delete donation' }))
        showError('Error', errorData.detail || 'Failed to delete donation')
      }
    } catch {
      showError('Error', 'Network error while deleting donation')
    } finally {
      setDeleting(false)
    }
  }

  const STATUS_LABEL: Record<string, string> = {
    confirmed: 'Confirmed', manual: 'Manual', pending: 'Pending', failed: 'Failed', abandoned: 'Abandoned',
  }
  const STATUS_TONE: Record<string, StatusTone> = {
    confirmed: 'success', manual: 'accent', pending: 'warning', failed: 'danger', abandoned: 'neutral',
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Donations"
        icon={Heart}
        badge={
          <span className="badge-neutral">
            {filteredDonations.length} {filteredDonations.length === 1 ? 'record' : 'records'}
          </span>
        }
        description={stats
          ? `$${(stats.total_donations || 0).toLocaleString()} from ${stats.total_donors || 0} donor${stats.total_donors === 1 ? '' : 's'}.`
          : undefined}
        actions={
          <>
            <button onClick={() => setShowManualModal(true)} className="btn-primary gap-2">
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Manual Donation
            </button>
            <button onClick={exportToCsv} className="btn-secondary gap-2">
              <Download className="w-4 h-4" aria-hidden="true" />
              Export CSV
            </button>
            <button onClick={handleImportRecurring} disabled={importing} className="btn-secondary gap-2"
              title="Adds the monthly and annual charges Stripe has made that are missing here. Safe to run again.">
              <RefreshCw className={`w-4 h-4 ${importing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {importing ? 'Importing…' : 'Import recurring payments'}
            </button>
            {window.location.hostname === 'localhost' && (
              <button onClick={handleSyncStripeData} disabled={syncing} className="btn-secondary gap-2">
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                {syncing ? 'Syncing...' : 'Sync Stripe'}
              </button>
            )}
          </>
        }
      />

      <FilterBar search={searchTerm} onSearchChange={setSearchTerm} placeholder="Search by name or email...">
        <select
          value={frequencyFilter}
          onChange={(e) => setFrequencyFilter(e.target.value)}
          className="input-field sm:w-44"
          aria-label="Type"
        >
          <option value="">All Types</option>
          <option value="One-Time">One-Time</option>
          <option value="Recurring">Recurring (monthly / annual)</option>
          <option value="Sponsorship">Sponsorships</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="input-field sm:w-44"
          aria-label="Status"
        >
          <option value="all">All Statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="manual">Manual</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
          <option value="abandoned">Abandoned</option>
        </select>
      </FilterBar>

      {/* Donations Table */}
      {isLoading ? (
        <LoadingBlock />
      ) : isError ? (
        <ErrorState message="Could not load donations." onRetry={() => refetch()} />
      ) : filteredDonations.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="No donations found"
          body={searchTerm || frequencyFilter || statusFilter !== 'all' ? 'No donations match your current filters.' : undefined}
        />
      ) : (
      <div className="bg-white rounded-lg border border-gray-200">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th
                  className="px-3 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                  onClick={() => toggleSort('name')}
                >
                  <div className="flex items-center">
                    Donor <SortIcon field="name" />
                  </div>
                </th>
                <th
                  className="px-3 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                  onClick={() => toggleSort('amount')}
                >
                  <div className="flex items-center">
                    Amount <SortIcon field="amount" />
                  </div>
                </th>
                <th className="px-3 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Status
                </th>
                <th
                  className="px-3 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100 hidden md:table-cell"
                  onClick={() => toggleSort('frequency')}
                >
                  <div className="flex items-center">
                    Type <SortIcon field="frequency" />
                  </div>
                </th>
                <th
                  className="px-3 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                  onClick={() => toggleSort('donated_at')}
                >
                  <div className="flex items-center">
                    Date <SortIcon field="donated_at" />
                  </div>
                </th>
                <th className="px-3 sm:px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {pagedDonations.map((donation: Donation) => {
                const { status, label } = getStatusInfo(donation.frequency)
                const isValid = status === 'confirmed' || status === 'manual'
                return (
                  <tr key={donation.id} className={`hover:bg-gray-50 ${!isValid ? 'opacity-70' : ''}`}>
                    <td className="px-3 sm:px-6 py-4">
                      <div className="text-xs sm:text-sm font-medium text-gray-900 break-words">
                        {donation.name}
                      </div>
                      <div className="text-xs sm:text-sm text-gray-500 break-words">
                        {donation.email}
                      </div>
                    </td>
                    <td className="px-3 sm:px-6 py-4 whitespace-nowrap">
                      <div className={`text-xs sm:text-sm font-medium ${isValid ? 'text-green-700' : 'text-gray-500 line-through'}`}>
                        ${donation.amount.toLocaleString()}
                      </div>
                    </td>
                    <td className="px-3 sm:px-6 py-4 max-w-[16rem]">
                      <StatusBadge tone={STATUS_TONE[status] || 'neutral'}>{STATUS_LABEL[status] || status}</StatusBadge>
                      {donation.failure_explanation && (
                        <span
                          className="block mt-1 text-xs text-gray-500 truncate"
                          title={donation.failure_explanation}
                        >
                          {donation.failure_explanation}
                        </span>
                      )}
                    </td>
                    <td className="px-3 sm:px-6 py-4 text-xs sm:text-sm text-gray-700 hidden md:table-cell">
                      <span className="whitespace-nowrap">{label}</span>
                      {donation.payment_method && (
                        <span className="block text-xs text-gray-500">
                          via {donation.payment_method}
                        </span>
                      )}
                      {projectTitle(donation.fundraising_project_id) && (
                        <span className="block text-xs text-primary-700">
                          → {projectTitle(donation.fundraising_project_id)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 sm:px-6 py-4 whitespace-nowrap text-xs sm:text-sm text-gray-500">
                      {new Date(donation.donated_at).toLocaleDateString()}
                    </td>
                    <td className="px-3 sm:px-6 py-4 whitespace-nowrap text-right text-xs sm:text-sm">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setDetailsDonation(donation)}
                          className="p-1.5 rounded text-primary-600 hover:text-primary-800 hover:bg-primary-50"
                          title="View details"
                          aria-label="View details"
                        >
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          onClick={() => openEditModal(donation)}
                          className="p-1.5 rounded text-primary-600 hover:text-primary-800 hover:bg-primary-50"
                          title="Edit donation"
                          aria-label="Edit donation"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(donation)}
                          className="p-1.5 rounded text-red-600 hover:text-red-800 hover:bg-red-50"
                          title="Delete donation"
                          aria-label="Delete donation"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination controls */}
        {filteredDonations.length > 0 && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-3 sm:px-6 py-3 border-t border-gray-200 bg-gray-50 rounded-b-lg">
            <div className="flex items-center gap-3 text-sm text-gray-600">
              <span>
                Showing <span className="font-semibold text-gray-900">{rangeFrom}</span>
                {' – '}
                <span className="font-semibold text-gray-900">{rangeTo}</span>
                {' of '}
                <span className="font-semibold text-gray-900">{filteredDonations.length}</span>
              </span>
              <div className="hidden sm:flex items-center gap-2">
                <label htmlFor="page-size" className="text-gray-500">Per page:</label>
                <select
                  id="page-size"
                  value={pageSize}
                  onChange={(e) => setPageSize(parseInt(e.target.value, 10))}
                  className="border border-gray-300 rounded-md text-sm py-1 px-2 focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={200}>200</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage(1)}
                disabled={currentPage === 1}
                className="p-1.5 rounded-md text-gray-600 hover:bg-white hover:text-gray-900 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                title="First page"
                aria-label="First page"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded-md text-gray-600 hover:bg-white hover:text-gray-900 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                title="Previous page"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-sm text-gray-700 whitespace-nowrap">
                Page <span className="font-semibold text-gray-900">{currentPage}</span> of <span className="font-semibold text-gray-900">{totalPages}</span>
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="p-1.5 rounded-md text-gray-600 hover:bg-white hover:text-gray-900 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                title="Next page"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPage(totalPages)}
                disabled={currentPage >= totalPages}
                className="p-1.5 rounded-md text-gray-600 hover:bg-white hover:text-gray-900 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                title="Last page"
                aria-label="Last page"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Add Manual Donation Modal */}
      {showManualModal && (
        <Modal
          title="Add Manual Donation"
          onClose={() => setShowManualModal(false)}
          footer={
            <>
              <button type="button" onClick={() => setShowManualModal(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" form="manual-donation-form" disabled={submittingManual} className="btn-primary">
                {submittingManual ? 'Saving...' : 'Add Donation'}
              </button>
            </>
          }
        >
            <form id="manual-donation-form" onSubmit={submitManualDonation}>
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Donor name *</label>
                    <input
                      type="text"
                      required
                      value={manualForm.name}
                      onChange={(e) => setManualForm({ ...manualForm, name: e.target.value })}
                      className="input-field"
                      placeholder="Full name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={manualForm.email}
                      onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })}
                      className="input-field"
                      placeholder="donor@example.com"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Amount (USD) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={manualForm.amount}
                      onChange={(e) => setManualForm({ ...manualForm, amount: e.target.value })}
                      className="input-field"
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Payment method *</label>
                    <select
                      value={manualForm.payment_method}
                      onChange={(e) => setManualForm({ ...manualForm, payment_method: e.target.value })}
                      className="input-field"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Check">Check</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                {projectSelect(manualForm.fundraising_project_id,
                  (v) => setManualForm({ ...manualForm, fundraising_project_id: v }), 'manual-project')}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Donation date</label>
                  <input
                    type="date"
                    value={manualForm.donated_at}
                    onChange={(e) => setManualForm({ ...manualForm, donated_at: e.target.value })}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notes (optional)</label>
                  <textarea
                    rows={2}
                    value={manualForm.notes}
                    onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                    className="input-field"
                    placeholder="e.g. handed over at the office, check #1234"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Transaction proof (optional)
                  </label>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(e) => setManualProof(e.target.files?.[0] || null)}
                    className="block w-full text-sm text-gray-700 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:font-medium file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100"
                  />
                  {manualProof && (
                    <p className="text-xs text-gray-500 mt-1">
                      {manualProof.name} ({Math.round(manualProof.size / 1024)} KB)
                    </p>
                  )}
                  <p className="text-xs text-gray-500 mt-1">
                    Image or PDF, max 10 MB. Optional — used for checks, receipts, etc.
                  </p>
                </div>
              </div>
            </form>
        </Modal>
      )}

      {/* Donation Details Modal */}
      {detailsDonation && (
        <Modal title="Donation Details" onClose={() => setDetailsDonation(null)} size="lg" closeOnOverlayClick>
            <div>

              {detailsDonation.failure_explanation && (
                <FailureDetails
                  key={detailsDonation.id}
                  donation={detailsDonation}
                  onUpdated={(d) => {
                    setDetailsDonation(d)
                    queryClient.invalidateQueries(['admin-donations'])
                  }}
                />
              )}

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-gray-500">Donor</dt>
                  <dd className="font-medium text-gray-900">{detailsDonation.name}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Email</dt>
                  <dd className="font-medium text-gray-900 break-all">{detailsDonation.email}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Amount</dt>
                  <dd className="font-semibold text-green-700">${detailsDonation.amount.toLocaleString()}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Type</dt>
                  <dd className="font-medium text-gray-900">{detailsDonation.frequency}</dd>
                </div>
                <div>
                  <dt className="text-gray-500">Date</dt>
                  <dd className="font-medium text-gray-900">{new Date(detailsDonation.donated_at).toLocaleString()}</dd>
                </div>
                {detailsDonation.payment_method && (
                  <div>
                    <dt className="text-gray-500">Payment method</dt>
                    <dd className="font-medium text-gray-900">{detailsDonation.payment_method}</dd>
                  </div>
                )}
                {detailsDonation.stripe_session_id && (
                  <div className="sm:col-span-2">
                    <dt className="text-gray-500">Stripe session ID</dt>
                    <dd className="font-mono text-xs text-gray-700 break-all">{detailsDonation.stripe_session_id}</dd>
                  </div>
                )}
                {detailsDonation.notes && (
                  <div className="sm:col-span-2">
                    <dt className="text-gray-500">Notes</dt>
                    <dd className="text-gray-900 bg-gray-50 p-3 rounded border border-gray-200 whitespace-pre-wrap">
                      {detailsDonation.notes}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Receipt actions — only for valid donations */}
              {(() => {
                const f = (detailsDonation.frequency || '').toLowerCase()
                const isEligible = !f.startsWith('failed') && !f.startsWith('abandoned') && !f.startsWith('pending') && detailsDonation.amount > 0
                if (!isEligible) {
                  return (
                    <div className="mt-6 pt-6 border-t border-gray-200">
                      <p className="text-sm text-gray-500">
                        Receipts are only available for successfully completed donations.
                      </p>
                    </div>
                  )
                }
                return (
                  <div className="mt-6 pt-6 border-t border-gray-200">
                    <h4 className="text-sm font-semibold text-gray-900 mb-3">Donation receipt</h4>
                    <div className="flex flex-wrap gap-3">
                      <button
                        onClick={() => downloadReceipt(detailsDonation)}
                        disabled={downloadingReceipt}
                        className="btn-primary btn-sm gap-2"
                      >
                        <FileDown className="w-4 h-4" aria-hidden="true" />
                        {downloadingReceipt ? 'Downloading...' : 'Download PDF'}
                      </button>
                      <button
                        onClick={() => emailReceipt(detailsDonation)}
                        disabled={emailingReceipt}
                        className="btn-secondary btn-sm gap-2"
                      >
                        <Mail className="w-4 h-4" aria-hidden="true" />
                        {emailingReceipt ? 'Sending...' : `Email receipt to ${detailsDonation.email}`}
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-2">
                      The receipt is generated on the fly with the official ZDF template (signed by the Chairperson).
                    </p>
                  </div>
                )
              })()}

              {detailsDonation.proof_filename && (
                <div className="mt-6 pt-6 border-t border-gray-200">
                  <h4 className="text-sm font-semibold text-gray-900 mb-3 flex items-center">
                    <FileText className="w-4 h-4 mr-2 text-primary-600" aria-hidden="true" />
                    Transaction proof
                  </h4>
                  {!proofBlobUrl ? (
                    <div className="text-sm text-gray-500">Loading proof...</div>
                  ) : proofMimeType === 'application/pdf' ? (
                    <a
                      href={proofBlobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary btn-sm gap-2"
                    >
                      <FileText className="w-4 h-4" aria-hidden="true" />
                      Open PDF in new tab
                    </a>
                  ) : (
                    <img
                      src={proofBlobUrl}
                      alt="Transaction proof"
                      className="max-w-full h-auto rounded-lg border border-gray-200"
                    />
                  )}
                </div>
              )}
            </div>
        </Modal>
      )}

      {/* Edit Donation Modal */}
      {editDonation && (
        <Modal
          title="Edit Donation"
          onClose={() => setEditDonation(null)}
          footer={
            <>
              <button type="button" onClick={() => setEditDonation(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" form="edit-donation-form" disabled={savingEdit} className="btn-primary">
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </>
          }
        >
            <form id="edit-donation-form" onSubmit={submitEdit}>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Donor name</label>
                    <input
                      type="text"
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Amount (USD)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={editForm.amount}
                      onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Donation date</label>
                    <input
                      type="date"
                      value={editForm.donated_at}
                      onChange={(e) => setEditForm({ ...editForm, donated_at: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>

                {/* Only show payment method for manual donations */}
                {editDonation.payment_method && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Payment method</label>
                    <select
                      value={editForm.payment_method}
                      onChange={(e) => setEditForm({ ...editForm, payment_method: e.target.value })}
                      className="input-field"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Check">Check</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                )}

                {projectSelect(editForm.fundraising_project_id,
                  (v) => setEditForm({ ...editForm, fundraising_project_id: v }), 'edit-project')}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
            </form>
        </Modal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <Modal
          title="Delete Donation"
          onClose={() => setDeleteTarget(null)}
          size="sm"
          footer={
            <>
              <button onClick={() => setDeleteTarget(null)} className="btn-secondary">
                Cancel
              </button>
              <button onClick={confirmDelete} disabled={deleting} className="btn-danger gap-2">
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                {deleting ? 'Deleting...' : 'Delete Donation'}
              </button>
            </>
          }
        >
            <p className="flex items-center gap-2 text-sm text-red-700 mb-4">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              This action cannot be undone.
            </p>
            <div className="bg-gray-50 rounded-lg p-4 text-sm">
              <p className="text-gray-700">
                You are about to permanently delete the donation from{' '}
                <strong>{deleteTarget.name}</strong> ({deleteTarget.email}) of{' '}
                <strong>${deleteTarget.amount.toLocaleString()}</strong>.
              </p>
              {deleteTarget.proof_filename && (
                <p className="text-gray-500 mt-2 text-xs">
                  The attached proof file will also be removed from storage.
                </p>
              )}
            </div>
        </Modal>
      )}
    </div>
  )
}

export default AdminDonations
