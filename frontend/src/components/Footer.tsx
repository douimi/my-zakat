import { Link } from 'react-router-dom'
import { Mail, Phone, MapPin } from 'lucide-react'
import { useT, type Message } from '../i18n'
import { C } from '../i18n/common'
import { ORG } from '../utils/org'
import TrustStrip from './trust/TrustStrip'
import SocialLinks from './trust/SocialLinks'
import { useOrphanDoorOpen } from '../hooks/useSponsorshipStats'

/**
 * Footer, on every public page. Its top row repeats the facts a donor can
 * check (501(c)(3), Stripe, receipts, field photos) and the social
 * profiles; the link groups follow a donor's path: give, work out your zakat,
 * learn who we are, or apply for help. Social profiles come from Admin →
 * Settings (see utils/org.ts); none is shown until a real URL is set.
 */
const LINK_GROUPS: { title: Message; links: { to: string; label: Message }[] }[] = [
  {
    title: C.give,
    links: [
      { to: '/donate', label: C.donate },
      { to: '/projects', label: C.projects },
      { to: '/programs', label: C.programs },
      { to: '/sponsor/orphans', label: C.sponsorAnOrphan },
      { to: '/sponsor/families', label: C.sponsorAFamily },
      { to: '/my-sponsorships', label: C.mySponsorships },
    ],
  },
  {
    title: C.zakat,
    links: [
      { to: '/zakat-calculator', label: C.zakatCalculator },
      { to: '/nisab', label: C.nisab },
      { to: '/zakat-on-gold', label: C.zakatOnGold },
      { to: '/zakat-education', label: C.zakatEducation },
    ],
  },
  {
    title: C.aboutUs,
    links: [
      { to: '/about', label: C.about },
      { to: '/how-we-work', label: C.howWeWork },
      { to: '/completed-projects', label: C.completedProjects },
      { to: '/stories', label: C.stories },
      { to: '/faq', label: C.faq },
      { to: '/contact', label: C.contact },
    ],
  },
  {
    title: C.applyForSupport,
    links: [
      { to: '/submit-proposal', label: C.submitProposal },
      { to: '/my-proposals', label: C.checkApplication },
      { to: '/sponsor/apply', label: C.requestSponsorship },
      { to: '/my-requests', label: C.followMyRequest },
    ],
  },
]

const LEGAL_LINKS: { to: string; label: Message }[] = [
  { to: '/privacy-policy', label: C.privacyPolicy },
  { to: '/donation-policy', label: C.donationPolicy },
  { to: '/terms-of-service', label: C.termsOfService },
  { to: '/sms-opt-in', label: C.smsSubscription },
]

const headingClass = 'mb-4 text-sm font-semibold text-white'
const linkClass = 'text-primary-100 transition-colors hover:text-white hover:underline underline-offset-4'

const Footer = () => {
  const t = useT()
  const orphanDoor = useOrphanDoorOpen()
  return (
    <footer className="bg-primary-900 text-white">
      {/* Facts a donor can check, and where to follow us. */}
      <div className="border-b border-white/10">
        <div className="section-container flex flex-col gap-5 py-6 lg:flex-row lg:items-center lg:justify-between">
          <TrustStrip tone="dark" />
          <SocialLinks />
        </div>
      </div>

      <div className="section-container py-12 sm:py-14">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4 lg:grid-cols-6">
          {/* Brand, mission, contact */}
          <div className="col-span-2 md:col-span-4 lg:col-span-2">
            <Link to="/" className="mb-5 inline-flex rounded-2xl bg-white p-1.5">
              <img src="/logo.png" alt={t(C.homeLogoAlt)} width={56} height={56} className="h-14 w-14 object-contain" />
            </Link>
            <p className="mb-1 font-heading text-lg font-semibold text-white">{t(C.tagline)}</p>
            <p className="mb-6 max-w-sm text-sm leading-relaxed text-primary-200">{t(C.mission)}</p>
            <ul className="space-y-2.5 text-sm">
              <li className="flex items-center gap-3">
                <Mail aria-hidden="true" className="h-4 w-4 flex-shrink-0 text-accent-400" />
                <a href={`mailto:${ORG.email}`} className={linkClass}>{ORG.email}</a>
              </li>
              <li className="flex items-center gap-3">
                <Phone aria-hidden="true" className="h-4 w-4 flex-shrink-0 text-accent-400" />
                <a href={ORG.phoneHref} className={`${linkClass} ltr-nums`} dir="ltr">{ORG.phoneDisplay}</a>
              </li>
              <li className="flex items-start gap-3">
                <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-400" />
                <span className="text-primary-100">{t(C.address)}</span>
              </li>
            </ul>
          </div>

          {LINK_GROUPS.map((group) => (
            <div key={group.title.en}>
              <h2 className={headingClass}>{t(group.title)}</h2>
              <ul className="space-y-2.5 text-sm">
                {group.links.filter((link) => orphanDoor || link.to !== '/sponsor/orphans').map((link) => (
                  <li key={link.to}>
                    <Link to={link.to} className={linkClass}>{t(link.label)}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="section-container flex flex-col gap-4 py-6 text-sm text-primary-200 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1">
            <p>{t(C.copyright, { year: new Date().getFullYear() })}</p>
            <p>{t(C.legalStatus)}</p>
          </div>
          <nav aria-label={t(C.legal)}>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {LEGAL_LINKS.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className={linkClass}>{t(link.label)}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  )
}

export default Footer
