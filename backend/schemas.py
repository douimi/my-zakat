from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import datetime

# User schemas
class UserRegister(BaseModel):
    email: EmailStr
    password: str
    name: Optional[str] = None

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: int
    email: str
    name: Optional[str]
    is_active: bool
    is_admin: bool
    role: str = "user"
    email_verified: bool
    created_at: datetime

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str

class PasswordChange(BaseModel):
    current_password: str
    new_password: str

class ResendVerificationRequest(BaseModel):
    email: EmailStr

# Admin user-management schemas
class AdminUserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    name: Optional[str] = None
    # 'admin' | 'manager' | 'field_staff' | 'user'. If omitted, falls back to is_admin for legacy callers.
    role: Optional[str] = None
    is_admin: bool = False
    is_active: bool = True

class AdminUserUpdate(BaseModel):
    email: Optional[EmailStr] = None
    name: Optional[str] = None
    role: Optional[str] = None

class AdminPasswordReset(BaseModel):
    new_password: str = Field(min_length=8)

# Contact schemas
class ContactCreate(BaseModel):
    name: str
    email: EmailStr
    message: str

class ContactResponse(BaseModel):
    id: int
    name: str
    email: str
    message: str
    submitted_at: datetime
    resolved: bool
    
    class Config:
        from_attributes = True

class ContactReply(BaseModel):
    message: str

# Story schemas
class StoryCreate(BaseModel):
    title: str
    summary: str
    content: str
    image_filename: Optional[str] = None
    video_filename: Optional[str] = None
    is_active: bool = True
    is_featured: bool = False

class StoryResponse(BaseModel):
    id: int
    title: str
    summary: str
    content: str
    image_filename: Optional[str]
    video_filename: Optional[str]
    is_active: bool
    is_featured: bool
    is_pending_approval: bool = False
    created_by_user_id: Optional[int] = None
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# Testimonial schemas
class TestimonialCreate(BaseModel):
    name: str
    country: Optional[str] = ""
    text: str
    rating: int = 5
    category: Optional[str] = "donor"
    is_approved: bool = False
    image: Optional[str] = None
    video_filename: Optional[str] = None

class TestimonialResponse(BaseModel):
    id: int
    name: str
    country: Optional[str]
    text: str
    rating: Optional[int]
    category: Optional[str]
    image: Optional[str]
    video_filename: Optional[str]
    is_approved: bool
    created_at: datetime
    
    class Config:
        from_attributes = True

# Event schemas
class EventCreate(BaseModel):
    title: str
    description: str
    date: str
    location: str
    image: Optional[str] = None

class EventResponse(BaseModel):
    id: int
    title: str
    description: str
    date: datetime
    location: str
    image: Optional[str]
    created_at: datetime
    
    class Config:
        from_attributes = True

# Volunteer schemas
class VolunteerCreate(BaseModel):
    name: str
    email: EmailStr
    interest: str
    phone: Optional[str] = None  # Optional field, not stored in model
    message: Optional[str] = None  # Optional field, not stored in model

class VolunteerResponse(BaseModel):
    id: int
    name: str
    email: str
    interest: str
    submitted_at: datetime
    
    class Config:
        from_attributes = True

# Setting schemas
class SettingCreate(BaseModel):
    key: str
    value: str
    description: Optional[str] = None

class SettingUpdate(BaseModel):
    value: Optional[str] = None
    description: Optional[str] = None

class SettingResponse(BaseModel):
    id: int
    key: str
    value: str
    description: Optional[str]
    updated_at: datetime
    
    class Config:
        from_attributes = True

# Slideshow schemas
class SlideshowSlideCreate(BaseModel):
    title: str
    description: Optional[str] = None
    image_filename: Optional[str] = None
    image_url: Optional[str] = None
    cta_text: Optional[str] = None
    cta_url: Optional[str] = None
    title_ar: Optional[str] = None
    description_ar: Optional[str] = None
    cta_text_ar: Optional[str] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True

class SlideshowSlideUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    image_filename: Optional[str] = None
    image_url: Optional[str] = None
    cta_text: Optional[str] = None
    cta_url: Optional[str] = None
    title_ar: Optional[str] = None
    description_ar: Optional[str] = None
    cta_text_ar: Optional[str] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None

class SlideshowSlideResponse(BaseModel):
    id: int
    title: str
    description: Optional[str]
    image_filename: Optional[str]
    image_url: Optional[str]
    cta_text: Optional[str]
    cta_url: Optional[str]
    title_ar: Optional[str] = None
    description_ar: Optional[str] = None
    cta_text_ar: Optional[str] = None
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    display_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

# Urgent Need schemas
class UrgentNeedCreate(BaseModel):
    title: str
    slug: str
    short_description: Optional[str] = None
    html_content: Optional[str] = None
    css_content: Optional[str] = None
    js_content: Optional[str] = None
    image_url: Optional[str] = None
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True

class UrgentNeedUpdate(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = None
    short_description: Optional[str] = None
    html_content: Optional[str] = None
    css_content: Optional[str] = None
    js_content: Optional[str] = None
    image_url: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None

class UrgentNeedResponse(BaseModel):
    id: int
    title: str
    slug: str
    short_description: Optional[str]
    html_content: Optional[str]
    css_content: Optional[str]
    js_content: Optional[str]
    image_url: Optional[str]
    display_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Campaign schemas (homepage popup campaigns)
class CampaignCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = None
    image_url: Optional[str] = None
    amount: float = Field(default=0, ge=0)
    cta_text: str = Field(default="Donate Now", max_length=100)
    redirect_url: Optional[str] = None
    is_active: bool = False

class CampaignUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    description: Optional[str] = None
    image_url: Optional[str] = None
    amount: Optional[float] = Field(default=None, ge=0)
    cta_text: Optional[str] = Field(default=None, max_length=100)
    redirect_url: Optional[str] = None
    is_active: Optional[bool] = None

class CampaignResponse(BaseModel):
    id: int
    title: str
    description: Optional[str]
    image_url: Optional[str]
    amount: float
    cta_text: str
    redirect_url: Optional[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

# Donation schemas
class DonationCreate(BaseModel):
    name: str
    email: EmailStr
    amount: float
    frequency: str

class DonationUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    amount: Optional[float] = Field(default=None, gt=0)
    frequency: Optional[str] = None
    payment_method: Optional[str] = None
    notes: Optional[str] = None
    donated_at: Optional[datetime] = None
    # null unlinks the donation from its project.
    fundraising_project_id: Optional[int] = None

class DonationResponse(BaseModel):
    id: int
    name: str
    email: str
    amount: float
    frequency: str
    stripe_session_id: Optional[str]
    certificate_filename: Optional[str]
    donated_at: datetime
    payment_method: Optional[str] = None
    proof_filename: Optional[str] = None
    notes: Optional[str] = None
    fundraising_project_id: Optional[int] = None
    # Why a Stripe payment did not go through, and the help email (migration 43).
    failure_code: Optional[str] = None
    failure_detail: Optional[str] = None
    failure_explanation: Optional[str] = None
    followup_status: Optional[str] = None
    followup_due_at: Optional[datetime] = None
    followup_sent_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class PaymentCreate(BaseModel):
    amount: float
    name: str
    email: EmailStr
    purpose: Optional[str] = None
    frequency: str
    # The project the donor chose on the Donate page; None = where most needed.
    fundraising_project_id: Optional[int] = None
    # Marketing attribution (P3b) — forwarded from the Donate page URL into
    # Stripe Checkout's metadata, then back onto the Donation row in the webhook.
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_content: Optional[str] = None

class PaymentSession(BaseModel):
    id: str

class ZakatCalculation(BaseModel):
    """All amounts in USD; weights in grams. All fields must be >= 0."""
    liabilities: float = Field(default=0, ge=0)
    cash: float = Field(default=0, ge=0)
    receivables: float = Field(default=0, ge=0)
    stocks: float = Field(default=0, ge=0)
    retirement: float = Field(default=0, ge=0)
    gold_weight: float = Field(default=0, ge=0)
    gold_price_per_gram: float = Field(default=0, ge=0)
    silver_weight: float = Field(default=0, ge=0)
    silver_price_per_gram: float = Field(default=0, ge=0)
    business_goods: float = Field(default=0, ge=0)
    agriculture_value: float = Field(default=0, ge=0)
    investment_property: float = Field(default=0, ge=0)
    other_valuables: float = Field(default=0, ge=0)
    livestock: float = Field(default=0, ge=0)
    other_assets: float = Field(default=0, ge=0)

class ZakatResult(BaseModel):
    wealth: float
    gold: float
    silver: float
    business_goods: float
    agriculture: float
    total: float
    # Nisab status
    total_assets: float = 0          # sum of all zakatable assets in USD
    net_zakatable: float = 0          # total_assets - liabilities
    # Both are null when no gold price could be vouched for: there is then no
    # threshold to publish and no verdict to reach, and the caller shows the
    # method instead. A fabricated threshold carrying an air of authority is
    # worse than none, so these are deliberately nullable rather than zeroed.
    nisab_threshold: Optional[float] = None   # current Nisab in USD (gold-based)
    meets_nisab: Optional[bool] = None        # whether net_zakatable >= nisab_threshold

class SubscriptionCreate(BaseModel):
    name: str
    email: EmailStr
    amount: float
    purpose: Optional[str] = None
    interval: str
    payment_day: int
    payment_month: Optional[int] = None
    fundraising_project_id: Optional[int] = None
    # Marketing attribution (P3b)
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_content: Optional[str] = None


class SmsOptInRequest(BaseModel):
    """Public SMS Subscription form payload (TCPA / 10DLC compliant).

    Per TCR rules the checkbox is optional: the form must submit whether or
    not the user ticks it. When consent is False the backend accepts the
    submission but does not create any subscription — the user provided
    contact info but did not opt in.
    """
    name: str = Field(min_length=2, max_length=100)
    phone: str = Field(min_length=7, max_length=30)
    email: Optional[EmailStr] = None
    consent: bool = Field(description="True when the user ticked the SMS consent box")
    agreed_to_text: str = Field(
        min_length=10,
        max_length=2000,
        description="Exact disclosure text shown next to the checkbox. Recorded only when consent is True.",
    )


class SmsOptInResponse(BaseModel):
    success: bool
    message: str
    masked_phone: str

class SubscriptionSession(BaseModel):
    id: str

class SubscriptionResponse(BaseModel):
    id: int
    name: str
    email: str
    amount: float
    frequency: str
    stripe_subscription_id: str
    stripe_customer_id: str
    stripe_session_id: Optional[str]
    status: str
    created_at: datetime
    updated_at: datetime
    next_payment_date: Optional[datetime]
    
    class Config:
        from_attributes = True

# Gallery Item schemas
class GalleryItemCreate(BaseModel):
    media_filename: str
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True

class GalleryItemUpdate(BaseModel):
    media_filename: Optional[str] = None
    thumbnail_url: Optional[str] = None  # Admin-set custom thumbnail URL (for videos)
    display_order: Optional[int] = None
    is_active: Optional[bool] = None

class GalleryItemResponse(BaseModel):
    id: int
    media_filename: str
    thumbnail_url: Optional[str] = None  # Thumbnail URL for videos
    display_order: int
    is_active: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    
    class Config:
        from_attributes = True

# Program Category schemas
class ProgramCategoryCreate(BaseModel):
    name: str
    slug: str
    title: str
    description: Optional[str] = None
    short_description: Optional[str] = None
    image_url: Optional[str] = None
    video_filename: Optional[str] = None
    impact_text: Optional[str] = None
    html_content: Optional[str] = None
    css_content: Optional[str] = None
    js_content: Optional[str] = None
    category_slideshow_id: Optional[int] = None
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True

class ProgramCategoryUpdate(BaseModel):
    name: Optional[str] = None
    slug: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    short_description: Optional[str] = None
    image_url: Optional[str] = None
    video_filename: Optional[str] = None
    impact_text: Optional[str] = None
    html_content: Optional[str] = None
    css_content: Optional[str] = None
    js_content: Optional[str] = None
    category_slideshow_id: Optional[int] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None

class ProgramCategoryResponse(BaseModel):
    id: int
    name: str
    slug: str
    title: str
    description: Optional[str]
    short_description: Optional[str]
    image_url: Optional[str]
    video_filename: Optional[str]
    impact_text: Optional[str]
    html_content: Optional[str]
    css_content: Optional[str]
    js_content: Optional[str]
    category_slideshow_id: Optional[int]
    display_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

# Program schemas
class ProgramCreate(BaseModel):
    category_id: int
    title: str
    slug: str
    description: Optional[str] = None
    short_description: Optional[str] = None
    image_url: Optional[str] = None
    video_filename: Optional[str] = None
    html_content: Optional[str] = None
    css_content: Optional[str] = None
    js_content: Optional[str] = None
    impact_text: Optional[str] = None
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True

class ProgramUpdate(BaseModel):
    category_id: Optional[int] = None
    title: Optional[str] = None
    slug: Optional[str] = None
    description: Optional[str] = None
    short_description: Optional[str] = None
    image_url: Optional[str] = None
    video_filename: Optional[str] = None
    html_content: Optional[str] = None
    css_content: Optional[str] = None
    js_content: Optional[str] = None
    impact_text: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None

class ProgramResponse(BaseModel):
    id: int
    category_id: int
    title: str
    slug: Optional[str]  # Made optional to handle existing NULL values
    description: Optional[str]
    short_description: Optional[str]
    image_url: Optional[str]
    video_filename: Optional[str]
    html_content: Optional[str]
    css_content: Optional[str]
    js_content: Optional[str]
    impact_text: Optional[str]
    display_order: int
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True
