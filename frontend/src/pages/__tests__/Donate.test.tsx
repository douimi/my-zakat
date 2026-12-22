import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from 'react-query'
import { HelmetProvider } from 'react-helmet-async'
import { ToastProvider } from '../../contexts/ToastContext'

// Mock Stripe
vi.mock('@stripe/react-stripe-js', () => ({
  Elements: ({ children }: any) => <div>{children}</div>,
  CardElement: () => <div data-testid="card-element">Card Input</div>,
  useStripe: () => ({
    redirectToCheckout: vi.fn().mockResolvedValue({ error: null }),
  }),
  useElements: () => ({}),
}))

// Mock API
vi.mock('../../utils/api', () => ({
  donationsAPI: {
    createPaymentSession: vi.fn(),
    createSubscription: vi.fn(),
    getStats: vi.fn().mockResolvedValue({
      total_donations: 50000,
      total_donors: 200,
      recent_donations: [],
      impact: { meals: 25000, families: 1200, orphans: 500 },
    }),
    getRecentPublic: vi.fn().mockResolvedValue([]),
  },
  getStaticFileUrl: (path: string) => `http://localhost:8000${path}`,
}))

// Mock auth store
vi.mock('../../store/authStore', () => ({
  useAuthStore: () => ({
    isAuthenticated: false,
    user: null,
  }),
}))

import Donate from '../Donate'
import { donationsAPI } from '../../utils/api'

const mockedDonationsAPI = vi.mocked(donationsAPI)

function renderDonate(initialEntries = ['/donate']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <HelmetProvider>
      <ToastProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={initialEntries}>
            <Donate />
          </MemoryRouter>
        </QueryClientProvider>
      </ToastProvider>
    </HelmetProvider>,
  )
}

describe('Donate Page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedDonationsAPI.createPaymentSession.mockResolvedValue({ id: 'cs_test_123' } as any)
  })

  it('renders the donation form with amount input', () => {
    renderDonate()
    // Should have at least one numeric input (the amount field)
    const inputs = screen.getAllByRole('spinbutton')
    expect(inputs.length).toBeGreaterThanOrEqual(1)
  })

  it('shows quick amount buttons', () => {
    renderDonate()
    for (const amt of ['$25', '$50', '$100', '$250', '$500', '$1,000']) {
      expect(screen.getByRole('button', { name: amt })).toBeInTheDocument()
    }
  })

  it('starts with an empty amount field, not a 0 to delete', () => {
    renderDonate()
    const input = screen.getByTestId('donate-amount-input') as HTMLInputElement
    expect(input.value).toBe('')
    expect(input).toHaveAttribute('placeholder', 'Or type another amount')
    expect(screen.getByTestId('donate-submit')).toHaveTextContent('Continue to payment')
  })

  it('names the amount and frequency on the pay button', async () => {
    const user = userEvent.setup()
    renderDonate()
    await user.click(screen.getByTestId('donate-amount-100'))
    expect(screen.getByTestId('donate-amount-input')).toHaveValue(100)
    expect(screen.getByTestId('donate-submit')).toHaveTextContent('Donate $100')
    await user.click(screen.getByTestId('donate-freq-monthly'))
    expect(screen.getByTestId('donate-submit')).toHaveTextContent('Donate $100 a month')
    expect(screen.getByText(/then on the same date each month until you cancel/)).toBeInTheDocument()
  })

  it('shows frequency options as one choice', () => {
    renderDonate()
    expect(screen.getByLabelText('One-time')).toBeChecked()
    expect(screen.getByLabelText('Monthly')).not.toBeChecked()
    expect(screen.getByLabelText('Annually')).not.toBeChecked()
  })

  it('asks one question about where the money goes, defaulting to where it is most needed', () => {
    renderDonate()
    expect(screen.getByRole('heading', { name: 'Where should your donation go?' })).toBeInTheDocument()
    expect(screen.getByLabelText(/Where the need is greatest/)).toBeChecked()
    expect(screen.getByTestId('donate-zakat')).not.toBeChecked()
    // The old static purpose list is gone.
    expect(screen.queryByTestId('donate-purpose')).toBeNull()
  })

  it('lays the form out in three numbered steps', () => {
    renderDonate()
    expect(screen.getByRole('heading', { level: 1, name: 'Make a donation' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'How much would you like to give?' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Where should we send your receipt?' })).toBeInTheDocument()
  })

  it('shows how the donation is protected, without the tax ID, with contact details', () => {
    renderDonate()
    const card = screen.getByRole('heading', { name: 'Your donation is protected' }).closest('section')!
    expect(card).toHaveTextContent('Zakat Distribution Foundation is a 501(c)(3) nonprofit. Donations are tax-deductible as allowed by law.')
    expect(card).not.toHaveTextContent(/33-2494058|\bEIN\b/)
    expect(screen.getByText(/You’ll pay on Stripe’s secure page/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /info@myzakat\.org/ })).toHaveAttribute('href', 'mailto:info@myzakat.org')
    expect(screen.getByRole('link', { name: /zakat calculator|what you owe/i })).toHaveAttribute('href', '/zakat-calculator')
  })

  it('never shows other donors, nor made-up impact estimates', async () => {
    const user = userEvent.setup()
    renderDonate()
    await user.click(screen.getByTestId('donate-amount-100'))
    expect(mockedDonationsAPI.getRecentPublic).not.toHaveBeenCalled()
    expect(screen.queryByText(/recent donations/i)).toBeNull()
    expect(screen.queryByText(/meals provided/i)).toBeNull()
    expect(screen.queryByText(/your impact/i)).toBeNull()
  })
})

describe('Donate Page - URL Parameters', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('pre-fills amount from URL parameter', () => {
    renderDonate(['/donate?amount=250'])
    // The amount input should be pre-filled - check via input value
    const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[]
    const amountInput = inputs.find((i) => i.value === '250')
    expect(amountInput).toBeDefined()
  })

  it('marks the gift as Zakat when the donor comes from the Zakat calculator', () => {
    renderDonate(['/donate?zakat_amount=312.50'])
    expect(screen.getByTestId('donate-zakat')).toBeChecked()
  })

  it('offers the cause a link named, selected, above "where most needed"', () => {
    renderDonate(['/donate?purpose=Food%20for%20Gaza'])
    expect(screen.getByLabelText(/Food for Gaza/)).toBeChecked()
    expect(screen.getByLabelText(/Where the need is greatest/)).not.toBeChecked()
  })

  it('shows an obligation from a calculator as fixed, not as the Zakat box', () => {
    renderDonate(['/donate?purpose=Kaffarah&amount=120'])
    expect(screen.getByTestId('donate-giving-type')).toHaveTextContent('You are paying: Kaffarah')
    expect(screen.queryByTestId('donate-zakat')).toBeNull()
  })

  it('sends a prefilled zakat gift to Stripe checkout', async () => {
    const user = userEvent.setup()
    mockedDonationsAPI.createPaymentSession.mockResolvedValue({ id: 'cs_test_1' } as any)
    renderDonate(['/donate?amount=250&purpose=Zakat'])
    expect(screen.getByTestId('donate-zakat')).toBeChecked()
    await user.type(screen.getByTestId('donate-name'), 'Test Donor')
    await user.type(screen.getByTestId('donate-email'), 'donor@example.com')
    await user.click(screen.getByTestId('donate-submit'))
    expect(mockedDonationsAPI.createPaymentSession).toHaveBeenCalledWith(expect.objectContaining({
      amount: 250, name: 'Test Donor', email: 'donor@example.com', purpose: 'Zakat', frequency: 'One-Time',
    }))
  })

  it('asks for an amount instead of submitting without one', async () => {
    const user = userEvent.setup()
    renderDonate()
    await user.type(screen.getByTestId('donate-name'), 'Test Donor')
    await user.type(screen.getByTestId('donate-email'), 'donor@example.com')
    await user.click(screen.getByTestId('donate-submit'))
    expect(await screen.findAllByText('Choose or enter an amount.')).not.toHaveLength(0)
    expect(mockedDonationsAPI.createPaymentSession).not.toHaveBeenCalled()
  })
})
