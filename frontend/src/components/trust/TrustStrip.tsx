/**
 * Six facts a donor can check, in one row. The 100% promise is the owner's
 * commitment (also in the Donation policy §4, the FAQ and How we work). The rest: the
 * 501(c)(3) status and EIN are on the tax receipt, payment is Stripe Checkout,
 * the receipt is emailed, and project pages carry the photos field teams send.
 * Do not add a claim here that the organisation cannot document.
 */
import { BadgeCheck, Camera, FileText, Heart, Lock, Mail } from 'lucide-react'
import { clsx } from 'clsx'
import { defineMessages, useT } from '../../i18n'
import { ORG } from '../../utils/org'

export const TRUST = defineMessages({
  label: { en: 'Why donors trust us', ar: 'لماذا يثق بنا المتبرعون' },
  hundred: { en: '100% of your gift to people in need', ar: '100% من تبرعك للمحتاجين' },
  nonprofit: { en: '501(c)(3) nonprofit', ar: 'مؤسسة غير ربحية ⁦501(c)(3)⁩' },
  ein: { en: 'EIN {ein}', ar: 'الرقم الضريبي ⁦{ein}⁩' },
  stripe: { en: 'Secure payment by Stripe', ar: 'دفع آمن عبر Stripe' },
  receipt: { en: 'Tax receipt by email', ar: 'إيصال ضريبي بالبريد الإلكتروني' },
  photos: { en: 'Field photos from our projects', ar: 'صور ميدانية من مشاريعنا' },
})

interface TrustStripProps {
  /** `dark` for a navy ground (the footer), `light` elsewhere. */
  tone?: 'light' | 'dark'
  className?: string
}

const TrustStrip = ({ tone = 'light', className }: TrustStripProps) => {
  const t = useT()
  const items = [
    { Icon: Heart, text: t(TRUST.hundred) },
    { Icon: BadgeCheck, text: t(TRUST.nonprofit) },
    { Icon: FileText, text: t(TRUST.ein, { ein: ORG.ein }) },
    { Icon: Lock, text: t(TRUST.stripe) },
    { Icon: Mail, text: t(TRUST.receipt) },
    { Icon: Camera, text: t(TRUST.photos) },
  ]
  const dark = tone === 'dark'
  return (
    <ul
      aria-label={t(TRUST.label)}
      className={clsx('flex flex-wrap items-center gap-x-6 gap-y-3 text-sm', dark ? 'text-primary-100' : 'text-gray-700', className)}
    >
      {items.map(({ Icon, text }) => (
        <li key={text} className="inline-flex items-center gap-2">
          <Icon aria-hidden="true" className={clsx('h-4 w-4 shrink-0', dark ? 'text-accent-400' : 'text-accent-700')} />
          <span className="whitespace-nowrap">{text}</span>
        </li>
      ))}
    </ul>
  )
}

export default TrustStrip
