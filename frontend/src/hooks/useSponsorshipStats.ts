import { useQuery } from 'react-query'
import { fetchStats } from '../utils/sponsorshipApi'

/**
 * The public sponsorship counts, fetched once and shared by the header, the
 * footer and the homepage (one react-query key, five minutes fresh).
 */
export const useSponsorshipStats = () =>
  useQuery('sponsorship-stats', fetchStats, { retry: 1, staleTime: 5 * 60 * 1000 })

/**
 * Whether the "Sponsor an orphan" door leads anywhere. False only once the
 * stats say no orphan profile is published: the link then gives way to
 * "Sponsor a family" instead of landing donors on an empty page (audit E2).
 * While the stats are loading, or if they fail, the door stays as it was.
 */
export const useOrphanDoorOpen = () => {
  const { data } = useSponsorshipStats()
  return !data || data.orphan.published > 0
}
