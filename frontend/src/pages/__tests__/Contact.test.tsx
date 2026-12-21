import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from 'react-query'
import { render } from '../../test/utils'
import Contact from '../Contact'
import { contactAPI } from '../../utils/api'

// Mock the contactAPI
vi.mock('../../utils/api', () => ({
  contactAPI: {
    create: vi.fn()
  },
  // Social links come from the public settings; none are set here.
  settingsAPI: {
    getAll: vi.fn().mockResolvedValue([])
  }
}))

// The page reports the outcome through the app's toasts.
const showSuccess = vi.fn()
const showError = vi.fn()
vi.mock('../../contexts/ToastContext', () => ({
  useToast: () => ({ showSuccess, showError }),
}))

const renderContact = () => render(
  <HelmetProvider>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Contact />
    </QueryClientProvider>
  </HelmetProvider>
)

describe('Contact Page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders page heading and description', () => {
    renderContact()

    expect(screen.getByRole('heading', { level: 1, name: 'Contact us' })).toBeInTheDocument()
    expect(screen.getByText(/Write to us or call/)).toBeInTheDocument()
  })

  it('renders contact form with all fields, each with a label', () => {
    renderContact()

    expect(screen.getByLabelText('Name')).toHaveAttribute('placeholder', 'Your name')
    expect(screen.getByLabelText('Email')).toHaveAttribute('placeholder', 'you@example.com')
    expect(screen.getByLabelText('Message')).toHaveAttribute('placeholder', 'How can we help?')
    expect(screen.getByRole('button', { name: /Send Message/i })).toBeInTheDocument()
  })

  it('renders contact information with working links', () => {
    renderContact()

    expect(screen.getByText('Other ways to reach us')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'info@myzakat.org' })).toHaveAttribute('href', 'mailto:info@myzakat.org')
    expect(screen.getByRole('link', { name: '1-833-MYZAKAT' })).toHaveAttribute('href', 'tel:+18336992528')
    expect(screen.getByText('P.O. Box 2250, Winchester, VA 22604')).toBeInTheDocument()
  })

  it('submits form successfully with valid data', async () => {
    const user = userEvent.setup()
    vi.mocked(contactAPI.create).mockResolvedValue({ id: 1 })

    renderContact()

    // Fill in the form
    await user.type(screen.getByPlaceholderText('Your name'), 'John Doe')
    await user.type(screen.getByPlaceholderText('you@example.com'), 'john@example.com')
    await user.type(screen.getByPlaceholderText('How can we help?'), 'This is a test message')

    // Submit the form
    await user.click(screen.getByRole('button', { name: /Send Message/i }))

    // Wait for API call
    await waitFor(() => {
      expect(contactAPI.create).toHaveBeenCalledWith({
        name: 'John Doe',
        email: 'john@example.com',
        message: 'This is a test message'
      })
    })

    // Success toast
    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith(
        'Message sent',
        'Thank you. We have emailed you a copy of your message, and we will reply as soon as we can.'
      )
    })
    expect(showError).not.toHaveBeenCalled()
  })

  it('shows an error toast on submission failure', async () => {
    const user = userEvent.setup()
    vi.mocked(contactAPI.create).mockRejectedValue(new Error('Network error'))

    renderContact()

    // Fill in the form
    await user.type(screen.getByPlaceholderText('Your name'), 'John Doe')
    await user.type(screen.getByPlaceholderText('you@example.com'), 'john@example.com')
    await user.type(screen.getByPlaceholderText('How can we help?'), 'Test message')

    // Submit the form
    await user.click(screen.getByRole('button', { name: /Send Message/i }))

    // Error toast
    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith('Message not sent', 'We could not send your message. Please try again, or email us at info@myzakat.org.')
    })
    expect(showSuccess).not.toHaveBeenCalled()
  })

  it('has required fields', async () => {
    const user = userEvent.setup()
    renderContact()

    const emailInput = screen.getByPlaceholderText('you@example.com')
    expect(emailInput).toHaveAttribute('type', 'email')

    // React Hook Form blocks an empty submission
    await user.click(screen.getByRole('button', { name: /Send Message/i }))
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Your name')).toHaveFocus()
    })
    expect(contactAPI.create).not.toHaveBeenCalled()
  })

  it('resets form after successful submission', async () => {
    const user = userEvent.setup()
    vi.mocked(contactAPI.create).mockResolvedValue({ id: 1 })

    renderContact()

    const nameInput = screen.getByPlaceholderText('Your name') as HTMLInputElement
    const emailInput = screen.getByPlaceholderText('you@example.com') as HTMLInputElement
    const messageInput = screen.getByPlaceholderText('How can we help?') as HTMLTextAreaElement

    // Fill in the form
    await user.type(nameInput, 'John Doe')
    await user.type(emailInput, 'john@example.com')
    await user.type(messageInput, 'Test message')

    // Submit
    await user.click(screen.getByRole('button', { name: /Send Message/i }))

    // Wait for form reset
    await waitFor(() => {
      expect(nameInput.value).toBe('')
      expect(emailInput.value).toBe('')
      expect(messageInput.value).toBe('')
    })
  })
})
