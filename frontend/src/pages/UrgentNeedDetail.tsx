/**
 * An urgent appeal (/urgent-needs/<slug>): header with its photo and a Donate
 * button (/donate?purpose=<title>), then the appeal itself, written by staff
 * in HTML with its own CSS/JS (injected as is). Donate links inside that HTML
 * go to the same Donate form. Beside it on desktop, a sticky Donate card and
 * how a gift travels.
 */
import { useEffect, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from 'react-query'
import { urgentNeedsAPI } from '../utils/api'
import { IMAGE_WIDTHS } from '../utils/mediaHelpers'
import SEOHead from '../components/SEOHead'
import PageHeader from '../components/ui/PageHeader'
import GiftJourney from '../components/trust/GiftJourney'
import { repairText } from '../components/CompletedProjectCard'
import { sizedImage } from './Programs'
import { defineMessages, useT } from '../i18n'
import { C } from '../i18n/common'

const M = defineMessages({
  loading: { en: 'Loading', ar: 'جارٍ التحميل' },
  eyebrow: { en: 'Urgent appeal', ar: 'نداء عاجل' },
  notFound: { en: 'We could not find this appeal', ar: 'لم نعثر على هذا النداء' },
  notFoundBody: { en: 'It may have closed. You can still give where the need is greatest.', ar: 'ربما أُغلق. ويمكنك مع ذلك التبرع حيث تشتد الحاجة.' },
  donate: { en: 'Donate to this appeal', ar: 'تبرّع لهذا النداء' },
  giveHeading: { en: 'Give to this appeal', ar: 'تبرّع لهذا النداء' },
  secure: {
    en: 'Secure card payment through Stripe. Your tax receipt arrives by email.',
    ar: 'دفع آمن بالبطاقة عبر Stripe، ويصلك إيصالك الضريبي بالبريد الإلكتروني.',
  },
  details: { en: 'About this appeal', ar: 'تفاصيل النداء' },
  comingSoon: { en: 'More details are on the way.', ar: 'المزيد من التفاصيل قريبًا.' },
})

const UrgentNeedDetail = () => {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const jsRef = useRef<HTMLScriptElement | null>(null)
  const cssRef = useRef<HTMLStyleElement | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const t = useT()

  const { data: need, isLoading, error } = useQuery(
    ['urgent-need', slug],
    () => urgentNeedsAPI.getBySlug(slug!),
    {
      enabled: !!slug,
      retry: false,
    }
  )

  useEffect(() => {
    // Clean up any existing urgent need CSS/JS from previous visits
    // Remove all style elements with IDs starting with 'urgent-need-css-'
    const existingStyles = document.querySelectorAll('style[id^="urgent-need-css-"]')
    existingStyles.forEach((style) => {
      style.remove()
    })
    
    // Remove any existing urgent need scripts
    const existingScripts = document.querySelectorAll('script[data-urgent-need]')
    existingScripts.forEach((script) => {
      script.remove()
    })

    // Inject CSS
    if (need?.css_content) {
      const styleId = `urgent-need-css-${need.id}`
      const styleElement = document.createElement('style')
      styleElement.id = styleId
      styleElement.textContent = need.css_content
      document.head.appendChild(styleElement)
      cssRef.current = styleElement
    }

    // Suppress window.alert so injected JS cannot block navigation with pop-ups
    const originalAlert = window.alert
    window.alert = () => {}

    // Inject JS
    if (need?.js_content) {
      const script = document.createElement('script')
      script.setAttribute('data-urgent-need', 'true')
      script.textContent = need.js_content
      document.body.appendChild(script)
      jsRef.current = script
    }

    // Cleanup function - remove CSS and JS when component unmounts or need changes
    return () => {
      // Restore original alert
      window.alert = originalAlert

      // Remove CSS
      if (cssRef.current && cssRef.current.parentNode) {
        cssRef.current.parentNode.removeChild(cssRef.current)
        cssRef.current = null
      }

      // Remove JS
      if (jsRef.current && jsRef.current.parentNode) {
        jsRef.current.parentNode.removeChild(jsRef.current)
        jsRef.current = null
      }
    }
  }, [need])

  // Intercept clicks on donate links/buttons within the injected HTML content.
  // Redirects to /donate with the urgent need title pre-selected, skipping any
  // alert() calls that may have been attached by the custom JS.
  useEffect(() => {
    const container = contentRef.current
    if (!container || !need) return

    const handleClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a, button')
      if (!target) return

      const text = (target.textContent || '').toLowerCase()
      const href = (target as HTMLAnchorElement).href || ''

      const isDonateAction =
        text.includes('donate') ||
        href.includes('/donate') ||
        href.endsWith('#donate') ||
        target.classList.contains('donate-btn') ||
        target.getAttribute('data-action') === 'donate'

      if (isDonateAction) {
        e.preventDefault()
        e.stopPropagation()
        navigate(`/donate?purpose=${encodeURIComponent(need.title)}`)
      }
    }

    container.addEventListener('click', handleClick, true)
    return () => container.removeEventListener('click', handleClick, true)
  }, [need, navigate])

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" role="status">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-primary-600" aria-hidden="true"></div>
        <span className="sr-only">{t(M.loading)}</span>
      </div>
    )
  }

  if (error || !need) {
    return (
      <>
        <SEOHead title={t(M.notFound)} noindex />
        <PageHeader title={t(M.notFound)} description={t(M.notFoundBody)}
          actions={(
            <>
              <Link to="/donate" className="btn-primary">{t(C.donateNow)}</Link>
              <Link to="/" className="btn-secondary">{t(C.backToHome)}</Link>
            </>
          )} />
      </>
    )
  }

  const title = repairText(need.title)
  const summary = repairText(need.short_description)
  const imageUrl = sizedImage(need.image_url, IMAGE_WIDTHS.LARGE)
  const donateHref = `/donate?purpose=${encodeURIComponent(need.title)}`
  const crumbLabel = title.length > 42 ? `${title.slice(0, 40).trimEnd()}…` : title

  return (
    <>
      <SEOHead
        title={title}
        description={summary || undefined}
        canonicalPath={`/urgent-needs/${slug}`}
        ogImage={imageUrl || undefined}
      />

      <PageHeader
        eyebrow={t(M.eyebrow)}
        title={title}
        crumbLabel={crumbLabel}
        // The appeal's HTML usually opens with the same subtitle, so it is only shown without it.
        description={!need.html_content && summary ? summary : undefined}
        image={imageUrl ? { src: imageUrl, alt: '' } : null}
        actions={<Link to={donateHref} className="btn-primary btn-lg">{t(M.donate)}</Link>}
      />

      <section className="section" aria-labelledby="details-title">
        <div className="section-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
          <div ref={contentRef} className="min-w-0">
            <h2 id="details-title" className="sr-only">{t(M.details)}</h2>
            {need.html_content ? (
              <div
                className="urgent-need-content prose prose-lg max-w-none"
                dir="auto" dangerouslySetInnerHTML={{ __html: need.html_content }}
              />
            ) : (
              <p className="text-gray-700">{t(M.comingSoon)}</p>
            )}
          </div>

          <aside>
            <div className="space-y-6 lg:sticky lg:top-24">
              <section id="donate" aria-labelledby="give-title" className="card">
                <h2 id="give-title" className="text-lg font-semibold text-primary-950">{t(M.giveHeading)}</h2>
                <p className="mt-1 text-sm text-gray-600 rtl:text-right" dir="auto">{title}</p>
                <Link to={donateHref} className="btn-primary mt-5 w-full">{t(M.donate)}</Link>
                <p className="mt-3 text-center text-xs leading-relaxed text-gray-600">{t(M.secure)}</p>
              </section>
              <GiftJourney variant="compact" headingId="journey-side" />
            </div>
          </aside>
        </div>
      </section>
    </>
  )
}

export default UrgentNeedDetail
