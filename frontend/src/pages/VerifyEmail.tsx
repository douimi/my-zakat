import { useState, useEffect } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { AlertCircle, CheckCircle, Loader2, Mail, XCircle } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import AuthShell, { AuthHeading } from '../components/auth/AuthShell'
import { defineMessages, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  noToken: { en: 'This verification link is incomplete.', ar: 'رابط التحقق هذا غير مكتمل.' },
  verificationFailed: {
    en: 'We could not verify your email address. The link may be invalid or expired.',
    ar: 'تعذّر التحقق من بريدك الإلكتروني. قد يكون الرابط غير صالح أو منتهي الصلاحية.',
  },
  verifiedShort: { en: 'Your email address is verified.', ar: 'تم التحقق من بريدك الإلكتروني.' },
  verifiedCanLogin: { en: 'Your email address is verified. You can sign in now.', ar: 'تم التحقق من بريدك الإلكتروني. يمكنك تسجيل الدخول الآن.' },
  verifyFailedRetry: { en: 'We could not verify your email address. Please try again.', ar: 'تعذّر التحقق من بريدك الإلكتروني. يُرجى المحاولة مرة أخرى.' },
  resendFailed: { en: 'We could not resend the verification email.', ar: 'تعذّر إرسال رسالة التحقق من جديد.' },
  resendFailedRetry: {
    en: 'We could not resend the verification email. Please try again.',
    ar: 'تعذّر إرسال رسالة التحقق من جديد. يُرجى المحاولة مرة أخرى.',
  },
  seoTitle: { en: 'Verify your email', ar: 'تأكيد البريد الإلكتروني' },
  verifying: { en: 'Verifying your email…', ar: 'جارٍ التحقق من بريدك…' },
  verified: { en: 'Email verified', ar: 'تم التحقق من بريدك' },
  failedTitle: { en: 'We could not verify your email', ar: 'تعذّر التحقق من بريدك' },
  pleaseWait: { en: 'This takes a few seconds.', ar: 'لن يستغرق ذلك سوى بضع ثوانٍ.' },
  redirecting: { en: 'Taking you to the sign-in page…', ar: 'جارٍ نقلك إلى صفحة تسجيل الدخول…' },
  signInNow: { en: 'Sign in now', ar: 'سجّل الدخول الآن' },
  didntReceive: { en: 'Get a new link', ar: 'احصل على رابط جديد' },
  didntReceiveLead: { en: 'Enter the address you registered with and we will send a fresh link.', ar: 'أدخل البريد الإلكتروني الذي سجّلت به، وسنرسل إليك رابطًا جديدًا.' },
  emailLabel: { en: 'Email address', ar: 'البريد الإلكتروني' },
  emailPlaceholder: { en: 'Enter your email', ar: 'أدخل بريدك الإلكتروني' },
  sending: { en: 'Sending…', ar: 'جارٍ الإرسال…' },
  resend: { en: 'Resend verification email', ar: 'أعد إرسال رسالة التحقق' },
  resentInbox: { en: 'Sent. Please check your inbox.', ar: 'أرسلناها. يُرجى تفقّد بريدك الوارد.' },
  backToLogin: { en: 'Back to sign in', ar: 'العودة إلى تسجيل الدخول' },
})

const VerifyEmail = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [message, setMessage] = useState('')
  const [resending, setResending] = useState(false)
  const [resendEmail, setResendEmail] = useState('')
  const [resendSuccess, setResendSuccess] = useState(false)
  // Kept apart from `message`, which is the verification error shown above the form.
  const [resendError, setResendError] = useState('')
  const t = useT()
  // Server messages are English: the Arabic site shows its own instead.
  const isAr = useLocale() === 'ar'

  useEffect(() => {
    const token = searchParams.get('token')
    
    if (!token) {
      setStatus('error')
      setMessage(t(M.noToken))
      return
    }

    verifyEmail(token)
  }, [searchParams])

  const verifyEmail = async (token: string) => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/auth/verify-email?token=${encodeURIComponent(token)}`, {
        method: 'GET',
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: M.verificationFailed.en }))
        throw new Error((!isAr && errorData.detail) || t(M.verificationFailed))
      }

      const data = await response.json()
      setStatus('success')
      setMessage((!isAr && data.message) || t(M.verifiedShort))
      
      // Redirect to login after 3 seconds
      setTimeout(() => {
        navigate('/login', { state: { message: t(M.verifiedCanLogin) } })
      }, 3000)
    } catch (err: any) {
      setStatus('error')
      setMessage(isAr && err instanceof TypeError ? t(C.networkError) : err.message || t(M.verifyFailedRetry))
    }
  }

  const handleResendVerification = async (e: React.FormEvent) => {
    e.preventDefault()
    setResending(true)
    setResendSuccess(false)
    setResendError('')

    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/auth/resend-verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: resendEmail }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: M.resendFailed.en }))
        throw new Error((!isAr && errorData.detail) || t(M.resendFailed))
      }

      await response.json().catch(() => null)
      setResendSuccess(true)
    } catch (err: any) {
      setResendError(isAr && err instanceof TypeError ? t(C.networkError) : err.message || t(M.resendFailedRetry))
    } finally {
      setResending(false)
    }
  }

  const statusIcon = {
    loading: (
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-primary-50 text-primary-700">
        <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
      </span>
    ),
    success: (
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-accent-50 text-accent-700">
        <CheckCircle className="h-7 w-7" aria-hidden="true" />
      </span>
    ),
    error: (
      <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-700">
        <XCircle className="h-7 w-7" aria-hidden="true" />
      </span>
    ),
  }[status]

  return (
    <AuthShell>
      <SEOHead title={t(M.seoTitle)} canonicalPath="/verify-email" noindex />
      <AuthHeading
        icon={statusIcon}
        title={status === 'loading' ? t(M.verifying) : status === 'success' ? t(M.verified) : t(M.failedTitle)}
      />

      {status === 'loading' && (
        <p className="text-gray-600" role="status">{t(M.pleaseWait)}</p>
      )}

      {status === 'success' && (
        <div className="space-y-5" role="status">
          <p className="text-gray-700">{message}</p>
          <p className="text-sm text-gray-600">{t(M.redirecting)}</p>
          <Link to="/login" state={{ message: t(M.verifiedCanLogin) }} className="btn-primary">
            {t(M.signInNow)}
          </Link>
        </div>
      )}

      {status === 'error' && (
        <div className="space-y-6">
          <div className="alert-error" role="alert">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{message}</span>
          </div>

          <div className="card-tinted">
            <h2 className="text-lg font-semibold text-primary-950">{t(M.didntReceive)}</h2>
            <p className="mt-1 text-sm text-gray-600">{t(M.didntReceiveLead)}</p>
            <form onSubmit={handleResendVerification} className="mt-4 space-y-3">
              <div>
                <label htmlFor="verify-resend-email" className="label">
                  {t(M.emailLabel)}
                </label>
                <input
                  id="verify-resend-email"
                  type="email"
                  autoComplete="email"
                  dir="auto"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  required
                  className="input-field"
                  placeholder={t(M.emailPlaceholder)}
                />
              </div>
              <button
                type="submit"
                disabled={resending}
                className="btn-secondary w-full gap-2"
              >
                {resending ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    {t(M.sending)}
                  </>
                ) : (
                  <>
                    <Mail className="h-5 w-5" aria-hidden="true" />
                    {t(M.resend)}
                  </>
                )}
              </button>
            </form>
            {resendError && (
              <div className="mt-3 alert-error" role="alert">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{resendError}</span>
              </div>
            )}
            {resendSuccess && (
              <div className="mt-3 alert-success" role="status">
                <CheckCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{t(M.resentInbox)}</span>
              </div>
            )}
          </div>

          <p className="text-sm">
            <Link to="/login" className="link">
              {t(M.backToLogin)}
            </Link>
          </p>
        </div>
      )}
    </AuthShell>
  )
}

export default VerifyEmail
