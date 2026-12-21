/**
 * /zakat-al-fitr-calculator and /kaffarah-calculator: the result panel works
 * from what the visitor types, never from a price of ours, and the one Give
 * link carries the amount and the purpose through to /donate.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import ZakatAlFitrCalculator from '../ZakatAlFitrCalculator'
import KaffarahCalculator from '../KaffarahCalculator'
import { fetchNisab } from '../../utils/nisabApi'

vi.mock('../../utils/nisabApi', async (importActual) => ({
  ...(await importActual<typeof import('../../utils/nisabApi')>()),
  fetchNisab: vi.fn(),
}))

const renderPage = (page: JSX.Element) =>
  render(
    <HelmetProvider>
      <MemoryRouter>{page}</MemoryRouter>
    </HelmetProvider>,
  )

describe('Zakat al-fitr calculator', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchNisab).mockResolvedValue(null)
  })

  it('shows the measure but no money until a food price is entered', async () => {
    renderPage(<ZakatAlFitrCalculator />)

    expect(screen.getByRole('spinbutton', { name: /price of 1 kg/i })).toHaveValue(null)
    expect(screen.getAllByText('2.75 kg').length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: /give zakat al-fitr/i })).not.toBeInTheDocument()
  })

  it('works out the household total and links to /donate with it', async () => {
    const user = userEvent.setup()
    renderPage(<ZakatAlFitrCalculator />)

    const household = screen.getByRole('spinbutton', { name: /number of people/i })
    await user.clear(household)
    await user.type(household, '5')
    await user.type(screen.getByRole('spinbutton', { name: /price of 1 kg/i }), '4')

    expect(screen.getAllByText('$55.00').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /give zakat al-fitr/i }))
      .toHaveAttribute('href', '/donate?purpose=Zakat%20al-Fitr&amount=55.00')
  })
})

describe('Kaffarah calculator', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchNisab).mockResolvedValue(null)
  })

  it('says first that a fast missed through illness is made up, not expiated', () => {
    renderPage(<KaffarahCalculator />)

    const notice = screen.getByRole('region', { name: /what kaffarah is not/i })
    expect(within(notice).getByText(/made up day for day/i)).toBeInTheDocument()
  })

  it('counts sixty people per day and links the cost to /donate as kaffarah', async () => {
    const user = userEvent.setup()
    renderPage(<KaffarahCalculator />)

    const days = screen.getByRole('spinbutton', { name: /ramadan days broken deliberately/i })
    await user.clear(days)
    await user.type(days, '2')
    expect(screen.queryByRole('link', { name: /give kaffarah/i })).not.toBeInTheDocument()

    await user.type(screen.getByRole('spinbutton', { name: /cost of a day/i }), '5')

    expect(screen.getAllByText('$600.00').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /give kaffarah/i }))
      .toHaveAttribute('href', '/donate?purpose=Kaffarah&amount=600.00')
  })
})
