/**
 * /subscribe/confirm?token=…: the link in the sign-up confirmation email.
 * Confirms with a POST (a mail scanner fetching the address does not confirm
 * on the reader's behalf), then says so. Same layout as /unsubscribe.
 */
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { subscriptionsAPI } from '../utils/api'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'Confirm your subscription', ar: 'تأكيد الاشتراك' },
  seoDescription: { en: 'Confirm your subscription to MyZakat news.', ar: 'تأكيد اشتراكك في أخبار MyZakat.' },
  crumb: { en: 'Email preferences', ar: 'تفضيلات البريد' },
  processing: { en: 'Confirming your subscription…', ar: 'جارٍ تأكيد اشتراكك…' },
  successTitle: { en: 'You are on the list', ar: 'انضممتَ إلى القائمة' },
  successBody: {
    en: 'Thank you. You will hear from us when there is news from the field, and before Ramadan.',
    ar: 'شكرًا لك. ستصلك أخبارنا حين يكون هناك جديد من الميدان، وقبل رمضان.',
  },
  unsubscribeNote: {
    en: 'Every email has a link to unsubscribe at any time.',
    ar: 'في كل رسالة رابط لإلغاء الاشتراك متى شئت.',
  },
  errorTitle: { en: 'This link did not work', ar: 'لم يعمل هذا الرابط' },
  invalid: {
    en: 'It has already been used, or it is incomplete. If you are not getting our emails, sign up again from the homepage.',
    ar: 'استُخدم من قبل أو أنه غير مكتمل. إن لم تكن تصلك رسائلنا، فاشترك من جديد من الصفحة الرئيسية.',
  },
  networkError: {
    en: 'We could not reach our server. Please open the link again in a moment.',
    ar: 'تعذّر الاتصال بخادمنا. يُرجى فتح الرابط مرة أخرى بعد قليل.',
  },
})

type Status = 'pending' | 'success' | 'error'

const SubscribeConfirm = () => {
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<Status>('pending')
  const [message, setMessage] = useState('')
  const t = useT()
  const sent = useRef(false) // React's strict-mode double effect must not spend the token twice

  useEffect(() => {
    if (sent.current) return
    sent.current = true
    const token = searchParams.get('token') || ''
    if (token.length < 20) {
      setStatus('error')
      setMessage(t(M.invalid))
      return
    }
    subscriptionsAPI.emailConfirm(token)
      .then(() => setStatus('success'))
      .catch((err: { response?: { status?: number } }) => {
        setStatus('error')
        setMessage(t(err?.response ? M.invalid : M.networkError))
      })
  }, [searchParams, t])

  const title = status === 'pending' ? t(M.processing) : status === 'success' ? t(M.successTitle) : t(M.errorTitle)

  return (
    <div className="bg-white">
      <SEOHead title={t(M.seoTitle)} description={t(M.seoDescription)} canonicalPath="/subscribe/confirm" noindex />
      <PageHeader title={title} crumbLabel={t(M.crumb)} />
      <div className="section-container py-10 sm:py-14">
        <div className="card max-w-xl sm:p-8" aria-live="polite">
          {status === 'pending' && (
            <p className="flex items-center gap-3 text-gray-700" role="status">
              <Loader2 className="h-5 w-5 animate-spin text-primary-600" aria-hidden="true" />
              {t(M.processing)}
            </p>
          )}
          {status !== 'pending' && (
            <div className="flex items-start gap-4">
              <span className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${status === 'success' ? 'bg-accent-50 text-accent-700' : 'bg-red-50 text-red-700'}`}>
                {status === 'success'
                  ? <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  : <AlertCircle className="h-6 w-6" aria-hidden="true" />}
              </span>
              <div className="min-w-0 space-y-3">
                <p className="text-gray-700">{status === 'success' ? t(M.successBody) : message}</p>
                {status === 'success' && <p className="text-sm text-gray-600">{t(M.unsubscribeNote)}</p>}
                <Link to="/" className="btn-secondary mt-2">{t(C.backToHome)}</Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default SubscribeConfirm
