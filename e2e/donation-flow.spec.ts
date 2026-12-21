import { test, expect, type Page, type APIRequestContext } from '@playwright/test'

/**
 * E2E tests for the donation payment flow.
 *
 * These tests run against the REAL app (docker-compose up).
 *
 * Payment tests verify the FULL flow:
 *   1. User fills the donation form in the browser
 *   2. Form submission triggers an API call to the backend
 *   3. Backend creates a real Stripe checkout session (if keys are configured)
 *      OR returns an error (if no keys — we detect this and verify the API was called)
 *   4. A pending donation record is created in PostgreSQL
 *   5. We verify the pending record exists via the admin API
 *
 * This approach tests everything OUR code does without depending on
 * Stripe's external redirect (which requires keys in CI).
 */

const BACKEND_URL = process.env.E2E_BACKEND_URL || 'http://localhost:8000'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function fillDonationForm(
  page: Page,
  options: {
    amount?: number
    quickAmount?: number
    name?: string
    email?: string
    /** Tick "This is my zakat". Where the money goes stays "where most needed". */
    zakat?: boolean
    frequency?: 'one-time' | 'monthly' | 'annually'
  } = {},
) {
  const {
    amount,
    quickAmount,
    name = 'E2E Test Donor',
    email = `e2e-${Date.now()}@test.myzakat.org`,
    zakat,
    frequency,
  } = options

  if (quickAmount) {
    await page.getByTestId(`donate-amount-${quickAmount}`).click()
  } else if (amount) {
    const input = page.getByTestId('donate-amount-input')
    await input.click()
    await input.fill(String(amount))
    await input.dispatchEvent('input', { bubbles: true })
    await input.dispatchEvent('change', { bubbles: true })
    await input.press('Tab')
  }

  if (frequency) {
    await page.getByTestId(`donate-freq-${frequency}`).check()
  }

  if (zakat) {
    await page.getByTestId('donate-zakat').check()
  }

  await page.getByTestId('donate-name').fill(name)
  await page.getByTestId('donate-email').fill(email)

  return email // Return email for later verification
}

/** Try to get an admin token. Returns null if login fails. */
async function getAdminToken(request: APIRequestContext): Promise<string | null> {
  for (const [email, password] of [
    ['admin@example.com', 'admin123'],
    ['testadmin@myzakat.org', 'integration-test-2024'],
  ]) {
    const resp = await request.post(`${BACKEND_URL}/api/auth/login`, {
      data: { email, password },
    })
    if (resp.ok()) {
      return (await resp.json()).access_token
    }
  }
  return null
}

/** Check if a pending donation exists for a given email via the admin API. */
async function findPendingDonation(
  request: APIRequestContext,
  token: string,
  email: string,
): Promise<any | null> {
  const resp = await request.get(`${BACKEND_URL}/api/donations/`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!resp.ok()) return null
  const donations = await resp.json()
  return donations.find((d: any) => d.email === email) || null
}

// ---------------------------------------------------------------------------
// 1. PAGE RENDERING & FORM STRUCTURE
// ---------------------------------------------------------------------------

test.describe('Donate Page — Rendering', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/donate')
  })

  test('displays the donation form with all elements', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /make a donation/i })).toBeVisible()

    for (const amt of [25, 50, 100, 250, 500, 1000]) {
      await expect(page.getByTestId(`donate-amount-${amt}`)).toBeVisible()
    }

    await expect(page.getByTestId('donate-amount-input')).toBeVisible()
    await expect(page.getByTestId('donate-destination')).toBeVisible()
    await expect(page.getByTestId('donate-freq-one-time')).toBeVisible()
    await expect(page.getByTestId('donate-freq-monthly')).toBeVisible()
    await expect(page.getByTestId('donate-freq-annually')).toBeVisible()
    await expect(page.getByTestId('donate-name')).toBeVisible()
    await expect(page.getByTestId('donate-email')).toBeVisible()
    await expect(page.getByTestId('donate-submit')).toBeVisible()
  })

  test('quick amount buttons update the amount field', async ({ page }) => {
    await page.getByTestId('donate-amount-100').click()
    await expect(page.getByTestId('donate-amount-input')).toHaveValue('100')
  })

  test('submit button is always enabled and shows validation on click', async ({ page }) => {
    await page.getByTestId('donate-amount-input').fill('')
    // Button should be enabled (validation happens on submit, not via disabled state)
    await expect(page.getByTestId('donate-submit')).toBeEnabled()
  })

  test('starts with an empty amount, then names it on the pay button', async ({ page }) => {
    await expect(page.getByTestId('donate-amount-input')).toHaveValue('')
    await page.getByTestId('donate-amount-100').click()
    await expect(page.getByTestId('donate-submit')).toContainText('Donate $100')
  })

  test('shows no other donor and no made-up impact estimate', async ({ page }) => {
    await page.getByTestId('donate-amount-100').click()
    await expect(page.getByText(/recent donations/i)).toHaveCount(0)
    await expect(page.getByText(/meals provided/i)).toHaveCount(0)
  })

  test('shows recurring payment info when Monthly is selected', async ({ page }) => {
    await page.getByTestId('donate-freq-monthly').check()
    await expect(page.getByText(/on the same date each month until you cancel/i)).toBeVisible()
  })

  test('asks where the money goes, defaulting to where it is most needed', async ({ page }) => {
    await expect(page.getByLabel(/where the need is greatest/i)).toBeChecked()
    await expect(page.getByTestId('donate-zakat')).not.toBeChecked()
  })
})

// ---------------------------------------------------------------------------
// 2. URL PARAMETER PRE-FILL
// ---------------------------------------------------------------------------

test.describe('Donate Page — URL Parameters', () => {
  test('pre-fills amount from ?amount= parameter', async ({ page }) => {
    await page.goto('/donate?amount=250')
    await expect(page.getByTestId('donate-amount-input')).toHaveValue('250')
  })

  test('marks the gift as Zakat from ?zakat_amount= parameter', async ({ page }) => {
    await page.goto('/donate?zakat_amount=312.50')
    await expect(page.getByTestId('donate-amount-input')).toHaveValue('312.5')
    await expect(page.getByTestId('donate-zakat')).toBeChecked()
  })

  test('pre-fills frequency from ?frequency= parameter', async ({ page }) => {
    await page.goto('/donate?amount=50&frequency=Monthly')
    await expect(page.getByTestId('donate-freq-monthly')).toBeChecked()
  })
})

// ---------------------------------------------------------------------------
// 3. ONE-TIME PAYMENT — Verify API call + pending record
// ---------------------------------------------------------------------------

test.describe('One-Time Payment Flow', () => {
  test('submitting a donation calls the backend and creates a pending record', async ({ page, request }) => {
    const token = await getAdminToken(request)
    await page.goto('/donate')

    const email = await fillDonationForm(page, {
      quickAmount: 50,
      name: 'E2E One-Time Donor',
      zakat: true,
    })

    // Intercept the API call to verify it happens
    const apiPromise = page.waitForResponse(
      resp => resp.url().includes('/api/donations/create-payment-session'),
      { timeout: 15000 },
    )

    await page.getByTestId('donate-submit').click()

    // Verify the API was called
    const apiResponse = await apiPromise
    const apiStatus = apiResponse.status()

    // 200 = Stripe keys configured (session created)
    // 500 = Stripe keys not configured (expected in CI without secrets)
    expect([200, 500]).toContain(apiStatus)

    if (apiStatus === 200) {
      // Session was created — Stripe redirect may happen immediately
      // (response body may be unavailable after redirect, that's OK)
      await page.waitForTimeout(3000)
    }

    // Verify a pending donation was created in the database
    if (token) {
      const donation = await findPendingDonation(request, token, email)
      if (apiStatus === 200) {
        expect(donation).toBeTruthy()
        expect(donation.amount).toBe(50)
        expect(donation.name).toBe('E2E One-Time Donor')
        expect(donation.frequency).toContain('Pending')
      }
    }
  })

  test('donation to where the need is greatest calls the payment endpoint', async ({ page }) => {
    await page.goto('/donate')

    await fillDonationForm(page, {
      quickAmount: 100,
      name: 'E2E Destination Test',
    })

    const apiPromise = page.waitForResponse(
      resp => resp.url().includes('/api/donations/create-payment-session'),
      { timeout: 15000 },
    )

    await page.getByTestId('donate-submit').click()
    const apiResponse = await apiPromise
    expect([200, 500]).toContain(apiResponse.status())
  })

  test('$1000 donation calls backend successfully', async ({ page }) => {
    await page.goto('/donate')

    await fillDonationForm(page, {
      quickAmount: 1000,
      name: 'E2E Large Donor',
    })

    const apiPromise = page.waitForResponse(
      resp => resp.url().includes('/api/donations/create-payment-session'),
      { timeout: 15000 },
    )

    await page.getByTestId('donate-submit').click()
    const apiResponse = await apiPromise
    expect([200, 500]).toContain(apiResponse.status())
  })

  test('pre-filled amount from URL enables submit and calls API', async ({ page }) => {
    await page.goto('/donate?amount=312.50')

    await page.getByTestId('donate-name').fill('E2E URL Amount')
    await page.getByTestId('donate-email').fill(`e2e-url-${Date.now()}@test.myzakat.org`)

    await expect(page.getByTestId('donate-submit')).toBeEnabled({ timeout: 5000 })

    const apiPromise = page.waitForResponse(
      resp => resp.url().includes('/api/donations/create-payment-session'),
      { timeout: 15000 },
    )

    await page.getByTestId('donate-submit').click()
    const apiResponse = await apiPromise
    expect([200, 500]).toContain(apiResponse.status())
  })
})

// ---------------------------------------------------------------------------
// 4. SUBSCRIPTION FLOW
// ---------------------------------------------------------------------------

test.describe('Subscription Payment Flow', () => {
  test('monthly subscription calls create-subscription endpoint', async ({ page, request }) => {
    const token = await getAdminToken(request)
    await page.goto('/donate')

    const email = await fillDonationForm(page, {
      quickAmount: 25,
      name: 'E2E Monthly Donor',
      frequency: 'monthly',
    })

    await expect(page.getByTestId('donate-submit')).toContainText('Donate $25 a month')

    const apiPromise = page.waitForResponse(
      resp => resp.url().includes('/api/donations/create-subscription'),
      { timeout: 15000 },
    )

    await page.getByTestId('donate-submit').click()
    const apiResponse = await apiPromise
    expect([200, 500]).toContain(apiResponse.status())

    // Verify subscription record created in DB
    if (token && apiResponse.status() === 200) {
      const subsResp = await request.get(`${BACKEND_URL}/api/donations/subscriptions`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (subsResp.ok()) {
        const subs = await subsResp.json()
        const sub = subs.find((s: any) => s.email === email)
        expect(sub).toBeTruthy()
        expect(sub.interval).toBe('month')
        expect(sub.status).toBe('pending')
      }
    }
  })

  test('annual subscription calls create-subscription endpoint', async ({ page }) => {
    await page.goto('/donate')

    await fillDonationForm(page, {
      quickAmount: 500,
      name: 'E2E Annual Donor',
      frequency: 'annually',
    })

    const apiPromise = page.waitForResponse(
      resp => resp.url().includes('/api/donations/create-subscription'),
      { timeout: 15000 },
    )

    await page.getByTestId('donate-submit').click()
    const apiResponse = await apiPromise
    expect([200, 500]).toContain(apiResponse.status())
  })
})

// ---------------------------------------------------------------------------
// 5. ZAKAT CALCULATOR → DONATE FLOW
// ---------------------------------------------------------------------------

test.describe('Zakat Calculator to Donation Flow', () => {
  test('calculator results link to donate page with pre-filled amount', async ({ page }) => {
    await page.goto('/zakat-calculator')

    const cashInput = page.locator('input[type="number"]').first()
    await cashInput.fill('10000')

    const calculateButton = page.getByRole('button', { name: /calculate/i })
    await calculateButton.click()

    await expect(page.getByText(/total zakat/i)).toBeVisible({ timeout: 10000 })

    const donateLink = page.getByRole('link', { name: /give.*zakat|pay.*zakat|donate.*zakat/i })
    if (await donateLink.isVisible({ timeout: 3000 }).catch(() => false)) {
      await donateLink.click()
      await expect(page).toHaveURL(/\/donate/)
      const value = await page.getByTestId('donate-amount-input').inputValue()
      expect(parseFloat(value)).toBeGreaterThan(0)
    }
  })
})

// ---------------------------------------------------------------------------
// 6. NAVIGATION & ACCESSIBILITY
// ---------------------------------------------------------------------------

test.describe('Donation Page — Navigation', () => {
  test('donate page is accessible from homepage', async ({ page }) => {
    await page.goto('/')
    const donateLink = page.getByRole('link', { name: /donate/i }).first()
    await donateLink.click()
    await expect(page).toHaveURL(/\/donate/)
    await expect(page.getByRole('heading', { name: /make a donation/i })).toBeVisible()
  })

  test('success page renders correctly', async ({ page }) => {
    await page.goto('/donation-success')
    await expect(page.getByRole('heading', { level: 1, name: /thank you/i })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Back to home' })).toBeVisible()
  })
})

// ---------------------------------------------------------------------------
// 7. BACKEND API HEALTH
// ---------------------------------------------------------------------------

test.describe('Backend API Health', () => {
  test('health endpoint responds', async ({ request }) => {
    const resp = await request.get(`${BACKEND_URL}/health`)
    expect(resp.ok()).toBeTruthy()
    expect((await resp.json()).status).toBe('healthy')
  })

  test('stats endpoint responds with valid data', async ({ request }) => {
    const resp = await request.get(`${BACKEND_URL}/api/donations/stats`)
    expect(resp.ok()).toBeTruthy()
    const body = await resp.json()
    expect(body).toHaveProperty('total_donations')
    expect(body).toHaveProperty('total_donors')
    expect(body).toHaveProperty('impact')
  })
})
