import { useQuery } from 'react-query'
import { settingsAPI } from '../utils/api'
import { SOCIAL_NETWORKS, isProfileUrl } from '../utils/org'

interface Setting {
  key: string
  value?: string
}

/**
 * The public settings, fetched once and shared: the header, the footer and the
 * pages all read the same cache entry ('header-settings', which the admin
 * Settings page invalidates on save).
 */
export const useSiteSettings = () => {
  const { data } = useQuery<Setting[]>('header-settings', settingsAPI.getAll, { retry: false })
  const get = (key: string) => (Array.isArray(data) ? data.find((s) => s.key === key)?.value : undefined)
  return { settings: data, get }
}

/** The social profiles the admin has filled in, in a fixed order. */
export const useSocialLinks = () => {
  const { get } = useSiteSettings()
  return SOCIAL_NETWORKS.flatMap((network) => {
    const href = get(network.key)?.trim()
    return isProfileUrl(href) ? [{ ...network, href }] : []
  })
}
