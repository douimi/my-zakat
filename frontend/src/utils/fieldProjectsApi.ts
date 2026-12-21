/**
 * Every project shown on the public site, proposals and fundraising projects
 * together (backend/routers/field_projects.py). Only staff-reviewed facts and
 * published media: never the applicant's data.
 */
import type { FieldMedia } from '../components/FieldGallery'
import type { Project as FundraisingProject } from '../components/FundraisingProjectsSection'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export interface ProjectItem {
  kind: 'proposal' | 'fundraising'
  /** Unique across both kinds: "p7", "f3". */
  key: string
  id: number
  title: string
  location: string | null
  beneficiaries: number | null
  beneficiaries_label: string | null
  amount_usd: number | null
  /** A proposal whose completion report was accepted, or a fundraising project staff marked completed. */
  completed: boolean
  completed_at: string | null
  photos: number
  videos: number
  cover_url: string | null
  /** The project's own page, where its photos and videos are. */
  page: string
  /** Fundraising projects only: goal, raised, status, slug for the donation card. */
  fundraising: FundraisingProject | null
  /** A published impact report exists (older servers: absent). */
  has_impact_report?: boolean
  /** Its headline, both languages; null when there is none. */
  impact_report?: ImpactReportSummary | null
}

/** A published impact report's headline, as the list items carry it. */
export interface ImpactReportSummary {
  title: string
  title_ar: string | null
  summary: string | null
  summary_ar: string | null
  published_at: string | null
}

/** The whole published report, as the project pages carry it. Plain text: never HTML. */
export interface PublicImpactReport extends ImpactReportSummary {
  body: string | null
  body_ar: string | null
  people_reached: number | null
  /** families | people | children | orphans | students | women | patients */
  people_unit: string | null
  amount_spent_cents: number | null
  /** YYYY-MM-DD */
  delivered_on: string | null
  location: string | null
}

/** A proposal, as its card and page show it. */
export type CompletedProject = ProjectItem

export interface ProjectDetail extends ProjectItem {
  media: FieldMedia[]
  impact_report?: PublicImpactReport | null
}
export type CompletedProjectDetail = ProjectDetail

export const hasMedia = (p: Pick<ProjectItem, 'photos' | 'videos'>) => p.photos + p.videos > 0

export const fetchProjects = async (limit = 200): Promise<{ total: number; items: ProjectItem[] }> => {
  const resp = await fetch(`${API_URL}/api/field-projects?limit=${limit}`)
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp.json()
}

const fetchDetail = async (path: string): Promise<ProjectDetail | null> => {
  const resp = await fetch(`${API_URL}/api/field-projects/${path}`)
  if (resp.status === 404) return null
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp.json()
}

/** A proposal's page. */
export const fetchCompletedProject = (id: string | number) => fetchDetail(encodeURIComponent(String(id)))

/** A fundraising project's page. */
export const fetchFundraisingProject = (slug: string) => fetchDetail(`fundraising/${encodeURIComponent(slug)}`)
