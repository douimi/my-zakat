# Google Drive Project Folders — Design

**Date:** 2026-12-08
**Status:** Approved by the user 2026-12-08 ("vas-y et commence l'implémentation"). Phase 1 built 2026-12-08 (off until the Google setup exists); phases 2 and 3 not started.
**Supersedes:** the Cloudflare R2 direction discussed 2026-12-04 (never written up, never built).

## Summary

Every approved project proposal gets a folder in the organisation's Google Workspace
Shared Drive, created automatically. Files the site receives for a project — the
field team's report attachments and the media library's photos and videos — land in
that folder. Files staff drop into the folder from Drive come back into the site,
waiting for review. Staff can therefore work from Drive or from the admin and see
the same project.

The field teams (Gaza and elsewhere, on weak and intermittent connections) stop
using WeTransfer: the portal uploads straight into the project's Drive folder, in
small chunks, resuming where it stopped after a cut, with no size limit.

## Why

- Field teams send photos and videos by WeTransfer; staff download them and upload
  them again. The portal could not take them: 100 MB per file, 300 MB per report,
  one HTTP request per batch, nothing resumes after a cut.
- The client bought Google Workspace and wants the project's files browsable from
  Drive as well as from the site.

## Decisions

| Question | Decision |
|---|---|
| What a "project" is | A `ProjectProposal` (the funding dossier). `media_assets.project_id` already points there. |
| When the folder appears | When the proposal is **approved**: the media library already only files under approved-or-later projects (`FILEABLE_STATUSES`). A worker cron also creates any missing folder, which covers projects approved before this shipped and Drive being down at approval time. |
| Where | One Shared Drive owned by the organisation, a root folder inside it, one folder per project. Files belong to the organisation, not to whoever uploaded them. |
| How the site authenticates | A Google Cloud service account, member of the Shared Drive as **Content manager**. Key passed as `GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON`. No domain-wide delegation. |
| Folder identity | Folder and file **ids** are stored in the database. Nothing is ever looked up by name, so renaming or moving a folder in Drive breaks nothing. |
| Upload path from the portal | Browser → our API in chunks (1–8 MiB, adaptive) → relayed to a Drive resumable session. See "Relay, not direct" below. |
| Size limits on the Drive path | **None** — no per-file, per-report or per-project cap (user's decision 2026-12-04). The only ceiling is Drive's own (750 GB/day per account). The legacy multipart path keeps its limits and stays as the fallback when Drive is not configured. |
| What the site serves publicly | The web copy, from wherever it is stored: MinIO, or Drive once the website's media has moved there (see "Website media in Drive"). Drive is never hot-linked (no CDN, API quotas, abuse throttling) and never shared by link: the API serves it through a disposable disk cache. |
| Originals | Drive holds the original (report attachments: the only copy; media library: a mirror of the private original). Originals carry GPS and must never become public. |
| Files added in Drive | Imported as **private / to review** (phase 2), never published automatically. |
| Deleting | From the admin: the Drive file goes to the Drive trash (recoverable 30 days), not a hard delete. A file deleted in Drive that a public page uses keeps its web copy and raises an alert instead of breaking the page (phase 2). |
| Sponsorship | **Out of Drive.** Children's documents and identity papers stay in the private MinIO store. |
| Non-project site media (slideshow, stories, events…) | Out of scope; unchanged. |
| Off switch | With no Drive configuration the site behaves exactly as before. Every Drive feature checks `drive_client.is_enabled()`. |

### Relay, not direct

A Drive resumable session URL accepts chunks from anyone holding it. Handing it to
the browser would let the phone talk to Google directly and keep the bytes off our
server, but (a) whether Drive's upload endpoint honours CORS for a session created
server-side is unproven, and (b) the portal deliberately never hands a storage
credential to a client (see `proposal_service.serialize_attachment`). So the
browser sends each chunk to our API, which forwards it to the session and returns
Drive's acknowledged offset. Each request holds one chunk (≤ 8 MiB) in memory and
nothing touches disk. The wire protocol to our API mirrors Google's
(`Content-Range: bytes a-b/total`), so switching to direct uploads later, if a spike
proves it works, is a client-side flag.

### The upload's own credential

A portal sign-in lasts 30 minutes; a 2 GB video over a weak link takes hours. Each
upload therefore gets its own 256-bit random secret, returned once when the upload
is created (which requires a valid portal sign-in) and stored only as a SHA-256
hash. Every chunk and status request for that upload authenticates with it alone.
It can write exactly one file, of the size declared at creation, into one report's
folder, and expires with the Drive session (6 days).

## Google-side setup (client)

1. A Google Cloud project with the **Google Drive API** enabled.
2. A service account in it, with a JSON key.
3. A Shared Drive, e.g. "MyZakat – Projects", with the service account added as
   **Content manager**.
4. Shared Drive settings: *Allow people outside the organisation to access files*
   **off**; *Allow people who aren't shared drive members to access files* **off**.
5. Optionally a root folder inside it ("Projects"); otherwise the Shared Drive's
   root is used.

Environment (backend **and** worker):

| Variable | Meaning |
|---|---|
| `GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON` | The key file's JSON, raw or base64. |
| `GOOGLE_DRIVE_SHARED_DRIVE_ID` | The Shared Drive's id. |
| `GOOGLE_DRIVE_ROOT_FOLDER_ID` | Optional; defaults to the Shared Drive id (its root). |

`backend/scripts/drive_smoke.py` checks a configuration end to end: create a folder,
upload a file in chunks through a resumable session, read it back, trash both.

## Folder layout

```
<root>/
  Project 7 — Water well, Khan Younis/
    Photos & videos/        ← media library assets filed under the project
    Reports/
      Report 1/             ← that report's attachments, uploaded from the portal
      Report 2/
    Agreement/              ← the agreement PDF, snapshotted when issued
```

Names are display only (`drive_folders.py` constants). The project folder's name is
`Project <id> — <project name>`; the id prefix keeps it unique and sortable.

**Superseded 2026-12-21 (migration 51).** Staff confused project proposals with
fundraising projects, whose folders sat mixed in the root with overlapping numbers.
The owner chose the names *Partner projects* (code `P-0007`, the proposal id) and
*Donation appeals* (code `A-0003`, the fundraising project id), and this layout:

```
<root>/
  1. Partner projects/
    P-0007 — Water well, Khan Younis/
      1. Agreement/
      2. Reports/
        Report 1/
      3. Photos & videos/
  2. Donation appeals/
    A-0003 — Winter blankets/
      Photos & videos/
  3. Website/                 ← site_media_store.py (was "Website")
```

Folder name = `<code> — <name>`, whitespace-normalised, ≤ 120 characters, with
`/ \ : |` turned into `-` and `* ? " < >` dropped. New folders are created in place.
Existing ones are moved and renamed by id by the worker's `sync_site_to_drive` pass
(`drive_folders.reorganise`, 10 projects and 10 appeals per pass), which stores a
hash of the name and parent it applied (`drive_folder_applied`, `drive_paths.name_applied`)
and afterwards touches only folders whose project name or appeal title changed.
Events: `drive.folder_moved`, `drive.folder_renamed`. The codes are also in the
admin API (`code` on proposals, fundraising projects and media-library folders).

(Later on 2026-12-21, layout 3: both kinds moved into one `1. Projects/` folder,
`2. Website/` beside it; the emptied category folders were trashed.)

**Superseded 2026-12-23 (migration 54, layout 4): one project number.** The owner
chose one shared number for partner projects and donation appeals, `P1`, `P2`,
`P3`…, the same in the admin and in Drive, instead of `P-0007` (proposal id) and
`A-0003` (fundraising id). The staff-facing names *Partner projects* and *Donation
appeals* stay.

```
<root>/
  1. Projects/
    P3 — Gaza — Fresh vegetables for 100 families (June 2026)/   ← a donation appeal
      1. Agreement/
      2. Reports/
      3. Photos & videos/        (was "Photos & videos")
    P7 — Gaza, Khan Younis — Food supplies for families (Oct 2026)/   ← a partner project
      1. Agreement/
      2. Reports/
        Report 1/
      3. Photos & videos/
  2. Website/
```

- **Stored, not derived:** `project_no` on `project_proposals` and
  `fundraising_projects`, from one Postgres sequence `project_no_seq`
  (`project_codes.next_project_no`), because a UNIQUE per table cannot stop the same
  number in both tables. Never reused, never changed.
- **When:** a donation appeal when it is created (admin create, or "create a completed
  project" on the Drive filing page); a partner project when it is approved
  (`proposal_service.record_decision`). An application not yet approved has no number
  and `code: null`; one reopened after approval keeps its number. Catch-up:
  `project_codes.number_missing`, run by the worker's Drive pass (`provision_missing`,
  `reorganise`) and the Drive filing page.
- **Folder name:** `P<n> — <drive_title, else the project name / appeal title>`
  (`drive_title` is a new optional column on both tables, for a clearer Drive title
  than the site's). Donation appeals now have the same three subfolders as partner
  projects (`drive_agreement_folder_id`, `drive_reports_folder_id` added to
  `fundraising_projects`). `LAYOUT_VERSION` is "4", so the worker re-applies every
  name, renames an appeal's media subfolder and creates its two missing ones, by id,
  trashing nothing.
- **Migration 54 data:** the owner-approved numbering 1–12 with Drive titles
  (`frontend/.preview/drive-reorg/numbering.json`), the folders already made for
  appeals 3 and 6 linked (only if they had none), then everything else numbered in
  order of creation.
- **API:** every `code` (proposals list/detail, fundraising projects, media-library
  folders, Drive filing targets and replies) is `P<n>` or null. The Drive filing
  `attach_to` takes the project number ("P7", "p7", "7"). The admin finds a project by
  its number, never its database id.

## Data model (migration 46)

- `project_proposals`: `drive_folder_id`, `drive_media_folder_id`,
  `drive_reports_folder_id`, `drive_agreement_folder_id` (all `VARCHAR(128) NULL`).
- `proposal_reports`: `drive_folder_id`.
- `proposal_report_attachments`: `drive_file_id`; `object_key` becomes nullable (a
  Drive-only attachment has no MinIO object). Exactly one of the two is set.
- `media_assets`: `drive_file_id` (unique when not null), `drive_md5`,
  `source VARCHAR(10) NOT NULL DEFAULT 'site'` (`site` | `drive`).
- `proposal_agreements`: `drive_file_id`.
- `drive_uploads` — one row per resumable upload:
  `id` (uuid hex), `secret_hash`, `purpose` (`report_attachment`), `proposal_id`,
  `report_id`, `filename`, `size_bytes`, `content_type`, `kind`, `session_uri`
  (server-side only, never serialised), `bytes_received`, `status`
  (`open` | `complete` | `rejected` | `failed`), `drive_file_id`, `attachment_id`,
  `error`, `created_by_email`, `created_at`, `updated_at`, `expires_at`.
- `drive_sync_state` (phase 2): the Changes API page token.

## Phase 1 — folders and site → Drive

### Folder provisioning (`drive_folders.py`)

`ensure_project_folders(db, dossier)` is idempotent: it creates what is missing and
records ids. Called right after an approval (best effort — a Drive error is logged,
never fails the approval) and by the worker cron `sync_site_to_drive` for every
fileable project still missing a folder. `ensure_report_folder(db, dossier, report)`
creates `Reports/Report N` on first use.

### Portal: resumable report attachments (`drive_uploads.py`, `routers/drive_uploads.py`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/drive-uploads/mode` | none | `{"mode": "drive" \| "legacy", "chunk_bytes": …}` so the portal picks its uploader. |
| `POST` | `/api/project-proposals/portal/{proposal_id}/report/uploads` | portal token | Declare a file (`filename`, `size_bytes`, `content_type`). Report must be awaiting review. Opens the Drive session. Returns `{upload_id, upload_secret, chunk_bytes, bytes_received}`; 503 when Drive is not configured. |
| `GET` | `/api/drive-uploads/{upload_id}` | `X-Upload-Secret` | Where to resume: asks Drive for its offset. |
| `PUT` | `/api/drive-uploads/{upload_id}` | `X-Upload-Secret` | One chunk, `Content-Range: bytes a-b/total`. Returns `{bytes_received}` or, on the last chunk, `{status: "complete", attachment}`. |

Rules:

- A chunk must start exactly at the acknowledged offset; otherwise `409` with the
  offset, and the client realigns. Non-final chunks are multiples of 256 KiB
  (Drive's rule); our API enforces it so a bad client fails fast.
- **The type check runs on the first chunk**, before anything reaches Drive: the
  same sniffer as today (`report_attachments.check_attachment`, size cap disabled).
  A file that is not a photo, video or PDF is refused after its first chunk, not
  after its last gigabyte.
- On completion the attachment row is created (`drive_file_id`, no `object_key`),
  the report is marked unread for admins, and `report.submitted` is logged as today.
- A Drive session that has expired or vanished marks the upload `failed`; the
  client starts a new upload for that file.

The report itself is filed first (narrative only); its files follow one by one and
appear to admins as they complete. On a weak connection this is the difference
between "the report arrives with its first photos tonight" and "nothing arrives".

### Portal frontend

`utils/resumableUpload.ts`: one file at a time, chunk size starting at 1 MiB and
adapting between 256 KiB and 8 MiB to how fast chunks go through, retry with
backoff (forever while the page is open, pausing while `navigator.onLine` is
false), and resume across a page reload: pending uploads are remembered in
`localStorage` by file name, size and last-modified date with their secret; the
team re-selects the same file and the upload continues from Drive's offset.
Each file shows its own progress bar. The report form and "add files" use it when
`/upload-mode` says `drive`; the size and count limits disappear in that mode.

Known limit: a phone browser pauses uploads when the screen locks or the user
switches app. The upload resumes on return; it does not continue in the background.

### Downloads

Portal and admin attachment downloads stream from Drive when `drive_file_id` is
set (chunked, never the whole file in memory), from MinIO otherwise.

### Media library → Drive mirror (worker)

The cron `sync_site_to_drive` (every 2 minutes) also:

- copies the original (or, for legacy assets, the web copy) of every asset filed
  under a project with a Drive folder and no `drive_file_id` into
  `Photos & videos/`, recording the id;
- moves the Drive file when an asset is re-filed under another project;
- trashes the Drive file when an asset is deleted: the delete endpoint does it
  inline, best effort, and logs a failure rather than blocking the delete.

### Agreement snapshot

When an agreement is first issued (`issued_at` stamped), the cron renders the PDF
and stores it in `Agreement/`, recording `proposal_agreements.drive_file_id`.

## Website media in Drive (added 2026-12-08)

The user asked for every image and video the website uses, in every section,
to be stored in Drive, leaving the server's storage to the application.

**Where.** `Website/<section>` in the Shared Drive: Slideshow, Stories, Events,
Gallery, Programs, Program categories, Testimonials, Media library (and
`Media library/Originals`), Sponsorship photos, Thumbnails, Site settings,
Unused, Other. The section comes from the `type` each router already passes in
`upload_file(metadata=…)`, or from the key's prefix.

**How, without changing the site.** `s3_service` keeps every function and
contract and routes per object key (`site_media_store.py`). A key recorded in
`drive_objects` (migration 47) is read from Drive; any other key from MinIO.
URLs held in content rows never change, so no content is rewritten and the move
can be done file by file and undone by deleting a row.

**What stays on the server.** The application's private files: sponsorship case
documents (`sponsorship/<id>/…`, but not `sponsorship/<id>/public/…` photos),
manual-donation proofs, and report attachments from before the Drive portal.
Plus the database and a cache.

**The cache.** A page view cannot go to Google: Drive throttles files read too
often, and it would be slow. Each Drive file is fetched once into a bounded disk
cache (`drive_cache.py`, `DRIVE_CACHE_MAX_MB`, default 5 GB, LRU), and images,
video ranges and downloads are served from it. It is disposable: emptying it
loses nothing. Files are cached by Drive id and md5, so a replaced file never
serves stale bytes.

**Switch and move.**

1. `SITE_MEDIA_STORAGE=drive` (with Drive configured): new website media is
   written to Drive. A Drive failure at upload keeps the file in MinIO and logs
   `drive.sync_failed`, so the admin never loses an upload.
2. `scripts/move_site_media_to_drive.py --dry-run`, then without `--dry-run`:
   copies everything still in MinIO, finding each legacy file's section from
   the content that uses it. Re-runnable.
3. After checking the site: `--delete-from-server` removes the MinIO copies.

Deleting website media puts the Drive file in the Drive trash. Replacing it
trashes the previous file.

**Known overlap.** A media library asset filed under a project is in
`Website/Media library` and, through the phase 1 mirror, copied into the
project's `Photos & videos` folder. A Drive shortcut instead of a copy is the
obvious refinement.

## Field media to the project's public page (added 2026-12-08)

The user's flow: people in the field send photos and videos; an admin accepts
some, in bulk; a finished project's page shows them.

- **Who sends.** Both portal teams (`POST /api/project-proposals/portal/{id}/media/uploads`,
  any time from approval on) and staff accounts (`POST /api/media-library/uploads`).
  Same resumable protocol as report attachments; photos and videos only, no size
  limit. A report's own photos and videos join the same queue.
- **Where the bytes go.** Straight into the project's `Photos & videos` folder in
  Drive (staff uploads without a project: `Website/Media library`). Each finished
  upload is a `media_imports` row (migration 49).
- **Import (worker, every minute, `media_imports.py`).** Streams the original from
  Drive to a temp file, makes the web copy (photos: the usual pipeline, metadata
  stripped; videos: ffmpeg file-to-file, H.264 ≤1080p, faststart, thumbnail),
  stores it, and creates the `MediaAsset` as `submitted`, filed under the project,
  pointing at the Drive original (`drive_file_id`; the original download streams
  from Drive). Rows are claimed atomically; failures retry twice, then show their
  reason. A report attachment's Drive file is never moved or trashed through the
  asset made from it.
- **What the team sees.** `GET /portal/{id}/media`: being prepared, waiting for
  review, on the project page, not published (with the reviewer's note), failed.
- **Field UX (portal and admin uploader).** One big button, sending starts on
  selection; photos shrunk on the phone to ≤2560 px JPEG first (switchable);
  adaptive chunks, automatic retry, offline wait, resume after reload by choosing
  the same files; screen kept on (Wake Lock) while sending; per-file progress
  saying plainly "no connection, will continue by itself".
- **Review in bulk.** `POST /api/media-library/bulk/review` and Publish / Reject
  buttons on the selection bar; the queue can select everything waiting.
- **Public page.** `/projects/<slug>` for every fundraising project; once its
  status is `completed`, an "On the ground" gallery of the published media from
  the dossiers linked to it (`project_proposals.fundraising_project_id`,
  migration 48, set in the admin project form).

## Folders made by hand in the root (added 2026-12-21, migration 52)

Staff created folders directly in the Drive's root for projects already done,
which the site knew nothing about. Admin page **Projects › Drive folders to
file** (`/admin/drive-folders`, admin only; `drive_filing.py`,
`routers/drive_filing.py`):

- **List** (`GET /api/drive-folders/unfiled`): folders directly in the root
  that the site does not follow (not a category folder, not in `drive_paths`,
  not a project/appeal/report folder, not filed before, not made by the site),
  with dates, a Drive link, photo/video counts (recursive, stops at 500, 6
  levels, 40 subfolders) and up to 4 previews proxied through the API
  (`/unfiled/thumbnails/{file_id}`, only files the list showed). Cached 2 min.
  Files lying directly in the root are counted only.
- **File** (`POST /api/drive-folders/unfiled/{folder_id}/file`):
  `{"attach_to": "P7"}` (the project number since 2026-12-23; was `"P-0007" | "A-0003"`) makes it the record's folder (record
  without a folder only, partner projects from approval on; otherwise 409
  `reason=has_folder`), and `reorganise` moves and renames it like any folder
  with no layout signature; `{"attach_to": …, "merge": true}` moves it whole
  into the record's Photos & videos; `{"create": {title, short_description,
  location?, completed_on?, spent_usd?}}` creates a **completed** donation
  appeal (goal = amount spent, or 0: no progress bar) and attaches it.
  `"publish": true` publishes the photos instead of sending them to review.
- **Import**: a `drive_folder_filings` row; `scan_pending` (worker pass, and
  once right after the filing) queues every photo and video of the tree as
  `media_imports` (`source='drive_folder'`, up to 3000 per filing), skipping
  Drive files already imported or already an asset; `media_imports.py` does
  the rest. The originals stay in staff's folder: deleting or refiling the
  asset never moves or trashes them (`drive_mirror.is_kept_file`).
- Event `drive.folder_filed` (`step=filed|scanned`); failures
  `drive.sync_failed reason=drive_error`.

## Phase 2 — Drive → site

The worker polls the Changes API every 2 minutes for the Shared Drive
(`changes.list` with the stored page token; no webhook to renew). For each change
under a project folder:

| Change in Drive | Effect on the site |
|---|---|
| Photo/video added to a project folder | New `media_assets` row, `source='drive'`, owner none, `status='private'`, filed under the project; worker builds web copy and thumbnail. |
| Other file added | Listed under the project's "Drive files" (link to Drive), not imported. |
| Renamed | `filename` updated. |
| Moved to another project folder | `project_id` updated. |
| New revision (md5 changed) | Web copy rebuilt. |
| Trashed/deleted, not used on the site | Asset removed. |
| Trashed/deleted, used on a public page | Web copy kept, admin alerted (`drive.file_removed_in_use`). |

Files the site itself wrote carry `appProperties.myzakat=1` and are recognised by
`drive_file_id`, so the poller never re-imports them.

## Phase 3 — migration of existing files

`scripts/drive_backfill.py`, idempotent: folders for every fileable project, then
existing report attachments (MinIO → `Reports/Report N/`) and project-filed media
assets. MinIO objects are kept until the user decides otherwise.

## Monitoring

New events (added, none renamed): `drive.folder_created`, `drive.upload_started`,
`drive.upload_completed`, `drive.upload_rejected`, `drive.upload_failed`,
`drive.mirrored`, `drive.sync_failed`, and in phase 2 `drive.change_imported`,
`drive.file_removed_in_use`. Failures carry `reason=drive_error`.

## Limits and risks

- **Drive API quotas**: per-minute request quotas and 750 GB/day of uploads per
  account (all uploads go through the service account). Far above current volume.
- **400,000 items per Shared Drive.** A second drive per year or region if ever
  approached.
- **Storage** comes out of the Workspace pool. No quota is enforced (user's call);
  the Shared Drive's usage should be watched in the Workspace admin console.
- **Relay load**: bytes pass through the API, one chunk per request. Bounded memory,
  no disk; bandwidth is the field teams' total upload volume, which the server
  already carried with the multipart path.
- **Browser background**: see "Known limit" above.

## Open questions for the client (defaults applied until answered)

1. Folder created at approval (default) or at submission?
2. Drive access for staff only (default) or field teams too?
3. Non-project site media into Drive? (default: no)
4. Sponsorship stays out of Drive? (default: yes)
5. Which Workspace plan, and who will create the service account and Shared Drive?
