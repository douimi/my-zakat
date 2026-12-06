# Social Publishing, Scheduling, Stories and Original Downloads — Design

**Date:** 2026-12-06
**Status:** Approved 2026-12-06 — phase 1 (originals) shipped

## Summary

Admins and managers pick photos and videos in the media library and publish them to
the organisation's Instagram, Facebook Page and YouTube channel from the admin, now
or at a scheduled time, with captions written by hand or drafted by Claude. Any
photo or video, or any post already published, can be turned into an Instagram /
Facebook story. Separately, every photo and video uploaded from now on keeps its
original file, which admins and managers can download as-is (single file or ZIP).

## Decisions

| Question | Decision |
|---|---|
| How we reach the networks | Through a publishing service (Upload-Post or Zernio, chosen after testing both on our real accounts; Ayrshare as fallback), behind a `SocialPublisher` adapter so the service — or direct Meta / YouTube APIs later — can be swapped without touching the rest. The service already holds approved Meta apps and an audited YouTube project: no App Review, no YouTube audit, no Google Cloud project on our side. |
| Who publishes | `admin` and `manager`. `field_staff` only feed the media library. |
| What the AI writes | Text only: captions, hashtags, YouTube title / description / tags, alt text. No subtitles, no transcription. |
| Which model | `claude-opus-5-5` with vision. Videos are described from extracted keyframes plus the asset's metadata (Claude takes images, not audio or video). |
| Source of media | Media library assets only. Sponsorship documents and report attachments are never selectable. |
| Quality | Platform files are rendered from the **original** when one exists, from the web copy otherwise. |
| Scheduler | Ours, not the service's: the existing arq worker (`marketing/queue.py`, Redis) gets a 1-minute cron and calls the service at publish time. Calendar, statuses and retries stay in our database whatever service we use. |
| Originals | Kept, private forever, exact bytes (metadata included), downloadable by admin/manager and by the uploader. |

## Non-goals (v1)

- Analytics / insights, reading or answering comments.
- TikTok, LinkedIn, X. The model has a `platform` column, so they can be added later without a migration of the core tables.
- Video subtitles, transcription.
- Turning several photos into a video for YouTube.
- Native "share this post to my story" (the APIs don't offer it — see §4).

---

## 1. Original files ("format réel")

### Current state

`media_library_upload.process_upload_bytes()` re-encodes every image to a 1920 px
JPEG q85 and every video to H.264 CRF 23 ≤1080p, strips EXIF, and stores only that.
The file the field agent shot is thrown away. Report attachments uploaded in the
proposal portal are already stored untouched under private keys — they are not
affected.

Originals of assets uploaded **before** this ships are gone and cannot be recovered.

### Change

- On upload, the untouched bytes are written first to
  `private_object_key("media-originals/<owner>", filename)`; the existing pipeline
  then produces the web copy exactly as today.
- New columns on `media_assets`: `original_key`, `original_filename`,
  `original_content_type`, `original_size_bytes`, `original_width`,
  `original_height` (all nullable; NULL = legacy asset, no original).
- The original is **never** public, whatever the asset's `status`: it can carry GPS
  coordinates, device serials and faces at full resolution. Only the web copy and the
  social renditions (metadata stripped) ever leave the building.
- Download:
  - `GET /api/media-library/{id}/original` → 302 to a short-lived presigned URL with
    `Content-Disposition: attachment; filename="<original filename>"`.
  - `POST /api/media-library/originals.zip` with a list of ids, or a project / workspace
    filter → streamed ZIP (`ZIP_STORED`, no recompression, no temp file), falling back
    to the web copy with a `_web` suffix for assets that have no original.
  - Allowed for admin, manager and the asset's owner.
- UI: "Télécharger l'original" in the asset detail; "Télécharger les originaux" on a
  multi-selection, a project folder and a workspace.
- Storage roughly doubles for new uploads. MinIO disk usage must be watched (Grafana
  panel), and this strengthens the case for the R2 move already planned for field
  uploads.
- The current 100 MB per-upload cap (`MAX_MEDIA_UPLOAD_MB`) still applies because
  bytes transit through the backend. Lifting it means direct-to-storage multipart
  uploads, the same mechanism planned for the proposal portal — out of scope here,
  same follow-up.

---

## 2. Connected accounts and the publishing service

### The service

A third-party publishing API (candidates: Upload-Post, Zernio; fallback: Ayrshare)
that already holds approved Meta apps and an audited YouTube project. We connect our
Facebook Page, Instagram and YouTube channel once, through the service's own
connection link; it gives us back one profile / account ids and an API key.

What remains on our side:

- The Instagram account must be a **professional** (Business) account — Meta's rule
  for any API publishing, service or not.
- The service account is opened with an organisation address, not a personal one,
  and its API key lives only in the backend environment (`SOCIAL_SERVICE_API_KEY`).

**Choosing the service.** Before phase 2, both candidates are tested on the free tier
against our real accounts, with this checklist: Instagram photo, carousel, Reel and
story; Facebook photo, multi-photo, video, Reel and story; YouTube video and Short
published **public**; Arabic caption; a 500 MB video; error reporting when a post is
refused; deletion. Price is compared for 3 accounts. The result is recorded in this
section.

### The adapter

```
class SocialPublisher(Protocol):
    def list_accounts(self) -> list[RemoteAccount]
    def publish(self, target: PublishRequest) -> PublishHandle   # may be async on their side
    def status(self, handle: PublishHandle) -> PublishResult     # published / pending / failed + permalink
    def delete(self, remote_id: str) -> None
    def capabilities(self) -> Capabilities                       # formats the service supports, per platform
```

One implementation per service (`publishers/upload_post.py`, …), selected by
`SOCIAL_SERVICE`. The composer only offers formats that `capabilities()` reports, so
a service that can't do Facebook stories simply doesn't show that option. Direct
Meta / YouTube APIs, if ever needed, are another implementation of the same
interface.

### Table `social_accounts`

`id, platform ('facebook_page' | 'instagram' | 'youtube'), service, remote_id, name,
handle, avatar_url, status ('connected' | 'needs_reauth' | 'disconnected'),
last_synced_at, last_error`.

Synced from `list_accounts()`; no platform tokens are stored here — the service
holds them. Several accounts per platform are allowed.

### Admin page "Comptes connectés"

Shows the accounts the service reports, their status and the last error, a
"Connecter un compte" button that opens the service's connection link, and a banner
across the social section when an account needs reconnecting, because every
scheduled post on it will fail until someone does.

---

## 3. Posts, targets and formats

One **post** = one selection of media + a shared caption, published to one or more
**targets** (an account in a given format). Every target can override the caption and
the schedule.

### Tables

`social_posts` — `id, created_by_id, kind ('post' | 'story'), status (derived, see
below), base_caption, language, scheduled_at (UTC, NULL = now), source_post_id (a
story made from a post), ai_generation_id, created_at, updated_at`.

`social_post_media` — `post_id, asset_id, position, crop ('original' | '1:1' | '4:5'
| '9:16' | '16:9'), fit ('crop' | 'blur_pad' | 'color_pad'), focal_x, focal_y,
cover_time_s (video cover frame), alt_text`.

`social_post_targets` — `id, post_id, account_id, format, caption (NULL = base),
first_comment, yt_title, yt_description, yt_tags, yt_privacy ('public' | 'unlisted'
| 'private'), yt_category_id, yt_made_for_kids, yt_playlist_id, scheduled_at (NULL =
post's), status ('draft' | 'scheduled' | 'publishing' | 'published' | 'failed' |
'cancelled'), attempts, next_attempt_at, remote_container_id, remote_upload_url,
remote_id, permalink, error_code, error_message, published_at`.

`social_caption_snippets` — reusable blocks (signature, donate link, hashtag
sets) with variables: `{project}`, `{program}`, `{country}`, `{donate_url}`.

A post's status is computed from its targets: all published → `published`, some
failed → `partially_failed`, etc. — never stored twice.

### Formats

| Selection | Instagram | Facebook Page | YouTube |
|---|---|---|---|
| 1 photo | feed photo · story | photo · story | — |
| 2+ photos/videos | carousel (2–10 items, limit checked against current docs) | multi-photo post (photos only) | — |
| 1 video | Reel · story | video · Reel · story | video (Short when vertical and short) |

The composer suggests a format from the selection and greys out what a platform
can't take, with the reason ("YouTube ne publie que des vidéos"). Platform limits
(aspect ratios, durations, file sizes, caption lengths, number of hashtags) live in
one constants module, checked when composing **and** re-checked by the worker, and
are verified against current platform docs at implementation time — they change.

### Renditions

The worker builds each platform's file from the original (or the web copy):

- Images: crop/pad to the chosen aspect around the focal point, sRGB JPEG, max
  dimension per platform, **all metadata stripped**.
- Videos: H.264 + AAC, `+faststart`, platform aspect and bitrate, `-map_metadata -1`.
- `blur_pad` = the media centred over a blurred, enlarged copy of itself (the usual
  way to fit a landscape video into a 9:16 story without cropping).
- Stored under `social/renditions/<asset>/<spec-hash>` and reused across targets;
  deleted 30 days after the last target that used them is done.

Renditions are handed to the service as presigned GET URLs on the HTTPS host
(`minio-api.myzakat.org`, never the HTTP IP in `S3_PUBLIC_URL`), valid 2 hours, or
uploaded to it when its API only accepts files.

---

## 4. Stories

- **From photos/videos in the library:** the composer with `kind = 'story'`. Each
  selected item becomes one story, published in order. 9:16 rendition with
  `crop` / `blur_pad` / `color_pad`, plus an optional overlay: a short text, the logo
  and a call to action.
- **From an existing post:** in the history, "Créer une story" opens the story
  composer pre-filled with the post's media and a caption excerpt
  (`source_post_id` set). The APIs cannot reshare a post into a story with the native
  "new post" sticker, and link stickers are not available through the API, so the
  story is a card we render. It says "Nouveau post" and shows the post's first image.
- Overlays are drawn **with Pillow into a transparent PNG**, which ffmpeg then
  composites over the video. Arabic shaping (RTL, joined letters) therefore has a single
  code path, Pillow with libraqm. ffmpeg `drawtext` doesn't shape Arabic reliably.
  The Docker image must install `libraqm` and an Arabic font. A test renders an
  Arabic overlay and compares it with a reference image.
- Instagram stories: image or video. Facebook Page stories: `photo_stories` /
  `video_stories` endpoints. Durations and sizes come from the constants module.

---

## 5. AI-written text

- "Générer avec l'IA" in the composer. It never runs implicitly, and nothing is
  published without a person having seen the final text.
- Input: up to ~8 images (the photos, or keyframes extracted from each video every few
  seconds with scene-change detection, downscaled to ≤1568 px), plus the asset title,
  description and tags, the project / program / country, the target platforms and
  languages, and the organisation's **voice guide** (an editable admin setting: tone,
  words to avoid, dignity rules for beneficiaries, mandatory mentions).
- Output through structured outputs (JSON schema). For each requested language
  (EN / FR / AR) it returns three caption variants with hashtags, a YouTube title
  (≤100 chars), a description and tags, and alt text per image. The composer shows them
  side by side, Arabic in RTL. A click copies one into the caption, which stays editable.
- Model `claude-opus-5-5`, effort `medium`, server-side refusal fallback enabled.
  Rough cost: about $0.05–0.10 per generation (~13 k input tokens of images, ~2 k
  output). Each generation is logged in `social_ai_generations` (inputs summary,
  output, tokens, cost, user) for audit and for tuning the voice guide.
- `ANTHROPIC_API_KEY` in the environment. Without it the button is hidden; the rest
  works.

---

## 6. Scheduling and publishing engine

- Times are stored in UTC and displayed in the organisation's timezone (new setting),
  with a choice in the composer.
- A worker cron runs every minute. It picks targets with `status = 'scheduled' AND
  scheduled_at <= now()`, using `FOR UPDATE SKIP LOCKED` (PostgreSQL), and moves them
  to `publishing`. Then it enqueues `publish_target(id)`. "Publier maintenant" runs
  the same path with `scheduled_at = now`.
- **Never post twice.** The handle returned by `publish()` is stored before anything
  else; a retry polls `status()` on that handle instead of publishing again. Where the
  service accepts an idempotency key, the target id is sent as one. A target that is
  already `published` doesn't run again.
- Errors fall into two classes. Transient errors (network, 5xx, rate limit, Instagram
  container still `IN_PROGRESS`) are retried with exponential backoff, up to 5
  attempts. Permanent errors (validation, permission, expired token) mark the target
  `failed` with a readable message, and an expired token also flips the account to
  `needs_reauth`.
- When a target fails for good, its author gets an email through the existing outbox,
  and the post shows a "Réessayer" button.
- A scheduled target can be edited or cancelled until it moves to `publishing`.
- Deleting a published post from the admin is offered where the service supports it.
- Logging follows the logfmt taxonomy: `social.publish.started`,
  `social.publish.succeeded`, `social.publish.failed`, `social.publish.retry`,
  `social.account.needs_reauth`, `social.ai.generated`. A Grafana panel shows
  failures and `needs_reauth`, verified locally with exact counts before merging.

---

## 7. Admin UI

New "Réseaux sociaux" section (admin + manager):

1. **Médiathèque** — multi-selection now offers "Publier sur les réseaux", "Créer
   une story" and "Télécharger les originaux". Filter "jamais publié sur les réseaux".
2. **Composer** — media tray (reorder, crop preview per aspect, video cover frame,
   alt text) · targets (accounts × format, auto-suggested) · shared caption with one
   tab per network (character and hashtag counters, snippets) · YouTube panel (title,
   description, tags, visibility, playlist, category, "made for kids") · "Générer avec
   l'IA" · when: now / date & time / a different time per target · per-network
   previews, **collapsed by default**.
3. **Calendrier** — month / week view of scheduled and published posts, colour per
   status, click to edit.
4. **Historique** — list with filters (network, status, author, date), permalinks,
   errors, "Réessayer", "Créer une story", "Dupliquer".
5. **Comptes connectés** and **Réglages** (timezone, voice guide, default snippets,
   story template: colours, logo, font).

Every screen exists in FR/EN/AR following the Arabic site conventions; captions in
Arabic are edited RTL.

---

## 8. Security and privacy

- Platform files are always renditions with metadata stripped; an original never
  leaves storage except as an authenticated download.
- Only media library assets can be selected. Selecting an asset whose status is not
  `public` asks for confirmation ("Ce média n'a pas été validé pour le public"). Social
  publishing doesn't change the asset's status.
- The service API key stays in the backend environment and is never sent to the
  frontend or logged. Media sent to the service is about to become public anyway; the
  originals never go to it.
- Every publish, cancel, delete and connection is recorded in the existing audit middleware.

---

## 9. Delivery plan

| Phase | Content | Depends on |
|---|---|---|
| 0 — external setup | Instagram switched to a professional account; free-tier test of Upload-Post and Zernio with the §2 checklist, then pick one; Anthropic API key; check `minio-api.myzakat.org` is reachable from outside | — |
| 1 — Originals | Keep originals on upload, single + ZIP download | — |
| 2 — Publish now | Accounts, renditions, composer, FB / IG (photo, carousel, Reel) / YouTube, history | 0 |
| 3 — Scheduling | Cron, retries, failure emails, calendar | 2 |
| 4 — AI text | Keyframes, voice guide, variants, cost log | 2 |
| 5 — Stories | Story composer, overlays (Arabic), story from a post | 2 |

Each phase ships on its own and is usable alone. Phase 1 has no external dependency
and starts immediately; phase 0 runs in parallel.

Migrations: one per phase, numbered after the latest in `migrations/`, applied before
the deploy that uses them.

## Open points

- Which service — decided by the phase 0 test.
- Exact platform limits (carousel size, Reel/story durations and sizes) — taken from
  the chosen service's docs; they go into the constants module, not into code paths.
