import { useState, useEffect } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, Download, Heart, Loader2, LogOut, Mail, Shield, X } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { useToast } from '../contexts/ToastContext'
import { useConfirmation } from '../hooks/useConfirmation'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { ORG } from '../utils/org'
import { defineMessages, useFormat, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  cancelTitle: { en: 'Cancel this recurring gift?', ar: 'هل تريد إلغاء هذا التبرع المتكرر؟' },
  cancelMessage: {
    en: 'Future payments will stop. This cannot be undone, but you can set up a new gift at any time.',
    ar: 'ستتوقف الدفعات القادمة. لا يمكن التراجع عن ذلك، لكن يمكنك إنشاء تبرع جديد في أي وقت.',
  },
  cancelConfirm: { en: 'Cancel gift', ar: 'إلغاء التبرع' },
  keepSubscription: { en: 'Keep it', ar: 'الإبقاء عليه' },
  success: { en: 'Done', ar: 'تم' },
  error: { en: 'Something went wrong', ar: 'حدث خطأ' },
  canceledOk: { en: 'Your recurring gift is canceled.', ar: 'تم إلغاء تبرعك المتكرر.' },
  cancelFailed: { en: 'We could not cancel this gift. Please try again.', ar: 'تعذّر إلغاء هذا التبرع. يُرجى المحاولة مرة أخرى.' },
  downloadedOk: { en: 'Certificate downloaded.', ar: 'تم تنزيل الشهادة.' },
  downloadFailed: { en: 'We could not download the certificate. Please try again.', ar: 'تعذّر تنزيل الشهادة. يُرجى المحاولة مرة أخرى.' },
  regeneratedOk: { en: 'Certificate updated.', ar: 'تم تحديث الشهادة.' },
  regenerateFailed: { en: 'We could not update the certificate. Please try again.', ar: 'تعذّر تحديث الشهادة. يُرجى المحاولة مرة أخرى.' },
  emailedOk: { en: 'We emailed you the certificate.', ar: 'أرسلنا الشهادة إلى بريدك الإلكتروني.' },
  emailFailed: { en: 'We could not email the certificate. Please try again.', ar: 'تعذّر إرسال الشهادة بالبريد الإلكتروني. يُرجى المحاولة مرة أخرى.' },
  backToWebsite: { en: 'Back to the site', ar: 'العودة إلى الموقع' },
  loading: { en: 'Loading your donations', ar: 'جارٍ تحميل تبرعاتك' },
  seoTitle: { en: 'My donations', ar: 'تبرعاتي' },
  welcomeBack: { en: 'Welcome back, {name}', ar: 'أهلًا بعودتك، {name}' },
  welcomeBackNoName: { en: 'Welcome back', ar: 'أهلًا بعودتك' },
  lead: {
    en: 'Every gift you made while signed in, with its certificate, and the recurring gifts you can stop at any time.',
    ar: 'كل تبرع قدّمته وأنت مسجّل الدخول مع شهادته، وتبرعاتك المتكررة التي يمكنك إيقافها في أي وقت.',
  },
  donateAgain: { en: 'Donate again', ar: 'تبرّع مرة أخرى' },
  totalDonated: { en: 'Total given', ar: 'إجمالي ما تبرعت به' },
  donationsMade: { en: 'Donations', ar: 'عدد التبرعات' },
  activeSubscriptions: { en: 'Recurring gifts', ar: 'التبرعات المتكررة' },
  subscriptionsLead: { en: 'Charged automatically on schedule. Cancel any time.', ar: 'تُخصم تلقائيًا في موعدها، ويمكنك إلغاؤها في أي وقت.' },
  perInterval: { en: '{amount} / {interval}', ar: '{amount} / {interval}' },
  nextPayment: { en: 'Next payment on {date}', ar: 'الدفعة القادمة في {date}' },
  cancelGift: { en: 'Cancel gift', ar: 'إلغاء التبرع' },
  cancelGiftNamed: { en: 'Cancel gift: {name}', ar: 'إلغاء التبرع: {name}' },
  cancelling: { en: 'Cancelling…', ar: 'جارٍ الإلغاء…' },
  donationHistory: { en: 'Donation history', ar: 'سجل التبرعات' },
  historyLead: { en: 'Download or email the certificate for any gift.', ar: 'نزّل شهادة أي تبرع أو اطلب إرسالها إلى بريدك.' },
  noDonations: { en: 'No donations on this account yet', ar: 'لا توجد تبرعات في هذا الحساب بعد' },
  noDonationsLead: {
    en: 'Gifts you make while signed in appear here, each with its certificate.',
    ar: 'تظهر هنا التبرعات التي تقدّمها وأنت مسجّل الدخول، ومع كلٍّ منها شهادته.',
  },
  firstDonation: { en: 'Make your first donation', ar: 'قدّم تبرعك الأول' },
  date: { en: 'Date', ar: 'التاريخ' },
  amountCol: { en: 'Amount', ar: 'المبلغ' },
  type: { en: 'Type', ar: 'النوع' },
  certificate: { en: 'Certificate', ar: 'الشهادة' },
  downloadCertificate: { en: 'Download the certificate (PDF)', ar: 'تنزيل الشهادة (PDF)' },
  download: { en: 'Download', ar: 'تنزيل' },
  emailCertificate: { en: 'Email me the certificate', ar: 'أرسل الشهادة إلى بريدي' },
  sending: { en: 'Sending…', ar: 'جارٍ الإرسال…' },
  email: { en: 'Email it', ar: 'إرسال بالبريد' },
  help: {
    en: 'Need help with a certificate or a recurring gift? Write to {email} or call {phone}.',
    ar: 'تحتاج إلى مساعدة بخصوص شهادة أو تبرع متكرر؟ راسلنا على {email} أو اتصل على {phone}.',
  },
})

/**
 * Values stored by the payment flow (frequency, interval, status) are English
 * words. The English site shows them as stored; the Arabic site translates the
 * ones it knows and falls back to the stored value.
 */
const AR_VALUES: Record<string, string> = {
  // frequency
  'one-time': 'مرة واحدة',
  'one-time (synced)': 'مرة واحدة',
  monthly: 'شهري',
  annually: 'سنوي',
  yearly: 'سنوي',
  'recurring monthly': 'شهري متكرر',
  'recurring yearly': 'سنوي متكرر',
  manual: 'يدوي',
  // interval
  month: 'شهر',
  year: 'سنة',
  // subscription status
  active: 'نشط',
  canceled: 'ملغى',
  cancelled: 'ملغى',
  past_due: 'متأخر السداد',
  unpaid: 'غير مدفوع',
  incomplete: 'غير مكتمل',
  incomplete_expired: 'منتهي',
  trialing: 'فترة تجريبية',
  paused: 'متوقف مؤقتًا',
}

interface DashboardStats {
  total_donated: number
  donation_count: number
  active_subscriptions: number
  recent_donations: Array<{
    id: number
    amount: number
    frequency: string
    donated_at: string
  }>
}

interface Donation {
  id: number
  name: string
  email: string
  amount: number
  frequency: string
  certificate_filename: string | null
  donated_at: string
}

interface Subscription {
  id: number
  stripe_subscription_id: string
  amount: number
  purpose: string
  interval: string
  payment_day: number
  payment_month: number | null
  status: string
  created_at: string
  next_payment_date: string | null
}

const UserDashboard = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [donations, setDonations] = useState<Donation[]>([])
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [cancellingId, setCancellingId] = useState<number | null>(null)
  const [regeneratingId, setRegeneratingId] = useState<number | null>(null)
  const [emailingId, setEmailingId] = useState<number | null>(null)
  const { user, token, isAuthenticated, isAdmin, isStaff, logout } = useAuthStore()
  const navigate = useNavigate()
  const { showSuccess, showError } = useToast()
  // Called before any early return so the hook order never changes between renders.
  const { confirm, ConfirmationDialog } = useConfirmation()
  const t = useT()
  const locale = useLocale()
  const isAr = locale === 'ar'
  const fmt = useFormat()
  // English shows the stored word with a capital ("one-time" → "One-time").
  const storedValue = (value: string) =>
    isAr ? AR_VALUES[value.trim().toLowerCase()] ?? value : value.charAt(0).toUpperCase() + value.slice(1)

  useEffect(() => {
    if (isAuthenticated && token) {
      fetchDashboardData()
    }
  }, [isAuthenticated, token])

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  const handle401Error = () => {
    logout()
    navigate('/login')
  }

  const fetchDashboardData = async () => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      
      // Fetch stats
      const statsResponse = await fetch(`${API_URL}/api/user/dashboard-stats`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })
      if (statsResponse.status === 401) {
        handle401Error()
        return
      }
      if (statsResponse.ok) {
        const statsData = await statsResponse.json()
        setStats(statsData)
      }

      // Fetch donations
      const donationsResponse = await fetch(`${API_URL}/api/user/donations`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })
      if (donationsResponse.status === 401) {
        handle401Error()
        return
      }
      if (donationsResponse.ok) {
        const donationsData = await donationsResponse.json()
        setDonations(donationsData)
      }

      // Fetch subscriptions
      const subscriptionsResponse = await fetch(`${API_URL}/api/user/subscriptions`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })
      if (subscriptionsResponse.status === 401) {
        handle401Error()
        return
      }
      if (subscriptionsResponse.ok) {
        const subscriptionsData = await subscriptionsResponse.json()
        setSubscriptions(subscriptionsData)
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleCancelSubscription = async (subscriptionId: number) => {
    const confirmed = await confirm({
      title: t(M.cancelTitle),
      message: t(M.cancelMessage),
      confirmText: t(M.cancelConfirm),
      cancelText: t(M.keepSubscription),
      variant: 'warning'
    })
    if (!confirmed) {
      return
    }

    setCancellingId(subscriptionId)
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/user/cancel-subscription/${subscriptionId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })

      if (response.status === 401) {
        handle401Error()
        return
      }

      if (response.ok) {
        showSuccess(t(M.success), t(M.canceledOk))
        fetchDashboardData() // Refresh data
      } else {
        const error = await response.json()
        showError(t(M.error), (!isAr && error.detail) || t(M.cancelFailed))
      }
    } catch (error) {
      showError(t(M.error), t(M.cancelFailed))
    } finally {
      setCancellingId(null)
    }
  }

  const handleDownloadCertificate = async (donationId: number) => {
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/user/certificate/${donationId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })

      if (response.status === 401) {
        handle401Error()
        return
      }

      if (response.ok) {
        const blob = await response.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `donation_certificate_${donationId}.pdf`
        document.body.appendChild(a)
        a.click()
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
        showSuccess(t(M.success), t(M.downloadedOk))
      } else {
        const error = await response.json()
        showError(t(M.error), (!isAr && error.detail) || t(M.downloadFailed))
      }
    } catch (error) {
      showError(t(M.error), t(M.downloadFailed))
    }
  }

  const handleRegenerateCertificate = async (donationId: number) => {
    setRegeneratingId(donationId)
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/user/regenerate-certificate/${donationId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })

      if (response.status === 401) {
        handle401Error()
        return
      }

      if (response.ok) {
        showSuccess(t(M.success), t(M.regeneratedOk))
        fetchDashboardData() // Refresh data
      } else {
        const error = await response.json()
        showError(t(M.error), (!isAr && error.detail) || t(M.regenerateFailed))
      }
    } catch (error) {
      showError(t(M.error), t(M.regenerateFailed))
    } finally {
      setRegeneratingId(null)
    }
  }

  const handleEmailCertificate = async (donationId: number) => {
    setEmailingId(donationId)
    try {
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'
      const response = await fetch(`${API_URL}/api/user/email-certificate/${donationId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })

      if (response.status === 401) {
        handle401Error()
        return
      }

      if (response.ok) {
        showSuccess(t(M.success), t(M.emailedOk))
      } else {
        const error = await response.json()
        showError(t(M.error), (!isAr && error.detail) || t(M.emailFailed))
      }
    } catch (error) {
      showError(t(M.error), t(M.emailFailed))
    } finally {
      setEmailingId(null)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  const [helpBefore, helpRest = ''] = t(M.help).split('{email}')
  const [helpMiddle, helpAfter = ''] = helpRest.split('{phone}')

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(fmt.tag, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }


  // Amounts here are dollars, not cents. English keeps its original rendering.
  const formatMoney = (value: number) =>
    isAr
      ? fmt.money(Math.round(value * 100), { decimals: true })
      : `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  // This page renders outside the site layout (no header), so it carries its own way back.
  const topBar = (
    <div className="border-b border-gray-200 bg-white">
      <div className="section-container flex items-center justify-between gap-4 py-3">
        <Link to="/" className="inline-flex items-center rounded-lg">
          <img src="/logo.png" alt={t(C.homeLogoAlt)} width={48} height={48} className="h-12 w-12 object-contain" />
        </Link>
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-primary-700 hover:bg-primary-50 hover:text-primary-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t(M.backToWebsite)}
        </Link>
      </div>
    </div>
  )

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white">
        {topBar}
        <div className="flex items-center justify-center py-32" role="status">
          <Loader2 className="h-10 w-10 animate-spin text-primary-600" aria-hidden="true" />
          <span className="sr-only">{t(M.loading)}</span>
        </div>
      </div>
    )
  }

  // Figures only when there is something to count: a zero is not news.
  const showStats = Boolean(stats && stats.donation_count > 0)

  return (
    <div className="min-h-screen bg-white">
      <SEOHead title={t(M.seoTitle)} canonicalPath="/dashboard" noindex />
      {topBar}

      <PageHeader
        eyebrow={user?.name ? t(M.welcomeBack, { name: user.name }) : t(M.welcomeBackNoName)}
        title={t(C.myDonations)}
        description={t(M.lead)}
        actions={(
          <>
            <Link to="/donate" className="btn-primary gap-2">
              <Heart className="h-4 w-4" aria-hidden="true" /> {donations.length > 0 ? t(M.donateAgain) : t(C.donate)}
            </Link>
            {isStaff && (
              <button type="button" onClick={() => navigate('/admin')} className="btn-secondary gap-2">
                <Shield className="h-4 w-4" aria-hidden="true" />
                {isAdmin ? t(C.adminConsole) : t(C.managerConsole)}
              </button>
            )}
            <button type="button" onClick={handleLogout} className="btn-ghost gap-2">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {t(C.logOut)}
            </button>
          </>
        )}
      >
        {user?.email && <p className="mt-2 text-sm text-gray-600 break-all"><span dir="ltr">{user.email}</span></p>}
      </PageHeader>

      <div className="section-container space-y-10 py-10 sm:py-14">
        {showStats && stats && (
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="card">
              <dt className="text-sm text-gray-600">{t(M.totalDonated)}</dt>
              <dd className="mt-1 font-heading text-2xl font-semibold text-primary-950 sm:text-3xl">{formatMoney(stats.total_donated)}</dd>
            </div>
            <div className="card">
              <dt className="text-sm text-gray-600">{t(M.donationsMade)}</dt>
              <dd className="mt-1 font-heading text-2xl font-semibold text-primary-950 sm:text-3xl">{isAr ? fmt.number(stats.donation_count) : stats.donation_count}</dd>
            </div>
            {stats.active_subscriptions > 0 && (
              <div className="card col-span-2 sm:col-span-1">
                <dt className="text-sm text-gray-600">{t(M.activeSubscriptions)}</dt>
                <dd className="mt-1 font-heading text-2xl font-semibold text-primary-950 sm:text-3xl">{isAr ? fmt.number(stats.active_subscriptions) : stats.active_subscriptions}</dd>
              </div>
            )}
          </dl>
        )}

        {/* Recurring gifts */}
        {subscriptions.length > 0 && (
          <section aria-labelledby="dashboard-subscriptions">
            <h2 id="dashboard-subscriptions" className="text-2xl font-semibold text-primary-950">
              {t(M.activeSubscriptions)}
            </h2>
            <p className="mt-1 text-gray-600">{t(M.subscriptionsLead)}</p>
            <ul className="mt-5 grid gap-4 md:grid-cols-2">
              {subscriptions.map((subscription) => (
                <li key={subscription.id} className="card flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 break-words font-semibold text-gray-900">{subscription.purpose}</h3>
                    <span className={subscription.status === 'active' ? 'badge-success' : 'badge-warning'}>
                      {storedValue(subscription.status)}
                    </span>
                  </div>
                  <div className="space-y-1 text-sm text-gray-600">
                    <p className="text-lg font-semibold text-gray-900">
                      {t(M.perInterval, {
                        amount: isAr ? formatMoney(subscription.amount) : `$${subscription.amount}`,
                        interval: isAr ? storedValue(subscription.interval) : subscription.interval,
                      })}
                    </p>
                    {subscription.next_payment_date && (
                      <p>{t(M.nextPayment, { date: formatDate(subscription.next_payment_date) })}</p>
                    )}
                  </div>
                  <div className="mt-auto border-t border-gray-100 pt-4">
                    <button
                      type="button"
                      onClick={() => handleCancelSubscription(subscription.id)}
                      disabled={cancellingId === subscription.id}
                      aria-label={t(M.cancelGiftNamed, { name: subscription.purpose })}
                      className="btn btn-sm gap-1.5 text-red-700 hover:bg-red-50"
                    >
                      {cancellingId === subscription.id ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          {t(M.cancelling)}
                        </>
                      ) : (
                        <>
                          <X className="h-4 w-4" aria-hidden="true" />
                          {t(M.cancelGift)}
                        </>
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Donation history */}
        <section aria-labelledby="dashboard-history">
          <h2 id="dashboard-history" className="text-2xl font-semibold text-primary-950">
            {t(M.donationHistory)}
          </h2>
          {donations.length > 0 && <p className="mt-1 text-gray-600">{t(M.historyLead)}</p>}
          {donations.length === 0 ? (
            <div className="card-tinted mt-5 py-10 text-center">
              <p className="font-semibold text-gray-900">{t(M.noDonations)}</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-gray-600">{t(M.noDonationsLead)}</p>
              <Link to="/donate" className="btn-primary mt-5">{t(M.firstDonation)}</Link>
            </div>
          ) : (
            <div className="card mt-5 overflow-x-auto p-0">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-sand-50">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-gray-600 sm:px-6">
                      {t(M.date)}
                    </th>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-gray-600 sm:px-6">
                      {t(M.amountCol)}
                    </th>
                    <th scope="col" className="hidden px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-gray-600 sm:table-cell sm:px-6">
                      {t(M.type)}
                    </th>
                    <th scope="col" className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wider text-gray-600 sm:px-6">
                      {t(M.certificate)}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {donations.map((donation) => (
                    <tr key={donation.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-900 sm:px-6">
                        {formatDate(donation.donated_at)}
                        <span className="block text-xs text-gray-500 sm:hidden">{storedValue(donation.frequency)}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-gray-900 sm:px-6">
                        {formatMoney(donation.amount)}
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-sm text-gray-600 sm:table-cell sm:px-6">
                        {storedValue(donation.frequency)}
                      </td>
                      <td className="px-2 py-1 text-sm sm:px-4">
                        {/* Certificates are generated on the fly, so they're always available.
                            Icon-only on phones; the text stays for screen readers. */}
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadCertificate(donation.id)}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full px-2 font-medium text-primary-700 hover:bg-primary-50 hover:text-primary-900 sm:px-3"
                            title={t(M.downloadCertificate)}
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">{t(M.download)}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEmailCertificate(donation.id)}
                            disabled={emailingId === donation.id}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full px-2 font-medium text-primary-700 hover:bg-primary-50 hover:text-primary-900 disabled:opacity-50 sm:px-3"
                            title={t(M.emailCertificate)}
                          >
                            {emailingId === donation.id ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                <span className="sr-only sm:not-sr-only">{t(M.sending)}</span>
                              </>
                            ) : (
                              <>
                                <Mail className="h-4 w-4" aria-hidden="true" />
                                <span className="sr-only sm:not-sr-only">{t(M.email)}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="text-sm text-gray-600">
          {helpBefore}
          <a href={`mailto:${ORG.email}`} dir="ltr" className="link">{ORG.email}</a>
          {helpMiddle}
          <a href={ORG.phoneHref} dir="ltr" className="link ltr-nums">{ORG.phoneDisplay}</a>
          {helpAfter}
        </p>
      </div>

      <ConfirmationDialog />
    </div>
  )
}

export default UserDashboard
