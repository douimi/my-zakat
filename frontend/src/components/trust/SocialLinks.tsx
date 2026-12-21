import { clsx } from 'clsx'
import { defineMessages, useT } from '../../i18n'
import { useSocialLinks } from '../../hooks/useSiteSettings'

const M = defineMessages({
  label: { en: 'Follow us', ar: 'تابعنا' },
  on: { en: 'MyZakat on {network}', ar: 'MyZakat على {network}' },
})

/**
 * The organisation's social profiles, with each network's own icon on a white
 * tile. Renders nothing until an admin fills in at least one URL
 * (Admin → Settings → Social media).
 */
const SocialLinks = ({ className, showLabel = false }: { className?: string; showLabel?: boolean }) => {
  const t = useT()
  const links = useSocialLinks()
  if (links.length === 0) return null
  return (
    <div className={className}>
      {showLabel && <p className="mb-3 text-sm font-semibold text-white">{t(M.label)}</p>}
      <ul className="flex flex-wrap gap-2.5" aria-label={t(M.label)}>
        {links.map((link) => (
          <li key={link.key}>
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t(M.on, { network: link.name })}
              className={clsx(
                'flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm',
                'transition-transform duration-150 hover:-translate-y-0.5 active:scale-95',
              )}
            >
              <img src={link.icon} alt="" width={20} height={20} className="h-5 w-5 object-contain" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default SocialLinks
