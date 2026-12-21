import { useEffect, useRef, useState } from 'react'
import { UploadCloud, CheckCircle2, AlertCircle, WifiOff } from 'lucide-react'
import { clsx } from 'clsx'
import { mediaLibraryApi, type ProjectFolder } from '../../utils/mediaLibraryApi'
import { folderIdOf } from '../../utils/mediaFolders'
import { DONATION_APPEALS, PARTNER_PROJECTS, folderLabel, isAppealFolder } from '../../utils/projectCodes'
import {
  fetchUploadMode, keepScreenOn, shrinkPhoto, staffMediaTransport, uploadFiles, type UploadMode,
} from '../../utils/resumableUpload'

interface UploadItem {
  name: string
  percent: number
  state: 'uploading' | 'done' | 'error'
  message?: string
  /** Resumable uploads only: waiting for the connection, or retrying. */
  trouble?: 'offline' | 'retrying'
}

interface MediaUploaderProps {
  onUploaded: () => void
  /** Project folders. When given, the uploader asks which project the files
   *  document — at upload, because asking later means it never gets asked. */
  projects?: ProjectFolder[]
  /** The folder the page has open (a folder id); new uploads go there unless changed. */
  projectId?: string | null
}

/**
 * Pull a readable message out of a FastAPI error body.
 *
 * The server uses three different `detail` shapes depending on the failure:
 *  - a plain string (413 size limit, 400 unsupported type — including the
 *    HEIC/AVIF hint built specifically so an iPhone user knows to change
 *    their camera format instead of guessing why the upload bounced)
 *  - { message, existing } on a 409 duplicate
 *  - { tags: [...] } on a 400 tag-validation failure
 * All three need to reach the UI verbatim rather than being swallowed by a
 * generic "upload failed".
 */
function errorMessage(error: unknown): string {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (detail && typeof detail === 'object') {
    if ('message' in detail) return String((detail as { message: unknown }).message)
    if ('tags' in detail && Array.isArray((detail as { tags: unknown[] }).tags)) {
      return (detail as { tags: string[] }).tags.join(' ')
    }
  }
  return 'Upload failed. Please try again.'
}

const MediaUploader = ({ onUploaded, projects, projectId = null }: MediaUploaderProps) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [items, setItems] = useState<UploadItem[]>([])
  const [target, setTarget] = useState<string | null>(projectId)
  // Drive mode: resumable uploads with no size limit, straight into review.
  const [mode, setMode] = useState<UploadMode | null>(null)
  const [shrink, setShrink] = useState(true)
  const [notice, setNotice] = useState('')
  useEffect(() => { void fetchUploadMode().then(setMode) }, [])
  const resumable = mode?.mode === 'drive'

  // Opening another folder retargets the uploader, so dropping files into the
  // folder on screen files them there.
  useEffect(() => { setTarget(projectId) }, [projectId])

  const fileable = (projects || []).filter((p) => folderIdOf(p) !== null && p.fileable)
  const appeals = fileable.filter(isAppealFolder)
  const partner = fileable.filter((p) => !isAppealFolder(p))
  // The open folder may not accept new media (its project changed status), and
  // the list may not have loaded yet. Either way the honest target is none —
  // which is also what the select displays — rather than a guaranteed 400.
  const chosen = target !== null && fileable.some((p) => folderIdOf(p) === target) ? target : null

  /** Field staff on a weak connection: chunks that resume, photos made smaller. */
  const sendResumably = async (picked: File[], driveMode: UploadMode) => {
    setNotice('')
    setItems(picked.map((f) => ({ name: f.name, percent: 0, state: 'uploading' as const })))
    const release = await keepScreenOn()
    const update = (index: number, patch: Partial<UploadItem>) =>
      setItems((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))
    try {
      const files: File[] = []
      for (const file of picked) files.push(shrink ? await shrinkPhoto(file) : file)
      const { stored, refused } = await uploadFiles(0, files, driveMode, (index, s) => {
        if ('done' in s) update(index, { percent: 100, state: 'done', trouble: undefined })
        else if ('refused' in s) update(index, { state: 'error', message: s.refused })
        else update(index, {
          percent: files[index].size ? Math.round((s.sent / files[index].size) * 100) : 0,
          trouble: s.phase === 'sending' ? undefined : s.phase,
        })
      }, { transport: staffMediaTransport(chosen) })
      void stored
      if (files.length > refused) {
        setNotice('Sent. Each file appears in your workspace within a few minutes (videos take longer), waiting for review.')
        onUploaded()
      }
    } catch (error) {
      setNotice(errorMessage(error))
    } finally {
      release()
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const handleFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList || [])
    if (files.length === 0) return
    if (resumable && mode) {
      await sendResumably(files, mode)
      return
    }

    setItems(files.map((f) => ({ name: f.name, percent: 0, state: 'uploading' as const })))

    let anySucceeded = false

    // Sequential on purpose: a phone-sized video should not have to share the
    // connection with five others. Each file's outcome (success, duplicate,
    // too large, unsupported type) is tracked independently by index, so one
    // failure never stops — or gets confused with — the rest of the batch.
    for (let index = 0; index < files.length; index += 1) {
      try {
        await mediaLibraryApi.upload(files[index], { projectId: chosen }, (percent) => {
          setItems((current) =>
            current.map((item, i) => (i === index ? { ...item, percent } : item))
          )
        })
        anySucceeded = true
        setItems((current) =>
          current.map((item, i) =>
            i === index ? { ...item, percent: 100, state: 'done' } : item
          )
        )
      } catch (error) {
        setItems((current) =>
          current.map((item, i) =>
            i === index ? { ...item, state: 'error', message: errorMessage(error) } : item
          )
        )
      }
    }

    if (anySucceeded) onUploaded()
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div>
      {projects && (
        <div className="mb-3 flex items-center gap-2">
          <label htmlFor="media-upload-project" className="text-sm font-medium text-gray-700 shrink-0">
            File under
          </label>
          <select
            id="media-upload-project"
            value={chosen ?? ''}
            onChange={(e) => setTarget(e.target.value === '' ? null : e.target.value)}
            className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
          >
            <option value="">No project (Unassigned)</option>
            {/* Partner projects, then donation appeals (in Drive both sit in 1. Projects). */}
            {partner.length > 0 && (
              <optgroup label={PARTNER_PROJECTS}>
                {partner.map((p) => (
                  <option key={folderIdOf(p)} value={folderIdOf(p) as string}>{folderLabel(p)}</option>
                ))}
              </optgroup>
            )}
            {appeals.length > 0 && (
              <optgroup label={DONATION_APPEALS}>
                {appeals.map((p) => (
                  <option key={folderIdOf(p)} value={folderIdOf(p) as string}>{folderLabel(p)}</option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      )}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          handleFiles(e.dataTransfer.files)
        }}
        onClick={() => inputRef.current?.click()}
        className={clsx(
          'border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition',
          dragging ? 'border-primary-500 bg-primary-50' : 'border-gray-300 hover:border-primary-400'
        )}
      >
        <UploadCloud className="w-8 h-8 text-gray-400 mx-auto mb-2" />
        <p className="text-sm font-medium text-gray-700">
          Drop photos or videos here, or click to choose
        </p>
        <p className="text-xs text-gray-500 mt-1">
          {resumable
            ? 'Any size. Sending resumes by itself if the connection drops; files go to review automatically.'
            : 'Uploads land in your workspace as private until an admin publishes them.'}
        </p>
        <input
          ref={inputRef}
          data-testid="media-file-input"
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>

      {resumable && (
        <label className="mt-2 flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" className="rounded" checked={shrink} onChange={(e) => setShrink(e.target.checked)} />
          Make photos smaller for faster sending (recommended on a weak connection)
        </label>
      )}

      {notice && <p className="mt-2 text-sm text-gray-700">{notice}</p>}

      {items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="flex items-center gap-3 text-sm">
              {item.state === 'done' && <CheckCircle2 className="w-4 h-4 text-accent-600 shrink-0" />}
              {item.state === 'error' && <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />}
              <span className="truncate max-w-[200px] text-gray-700">{item.name}</span>
              {item.state === 'uploading' && (
                <div className="flex-1 h-1.5 bg-gray-200 rounded overflow-hidden">
                  <div className="h-full bg-primary-500 transition-all" style={{ width: `${item.percent}%` }} />
                </div>
              )}
              {item.trouble && (
                <span className="text-amber-700 inline-flex items-center gap-1 shrink-0">
                  {item.trouble === 'offline' && <WifiOff className="w-3.5 h-3.5" />}
                  {item.trouble === 'offline' ? 'No connection, will resume' : 'Retrying…'}
                </span>
              )}
              {item.message && <span className="text-red-600">{item.message}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default MediaUploader
