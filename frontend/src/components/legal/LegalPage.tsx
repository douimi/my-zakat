/**
 * Layout of the legal pages (privacy, donation policy, terms).
 *
 * These pages are English-only on purpose (App.tsx wraps them in `en(...)`)
 * until a human-reviewed legal translation exists, so the strings here are
 * plain English, not messages.
 *
 * Sections are collapsed by default (the owner's rule for long text), except
 * the ones a page marks `open` — the SMS sections stay open because carriers
 * reviewing the 10DLC campaign read them on this page. The table of contents
 * opens the section it jumps to, and so does a `#section` link from elsewhere.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import SEOHead from '../SEOHead'
import PageHeader from '../ui/PageHeader'
import { ORG } from '../../utils/org'

export interface LegalSection {
  id: string
  title: string
  /** Start expanded. */
  open?: boolean
  body: ReactNode
}

interface LegalPageProps {
  title: string
  seoDescription: string
  canonicalPath: string
  description: ReactNode
  lastUpdated: string
  sections: LegalSection[]
}

const openAndScroll = (id: string) => {
  const target = document.getElementById(id)
  if (!(target instanceof HTMLDetailsElement)) return
  target.open = true
  target.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  target.querySelector('summary')?.focus({ preventScroll: true })
}

const LegalPage = ({ title, seoDescription, canonicalPath, description, lastUpdated, sections }: LegalPageProps) => {
  const [allOpen, setAllOpen] = useState(false)

  // A link such as /privacy-policy#sms opens that section on arrival.
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id) window.setTimeout(() => openAndScroll(id), 0)
  }, [])

  const toggleAll = () => {
    const next = !allOpen
    sections.forEach(({ id }) => {
      const el = document.getElementById(id)
      if (el instanceof HTMLDetailsElement) el.open = next
    })
    setAllOpen(next)
  }

  const toc = (
    <ol className="space-y-1 text-sm">
      {sections.map((section) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            onClick={(event) => {
              event.preventDefault()
              window.history.replaceState(null, '', `#${section.id}`)
              openAndScroll(section.id)
            }}
            className="block rounded-lg px-3 py-1.5 text-gray-700 hover:bg-sand-100 hover:text-primary-900"
          >
            {section.title}
          </a>
        </li>
      ))}
    </ol>
  )

  return (
    <div className="bg-white">
      <SEOHead title={title} description={seoDescription} canonicalPath={canonicalPath} />
      <PageHeader title={title} description={description}>
        <p className="mt-4 text-sm text-gray-600">Last updated: {lastUpdated}</p>
      </PageHeader>

      <div className="section-container py-10 sm:py-14">
        <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start xl:gap-12">
          {/* Table of contents: a sticky sidebar on wide screens, a collapsed panel on phones. */}
          <nav aria-label="On this page" className="lg:sticky lg:top-24">
            <details className="disclosure lg:hidden">
              <summary>
                <span className="disclosure-title">On this page</span>
              </summary>
              {toc}
            </details>
            <div className="hidden lg:block">
              <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-gray-600">On this page</p>
              {toc}
            </div>
          </nav>

          <div className="min-w-0 max-w-3xl">
            <div className="mb-4 flex justify-end">
              <button type="button" onClick={toggleAll} className="btn-ghost btn-sm">
                {allOpen ? 'Collapse all sections' : 'Expand all sections'}
              </button>
            </div>
            <div className="space-y-3">
              {sections.map((section) => (
                <details key={section.id} id={section.id} open={section.open || undefined} className="disclosure scroll-mt-24">
                  <summary>
                    <h2 className="disclosure-title text-lg">{section.title}</h2>
                  </summary>
                  <div className="prose max-w-none">{section.body}</div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default LegalPage

/** The organisation's contact block, from ORG so it never drifts. */
export const LegalContact = ({ className }: { className?: string }) => (
  <address className={clsx('not-italic rounded-xl border border-sand-200 bg-sand-50 p-4 text-gray-700', className)}>
    <strong className="text-gray-900">{ORG.legalName} ({ORG.brand})</strong>
    <br />
    EIN {ORG.ein}
    <br />
    P.O. Box 2250, Winchester, VA 22604
    <br />
    Email: <a href={`mailto:${ORG.email}`}>{ORG.email}</a>
    <br />
    Phone: <a href={ORG.phoneHref}>{ORG.phoneDisplay}</a>
  </address>
)

/** "Zakat Distribution Foundation (MyZakat)", the name every legal page opens with. */
export const ORG_NAME = `${ORG.legalName} (${ORG.brand})`
