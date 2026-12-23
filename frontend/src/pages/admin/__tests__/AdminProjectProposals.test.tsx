/**
 * The admin proposals list against the contract the backend actually offers.
 *
 * `serialize_for_admin` flattens the CURRENT VERSION's content onto the
 * dossier, and tolerates a dossier that has no version yet — during the
 * migration-32 deployment window the tables exist but a dossier may not be
 * backfilled. In that state every content field comes back null, so these
 * tests render exactly that payload rather than a tidy fixture.
 *
 * The page talks to the API with raw `fetch` and the token out of
 * `useAuthStore`, not the axios client, so `fetch` is what gets mocked here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminProjectProposals from '../AdminProjectProposals'

const showError = vi.fn()
const showSuccess = vi.fn()
vi.mock('../../../contexts/ToastContext', () => ({
  useToast: () => ({ showError, showSuccess }),
}))

// The page reads the token through a selector — `useAuthStore((s) => s.token)` —
// so the mock has to apply the selector rather than return the store object.
vi.mock('../../../store/authStore', () => ({
  useAuthStore: (selector: (s: { token: string | null }) => unknown) =>
    selector({ token: 'test-token' }),
}))

/** Stand in for GET /api/project-proposals/ with the given rows. */
const mockList = (items: Record<string, unknown>[]) => {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ items, total: items.length }),
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const renderPage = () => render(<AdminProjectProposals />)

/** A fully populated dossier — the happy path the page was written against. */
const COMPLETE = {
  id: 2,
  email: 'amina@example.com',
  full_name: 'Amina Yusuf',
  national_id: 'ID-90210',
  date_of_birth_year: 1992,
  place_of_residence: 'Gaza City',
  mobile_number: '+970599000000',
  educational_level: 'BSc',
  project_name: 'Community Water Well',
  project_description: 'A well.',
  problem_solved: 'No water.',
  target_beneficiaries: '250 families.',
  community_impact: 'Open water points.',
  expected_impact: 'Fewer illnesses.',
  implementation_steps: 'Survey\nDrill',
  implementation_location: 'Northern camp',
  required_materials: 'Rig\nPump',
  expected_duration: 'Two weeks',
  continuity_plan: 'A local committee.',
  feasibility: 'Shallow aquifer.',
  expected_challenges: 'Fuel shortages',
  number_of_beneficiaries: 250,
  cost_per_unit_usd: 20,
  unit_type: 'family',
  additional_expenses_usd: 0,
  additional_expenses_description: null,
  total_amount_usd: 5000,
  status: 'submitted',
  decision_comment: null,
  internal_note: null,
  version_count: 1,
  current_version_no: 1,
  versions: [],
  reviewed_at: null,
  reviewed_by: null,
  submitted_ip: null,
  submitted_at: '2026-08-01T10:00:00',
  updated_at: '2026-08-01T10:00:00',
}

describe('AdminProjectProposals', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('does not crash on a dossier that has no version yet', async () => {
    // serialize_for_admin returns every content field as null when a dossier
    // has no version -- a real state during the migration window. The page
    // used to call .toLocaleString() straight on the money fields and take
    // the whole admin console down with it.
    mockList([{
      id: 1,
      email: 'legacy@example.com',
      status: 'submitted',
      submitted_at: '2026-08-01T10:00:00',
      updated_at: '2026-08-01T10:00:00',
      reviewed_at: null,
      reviewed_by: null,
      version_count: 0,
      current_version_no: null,
      versions: [],
      decision_comment: null,
      internal_note: null,
      full_name: null,
      project_name: null,
      total_amount_usd: null,
      cost_per_unit_usd: null,
      number_of_beneficiaries: null,
      additional_expenses_usd: null,
    }])

    renderPage()

    expect(await screen.findByText(/legacy@example.com/)).toBeInTheDocument()
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  })

  it('still shows the real figures for a dossier that has a version', async () => {
    mockList([COMPLETE])

    renderPage()

    expect(await screen.findByText(/Community Water Well/)).toBeInTheDocument()
    // The thousands separator is whatever the runner's locale uses (a comma
    // here, a narrow no-break space on a French machine), so match the digits
    // and let the separator be any single non-digit.
    expect(screen.getByText(/^\$5\D?000$/)).toBeInTheDocument()
  })
})

/**
 * The reworked drawer.
 *
 * The complaint these answer: nine always-open sections and a permanent row of
 * five status buttons left the reviewer to work out where a dossier stood and
 * what to do with it. So what matters is not that the markup exists, but that
 * only ONE course of action is offered at a time, and that the buttons which do
 * not apply to a status are genuinely absent.
 */

/** Open the drawer for the single row in the list. */
const openDrawer = async (
  user: ReturnType<typeof userEvent.setup>,
  row: Record<string, unknown>,
) => {
  mockList([row])
  renderPage()
  await user.click(await screen.findByTitle(/review/i))
}

const lifecycleRow = (status: string, extra: Record<string, unknown> = {}) => ({
  ...COMPLETE,
  status,
  is_unread: false,
  is_revision: false,
  has_report: false,
  awaiting_report_review: false,
  report_unread: false,
  ...extra,
})

describe('AdminProjectProposals - the reworked drawer', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows where the dossier stands as a lifecycle, not a lone badge', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('funded'))
    for (const step of ['Received', 'Review', 'Approved', 'Funded', 'Report', 'Completed']) {
      expect(screen.getAllByText(step).length).toBeGreaterThan(0)
    }
  })

  it('names who a stalled dossier is waiting on', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('funded'))
    // Said twice on purpose: under the stepper, and as the Next step title.
    expect(screen.getAllByText(/waiting on the team/i).length).toBeGreaterThan(0)
  })

  it('offers the review verdicts only while a verdict is the next move', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('submitted'))
    expect(screen.getByRole('button', { name: /^approve$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ask for changes/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /decline/i })).toBeInTheDocument()
  })

  it('does not offer a verdict on a closed dossier', async () => {
    // The old footer showed Mark submitted / under review / Request changes /
    // Reject / Approve on every dossier, completed ones included. That is the
    // single worst piece of the clutter, so it gets its own test.
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('completed', { has_report: true }))
    expect(screen.queryByRole('button', { name: /^approve$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /decline/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ask for changes/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /mark under review/i })).not.toBeInTheDocument()
  })

  it('offers funding only on an approved dossier', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('approved'))
    expect(screen.getByRole('button', { name: /mark as funded/i })).toBeInTheDocument()
  })

  it('does not offer funding before approval', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('under_review'))
    expect(screen.queryByRole('button', { name: /mark as funded/i })).not.toBeInTheDocument()
  })

  it('points the reviewer at a report that is waiting', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('report_submitted', {
      has_report: true, awaiting_report_review: true,
    }))
    expect(screen.getByRole('button', { name: /read the report/i })).toBeInTheDocument()
  })

  it('offers to reopen a declined dossier instead of leaving it dead', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('rejected'))
    expect(screen.getByRole('button', { name: /reopen for review/i })).toBeInTheDocument()
    expect(screen.getByText(/stopped here/i)).toBeInTheDocument()
  })

  it.each(['submitted', 'approved', 'funded', 'completed'])(
    'shows every tab on a %s dossier, so nothing seems to come and go',
    async (status) => {
      const user = userEvent.setup()
      await openDrawer(user, lifecycleRow(status, { has_report: status === 'completed' }))
      for (const name of [/^application$/i, /^versions/i, /^agreement$/i, /^report$/i, /^emails$/i]) {
        expect(screen.getByRole('tab', { name })).toBeInTheDocument()
      }
    },
  )

  it('says why the agreement tab is empty before approval, instead of loading forever', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('submitted'))
    await user.click(screen.getByRole('tab', { name: /^agreement$/i }))
    expect(screen.getByText(/drawn up once the application is approved/i)).toBeInTheDocument()
    expect(screen.queryByText(/loading/i)).not.toBeInTheDocument()
  })

  it('says why the report tab is empty before funding', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('approved'))
    await user.click(screen.getByRole('tab', { name: /^report$/i }))
    expect(screen.getByText(/once the project is funded/i)).toBeInTheDocument()
  })

  it('opens on the application with the essentials shown and the long sections folded', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('funded', { has_report: true }))
    expect(await screen.findByText('Total requested')).toBeInTheDocument()
    expect(screen.getByText('250 families')).toBeInTheDocument()
    const section = screen.getByRole('button', { name: /2\. project information/i })
    expect(section).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Shallow aquifer.')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /3\. project plan/i }))
    expect(screen.getByText('Shallow aquifer.')).toBeInTheDocument()
  })

  it('keeps the review notes open while a decision is the next move', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('submitted'))
    expect(screen.getByRole('button', { name: /review notes/i })).toHaveAttribute('aria-expanded', 'true')
  })

  it('switches to the versions tab on demand, with every version folded', async () => {
    const user = userEvent.setup()
    await openDrawer(user, lifecycleRow('funded', { has_report: true }))
    await user.click(screen.getByRole('tab', { name: /^versions/i }))
    expect(await screen.findByRole('heading', { name: /Version history/i })).toBeInTheDocument()
    expect(screen.queryByText(/1\. Personal information/i)).not.toBeInTheDocument()
  })

  it('opens a dossier from anywhere on its row', async () => {
    const user = userEvent.setup()
    mockList([lifecycleRow('submitted')])
    renderPage()
    await user.click(await screen.findByText('Amina Yusuf'))
    expect(await screen.findByRole('tab', { name: /^application$/i })).toBeInTheDocument()
  })
})

describe('AdminProjectProposals - the reworked list', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('says in words what a row needs, not in a colour alone', async () => {
    mockList([lifecycleRow('report_submitted', {
      has_report: true, awaiting_report_review: true,
    })])
    renderPage()
    expect(await screen.findByText('Review report')).toBeInTheDocument()
    // And the status column says where it IS, not what to do about it.
    // (Scoped to the table: the status filter offers "Report filed" too.)
    expect(within(screen.getByRole('table')).getByText('Report filed')).toBeInTheDocument()
  })

  it('reports the report review ahead of an unread application', async () => {
    // Both are true. The report wins: it has money already spent behind it.
    mockList([lifecycleRow('report_submitted', {
      has_report: true, awaiting_report_review: true,
      is_unread: true, is_revision: true,
    })])
    renderPage()
    expect(await screen.findByText('Review report')).toBeInTheDocument()
    expect(screen.queryByText(/Changed/)).not.toBeInTheDocument()
  })

  it('distinguishes a changed application from a new one', async () => {
    mockList([lifecycleRow('submitted', { is_unread: true, is_revision: true })])
    renderPage()
    expect(await screen.findByText(/Changed/)).toBeInTheDocument()
  })

  it('names the page Partner projects, with its explainer folded until asked for', async () => {
    mockList([COMPLETE])
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Partner projects' })).toBeInTheDocument()
    const help = screen.getByRole('button', { name: /how they differ from donation appeals/i })
    expect(help).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/public pages\s+donors give to/i)).not.toBeInTheDocument()
  })

  it("shows each row's project number and finds a project by it, however it is typed", async () => {
    const user = userEvent.setup()
    mockList([
      { ...COMPLETE, code: 'P4' },
      { ...COMPLETE, id: 31, code: 'P9', project_name: 'Winter Clothes', email: 'b@example.com', full_name: 'Bilal' },
    ])
    renderPage()
    expect(await screen.findByText('P4')).toBeInTheDocument()
    expect(screen.getByText('P9')).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: /search partner projects/i }), 'p9')
    expect(screen.queryByText('Community Water Well')).not.toBeInTheDocument()
    expect(screen.getByText('Winter Clothes')).toBeInTheDocument()
  })

  it('finds by the project number, never by the database id', async () => {
    const user = userEvent.setup()
    mockList([
      { ...COMPLETE, id: 9, code: 'P4' },
      { ...COMPLETE, id: 31, code: 'P9', project_name: 'Winter Clothes', email: 'b@example.com', full_name: 'Bilal' },
    ])
    renderPage()
    await screen.findByText('P4')
    await user.type(screen.getByRole('textbox', { name: /search partner projects/i }), '9')
    expect(screen.queryByText('Community Water Well')).not.toBeInTheDocument()
    expect(screen.getByText('Winter Clothes')).toBeInTheDocument()
  })

  it('shows no code for an application not yet approved', async () => {
    mockList([{ ...COMPLETE, id: 2, code: null }])
    renderPage()
    expect(await screen.findByText(/Community Water Well/)).toBeInTheDocument()
    expect(screen.queryByText(/^P\d/)).not.toBeInTheDocument()
    expect(screen.queryByText('P-0002')).not.toBeInTheDocument()
  })

  it('leaves a row that needs nothing visibly quiet', async () => {
    mockList([lifecycleRow('completed', { has_report: true })])
    renderPage()
    expect(await screen.findByText(/Community Water Well/)).toBeInTheDocument()
    expect(screen.queryByText('Review report')).not.toBeInTheDocument()
    expect(screen.queryByText('New')).not.toBeInTheDocument()
    expect(screen.queryByText(/Changed/)).not.toBeInTheDocument()
  })

  it('says on the row when its impact report is published', async () => {
    mockList([
      lifecycleRow('completed', { has_report: true, impact_report_status: 'published' }),
      { ...lifecycleRow('funded'), id: 31, project_name: 'Winter Clothes' },
    ])
    renderPage()
    expect(await screen.findByText('Report published')).toBeInTheDocument()
    expect(screen.getAllByText('Report published')).toHaveLength(1)
  })

  it('opens the impact report from the drawer once the project is approved', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (String(url).includes('/impact-report')
        ? { exists: false, report: null }
        : { items: [lifecycleRow('completed', { has_report: true })], total: 1 }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    await user.click(await screen.findByText(/Community Water Well/))
    await user.click(screen.getByRole('tab', { name: 'Impact report' }))
    expect(await screen.findByRole('button', { name: 'Write the impact report' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/api/project-proposals/2/impact-report'))).toBe(true)
  })
})

describe('AdminProjectProposals - resending the status email', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  const SENT = [
    { id: 9, template: 'proposal_access_code', subject: 'Your sign-in code', status: 'sent',
      error: null, resent: false, created_at: '2026-11-06T09:00:00', sent_at: '2026-11-06T09:00:05' },
    { id: 8, template: 'proposal_funded', subject: 'Your project #2 has been funded — MyZakat',
      status: 'failed', error: 'Mailbox unavailable', resent: false,
      created_at: '2026-11-01T09:00:00', sent_at: null },
  ]

  /** Answer each endpoint the drawer calls with its own shape. */
  const mockApi = (row: Record<string, unknown>, opts: { resend?: { ok: boolean; body: unknown } } = {}) => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/resend-notification')) {
        const r = opts.resend ?? { ok: true, body: { queued: true, notification: 'Funded: how to send the report', to: 'amina@example.com' } }
        return { ok: r.ok, json: async () => r.body }
      }
      if (url.includes('/notifications')) return { ok: true, json: async () => ({ email: 'amina@example.com', items: SENT }) }
      if (init?.method === 'POST') return { ok: true, json: async () => ({ unread_count: 0 }) }
      if (url.match(/project-proposals\/(\?|$)/)) return { ok: true, json: async () => ({ items: [row], total: 1 }) }
      return { ok: true, json: async () => ({}) }
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  const open = async (status: string) => {
    const user = userEvent.setup()
    const fetchMock = mockApi(lifecycleRow(status))
    renderPage()
    await user.click(await screen.findByTitle(/review/i))
    return { user, fetchMock }
  }

  it('says what was last sent, and how it went, next to the button', async () => {
    await open('funded')
    expect(await screen.findByText(/last email: "your project #2 has been funded/i))
      .toHaveTextContent(/failed/i)
  })

  it('resends the email for the current status after confirming', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { user, fetchMock } = await open('funded')

    await user.click(await screen.findByRole('button', { name: /resend "funded: how to send the report"/i }))

    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('amina@example.com'))
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/project-proposals/2/resend-notification'),
      expect.objectContaining({ method: 'POST' }))
    expect(showSuccess).toHaveBeenCalledWith('Email queued', expect.stringContaining('amina@example.com'))
  })

  it('sends nothing when the admin cancels', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { user, fetchMock } = await open('funded')
    await user.click(await screen.findByRole('button', { name: /resend/i }))
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('resend-notification'))).toBe(false)
  })

  it('shows the server reason when the address is blocked', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    mockApi(lifecycleRow('funded'), {
      resend: { ok: false, body: { detail: 'amina@example.com is on the suppression list.' } },
    })
    renderPage()
    await user.click(await screen.findByTitle(/review/i))

    await user.click(await screen.findByRole('button', { name: /resend/i }))

    expect(showError).toHaveBeenCalledWith('Not sent', 'amina@example.com is on the suppression list.')
  })

  it('lists every email, sign-in codes included, in the history tab', async () => {
    const { user } = await open('funded')
    await user.click(screen.getByRole('tab', { name: /^emails$/i }))

    const list = await screen.findByTestId('sent-emails')
    expect(list).toHaveTextContent('Sign-in code')
    expect(list).toHaveTextContent('Failed')
    expect(list).toHaveTextContent('Mailbox unavailable')
  })
})

describe('AdminProjectProposals - the agreement after approval, and acting for the team', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  const AGREEMENT = {
    project_title: 'Community Water Well', location: 'Northern camp',
    field_representative: 'Amina Yusuf', approved_funding_usd: 5000, target_count: 250,
    target_label: 'families', distribution_per_beneficiary: '', total_planned_distribution: '',
    extra_fund_uses: '', issued_at: '2026-10-01T10:00:00',
  }

  const mockApi = (row: Record<string, unknown>, agreementExists = true) => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/agreement/pdf')) return { ok: true, blob: async () => new Blob(['%PDF']) }
      if (url.endsWith('/agreement')) {
        return { ok: true, json: async () => ({ exists: agreementExists, version_drifted: false, agreement: AGREEMENT }) }
      }
      if (url.endsWith('/portal-session')) {
        return { ok: true, json: async () => ({ token: 'tok.en', email: 'amina@example.com', expires_in_minutes: 30 }) }
      }
      if (url.includes('/notifications')) return { ok: true, json: async () => ({ items: [] }) }
      if (init?.method === 'POST') return { ok: true, json: async () => ({ unread_count: 0 }) }
      if (url.match(/project-proposals\/(\?|$)/)) return { ok: true, json: async () => ({ items: [row], total: 1 }) }
      return { ok: true, json: async () => ({}) }
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  const openAgreement = async (status: string, agreementExists = true) => {
    const user = userEvent.setup()
    const fetchMock = mockApi(lifecycleRow(status), agreementExists)
    renderPage()
    await user.click(await screen.findByTitle(/review/i))
    await user.click(screen.getByRole('tab', { name: /^agreement$/i }))
    return { user, fetchMock }
  }

  it.each(['funded', 'report_submitted', 'report_changes_requested', 'completed'])(
    'loads the agreement on a %s dossier and downloads it as stored',
    async (status) => {
      URL.createObjectURL = vi.fn(() => 'blob:x')
      URL.revokeObjectURL = vi.fn()
      const { user, fetchMock } = await openAgreement(status)

      expect(await screen.findByText(/this agreement is locked/i)).toBeInTheDocument()
      // A short summary, folded, rather than a form nobody may edit.
      expect(screen.queryByDisplayValue('Community Water Well')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /save changes/i })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /terms of the agreement/i }))
      expect(screen.getByText('250 families')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /download agreement pdf/i }))

      expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/agreement\/pdf$/), expect.anything())
      // No save first: the server refuses edits after approval, and that
      // refusal used to cancel the download.
      expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'PUT')).toBe(false)
    },
  )

  it('says so when a funded dossier never had an agreement saved', async () => {
    await openAgreement('funded', false)
    expect(await screen.findByText(/no agreement was saved before this project was funded/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /download agreement pdf/i })).not.toBeInTheDocument()
  })

  it('still lets an approved agreement be edited and saved', async () => {
    await openAgreement('approved')
    expect(await screen.findByDisplayValue('Community Water Well')).toBeEnabled()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeInTheDocument()
  })

  it('opens the portal as the applicant in a new tab, with the token in the fragment', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    const user = userEvent.setup()
    const fetchMock = mockApi(lifecycleRow('funded'))
    renderPage()
    await user.click(await screen.findByTitle(/review/i))

    await user.click(screen.getByRole('button', { name: /open portal as applicant/i }))

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/project-proposals/2/portal-session'),
      expect.objectContaining({ method: 'POST' }))
    await vi.waitFor(() => expect(tab.location.href).toContain('/my-proposals?proposal=2#portal_token=tok.en'))
    expect(tab.opener).toBeNull()
  })
})

describe('AdminProjectProposals - the files of a report', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  const reportWith = (attachments: unknown[]) => ({
    id: 5, report_no: 1, narrative: 'Kits handed out.', submitted_at: '2026-10-20T10:00:00',
    decision: null, decision_comment: null, decided_at: null, internal_note: null,
    submitted_ip: null, submitted_by_staff: null, attachments,
  })

  const openReport = async (attachments: unknown[]) => {
    const user = userEvent.setup()
    const row = lifecycleRow('report_submitted', { has_report: true, awaiting_report_review: true })
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/attachments/')) return { ok: true, blob: async () => new Blob(['%PDF']) }
      if (url.endsWith('/reports')) return { ok: true, json: async () => ({ reports: [reportWith(attachments)] }) }
      if (url.includes('/notifications')) return { ok: true, json: async () => ({ items: [] }) }
      if (init?.method === 'POST') return { ok: true, json: async () => ({ unread_count: 0 }) }
      if (url.match(/project-proposals\/(\?|$)/)) return { ok: true, json: async () => ({ items: [row], total: 1 }) }
      return { ok: true, json: async () => ({}) }
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()
    await user.click(await screen.findByTitle(/review/i))
    await user.click(screen.getByRole('tab', { name: /^report/i }))
    return { user, fetchMock }
  }

  it('shows a file in the page, fetched with the admin token', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const open = vi.spyOn(window, 'open')
    const { user, fetchMock } = await openReport([
      { id: 9, filename: 'report.pdf', content_type: 'application/pdf', kind: 'document', size_bytes: 48 * 1024 * 1024 },
    ])

    const file = await screen.findByRole('button', { name: /report\.pdf/i })
    expect(file).toHaveTextContent('48.0 MB')
    await user.click(file)

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/reports/5/attachments/9'),
      expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }))
    const dialog = await screen.findByRole('dialog', { name: 'report.pdf' })
    expect(dialog.querySelector('iframe')).toHaveAttribute('src', 'blob:x')
    // No new tab: that is what left admins on an empty about:blank page.
    expect(open).not.toHaveBeenCalled()
  })

  it('says so when a report came without any file', async () => {
    await openReport([])
    expect(await screen.findByText(/no file was attached to this report/i)).toBeInTheDocument()
  })
})
