import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Loader2, Mail, MailCheck, UserPlus } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import SEOHead from '../components/SEOHead'
import AuthShell, { AuthHeading } from '../components/auth/AuthShell'
import { defineMessages, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  registrationFailed: { en: 'We could not create your account. Please try again.', ar: 'تعذّر إنشاء الحساب. يُرجى المحاولة مرة أخرى.' },
  registrationFailedRetry: { en: 'We could not create your account. Please try again.', ar: 'تعذّر إنشاء الحساب. يُرجى المحاولة مرة أخرى.' },
  resendFailed: { en: 'We could not resend the verification email.', ar: 'تعذّر إرسال رسالة التحقق من جديد.' },
  resendFailedRetry: {
    en: 'We could not resend the verification email. Please try again.',
    ar: 'تعذّر إرسال رسالة التحقق من جديد. يُرجى المحاولة مرة أخرى.',
  },
  resent: { en: 'Sent. Please check your inbox, and your spam folder too.', ar: 'أرسلناها. يُرجى تفقّد بريدك الوارد، ومجلد الرسائل غير المرغوب فيها أيضًا.' },
  checkEmailSeo: { en: 'Check your email', ar: 'تفقّد بريدك الإلكتروني' },
  successTitle: { en: 'Check your email', ar: 'تفقّد بريدك الإلكتروني' },
  successLead: { en: 'Your account is created. One step left: confirm your email address.', ar: 'تم إنشاء حسابك. بقيت خطوة واحدة: تأكيد بريدك الإلكتروني.' },
  sentTo: { en: 'We sent a verification link to', ar: 'أرسلنا رابط التحقق إلى' },
  clickLink: {
    en: 'Open that email and click the link to activate your account. The link expires in 7 days.',
    ar: 'افتح تلك الرسالة واضغط على الرابط لتفعيل حسابك. تنتهي صلاحية الرابط بعد 7 أيام.',
  },
  sending: { en: 'Sending…', ar: 'جارٍ الإرسال…' },
  resend: { en: 'Resend verification email', ar: 'أعد إرسال رسالة التحقق' },
  backToLogin: { en: 'Back to sign in', ar: 'العودة إلى تسجيل الدخول' },
  createAccountSeo: { en: 'Create an account', ar: 'إنشاء حساب' },
  createAccount: { en: 'Create an account', ar: 'أنشئ حسابًا' },
  createAccountButton: { en: 'Create account', ar: 'إنشاء الحساب' },
  lead: {
    en: 'Keep every donation and receipt in one place, and manage your recurring gifts.',
    ar: 'احتفظ بكل تبرعاتك وإيصالاتك في مكان واحد، وأدِر تبرعاتك المتكررة.',
  },
  fullName: { en: 'Full name', ar: 'الاسم الكامل' },
  nameRequired: { en: 'Enter your name.', ar: 'يُرجى إدخال اسمك.' },
  namePlaceholder: { en: 'Enter your full name', ar: 'أدخل اسمك الكامل' },
  emailLabel: { en: 'Email address', ar: 'البريد الإلكتروني' },
  emailRequired: { en: 'Enter your email address.', ar: 'يُرجى إدخال بريدك الإلكتروني.' },
  emailInvalid: { en: 'Enter a valid email address.', ar: 'يُرجى إدخال بريد إلكتروني صحيح.' },
  emailPlaceholder: { en: 'Enter your email', ar: 'أدخل بريدك الإلكتروني' },
  passwordLabel: { en: 'Password', ar: 'كلمة المرور' },
  passwordRequired: { en: 'Choose a password.', ar: 'يُرجى اختيار كلمة مرور.' },
  passwordMin: { en: 'Use at least 6 characters.', ar: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.' },
  passwordMax: { en: 'Use 72 characters or fewer.', ar: 'يجب ألا تتجاوز كلمة المرور 72 حرفًا.' },
  passwordPlaceholder: { en: '6 to 72 characters', ar: 'من 6 إلى 72 حرفًا' },
  confirmLabel: { en: 'Confirm password', ar: 'تأكيد كلمة المرور' },
  confirmRequired: { en: 'Type your password again.', ar: 'يُرجى إعادة كتابة كلمة المرور.' },
  mismatch: { en: 'The passwords do not match.', ar: 'كلمتا المرور غير متطابقتين.' },
  confirmPlaceholder: { en: 'Type it again', ar: 'أعد كتابتها' },
  creating: { en: 'Creating your account…', ar: 'جارٍ إنشاء حسابك…' },
  haveAccount: { en: 'Already have an account?', ar: 'لديك حساب بالفعل؟' },
  signIn: { en: 'Sign in', ar: 'سجّل الدخول' },
})

interface RegisterForm {
  email: string
  password: string
  confirmPassword: string
  name: string
}

const UserRegister = () => {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null)
  const [resent, setResent] = useState(false)
  const { register, handleSubmit, watch, formState: { errors } } = useForm<RegisterForm>()
  const { isAuthenticated, userType } = useAuthStore()
  const navigate = useNavigate()
  const t = useT()
  // Server messages are English: the Arabic site shows its own instead.
  const isAr = useLocale() === 'ar'

  const password = watch('password')

  if (isAuthenticated && userType === 'user') {
    return <Navigate to="/dashboard" replace />
  }

  const onSubmit = async (data: RegisterForm) => {
    setIsLoading(true)
    setError('')
    
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: data.email,
          password: data.password,
          name: data.name,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error((!isAr && errorData.detail) || t(M.registrationFailed))
      }

      // Show verification message
      setRegisteredEmail(data.email)
    } catch (err: any) {
      setError(isAr && err instanceof TypeError ? t(C.networkError) : err.message || t(M.registrationFailedRetry))
    } finally {
      setIsLoading(false)
    }
  }

  const handleResendVerification = async () => {
    if (!registeredEmail) return
    
    setIsLoading(true)
    setError('')
    setResent(false)

    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/auth/resend-verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: registeredEmail }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error((!isAr && errorData.detail) || t(M.resendFailed))
      }

      setError('')
      setResent(true)
    } catch (err: any) {
      setError(isAr && err instanceof TypeError ? t(C.networkError) : err.message || t(M.resendFailedRetry))
    } finally {
      setIsLoading(false)
    }
  }

  // Show verification message after successful registration
  if (registeredEmail) {
    return (
      <AuthShell>
        <SEOHead title={t(M.checkEmailSeo)} canonicalPath="/register" noindex />
        <AuthHeading
          icon={(
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-accent-50 text-accent-700">
              <MailCheck className="h-7 w-7" aria-hidden="true" />
            </span>
          )}
          title={t(M.successTitle)}
          lead={t(M.successLead)}
        />

        <div className="space-y-5">
          <div className="card-tinted">
            <p className="text-sm text-gray-600">{t(M.sentTo)}</p>
            <p className="mt-1 break-all font-semibold text-gray-900"><span dir="ltr">{registeredEmail}</span></p>
            <p className="mt-3 text-sm text-gray-600">{t(M.clickLink)}</p>
          </div>

          {error && (
            <div className="alert-error" role="alert">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {resent && !error && (
            <div className="alert-success" role="status">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{t(M.resent)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleResendVerification}
            disabled={isLoading}
            className="btn-secondary w-full gap-2"
          >
            {isLoading ? (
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

          <p className="text-sm">
            <Link to="/login" className="link">
              {t(M.backToLogin)}
            </Link>
          </p>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <SEOHead title={t(M.createAccountSeo)} canonicalPath="/register" noindex />
      <AuthHeading title={t(M.createAccount)} lead={t(M.lead)} />

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {error && (
          <div className="alert-error" role="alert">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="register-name" className="label">
            {t(M.fullName)}
          </label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'register-name-error' : undefined}
            {...register('name', { required: t(M.nameRequired) })}
            className="input-field"
            placeholder={t(M.namePlaceholder)}
          />
          {errors.name && (
            <p id="register-name-error" className="field-error">{errors.name.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="register-email" className="label">
            {t(M.emailLabel)}
          </label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            dir="auto"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? 'register-email-error' : undefined}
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
            <p id="register-email-error" className="field-error">{errors.email.message}</p>
          )}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="register-password" className="label">
              {t(M.passwordLabel)}
            </label>
            <input
              id="register-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'register-password-error' : undefined}
              {...register('password', {
                required: t(M.passwordRequired),
                minLength: {
                  value: 6,
                  message: t(M.passwordMin),
                },
                maxLength: {
                  value: 72,
                  message: t(M.passwordMax),
                },
              })}
              className="input-field"
              placeholder={t(M.passwordPlaceholder)}
            />
            {errors.password && (
              <p id="register-password-error" className="field-error">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="register-confirm-password" className="label">
              {t(M.confirmLabel)}
            </label>
            <input
              id="register-confirm-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={errors.confirmPassword ? true : undefined}
              aria-describedby={errors.confirmPassword ? 'register-confirm-password-error' : undefined}
              {...register('confirmPassword', {
                required: t(M.confirmRequired),
                validate: (value) => value === password || t(M.mismatch),
              })}
              className="input-field"
              placeholder={t(M.confirmPlaceholder)}
            />
            {errors.confirmPassword && (
              <p id="register-confirm-password-error" className="field-error">{errors.confirmPassword.message}</p>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary w-full gap-2"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              {t(M.creating)}
            </>
          ) : (
            <>
              <UserPlus className="h-5 w-5" aria-hidden="true" />
              {t(M.createAccountButton)}
            </>
          )}
        </button>
      </form>

      <p className="mt-6 text-sm text-gray-600">
        {t(M.haveAccount)}{' '}
        <Link to="/login" className="link">
          {t(M.signIn)}
        </Link>
      </p>
    </AuthShell>
  )
}

export default UserRegister
