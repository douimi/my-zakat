/**
 * Completed field projects shown on the public site (backend/routers/field_projects.py).
 * Only staff-reviewed facts and published media: never the applicant's data.
 */
import type { FieldMedia } from '../components/FieldGallery'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export interface CompletedProject {
  id: number
  title: string
  location: string | null
  beneficiaries: number | null
  beneficiaries_label: string | null
  amount_usd: number | null
  completed_at: string | null
  photos: number
  videos: number
  cover_url: string | null
}

export interface CompletedProjectDetail extends CompletedProject {
  media: FieldMedia[]
}

export const fetchCompletedProjects = async (limit = 12): Promise<{ total: number; items: CompletedProject[] }> => {
  const resp = await fetch(`${API_URL}/api/field-projects?limit=${limit}`)
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp.json()
}

export const fetchCompletedProject = async (id: string | number): Promise<CompletedProjectDetail | null> => {
  const resp = await fetch(`${API_URL}/api/field-projects/${encodeURIComponent(String(id))}`)
  if (resp.status === 404) return null
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp.json()
}
