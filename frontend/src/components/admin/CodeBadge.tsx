import { clsx } from 'clsx'

/** A project's number (P7) as a small monospace tag. The same code starts its
 *  Google Drive folder's name, so staff can match the two at a glance. Renders
 *  nothing without a code: an application not yet approved has no number. */
const CodeBadge = ({ code, className }: { code?: string | null; className?: string }) => {
  if (!code) return null
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-1.5 py-0.5',
        'font-mono text-[11px] font-semibold leading-none text-gray-700 whitespace-nowrap',
        className,
      )}
      title="Also starts the name of its Google Drive folder"
    >
      {code}
    </span>
  )
}

export default CodeBadge
