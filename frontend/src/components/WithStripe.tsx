/**
 * Stripe Elements around the pages that take a payment (Donate, a sponsorship
 * profile). App.tsx loads this module lazily, so neither Stripe's React
 * bindings nor Stripe.js reach the homepage or any other page (audit E16):
 * the /pure entry adds js.stripe.com's script only when loadStripe() runs,
 * the first time one of those pages opens.
 */
import type { ReactNode } from 'react'
import { Elements } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js/pure'

let stripePromise: ReturnType<typeof loadStripe> | null = null
const getStripe = () => {
  if (!stripePromise) stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '')
  return stripePromise
}

const WithStripe = ({ children }: { children: ReactNode }) => <Elements stripe={getStripe()}>{children}</Elements>

export default WithStripe
