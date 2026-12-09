/**
 * "Photos and videos from the field" on the submitter portal.
 *
 * Built for a team in Gaza on a weak, intermittent connection, with a phone:
 *  - one big button; sending starts as soon as files are chosen;
 *  - photos are made smaller on the phone first (switch it off for full size),
 *    which turns minutes into seconds;
 *  - each file has its own bar and says plainly what is happening: sending,
 *    no connection (it carries on by itself), sent, or refused and why;
 *  - the upload resumes after a cut, and after a reload when the same files
 *    are chosen again (utils/resumableUpload.ts); the screen is kept on while
 *    sending, because a locked phone pauses it;
 *  - below, what was already sent and where each file stands: being prepared,
 *    in review, on the project's page, or not published (with the reason).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle, Camera, CheckCircle2, ChevronDown, Clock, Film, Image as ImageIcon, Loader2, WifiOff,
} from 'lucide-react'
import { fetchSentMedia, type SentMedia } from '../../utils/proposalPortalApi'
import {
  fetchUploadMode, keepScreenOn, portalMediaTransport, shrinkPhoto, uploadFiles,
  type FileProgress, type UploadMode,
} from '../../utils/resumableUpload'
import { defineMessages, useT } from '../../i18n'
import { formatBytes } from './ReportForm'

const M = defineMessages({
  title: { en: 'Photos and videos from the field', ar: 'صور ومقاطع فيديو من الميدان' },
  lead: {
    en: 'Send them as the work happens. We choose which ones appear on the project page.',
    ar: 'أرسلها أثناء سير العمل. نحن نختار ما يظهر منها على صفحة المشروع.',
  },
  choose: { en: 'Choose photos or videos', ar: 'اختر صورًا أو مقاطع فيديو' },
  shrink: {
    en: 'Make photos smaller for faster sending (recommended)',
    ar: 'تصغير الصور لإرسال أسرع (يُنصح به)',
  },
  keepOpen: {
    en: 'Keep this page open. If the connection drops, sending carries on by itself. If the page closes, choose the same files again: they continue where they stopped.',
    ar: 'أبقِ هذه الصفحة مفتوحة. إذا انقطع الاتصال يستأنف الإرسال وحده. وإذا أُغلقت الصفحة، اختر الملفات نفسها مرة أخرى وسيُستأنف إرسالها من حيث توقف.',
  },
  progressAll: { en: '{done} of {count} sent', ar: 'أُرسل {done} من {count}' },
  waiting: { en: 'Waiting', ar: 'في الانتظار' },
  preparing: { en: 'Preparing…', ar: 'جارٍ التحضير…' },
  offline: { en: 'No connection — will continue by itself', ar: 'لا يوجد اتصال — سيستأنف وحده' },
  retrying: { en: 'Connection problem — trying again…', ar: 'مشكلة في الاتصال — جارٍ إعادة المحاولة…' },
  sent: { en: 'Sent', ar: 'تم الإرسال' },
  refused: { en: 'Not accepted: only photos and videos.', ar: 'غير مقبول: الصور ومقاطع الفيديو فقط.' },
  failedToStart: {
    en: 'Could not start sending. Check your connection and choose the files again.',
    ar: 'تعذّر بدء الإرسال. تحقق من الاتصال واختر الملفات مرة أخرى.',
  },
  history: { en: 'Already sent ({count})', ar: 'ما أُرسل سابقًا ({count})' },
  st_processing: { en: 'Being prepared', ar: 'قيد التحضير' },
  st_in_review: { en: 'Waiting for review', ar: 'بانتظار المراجعة' },
  st_published: { en: 'On the project page', ar: 'على صفحة المشروع' },
  st_not_published: { en: 'Not published', ar: 'لم يُنشر' },
  st_failed: { en: 'Could not be prepared', ar: 'تعذّر تحضيره' },
  st_removed: { en: 'Removed', ar: 'حُذف' },
})

type Row = { file: File; state: FileProgress | 'waiting' | 'preparing' | 'done' | 'refused' }

const StatusIcon = ({ status }: { status: SentMedia['status'] }) =>
  status === 'published' ? <CheckCircle2 className="w-4 h-4 text-green-600" />
    : status === 'failed' || status === 'not_published' ? <AlertCircle className="w-4 h-4 text-red-600" />
      : <Clock className="w-4 h-4 text-gray-400" />

const FieldMediaUploader = ({ proposalId }: { proposalId: number }) => {
  const t = useT()
  const [mode, setMode] = useState<UploadMode | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(false)
  const [shrink, setShrink] = useState(true)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<SentMedia[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { void fetchUploadMode().then(setMode) }, [])

  const loadSent = useCallback(async () => {
    try { setSent((await fetchSentMedia(proposalId)).items) } catch { /* the list is secondary */ }
  }, [proposalId])
  useEffect(() => { if (mode?.mode === 'drive') void loadSent() }, [mode, loadSent])

  // Leaving mid-upload pauses it; the browser asks first.
  useEffect(() => {
    if (!busy) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  if (!mode || mode.mode !== 'drive') return null

  const setState = (i: number, state: Row['state']) =>
    setRows((prev) => prev.map((row, j) => (j === i ? { ...row, state } : row)))

  const start = async (picked: File[]) => {
    if (!picked.length) return
    setError('')
    setBusy(true)
    const release = await keepScreenOn()
    try {
      setRows(picked.map((file) => ({ file, state: 'preparing' })))
      const files: File[] = []
      for (const file of picked) files.push(shrink ? await shrinkPhoto(file) : file)
      setRows(files.map((file) => ({ file, state: 'waiting' })))
      await uploadFiles(proposalId, files, mode, (i, s) => {
        if ('done' in s) setState(i, 'done')
        else if ('refused' in s) setState(i, 'refused')
        else setState(i, s)
      }, { transport: portalMediaTransport })
    } catch {
      setError(t(M.failedToStart))
    } finally {
      release()
      setBusy(false)
      void loadSent()
    }
  }

  const done = rows.filter((r) => r.state === 'done').length

  return (
    <section className="pt-3 border-t border-gray-100 space-y-3" data-testid="field-media">
      <div>
        <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
          <Camera className="w-5 h-5 text-primary-600" aria-hidden="true" /> {t(M.title)}
        </h3>
        <p className="text-sm text-gray-600 mt-0.5">{t(M.lead)}</p>
      </div>

      <button type="button" disabled={busy} onClick={() => inputRef.current?.click()}
        className="w-full sm:w-auto px-6 py-4 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-300 text-white text-base font-semibold rounded-xl inline-flex items-center justify-center gap-2">
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
        {t(M.choose)}
      </button>
      <input ref={inputRef} type="file" multiple accept="image/*,video/*" className="hidden"
        data-testid="field-media-input"
        onChange={(e) => {
          // Copied out before the input is cleared.
          const picked = Array.from(e.target.files || [])
          e.target.value = ''
          void start(picked)
        }} />

      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" className="rounded w-4 h-4" checked={shrink} disabled={busy}
          onChange={(e) => setShrink(e.target.checked)} />
        {t(M.shrink)}
      </label>

      {rows.length > 0 && (
        <div className="space-y-2" role="status" aria-live="polite">
          <p className="text-sm font-semibold text-gray-800">{t(M.progressAll, { done, count: rows.length })}</p>
          {busy && <p className="text-xs text-gray-600">{t(M.keepOpen)}</p>}
          <ul className="space-y-2">
            {rows.map((row, i) => <UploadRow key={`${row.file.name}-${i}`} row={row} />)}
          </ul>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg p-3 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
        </p>
      )}

      {sent.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowHistory((v) => !v)}
            className="text-sm text-primary-700 font-medium inline-flex items-center gap-1" aria-expanded={showHistory}>
            {t(M.history, { count: sent.length })}
            <ChevronDown className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-180' : ''}`} />
          </button>
          {showHistory && (
            <ul className="mt-2 divide-y divide-gray-100 border border-gray-100 rounded-lg">
              {sent.map((item) => (
                <li key={item.id} className="px-3 py-2 text-sm flex items-start gap-2">
                  {item.kind === 'video' ? <Film className="w-4 h-4 text-gray-400 mt-0.5" /> : <ImageIcon className="w-4 h-4 text-gray-400 mt-0.5" />}
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-gray-800" title={item.filename}>{item.filename}</span>
                    {(item.note || item.error) && <span className="block text-xs text-red-700">{item.note || item.error}</span>}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-gray-600 shrink-0">
                    <StatusIcon status={item.status} /> {t(M[`st_${item.status}` as keyof typeof M])}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

const UploadRow = ({ row }: { row: Row }) => {
  const t = useT()
  const { file, state } = row
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (!file.type.startsWith('image/')) return
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const pct = typeof state === 'object' && file.size ? Math.min(100, Math.round((state.sent / file.size) * 100)) : 0
  const label = state === 'done' ? t(M.sent)
    : state === 'refused' ? t(M.refused)
      : state === 'waiting' ? t(M.waiting)
        : state === 'preparing' ? t(M.preparing)
          : state.phase === 'offline' ? t(M.offline)
            : state.phase === 'retrying' ? t(M.retrying)
              : `${pct}% · ${formatBytes(state.sent)} / ${formatBytes(file.size)}`

  return (
    <li className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-2">
      <div className="w-12 h-12 rounded-md bg-gray-100 overflow-hidden flex items-center justify-center shrink-0">
        {preview ? <img src={preview} alt="" className="w-full h-full object-cover" />
          : <Film className="w-5 h-5 text-gray-400" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-gray-800 truncate" title={file.name}>{file.name}</p>
        {typeof state === 'object' && (
          <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden my-1">
            <div className="h-full bg-primary-600 transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
        <p className={`text-xs ${state === 'done' ? 'text-green-700' : state === 'refused' ? 'text-red-700'
          : typeof state === 'object' && state.phase !== 'sending' ? 'text-amber-700' : 'text-gray-500'}`}>
          {typeof state === 'object' && state.phase === 'offline' && <WifiOff className="inline w-3 h-3 me-1" />}
          {state === 'done' && <CheckCircle2 className="inline w-3 h-3 me-1" />}
          {label}
        </p>
      </div>
    </li>
  )
}

export default FieldMediaUploader
