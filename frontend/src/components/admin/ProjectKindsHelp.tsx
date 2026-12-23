import { Link } from 'react-router-dom'
import { DONATION_APPEALS, PARTNER_PROJECTS } from '../../utils/projectCodes'

/**
 * What partner projects and donation appeals are, and how they differ, worded
 * once so the two pages (and anyone comparing them) read the same thing.
 * Rendered inside PageHeader's folded `help`, per the rule that long text
 * starts collapsed.
 */
const ProjectKindsHelp = ({ page }: { page: 'partner' | 'appeal' }) => {
  const partner = (
    <p key="partner">
      <strong className="text-gray-800">{PARTNER_PROJECTS}</strong> are requests from
      partner associations for MyZakat to fund their work. The association applies with the public form; you
      review the application, approve it, prepare the funding agreement, release the funds, then check the
      completion report they send. From approval on, the project is shown on the website with the photos and
      videos you publish, without a donate button.
    </p>
  )
  const appeal = (
    <p key="appeal">
      <strong className="text-gray-800">{DONATION_APPEALS}</strong> are public pages
      donors give to, with a goal and a progress bar. You create them here. Donations made on the page count
      toward its goal automatically; money raised elsewhere is added by hand.
    </p>
  )
  return (
    <>
      {page === 'partner' ? [partner, appeal] : [appeal, partner]}
      <p>
        The two are managed separately: approving a partner project does not open an appeal, and an appeal is
        not tied to a partner project.{' '}
        {page === 'partner'
          ? <Link to="/admin/fundraising-projects" className="link">Go to donation appeals</Link>
          : <Link to="/admin/project-proposals" className="link">Go to partner projects</Link>}
      </p>
      <p>
        Every project, partner project or donation appeal, has one number, <code>P1</code>, <code>P2</code>…,
        which also starts its folder name in Google Drive, <em>1. Projects/P7 — …</em>, and names its folder in
        the media library. A donation appeal gets its number when it is created, a partner project when it is
        approved: an application not yet approved has none.
        {page === 'partner' && ' The search box below finds a project by its number too ("P7", or just "7").'}
      </p>
    </>
  )
}

export default ProjectKindsHelp
