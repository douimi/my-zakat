from sqlalchemy import Column, Integer, BigInteger, String, Text, Float, Date, DateTime, Boolean, ForeignKey, UniqueConstraint, Index, JSON, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from database import Base
from datetime import datetime

# Cross-dialect JSON: real JSONB on Postgres (production), plain JSON on
# SQLite (the in-memory test runner in CI). Behaviour from Python is
# identical — dicts/lists serialize the same way.
JSONType = JSON().with_variant(JSONB(), "postgresql")


class GalleryItem(Base):
    __tablename__ = "gallery_items"
    
    id = Column(Integer, primary_key=True, index=True)
    media_filename = Column(String(255), nullable=False)
    thumbnail_url = Column(String(500), nullable=True)  # Thumbnail URL for videos
    display_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class ContactSubmission(Base):
    __tablename__ = "contact_submissions"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(100), nullable=False)
    message = Column(Text, nullable=False)
    submitted_at = Column(DateTime, default=datetime.utcnow)
    resolved = Column(Boolean, default=False)


class Donation(Base):
    __tablename__ = "donations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(100), nullable=False)
    amount = Column(Float, nullable=False)
    frequency = Column(String(50), nullable=False)
    stripe_session_id = Column(String(255), nullable=True)  # Track Stripe session for updates
    certificate_filename = Column(String(255), nullable=True)  # PDF certificate filename
    donated_at = Column(DateTime, default=datetime.utcnow)
    # Manual donation fields (cash, check, etc.)
    payment_method = Column(String(50), nullable=True)        # Cash / Check / Credit Card / Other / Stripe
    proof_filename = Column(String(500), nullable=True)       # S3 key of the proof file
    notes = Column(Text, nullable=True)                       # Admin notes
    # P3b marketing attribution — populated from Stripe metadata when the
    # donor arrived via a campaign link (utm_campaign = campaign_id,
    # utm_content = campaign_send_id).
    utm_source = Column(String(100), nullable=True)
    utm_medium = Column(String(100), nullable=True)
    utm_campaign = Column(String(100), nullable=True, index=True)
    utm_content = Column(String(100), nullable=True)
    # Set when the charge is a monthly sponsorship payment (migration 39). The
    # donation stays an ordinary donation — receipt, totals, admin list — and
    # this is what lets a case add up what it has received.
    sponsorship_id = Column(
        Integer, ForeignKey("sponsorships.id", ondelete="SET NULL", use_alter=True,
                            name="fk_donations_sponsorship_id"),
        nullable=True, index=True,
    )
    # The fundraising project this donation was given to (migration 41). Its
    # amount counts towards the project's raised total, computed, never copied.
    fundraising_project_id = Column(
        Integer, ForeignKey("fundraising_projects.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    # Why a Stripe payment did not go through (migration 43). failure_code is
    # the most specific code Stripe gave (insufficient_funds, expired_card, ...,
    # or checkout_expired); failure_detail is Stripe's own wording plus the card.
    failure_code = Column(String(100), nullable=True)
    failure_detail = Column(Text, nullable=True)
    # The "may we help?" email to the donor: scheduled | sent | not_needed |
    # skipped. NULL means none was ever planned (older rows, successful gifts).
    followup_status = Column(String(30), nullable=True)
    followup_due_at = Column(DateTime, nullable=True)
    followup_sent_at = Column(DateTime, nullable=True)

    @property
    def failure_explanation(self):
        """Plain-English reason for staff; None for a donation that went through."""
        from donation_followups import explain_failure
        return explain_failure(self)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(100), nullable=False, unique=True, index=True)
    password = Column(String(200), nullable=False)
    name = Column(String(100), nullable=True)
    is_active = Column(Boolean, default=True)
    # role: 'admin' | 'manager' | 'field_staff' | 'user'. `is_admin` is kept in sync for legacy code.
    role = Column(String(20), nullable=False, default="user", server_default="user", index=True)
    is_admin = Column(Boolean, default=False)
    email_verified = Column(Boolean, default=False)
    verification_token = Column(String(255), nullable=True, unique=True, index=True)
    verification_token_expires = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    @property
    def is_manager(self) -> bool:
        return self.role == "manager"

    @property
    def is_field_staff(self) -> bool:
        return self.role == "field_staff"


class Event(Base):
    __tablename__ = "events"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    date = Column(DateTime, nullable=False)
    location = Column(String(255), nullable=False)
    image = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Volunteer(Base):
    __tablename__ = "volunteers"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(100), nullable=False)
    interest = Column(String(100), nullable=False)
    submitted_at = Column(DateTime, default=datetime.utcnow)


class Story(Base):
    __tablename__ = "stories"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(150), nullable=False)
    summary = Column(Text, nullable=False)
    content = Column(Text, nullable=False)
    image_filename = Column(String(200))
    video_filename = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True)
    is_featured = Column(Boolean, default=False)
    # Approval workflow: manager-created (or manager-edited) stories stay hidden
    # from the public site until an admin approves them.
    is_pending_approval = Column(Boolean, default=False, nullable=False, server_default="false", index=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)


class PressRelease(Base):
    __tablename__ = "press_releases"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    summary = Column(Text, nullable=False)
    content = Column(Text, nullable=False)
    image_filename = Column(String(100), nullable=True)
    date_posted = Column(DateTime, default=datetime.utcnow)


class Testimonial(Base):
    __tablename__ = "testimonials"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    country = Column(String(100), nullable=True)
    image = Column(String(255), nullable=True)
    text = Column(Text, nullable=False)
    rating = Column(Integer, nullable=True)
    video_filename = Column(String(255), nullable=True)
    category = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    is_approved = Column(Boolean, default=False)


class Subscription(Base):
    __tablename__ = "subscriptions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=True)
    email = Column(String(100), nullable=False)
    phone = Column(String(30), nullable=True, index=True)
    wants_email = Column(Boolean, default=True)
    wants_sms = Column(Boolean, default=False)
    subscribed_at = Column(DateTime, default=datetime.utcnow)
    # 10DLC / TCPA proof-of-consent: capture the exact moment, source IP, and
    # disclosure wording the user agreed to when they opted in to SMS.
    sms_consent_at = Column(DateTime, nullable=True)
    sms_consent_ip = Column(String(45), nullable=True)
    sms_consent_text = Column(Text, nullable=True)
    # Email sign-up with confirmation (migration 55). wants_email stays False
    # until the visitor clicks the link mailed to them.
    email_source = Column(String(50), nullable=True)
    email_confirm_token = Column(String(64), nullable=True, index=True)
    email_confirm_sent_at = Column(DateTime, nullable=True)
    email_confirmed_at = Column(DateTime, nullable=True)


class DonationSubscription(Base):
    __tablename__ = "donation_subscriptions"
    
    id = Column(Integer, primary_key=True, index=True)
    stripe_subscription_id = Column(String(255), unique=True, nullable=False)
    stripe_customer_id = Column(String(255), nullable=False)
    stripe_session_id = Column(String(255), nullable=True)  # Track Stripe session for updates
    name = Column(String(100), nullable=False)
    email = Column(String(100), nullable=False)
    amount = Column(Float, nullable=False)
    purpose = Column(String(100), nullable=False)
    interval = Column(String(20), nullable=False)  # "month" or "year"
    payment_day = Column(Integer, nullable=False)  # Day of month (1-31)
    payment_month = Column(Integer, nullable=True)  # Month for annual (1-12)
    status = Column(String(50), default="active")  # active, canceled, past_due
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    next_payment_date = Column(DateTime, nullable=True)
    # Every monthly charge of this gift goes to this project (migration 41).
    fundraising_project_id = Column(
        Integer, ForeignKey("fundraising_projects.id", ondelete="SET NULL"), nullable=True,
    )
    # P3b marketing attribution
    utm_source = Column(String(100), nullable=True)
    utm_medium = Column(String(100), nullable=True)
    utm_campaign = Column(String(100), nullable=True, index=True)
    utm_content = Column(String(100), nullable=True)


class Setting(Base):
    __tablename__ = "settings"
    
    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(100), nullable=False, unique=True)
    value = Column(String(500), nullable=False)
    description = Column(String(255), nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class SlideshowSlide(Base):
    __tablename__ = "slideshow_slides"
    
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    image_filename = Column(String(255), nullable=True)  # Deprecated - use image_url instead
    image_url = Column(String(500), nullable=True)  # Preferred: direct image URL
    cta_text = Column(String(100), nullable=True)
    cta_url = Column(String(500), nullable=True)
    # The slide's words on the /ar site (migration 55). Without title_ar the
    # Arabic homepage shows the photo under its own fixed heading.
    title_ar = Column(String(255), nullable=True)
    description_ar = Column(Text, nullable=True)
    cta_text_ar = Column(String(100), nullable=True)
    # Optional run of dates (UTC): outside it the public list leaves the slide out.
    starts_at = Column(DateTime, nullable=True)
    ends_at = Column(DateTime, nullable=True)
    display_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UrgentNeed(Base):
    __tablename__ = "urgent_needs"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    slug = Column(String(255), nullable=False, unique=True, index=True)
    short_description = Column(Text, nullable=True)
    html_content = Column(Text, nullable=True)
    css_content = Column(Text, nullable=True)
    js_content = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    display_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class Campaign(Base):
    """Occasional campaign shown as a centered popup on the homepage.

    Only one campaign should be active at a time — the API enforces this when
    toggling. Clicking the popup redirects to /donate with the amount
    pre-filled, or to a custom redirect_url if provided.
    """
    __tablename__ = "campaigns"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    amount = Column(Float, nullable=False, default=0)
    cta_text = Column(String(100), nullable=False, default="Donate Now")
    redirect_url = Column(String(500), nullable=True)
    is_active = Column(Boolean, default=False, index=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class ProgramCategory(Base):
    __tablename__ = "program_categories"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, unique=True, index=True)
    slug = Column(String(100), nullable=False, unique=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    short_description = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    video_filename = Column(String(255), nullable=True)
    impact_text = Column(String(255), nullable=True)
    # Page content fields for category detail page
    html_content = Column(Text, nullable=True)
    css_content = Column(Text, nullable=True)
    js_content = Column(Text, nullable=True)
    # Category page slideshow (separate from home page slideshow)
    category_slideshow_id = Column(Integer, nullable=True)  # Reference to slideshow_slides if needed
    display_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class Program(Base):
    __tablename__ = "programs"
    
    id = Column(Integer, primary_key=True, index=True)
    category_id = Column(Integer, nullable=False, index=True)  # Foreign key to program_categories
    title = Column(String(255), nullable=False)
    slug = Column(String(255), nullable=False, index=True)
    description = Column(Text, nullable=True)
    short_description = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    video_filename = Column(String(255), nullable=True)
    # Program page content fields
    html_content = Column(Text, nullable=True)
    css_content = Column(Text, nullable=True)
    js_content = Column(Text, nullable=True)
    impact_text = Column(String(255), nullable=True)
    display_order = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

# ─────────────────────────────────────────────────────────────────────
# Marketing P1 — durable outbox + compliance core
# ─────────────────────────────────────────────────────────────────────

class EmailOutbox(Base):
    """Every outbound email is recorded here BEFORE it's enqueued.

    The Arq worker pulls rows in `pending` state, attempts delivery via
    Resend, and updates `status`. Restart-safe — a container crash never
    loses a queued email.
    """
    __tablename__ = "email_outbox"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(20), nullable=False, default="transactional", index=True)
    template_slug = Column(String(100), nullable=True)
    to_email = Column(String(255), nullable=False, index=True)
    to_name = Column(String(255), nullable=True)
    from_email = Column(String(255), nullable=False)
    from_name = Column(String(255), nullable=True)
    reply_to = Column(String(255), nullable=True)
    subject = Column(String(500), nullable=False)
    body_html = Column(Text, nullable=False)
    body_text = Column(Text, nullable=True)
    attachments = Column(JSONType, nullable=False, default=list)
    context = Column(JSONType, nullable=False, default=dict)
    idempotency_key = Column(String(128), unique=True, nullable=True)
    status = Column(String(20), nullable=False, default="pending", index=True)
    provider_message_id = Column(String(255), nullable=True)
    error = Column(Text, nullable=True)
    attempts = Column(Integer, nullable=False, default=0)
    max_attempts = Column(Integer, nullable=False, default=3)
    queue_after = Column(DateTime, nullable=False, default=datetime.utcnow)
    sent_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class EmailSuppression(Base):
    """Global suppression list — checked by ComplianceMailer before every send.

    Hard bounces and complaints are inserted automatically via the Resend
    webhook; manual entries via the admin Suppressions page.
    """
    __tablename__ = "email_suppressions"
    __table_args__ = (UniqueConstraint("email", "scope", name="uq_email_suppression"),)

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), nullable=False, index=True)
    scope = Column(String(20), nullable=False, default="all")  # marketing | all | <category>
    reason = Column(String(50), nullable=False)  # hard_bounce | complaint | unsubscribe | manual | gdpr_erasure
    source_message_id = Column(String(255), nullable=True)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class EmailConsentLog(Base):
    """Append-only audit trail of every email consent event.

    Mirrors the SMS consent fields on Subscription. Required for
    CAN-SPAM / GDPR audits — never updated, only inserted.
    """
    __tablename__ = "email_consent_log"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), nullable=False, index=True)
    channel = Column(String(20), nullable=False, default="email")
    action = Column(String(30), nullable=False)  # opt_in | opt_out | re_confirmed | ...
    source = Column(String(100), nullable=True)
    ip_address = Column(String(45), nullable=True)
    user_agent = Column(Text, nullable=True)
    consent_text = Column(Text, nullable=True)
    extra_metadata = Column("metadata", JSONType, nullable=False, default=dict)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class EmailUnsubscribeToken(Base):
    """One-use unsubscribe tokens for one-click links and RFC 8058 compliance."""
    __tablename__ = "email_unsubscribe_tokens"

    token = Column(String(128), primary_key=True)
    email = Column(String(255), nullable=False, index=True)
    scope = Column(String(20), nullable=False, default="all")
    issued_for = Column(String(50), nullable=True)
    used_at = Column(DateTime, nullable=True)
    used_ip = Column(String(45), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=True)


# ─────────────────────────────────────────────────────────────────────
# Marketing P2 — templates + segments + tags + campaigns
# ─────────────────────────────────────────────────────────────────────

class EmailTemplate(Base):
    """Reusable Jinja-templated email body. Versioned via EmailTemplateVersion."""
    __tablename__ = "email_templates"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    category = Column(String(50), nullable=False, default="marketing", index=True)
    subject = Column(String(500), nullable=False)
    preheader = Column(String(500), nullable=True)
    body_html = Column(Text, nullable=False)
    body_text = Column(Text, nullable=True)
    variables = Column(JSONType, nullable=False, default=list)
    current_version = Column(Integer, nullable=False, default=1)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class EmailTemplateVersion(Base):
    """Immutable historical snapshot of a template. Created on every save."""
    __tablename__ = "email_template_versions"
    __table_args__ = (UniqueConstraint("template_id", "version", name="uq_template_version"),)

    id = Column(Integer, primary_key=True, index=True)
    template_id = Column(Integer, ForeignKey("email_templates.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, nullable=False)
    subject = Column(String(500), nullable=False)
    preheader = Column(String(500), nullable=True)
    body_html = Column(Text, nullable=False)
    body_text = Column(Text, nullable=True)
    saved_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    saved_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class AudienceSegment(Base):
    """Named, reusable audience filter stored as a JSONB predicate."""
    __tablename__ = "audience_segments"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    definition = Column(JSONType, nullable=False, default=list)
    cached_count = Column(Integer, nullable=True)
    cached_count_at = Column(DateTime, nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class ContactTag(Base):
    __tablename__ = "contact_tags"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)
    color = Column(String(20), nullable=False, default="gray")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class ContactTagAssignment(Base):
    __tablename__ = "contact_tag_assignments"

    email = Column(String(255), primary_key=True)
    tag_id = Column(Integer, ForeignKey("contact_tags.id", ondelete="CASCADE"), primary_key=True)
    assigned_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    assigned_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class MarketingCampaign(Base):
    """A broadcast email job. Renders a template, fans out per-recipient sends."""
    __tablename__ = "marketing_campaigns"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    template_id = Column(Integer, ForeignKey("email_templates.id", ondelete="SET NULL"), nullable=True)
    segment_id = Column(Integer, ForeignKey("audience_segments.id", ondelete="SET NULL"), nullable=True)
    subject_override = Column(String(500), nullable=True)
    preheader_override = Column(String(500), nullable=True)
    body_html_override = Column(Text, nullable=True)
    body_text_override = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="draft", index=True)
    scheduled_at = Column(DateTime, nullable=True)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    dispatch_token = Column(String(64), nullable=True)
    total_recipients = Column(Integer, nullable=False, default=0)
    queued_count = Column(Integer, nullable=False, default=0)
    sent_count = Column(Integer, nullable=False, default=0)
    failed_count = Column(Integer, nullable=False, default=0)
    suppressed_count = Column(Integer, nullable=False, default=0)
    # P3 tracking aggregates (counts unique recipients, not raw events).
    delivered_count = Column(Integer, nullable=False, default=0)
    opened_count = Column(Integer, nullable=False, default=0)
    clicked_count = Column(Integer, nullable=False, default=0)
    bounced_count = Column(Integer, nullable=False, default=0)
    complained_count = Column(Integer, nullable=False, default=0)
    unsubscribed_count = Column(Integer, nullable=False, default=0)
    # P3b — donation attribution rollups.
    converted_count = Column(Integer, nullable=False, default=0)
    revenue_cents = Column(Integer, nullable=False, default=0)
    # P3c — list of S3 URLs (or any HTTPS URLs) attached to every recipient's send.
    attachment_urls = Column(JSONType, nullable=False, default=list)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class CampaignSend(Base):
    """One row per (campaign, recipient) — joins to email_outbox for the actual delivery."""
    __tablename__ = "campaign_sends"
    __table_args__ = (UniqueConstraint("campaign_id", "recipient_email", name="uq_campaign_recipient"),)

    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(Integer, ForeignKey("marketing_campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_email = Column(String(255), nullable=False)
    recipient_name = Column(String(255), nullable=True)
    outbox_id = Column(Integer, ForeignKey("email_outbox.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), nullable=False, default="pending", index=True)
    error = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    # P3 tracking — per-recipient engagement counters + tokens.
    open_count = Column(Integer, nullable=False, default=0)
    click_count = Column(Integer, nullable=False, default=0)
    first_open_at = Column(DateTime, nullable=True)
    first_click_at = Column(DateTime, nullable=True)
    bounced = Column(Boolean, nullable=False, default=False)
    complained = Column(Boolean, nullable=False, default=False)
    unsubscribed = Column(Boolean, nullable=False, default=False)
    is_mpp = Column(Boolean, nullable=False, default=False)
    open_token = Column(String(128), unique=True, nullable=True, index=True)
    click_token = Column(String(128), unique=True, nullable=True, index=True)


# ─────────────────────────────────────────────────────────────────────
# Marketing P3 — event tracking (opens, clicks, bounces, conversions)
# ─────────────────────────────────────────────────────────────────────

class EmailEvent(Base):
    """Append-only timeline of email engagement events.

    Inserted by:
      - /track/open/{token}.gif  (open pixel)
      - /track/click/{token}     (link redirect)
      - Resend webhook           (delivered / bounce / complaint)
      - Unsubscribe endpoint     (unsubscribe)
      - Stripe webhook           (conversion — links a donation back to a send)
    """
    __tablename__ = "email_events"

    id = Column(Integer, primary_key=True, index=True)
    campaign_send_id = Column(Integer, ForeignKey("campaign_sends.id", ondelete="SET NULL"), nullable=True, index=True)
    outbox_id = Column(Integer, ForeignKey("email_outbox.id", ondelete="SET NULL"), nullable=True, index=True)
    recipient_email = Column(String(255), nullable=False, index=True)
    campaign_id = Column(Integer, ForeignKey("marketing_campaigns.id", ondelete="SET NULL"), nullable=True, index=True)
    event_type = Column(String(30), nullable=False, index=True)
    occurred_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    ip_address = Column(String(45), nullable=True)
    user_agent = Column(Text, nullable=True)
    url = Column(Text, nullable=True)
    is_mpp = Column(Boolean, nullable=False, default=False)
    event_metadata = Column("metadata", JSONType, nullable=False, default=dict)


class FundraisingProject(Base):
    """A visible fundraising target with a public progress bar.

    Money is stored in cents to avoid float rounding. Two derived fields —
    `remaining_cents` and `progress_percent` — are computed on the response
    schema, not stored, so the numbers can never drift out of sync.
    """
    __tablename__ = "fundraising_projects"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    slug = Column(String(200), unique=True, nullable=False, index=True)
    short_description = Column(Text, nullable=False)
    description = Column(Text, nullable=True)
    image_url = Column(String(500), nullable=True)
    goal_cents = Column(Integer, nullable=False)
    spent_cents = Column(Integer, nullable=False, default=0)
    currency = Column(String(3), nullable=False, default="USD")
    suggested_donation_cents = Column(Integer, nullable=True)
    deadline = Column(DateTime, nullable=True)
    # When an 'upcoming' project is expected to open for donations (migration 40).
    starts_at = Column(DateTime, nullable=True)
    # active | upcoming | paused | completed
    status = Column(String(20), nullable=False, default="active")
    display_order = Column(Integer, nullable=False, default=0)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    is_featured = Column(Boolean, nullable=False, default=False)
    category = Column(String(100), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    # Its folder in the Shared Drive and the "Photos & videos" inside it
    # (migration 50), created when field staff first file media under it.
    drive_folder_id = Column(String(128), nullable=True)
    drive_media_folder_id = Column(String(128), nullable=True)
    # Its other two subfolders, as a partner project has (migration 54):
    # "1. Agreement" and "2. Reports" ("3. Photos & videos" is the media one).
    drive_agreement_folder_id = Column(String(128), nullable=True)
    drive_reports_folder_id = Column(String(128), nullable=True)
    # A hash of the name and parent last given to that folder (migration 51),
    # so the worker renames or moves it only when its name changed or it is
    # not yet in place. See drive_folders.reorganise.
    drive_folder_applied = Column(String(64), nullable=True)
    # The project number, shared with partner projects: P7 (migration 54,
    # project_codes.py). Given at creation; never reused.
    project_no = Column(Integer, nullable=True, unique=True)
    # The Drive folder's title when it should differ from the site's title
    # ("P7 — <drive_title>"); NULL uses the title.
    drive_title = Column(String(200), nullable=True)
    # Where it took place and when it was finished (migration 52), shown on its
    # card and page. Set for appeals created from a Drive folder of work
    # already done (drive_filing.py); NULL for the others.
    location = Column(String(200), nullable=True)
    completed_on = Column(Date, nullable=True)


# ─────────────────────────────────────────────────────────────────────
# Project proposals — digital replacement for the paper funding request
# ─────────────────────────────────────────────────────────────────────

class ProjectProposal(Base):
    """One dossier per funding request.

    The dossier holds identity and review state; the submitted content lives in
    `proposal_versions`, one immutable row per submission. `email` is the
    identity key — it is set at first submission and never changed by the
    application.
    """
    __tablename__ = "project_proposals"

    id = Column(Integer, primary_key=True, index=True)

    # ── Identity (stable across versions) ──────────────────
    email = Column(String(200), nullable=False, index=True)
    full_name = Column(String(200), nullable=False)

    # ── Review state ───────────────────────────────────────
    # The full lifecycle, in order:
    #
    #   submitted -> under_review -> approved -> funded -> report_submitted
    #                                                           -> completed
    #
    # with changes_requested branching off review, rejected ending it, and
    # report_changes_requested sending a report back to the team.
    #
    # String(32), not (20): 'report_changes_requested' is 24 characters, and a
    # VARCHAR(20) rejects it outright rather than truncating. See migration 36.
    status = Column(String(32), nullable=False, default="submitted", index=True)
    current_version_id = Column(
        Integer,
        # use_alter breaks the metadata-level cycle with proposal_versions
        # (which points back at this table). Without it SQLAlchemy cannot sort
        # the two tables for create/drop and warns on every test run, which
        # would mask a genuinely new warning later. Production DDL comes from
        # migrations/, not create_all, so this is purely a metadata concern.
        ForeignKey(
            "proposal_versions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_project_proposals_current_version_id",
        ),
        nullable=True,
    )
    # Which version an admin has actually opened. A dossier is unread when this
    # differs from current_version_id, which is what drives the admin badge.
    #
    # Not derived from status: add_revision() sets status='submitted' for a
    # brand-new dossier as well as a revision, so the two are indistinguishable
    # that way — and reading a dossier could then only be recorded by changing
    # its review state, which is a different fact.
    admin_seen_version_id = Column(
        Integer,
        ForeignKey(
            "proposal_versions.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_project_proposals_admin_seen_version_id",
        ),
        nullable=True,
    )
    # ── Completion report ──────────────────────────────────
    # Mirrors the two version pointers above: the report that counts, and the
    # one an admin has actually opened. A report is not a version, so the
    # unread test is "unseen version OR unseen report".
    current_report_id = Column(
        Integer,
        ForeignKey(
            "proposal_reports.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_project_proposals_current_report_id",
        ),
        nullable=True,
    )
    admin_seen_report_id = Column(
        Integer,
        ForeignKey(
            "proposal_reports.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_project_proposals_admin_seen_report_id",
        ),
        nullable=True,
    )

    submitted_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    reviewed_at = Column(DateTime, nullable=True)
    reviewed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # ── Google Drive (migration 46) ────────────────────────
    # The project's folder in the Shared Drive and its three subfolders, by
    # id: renaming or moving them in Drive breaks nothing. NULL = not created
    # yet (drive_folders.ensure_project_folders creates what is missing).
    drive_folder_id = Column(String(128), nullable=True)
    drive_media_folder_id = Column(String(128), nullable=True)
    drive_reports_folder_id = Column(String(128), nullable=True)
    drive_agreement_folder_id = Column(String(128), nullable=True)
    # A hash of the name and parent last given to the project folder
    # (migration 51): the worker renames or moves it only when the project's
    # name changed or it is not yet under "1. Projects".
    drive_folder_applied = Column(String(64), nullable=True)
    # The project number, shared with donation appeals: P7 (migration 54,
    # project_codes.py). Given at approval; NULL for an application not yet
    # approved. Never reused.
    project_no = Column(Integer, nullable=True, unique=True)
    # The Drive folder's title when it should differ from the project name
    # ("P7 — <drive_title>"); NULL uses the current version's project name.
    drive_title = Column(String(200), nullable=True)

    # Migration 48. Unused since 2026-12-09: completed dossiers are shown on
    # the site by themselves (routers/field_projects.py), not through a
    # fundraising project. Kept because the column exists in production.
    fundraising_project_id = Column(
        Integer, ForeignKey("fundraising_projects.id", ondelete="SET NULL"), nullable=True)


class ProposalVersion(Base):
    """One submission of a proposal's content. Written once, never rewritten.

    A decision is recorded on the version it judges. Once a newer version
    exists, the older one is unreachable for writing — no endpoint addresses a
    non-current version for anything but reading.

    Two FKs point at users.id / project_proposals.id but this model declares no
    relationship(); like the rest of models.py, callers query explicitly. Note
    that `ON DELETE CASCADE` below does NOT fire under the SQLite test runner,
    which leaves foreign keys unenforced — the delete endpoint removes versions
    itself rather than trusting the database.
    """
    __tablename__ = "proposal_versions"

    id = Column(Integer, primary_key=True, index=True)
    proposal_id = Column(
        Integer, ForeignKey("project_proposals.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    version_no = Column(Integer, nullable=False)

    # ── Section 1: Personal ────────────────────────────────
    full_name = Column(String(200), nullable=False)
    national_id = Column(String(50), nullable=False)
    date_of_birth_year = Column(Integer, nullable=False)
    place_of_residence = Column(String(300), nullable=False)
    mobile_number = Column(String(50), nullable=False)
    email = Column(String(200), nullable=False)
    educational_level = Column(String(200), nullable=False)

    # ── Section 2: Project ─────────────────────────────────
    project_name = Column(String(300), nullable=False)
    project_description = Column(Text, nullable=False)
    problem_solved = Column(Text, nullable=False)
    target_beneficiaries = Column(Text, nullable=False)
    community_impact = Column(Text, nullable=False)
    expected_impact = Column(Text, nullable=False)

    # ── Section 3: Plan ────────────────────────────────────
    implementation_steps = Column(Text, nullable=False)
    implementation_location = Column(Text, nullable=False)
    required_materials = Column(Text, nullable=False)
    expected_duration = Column(String(300), nullable=False)
    continuity_plan = Column(Text, nullable=False)
    feasibility = Column(Text, nullable=False)
    expected_challenges = Column(Text, nullable=False)

    # ── Section 4: Budget ──────────────────────────────────
    number_of_beneficiaries = Column(Integer, nullable=False)
    cost_per_unit_usd = Column(Float, nullable=False)
    unit_type = Column(String(50), nullable=False)
    additional_expenses_usd = Column(Float, nullable=False, default=0)
    additional_expenses_description = Column(Text, nullable=True)
    total_amount_usd = Column(Float, nullable=False)

    # ── This submission's own metadata ─────────────────────
    submitted_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    submitted_ip = Column(String(45), nullable=True)
    # Set when a staff member filed this from the portal on the team's behalf
    # (the admin's email); NULL when the team filed it. See migration 38.
    submitted_by_staff = Column(String(255), nullable=True)

    # 10DLC / TCR proof-of-consent belongs to the submission act, not to the
    # dossier: it records what this applicant agreed to, at this moment.
    sms_consent = Column(Boolean, nullable=False, default=False)
    sms_consent_at = Column(DateTime, nullable=True)
    sms_consent_text = Column(Text, nullable=True)

    # ── The decision on this version ───────────────────────
    # NULL = awaiting review | approved | rejected | changes_requested
    decision = Column(String(20), nullable=True)
    decision_comment = Column(Text, nullable=True)   # shown to the submitter
    internal_note = Column(Text, nullable=True)      # staff only
    decided_at = Column(DateTime, nullable=True)
    decided_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    __table_args__ = (
        UniqueConstraint("proposal_id", "version_no", name="uq_proposal_version_no"),
    )


class ProposalAccessCode(Base):
    """A one-time six-digit code granting a submitter access to their dossiers.

    The code itself is never stored: only its bcrypt hash. A row is consumed on
    first successful use, and burned once `attempts` reaches the cap.
    """
    __tablename__ = "proposal_access_codes"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(200), nullable=False, index=True)
    code_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    expires_at = Column(DateTime, nullable=False)
    consumed_at = Column(DateTime, nullable=True)
    attempts = Column(Integer, nullable=False, default=0)
    request_ip = Column(String(45), nullable=True)


class ProposalAgreement(Base):
    """The funding & implementation agreement issued once a proposal is approved.

    One row per proposal, not one per generated PDF: the agreement is a draft
    the reviewer edits until it reads correctly, and the PDF is rendered from it
    on demand — the same pattern as the proposal PDF and the donation receipt,
    neither of which stores a file.

    Most of these fields are pre-filled from the approved version, but they are
    stored rather than re-derived on each render. Two of them have to be
    (`distribution_per_beneficiary` and `total_planned_distribution` map to no
    submitted field, and the document quotes them again in sections 3, 4 and 7),
    and once a reviewer has corrected any of the others, a later revision to the
    proposal must not silently rewrite a contract that has already been issued.

    `version_id` records which submission the agreement was drawn from, so that
    divergence is visible instead of invisible.
    """
    __tablename__ = "proposal_agreements"

    id = Column(Integer, primary_key=True, index=True)
    proposal_id = Column(
        Integer, ForeignKey("project_proposals.id", ondelete="CASCADE"),
        nullable=False, unique=True, index=True,
    )
    version_id = Column(
        Integer, ForeignKey("proposal_versions.id", ondelete="SET NULL"),
        nullable=True,
    )

    # ── The agreement's header block ───────────────────────
    project_title = Column(String(300), nullable=False)
    location = Column(String(300), nullable=False)
    field_representative = Column(String(200), nullable=False)
    approved_funding_usd = Column(Float, nullable=False)
    target_count = Column(Integer, nullable=False)
    target_label = Column(String(120), nullable=False)
    distribution_per_beneficiary = Column(Text, nullable=False)
    total_planned_distribution = Column(Text, nullable=False)

    # Appended to the "Use of Funds" list, for project-specific cost lines.
    extra_fund_uses = Column(Text, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    updated_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Stamped on first PDF download, so a draft is distinguishable from an
    # agreement that has actually gone out to a field representative.
    issued_at = Column(DateTime, nullable=True)
    # The issued PDF's snapshot in the project's Drive "Agreement" folder.
    drive_file_id = Column(String(128), nullable=True)


class ProposalReport(Base):
    """One submission of a funded project's completion report.

    Append-only, like ProposalVersion: a report sent back for correction stays
    readable beside the one that replaced it, so the comment on report 1 is
    visibly what caused report 2.

    The narrative is one free-text field rather than a column per figure. The
    contract's section 7 says what it should cover, but the projects differ too
    much for a fixed schema to fit them, and the numbers that matter are
    already pinned in ProposalAgreement — the report is read against those.
    """
    __tablename__ = "proposal_reports"

    id = Column(Integer, primary_key=True, index=True)
    proposal_id = Column(
        Integer, ForeignKey("project_proposals.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    report_no = Column(Integer, nullable=False)

    narrative = Column(Text, nullable=False)

    submitted_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    submitted_ip = Column(String(45), nullable=True)
    # Set when a staff member filed this from the portal on the team's behalf
    # (the admin's email); NULL when the team filed it. See migration 38.
    submitted_by_staff = Column(String(255), nullable=True)

    # NULL = awaiting review | approved | changes_requested
    decision = Column(String(20), nullable=True)
    decision_comment = Column(Text, nullable=True)   # shown to the team
    internal_note = Column(Text, nullable=True)      # staff only
    decided_at = Column(DateTime, nullable=True)
    decided_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # This report's "Reports/Report N" folder in Drive (migration 46).
    drive_folder_id = Column(String(128), nullable=True)

    __table_args__ = (
        UniqueConstraint("proposal_id", "report_no", name="uq_proposal_report_no"),
    )


class ProposalReportAttachment(Base):
    """A receipt, invoice, photograph or video attached to a report.

    The bytes live in S3 under `object_key`; only metadata is here, which is how
    the rest of this schema treats uploaded media. `content_type` is what the
    BYTES sniffed to, never what the client declared — a declared type that
    contradicts the bytes is refused at upload rather than stored.

    `filename` is for display and download only. It never builds a path:
    object_key is generated server-side, so a crafted name cannot escape the
    prefix or collide with another report's objects.
    """
    __tablename__ = "proposal_report_attachments"

    id = Column(Integer, primary_key=True, index=True)
    report_id = Column(
        Integer, ForeignKey("proposal_reports.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )

    filename = Column(String(255), nullable=False)
    # Where the bytes are: MinIO (object_key) or Google Drive (drive_file_id,
    # migration 46). Exactly one is set.
    object_key = Column(String(500), nullable=True)
    drive_file_id = Column(String(128), nullable=True)
    content_type = Column(String(100), nullable=False)
    kind = Column(String(20), nullable=False)      # image | video | document
    size_bytes = Column(Integer, nullable=False)

    uploaded_at = Column(DateTime, nullable=False, default=datetime.utcnow)


# ─────────────────────────────────────────────────────────────────────
# Media library — per-user workspaces on top of S3
# ─────────────────────────────────────────────────────────────────────

class MediaAsset(Base):
    """A single photo or video in a staff member's media workspace.

    Privacy is a column, not a location: the object lands once at `object_key`
    and never moves, and `status` alone decides who may read the bytes.
    `search_text` is denormalized on every write so search is one ILIKE that
    behaves identically on PostgreSQL and on the SQLite used in tests.
    """
    __tablename__ = "media_assets"

    id = Column(Integer, primary_key=True, index=True)

    # migrations/31_add_media_library.sql owns this table's indexes, not this
    # model. Several of them are composite or partial (owner_id + created_at,
    # owner_id + checksum_sha256, a WHERE status = 'submitted' partial index)
    # and cannot be expressed as a bare Column(index=True). create_all() emits
    # SQLAlchemy's own ix_ names, which don't collide with the migration's
    # idx_ names, so a Column(index=True) here does not replace the
    # migration's index for that column — it adds a second, redundant one.
    # This is why the columns below carry no index=True even though several
    # of them are filtered or sorted on: the index already exists, created by
    # the migration. `object_key` is the one exception that keeps a
    # SQLAlchemy-level constraint (unique=True): the test suite needs that
    # uniqueness enforced when it builds its schema from this model, and
    # unique=True already creates its own index, so no separate index=True
    # is added on top of it.

    # NULL owner = the "Unassigned" workspace: legacy media, or media whose
    # owner's account was deleted.
    #
    # This model has two FKs to users.id (owner_id, reviewed_by_id). There are
    # no relationship() calls on MediaAsset today; the first one added must
    # pass foreign_keys= explicitly or SQLAlchemy raises
    # AmbiguousForeignKeysError.
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # The project this media documents, and the folder it appears under.
    #
    # NULL is a real state, not a defect: everything already in the library
    # predates this column and belongs to the "Unassigned" folder rather than
    # being force-fitted to a guess.
    #
    # ON DELETE SET NULL, never CASCADE. Deleting a proposal must not delete
    # photographs of work that actually happened — the media outlives the
    # dossier that justified it.
    #
    # One project per asset (a column, not a join table) because a folder view
    # needs a single home per file; two homes and the counts stop adding up.
    project_id = Column(
        Integer, ForeignKey("project_proposals.id", ondelete="SET NULL"),
        nullable=True,
    )
    # Or the fundraising project it documents (migration 50). At most one of
    # the two is set: a file has one folder. routers/media_library.py keeps it so.
    fundraising_project_id = Column(
        Integer, ForeignKey("fundraising_projects.id", ondelete="SET NULL"),
        nullable=True,
    )

    object_key = Column(String(500), nullable=False, unique=True)
    filename = Column(String(255), nullable=False)
    media_type = Column(String(10), nullable=False)  # 'image' | 'video'
    content_type = Column(String(100), nullable=False)
    size_bytes = Column(BigInteger, nullable=False, default=0, server_default=text("0"))
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    duration_seconds = Column(Float, nullable=True)
    thumbnail_key = Column(String(500), nullable=True)
    # The untouched upload (migration 45). object_key is the re-encoded web
    # copy; this is what the camera produced, metadata (GPS included) and all.
    # Never public, whatever `status` says: only the download route in
    # media_library_files.py reads it, for the owner, admins and managers.
    # NULL = uploaded before originals were kept; that original is gone.
    original_key = Column(String(500), nullable=True)
    original_content_type = Column(String(100), nullable=True)
    original_size_bytes = Column(BigInteger, nullable=True)
    checksum_sha256 = Column(String(64), nullable=True)
    # Google Drive (migration 46): the copy in the project's "Photos & videos"
    # folder, its md5 as Drive reports it, and where the asset came from --
    # 'site' (uploaded here) or 'drive' (dropped into the folder, imported).
    drive_file_id = Column(String(128), nullable=True, unique=True)
    drive_md5 = Column(String(64), nullable=True)
    # Hidden by drive_media_sync.py because its Drive file left every project
    # folder (migration 56); the status it had, to restore when it comes back.
    drive_hidden_at = Column(DateTime, nullable=True)
    drive_hidden_status = Column(String(20), nullable=True)
    source = Column(String(10), nullable=False, default="site", server_default="site")
    title = Column(String(200), nullable=True)
    description = Column(Text, nullable=True)
    tags = Column(JSONType, nullable=False, default=list, server_default=text("'[]'"))
    search_text = Column(Text, nullable=False, default="", server_default="")
    # 'private' (owner + admins) | 'submitted' (awaiting review, still private)
    # | 'public' (served to anyone)
    status = Column(String(20), nullable=False, default="private", server_default="private")
    reviewed_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    # Set by a rejection (submitted -> private) *or* an unpublish
    # (public -> private) -- don't assume it only ever means "why your
    # submission came back".
    review_note = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, server_default=func.now())
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow, server_default=func.now())



# ─────────────────────────────────────────────────────────────────────
# Google Drive (migration 46)
# ─────────────────────────────────────────────────────────────────────

class DriveUpload(Base):
    """One resumable upload from the portal into a project's Drive folder.

    `session_uri` can write to the Drive file by itself, so no serializer ever
    returns it. The client authenticates each chunk with its own secret,
    stored here only as `secret_hash`. See drive_uploads.py.
    """
    __tablename__ = "drive_uploads"

    id = Column(String(32), primary_key=True)
    secret_hash = Column(String(64), nullable=False)
    purpose = Column(String(30), nullable=False)   # report_attachment | project_media | staff_media
    proposal_id = Column(Integer, ForeignKey("project_proposals.id", ondelete="CASCADE"),
                         nullable=True)
    # The staff member uploading, for staff_media (migration 49).
    owner_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    # A staff upload filed under a fundraising project instead (migration 50).
    fundraising_project_id = Column(Integer, ForeignKey("fundraising_projects.id", ondelete="SET NULL"),
                                    nullable=True)
    report_id = Column(Integer, ForeignKey("proposal_reports.id", ondelete="CASCADE"),
                       nullable=True, index=True)
    filename = Column(String(255), nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    content_type = Column(String(100), nullable=True)   # what the first chunk sniffed to
    kind = Column(String(20), nullable=True)
    session_uri = Column(Text, nullable=True)
    bytes_received = Column(BigInteger, nullable=False, default=0)
    # open | complete | rejected | failed
    status = Column(String(20), nullable=False, default="open")
    drive_file_id = Column(String(128), nullable=True)
    attachment_id = Column(Integer, ForeignKey("proposal_report_attachments.id",
                                               ondelete="SET NULL"), nullable=True)
    error = Column(Text, nullable=True)
    created_by_email = Column(String(255), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    expires_at = Column(DateTime, nullable=False)


class DriveObject(Base):
    """A website media object stored in Google Drive (migration 47).

    Keyed by the same object key the site has always used, so URLs held in
    content rows never change. A key without a row is still in MinIO. See
    site_media_store.py.
    """
    __tablename__ = "drive_objects"

    object_key = Column(String(500), primary_key=True)
    drive_file_id = Column(String(128), nullable=False, index=True)
    size_bytes = Column(BigInteger, nullable=False)
    content_type = Column(String(100), nullable=True)
    md5 = Column(String(64), nullable=True)
    section = Column(String(100), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class DrivePath(Base):
    """A folder the site created in Drive once and follows by id.

    The website's folders by path ("Website", "Website/Slideshow"), and the
    top-level category folders by key ("category/partner-projects",
    "category/donation-appeals"). See site_media_store and drive_folders.
    """
    __tablename__ = "drive_paths"

    path = Column(String(300), primary_key=True)
    folder_id = Column(String(128), nullable=False)
    # Top-level folders: a hash of the name and parent last given to the
    # folder (migration 51), so drive_folders.reorganise renames it once.
    name_applied = Column(String(64), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class MediaImport(Base):
    """A photo or video from the field, in Drive, waiting to become a media
    library asset (migration 49). The worker (media_imports.py) makes the web
    copy and thumbnail and files it for review."""
    __tablename__ = "media_imports"

    id = Column(Integer, primary_key=True, index=True)
    source = Column(String(20), nullable=False)        # portal | staff
    proposal_id = Column(Integer, ForeignKey("project_proposals.id", ondelete="SET NULL"), nullable=True)
    fundraising_project_id = Column(Integer, ForeignKey("fundraising_projects.id", ondelete="SET NULL"),
                                    nullable=True)   # migration 50
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    uploaded_by_email = Column(String(255), nullable=True)
    drive_file_id = Column(String(128), nullable=False)
    filename = Column(String(255), nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    content_type = Column(String(100), nullable=True)
    kind = Column(String(20), nullable=False)          # image | video
    caption = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="pending")  # pending | processing | done | failed
    error = Column(Text, nullable=True)
    attempts = Column(Integer, nullable=False, default=0)
    asset_id = Column(Integer, ForeignKey("media_assets.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    # Migration 52. From a Drive folder staff filed (source 'drive_folder'):
    # the filing it came from, and whether the admin asked to publish at once
    # rather than send it to the review queue.
    filing_id = Column(Integer, ForeignKey("drive_folder_filings.id", ondelete="SET NULL"),
                       nullable=True)
    publish = Column(Boolean, nullable=False, default=False, server_default=text("false"))


class DriveSyncState(Base):
    """Where the Drive Changes poller stopped (phase 2). A single row, id 1."""
    __tablename__ = "drive_sync_state"

    id = Column(Integer, primary_key=True)
    page_token = Column(String(256), nullable=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class DriveFolderFiling(Base):
    """A folder staff made by hand in the Drive's root, filed by an admin
    under a project (migration 52). See drive_filing.py.

    action: attach (it became the record's folder), merge (moved into the
    record's "Photos & videos"), create (a new completed donation appeal).
    The worker walks the folder once and queues its photos and videos as
    media_imports rows (status pending -> scanning -> done | failed).
    """
    __tablename__ = "drive_folder_filings"

    id = Column(Integer, primary_key=True, index=True)
    folder_id = Column(String(128), nullable=False, index=True)
    folder_name = Column(String(255), nullable=False)
    action = Column(String(10), nullable=False)
    proposal_id = Column(Integer, ForeignKey("project_proposals.id", ondelete="SET NULL"), nullable=True)
    fundraising_project_id = Column(Integer, ForeignKey("fundraising_projects.id", ondelete="SET NULL"),
                                    nullable=True)
    publish = Column(Boolean, nullable=False, default=False)
    status = Column(String(20), nullable=False, default="pending")
    attempts = Column(Integer, nullable=False, default=0)
    images_queued = Column(Integer, nullable=False, default=0)
    videos_queued = Column(Integer, nullable=False, default=0)
    skipped = Column(Integer, nullable=False, default=0)
    error = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


# ─────────────────────────────────────────────────────────────────────
# Sponsorship — sponsor a family or an orphan (migration 39)
#
# Design: docs/superpowers/specs/2026-11-09-sponsorship-and-arabic-design.md
#
# Class-table inheritance: SponsorshipCase carries the workflow, the public
# profile and the money for both kinds; the kind-specific facts live in a 1:1
# details table. Workflow rules live in sponsorship_service, never here.
# ─────────────────────────────────────────────────────────────────────

class SponsorshipCase(Base):
    """One dossier: a family in need, or an orphan."""
    __tablename__ = "sponsorship_cases"

    id = Column(Integer, primary_key=True, index=True)
    # Random, not sequential, so the public listing leaks neither volume nor
    # order. F-XXXXXX for a family, O-XXXXXX for an orphan.
    reference = Column(String(12), nullable=False, unique=True, index=True)
    kind = Column(String(10), nullable=False)
    status = Column(String(20), nullable=False, default="submitted", index=True)

    # ── Who filed it (the email is the portal identity) ────
    submitter_type = Column(String(20), nullable=False)   # self | organization | staff
    submitter_email = Column(String(200), nullable=False, index=True)
    submitter_name = Column(String(200), nullable=False)
    submitter_phone = Column(String(50), nullable=True)
    organization_name = Column(String(200), nullable=True)
    organization_registration = Column(String(100), nullable=True)
    organization_contact_role = Column(String(100), nullable=True)
    preferred_language = Column(String(5), nullable=False, default="en")

    # ── Where (address is never public) ────────────────────
    country = Column(String(100), nullable=False)
    region = Column(String(150), nullable=True)
    city = Column(String(150), nullable=False)
    address = Column(Text, nullable=True)

    # ── The situation, private ─────────────────────────────
    situation_category = Column(String(40), nullable=True)
    situation_description = Column(Text, nullable=False)
    monthly_income_cents = Column(Integer, nullable=False, default=0)
    income_sources = Column(Text, nullable=True)
    other_aid = Column(Text, nullable=True)
    urgent_needs = Column(Text, nullable=True)

    # [{category, monthly_cents, note}]
    needs = Column(JSONType, nullable=False, default=list)
    requested_monthly_cents = Column(Integer, nullable=False, default=0)
    approved_monthly_cents = Column(Integer, nullable=True)

    # ── The curated public profile ─────────────────────────
    public_name = Column(String(100), nullable=True)
    public_title = Column(String(200), nullable=True)
    public_title_ar = Column(String(200), nullable=True)
    public_story = Column(Text, nullable=True)
    public_story_ar = Column(Text, nullable=True)
    public_photo_key = Column(String(500), nullable=True)

    # ── Consent ────────────────────────────────────────────
    consent_verification = Column(Boolean, nullable=False, default=False)
    consent_publication = Column(Boolean, nullable=False, default=False)
    consent_text = Column(Text, nullable=True)
    consent_at = Column(DateTime, nullable=True)

    duplicate_flags = Column(JSONType, nullable=False, default=list)
    duplicates_reviewed_at = Column(DateTime, nullable=True)

    assigned_to = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    close_reason = Column(String(40), nullable=True)

    submitted_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    submitted_ip = Column(String(45), nullable=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
    approved_at = Column(DateTime, nullable=True)
    published_at = Column(DateTime, nullable=True)
    closed_at = Column(DateTime, nullable=True)
    last_applicant_activity_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    admin_seen_at = Column(DateTime, nullable=True)
    applicant_seen_at = Column(DateTime, nullable=True)


class SponsorshipFamilyDetails(Base):
    __tablename__ = "sponsorship_family_details"

    case_id = Column(Integer, ForeignKey("sponsorship_cases.id", ondelete="CASCADE"), primary_key=True)
    head_full_name = Column(String(200), nullable=False)
    head_national_id = Column(String(50), nullable=True)
    head_birth_year = Column(Integer, nullable=True)
    head_gender = Column(String(10), nullable=True)
    head_marital_status = Column(String(20), nullable=True)
    head_occupation = Column(String(150), nullable=True)
    household_size = Column(Integer, nullable=False)
    housing_status = Column(String(30), nullable=True)
    monthly_rent_cents = Column(Integer, nullable=False, default=0)
    health_notes = Column(Text, nullable=True)


class SponsorshipHouseholdMember(Base):
    __tablename__ = "sponsorship_household_members"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    position = Column(Integer, nullable=False, default=0)
    first_name = Column(String(100), nullable=False)
    relationship = Column(String(30), nullable=False)
    gender = Column(String(10), nullable=True)
    birth_year = Column(Integer, nullable=True)
    occupation_or_school = Column(String(200), nullable=True)
    health_note = Column(Text, nullable=True)
    is_orphan = Column(Boolean, nullable=False, default=False)


class SponsorshipOrphanDetails(Base):
    __tablename__ = "sponsorship_orphan_details"

    case_id = Column(Integer, ForeignKey("sponsorship_cases.id", ondelete="CASCADE"), primary_key=True)
    full_name = Column(String(200), nullable=False)
    gender = Column(String(10), nullable=False)
    birth_date = Column(Date, nullable=False)
    orphan_type = Column(String(10), nullable=False)   # father | mother | both
    father_name = Column(String(200), nullable=True)
    father_death_date = Column(Date, nullable=True)
    father_death_cause = Column(Text, nullable=True)
    mother_name = Column(String(200), nullable=True)
    mother_alive = Column(Boolean, nullable=True)
    mother_death_date = Column(Date, nullable=True)
    guardian_name = Column(String(200), nullable=False)
    guardian_relationship = Column(String(50), nullable=False)
    guardian_national_id = Column(String(50), nullable=True)
    guardian_phone = Column(String(50), nullable=True)
    lives_with = Column(String(30), nullable=True)
    school_level = Column(String(100), nullable=True)
    school_name = Column(String(200), nullable=True)
    health_status = Column(Text, nullable=True)
    interests = Column(Text, nullable=True)
    siblings_count = Column(Integer, nullable=False, default=0)
    # Referenced, never copied: no duplicate, no shared sponsorship.
    family_case_id = Column(
        Integer, ForeignKey("sponsorship_cases.id", ondelete="SET NULL"), nullable=True, index=True,
    )


class SponsorshipCaseDocument(Base):
    """A supporting document. Bytes in S3; never served through a public URL."""
    __tablename__ = "sponsorship_case_documents"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    doc_type = Column(String(40), nullable=False)
    filename = Column(String(255), nullable=False)
    object_key = Column(String(500), nullable=False)
    content_type = Column(String(100), nullable=False)
    kind = Column(String(20), nullable=False)          # image | document
    size_bytes = Column(Integer, nullable=False)
    uploaded_by = Column(String(20), nullable=False)   # applicant | staff
    uploaded_by_email = Column(String(255), nullable=True)
    uploaded_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    review_status = Column(String(20), nullable=False, default="pending")
    review_note = Column(Text, nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    reviewed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class SponsorshipCaseEvent(Base):
    """Append-only history. Written by sponsorship_service in the same
    transaction as the change it describes; never updated or deleted."""
    __tablename__ = "sponsorship_case_events"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    type = Column(String(40), nullable=False)
    actor_type = Column(String(20), nullable=False)     # staff | applicant | sponsor | system
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_label = Column(String(255), nullable=True)
    from_status = Column(String(20), nullable=True)
    to_status = Column(String(20), nullable=True)
    visibility = Column(String(12), nullable=False, default="internal")
    message = Column(Text, nullable=True)
    note = Column(Text, nullable=True)
    changes = Column(JSONType, nullable=False, default=dict)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class Sponsorship(Base):
    """One sponsor's monthly commitment to one case."""
    __tablename__ = "sponsorships"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id"), nullable=False, index=True)
    sponsor_email = Column(String(200), nullable=False, index=True)
    sponsor_name = Column(String(200), nullable=False)
    preferred_language = Column(String(5), nullable=False, default="en")
    monthly_amount_cents = Column(Integer, nullable=False)
    currency = Column(String(3), nullable=False, default="usd")
    status = Column(String(20), nullable=False, default="pending", index=True)
    stripe_checkout_session_id = Column(String(255), nullable=True, unique=True)
    stripe_subscription_id = Column(String(255), nullable=True, unique=True)
    stripe_customer_id = Column(String(255), nullable=True)
    checkout_expires_at = Column(DateTime, nullable=True)
    started_at = Column(DateTime, nullable=True)
    last_payment_at = Column(DateTime, nullable=True)
    ended_at = Column(DateTime, nullable=True)
    end_reason = Column(String(40), nullable=True)
    end_note = Column(Text, nullable=True)
    ended_by = Column(String(20), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class SponsorshipDisbursement(Base):
    """What the money was spent on. Shown to sponsors and to the applicant."""
    __tablename__ = "sponsorship_disbursements"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id"), nullable=False, index=True)
    amount_cents = Column(Integer, nullable=False)
    category = Column(String(30), nullable=False)
    period = Column(String(7), nullable=True)
    description = Column(Text, nullable=False)
    description_ar = Column(Text, nullable=True)
    internal_note = Column(Text, nullable=True)
    disbursed_at = Column(Date, nullable=False)
    receipt_document_id = Column(
        Integer, ForeignKey("sponsorship_case_documents.id", ondelete="SET NULL"), nullable=True,
    )
    recorded_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class SponsorshipCaseUpdate(Base):
    """News posted by staff to a case's sponsors."""
    __tablename__ = "sponsorship_case_updates"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    title_ar = Column(String(200), nullable=True)
    body = Column(Text, nullable=False)
    body_ar = Column(Text, nullable=True)
    photo_key = Column(String(500), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class SponsorshipManualCredit(Base):
    """Money staff add to a case by hand: cash, a cheque, a partner's transfer."""
    __tablename__ = "sponsorship_manual_credits"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id"), nullable=False, index=True)
    amount_cents = Column(Integer, nullable=False)
    method = Column(String(20), nullable=False)
    donor_name = Column(String(200), nullable=True)
    note = Column(Text, nullable=True)
    received_on = Column(Date, nullable=False)
    recorded_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class SponsorshipPayout(Base):
    """One month's transfer to one case. Leaves the balance only once confirmed
    as received, when it becomes a SponsorshipDisbursement."""
    __tablename__ = "sponsorship_payouts"

    id = Column(Integer, primary_key=True, index=True)
    case_id = Column(Integer, ForeignKey("sponsorship_cases.id"), nullable=False, index=True)
    period = Column(String(7), nullable=False, index=True)
    amount_cents = Column(Integer, nullable=False)
    status = Column(String(12), nullable=False, default="planned")
    method = Column(String(20), nullable=True)
    reference = Column(String(120), nullable=True)
    note = Column(Text, nullable=True)
    planned_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    planned_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    confirmed_at = Column(DateTime, nullable=True)
    received_on = Column(Date, nullable=True)
    confirmed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    disbursement_id = Column(
        Integer, ForeignKey("sponsorship_disbursements.id", ondelete="SET NULL"), nullable=True,
    )


# ─────────────────────────────────────────────────────────────────────
# Mail console (migration 44): the organisation's mailboxes, read over IMAP,
# replied to through Resend. See mail_console/.
# ─────────────────────────────────────────────────────────────────────

class Mailbox(Base):
    __tablename__ = "mailboxes"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), nullable=False, unique=True)
    display_name = Column(String(200), nullable=True)
    signature = Column(Text, nullable=True)
    imap_host = Column(String(255), nullable=False)
    imap_port = Column(Integer, nullable=False, default=993)
    imap_username = Column(String(255), nullable=False)
    imap_password_enc = Column(Text, nullable=False)  # never returned by the API
    inbox_folder = Column(String(255), nullable=False, default="INBOX")
    sent_folder = Column(String(255), nullable=True)  # detected on first sync
    import_since = Column(Date, nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    last_sync_at = Column(DateTime, nullable=True)
    last_sync_error = Column(Text, nullable=True)
    sync_started_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class MailFolderState(Base):
    __tablename__ = "mail_folder_states"

    mailbox_id = Column(Integer, ForeignKey("mailboxes.id", ondelete="CASCADE"), primary_key=True)
    folder = Column(String(255), primary_key=True)
    uidvalidity = Column(BigInteger, nullable=True)
    last_uid = Column(BigInteger, nullable=False, default=0)


class MailThread(Base):
    __tablename__ = "mail_threads"

    id = Column(Integer, primary_key=True, index=True)
    mailbox_id = Column(Integer, ForeignKey("mailboxes.id", ondelete="CASCADE"), nullable=False, index=True)
    subject = Column(Text, nullable=True)
    subject_key = Column(String(255), nullable=True)
    counterpart_email = Column(String(255), nullable=True)
    counterpart_name = Column(String(255), nullable=True)
    last_message_at = Column(DateTime, nullable=True)
    last_direction = Column(String(3), nullable=True)  # in | out
    message_count = Column(Integer, nullable=False, default=0)
    unread_count = Column(Integer, nullable=False, default=0)
    snippet = Column(Text, nullable=True)
    is_closed = Column(Boolean, nullable=False, default=False)
    follow_up_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class MailMessage(Base):
    __tablename__ = "mail_messages"
    __table_args__ = (
        Index("uq_mail_messages_uid", "mailbox_id", "folder", "uid", unique=True,
              postgresql_where=text("uid IS NOT NULL"), sqlite_where=text("uid IS NOT NULL")),
    )

    id = Column(Integer, primary_key=True, index=True)
    mailbox_id = Column(Integer, ForeignKey("mailboxes.id", ondelete="CASCADE"), nullable=False, index=True)
    thread_id = Column(Integer, ForeignKey("mail_threads.id", ondelete="CASCADE"), nullable=False, index=True)
    folder = Column(String(255), nullable=True)
    uid = Column(BigInteger, nullable=True)
    message_id = Column(Text, nullable=True)
    in_reply_to = Column(Text, nullable=True)
    references_header = Column(Text, nullable=True)
    direction = Column(String(3), nullable=False)  # in | out
    from_email = Column(String(255), nullable=True)
    from_name = Column(String(255), nullable=True)
    to_addrs = Column(JSONType, nullable=False, default=list)  # [{"name", "email"}]
    cc_addrs = Column(JSONType, nullable=False, default=list)
    reply_to_addrs = Column(JSONType, nullable=False, default=list)  # where a reply should go
    subject = Column(Text, nullable=True)
    sent_at = Column(DateTime, nullable=True)
    snippet = Column(String(300), nullable=True)
    body_text = Column(Text, nullable=True)
    body_html = Column(Text, nullable=True)
    attachments = Column(JSONType, nullable=False, default=list)  # [{"index", "filename", "content_type", "size"}]
    is_read = Column(Boolean, nullable=False, default=False)
    outbox_id = Column(Integer, ForeignKey("email_outbox.id", ondelete="SET NULL"), nullable=True)
    sent_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


# ─────────────────────────────────────────────────────────────────────
# Impact reports (migration 53) — what a project achieved, for donors
# ─────────────────────────────────────────────────────────────────────

from sqlalchemy import CheckConstraint  # noqa: E402  (kept with the block that uses it)


class ImpactReport(Base):
    """The public account of what a project achieved, written by staff.

    Not the partner's completion report (ProposalReport): that one is the
    team's own account to MyZakat, private and reviewed. This one is what the
    foundation tells donors, shown with the project on the public site once
    published.

    Exactly one target: a partner project (`project_id`, project_proposals) or
    a donation appeal (`fundraising_project_id`, fundraising_projects), never
    both, never neither; at most one report per target. The text is plain text
    with blank lines between paragraphs, never HTML. The key figures are
    optional, typed columns, so the site can hide what is empty or zero.
    """
    __tablename__ = "impact_reports"
    __table_args__ = (
        CheckConstraint(
            "(project_id IS NULL) <> (fundraising_project_id IS NULL)",
            name="ck_impact_reports_one_target",
        ),
        CheckConstraint("status IN ('draft', 'published')", name="ck_impact_reports_status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("project_proposals.id", ondelete="CASCADE"),
                        nullable=True, unique=True)
    fundraising_project_id = Column(Integer, ForeignKey("fundraising_projects.id", ondelete="CASCADE"),
                                    nullable=True, unique=True)

    title = Column(String(200), nullable=False)
    title_ar = Column(String(200), nullable=True)
    summary = Column(String(600), nullable=True)
    summary_ar = Column(String(600), nullable=True)
    body = Column(Text, nullable=True)
    body_ar = Column(Text, nullable=True)

    # Key figures, each optional. people_unit is one of impact_report_service.PEOPLE_UNITS.
    people_reached = Column(Integer, nullable=True)
    people_unit = Column(String(20), nullable=True)
    amount_spent_cents = Column(BigInteger, nullable=True)
    delivered_on = Column(Date, nullable=True)
    location = Column(String(200), nullable=True)

    # draft | published. Only published reports leave the admin.
    status = Column(String(20), nullable=False, default="draft")
    published_at = Column(DateTime, nullable=True)

    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
