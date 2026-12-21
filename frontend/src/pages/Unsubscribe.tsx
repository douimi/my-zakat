import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { ORG } from '../utils/org'
import { defineMessages, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'Unsubscribe', ar: 'إلغاء الاشتراك' },
  seoDescription: { en: 'Unsubscribe from MyZakat emails.', ar: 'إلغاء الاشتراك في رسائل MyZakat الإلكترونية.' },
  crumb: { en: 'Email preferences', ar: 'تفضيلات البريد' },
  noToken: { en: 'This unsubscribe link is incomplete.', ar: 'رابط إلغاء الاشتراك هذا غير مكتمل.' },
  unsubscribed: { en: 'You will no longer receive our marketing emails.', ar: 'لن تصلك رسائلنا التسويقية بعد الآن.' },
  invalidLink: { en: 'This unsubscribe link is invalid or has expired.', ar: 'رابط إلغاء الاشتراك هذا غير صالح أو انتهت صلاحيته.' },
  networkError: {
    en: 'We could not reach our server. Please try again, or write to us at info@myzakat.org.',
    ar: 'تعذّر الاتصال بخادمنا. يُرجى المحاولة مرة أخرى، أو مراسلتنا على info@myzakat.org.',
  },
  processing: { en: 'Unsubscribing you…', ar: 'جارٍ إلغاء اشتراكك…' },
  successTitle: { en: "You're unsubscribed", ar: 'تم إلغاء اشتراكك' },
  stillReceipts: {
    en: 'Donation receipts and account emails will still reach you.',
    ar: 'ستظل تصلك إيصالات تبرعاتك ورسائل حسابك.',
  },
  changedMind: {
    en: 'Changed your mind? You can subscribe again at any time from our website.',
    ar: 'غيّرت رأيك؟ يمكنك الاشتراك من جديد في أي وقت من موقعنا.',
  },
  errorTitle: { en: 'We could not unsubscribe you', ar: 'تعذّر إلغاء اشتراكك' },
  /** {email} is replaced by the info@ mail link. */
  stillReceiving: {
    en: 'If our emails keep arriving, write to {email} and we will remove your address by hand.',
    ar: 'إذا استمرت رسائلنا في الوصول إليك، راسلنا على {email} وسنزيل عنوانك يدويًا.',
  },
})

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

type Status = 'pending' | 'success' | 'error'

const Unsubscribe = () => {
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<Status>('pending')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const t = useT()
  // The API answers in English: on the Arabic site its messages are replaced
  // by ours; on the English site they are shown exactly as before.
  const isAr = useLocale() === 'ar'

  useEffect(() => {
    const token = searchParams.get('token')
    if (!token) {
      setStatus('error')
      setMessage(t(M.noToken))
      return
    }
    ;(async () => {
      try {
        const resp = await fetch(`${API_URL}/api/marketing/unsubscribe?token=${encodeURIComponent(token)}`)
        if (resp.ok) {
          const data = await resp.json()
          setEmail(data.email || '')
          setMessage(isAr ? t(M.unsubscribed) : data.message || t(M.unsubscribed))
          setStatus('success')
        } else {
          const err = await resp.json().catch(() => ({ detail: 'Invalid link' }))
          setMessage(!isAr && typeof err.detail === 'string' ? err.detail : t(M.invalidLink))
          setStatus('error')
        }
      } catch {
        setMessage(t(M.networkError))
        setStatus('error')
      }
    })()
  }, [searchParams, t, isAr])

  const [mailBefore, mailAfter = ''] = t(M.stillReceiving).split('{email}')

  const title = status === 'pending' ? t(M.processing) : status === 'success' ? t(M.successTitle) : t(M.errorTitle)

  return (
    <div className="bg-white">
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/unsubscribe" noindex />
      <PageHeader title={title} crumbLabel={t(M.crumb)} description={status === 'pending' ? undefined : message} />
      <div className="section-container py-10 sm:py-14">
        <div className="card max-w-xl sm:p-8" aria-live="polite">
          {status === 'pending' && (
            <p className="flex items-center gap-3 text-gray-700" role="status">
              <Loader2 className="h-5 w-5 animate-spin text-primary-600" aria-hidden="true" />
              {t(M.processing)}
            </p>
          )}
          {status === 'success' && (
            <div className="flex items-start gap-4">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-3">
                {email && <p className="break-all font-semibold text-gray-900"><span dir="ltr">{email}</span></p>}
                <p className="text-gray-700">{t(M.stillReceipts)}</p>
                <p className="text-sm text-gray-600">{t(M.changedMind)}</p>
                <Link to="/" className="btn-secondary mt-2">
                  {t(C.backToHome)}
                </Link>
              </div>
            </div>
          )}
          {status === 'error' && (
            <div className="flex items-start gap-4">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-3">
                <p className="text-gray-700">
                  {mailBefore}<a href={`mailto:${ORG.email}`} dir="ltr" className="link">{ORG.email}</a>{mailAfter}
                </p>
                <Link to="/" className="btn-secondary mt-2">
                  {t(C.backToHome)}
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default Unsubscribe
