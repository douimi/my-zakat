/**
 * The homepage donation widget hands amount and frequency to /donate; it never
 * sends a donor on without a usable amount.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import QuickDonate from '../home/QuickDonate'

const DonatePage = () => {
  const { search } = useLocation()
  return <p data-testid="donate-search">{search}</p>
}

const renderWidget = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<QuickDonate />} />
        <Route path="/donate" element={<DonatePage />} />
      </Routes>
    </MemoryRouter>,
  )

const params = () => new URLSearchParams(screen.getByTestId('donate-search').textContent || '')

describe('QuickDonate', () => {
  afterEach(cleanup)

  it('starts on a one-time $100 gift and continues to /donate with it', () => {
    renderWidget()
    expect(screen.getByRole('radio', { name: '$100' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'One-time' })).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: 'Donate $100' }))
    expect(params().get('amount')).toBe('100')
    expect(params().get('frequency')).toBe('One-Time')
  })

  it('passes a monthly preset', () => {
    renderWidget()
    fireEvent.click(screen.getByRole('radio', { name: 'Monthly' }))
    fireEvent.click(screen.getByRole('radio', { name: '$250' }))

    fireEvent.click(screen.getByRole('button', { name: 'Donate $250 a month' }))
    expect(params().get('amount')).toBe('250')
    expect(params().get('frequency')).toBe('Monthly')
  })

  it('takes another amount, and refuses an empty one', () => {
    renderWidget()
    const other = screen.getByLabelText('Other amount, in US dollars')

    fireEvent.change(other, { target: { value: '' } })
    fireEvent.focus(other)
    // Typing then clearing leaves no amount at all.
    fireEvent.change(other, { target: { value: '5' } })
    fireEvent.change(other, { target: { value: '' } })
    expect(screen.getByRole('radio', { name: '$100' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Donate' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount of $1 or more.')
    expect(screen.queryByTestId('donate-search')).toBeNull()

    fireEvent.change(other, { target: { value: '75.5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Donate $75.50' }))
    expect(params().get('amount')).toBe('75.5')
  })
})
