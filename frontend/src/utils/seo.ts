/**
 * Shared SEO constants and JSON-LD schema generators for MyZakat.
 */

export const SEO = {
  siteName: 'MyZakat – Zakat Distribution Foundation',
  baseUrl: 'https://myzakat.org',
  defaultDescription:
    'MyZakat is a US 501(c)(3) nonprofit that delivers your zakat and sadaqah to families in need, and publishes photos from the field. Calculate your zakat and donate securely.',
  phone: '+1-833-699-2528',
  email: 'info@myzakat.org',
  address: {
    street: 'P.O. Box 2250',
    city: 'Winchester',
    state: 'VA',
    zip: '22604',
    country: 'US',
  },
} as const

/**
 * Global Organization + WebSite JSON-LD — rendered once in Layout.
 * `sameAs` takes the social profiles the admin has set (never placeholder URLs).
 */
export function getGlobalJsonLd(sameAs: string[] = []) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'NonprofitOrganization',
      '@id': `${SEO.baseUrl}/#organization`,
      name: 'MyZakat',
      legalName: 'Zakat Distribution Foundation',
      alternateName: 'MyZakat – Zakat Distribution Foundation',
      taxID: '33-2494058',
      url: SEO.baseUrl,
      logo: `${SEO.baseUrl}/logo.png`,
      description: SEO.defaultDescription,
      telephone: SEO.phone,
      email: SEO.email,
      address: {
        '@type': 'PostalAddress',
        streetAddress: SEO.address.street,
        addressLocality: SEO.address.city,
        addressRegion: SEO.address.state,
        postalCode: SEO.address.zip,
        addressCountry: SEO.address.country,
      },
      ...(sameAs.length > 0 ? { sameAs } : {}),
      nonprofitStatus: '501c3',
      areaServed: {
        '@type': 'Country',
        name: 'United States',
      },
      knowsAbout: [
        'Zakat',
        'Sadaqah',
        'Islamic Charitable Giving',
        'Zakat Calculation',
        'Zakat Distribution',
        'Kaffarah',
        'Zakat Al-Fitr',
        'Community Support',
        'Humanitarian Aid',
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': `${SEO.baseUrl}/#website`,
      name: SEO.siteName,
      url: SEO.baseUrl,
      publisher: { '@id': `${SEO.baseUrl}/#organization` },
      description: SEO.defaultDescription,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SEO.baseUrl}/programs?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ]
}

/** Breadcrumb JSON-LD helper */
export function getBreadcrumbJsonLd(
  items: { name: string; path: string }[]
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${SEO.baseUrl}${item.path}`,
    })),
  }
}

/** FAQ JSON-LD helper — useful for educational pages */
export function getFaqJsonLd(faqs: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  }
}

/** The year to stamp on a title. Derived, never hardcoded: a page whose title
 *  says 2026 in January 2027 looks abandoned, which is exactly the opposite of
 *  what a year in a title is for. */
export const currentYear = (): number => new Date().getFullYear()

/** A calculator, described as the free browser tool it is. */
export function getWebApplicationJsonLd(params: {
  name: string
  description: string
  path: string
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: params.name,
    description: params.description,
    url: `https://myzakat.org${params.path}`,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }
}

/** The steps of a calculation, for the "how to" surfaces. */
export function getHowToJsonLd(params: {
  name: string
  description: string
  steps: { name: string; text: string }[]
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: params.name,
    description: params.description,
    step: params.steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  }
}
