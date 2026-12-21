import { clsx } from 'clsx'

/** A project's code (P-0007, A-0003) as a small monospace tag. The same code
 *  names its Google Drive folder, so staff can match the two at a glance. */
const CodeBadge = ({ code, className }: { code: string; className?: string }) => (
  <span
    className={clsx(
      'inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-1.5 py-0.5',
      'font-mono text-[11px] font-semibold leading-none text-gray-700 whitespace-nowrap',
      className,
    )}
    title="Also the name of its Google Drive folder"
  >
    {code}
  </span>
)

export default CodeBadge
