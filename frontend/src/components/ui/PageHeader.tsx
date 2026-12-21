import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { clsx } from 'clsx'
import { defineMessages, useT } from '../../i18n'
import { C } from '../../i18n/common'

const M = defineMessages({
  breadcrumb: { en: 'Breadcrumb', ar: 'مسار التنقل' },
})

export interface Crumb {
  to: string
  label: string
}

export interface PageHeaderProps {
  /** Small label above the title (e.g. "Zakat guide"). */
  eyebrow?: ReactNode
  /** Rendered as the page's single <h1>. */
  title: ReactNode
  /** One or two sentences at most. */
  description?: ReactNode
  /** Primary (and at most one secondary) action, e.g. a `.btn-primary` link. */
  actions?: ReactNode
  /** `left` (default) or `center`. */
  align?: 'left' | 'center'
  className?: string
  /** Extra content under the header text (e.g. a meta line). */
  children?: ReactNode
  /**
   * The trail between Home and this page, e.g. [{ to: '/sponsor', label: 'Sponsor' }].
   * Home is always first and the current page (`crumbLabel`, else a string title) last.
   * Pass `crumbs={false}` to hide the trail.
   */
  crumbs?: Crumb[] | false
  /** Short name of this page for the trail when the title is long or not a string. */
  crumbLabel?: string
  /** A real photograph shown beside the text on wide screens. */
  image?: { src: string; alt: string } | null
}

/**
 * The one public page header: warm sand band, breadcrumb trail, serif h1. Every
 * public page opens with it, so the site reads as one place from page to page.
 */
const PageHeader = ({
  eyebrow, title, description, actions, align = 'left', className, children,
  crumbs = [], crumbLabel, image,
}: PageHeaderProps) => {
  const t = useT()
  const centered = align === 'center' && !image
  const current = crumbLabel ?? (typeof title === 'string' ? title : null)

  return (
    <div className={clsx('page-header', className)}>
      <div className={clsx('section-container', image && 'grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]')}>
        <div className={clsx('animate-enter', centered && 'text-center')}>
          {crumbs !== false && current && (
            <nav aria-label={t(M.breadcrumb)} className="mb-5">
              <ol className={clsx('flex flex-wrap items-center gap-1.5 text-sm text-gray-600', centered && 'justify-center')}>
                <li><Link to="/" className="hover:text-primary-800 hover:underline underline-offset-4">{t(C.home)}</Link></li>
                {crumbs.map((crumb) => (
                  <li key={crumb.to} className="inline-flex items-center gap-1.5">
                    <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-gray-400" />
                    <Link to={crumb.to} className="hover:text-primary-800 hover:underline underline-offset-4">{crumb.label}</Link>
                  </li>
                ))}
                <li className="inline-flex items-center gap-1.5">
                  <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 text-gray-400" />
                  <span aria-current="page" className="font-medium text-gray-900">{current}</span>
                </li>
              </ol>
            </nav>
          )}
          {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
          <h1 className={clsx('page-title max-w-4xl', centered && 'mx-auto')}>{title}</h1>
          {description && <p className={clsx('page-lead', centered && 'mx-auto')}>{description}</p>}
          {children}
          {actions && (
            <div className={clsx('mt-7 flex flex-wrap gap-3', centered && 'justify-center')}>{actions}</div>
          )}
        </div>
        {image && (
          <div className="hidden overflow-hidden rounded-3xl lg:block">
            <img src={image.src} alt={image.alt} className="aspect-[4/3] h-full w-full object-cover" loading="eager" />
          </div>
        )}
      </div>
    </div>
  )
}

export default PageHeader
