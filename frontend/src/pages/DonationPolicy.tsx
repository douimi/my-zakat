/**
 * Donation policy. English only until a human-reviewed legal translation
 * exists (App.tsx wraps it in `en(...)`). Wording changes here are legal
 * changes: the owner approves them, and LAST_UPDATED moves with them.
 */
import LegalPage, { LegalContact, ORG_NAME, type LegalSection } from '../components/legal/LegalPage'
import { ORG } from '../utils/org'

// The date of the last change to the text below (from git). It used to be
// `new Date()`, which printed the visitor's today on every visit. Update it
// whenever the policy text changes.
const LAST_UPDATED = 'May 12, 2026'

const SECTIONS: LegalSection[] = [
  {
    id: 'introduction',
    title: '1. Introduction',
    open: true,
    body: (
      <p>
        {ORG_NAME} is committed to transparency and accountability in all donation processes. This Donation Policy
        outlines our practices for accepting, processing, and distributing donations, so that donors understand how
        their contributions are used.
      </p>
    ),
  },
  {
    id: 'types',
    title: '2. Types of donations',
    body: (
      <>
        <h3>Zakat</h3>
        <p>
          Zakat is an obligatory form of charity in Islam. We facilitate the proper calculation and distribution of
          zakat, according to Islamic guidelines, to eligible recipients, including the poor, the needy, and the other
          categories specified in Islamic law.
        </p>
        <h3>Sadaqah</h3>
        <p>
          Sadaqah is voluntary charitable giving. We accept sadaqah donations and distribute them to various causes,
          including emergency relief, education support, orphan care, and other humanitarian programs.
        </p>
        <h3>General donations</h3>
        <p>
          We accept general donations that support our overall mission and programs. Donors may specify a particular
          cause or program, or allow us to allocate funds where they are most needed.
        </p>
      </>
    ),
  },
  {
    id: 'processing',
    title: '3. Donation processing',
    body: (
      <>
        <h3>Payment methods</h3>
        <p>We accept donations through various secure payment methods, including:</p>
        <ul>
          <li>Credit and debit cards</li>
          <li>Bank transfers</li>
          <li>Online payment processors</li>
          <li>Recurring monthly donations</li>
        </ul>
        <h3>Security</h3>
        <p>
          All financial transactions are processed through secure, encrypted channels. We do not store complete
          credit card information on our servers. Payment processing is handled by trusted third-party payment
          processors that comply with industry security standards.
        </p>
        <h3>Receipts and documentation</h3>
        <p>
          All donors receive an electronic receipt by email immediately after their donation is processed. For tax
          purposes, we provide appropriate documentation for eligible donations. Please keep your receipts for tax
          filing purposes.
        </p>
      </>
    ),
  },
  {
    id: 'use',
    title: '4. Use of donations',
    body: (
      <>
        <p>{ORG_NAME} is committed to using donations efficiently and effectively. Donations are used for:</p>
        <ul>
          <li>Direct assistance to beneficiaries (food, shelter, healthcare, education)</li>
          <li>Emergency relief and disaster response</li>
          <li>Orphan care and support programs</li>
          <li>Educational scholarships and infrastructure</li>
          <li>Operational costs necessary to maintain our programs and services</li>
        </ul>
        <p>
          We maintain transparency in our financial operations and provide regular reports on how donations are used.
          Administrative costs are kept to a minimum, and the majority of funds go directly to program services.
        </p>
      </>
    ),
  },
  {
    id: 'designated',
    title: '5. Designated donations',
    body: (
      <p>
        When donors specify a particular cause or program, we make every effort to honor that designation. However,
        if a designated program is fully funded or no longer operating, we may redirect funds to similar programs or
        to where they are most needed, after attempting to contact the donor.
      </p>
    ),
  },
  {
    id: 'refunds',
    title: '6. Refund policy',
    body: (
      <>
        <p>
          Donations are generally considered final and non-refundable. However, we understand that errors may occur.
          Refund requests will be considered in the following circumstances:
        </p>
        <ul>
          <li>Accidental duplicate donations</li>
          <li>Processing errors</li>
          <li>Unauthorized transactions</li>
          <li>Special circumstances, at our discretion</li>
        </ul>
        <p>
          Refund requests must be submitted within 30 days of the donation date. Please contact us at{' '}
          <a href={`mailto:${ORG.email}`}>{ORG.email}</a> with your donation receipt and the reason for your request.
        </p>
      </>
    ),
  },
  {
    id: 'recurring',
    title: '7. Recurring donations',
    body: (
      <p>
        Donors may set up recurring monthly donations. You can change or cancel your recurring donation at any time
        through your account dashboard or by contacting us. Changes will take effect before the next scheduled
        donation date.
      </p>
    ),
  },
  {
    id: 'tax',
    title: '8. Tax deductibility',
    body: (
      <p>
        {ORG_NAME} is a registered charitable organization. Donations may be tax-deductible depending on your
        jurisdiction and tax laws. We provide receipts for all donations, which can be used for tax purposes. Please
        consult a tax professional about the deductibility of your donations.
      </p>
    ),
  },
  {
    id: 'transparency',
    title: '9. Transparency and reporting',
    body: (
      <p>
        We are committed to transparency and accountability. We publish annual reports detailing our financial
        activities, program impact, and use of donations. Donors can access these reports on our website or request
        copies by contacting us.
      </p>
    ),
  },
  {
    id: 'donor-privacy',
    title: '10. Donor privacy',
    body: (
      <p>
        We respect the privacy of our donors. Donor information is kept confidential and is used only for donation
        processing, communication, and reporting purposes, as outlined in our Privacy Policy. We do not sell or share
        donor information with third parties except as necessary to process donations or as required by law.
      </p>
    ),
  },
  {
    id: 'contact',
    title: '11. Contact us',
    open: true,
    body: (
      <>
        <p>If you have any questions about our Donation Policy or need help with a donation, please contact us:</p>
        <LegalContact />
      </>
    ),
  },
]

const DonationPolicy = () => (
  <LegalPage
    title="Donation policy"
    seoDescription={`How ${ORG_NAME} accepts, processes and distributes your zakat, sadaqah and general donations, and when a donation can be refunded.`}
    canonicalPath="/donation-policy"
    description="How we accept, process and distribute your donations, and when a donation can be refunded."
    lastUpdated={LAST_UPDATED}
    sections={SECTIONS}
  />
)

export default DonationPolicy
