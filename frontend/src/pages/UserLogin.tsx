import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Loader2, LogIn } from 'lucide-react'
import { useAuthStore, User } from '../store/authStore'
import SEOHead from '../components/SEOHead'
import AuthShell, { AuthHeading } from '../components/auth/AuthShell'
import { defineMessages, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  seoTitle: { en: 'Sign in', ar: 'تسجيل الدخول' },
  welcomeBack: { en: 'Welcome back', ar: 'أهلًا بعودتك' },
  lead: {
    en: 'Sign in to see your donations, get your receipts and manage your recurring gifts.',
    ar: 'سجّل الدخول لتطّلع على تبرعاتك وتحصل على إيصالاتك وتدير تبرعاتك المتكررة.',
  },
  needNewEmail: { en: 'Need a new verification email?', ar: 'هل تحتاج إلى رسالة تحقق جديدة؟' },
  sending: { en: 'Sending…', ar: 'جارٍ الإرسال…' },
  resend: { en: 'Resend verification email', ar: 'أعد إرسال رسالة التحقق' },
  emailLabel: { en: 'Email address', ar: 'البريد الإلكتروني' },
  emailRequired: { en: 'Enter your email address.', ar: 'يُرجى إدخال بريدك الإلكتروني.' },
  emailInvalid: { en: 'Enter a valid email address.', ar: 'يُرجى إدخال بريد إلكتروني صحيح.' },
  // e2e finds this input by its placeholder (/enter your email/i): keep the words.
  emailPlaceholder: { en: 'Enter your email', ar: 'أدخل بريدك الإلكتروني' },
  passwordLabel: { en: 'Password', ar: 'كلمة المرور' },
  passwordRequired: { en: 'Enter your password.', ar: 'يُرجى إدخال كلمة المرور.' },
  // e2e: /enter your password/i.
  passwordPlaceholder: { en: 'Enter your password', ar: 'أدخل كلمة المرور' },
  signingIn: { en: 'Signing in…', ar: 'جارٍ تسجيل الدخول…' },
  signIn: { en: 'Sign in', ar: 'تسجيل الدخول' },
  noAccount: { en: 'New to MyZakat?', ar: 'جديد على MyZakat؟' },
  createOne: { en: 'Create an account', ar: 'أنشئ حسابًا' },
  appliedForFunding: { en: 'Applied for project funding?', ar: 'تقدّمت بطلب لتمويل مشروع؟' },
  checkProposal: { en: 'Check your application', ar: 'تابع طلبك' },
  resendSuccess: {
    en: 'We sent you a new verification email. Please check your inbox.',
    ar: 'أرسلنا إليك رسالة تحقق جديدة. يُرجى تفقّد بريدك الوارد.',
  },
  resendFailed: { en: 'We could not resend the verification email.', ar: 'تعذّر إرسال رسالة التحقق من جديد.' },
  resendFailedRetry: {
    en: 'We could not resend the verification email. Please try again.',
    ar: 'تعذّر إرسال رسالة التحقق من جديد. يُرجى المحاولة مرة أخرى.',
  },
  validationError: { en: 'Please check your details: {details}', ar: 'يُرجى التحقق من صيغة البريد الإلكتروني والمحاولة مرة أخرى.' },
  checkEmailFormat: { en: 'Please check your email address and try again.', ar: 'يُرجى التحقق من البريد الإلكتروني والمحاولة مرة أخرى.' },
  incorrect: { en: 'The email address or password is incorrect.', ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' },
  notVerified: {
    en: 'Your email address is not verified yet. Check your inbox for the verification link.',
    ar: 'لم يُؤكَّد بريدك الإلكتروني بعد. ابحث في بريدك الوارد عن رابط التحقق.',
  },
  inactive: { en: 'This account is inactive. Please contact us.', ar: 'هذا الحساب غير مفعّل. يُرجى التواصل معنا.' },
  loginFailed: { en: 'We could not sign you in. Please try again.', ar: 'تعذّر تسجيل الدخول. يُرجى المحاولة مرة أخرى.' },
  fetchUserFailed: { en: 'We could not load your account. Please try again.', ar: 'تعذّر تحميل بيانات حسابك. يُرجى المحاولة مرة أخرى.' },
  unexpected: { en: 'Something went wrong. Please try again.', ar: 'حدث خطأ ما. يُرجى المحاولة مرة أخرى.' },
})

interface LoginForm {
  email: string
  password: string
}

const UserLogin = () => {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null)
  const [resending, setResending] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>()
  const { login, isAuthenticated, isAdmin } = useAuthStore()
  const location = useLocation()
  const t = useT()
  // Server messages are English: the Arabic site shows its own instead.
  const isAr = useLocale() === 'ar'

  useEffect(() => {
    // Check for success message from registration
    if (location.state?.message) {
      setSuccessMessage(location.state.message)
    }
  }, [location])

  if (isAuthenticated) {
    // Redirect to home page after login
    return <Navigate to="/" replace />
  }

  const handleResendVerification = async () => {
    if (!unverifiedEmail) return
    
    setResending(true)
    setError('')
    
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/auth/resend-verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: unverifiedEmail }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: t(M.resendFailed) }))
        throw new Error((!isAr && errorData.detail) || t(M.resendFailed))
      }

      setError('')
      setSuccessMessage(t(M.resendSuccess))
      setUnverifiedEmail(null)
    } catch (err: any) {
      setError(isAr && err instanceof TypeError ? t(C.networkError) : err.message || t(M.resendFailedRetry))
    } finally {
      setResending(false)
    }
  }

  const onSubmit = async (data: LoginForm) => {
    setIsLoading(true)
    setError('')
    setSuccessMessage('')
    setUnverifiedEmail(null)
    
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      
      // Login request
      const loginResponse = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      })

      if (!loginResponse.ok) {
        const errorData = await loginResponse.json().catch(() => ({ detail: M.loginFailed.en }))
        
        if (loginResponse.status === 422) {
          // Validation error
          if (errorData.detail && Array.isArray(errorData.detail)) {
            // Pydantic validation errors
            const validationErrors = errorData.detail.map((error: any) => error.msg).join(', ')
            throw new Error(t(M.validationError, { details: validationErrors }))
          } else {
            throw new Error(t(M.checkEmailFormat))
          }
        } else if (loginResponse.status === 401) {
          throw new Error(t(M.incorrect))
        } else if (loginResponse.status === 403) {
          // Check if it's an unverified email error
          if (errorData.detail && errorData.detail.includes('Email not verified')) {
            setUnverifiedEmail(data.email)
            throw new Error(t(M.notVerified))
          } else {
            throw new Error(t(M.inactive))
          }
        } else {
          throw new Error(isAr ? t(M.loginFailed) : errorData.detail || t(M.loginFailed))
        }
      }

      const loginData = await loginResponse.json()
      
      // Fetch user details
      const userResponse = await fetch(`${API_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${loginData.access_token}`,
        },
      })

      if (!userResponse.ok) {
        throw new Error(t(M.fetchUserFailed))
      }

      const userData: User = await userResponse.json()
      
      // Store user data and token
      login(userData, loginData.access_token)
    } catch (err: any) {
      console.error('Login error:', err)
      setError(isAr && err instanceof TypeError ? t(C.networkError) : err.message || t(M.unexpected))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthShell>
      <SEOHead title={t(M.seoTitle)} canonicalPath="/login" noindex />
      <AuthHeading title={t(M.welcomeBack)} lead={t(M.lead)} />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {successMessage && (
          <div className="alert-success" role="status">
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        )}

        {error && (
          <div className="alert-error" role="alert">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="flex-1">
              {error}
              {unverifiedEmail && (
                <div className="mt-3 pt-3 border-t border-red-200">
                  <p className="mb-2">{t(M.needNewEmail)}</p>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={resending}
                    className="btn-secondary btn-sm w-full"
                  >
                    {resending ? t(M.sending) : t(M.resend)}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="login-email" className="label">
            {t(M.emailLabel)}
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            dir="auto"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            {...register('email', {
              required: t(M.emailRequired),
              pattern: {
                value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                message: t(M.emailInvalid),
              },
            })}
            className="input-field"
            placeholder={t(M.emailPlaceholder)}
          />
          {errors.email && (
            <p id="login-email-error" className="field-error">{errors.email.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="login-password" className="label">
            {t(M.passwordLabel)}
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
            {...register('password', { required: t(M.passwordRequired) })}
            className="input-field"
            placeholder={t(M.passwordPlaceholder)}
          />
          {errors.password && (
            <p id="login-password-error" className="field-error">{errors.password.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary w-full gap-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              {t(M.signingIn)}
            </>
          ) : (
            <>
              <LogIn className="h-5 w-5" aria-hidden="true" />
              {t(M.signIn)}
            </>
          )}
        </button>
      </form>

      <p className="mt-6 text-sm text-gray-600">
        {t(M.noAccount)}{' '}
        <Link to="/register" className="link">
          {t(M.createOne)}
        </Link>
      </p>

      {/* Partner teams who applied for funding land here too: point them to their portal. */}
      <div className="mt-8 rounded-2xl border border-sand-200 bg-sand-50 p-4 text-sm text-gray-700">
        {t(M.appliedForFunding)}{' '}
        <Link to="/my-proposals" className="link">{t(M.checkProposal)}</Link>
      </div>
    </AuthShell>
  )
}

export default UserLogin
