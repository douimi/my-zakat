import { useEffect, useMemo, useRef, useState } from 'react'
import { ImageOff } from 'lucide-react'

/**
 * An email's HTML, shown safely.
 *
 * Email HTML is untrusted: it is rendered in a sandboxed iframe with NO
 * allow-scripts, so nothing in it can run. allow-same-origin is granted only
 * so this page can measure its height; without scripts that gives the email
 * no power. A Content-Security-Policy inside blocks remote images (tracking
 * pixels) until staff ask to see them, and links open in a new tab.
 */
const REMOTE = /<img[^>]+src\s*=\s*["']?\s*https?:|url\(\s*["']?\s*https?:/i

function documentFor(html: string, showImages: boolean): string {
  const img = showImages ? 'data: cid: https: http:' : 'data: cid:'
  const head = `<meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${img}; font-src data:">`
    + '<base target="_blank">'
    + '<style>body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1f2937;'
    + 'word-wrap:break-word;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}'
    + 'blockquote{margin:0 0 0 .8ex;border-left:2px solid #ccc;padding-left:1ex}</style>'
  return `<!doctype html><html><head>${head}</head><body>${html}</body></html>`
}

export default function MessageBody({ html, text }: { html: string | null; text: string | null }) {
  const [showImages, setShowImages] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(120)
  const hasRemote = useMemo(() => !!html && REMOTE.test(html), [html])
  const srcDoc = useMemo(() => (html ? documentFor(html, showImages) : ''), [html, showImages])

  useEffect(() => {
    const el = frame.current
    if (!el || !html) return
    let observer: ResizeObserver | null = null
    const measure = () => {
      const body = el.contentDocument?.body
      if (body) setHeight(Math.min(Math.max(body.scrollHeight + 16, 60), 20000))
    }
    const onLoad = () => {
      measure()
      const body = el.contentDocument?.body
      if (body && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure)
        observer.observe(body)
      }
    }
    el.addEventListener('load', onLoad)
    return () => {
      el.removeEventListener('load', onLoad)
      observer?.disconnect()
    }
  }, [srcDoc, html])

  if (!html) {
    return <div className="whitespace-pre-wrap break-words text-sm text-gray-800">{text || '(empty message)'}</div>
  }
  return (
    <div>
      {hasRemote && !showImages && (
        <div className="mb-2 flex items-center gap-2 rounded bg-gray-50 px-3 py-1.5 text-xs text-gray-600">
          <ImageOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Images are hidden to protect your privacy.
          <button type="button" onClick={() => setShowImages(true)} className="font-medium text-primary-700 underline">
            Show images
          </button>
        </div>
      )}
      <iframe
        ref={frame}
        title="Email content"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={srcDoc}
        style={{ height }}
        className="w-full border-0 bg-white"
      />
    </div>
  )
}
