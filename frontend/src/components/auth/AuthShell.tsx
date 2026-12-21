/**
 * The frame of the account pages that render outside the public Layout
 * (/login, /register, /verify-email): the form on one side, a calm navy brand
 * panel on the other with the logo, the tagline and the facts a donor can
 * check. The panel is hidden below `lg`, so a phone shows the form alone.
 *
 * Nothing in here may carry the word "Email" in an accessible name: the e2e
 * login helper finds the inputs by their placeholders, and other specs match
 * labels by substring.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { defineMessages, useT } from '../../i18n'
import { C } from '../../i18n/common'
import TrustStrip from '../trust/TrustStrip'

const M = defineMessages({
  backToSite: { en: 'Back to the site', ar: 'العودة إلى الموقع' },
  panelEyebrow: { en: 'Your giving, in one place', ar: 'عطاؤك في مكان واحد' },
})

interface AuthShellProps {
  children: ReactNode
  /** Width of the form column: `md` (default) for short forms. */
  width?: 'md' | 'lg'
}

const AuthShell = ({ children, width = 'md' }: AuthShellProps) => {
  const t = useT()
  const year = new Date().getFullYear()

  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
      {/* Form column */}
      <div className="flex min-h-screen flex-col px-4 py-6 sm:px-8 lg:px-12">
        <div className="flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center rounded-lg lg:invisible">
            <img src="/logo.png" alt={t(C.homeLogoAlt)} width={48} height={48} className="h-12 w-12 object-contain" />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-primary-700 hover:bg-primary-50 hover:text-primary-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t(M.backToSite)}
          </Link>
        </div>

        <main id="main" className="flex flex-1 items-center justify-center py-10">
          <div className={width === 'lg' ? 'w-full max-w-lg' : 'w-full max-w-md'}>{children}</div>
        </main>

        <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-gray-500">
          <span>{t(C.copyright, { year })}</span>
          <Link to="/privacy-policy" className="hover:text-primary-800 hover:underline underline-offset-4">{t(C.privacyPolicy)}</Link>
          <Link to="/terms-of-service" className="hover:text-primary-800 hover:underline underline-offset-4">{t(C.termsOfService)}</Link>
        </footer>
      </div>

      {/* Brand panel: decoration and reassurance only, so it is hidden on phones. */}
      <aside className="band-navy relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-14">
        <Link to="/" className="inline-flex w-fit rounded-2xl bg-white p-2 shadow-sm">
          <img src="/logo.png" alt={t(C.homeLogoAlt)} width={64} height={64} className="h-16 w-16 object-contain" />
        </Link>

        <div className="max-w-md py-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-400">{t(M.panelEyebrow)}</p>
          <p className="mt-4 font-heading text-3xl font-semibold leading-tight text-white xl:text-4xl">{t(C.tagline)}</p>
          <p className="mt-5 text-base leading-relaxed text-primary-100">{t(C.mission)}</p>
        </div>

        <div className="border-t border-white/15 pt-8">
          <TrustStrip tone="dark" className="flex-col !items-start" />
        </div>

        {/* A quiet arc in the corner, in the panel's own navy: texture, not decoration. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-24 -top-24 h-72 w-72 rounded-full border border-white/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -end-10 -top-10 h-44 w-44 rounded-full border border-white/10"
        />
      </aside>
    </div>
  )
}

export default AuthShell

/** The page title block shared by the account pages. */
export const AuthHeading = ({ title, lead, icon }: { title: ReactNode; lead?: ReactNode; icon?: ReactNode }) => (
  <div className="mb-8">
    {icon && <div className="mb-5">{icon}</div>}
    <h1 className="font-heading text-3xl font-semibold text-primary-950 sm:text-4xl">{title}</h1>
    {lead && <p className="mt-3 text-base text-gray-600">{lead}</p>}
  </div>
)
