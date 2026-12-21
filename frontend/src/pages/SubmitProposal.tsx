/**
 * Public project-proposal submission wizard.
 *
 * Guided 4-step form that mirrors the paper funding request applicants used
 * to fax / email. Each step maps to a section of the PDF:
 *   1. Personal information
 *   2. Project information
 *   3. Project plan
 *   4. Budget & review
 *
 * The form itself lives in components/proposals/ProposalForm so the
 * submitter portal can reuse the exact same 25 fields when revising a
 * proposal. This page is only the public chrome around it: the SEO head,
 * the heading, the POST, and the success screen.
 */
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import ProposalForm, {
  buildProposalPayload,
  parseFieldErrors,
  type FieldError,
} from '../components/proposals/ProposalForm'
import { defineMessages, useFormat, useLocale, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  submissionFailed: { en: 'Submission failed', ar: 'تعذّر إرسال المقترح' },
  checkEntries: { en: 'Please check your entries and try again.', ar: 'يُرجى مراجعة المعلومات التي أدخلتها والمحاولة مرة أخرى.' },
  networkError: { en: 'Network error. Please try again.', ar: 'تعذّر الاتصال. يُرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.' },
  /** Arabic version of the server's 409 message; {id} is the blocking proposal number. */
  blockedAr: {
    en: '',
    ar: 'حصل المقترح رقم #{id} على التمويل، ولم يُقبل تقرير الإنجاز الخاص به بعد. يُرجى إرسال هذا التقرير وانتظار قبوله قبل تقديم طلب تمويل جديد.',
  },
  blockedArNoId: {
    en: '',
    ar: 'أحد مشاريعك الممولة لم يُقبل تقرير إنجازه بعد. يُرجى إرسال هذا التقرير وانتظار قبوله قبل تقديم طلب تمويل جديد.',
  },
  submittedSeoTitle: { en: 'Proposal received', ar: 'وصلنا مقترحك' },
  submittedSeoDescription: { en: 'Your project proposal has been received.', ar: 'وصلنا مقترح مشروعك.' },
  // e2e waits for a heading matching /proposal received/i.
  received: { en: 'Proposal received', ar: 'وصلنا مقترحك' },
  /** {email} is shown in bold. */
  thankYou: {
    en: 'Thank you. Our review team will study your proposal and reply to {email}.',
    ar: 'شكرًا لك. سيدرس فريق المراجعة مقترحك ويردّ عليك عبر {email}.',
  },
  // e2e reads the reference from the element holding "Reference number:".
  reference: { en: 'Reference number:', ar: 'الرقم المرجعي:' },
  keepReference: { en: 'Keep this number: it identifies your application in every message from us.', ar: 'احتفظ بهذا الرقم، فهو يعرّف طلبك في كل رسائلنا إليك.' },
  /** {link} is the "My proposals" link. */
  checkStatus: {
    en: 'You can follow it at any time from {link}. We email you a sign-in code, so no account is needed.',
    ar: 'يمكنك متابعة طلبك في أي وقت من صفحة {link}. سنرسل إليك رمز الدخول عبر البريد الإلكتروني، فلا حاجة إلى إنشاء حساب.',
  },
  myProposals: { en: 'My proposals', ar: 'مقترحاتي' },
  seoTitle: { en: 'Apply for project funding', ar: 'اطلب تمويلًا لمشروعك' },
  seoDescription: {
    en: 'Apply to the Zakat Distribution Foundation (MyZakat) for project funding. Describe your project, its beneficiaries, plan and budget in four short steps.',
    ar: 'اطلب تمويلًا لمشروعك من مؤسسة توزيع الزكاة (MyZakat). عرّفنا بمشروعك والمستفيدين منه وخطته وميزانيته في أربع خطوات قصيرة.',
  },
  title: { en: 'Apply for project funding', ar: 'اطلب تمويلًا لمشروعك' },
  lead: {
    en: 'Tell us about your project in four steps. We email you a reference number and reply once our review team has studied it.',
    ar: 'عرّفنا بمشروعك في أربع خطوات. نرسل إليك رقمًا مرجعيًا عبر البريد الإلكتروني، ونردّ عليك بعد أن يدرس فريق المراجعة طلبك.',
  },
  howItWorks: { en: 'How it works', ar: 'كيف يسير الطلب' },
  how1: { en: 'Fill in the four steps: you, the project, the plan and the budget.', ar: 'املأ الخطوات الأربع: بياناتك، والمشروع، والخطة، والميزانية.' },
  how2: { en: 'We email you a reference number.', ar: 'نرسل إليك رقمًا مرجعيًا عبر البريد الإلكتروني.' },
  how3: { en: 'Our review team studies your proposal, and may ask you for changes.', ar: 'يدرس فريق المراجعة مقترحك، وقد يطلب منك بعض التعديلات.' },
  how4: { en: 'You follow every step from My proposals, with a code we email you.', ar: 'تتابع كل مرحلة من صفحة «مقترحاتي» برمز نرسله إلى بريدك.' },
  alreadyApplied: { en: 'Already applied?', ar: 'قدّمت طلبًا من قبل؟' },
  alreadyAppliedLead: { en: 'See where your application stands, or send the changes we asked for.', ar: 'اطّلع على حالة طلبك، أو أرسل التعديلات التي طلبناها.' },
  blockedTitle: { en: 'One of your projects still needs a completion report', ar: 'أحد مشاريعك ما زال بحاجة إلى تقرير الإنجاز' },
  goToProposals: { en: 'Go to my proposals', ar: 'اذهب إلى مقترحاتي' },
})

/** Split a message around one {placeholder} so a React node can sit in it. */
const around = (text: string, key: string): [string, string] => {
  const [before, after = ''] = text.split(`{${key}}`)
  return [before, after]
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const SubmitProposal = () => {
  const navigate = useNavigate()
  const t = useT()
  // Server messages are English: the Arabic site shows its own instead.
  const isAr = useLocale() === 'ar'
  const fmt = useFormat()
  const [submitting, setSubmitting] = useState(false)
  const [submittedId, setSubmittedId] = useState<number | null>(null)
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldError[]>([])
  const [genericError, setGenericError] = useState<string>('')
  // A 409 means the applicant has funded work with no accepted report. It is
  // not a mistake in the form, so it gets its own panel above it — with a link
  // to the one place they can actually resolve it.
  const [blockedMessage, setBlockedMessage] = useState<string>('')

  const handleSubmit = async (payload: ReturnType<typeof buildProposalPayload>) => {
    setSubmitting(true); setGenericError(''); setFieldErrors([]); setBlockedMessage('')
    try {
      const resp = await fetch(`${API_URL}/api/project-proposals/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ detail: M.submissionFailed.en }))
        if (Array.isArray(err.detail)) {
          // FastAPI validation payload — turn every error into a field-scoped
          // row. The form jumps to the first offending step on its own.
          setFieldErrors(parseFieldErrors(err.detail))
          return  // keep submitting=false via finally
        }
        const detail = typeof err.detail === 'string' ? err.detail : ''
        if (resp.status === 409 && detail) {
          // Nothing in the form can fix this, so do not phrase it as a
          // validation problem and do not scroll them back into the fields.
          if (isAr) {
            const id = detail.match(/#(\d+)/)?.[1]
            setBlockedMessage(id ? t(M.blockedAr, { id }) : t(M.blockedArNoId))
          } else {
            setBlockedMessage(detail)
          }
          window.scrollTo({ top: 0, behavior: 'smooth' })
          return
        }
        setGenericError((!isAr && detail) || t(M.checkEntries))
        return
      }
      const data = await resp.json()
      setSubmittedEmail(payload.email)
      setSubmittedId(data.id)
    } catch (exc: any) {
      setGenericError(isAr ? t(M.networkError) : exc?.message || t(M.networkError))
    } finally {
      setSubmitting(false)
    }
  }

  // ── Success state ─────────────────────────────────────────
  if (submittedId !== null) {
    const [thanksBefore, thanksAfter] = around(t(M.thankYou), 'email')
    const [statusBefore, statusAfter] = around(t(M.checkStatus), 'link')
    return (
      <div className="bg-white">
        <SEOHead title={t(M.submittedSeoTitle)} description={t(M.submittedSeoDescription)} canonicalPath="/submit-proposal" />
        <PageHeader
          eyebrow={t(C.projectFunding)}
          title={t(M.received)}
          crumbs={[{ to: '/submit-proposal', label: t(C.applyForSupport) }]}
          description={<>{thanksBefore}<strong className="break-all text-gray-900">{submittedEmail}</strong>{thanksAfter}</>}
        />
        <div className="section-container py-10 sm:py-14">
          <div className="card max-w-2xl sm:p-8">
            <div className="flex items-start gap-4">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-700">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-3">
                <p className="text-lg text-gray-900">
                  {t(M.reference)} <strong className="font-heading text-2xl text-primary-950" dir={isAr ? 'ltr' : undefined}>#{submittedId}</strong>
                </p>
                <p className="text-sm text-gray-600">{t(M.keepReference)}</p>
                <p className="text-sm text-gray-700">
                  {statusBefore}
                  <Link to="/my-proposals" className="link">{t(M.myProposals)}</Link>
                  {statusAfter}
                </p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3 border-t border-gray-100 pt-6">
              <Link to="/my-proposals" className="btn-secondary">{t(C.checkApplication)}</Link>
              <button type="button" onClick={() => navigate('/')} className="btn-ghost">
                {t(C.backToHome)}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const howSteps = [M.how1, M.how2, M.how3, M.how4]

  return (
    <div className="bg-white">
      <SEOHead
        title={t(M.seoTitle)}
        description={t(M.seoDescription)}
        canonicalPath="/submit-proposal"
      />
      <PageHeader
        eyebrow={t(C.projectFunding)}
        title={t(M.title)}
        crumbLabel={t(C.applyForSupport)}
        description={t(M.lead)}
      />

      <div className="section-container py-10 sm:py-14">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start xl:gap-12">
          <div className="min-w-0 space-y-6">
            {blockedMessage && (
              <div className="alert-warning flex-col gap-3 p-5" role="status">
                <h2 className="flex items-center gap-2 text-base font-semibold text-amber-950">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  {t(M.blockedTitle)}
                </h2>
                <p>{blockedMessage}</p>
                <Link to="/my-proposals" className="btn-secondary btn-sm gap-2">
                  {t(M.goToProposals)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            )}

            <ProposalForm
              mode="create"
              onSubmit={handleSubmit}
              submitting={submitting}
              fieldErrors={fieldErrors}
              genericError={genericError}
            />
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="card-tinted">
              <h2 className="text-lg font-semibold text-primary-950">{t(M.howItWorks)}</h2>
              <ol className="mt-4 space-y-4">
                {howSteps.map((step, i) => (
                  <li key={i} className="flex gap-3 text-sm text-gray-700">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-800 text-xs font-semibold text-white">
                      {isAr ? fmt.number(i + 1) : i + 1}
                    </span>
                    <span className="pt-1">{t(step)}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="card">
              <p className="font-semibold text-gray-900">{t(M.alreadyApplied)}</p>
              <p className="mt-1 text-sm text-gray-600">{t(M.alreadyAppliedLead)}</p>
              <Link to="/my-proposals" className="link mt-3 inline-flex items-center gap-1.5 text-sm">
                {t(C.checkApplication)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

export default SubmitProposal
