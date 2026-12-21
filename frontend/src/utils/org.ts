/**
 * The organisation's facts, in one place, so the footer, the donate page, the
 * "How we work" page and the receipts can never disagree. Every value here is
 * already published: the EIN and the 501(c)(3) line come from the donation
 * receipt (backend/email_templates/donation_receipt.*).
 */
export const ORG = {
  brand: 'MyZakat',
  /** Legal name as printed on the tax receipt. */
  legalName: 'Zakat Distribution Foundation',
  ein: '33-2494058',
  email: 'info@myzakat.org',
  phoneDisplay: '1-833-MYZAKAT',
  phoneHref: 'tel:+18336992528',
} as const

/**
 * Social profiles. The official ones (given by the owner, 2026-12-21) are the
 * defaults below; Admin → Settings → Social media can replace any of them or add
 * the other networks. A network with neither a setting nor a default is not
 * shown, so the site never links to a bare facebook.com home page again.
 */
export const SOCIAL_NETWORKS = [
  { key: 'social_facebook', name: 'Facebook', icon: '/icons/social/facebook.svg', defaultHref: 'https://www.facebook.com/myzakatZDF' },
  { key: 'social_instagram', name: 'Instagram', icon: '/icons/social/instagram.svg', defaultHref: 'https://www.instagram.com/myzakat.foundation' },
  { key: 'social_youtube', name: 'YouTube', icon: '/icons/social/youtube.svg', defaultHref: 'https://www.youtube.com/@zakatDistribution' },
  { key: 'social_tiktok', name: 'TikTok', icon: '/icons/social/tiktok.svg' },
  { key: 'social_x', name: 'X', icon: '/icons/social/x.svg' },
  { key: 'social_linkedin', name: 'LinkedIn', icon: '/icons/social/linkedin.svg' },
  { key: 'social_whatsapp', name: 'WhatsApp', icon: '/icons/social/whatsapp.svg' },
] as const

export type SocialKey = (typeof SOCIAL_NETWORKS)[number]['key']

/** Only real profile URLs: https, and not the network's bare home page. */
export const isProfileUrl = (value: string | undefined | null): value is string => {
  if (!value) return false
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:') return false
    return url.pathname.replace(/\/+$/, '').length > 0 || url.search.length > 0
  } catch {
    return false
  }
}
