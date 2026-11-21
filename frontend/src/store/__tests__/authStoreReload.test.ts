/**
 * Reloading a page keeps the admin signed in from the very first render.
 *
 * Each test loads the store module afresh after seeding localStorage, which is
 * exactly what a browser reload does. Before this, the session was restored in
 * an effect after the first render, and every reload of /admin/... bounced to
 * /login and then to the home page.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

const ADMIN = { id: 1, email: 'admin@myzakat.org', is_active: true, is_admin: true, role: 'admin', created_at: '' }

async function freshStore() {
  vi.resetModules()
  return (await import('../authStore')).useAuthStore
}

describe('a reload', () => {
  beforeEach(() => localStorage.clear())

  it('starts signed in as the saved admin, before any effect runs', async () => {
    localStorage.setItem('auth_token', 'tok')
    localStorage.setItem('user_data', JSON.stringify(ADMIN))
    const state = (await freshStore()).getState()
    expect(state.isAuthenticated).toBe(true)
    expect(state.isAdmin && state.isStaff).toBe(true)
    expect(state.token).toBe('tok')
  })

  it('starts signed out with nothing saved', async () => {
    expect((await freshStore()).getState().isAuthenticated).toBe(false)
  })

  it('drops a corrupt saved session instead of crashing', async () => {
    localStorage.setItem('auth_token', 'tok')
    localStorage.setItem('user_data', '{not json')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect((await freshStore()).getState().isAuthenticated).toBe(false)
    expect(localStorage.getItem('auth_token')).toBeNull()
  })

  it('ignores the old auth format, which App clears and asks to sign in again', async () => {
    localStorage.setItem('auth_token', 'tok')
    localStorage.setItem('user_data', JSON.stringify(ADMIN))
    localStorage.setItem('admin_data', '{}')
    expect((await freshStore()).getState().isAuthenticated).toBe(false)
  })
})
