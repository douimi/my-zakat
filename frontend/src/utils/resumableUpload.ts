/**
 * Resumable uploads into a project's Google Drive folder, for field teams on
 * weak and intermittent connections (backend/drive_uploads.py).
 *
 * A file goes in chunks. A chunk that fails is sent again; nothing already
 * acknowledged is ever re-sent. The chunk size adapts: it starts at 1 MiB,
 * doubles while chunks go through quickly and halves when one is slow or fails,
 * between the server's bounds, always a whole number of 256 KiB granules (Drive's
 * rule for every chunk but the last).
 *
 * It never gives up on its own while the page is open: it waits for the
 * connection to come back (`navigator.onLine`), backs off up to a minute between
 * attempts, and asks the server where to resume before sending again.
 *
 * It survives a reload or a closed tab: the upload's id and secret are kept in
 * localStorage under the file's name, size and date. When the team selects the
 * same file again, the upload continues from what the server already holds.
 *
 * Creating an upload needs the portal sign-in; its chunks need only the upload's
 * own secret, because a sign-in lasts 30 minutes and a video on a bad link takes
 * hours. Callers therefore open every file's upload first (openAll) and send the
 * chunks afterwards.
 */
import axios from 'axios'
import { portalApi } from './proposalPortalApi'
import api from './api'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
const uploadsApi = axios.create({ baseURL: API_BASE_URL, timeout: 180_000 })

export interface UploadMode {
  mode: 'drive' | 'legacy'
  chunk_bytes?: number
  min_chunk_bytes?: number
  max_chunk_bytes?: number
  granule_bytes?: number
}

export interface UploadAttachment {
  id: number
  filename: string
  content_type: string
  kind: 'image' | 'video' | 'document'
  size_bytes: number
}

export interface UploadState {
  upload_id: string
  status: 'open' | 'complete' | 'rejected' | 'failed'
  bytes_received: number
  size_bytes: number
  error?: string | null
  attachment?: UploadAttachment
}

/** Where the upload of one file stands, for its progress bar. */
export interface FileProgress {
  sent: number
  total: number
  /** sending; waiting for the connection; retrying after an error. */
  phase: 'sending' | 'offline' | 'retrying'
}

/** The server refused the file itself (not a photo, video or PDF). */
export class UploadRefused extends Error {}

/** The network calls, injectable for tests. */
export interface Transport {
  /** Keeps uploads of the same file for different purposes apart on this device. */
  scope?: string
  open(proposalId: number, file: File): Promise<UploadState & { upload_secret: string }>
  status(uploadId: string, secret: string): Promise<UploadState>
  put(uploadId: string, secret: string, chunk: Blob, start: number, total: number): Promise<UploadState>
}

/** An HTTP error carrying the server's JSON, so callers can read the offset. */
export class UploadHttpError extends Error {
  constructor(public status: number | undefined, public body: any) {
    super(typeof body?.detail === 'string' ? body.detail : `HTTP ${status ?? 'network error'}`)
  }
}

const wrap = async <T>(call: Promise<{ data: T }>): Promise<T> => {
  try {
    return (await call).data
  } catch (err: any) {
    throw new UploadHttpError(err?.response?.status, err?.response?.data)
  }
}

export const httpTransport: Transport = {
  open: (proposalId, file) => wrap(portalApi.post(
    `/api/project-proposals/portal/${proposalId}/report/uploads`,
    { filename: file.name, size_bytes: file.size, content_type: file.type || null })),
  status: (uploadId, secret) => wrap(uploadsApi.get(
    `/api/drive-uploads/${uploadId}`, { headers: { 'X-Upload-Secret': secret } })),
  put: (uploadId, secret, chunk, start, total) => wrap(uploadsApi.put(
    `/api/drive-uploads/${uploadId}`, chunk, {
      headers: {
        'X-Upload-Secret': secret,
        'Content-Range': `bytes ${start}-${start + chunk.size - 1}/${total}`,
        'Content-Type': 'application/octet-stream',
      },
    })),
}

/** Photos and videos from a portal team, for the project's page. */
export const portalMediaTransport: Transport = {
  ...httpTransport,
  scope: 'media',
  open: (proposalId, file) => wrap(portalApi.post(
    `/api/project-proposals/portal/${proposalId}/media/uploads`,
    { filename: file.name, size_bytes: file.size, content_type: file.type || null })),
}

/** Photos and videos from a staff account (field staff), optionally under a project. */
export const staffMediaTransport = (projectId: string | number | null): Transport => ({
  ...httpTransport,
  scope: `staff-${projectId ?? 'none'}`,
  open: (_ignored, file) => wrap(api.post('/api/media-library/uploads', {
    filename: file.name, size_bytes: file.size, content_type: file.type || null, project_id: projectId,
  })),
})

let modePromise: Promise<UploadMode> | null = null

/** Which uploader to use; asked once per page. Falls back to the old one. */
export const fetchUploadMode = (): Promise<UploadMode> => {
  if (!modePromise) {
    modePromise = uploadsApi.get('/api/drive-uploads/mode')
      .then(({ data }) => data as UploadMode)
      .catch(() => ({ mode: 'legacy' as const }))
  }
  return modePromise
}

export const resetUploadModeForTests = () => { modePromise = null }

// ── Remembering uploads across reloads ────────────────────────────────

interface Remembered { uploadId: string; secret: string }

const keyFor = (proposalId: number, file: File, scope = '') =>
  `myzakat:upload:${scope ? scope + ':' : ''}${proposalId}:${file.name}:${file.size}:${file.lastModified}`

const remember = (proposalId: number, file: File, value: Remembered, scope?: string) => {
  try { localStorage.setItem(keyFor(proposalId, file, scope), JSON.stringify(value)) } catch { /* storage full or private mode */ }
}
const recall = (proposalId: number, file: File, scope?: string): Remembered | null => {
  try {
    const raw = localStorage.getItem(keyFor(proposalId, file, scope))
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}
const forget = (proposalId: number, file: File, scope?: string) => {
  try { localStorage.removeItem(keyFor(proposalId, file, scope)) } catch { /* nothing to do */ }
}

// ── Waiting ───────────────────────────────────────────────────────────

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
  const timer = setTimeout(resolve, ms)
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')) }, { once: true })
})

const waitForOnline = (signal?: AbortSignal) => new Promise<void>((resolve) => {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return resolve()
  const done = () => { window.removeEventListener('online', done); resolve() }
  window.addEventListener('online', done)
  signal?.addEventListener('abort', done, { once: true })
})

// ── One file ──────────────────────────────────────────────────────────

export interface OpenedUpload { file: File; uploadId: string; secret: string }

/**
 * Register a file with the server, or pick up the upload already registered
 * for it on this device. Needs the portal sign-in; call it for every file
 * before sending any chunk.
 */
export const openUpload = async (
  proposalId: number, file: File, transport: Transport = httpTransport,
): Promise<OpenedUpload> => {
  const scope = transport.scope
  const known = recall(proposalId, file, scope)
  if (known) {
    try {
      const state = await transport.status(known.uploadId, known.secret)
      if (state.status === 'open' || state.status === 'complete') {
        return { file, uploadId: known.uploadId, secret: known.secret }
      }
    } catch (err) {
      // 404: the upload is gone. Anything else: we cannot tell now, so start
      // afresh rather than block the team on a status check.
      void err
    }
    forget(proposalId, file, scope)
  }
  const created = await transport.open(proposalId, file)
  remember(proposalId, file, { uploadId: created.upload_id, secret: created.upload_secret }, scope)
  return { file, uploadId: created.upload_id, secret: created.upload_secret }
}

const roundToGranule = (bytes: number, granule: number) => Math.max(granule, Math.floor(bytes / granule) * granule)

/**
 * Send one opened file to the end. Resolves with the stored attachment;
 * rejects with UploadRefused when the server refuses the file itself, or
 * with an AbortError when `signal` is aborted. Network trouble never rejects.
 */
export const sendFile = async (
  proposalId: number,
  opened: OpenedUpload,
  mode: UploadMode,
  onProgress: (progress: FileProgress) => void = () => {},
  options: { transport?: Transport; signal?: AbortSignal; maxBackoffMs?: number } = {},
): Promise<UploadAttachment> => {
  const transport = options.transport ?? httpTransport
  const scope = transport.scope
  const { file, uploadId, secret } = opened
  const granule = mode.granule_bytes || 256 * 1024
  const minChunk = mode.min_chunk_bytes || granule
  const maxChunk = mode.max_chunk_bytes || 32 * granule
  let chunkBytes = roundToGranule(mode.chunk_bytes || 4 * granule, granule)
  const maxBackoff = options.maxBackoffMs ?? 60_000
  let backoff = Math.min(1000, maxBackoff)
  let offset = 0
  let needStatus = true

  const finish = (state: UploadState): UploadAttachment => {
    forget(proposalId, file, scope)
    onProgress({ sent: file.size, total: file.size, phase: 'sending' })
    return state.attachment as UploadAttachment
  }

  const settle = (state: UploadState): UploadAttachment | null => {
    if (state.status === 'complete') return finish(state)
    if (state.status === 'rejected') { forget(proposalId, file, scope); throw new UploadRefused(state.error || 'This file was refused.') }
    if (state.status === 'failed') { forget(proposalId, file, scope); throw new UploadHttpError(410, state) }
    offset = state.bytes_received
    onProgress({ sent: offset, total: file.size, phase: 'sending' })
    return null
  }

  for (;;) {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      if (needStatus) {
        const done = settle(await transport.status(uploadId, secret))
        if (done) return done
        needStatus = false
      }
      const chunk = file.slice(offset, Math.min(offset + chunkBytes, file.size))
      const started = Date.now()
      const done = settle(await transport.put(uploadId, secret, chunk, offset, file.size))
      if (done) return done
      backoff = Math.min(1000, maxBackoff)
      const seconds = (Date.now() - started) / 1000
      if (seconds < 4 && chunkBytes < maxChunk) chunkBytes = Math.min(maxChunk, chunkBytes * 2)
      else if (seconds > 30 && chunkBytes > minChunk) chunkBytes = roundToGranule(chunkBytes / 2, granule)
    } catch (err) {
      if (err instanceof UploadRefused) throw err
      if ((err as DOMException)?.name === 'AbortError') throw err
      const http = err as UploadHttpError
      if (http.status === 400 && http.body?.status === 'rejected') {
        forget(proposalId, file, scope)
        throw new UploadRefused(http.message)
      }
      if (http.status === 409 && http.body?.status === 'open') {
        offset = http.body.bytes_received      // the server said where to resume
        continue
      }
      if (http.status === 409 && http.body?.status === 'complete') return finish(http.body)
      if (http.status === 404 || http.status === 410) {
        forget(proposalId, file, scope)
        throw http                              // the caller opens a new upload
      }
      if (http.status === 400) throw http       // a request the server will never accept
      // Network failure, timeout or a server hiccup: wait, then ask where we are.
      chunkBytes = roundToGranule(Math.max(minChunk, chunkBytes / 2), granule)
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      onProgress({ sent: offset, total: file.size, phase: offline ? 'offline' : 'retrying' })
      if (offline) await waitForOnline(options.signal)
      else await sleep(backoff, options.signal)
      backoff = Math.min(maxBackoff, backoff * 2)
      needStatus = true
    }
  }
}

/**
 * Open every file, then send them one after another.
 *
 * Opening first matters: it is the only step that needs the portal sign-in,
 * which may lapse while a long video is still going. A file whose upload was
 * lost (session expired, 410) is opened afresh once and sent again.
 */
export const uploadFiles = async (
  proposalId: number,
  files: File[],
  mode: UploadMode,
  onFile: (index: number, progress: FileProgress | { done: UploadAttachment } | { refused: string }) => void,
  options: { transport?: Transport; signal?: AbortSignal; maxBackoffMs?: number } = {},
): Promise<{ stored: UploadAttachment[]; refused: number }> => {
  const transport = options.transport ?? httpTransport
  const opened: OpenedUpload[] = []
  for (const file of files) opened.push(await openUpload(proposalId, file, transport))

  const stored: UploadAttachment[] = []
  let refused = 0
  for (let i = 0; i < opened.length; i++) {
    let attempt = opened[i]
    for (let tries = 0; ; tries++) {
      try {
        const attachment = await sendFile(proposalId, attempt, mode, (p) => onFile(i, p), options)
        stored.push(attachment)
        onFile(i, { done: attachment })
        break
      } catch (err) {
        if (err instanceof UploadRefused) { refused++; onFile(i, { refused: err.message }); break }
        const status = (err as UploadHttpError)?.status
        if ((status === 404 || status === 410) && tries === 0) {
          attempt = await openUpload(proposalId, attempt.file, transport)
          continue
        }
        throw err
      }
    }
  }
  return { stored, refused }
}

// ── Helpers for field uploads ─────────────────────────────────────────

/**
 * A smaller copy of a photo, for a slow connection: at most `maxSide` pixels
 * on its longest side, JPEG. A 6 MB phone photo usually becomes well under
 * 1 MB, which is the difference between minutes and seconds in Gaza. Returns
 * the file unchanged when it is not a photo, is already small, or the browser
 * cannot do it. The copy keeps the file's name and date, so choosing the same
 * photo again after a reload resumes the same upload.
 */
export const shrinkPhoto = async (file: File, maxSide = 2560, quality = 0.85): Promise<File> => {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1_500_000) return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close?.()
    const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob || blob.size >= file.size) return file
    const name = file.name.replace(/\.(png|webp|jpe?g)$/i, '') + '.jpg'
    return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file
  }
}

/**
 * Keep the phone's screen on while files are sent: a locked screen pauses the
 * upload. Returns a release function; a no-op where the browser lacks it.
 */
export const keepScreenOn = async (): Promise<() => void> => {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const lock = await nav.wakeLock?.request('screen')
    return () => { void lock?.release().catch(() => {}) }
  } catch {
    return () => {}
  }
}
