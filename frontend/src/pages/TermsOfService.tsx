/**
 * Terms of service. English only until a human-reviewed legal translation
 * exists (App.tsx wraps it in `en(...)`). Wording changes here are legal
 * changes: the owner approves them, and LAST_UPDATED moves with them.
 *
 * Section 17 (SMS) starts open: carriers reviewing the 10DLC campaign read it
 * here. Its message category must stay "Customer care", the registered use case.
 */
import { Link } from 'react-router-dom'
import LegalPage, { LegalContact, ORG_NAME, type LegalSection } from '../components/legal/LegalPage'
import { ORG } from '../utils/org'

// The date of the last change to the text below (from git). It used to be
// `new Date()`, which printed the visitor's today on every visit. Update it
// whenever the policy text changes.
const LAST_UPDATED = 'August 24, 2026'

const mail = <a href={`mailto:${ORG.email}`}>{ORG.email}</a>
const phone = <a href={ORG.phoneHref}>{ORG.phoneDisplay}</a>
const smsPage = <Link to="/sms-opt-in">SMS subscription page</Link>

const SECTIONS: LegalSection[] = [
  {
    id: 'acceptance',
    title: '1. Acceptance of terms',
    open: true,
    body: (
      <p>
        By accessing or using the {ORG.brand} website, mobile experience, or any of our services (collectively, the
        &ldquo;Services&rdquo;), you agree to be bound by these Terms of Service (&ldquo;Terms&rdquo;). If you do not
        agree to these Terms, please do not use the Services.
      </p>
    ),
  },
  {
    id: 'about',
    title: `2. About ${ORG.brand}`,
    body: (
      <p>
        {ORG_NAME} is a nonprofit organization that facilitates zakat, sadaqah, and other charitable donations,
        distributing them to eligible recipients in accordance with Islamic principles. We provide tools to help
        donors calculate their zakat, manage their giving, and stay informed about the impact of their contributions.
      </p>
    ),
  },
  {
    id: 'eligibility',
    title: '3. Eligibility',
    body: (
      <p>
        You must be at least 18 years old (or the age of majority in your jurisdiction) to make a donation or create
        an account. By using the Services, you represent that you meet these requirements and that all information
        you provide is accurate and current.
      </p>
    ),
  },
  {
    id: 'donations',
    title: '4. Donations',
    body: (
      <>
        <h3>4.1 Voluntary contributions</h3>
        <p>
          All donations are voluntary. By submitting a donation, you authorize {ORG.brand} to charge the payment
          method you provide for the amount specified, including any applicable recurring amounts if you select a
          monthly or annual donation.
        </p>
        <h3>4.2 Use of funds</h3>
        <p>
          Donations are used to support our charitable programs, with funds allocated to the purpose you select
          (e.g., zakat, general donation, emergency relief). {ORG.brand} retains discretion to redirect funds when a
          designated need has been fully met or when an urgent circumstance requires reallocation, always in
          accordance with our mission and Islamic charitable guidelines.
        </p>
        <h3>4.3 Refunds</h3>
        <p>
          Donations are generally non-refundable. If you believe a donation was made in error, please contact us
          within 30 days at {mail} and we will review your request in good faith. See our{' '}
          <Link to="/donation-policy">Donation Policy</Link> for full details.
        </p>
        <h3>4.4 Recurring donations</h3>
        <p>
          Recurring donations continue until you cancel them. You can cancel at any time from your user dashboard or
          by emailing us. Cancellation takes effect for the next billing cycle; charges already processed are not
          retroactively refunded.
        </p>
      </>
    ),
  },
  {
    id: 'tax-receipts',
    title: '5. Tax receipts',
    body: (
      <p>
        {ORG_NAME} is a registered 501(c)(3) nonprofit organization in the United States (EIN {ORG.ein}). Donations
        may be tax-deductible to the extent permitted by law. We will email you a donation receipt after each
        successful contribution. Please consult your tax advisor about the deductibility of your donation in your
        jurisdiction.
      </p>
    ),
  },
  {
    id: 'accounts',
    title: '6. User accounts',
    body: (
      <p>
        You may create an account to track your donations and manage recurring contributions. You are responsible for
        safeguarding your password and for any activity under your account. Notify us immediately at {mail} if you
        suspect unauthorized access.
      </p>
    ),
  },
  {
    id: 'acceptable-use',
    title: '7. Acceptable use',
    body: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>Use the Services for any unlawful purpose or in violation of these Terms</li>
          <li>Submit fraudulent payment information or donations on behalf of someone else without authorization</li>
          <li>Attempt to gain unauthorized access to any part of the Services or our infrastructure</li>
          <li>Upload or transmit malicious code, spam, or harmful content</li>
          <li>Impersonate any person or entity or misrepresent your affiliation with any party</li>
          <li>Interfere with or disrupt the integrity or performance of the Services</li>
          <li>Use automated tools (scrapers, bots) to access the Services without our written permission</li>
        </ul>
      </>
    ),
  },
  {
    id: 'intellectual-property',
    title: '8. Intellectual property',
    body: (
      <p>
        All content on the Services, including text, graphics, logos, images, videos, and software, is the property of{' '}
        {ORG.brand} or its licensors and is protected by copyright, trademark, and other applicable laws. You may not
        reproduce, distribute, modify, or create derivative works from any of our content without our prior written
        consent.
      </p>
    ),
  },
  {
    id: 'user-content',
    title: '9. User-submitted content',
    body: (
      <p>
        If you submit testimonials, comments, or other content to {ORG.brand}, you grant us a worldwide, royalty-free,
        non-exclusive license to use, reproduce, display, and distribute that content in connection with our
        charitable mission. You represent that you own or have the necessary rights to submit such content and that it
        does not infringe any third-party rights.
      </p>
    ),
  },
  {
    id: 'third-party',
    title: '10. Third-party services',
    body: (
      <p>
        Payment processing is handled by Stripe, Inc. By making a donation, you also agree to Stripe&rsquo;s terms and
        privacy policy. {ORG.brand} does not store your full payment card details on our servers. Other third-party
        services (e.g., email, analytics) may be used to operate the Services and have their own terms.
      </p>
    ),
  },
  {
    id: 'disclaimers',
    title: '11. Disclaimers',
    body: (
      <p>
        The Services are provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without warranties of any kind,
        either express or implied. While we strive to keep the Services available and accurate, we do not guarantee
        uninterrupted access or that the Services will be free from errors. {ORG.brand} is not responsible for any
        third-party content or services accessible through the Services.
      </p>
    ),
  },
  {
    id: 'liability',
    title: '12. Limitation of liability',
    body: (
      <p>
        To the maximum extent permitted by law, {ORG.brand} and its officers, directors, employees, and volunteers will
        not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use
        of the Services. Our total liability for any claim related to the Services shall not exceed the amount you
        donated in the 12 months preceding the event giving rise to the claim.
      </p>
    ),
  },
  {
    id: 'indemnification',
    title: '13. Indemnification',
    body: (
      <p>
        You agree to indemnify and hold harmless {ORG.brand}, its affiliates, and personnel from any claims, damages,
        or expenses arising from your violation of these Terms, your misuse of the Services, or your violation of any
        third-party rights.
      </p>
    ),
  },
  {
    id: 'termination',
    title: '14. Termination',
    body: (
      <p>
        We may suspend or terminate your access to the Services at any time, without notice, if we believe you have
        violated these Terms or engaged in conduct that harms {ORG.brand} or other users. You may stop using the
        Services at any time and request account deletion by emailing {mail}.
      </p>
    ),
  },
  {
    id: 'changes',
    title: '15. Changes to these Terms',
    body: (
      <p>
        We may update these Terms from time to time. When we do, we will revise the &ldquo;Last updated&rdquo; date at
        the top of this page. Material changes will be communicated through the Services or by email when reasonably
        possible. Your continued use of the Services after the updated Terms take effect constitutes your acceptance
        of the revised Terms.
      </p>
    ),
  },
  {
    id: 'governing-law',
    title: '16. Governing law',
    body: (
      <p>
        These Terms are governed by the laws of the Commonwealth of Virginia, United States, without regard to its
        conflict-of-laws principles. Any disputes will be resolved in the state or federal courts located in Virginia.
      </p>
    ),
  },
  {
    id: 'sms',
    title: '17. SMS (text message) terms',
    open: true,
    body: (
      <>
        <p>
          These SMS terms apply if you opt in to receive text messages from {ORG.brand}, whether through our{' '}
          {smsPage} or by checking the SMS consent box on any of our other forms.
        </p>
        <h3>17.1 SMS consent communication</h3>
        <p>
          The information you provide as part of the SMS consent process, including your phone number, will not be
          shared with third parties for marketing purposes.
        </p>
        <h3>17.2 Types of SMS communications</h3>
        <p>If you have consented to receive text messages from {ORG.brand}, you may receive messages related to the following:</p>
        <ul>
          <li>Customer care</li>
        </ul>
        <p className="italic">
          Example: &ldquo;Hello, this is MyZakat. Reply STOP to opt out of SMS messaging from MyZakat.&rdquo;
        </p>
        <h3>17.3 Message frequency</h3>
        <p>Message frequency may vary. You may receive up to 4 SMS messages per month related to customer care.</p>
        <h3>17.4 Potential fees for SMS messaging</h3>
        <p>
          Standard message and data rates may apply, depending on your carrier&rsquo;s pricing plan. These fees may vary
          if the message is sent domestically or internationally. {ORG.brand} does not charge you for sending or
          receiving SMS messages.
        </p>
        <h3>17.5 Opt-in method</h3>
        <p>You may opt in to receive SMS messages from {ORG.brand} in the following ways:</p>
        <ul>
          <li>By submitting the online form on our {smsPage}</li>
          <li>By checking the SMS consent box on our project proposal form or any other online form that collects a phone number</li>
        </ul>
        <h3>17.6 Opt-out method</h3>
        <p>
          You can opt out of receiving SMS messages at any time. To do so, simply reply <strong>STOP</strong> to any SMS
          message you receive. Alternatively, you can contact us at {mail} or call {phone} to request removal from our
          messaging list.
        </p>
        <h3>17.7 Help</h3>
        <p>
          If you are experiencing any issues, you can reply with the keyword <strong>HELP</strong> to any of our
          messages. You can also reach us directly at {mail} or {phone}.
        </p>
        <p>If you do not wish to receive SMS messages, you can choose not to check the SMS consent box on any of our forms.</p>
        <h3>17.8 Standard messaging disclosures</h3>
        <ul>
          <li>Message and data rates may apply.</li>
          <li>You can opt out at any time by texting <strong>STOP</strong>.</li>
          <li>For assistance, text <strong>HELP</strong> or contact us at {mail}.</li>
          <li>Message frequency may vary.</li>
          <li>
            See our <Link to="/privacy-policy">Privacy Policy</Link> and these Terms of Service for full details.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'contact',
    title: '18. Contact us',
    open: true,
    body: (
      <>
        <p>If you have any questions about these Terms, please contact us:</p>
        <LegalContact />
      </>
    ),
  },
]

const TermsOfService = () => (
  <LegalPage
    title="Terms of service"
    seoDescription={`The terms governing your use of the website and services of ${ORG_NAME}: donations, accounts, content, text messages and your rights as a user.`}
    canonicalPath="/terms-of-service"
    description="The terms that govern your use of our website and services: donations, accounts, content and text messages."
    lastUpdated={LAST_UPDATED}
    sections={SECTIONS}
  />
)

export default TermsOfService
