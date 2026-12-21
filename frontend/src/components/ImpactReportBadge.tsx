/**
 * "Impact report": the small badge a project card shows when the project has a
 * published impact report (ImpactReportSection is the report itself). Its own
 * file so the cards can use it without importing the report section, which
 * imports the cards' helpers.
 */
import { FileCheck2 } from 'lucide-react'
import { clsx } from 'clsx'
import { defineMessages, useT } from '../i18n'

export const IMPACT_BADGE_MESSAGES = defineMessages({
  badge: { en: 'Impact report', ar: 'تقرير الأثر' },
  readReport: { en: 'Read the impact report', ar: 'اقرأ تقرير الأثر' },
})

export const ImpactReportBadge = ({ className }: { className?: string }) => {
  const t = useT()
  return (
    <span className={clsx('badge-primary', className)} data-testid="impact-report-badge">
      <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" /> {t(IMPACT_BADGE_MESSAGES.badge)}
    </span>
  )
}

export default ImpactReportBadge
