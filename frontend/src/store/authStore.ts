import { create } from 'zustand'
import { authAPI } from '../utils/api'

export type Role = 'admin' | 'manager' | 'field_staff' | 'user'

export interface User {
  id: number
  email: string
  name?: string
  is_active: boolean
  is_admin: boolean
  role?: Role
  created_at: string
}

function deriveRole(user: User | null): Role {
  if (!user) return 'user'
  if (
    user.role === 'admin' ||
    user.role === 'manager' ||
    user.role === 'field_staff' ||
    user.role === 'user'
  ) {
    return user.role
  }
  return user.is_admin ? 'admin' : 'user'
}

interface AuthState {
  user: User | null
  token: string | null
  isAuthenticated: boolean
  isAdmin: boolean
  isManager: boolean
  isFieldStaff: boolean
  isStaff: boolean // admin, manager OR field_staff — anyone who can access /admin/*
  role: Role
  login: (user: User, token: string) => void
  logout: () => void
  initFromStorage: () => void
}

function buildAuthState(user: User | null) {
  const role = deriveRole(user)
  return {
    isAdmin: role === 'admin',
    isManager: role === 'manager',
    isFieldStaff: role === 'field_staff',
    isStaff: role === 'admin' || role === 'manager' || role === 'field_staff',
    role,
  }
}

const SIGNED_OUT = {
  user: null,
  token: null,
  isAuthenticated: false,
  isAdmin: false,
  isManager: false,
  isFieldStaff: false,
  isStaff: false,
  role: 'user' as Role,
}

/**
 * The session saved by login(), read synchronously.
 *
 * The store starts from it, so the very first render already knows who is
 * signed in. Restoring it later (in an effect) let AdminRoute see a signed-out
 * user for one render on every reload: /admin/... bounced to /login, which then
 * sent the signed-in user to the home page.
 */
function readStoredSession() {
  if (typeof window === 'undefined') return SIGNED_OUT
  try {
    // The previous auth system's format: App clears it and asks to sign in again.
    if (localStorage.getItem('user_type') === 'admin' || localStorage.getItem('admin_data')) return SIGNED_OUT
    const token = localStorage.getItem('auth_token')
    const userData = localStorage.getItem('user_data')
    if (!token || !userData) return SIGNED_OUT
    const user = JSON.parse(userData) as User
    return { user, token, isAuthenticated: true, ...buildAuthState(user) }
  } catch (error) {
    console.error('Error parsing user data:', error)
    try {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('user_data')
    } catch {
      // storage unavailable: stay signed out
    }
    return SIGNED_OUT
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  ...readStoredSession(),

  login: (user, token) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('auth_token', token)
      localStorage.setItem('user_data', JSON.stringify(user))
    }
    set({
      user,
      token,
      isAuthenticated: true,
      ...buildAuthState(user),
    })
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('user_data')
      // Expire the media-session cookie set on login. Fire-and-forget: logout
      // must not be blocked by (or fail because of) this network call.
      authAPI.logout().catch(() => {})
    }
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      isAdmin: false,
      isManager: false,
      isFieldStaff: false,
      isStaff: false,
      role: 'user',
    })
  },

  initFromStorage: () => {
    const session = readStoredSession()
    if (session.isAuthenticated) set(session)
  },
}))
