/**
 * Privacy policy. English only until a human-reviewed legal translation exists
 * (App.tsx wraps it in `en(...)`). Wording changes here are legal changes: the
 * owner approves them, and LAST_UPDATED moves with them.
 *
 * Sections 5 and 6 (SMS) start open: carriers reviewing the 10DLC campaign
 * read them here.
 */
import LegalPage, { LegalContact, ORG_NAME, type LegalSection } from '../components/legal/LegalPage'
import { ORG } from '../utils/org'

// The date of the last change to the text below (from git). It used to be
// `new Date()`, which printed the visitor's today on every visit. Update it
// whenever the policy text changes.
const LAST_UPDATED = 'June 15, 2026'

const mail = <a href={`mailto:${ORG.email}`}>{ORG.email}</a>
const phone = <a href={ORG.phoneHref}>{ORG.phoneDisplay}</a>

const SECTIONS: LegalSection[] = [
  {
    id: 'introduction',
    title: '1. Introduction',
    open: true,
    body: (
      <p>
        {ORG_NAME} (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;) is committed to protecting your privacy.
        This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you visit
        our website and use our services.
      </p>
    ),
  },
  {
    id: 'information-we-collect',
    title: '2. Information we collect',
    body: (
      <>
        <h3>Personal information</h3>
        <p>We may collect personal information that you voluntarily provide to us, including:</p>
        <ul>
          <li>Name and contact information (email address, phone number, mailing address)</li>
          <li>Payment information (processed securely through third-party payment processors)</li>
          <li>Account credentials and profile information</li>
          <li>Donation history and preferences</li>
        </ul>
        <h3>Automatically collected information</h3>
        <p>When you visit our website, we may automatically collect certain information, including:</p>
        <ul>
          <li>IP address and browser type</li>
          <li>Device information and operating system</li>
          <li>Pages visited and time spent on our website</li>
          <li>Referring website addresses</li>
        </ul>
      </>
    ),
  },
  {
    id: 'how-we-use-information',
    title: '3. How we use your information',
    body: (
      <>
        <p>We use the information we collect to:</p>
        <ul>
          <li>Process and manage your donations</li>
          <li>Send you donation receipts and tax documents</li>
          <li>Communicate with you about our programs and impact</li>
          <li>Respond to your inquiries and provide customer support</li>
          <li>Improve our website and services</li>
          <li>Comply with legal obligations</li>
          <li>Prevent fraud and ensure security</li>
        </ul>
      </>
    ),
  },
  {
    id: 'sharing',
    title: '4. Information sharing and disclosure',
    body: (
      <>
        <p>
          We do not sell, trade, or rent your personal information to third parties. We may share your information
          only in the following circumstances:
        </p>
        <ul>
          <li>
            <strong>Service providers:</strong> We may share information with trusted third-party service providers
            who assist us in operating our website and conducting our operations (e.g., payment processors, email
            service providers).
          </li>
          <li>
            <strong>Legal requirements:</strong> We may disclose information if required by law or in response to
            valid legal requests.
          </li>
          <li>
            <strong>Protection of rights:</strong> We may share information to protect our rights, property, or
            safety, or that of our users.
          </li>
          <li>
            <strong>With your consent:</strong> We may share information with your explicit consent.
          </li>
        </ul>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-gray-800">
          <strong>No sharing of mobile or SMS opt-in data:</strong> No mobile information, phone numbers, or SMS
          opt-in consent will be shared with third parties or affiliates for marketing or promotional purposes.
          Information collected from you as part of SMS (text message) consent, including your phone number and the
          fact that you opted in, is used solely to deliver the messages you have agreed to receive and is not sold,
          rented, or shared with any third party for marketing. This exclusion applies to all of the sharing
          categories listed above.
        </div>
      </>
    ),
  },
  {
    id: 'sms',
    title: '5. SMS (text message) communications',
    open: true,
    body: (
      <>
        <p>If you opt in to receive text (SMS) messages from {ORG.brand}, the following terms apply:</p>
        <ul>
          <li>
            <strong>Program description:</strong> By opting in, you agree to receive recurring transactional and
            informational text messages from {ORG.brand}, including donation receipts, campaign updates,
            urgent-need appeals, and event reminders.
          </li>
          <li>
            <strong>Opt-in required:</strong> You will only receive text messages from us after you have explicitly
            opted in by submitting your mobile number through our SMS opt-in form or by texting our published keyword
            to our number. We never add a phone number to our SMS list without that explicit consent.
          </li>
          <li>
            <strong>Message frequency:</strong> Message frequency varies depending on the type of communication you
            have opted in to (typically up to 4 messages per month).
          </li>
          <li>
            <strong>Message and data rates:</strong> Message and data rates may apply depending on your wireless
            carrier and plan. {ORG.brand} does not charge for the messages themselves.
          </li>
          <li>
            <strong>HELP and STOP:</strong> You can reply <strong>HELP</strong> at any time for help, or{' '}
            <strong>STOP</strong> at any time to unsubscribe and stop receiving text messages from us. After sending
            STOP, you will receive one final confirmation message and will not be texted again unless you
            re-subscribe.
          </li>
          <li>
            <strong>Supported carriers:</strong> Carriers (including but not limited to AT&amp;T, T-Mobile, Verizon,
            and US Cellular) are not liable for delayed or undelivered messages.
          </li>
          <li>
            <strong>Data confidentiality:</strong> As stated in Section 4, your mobile phone number and SMS opt-in
            consent will <strong>not</strong> be shared with any third party or affiliate for marketing purposes
            under any circumstances.
          </li>
        </ul>
        <p>For questions about our SMS program, email {mail} or call {phone}.</p>
      </>
    ),
  },
  {
    id: 'opt-in-opt-out',
    title: '6. Opting in and opting out',
    open: true,
    body: (
      <>
        <p>
          You are in full control of the communications you receive from {ORG.brand}. This section describes exactly
          how to opt in to and out of each channel.
        </p>
        <h3>Text messages: opting in</h3>
        <p>
          You can opt in to receive text messages from {ORG.brand} in either of the following ways. We will never add
          your phone number to our SMS list without one of these explicit, affirmative actions:
        </p>
        <ul>
          <li>
            Submitting your mobile number through our SMS opt-in form on the {ORG.brand} website and{' '}
            <strong>checking the consent box</strong> that explicitly states you agree to receive recurring text
            messages from {ORG.brand}.
          </li>
          <li>
            Texting the keyword <strong>START</strong> to our SMS number, which constitutes your written consent to
            receive messages.
          </li>
        </ul>
        <p>
          Your consent is not required as a condition of purchasing any goods or services, or of making a donation.
        </p>
        <h3>Text messages: opting out</h3>
        <p>You may opt out of {ORG.brand} text messages at any time, free of charge, in any of the following ways:</p>
        <ul>
          <li>
            Reply <strong>STOP</strong> to any text message you receive from us. You will receive one final
            confirmation message acknowledging your opt-out, and you will not receive any further texts from us
            unless you re-subscribe by texting <strong>START</strong> again.
          </li>
          <li>
            Email {mail} with the subject line &ldquo;Unsubscribe SMS&rdquo; and the mobile number you wish to remove.
          </li>
          <li>Call us at {phone} and ask to be removed from our SMS list.</li>
        </ul>
        <p>
          Opting out of SMS does not opt you out of other channels (such as email or postal mail). To re-subscribe
          later, simply repeat the opt-in process above.
        </p>
        <h3>Email: opting in and opting out</h3>
        <p>
          You opt in to email communications by providing your email address through one of our forms (donation,
          newsletter signup, contact, or account registration). You can opt out at any time by clicking the{' '}
          <strong>&ldquo;Unsubscribe&rdquo;</strong> link at the bottom of any marketing email we send you, or by
          emailing {mail}. Transactional emails (donation receipts, account security notices) are sent regardless of
          marketing email preferences.
        </p>
        <h3>Cookies and tracking: opting out</h3>
        <p>
          You can disable non-essential cookies through your browser settings. Disabling cookies may affect some
          functionality of our website but will not prevent you from making donations or contacting us.
        </p>
      </>
    ),
  },
  {
    id: 'data-security',
    title: '7. Data security',
    body: (
      <p>
        We implement appropriate technical and organizational security measures to protect your personal information
        against unauthorized access, alteration, disclosure, or destruction. However, no method of transmission over
        the Internet or electronic storage is 100% secure, and we cannot guarantee absolute security.
      </p>
    ),
  },
  {
    id: 'your-rights',
    title: '8. Your rights',
    body: (
      <>
        <p>Depending on your location, you may have certain rights regarding your personal information, including:</p>
        <ul>
          <li>The right to access your personal information</li>
          <li>The right to correct inaccurate information</li>
          <li>The right to request deletion of your information</li>
          <li>The right to object to processing of your information</li>
          <li>The right to data portability</li>
          <li>The right to withdraw consent</li>
        </ul>
        <p>To exercise these rights, please contact us using the information in the &ldquo;Contact us&rdquo; section below.</p>
      </>
    ),
  },
  {
    id: 'cookies',
    title: '9. Cookies and tracking technologies',
    body: (
      <p>
        We use cookies and similar tracking technologies to enhance your experience on our website. You can control
        cookie preferences through your browser settings. However, disabling cookies may limit some functionality of
        our website.
      </p>
    ),
  },
  {
    id: 'children',
    title: "10. Children's privacy",
    body: (
      <p>
        Our services are not directed to individuals under the age of 18. We do not knowingly collect personal
        information from children. If you believe we have collected information from a child, please contact us
        immediately.
      </p>
    ),
  },
  {
    id: 'changes',
    title: '11. Changes to this Privacy Policy',
    body: (
      <p>
        We may update this Privacy Policy from time to time. We will notify you of any changes by posting the new
        Privacy Policy on this page and updating the &ldquo;Last updated&rdquo; date. We advise you to review this
        Privacy Policy periodically for any changes.
      </p>
    ),
  },
  {
    id: 'contact',
    title: '12. Contact us',
    open: true,
    body: (
      <>
        <p>If you have any questions about this Privacy Policy or our data practices, please contact us:</p>
        <LegalContact />
      </>
    ),
  },
]

const PrivacyPolicy = () => (
  <LegalPage
    title="Privacy policy"
    seoDescription={`How ${ORG_NAME} collects, uses and protects your personal information when you give through ${ORG.brand}.`}
    canonicalPath="/privacy-policy"
    description={`How ${ORG_NAME} collects, uses and protects your personal information.`}
    lastUpdated={LAST_UPDATED}
    sections={SECTIONS}
  />
)

export default PrivacyPolicy
