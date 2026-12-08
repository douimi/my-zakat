/**
 * The submitter portal's four-view state machine.
 *
 * The transitions worth pinning down are the ones that decide whether an
 * applicant keeps or loses a twenty-six field revision they have already typed
 * once, so most of these tests drive the form to its submit button and then
 * make the thirty-minute portal token lapse underneath it.
 *
 * `utils/proposalPortalApi` is mocked wholesale: the token lives in
 * sessionStorage behind `hasPortalToken`, so a mutable flag here stands in for
 * it and lets a test make a token appear (a verified code) or vanish (a lapsed
 * session) exactly where the real one would.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import MyProposals from '../MyProposals'
import {
  clearPortalToken, fetchMyProposals, fetchReportAttachment, hasPortalToken, requestPortalCode,
  submitRevision, verifyPortalCode,
} from '../../utils/proposalPortalApi'

// Only the HTTP calls are replaced. Everything else — notably
// `isNoProposalForAddress`, the predicate the page branches on — is the real
// implementation, so a change to it fails these tests instead of passing a
// stale copy of itself.
// The server's upload mode: the multipart path unless a test says otherwise.
vi.mock('../../utils/resumableUpload', async (importActual) => ({
  ...(await importActual<typeof import('../../utils/resumableUpload')>()),
  fetchUploadMode: vi.fn().mockResolvedValue({ mode: 'legacy' }),
  uploadFiles: vi.fn(),
}))

vi.mock('../../utils/proposalPortalApi', async (importActual) => ({
  ...(await importActual<typeof import('../../utils/proposalPortalApi')>()),
  hasPortalToken: vi.fn(),
  clearPortalToken: vi.fn(),
  fetchMyProposals: vi.fn(),
  requestPortalCode: vi.fn(),
  verifyPortalCode: vi.fn(),
  submitRevision: vi.fn(),
  fetchReportAttachment: vi.fn(),
  addReportAttachments: vi.fn(),
}))

const APPLICANT = 'amina@example.com'

/** A complete, valid content dict — every field clears ProposalForm's MIN_LEN
 *  map, so the wizard's Continue and Resubmit buttons actually enable. */
const CONTENT: Record<string, unknown> = {
  full_name: 'Amina Yusuf',
  national_id: 'ID-90210',
  date_of_birth_year: 1992,
  place_of_residence: 'Gaza City',
  mobile_number: '+970599000000',
  email: APPLICANT,
  educational_level: 'BSc Agricultural Engineering',
  project_name: 'Community Water Well',
  project_description: 'Drilling and equipping a community water well for displaced families.',
  problem_solved: 'There is no safe drinking water within four kilometres of the camp.',
  target_beneficiaries: '250 displaced families in the northern camp.',
  community_impact: 'Free, metered water points open to every household in the camp.',
  expected_impact: 'Fewer waterborne illnesses and hours of walking returned to schooling.',
  implementation_steps: 'Survey the site\nDrill the borehole\nInstall the pump',
  implementation_location: 'Northern displacement camp',
  required_materials: 'Drilling rig\nSubmersible pump\nStorage tank',
  expected_duration: 'Two weeks after procurement',
  continuity_plan: 'A local water committee collects a small maintenance fee.',
  feasibility: 'The aquifer is shallow here and the contractor is already on site.',
  expected_challenges: 'Fuel shortages: stockpile diesel before drilling starts.',
  number_of_beneficiaries: 250,
  cost_per_unit_usd: 20,
  unit_type: 'family',
  additional_expenses_usd: 0,
  additional_expenses_description: null,
  total_amount_usd: 5000,
}

const DOSSIER = {
  id: 41,
  project_name: 'Community Water Well',
  status: 'changes_requested',
  editable: true,
  submitted_at: '2026-01-05T10:00:00Z',
  updated_at: '2026-01-06T10:00:00Z',
  version_no: 1,
  decision_comment: 'Please give us a firmer beneficiary number.',
  content: CONTENT,
  // The reporting half of the lifecycle. Always present in the payload, so
  // they are required on the type rather than optional — this dossier is in
  // review, so none of them is active.
  may_submit_report: false,
  awaiting_report_review: false,
  completed: false,
  report: null,
}

/** The shape axios hands the page: only `response.status` and the detail. */
const httpError = (status: number, detail?: unknown) =>
  ({ response: { status, data: { detail } } })

/** The 404 the backend now sends when nothing is filed under the address. */
const notFoundError = () =>
  httpError(404, 'We have no proposal filed under this address.')

let tokenPresent = false

const renderPortal = () =>
  render(
    <HelmetProvider>
      <MemoryRouter>
        <MyProposals />
      </MemoryRouter>
    </HelmetProvider>,
  )

/** Open the dossier for revision from a tab that already holds a token. */
const openRevision = async (
  user: ReturnType<typeof userEvent.setup>,
  dossier: typeof DOSSIER = DOSSIER,
  email: string = APPLICANT,
) => {
  tokenPresent = true
  vi.mocked(fetchMyProposals).mockResolvedValue({ email, items: [dossier] })
  renderPortal()
  await user.click(await screen.findByRole('button', { name: /fix and resubmit/i }))
  await screen.findByRole('heading', { name: /personal information/i })
}

/** Walk the wizard from step 1 to the budget step, where Resubmit lives. */
const toBudgetStep = async (user: ReturnType<typeof userEvent.setup>) => {
  for (let i = 0; i < 3; i += 1) {
    await user.click(screen.getByRole('button', { name: /^continue$/i }))
  }
  await screen.findByRole('heading', { name: /required budget/i })
}

beforeEach(() => {
  vi.clearAllMocks()
  tokenPresent = false
  vi.mocked(hasPortalToken).mockImplementation(() => tokenPresent)
  vi.mocked(clearPortalToken).mockImplementation(() => { tokenPresent = false })
  vi.mocked(verifyPortalCode).mockImplementation(async () => { tokenPresent = true })
  vi.mocked(requestPortalCode).mockResolvedValue({ message: `A sign-in code is on its way to ${APPLICANT}.` })
  vi.mocked(fetchMyProposals).mockResolvedValue({ email: '', items: [] })
  vi.mocked(submitRevision).mockResolvedValue(DOSSIER as never)
})

describe('MyProposals — a reloaded tab', () => {
  it('goes straight to the list when the tab already holds a token', async () => {
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [DOSSIER] })

    renderPortal()

    expect(await screen.findByRole('heading', { name: 'Community Water Well' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /sign in to your proposals/i })).toBeNull()
    expect(requestPortalCode).not.toHaveBeenCalled()
  })

  it('learns whose proposals it is showing from the response', async () => {
    // A same-tab reload keeps the token and loses every piece of React state,
    // `email` included — the sign-in input that used to set it never renders.
    // GET /portal/me returns the address the token was issued for, and the page
    // has to adopt it or it has nothing to show and nowhere to send a code.
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [] })

    renderPortal()

    expect(await screen.findByText(`There is nothing filed under ${APPLICANT} yet.`))
      .toBeInTheDocument()
  })

  it('does not fall back to the sign-in box when the list fails to load', async () => {
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockRejectedValue(httpError(500))

    renderPortal()

    expect(await screen.findByText(/could not load your proposals/i)).toBeInTheDocument()
    // The token is perfectly valid; asking for it again beside a load error is
    // a non-sequitur, and the empty state would claim there are no proposals.
    expect(screen.queryByRole('heading', { name: /sign in to your proposals/i })).toBeNull()
    expect(screen.queryByText(/no proposals yet/i)).toBeNull()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})

describe('MyProposals — a token that lapses mid-revision', () => {
  it('keeps the form and its edits when the PUT comes back 401', async () => {
    const user = userEvent.setup()
    await openRevision(user)
    await toBudgetStep(user)

    const count = screen.getByLabelText(/^beneficiaries \(count\)/i)
    await user.clear(count)
    await user.type(count, '300')

    vi.mocked(submitRevision).mockRejectedValueOnce(httpError(401))
    await user.click(screen.getByRole('button', { name: /^resubmit proposal$/i }))

    // The new code goes to the address /portal/me handed back — not to the
    // empty string a reloaded tab would otherwise have posted, which earns a
    // 422 and strands the applicant on a code panel no code can satisfy.
    await waitFor(() => expect(requestPortalCode).toHaveBeenCalledWith(APPLICANT))
    expect(screen.getByLabelText(new RegExp(`six-digit code we sent to ${APPLICANT}`, 'i')))
      .toBeInTheDocument()

    // `editing` survives — the dossier header is still rendered — and so does
    // every value in the still-mounted form, the fresh edit included.
    expect(screen.getByText(/Reference #41/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('300')).toBeInTheDocument()
  })

  it('resubmits the identical payload once a fresh code is accepted', async () => {
    const user = userEvent.setup()
    await openRevision(user)
    await toBudgetStep(user)

    vi.mocked(submitRevision).mockRejectedValueOnce(httpError(401))
    await user.click(screen.getByRole('button', { name: /^resubmit proposal$/i }))
    await screen.findByRole('heading', { name: /confirm it's you/i })

    await user.type(screen.getByLabelText(/six-digit code/i), '424242')
    await user.click(screen.getByRole('button', { name: /confirm and send my proposal/i }))

    await waitFor(() => expect(submitRevision).toHaveBeenCalledTimes(2))
    const [firstId, firstPayload] = vi.mocked(submitRevision).mock.calls[0]
    const [secondId, secondPayload] = vi.mocked(submitRevision).mock.calls[1]
    expect(secondId).toBe(firstId)
    expect(secondPayload).toEqual(firstPayload)

    // And the applicant is told it went through, not asked to retype anything.
    expect(await screen.findByText(/updated proposal has been sent/i)).toBeInTheDocument()
  })

  it('keeps the form visible when it has no address to send a code to', async () => {
    // The belt-and-braces path: /portal/me answered without an address (or the
    // page never got that far), so there is nobody to email. The old code
    // posted the empty string anyway and hid the form behind the code panel,
    // where the only live control discarded the revision.
    const user = userEvent.setup()
    await openRevision(user, DOSSIER, '')
    await toBudgetStep(user)

    vi.mocked(submitRevision).mockRejectedValueOnce(httpError(401))
    await user.click(screen.getByRole('button', { name: /^resubmit proposal$/i }))

    expect(await screen.findByText(/no longer knows which address/i)).toBeInTheDocument()
    expect(requestPortalCode).not.toHaveBeenCalled()
    // Not hidden behind a code box, and the work is still reachable.
    expect(screen.queryByLabelText(/six-digit code/i)).toBeNull()
    expect(screen.getByRole('button', { name: /^resubmit proposal$/i })).toBeInTheDocument()
    // Still on the budget step the applicant was on, with its values intact.
    expect(screen.getByDisplayValue('250')).toBeInTheDocument()
    expect(screen.getByDisplayValue('family')).toBeInTheDocument()
  })
})

describe('MyProposals — the other ways a revision can fail', () => {
  it('says a closed dossier is closed', async () => {
    const user = userEvent.setup()
    await openRevision(user)
    await toBudgetStep(user)

    vi.mocked(submitRevision).mockRejectedValueOnce(httpError(409))
    await user.click(screen.getByRole('button', { name: /^resubmit proposal$/i }))

    expect(await screen.findByText(/no longer open for changes/i)).toBeInTheDocument()
  })

  it('feeds a 422 back into the form as field errors', async () => {
    const user = userEvent.setup()
    await openRevision(user)
    await toBudgetStep(user)

    vi.mocked(submitRevision).mockRejectedValueOnce(httpError(422, [
      { loc: ['body', 'cost_per_unit_usd'], msg: 'Input should be greater than 0' },
    ]))
    await user.click(screen.getByRole('button', { name: /^resubmit proposal$/i }))

    expect(await screen.findByText(/must be greater than zero/i)).toBeInTheDocument()
    expect(screen.getByText(/Step 4 · Cost per unit:/)).toBeInTheDocument()
  })
})

describe('MyProposals — the SMS opt-in', () => {
  it('restates an opt-in the dossier carries instead of revoking it', async () => {
    // Guards the wiring, not the backend: `serialize_for_portal` does not put
    // sms_consent in `content` yet, so today this arrives undefined and the box
    // stays clear. The moment it does arrive, a revision must not post `false`
    // over an opt-in the applicant never withdrew.
    const user = userEvent.setup()
    await openRevision(user, { ...DOSSIER, content: { ...CONTENT, sms_consent: true } })

    expect(screen.getByRole('checkbox')).toBeChecked()
    expect(screen.getByText(/opted in to SMS messages on your previous submission/i))
      .toBeInTheDocument()
  })

  it('leaves the box clear when the dossier carries no opt-in', async () => {
    const user = userEvent.setup()
    await openRevision(user)

    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })
})

describe('MyProposals — an address with no dossier', () => {
  it('tells the applicant plainly when no proposal is filed under the address', async () => {
    const user = userEvent.setup()
    vi.mocked(requestPortalCode).mockRejectedValue(notFoundError())
    renderPortal()

    await user.type(screen.getByLabelText(/email address you applied with/i), 'nobody@example.com')
    await user.click(screen.getByRole('button', { name: /email me a code/i }))

    expect(await screen.findByText(/no proposal filed under this address/i)).toBeInTheDocument()
    expect(screen.getByText('nobody@example.com')).toBeInTheDocument()
    // The code screen must not appear: no code was sent.
    expect(screen.queryByLabelText(/six-digit code/i)).not.toBeInTheDocument()
  })

  it('offers both ways forward from the not-found screen', async () => {
    const user = userEvent.setup()
    vi.mocked(requestPortalCode).mockRejectedValue(notFoundError())
    renderPortal()

    await user.type(screen.getByLabelText(/email address you applied with/i), 'nobody@example.com')
    await user.click(screen.getByRole('button', { name: /email me a code/i }))
    await screen.findByText(/no proposal filed under this address/i)

    expect(screen.getByRole('link', { name: /submit a proposal/i })).toHaveAttribute(
      'href', '/submit-proposal',
    )
    await user.click(screen.getByRole('button', { name: /try a different address/i }))

    const input = screen.getByLabelText(/email address you applied with/i) as HTMLInputElement
    expect(input.value).toBe('nobody@example.com')
  })

  it('says how long to wait when the address is capped', async () => {
    const user = userEvent.setup()
    vi.mocked(requestPortalCode).mockRejectedValue(
      httpError(429, 'Too many sign-in codes requested. Please wait and try again later. This usually clears within 15 minutes, or up to an hour if you share a network connection with other applicants.'),
    )
    renderPortal()

    await user.type(screen.getByLabelText(/email address you applied with/i), 'amina@example.com')
    await user.click(screen.getByRole('button', { name: /email me a code/i }))

    expect(await screen.findByText(/up to an hour if you share a network connection/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/six-digit code/i)).not.toBeInTheDocument()
  })
})

describe('MyProposals — a funded team sending its report', () => {
  const FUNDED = {
    ...DOSSIER,
    id: 7,
    project_name: 'Rice Distribution',
    status: 'funded',
    editable: false,
    decision_comment: null,
    may_submit_report: true,
    awaiting_report_review: false,
    completed: false,
  }

  const renderAt = (path: string) =>
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={[path]}>
          <MyProposals />
        </MemoryRouter>
      </HelmetProvider>,
    )

  it('puts the report at the top of the page as the thing to do', async () => {
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [FUNDED] })
    renderAt('/my-proposals')

    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent(/action needed: send your completion report/i)
    expect(banner).toHaveTextContent('Rice Distribution')
    expect(screen.queryByTestId('report-form')).toBeNull()
  })

  it('opens the report form straight away when arriving from the email link', async () => {
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [FUNDED] })
    renderAt('/my-proposals?proposal=7')

    expect(await screen.findByTestId('report-form')).toBeInTheDocument()
    // The banner pointing at the form is gone once the form itself is open.
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says which address to sign in with when the link is opened signed out', async () => {
    renderAt('/my-proposals?proposal=7')
    expect(await screen.findByText(/sign in with the address our email reached you at/i))
      .toHaveTextContent('#7')
  })

  it('does not reopen a form the team closed', async () => {
    const user = userEvent.setup()
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [FUNDED] })
    renderAt('/my-proposals?proposal=7')

    await screen.findByTestId('report-form')
    await user.click(screen.getByRole('button', { name: /^cancel$/i }))

    expect(screen.queryByTestId('report-form')).toBeNull()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('MyProposals — an admin acting for the team', () => {
  const adminToken = () =>
    `h.${btoa(JSON.stringify({ sub: APPLICANT, typ: 'proposal_portal', act: 'admin@myzakat.org' }))}.sig`

  beforeEach(() => {
    sessionStorage.setItem('proposal_portal_token', adminToken())
  })
  afterEach(() => sessionStorage.clear())

  it('says plainly whose portal this is and who will be recorded as sending', async () => {
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [DOSSIER] })
    renderPortal()

    const banner = await screen.findByText(/admin view\./i)
    expect(banner.closest('[role="status"]')).toHaveTextContent(APPLICANT)
    expect(banner.closest('[role="status"]')).toHaveTextContent('admin@myzakat.org')
  })

  it('never emails the team a code when the admin view lapses mid-revision', async () => {
    const user = userEvent.setup()
    vi.mocked(submitRevision).mockRejectedValue(httpError(401))
    await openRevision(user)
    await toBudgetStep(user)

    await user.click(screen.getByRole('button', { name: /resubmit/i }))

    expect(await screen.findByText(/admin view of this portal has expired/i)).toBeInTheDocument()
    expect(requestPortalCode).not.toHaveBeenCalled()
  })
})

describe('MyProposals — each dossier shows its status, details on demand', () => {
  const REJECTED = {
    ...DOSSIER, id: 16, project_name: 'Solar Lamps', status: 'rejected', editable: false,
    decision_comment: 'Outside the scope of this funding cycle.',
    may_submit_report: false, awaiting_report_review: false, completed: false,
  }

  it('folds a dossier to its status line, and opens it on click', async () => {
    const user = userEvent.setup()
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [REJECTED] })
    renderPortal()

    const header = await screen.findByRole('button', { name: /solar lamps/i })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(/not funded\. open it to read our reason/i)).toBeInTheDocument()
    expect(screen.queryByText(/outside the scope/i)).toBeNull()

    await user.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/outside the scope/i)).toBeInTheDocument()
  })

  it('keeps a requested fix reachable without opening anything', async () => {
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [DOSSIER] })
    renderPortal()

    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent(/our review team asked for changes/i)
    expect(screen.getAllByRole('button', { name: /fix and resubmit/i })).toHaveLength(1)
  })
})


describe('MyProposals — the files of a report', () => {
  const FILED = (attachments: { id: number; filename: string; kind: 'document'; size_bytes: number }[]) => ({
    ...DOSSIER, id: 15, project_name: 'School Kits', status: 'report_submitted', editable: false,
    decision_comment: null, may_submit_report: false, awaiting_report_review: true, completed: false,
    report: { report_no: 1, narrative: 'Kits handed out.', submitted_at: '2026-10-20T10:00:00Z',
      decision: null, decision_comment: null, decided_at: null, attachments },
  })

  it('shows a file in the page, fetched with the session token', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:report')
    URL.revokeObjectURL = vi.fn()
    vi.mocked(fetchReportAttachment).mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
    const user = userEvent.setup()
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [
      FILED([{ id: 3, filename: 'report.pdf', kind: 'document', size_bytes: 48 * 1024 * 1024 }])] })
    renderPortal()

    await user.click(await screen.findByRole('button', { name: /school kits/i }))
    await user.click(screen.getByRole('button', { name: /report\.pdf/i }))

    expect(fetchReportAttachment).toHaveBeenCalledWith(15, 3)
    // In the page, not a new tab: no about:blank to get lost in.
    const dialog = await screen.findByRole('dialog', { name: 'report.pdf' })
    expect(dialog.querySelector('iframe')).toHaveAttribute('src', 'blob:report')
    expect(screen.getByRole('link', { name: /download/i })).toHaveAttribute('download', 'report.pdf')

    await user.click(screen.getByRole('button', { name: /close preview/i }))
    expect(screen.queryByRole('dialog', { name: 'report.pdf' })).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report')
  })

  it('says plainly when a report carries no file, and offers to add one', async () => {
    const user = userEvent.setup()
    tokenPresent = true
    vi.mocked(fetchMyProposals).mockResolvedValue({ email: APPLICANT, items: [FILED([])] })
    renderPortal()

    await user.click(await screen.findByRole('button', { name: /school kits/i }))
    expect(screen.getByText(/no file is attached to this report/i)).toBeInTheDocument()
    expect(screen.getByTestId('add-report-files')).toBeInTheDocument()
  })
})
