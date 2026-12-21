import { Fragment, useState, useEffect, type ReactNode } from 'react'
import { useForm, type FieldErrors } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router-dom'
import { useStripe, useElements } from '@stripe/react-stripe-js'
import {
  AlertCircle, ArrowRight, BadgeCheck, Calculator, Heart, Lock, Mail, Phone, Repeat, RotateCcw, ShieldCheck,
} from 'lucide-react'
import { PROMISE } from '../components/home/WhoWeAre'
import { clsx } from 'clsx'
import { donationsAPI } from '../utils/api'
import { useAuthStore } from '../store/authStore'
import { useToast } from '../contexts/ToastContext'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import DonationDestination, {
  FIXED_GIVING_TYPES, StepTitle, purposeOf, type Destination, type FixedGivingType,
} from '../components/DonationDestination'
import { defineMessages, useFormat, useT, type Message } from '../i18n'
import { C } from '../i18n/common'
import { ORG } from '../utils/org'

const M = defineMessages({
  seoTitle: { en: 'Donate your zakat or sadaqah online', ar: 'تبرّع بزكاتك أو صدقتك عبر الإنترنت' },
  seoDescription: {
    en: 'Give your zakat or sadaqah to MyZakat, a US 501(c)(3) nonprofit. Pay securely on Stripe, once or every month, and get your tax receipt by email.',
    ar: 'أدِّ زكاتك أو صدقتك عبر MyZakat، المؤسسة الأمريكية غير الربحية المسجّلة وفق البند \u2066501(c)(3)\u2069. ادفع بأمان عبر Stripe مرة واحدة أو شهريًا، ويصلك إيصالك الضريبي بالبريد الإلكتروني.',
  },
  title: { en: 'Make a donation', ar: 'قدّم تبرعك' },
  lead: {
    en: 'Choose an amount and where it should go. You pay on Stripe’s secure page, and your tax receipt arrives by email.',
    ar: 'اختر المبلغ والوجهة التي تريدها لتبرعك. تدفع على صفحة Stripe الآمنة، ويصلك إيصالك الضريبي بالبريد الإلكتروني.',
  },

  // Toasts
  paymentLoadingTitle: { en: 'The payment page is still loading', ar: 'صفحة الدفع لم تكتمل بعد' },
  paymentLoadingBody: { en: 'Please wait a moment and try again.', ar: 'يُرجى الانتظار لحظة ثم المحاولة مرة أخرى.' },
  invalidAmountTitle: { en: 'Choose an amount', ar: 'اختر مبلغ التبرع' },
  invalidAmountBody: {
    en: 'The smallest donation we can take is $1.',
    ar: 'أقل مبلغ يمكننا قبوله هو دولار واحد.',
  },
  redirectFailedTitle: { en: 'We could not open the payment page', ar: 'تعذّر فتح صفحة الدفع' },
  redirectFailedBody: {
    en: 'Please try again. You have not been charged.',
    ar: 'يُرجى المحاولة مرة أخرى، ولم يُخصم منك أي مبلغ.',
  },
  paymentFailedTitle: { en: 'Something went wrong', ar: 'حدث خطأ ما' },
  paymentFailedBody: {
    en: 'Please try again, or email us at {email}. You have not been charged.',
    ar: 'يُرجى المحاولة مرة أخرى أو مراسلتنا على \u2066{email}\u2069، ولم يُخصم منك أي مبلغ.',
  },
  nameRequiredTitle: { en: 'Your name is missing', ar: 'الاسم مطلوب' },
  nameRequiredBody: { en: 'We print it on your tax receipt.', ar: 'نحتاجه لكتابته على إيصالك الضريبي.' },
  emailRequiredTitle: { en: 'Check your email address', ar: 'تحقّق من بريدك الإلكتروني' },
  emailRequiredBody: { en: 'We send your tax receipt there.', ar: 'نرسل إليه إيصالك الضريبي.' },

  // Step 1: amount and frequency
  step1: { en: 'How much would you like to give?', ar: 'كم تودّ أن تتبرع؟' },
  amountGroup: { en: 'Suggested amounts', ar: 'مبالغ مقترحة' },
  customAmountLabel: { en: 'Amount in US dollars', ar: 'المبلغ بالدولار الأمريكي' },
  customAmountPlaceholder: { en: 'Or type another amount', ar: 'أو اكتب مبلغًا آخر' },
  amountMissing: { en: 'Choose or enter an amount.', ar: 'اختر مبلغًا أو أدخله.' },
  amountMin: { en: 'The smallest donation is $1.', ar: 'أقل مبلغ للتبرع دولار واحد.' },
  amountInvalid: { en: 'Enter an amount in dollars, like 75.', ar: 'أدخل المبلغ بالدولار، مثل 75.' },
  scheduleMonthly: {
    en: 'Your first gift is charged today, then on the same date each month until you cancel.',
    ar: 'يُخصم تبرعك الأول اليوم، ثم في التاريخ نفسه من كل شهر حتى تلغيه.',
  },
  scheduleAnnually: {
    en: 'Your first gift is charged today, then on the same date each year until you cancel.',
    ar: 'يُخصم تبرعك الأول اليوم، ثم في التاريخ نفسه من كل عام حتى تلغيه.',
  },

  // Step 3: donor
  step3: { en: 'Where should we send your receipt?', ar: 'إلى أين نرسل إيصالك؟' },
  fullName: { en: 'Full name', ar: 'الاسم الكامل' },
  fullNameMissing: { en: 'Enter your full name.', ar: 'أدخل اسمك الكامل.' },
  fullNameHint: { en: 'As it should appear on your tax receipt.', ar: 'كما تريده أن يظهر على إيصالك الضريبي.' },
  email: { en: 'Email address', ar: 'البريد الإلكتروني' },
  emailMissing: { en: 'Enter your email address.', ar: 'أدخل بريدك الإلكتروني.' },
  emailInvalid: { en: 'Enter a valid email address, like name@example.com.', ar: 'أدخل بريدًا إلكترونيًا صحيحًا، مثل name@example.com.' },
  emailHint: { en: 'Your tax receipt goes here. We never share it.', ar: 'نرسل إليه إيصالك الضريبي، ولا نشاركه مع أحد.' },

  // Submit
  processing: { en: 'Opening the secure payment page…', ar: 'جارٍ فتح صفحة الدفع الآمنة…' },
  donateOnce: { en: 'Donate {amount}', ar: 'تبرّع بـ {amount}' },
  donateMonthly: { en: 'Donate {amount} a month', ar: 'تبرّع بـ {amount} شهريًا' },
  donateYearly: { en: 'Donate {amount} a year', ar: 'تبرّع بـ {amount} سنويًا' },
  proceed: { en: 'Continue to payment', ar: 'المتابعة إلى الدفع' },
  stripeNote: {
    en: 'You’ll pay on Stripe’s secure page. We never see or store your card number.',
    ar: 'ستُكمل الدفع على صفحة Stripe الآمنة، ولا نطّلع على رقم بطاقتك ولا نحتفظ به.',
  },

  // Sidebar: protection
  protectedTitle: { en: 'Your donation is protected', ar: 'تبرعك في أمان' },
  nonprofit: {
    en: '{name} is a {code} nonprofit, EIN {ein}. Donations are tax-deductible as allowed by law.',
    ar: 'MyZakat ({name}) مؤسسة غير ربحية مسجّلة وفق البند {code}، ورقمها الضريبي {ein}. والتبرعات قابلة للخصم الضريبي في حدود ما يسمح به القانون.',
  },
  stripe: {
    en: 'Card payments are processed by Stripe on its own secure page.',
    ar: 'تُعالَج المدفوعات بالبطاقة عبر Stripe على صفحته الآمنة.',
  },
  receipt: {
    en: 'Your tax receipt is emailed to you once the payment goes through.',
    ar: 'يصلك إيصالك الضريبي بالبريد الإلكتروني فور إتمام الدفع.',
  },
  cancel: {
    en: 'Cancel a monthly or yearly gift any time, from your account or by emailing us.',
    ar: 'يمكنك إلغاء التبرع الشهري أو السنوي في أي وقت، من حسابك أو بمراسلتنا.',
  },
  mistake: {
    en: 'Gave by mistake? Email us within 30 days and we will review it.',
    ar: 'تبرعت عن طريق الخطأ؟ راسلنا خلال 30 يومًا وسننظر في طلبك.',
  },
  policy: { en: 'Read our donation policy', ar: 'اقرأ سياسة التبرعات' },

  // Sidebar: zakat
  zakatTitle: { en: 'Paying your zakat?', ar: 'هل تؤدي زكاتك؟' },
  zakatBody: {
    en: 'Tick “This is my zakat” in step 2, and we will give it only to people eligible to receive zakat.',
    ar: 'اختر «هذا التبرع من زكاتي» في الخطوة الثانية، ولن نصرفه إلا لمن تحق لهم الزكاة.',
  },
  zakatCalc: { en: 'Work out what you owe', ar: 'احسب مقدار زكاتك' },

  // Sidebar: contact
  questionsTitle: { en: 'Questions before you give?', ar: 'لديك سؤال قبل أن تتبرع؟' },
  questionsBody: { en: 'Write to us or call us.', ar: 'راسلنا أو اتصل بنا.' },
})

/** The radio value stays English (it drives the Stripe interval); only the label is translated. */
const FREQUENCIES: { value: 'One-Time' | 'Monthly' | 'Annually'; label: Message }[] = [
  { value: 'One-Time', label: C.oneTime },
  { value: 'Monthly', label: C.monthly },
  { value: 'Annually', label: C.annually },
]

const QUICK_AMOUNTS = [25, 50, 100, 250, 500, 1000]

interface DonationForm {
  name: string
  email: string
  amount: number
  frequency: string
}

const errorInput = 'border-red-500 focus:ring-red-500 focus:border-red-500'

/** A left-to-right code (EIN, 501(c)(3)) kept whole and in order inside Arabic text. */
const Ltr = ({ children }: { children: ReactNode }) => (
  <span dir="ltr" className="whitespace-nowrap [unicode-bidi:isolate]">{children}</span>
)

/** Fill {placeholders} in a translated sentence with elements instead of strings. */
const fill = (text: string, parts: Record<string, ReactNode>): ReactNode[] =>
  text.split(/(\{\w+\})/).map((chunk, i) => {
    const key = chunk.match(/^\{(\w+)\}$/)?.[1]
    return key && key in parts ? <Fragment key={i}>{parts[key]}</Fragment> : chunk
  })

const Donate = () => {
  const [searchParams] = useSearchParams()
  const [isProcessing, setIsProcessing] = useState(false)
  const { isAuthenticated, user } = useAuthStore()
  const { showError } = useToast()
  const t = useT()
  const { money } = useFormat()

  // Get amount from URL params (supports both 'amount' and 'zakat_amount' for backward compatibility)
  const urlAmount = searchParams.get('amount') || searchParams.get('zakat_amount')
  const urlFrequency = searchParams.get('frequency')
  const urlPurpose = searchParams.get('purpose')
  // One question replaces "Purpose" + "Project": where the money goes. What
  // ?purpose= used to say is split by meaning: a giving type (Zakat, or an
  // obligation from a calculator) or a cause (a program, an urgent need, a
  // pop-up). A project card links with ?project=<slug>.
  const purposeParam = (urlPurpose || '').trim()
  const urlProject = searchParams.get('project') || purposeParam || null
  const [givingType, setGivingType] = useState<FixedGivingType | null>(
    purposeParam in FIXED_GIVING_TYPES ? (purposeParam as FixedGivingType) : null)
  const [isZakat, setIsZakat] = useState(
    purposeParam === 'Zakat' || Boolean(searchParams.get('zakat_amount')))
  const cause = purposeParam && !(purposeParam in FIXED_GIVING_TYPES)
    && !['Zakat', 'General Donation'].includes(purposeParam) ? purposeParam : null
  const [destination, setDestination] = useState<Destination>(
    cause ? { kind: 'cause', title: cause } : { kind: 'general' })

  // Marketing attribution — captured from inbound campaign links so we can
  // forward them through Stripe and credit the originating campaign on the
  // donation webhook. Read once on mount and persist in sessionStorage so
  // they survive form re-submits and back/forward navigation.
  const getAttribution = () => {
    const fromUrl = (k: string) => searchParams.get(k) || ''
    const stored = (() => {
      try { return JSON.parse(sessionStorage.getItem('myzakat_attribution') || '{}') }
      catch { return {} as Record<string, string> }
    })()
    const merged = {
      utm_source: fromUrl('utm_source') || stored.utm_source || '',
      utm_medium: fromUrl('utm_medium') || stored.utm_medium || '',
      utm_campaign: fromUrl('utm_campaign') || stored.utm_campaign || '',
      utm_content: fromUrl('utm_content') || stored.utm_content || '',
    }
    if (merged.utm_source || merged.utm_campaign) {
      try { sessionStorage.setItem('myzakat_attribution', JSON.stringify(merged)) } catch { /* ignore */ }
    }
    return merged
  }
  const attribution = getAttribution()

  const parsedUrlAmount = urlAmount ? parseFloat(urlAmount) : NaN
  const initialAmount = !isNaN(parsedUrlAmount) && parsedUrlAmount > 0 ? parsedUrlAmount : undefined
  const [selectedAmount, setSelectedAmount] = useState<number | null>(initialAmount ?? null)

  const stripe = useStripe()
  const elements = useElements()

  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm<DonationForm>({
    defaultValues: {
      name: '',
      email: '',
      // Empty until the donor picks or types an amount: never a "0" to delete first.
      amount: initialAmount,
      frequency: urlFrequency && FREQUENCIES.some((f) => f.value === urlFrequency) ? urlFrequency : 'One-Time',
    }
  })

  // Pre-fill amount and frequency from URL params
  useEffect(() => {
    if (urlAmount) {
      const amount = parseFloat(urlAmount)
      if (!isNaN(amount) && amount > 0) {
        setValue('amount', amount)
        setSelectedAmount(amount)
      }
    }
    if (urlFrequency && FREQUENCIES.some((f) => f.value === urlFrequency)) {
      setValue('frequency', urlFrequency)
    }
  }, [urlAmount, urlFrequency, setValue])

  // Pre-fill form with user data if logged in
  useEffect(() => {
    if (isAuthenticated && user) {
      if (user.name) {
        setValue('name', user.name)
      }
      if (user.email) {
        setValue('email', user.email)
      }
    }
  }, [isAuthenticated, user, setValue])

  // Scroll to top when page loads (especially when coming from sticky bar)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const frequency = watch('frequency')
  const watchedAmount = watch('amount')
  const hasAmount = typeof watchedAmount === 'number' && !isNaN(watchedAmount) && watchedAmount >= 1
  const recurring = frequency === 'Monthly' || frequency === 'Annually'

  const amountField = register('amount', {
    required: t(M.amountMissing),
    min: { value: 1, message: t(M.amountMin) },
    valueAsNumber: true,
  })

  const onSubmit = async (data: DonationForm) => {
    if (!stripe || !elements) {
      showError(t(M.paymentLoadingTitle), t(M.paymentLoadingBody))
      return
    }

    if (!data.amount || data.amount < 1) {
      showError(t(M.invalidAmountTitle), t(M.invalidAmountBody))
      return
    }

    // Marketing attribution: forward UTMs captured from the inbound campaign
    // link through Stripe metadata so the webhook can credit the campaign.
    const attributionPayload = {
      utm_source: attribution.utm_source || undefined,
      utm_medium: attribution.utm_medium || undefined,
      utm_campaign: attribution.utm_campaign || undefined,
      utm_content: attribution.utm_content || undefined,
    }

    const purpose = purposeOf(destination, isZakat, givingType)
    const fundraisingProjectId = destination.kind === 'project' ? destination.id : undefined

    setIsProcessing(true)
    try {
      if (data.frequency === 'Monthly' || data.frequency === 'Annually') {
        // Create subscription
        const session = await donationsAPI.createSubscription({
          amount: data.amount,
          name: data.name,
          email: data.email,
          purpose,
          interval: data.frequency === 'Monthly' ? 'month' : 'year',
          payment_day: 1,  // Default to 1st of month
          payment_month: undefined,  // Not used anymore
          fundraising_project_id: fundraisingProjectId,
          ...attributionPayload,
        })

        // Redirect to Stripe Checkout
        const { error } = await stripe.redirectToCheckout({
          sessionId: session.id
        })

        if (error) {
          showError(t(M.redirectFailedTitle), error.message || t(M.redirectFailedBody))
        }
      } else {
        // Create one-time payment session
        const session = await donationsAPI.createPaymentSession({
          amount: data.amount,
          name: data.name,
          email: data.email,
          purpose,
          frequency: data.frequency,
          fundraising_project_id: fundraisingProjectId,
          ...attributionPayload,
        })

        // Redirect to Stripe Checkout
        const { error } = await stripe.redirectToCheckout({
          sessionId: session.id
        })

        if (error) {
          showError(t(M.redirectFailedTitle), error.message || t(M.redirectFailedBody))
        }
      }
    } catch (error: any) {
      const message =
        error?.response?.data?.detail ||
        error?.message ||
        t(M.paymentFailedBody, { email: ORG.email })
      showError(t(M.paymentFailedTitle), message)
    } finally {
      setIsProcessing(false)
    }
  }

  // Show validation errors via toast when form submit is blocked, in the
  // order the fields appear on the page.
  const onFormError = (formErrors: FieldErrors<DonationForm>) => {
    if (formErrors.amount) {
      showError(t(M.invalidAmountTitle), t(M.amountMissing))
    } else if (formErrors.name) {
      showError(t(M.nameRequiredTitle), t(M.nameRequiredBody))
    } else if (formErrors.email) {
      showError(t(M.emailRequiredTitle), t(M.emailRequiredBody))
    }
  }

  const submitLabel = () => {
    if (!hasAmount) return t(M.proceed)
    const amount = money(Math.round(watchedAmount * 100))
    if (frequency === 'Monthly') return t(M.donateMonthly, { amount })
    if (frequency === 'Annually') return t(M.donateYearly, { amount })
    return t(M.donateOnce, { amount })
  }

  const protections = [
    { Icon: Heart, text: `${t(PROMISE.figure)} ${t(PROMISE.line)} ${t(PROMISE.detail)}` },
    {
      Icon: BadgeCheck,
      text: fill(t(M.nonprofit), { name: ORG.legalName, code: <Ltr>501(c)(3)</Ltr>, ein: <Ltr>{ORG.ein}</Ltr> }),
    },
    { Icon: Lock, text: t(M.stripe) },
    { Icon: Mail, text: t(M.receipt) },
    { Icon: Repeat, text: t(M.cancel) },
    { Icon: RotateCcw, text: t(M.mistake) },
  ]

  return (
    <div className="bg-white">
      <SEOHead
        title={t(M.seoTitle)}
        description={t(M.seoDescription)}
        canonicalPath="/donate"
      />
      <PageHeader
        title={t(M.title)}
        description={t(M.lead)}
        crumbLabel={t(C.donate)}
      />

      <div className="section-container py-10 sm:py-14">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] xl:gap-12">
          {/* The form, in three numbered steps. */}
          <div className="card self-start p-5 sm:p-8">
            <form onSubmit={handleSubmit(onSubmit, onFormError)} noValidate className="space-y-10">
              {/* 1. Amount and frequency */}
              <section aria-labelledby="donate-step-1" className="space-y-5">
                <StepTitle n={1} id="donate-step-1">{t(M.step1)}</StepTitle>

                <fieldset className="min-w-0">
                  <legend className="sr-only">{t(C.frequency)}</legend>
                  <div className="grid grid-cols-3 gap-1 rounded-full bg-sand-100 p-1">
                    {FREQUENCIES.map(({ value, label }) => (
                      <label
                        key={value}
                        className={clsx(
                          'relative flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-2 text-sm font-semibold transition-colors sm:text-base',
                          'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary-600',
                          frequency === value
                            ? 'bg-white text-primary-950 shadow-sm ring-1 ring-gray-200'
                            : 'text-gray-700 hover:text-primary-900',
                        )}
                      >
                        {/* The real radio covers the segment: clickable, focusable, checkable. */}
                        <input
                          type="radio"
                          value={value}
                          data-testid={`donate-freq-${value.toLowerCase()}`}
                          {...register('frequency')}
                          className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-full opacity-0"
                        />
                        <span>{t(label)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div>
                  <div role="group" aria-label={t(M.amountGroup)} className="grid grid-cols-3 gap-2.5 sm:grid-cols-6 sm:gap-3">
                    {QUICK_AMOUNTS.map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        data-testid={`donate-amount-${amount}`}
                        aria-pressed={selectedAmount === amount}
                        onClick={() => {
                          setSelectedAmount(amount)
                          setValue('amount', amount, { shouldValidate: true })
                        }}
                        className={clsx(
                          'min-h-[48px] rounded-xl border px-2 text-base font-semibold transition-colors',
                          selectedAmount === amount
                            ? 'border-primary-800 bg-primary-900 text-white'
                            : 'border-gray-300 bg-white text-gray-900 hover:border-primary-400 hover:bg-primary-50',
                        )}
                      >
                        {money(amount * 100)}
                      </button>
                    ))}
                  </div>

                  <label htmlFor="donate-amount" className="label mt-4">{t(M.customAmountLabel)}</label>
                  <div className="relative">
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-4 text-lg text-gray-500">
                      $
                    </span>
                    <input
                      id="donate-amount"
                      type="number"
                      step="0.01"
                      min="1"
                      inputMode="decimal"
                      placeholder={t(M.customAmountPlaceholder)}
                      data-testid="donate-amount-input"
                      aria-invalid={errors.amount ? true : undefined}
                      aria-describedby={errors.amount ? 'donate-amount-error' : undefined}
                      {...amountField}
                      onChange={(e) => {
                        amountField.onChange(e)
                        const value = parseFloat(e.target.value)
                        setSelectedAmount(isNaN(value) ? null : value)
                      }}
                      className={clsx('input-field ps-9 text-lg', errors.amount && errorInput)}
                    />
                  </div>
                  {errors.amount && (
                    <p id="donate-amount-error" className="field-error">
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {errors.amount.message || t(M.amountInvalid)}
                    </p>
                  )}
                </div>

                {recurring && (
                  <p className="flex items-start gap-2 rounded-xl bg-primary-50 px-4 py-3 text-sm text-primary-900">
                    <Repeat className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    {t(frequency === 'Monthly' ? M.scheduleMonthly : M.scheduleAnnually)}
                  </p>
                )}
              </section>

              {/* 2. Where it goes, and whether it is zakat */}
              <div className="border-t border-gray-100 pt-8">
                <DonationDestination
                  step={2}
                  value={destination}
                  onChange={setDestination}
                  cause={cause}
                  preselect={urlProject}
                  isZakat={isZakat}
                  onZakatChange={setIsZakat}
                  givingType={givingType}
                  onClearGivingType={() => setGivingType(null)}
                />
              </div>

              {/* 3. Donor */}
              <section aria-labelledby="donate-step-3" className="space-y-5 border-t border-gray-100 pt-8">
                <StepTitle n={3} id="donate-step-3">{t(M.step3)}</StepTitle>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div>
                    <label htmlFor="donate-name" className="label">{t(M.fullName)}</label>
                    <input
                      id="donate-name"
                      type="text"
                      data-testid="donate-name"
                      autoComplete="name"
                      aria-required="true"
                      aria-invalid={errors.name ? true : undefined}
                      aria-describedby={errors.name ? 'donate-name-error' : 'donate-name-hint'}
                      {...register('name', { required: t(M.fullNameMissing) })}
                      className={clsx('input-field', errors.name && errorInput)}
                    />
                    {errors.name ? (
                      <p id="donate-name-error" className="field-error">
                        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {errors.name.message}
                      </p>
                    ) : (
                      <p id="donate-name-hint" className="help-text">{t(M.fullNameHint)}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="donate-email" className="label">{t(M.email)}</label>
                    <input
                      id="donate-email"
                      type="email"
                      data-testid="donate-email"
                      autoComplete="email"
                      aria-required="true"
                      aria-invalid={errors.email ? true : undefined}
                      aria-describedby={errors.email ? 'donate-email-error' : 'donate-email-hint'}
                      {...register('email', {
                        required: t(M.emailMissing),
                        pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: t(M.emailInvalid) }
                      })}
                      className={clsx('input-field', errors.email && errorInput)}
                    />
                    {errors.email ? (
                      <p id="donate-email-error" className="field-error">
                        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {errors.email.message}
                      </p>
                    ) : (
                      <p id="donate-email-hint" className="help-text">{t(M.emailHint)}</p>
                    )}
                  </div>
                </div>
              </section>

              {/* Pay */}
              <div className="border-t border-gray-100 pt-8">
                <button
                  type="submit"
                  data-testid="donate-submit"
                  disabled={isProcessing}
                  className="btn-primary btn-lg w-full gap-2"
                >
                  {isProcessing ? (
                    <>
                      <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                      {t(M.processing)}
                    </>
                  ) : (
                    <>
                      <Lock className="h-5 w-5" aria-hidden="true" />
                      <span>{submitLabel()}</span>
                    </>
                  )}
                </button>
                <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-sm text-gray-600">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
                  {t(M.stripeNote)}
                </p>
              </div>
            </form>
          </div>

          {/* Sidebar: what happens to the gift, why it is safe, zakat, contact. */}
          <aside className="space-y-6">
            <GiftJourney variant="compact" headingId="donate-journey-title" />

            <section aria-labelledby="donate-protected-title" className="card">
              <h2 id="donate-protected-title" className="flex items-center gap-2 font-heading text-lg font-semibold text-primary-950">
                <ShieldCheck className="h-5 w-5 text-accent-700" aria-hidden="true" />
                {t(M.protectedTitle)}
              </h2>
              <ul className="mt-4 space-y-3 text-sm leading-relaxed text-gray-700">
                {protections.map(({ Icon, text }, i) => (
                  <li key={i} className="flex gap-3">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
              <Link to="/donation-policy" className="link mt-4 inline-flex items-center gap-1 text-sm">
                {t(M.policy)} <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </section>

            <section aria-labelledby="donate-zakat-title" className="card-tinted">
              <h2 id="donate-zakat-title" className="font-heading text-lg font-semibold text-primary-950">{t(M.zakatTitle)}</h2>
              <p className="mt-2 text-sm leading-relaxed text-gray-700">{t(M.zakatBody)}</p>
              <Link to="/zakat-calculator" className="link mt-3 inline-flex items-center gap-1.5 text-sm">
                <Calculator aria-hidden="true" className="h-4 w-4" /> {t(M.zakatCalc)}
              </Link>
            </section>

            <section aria-labelledby="donate-questions-title" className="px-1">
              <h2 id="donate-questions-title" className="font-heading text-lg font-semibold text-primary-950">{t(M.questionsTitle)}</h2>
              <p className="mt-1 text-sm text-gray-600">{t(M.questionsBody)}</p>
              <ul className="mt-3 space-y-1 text-sm">
                <li>
                  <a href={`mailto:${ORG.email}`} className="inline-flex min-h-[44px] items-center gap-2 font-medium text-primary-800 hover:underline">
                    <Mail className="h-4 w-4 text-accent-700" aria-hidden="true" />
                    <span className="ltr-nums">{ORG.email}</span>
                  </a>
                </li>
                <li>
                  <a href={ORG.phoneHref} className="inline-flex min-h-[44px] items-center gap-2 font-medium text-primary-800 hover:underline">
                    <Phone className="h-4 w-4 text-accent-700" aria-hidden="true" />
                    <span className="ltr-nums">{ORG.phoneDisplay}</span>
                  </a>
                </li>
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  )
}

export default Donate
