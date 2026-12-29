/**
 * Donation appeals still collecting, shared by the homepage section, the
 * donation form and the appeal pop-up. One react-query key ('field-projects'),
 * so they all read the same answer.
 */
import { useQuery } from 'react-query'
import { fetchProjects, type ProjectItem } from './fieldProjectsApi'

const OPEN_STATUSES = ['active', 'upcoming']

export const useProjects = () =>
  useQuery('field-projects', () => fetchProjects(), { retry: 1, staleTime: 5 * 60 * 1000 })

const isFullyFunded = (item: ProjectItem) => !!item.fundraising && item.fundraising.progress_percent >= 100

/** Still collecting: open (or about to open) and short of its goal. */
export const isOpenAppeal = (item: ProjectItem) =>
  item.kind === 'fundraising' && !!item.fundraising && !item.completed
  && OPEN_STATUSES.includes(item.fundraising.status) && !isFullyFunded(item)

/** Taking donations today (an upcoming appeal cannot be given to yet). */
export const isGivableAppeal = (item: ProjectItem) =>
  isOpenAppeal(item) && item.fundraising?.status === 'active' && !!item.fundraising.slug
