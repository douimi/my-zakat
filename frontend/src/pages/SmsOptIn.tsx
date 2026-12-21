import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, Check, CheckCircle2, Loader2, MessageCircle, Phone, ShieldCheck } from 'lucide-react'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import { ORG } from '../utils/org'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// TCR / 10DLC-compliant disclosure. Matches the RingCentral TCR template
// verbatim — the message category must be exactly "Customer care" because
// that is the campaign use case we registered. Any broader wording puts
// the campaign out of scope with the carrier.
//
// This exact string is stored on the subscription row alongside the
// timestamp and IP so we can prove later exactly what the subscriber
// agreed to. If you edit the visible label, update this constant
// verbatim to keep the audit trail truthful.
const CONSENT_TEXT = (
  'By checking this box, I agree to receive SMS messages about Customer ' +
  'care from MyZakat at the phone number provided above. Message ' +
  'frequency may vary. Message and data rates may apply. Text HELP to ' +
  '1-833-699-2528 for assistance. Reply STOP to opt out of receiving ' +
  'SMS messages.'
)

type Status = 'idle' | 'submitting' | 'success' | 'error'

const SmsOptIn = () => {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  // Remembered from the last submit so the success screen can show either
  // the "you're subscribed" or the "you didn't opt in" variant.
  const [submittedWithConsent, setSubmittedWithConsent] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Per 10DLC / TCR the SMS consent box is optional and this form must
    // submit whether or not it's ticked. The backend accepts consent=false
    // as a no-op (no subscription created, no consent trail recorded) and
    // returns a friendly success message the confirmation view repeats.
    setStatus('submitting')
    setErrorMessage('')

    try {
      const resp = await fetch(`${API_URL}/api/subscriptions/sms-opt-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          consent,
          agreed_to_text: CONSENT_TEXT,
        }),
      })

      if (!resp.ok) {
        const data = await resp.json().catch(() => ({ detail: 'Submission failed' }))
        const detail = typeof data.detail === 'string'
          ? data.detail
          : 'We couldn\'t submit your request. Please try again.'
        setErrorMessage(detail)
        setStatus('error')
        return
      }

      const data = await resp.json()
      setSuccessMessage(data.message || (consent ? "You're subscribed." : 'We received your details.'))
      setSubmittedWithConsent(consent)
      setStatus('success')
    } catch {
      setErrorMessage('Network error. Please check your connection and try again.')
      setStatus('error')
    }
  }

  // ── Success view ──────────────────────────────────────────────
  //
  // Two shapes: an opted-in confirmation (green check, opt-out instructions)
  // and a no-opt-in acknowledgement (neutral primary icon, no opt-out
  // instructions because there's nothing to opt out of).
  if (status === 'success') {
    return (
      <div className="bg-white">
        <SEOHead
          title={submittedWithConsent ? 'SMS subscription confirmed' : 'SMS subscription'}
          description="MyZakat SMS subscription."
          canonicalPath="/sms-opt-in"
        />
        <PageHeader
          title={submittedWithConsent ? "You're subscribed" : 'Thank you'}
          crumbLabel="SMS subscription"
          description={successMessage}
        />
        <div className="section-container py-10 sm:py-14">
          <div className="card max-w-xl sm:p-8">
            <div className="flex items-start gap-4">
              <span className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${submittedWithConsent ? 'bg-accent-50 text-accent-700' : 'bg-primary-50 text-primary-700'}`}>
                {submittedWithConsent
                  ? <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  : <MessageCircle className="h-6 w-6" aria-hidden="true" />}
              </span>
              <div className="space-y-4">
                {submittedWithConsent ? (
                  <p className="text-gray-700">
                    You can opt out at any time by replying <strong>STOP</strong> to any of our messages, emailing{' '}
                    <a href={`mailto:${ORG.email}`} className="link">{ORG.email}</a>, or calling{' '}
                    <a href={ORG.phoneHref} className="link">{ORG.phoneDisplay}</a>.
                  </p>
                ) : (
                  <p className="text-gray-700">You did not tick the consent box, so we will not send you text messages.</p>
                )}
                <Link to="/" className="btn-secondary">
                  Back to home
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ── Form view ─────────────────────────────────────────────────
  return (
    <div className="bg-white">
      <SEOHead
        title="SMS subscription"
        description="Subscribe to customer care text messages from MyZakat. The SMS consent box is optional: you can submit the form without opting in."
        canonicalPath="/sms-opt-in"
      />
      <PageHeader
        title="SMS subscription"
        description="Customer care text messages from the MyZakat team, sent to your phone. You can opt out at any time."
      />

      <div className="section-container py-10 sm:py-14">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start xl:gap-12">
          {/* Form */}
          <form
            onSubmit={handleSubmit}
            className="card sm:p-8 space-y-5"
            aria-label="SMS opt-in form"
          >
            <div>
              <label htmlFor="optin-name" className="label">
                Full name <span className="text-red-700">*</span>
              </label>
              <input
                id="optin-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field"
                placeholder="Your full name"
                autoComplete="name"
              />
            </div>

            <div>
              <label htmlFor="optin-phone" className="label">
                Mobile phone number <span className="text-red-700">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-gray-500 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  id="optin-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input-field ps-9"
                  placeholder="(555) 123-4567"
                  autoComplete="tel-national"
                  inputMode="tel"
                  aria-describedby="optin-phone-help"
                />
              </div>
              <p id="optin-phone-help" className="help-text">
                US mobile numbers only, in any common format.
              </p>
            </div>

            <div>
              <label htmlFor="optin-email" className="label">
                Email <span className="text-sm font-normal text-gray-600">(optional)</span>
              </label>
              <input
                id="optin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            {/* The consent checkbox — 10DLC / TCR requires it to be optional
                and unchecked by default. The submit button is never disabled
                on the checkbox state; runtime validation shows a friendly
                message if the user submits without opting in. */}
            <div className="rounded-xl border border-sand-200 bg-sand-50 p-4">
              <div className="mb-2 flex items-baseline justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">SMS consent</p>
                <span className="badge-neutral">Optional</span>
              </div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-1 w-4 h-4 text-primary-600 rounded border-gray-400 focus:ring-2 focus:ring-primary-500 flex-shrink-0"
                  aria-describedby="consent-text"
                />
                <span id="consent-text" className="text-sm text-gray-800 leading-relaxed">
                  {CONSENT_TEXT} View our{' '}
                  <Link to="/privacy-policy" className="link">
                    Privacy Policy
                  </Link>{' '}
                  and{' '}
                  <Link to="/terms-of-service" className="link">
                    Terms of Service
                  </Link>.
                </span>
              </label>
            </div>

            {status === 'error' && errorMessage && (
              <div className="alert-error" role="alert">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={status === 'submitting'}
              className="btn-primary w-full gap-2"
            >
              {status === 'submitting' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Submitting…
                </>
              ) : (
                'Submit'
              )}
            </button>

            <p className="text-sm text-center text-gray-600">
              Already subscribed? Reply <strong>STOP</strong> to any message to unsubscribe.
            </p>
          </form>

          {/* What you'll get */}
          <aside className="card-tinted lg:sticky lg:top-24">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-primary-950">
              <ShieldCheck className="h-5 w-5 text-accent-700" aria-hidden="true" />
              What to expect
            </h2>
            <ul className="mt-4 space-y-3 text-sm text-gray-700">
              {[
                <>Customer care messages from the MyZakat team</>,
                <>Message frequency may vary</>,
                <>Reply <strong>STOP</strong> at any time to unsubscribe</>,
                <>Reply <strong>HELP</strong> for support</>,
                <>Message and data rates may apply (your carrier&rsquo;s standard rates)</>,
              ].map((item, i) => (
                <li key={i} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-700" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 border-t border-sand-200 pt-4 text-sm text-gray-600">
              The full terms are in section 17 of our{' '}
              <Link to="/terms-of-service#sms" className="link">Terms of Service</Link>.
            </p>
          </aside>
        </div>
      </div>
    </div>
  )
}

export default SmsOptIn
