from fastapi import APIRouter, Depends, HTTPException, status, Request, File, Form, UploadFile
from http_headers import content_disposition
from fastapi.responses import JSONResponse, Response, StreamingResponse
from io import BytesIO
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List, Optional
import stripe
import logging
import os
from datetime import datetime, timedelta
from calendar import monthrange
from dotenv import load_dotenv

from database import get_db
from models import Donation, DonationSubscription
from schemas import DonationCreate, DonationUpdate, DonationResponse, PaymentCreate, PaymentSession, ZakatCalculation, ZakatResult, SubscriptionCreate, SubscriptionSession
from auth_utils import get_current_admin
from pdf_service import generate_donation_certificate, generate_donation_certificate_to_bytes
from email_service import send_donation_certificate_email
from logging_config import get_logger, mask_email
# The money path's log lines are an interface: the Donations dashboard and
# scripts/logs.sh match on these event names, so they live in one module rather
# than being spelled out as prose at each call site.
import log_events as ev
import donation_followups as followups
from s3_service import upload_file, download_file, generate_object_key, file_exists
# One definition of the nisab mass for the whole codebase: the figure this
# calculation compares against is the same object the /api/nisab snapshot and
# the /nisab page publish, so the two can never drift apart.
import nisab_service
from nisab_service import DEFAULT_GOLD_GRAMS

load_dotenv()

# Track processed webhook event IDs to prevent duplicate processing from Stripe retries.
# In production with multiple workers, consider using Redis or a DB table instead.
_processed_events: set = set()
_MAX_PROCESSED_EVENTS = 5000  # Cap memory usage

logger = get_logger(__name__)

# Configure Stripe API key
stripe_secret_key = os.getenv("STRIPE_SECRET_KEY")
if stripe_secret_key and stripe_secret_key.startswith(('sk_test_', 'sk_live_')):
    stripe.api_key = stripe_secret_key

UTM_FIELDS = ("utm_source", "utm_medium", "utm_campaign", "utm_content")
router = APIRouter()


def _project_from_metadata(metadata) -> Optional[int]:
    """The fundraising project a Stripe object was created for, if any."""
    try:
        value = (metadata or {}).get("fundraising_project_id")
        return int(value) if value else None
    except (TypeError, ValueError):
        return None


def generate_certificate(donation: Donation, db: Session) -> str:
    """
    Generate PDF certificate for a donation (without sending email)
    
    Args:
        donation: Donation object
        db: Database session
        
    Returns:
        Path to the generated PDF file
    """
    try:
        # Ensure donated_at is set
        if not donation.donated_at:
            donation.donated_at = datetime.utcnow()
        
        # Create certificates directory if it doesn't exist
        certificates_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "certificates")
        os.makedirs(certificates_dir, exist_ok=True)
        
        # Generate unique filename
        timestamp = donation.donated_at.strftime("%Y%m%d_%H%M%S")
        safe_name = "".join(c if c.isalnum() or c in (' ', '-', '_') else '_' for c in donation.name)
        safe_name = safe_name.replace(' ', '_')[:50]  # Limit length
        filename = f"certificate_{donation.id}_{safe_name}_{timestamp}.pdf"
        filepath = os.path.join(certificates_dir, filename)
        
        # Generate PDF receipt
        generate_donation_certificate(
            donor_name=donation.name,
            amount=donation.amount,
            donation_date=donation.donated_at,
            output_path=filepath,
            donation_id=donation.id,
        )
        
        # Update donation record with certificate filename
        donation.certificate_filename = filename
        db.commit()
        
        logger.event(
            ev.DONATION_CERTIFICATE_EMAILED, "receipt PDF written to disk",
            level=logging.DEBUG, donation_id=donation.id, filename=filename,
        )

        return filepath

    except Exception as e:
        # Log but don't fail the donation: the money is already safe.
        logger.event(
            ev.DONATION_CERTIFICATE_FAILED, "could not build the receipt PDF",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_PDF_FAILED, donation_id=donation.id,
        )
        raise


def email_certificate(donation: Donation) -> bool:
    """
    Send certificate via email for a donation (generated on-the-fly)
    
    Args:
        donation: Donation object
        
    Returns:
        True if email sent successfully, False otherwise
    """
    try:
        # Ensure donated_at is set
        if not donation.donated_at:
            donation.donated_at = datetime.utcnow()

        # Generate PDF receipt on-the-fly (no file storage)
        pdf_bytes = generate_donation_certificate_to_bytes(
            donor_name=donation.name,
            amount=donation.amount,
            donation_date=donation.donated_at,
            donation_id=donation.id,
        )

        # Create temporary file for email attachment
        import tempfile
        certificates_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "certificates")
        os.makedirs(certificates_dir, exist_ok=True)

        with tempfile.NamedTemporaryFile(
            mode='wb',
            suffix='.pdf',
            dir=certificates_dir,
            delete=False
        ) as temp_file:
            temp_file.write(pdf_bytes)
            temp_path = temp_file.name

        try:
            # Send email with PDF attachment
            success = send_donation_certificate_email(
                email=donation.email,
                name=donation.name,
                amount=donation.amount,
                pdf_path=temp_path,
                donation_date=donation.donated_at,
            )
            
            if not success:
                # The caller turns this into donation.certificate_failed; a
                # second event here would double-count the same failure.
                logger.event(
                    ev.DONATION_CERTIFICATE_FAILED, "the mail transport refused the receipt",
                    level=logging.WARNING, outcome=ev.OUTCOME_FAILURE,
                    reason=ev.REASON_EMAIL_SEND_FAILED,
                    donation_id=donation.id, email=mask_email(donation.email),
                )
            
            return success
        finally:
            # Clean up temporary file
            try:
                if os.path.exists(temp_path):
                    os.remove(temp_path)
            except Exception as cleanup_error:
                logger.warning("Failed to delete temporary certificate file: %s", str(cleanup_error))
        
    except Exception as e:
        logger.event(
            ev.DONATION_CERTIFICATE_FAILED, "building or sending the receipt raised",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_UNEXPECTED,
            donation_id=donation.id, email=mask_email(donation.email),
        )
        return False


@router.post("/", response_model=DonationResponse)
async def create_donation(donation: DonationCreate, db: Session = Depends(get_db)):
    db_donation = Donation(**donation.dict())
    db.add(db_donation)
    db.commit()
    db.refresh(db_donation)
    return db_donation


@router.get("/", response_model=List[DonationResponse])
async def get_donations(
    skip: int = 0,
    limit: int = 100000,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin)
):
    donations = db.query(Donation).offset(skip).limit(limit).all()
    return donations


@router.put("/{donation_id}", response_model=DonationResponse)
async def update_donation(
    donation_id: int,
    payload: DonationUpdate,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: edit a donation's details."""
    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")

    data = payload.dict(exclude_unset=True)

    if "amount" in data and (data["amount"] is None or data["amount"] <= 0):
        raise HTTPException(status_code=400, detail="Amount must be greater than zero")

    if data.get("fundraising_project_id") is not None:
        from models import FundraisingProject
        if not db.query(FundraisingProject.id).filter(
                FundraisingProject.id == data["fundraising_project_id"]).first():
            raise HTTPException(status_code=400, detail="Unknown project")

    # Normalize payment method alias (Cheque -> Check)
    if "payment_method" in data and data["payment_method"]:
        data["payment_method"] = PAYMENT_METHOD_ALIASES.get(
            data["payment_method"], data["payment_method"]
        )

    for field, value in data.items():
        setattr(donation, field, value)

    db.commit()
    db.refresh(donation)

    logger.event(
        ev.DONATION_UPDATED, "an admin edited a donation record",
        donation_id=donation_id, actor=mask_email(current_admin.email),
    )
    return donation


@router.delete("/{donation_id}")
async def delete_donation(
    donation_id: int,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: permanently delete a donation. Also removes its S3 proof if any."""
    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")

    # Best-effort cleanup of the proof file in S3 (don't fail the delete if it errors)
    if donation.proof_filename:
        try:
            from s3_service import delete_file
            delete_file(donation.proof_filename, cleanup_db=False)
        except Exception as e:
            logger.warning("Could not delete proof file for donation %s: %s", donation_id, e)

    db.delete(donation)
    db.commit()

    logger.event(
        ev.DONATION_DELETED, "an admin deleted a donation record",
        level=logging.WARNING, donation_id=donation_id,
        email=mask_email(donation.email), actor=mask_email(current_admin.email),
    )
    return {"message": "Donation deleted successfully"}


# Allowed payment methods for manual donations
# "Cheque" is accepted for backward compatibility but normalized to "Check"
ALLOWED_PAYMENT_METHODS = {"Cash", "Check", "Cheque", "Credit Card", "Other"}
PAYMENT_METHOD_ALIASES = {"Cheque": "Check"}

# Allowed proof file types (images + PDF)
ALLOWED_PROOF_MIME_PREFIXES = ("image/", "application/pdf")
MAX_PROOF_SIZE = 10 * 1024 * 1024  # 10 MB


@router.post("/manual", response_model=DonationResponse, status_code=status.HTTP_201_CREATED)
async def create_manual_donation(
    name: str = Form(...),
    email: str = Form(...),
    amount: float = Form(...),
    payment_method: str = Form(...),
    notes: Optional[str] = Form(None),
    donated_at: Optional[str] = Form(None),  # ISO date string, optional
    fundraising_project_id: Optional[int] = Form(None),
    proof: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: manually record a donation (cash, check, credit card, other).

    The donation is tagged with frequency='Manual' so it stands out in the
    list, plus a `payment_method` column with the specific channel. An
    optional proof file (image/PDF, max 10 MB) is uploaded to S3.
    """
    # Validate inputs
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero")
    if payment_method not in ALLOWED_PAYMENT_METHODS:
        valid = sorted(m for m in ALLOWED_PAYMENT_METHODS if m not in PAYMENT_METHOD_ALIASES)
        raise HTTPException(
            status_code=400,
            detail=f"Payment method must be one of: {', '.join(valid)}",
        )
    # Normalize aliases (e.g. "Cheque" -> "Check") so the DB stays consistent
    payment_method = PAYMENT_METHOD_ALIASES.get(payment_method, payment_method)
    if not name.strip():
        raise HTTPException(status_code=400, detail="Donor name is required")
    if fundraising_project_id is not None:
        from models import FundraisingProject
        # Staff may record cash for a project that has since closed, so only
        # existence is checked here, not whether it is still open.
        if not db.query(FundraisingProject.id).filter(FundraisingProject.id == fundraising_project_id).first():
            raise HTTPException(status_code=400, detail="Unknown project")

    # Parse the donation date (defaults to now if omitted/invalid)
    donation_date = datetime.utcnow()
    if donated_at:
        try:
            # Accept both "YYYY-MM-DD" and full ISO strings
            donation_date = datetime.fromisoformat(donated_at.replace("Z", "+00:00"))
            # Strip timezone info — DB column is naive UTC
            if donation_date.tzinfo is not None:
                donation_date = donation_date.replace(tzinfo=None)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid donated_at format (use ISO 8601)")

    # Handle optional proof file upload
    proof_filename = None
    if proof is not None and proof.filename:
        if not any(proof.content_type.startswith(p) for p in ALLOWED_PROOF_MIME_PREFIXES):
            raise HTTPException(
                status_code=400,
                detail="Proof must be an image or a PDF",
            )
        content = await proof.read()
        if len(content) > MAX_PROOF_SIZE:
            raise HTTPException(
                status_code=400,
                detail=f"Proof file is too large (max {MAX_PROOF_SIZE // (1024 * 1024)} MB)",
            )

        timestamp = donation_date.strftime("%Y%m%d_%H%M%S")
        safe_name = "".join(c if c.isalnum() else "_" for c in name)[:30]
        ext = os.path.splitext(proof.filename)[1].lower() or ""
        object_key = f"manual_proofs/manual_{timestamp}_{safe_name}{ext}"
        try:
            upload_file(
                file_content=content,
                object_key=object_key,
                content_type=proof.content_type,
                metadata={"type": "manual_donation_proof", "donor_email": email},
            )
            proof_filename = object_key
        except Exception as e:
            logger.event(
                ev.DONATION_RECORDED_MANUALLY, "could not upload the proof for a manual donation",
                level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                reason=ev.REASON_UNEXPECTED, amount=amount,
                email=mask_email(email), actor=mask_email(current_admin.email),
            )
            raise HTTPException(status_code=500, detail="Failed to upload proof file")

    donation = Donation(
        name=name.strip(),
        email=email.strip(),
        amount=amount,
        frequency="Manual",
        payment_method=payment_method,
        proof_filename=proof_filename,
        notes=notes.strip() if notes else None,
        donated_at=donation_date,
        fundraising_project_id=fundraising_project_id,
        certificate_filename="available",  # Allow certificate generation
    )
    db.add(donation)
    db.commit()
    db.refresh(donation)

    logger.event(
        ev.DONATION_RECORDED_MANUALLY, "an admin recorded a donation taken outside Stripe",
        outcome=ev.OUTCOME_SUCCESS,
        donation_id=donation.id, amount=amount, currency="usd",
        payment_method=payment_method, email=mask_email(email),
        actor=mask_email(current_admin.email),
    )

    return donation


@router.get("/{donation_id}/proof")
async def get_donation_proof(
    donation_id: int,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: stream a manual donation's proof file from S3."""
    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")
    if not donation.proof_filename:
        raise HTTPException(status_code=404, detail="No proof file attached to this donation")

    if not file_exists(donation.proof_filename):
        raise HTTPException(status_code=404, detail="Proof file is no longer available in storage")

    content = download_file(donation.proof_filename)
    if content is None:
        raise HTTPException(status_code=500, detail="Failed to retrieve proof file")

    # Infer content type from extension
    ext = os.path.splitext(donation.proof_filename)[1].lower()
    content_type_map = {
        ".pdf": "application/pdf",
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
        ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp",
    }
    content_type = content_type_map.get(ext, "application/octet-stream")

    return Response(
        content=content,
        media_type=content_type,
        headers={
            "Content-Disposition": f'inline; filename="proof_{donation_id}{ext}"',
            "Cache-Control": "private, max-age=300",
        },
    )


def _is_eligible_for_receipt(donation: Donation) -> bool:
    """A receipt is only meaningful for successfully received donations."""
    f = (donation.frequency or "").lower()
    if f.startswith(("failed", "abandoned", "pending")):
        return False
    if not donation.amount or donation.amount <= 0:
        return False
    return True


@router.get("/{donation_id}/receipt")
async def admin_download_receipt(
    donation_id: int,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: download the PDF receipt for any donation."""
    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")

    if not _is_eligible_for_receipt(donation):
        raise HTTPException(
            status_code=400,
            detail="Receipts are only available for successfully completed donations",
        )

    # Make sure donated_at is set
    if not donation.donated_at:
        donation.donated_at = datetime.utcnow()
        db.commit()

    try:
        pdf_bytes = generate_donation_certificate_to_bytes(
            donor_name=donation.name,
            amount=donation.amount,
            donation_date=donation.donated_at,
            donation_id=donation.id,
        )
    except Exception as e:
        logger.error("Failed to generate receipt for donation %s: %s", donation.id, e)
        raise HTTPException(status_code=500, detail="Failed to generate receipt")

    safe_name = (donation.name or "donor").replace(" ", "_")
    return StreamingResponse(
        BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={
            # A donor's name can be in any script; see http_headers.
            "Content-Disposition": content_disposition(
                f'ZDF_Donation_Receipt_{safe_name}_{donation.donated_at.strftime("%Y%m%d")}.pdf'
            )
        },
    )


@router.post("/{donation_id}/email-receipt")
async def admin_email_receipt(
    donation_id: int,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: send the donation receipt to the donor's email."""
    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")

    if not _is_eligible_for_receipt(donation):
        raise HTTPException(
            status_code=400,
            detail="Receipts are only available for successfully completed donations",
        )

    if not donation.email or "@" not in donation.email:
        raise HTTPException(
            status_code=400,
            detail="This donation has no valid donor email on file",
        )

    if not donation.donated_at:
        donation.donated_at = datetime.utcnow()
        db.commit()

    try:
        success = email_certificate(donation)
    except Exception as e:
        logger.error("Failed to email receipt for donation %s: %s", donation.id, e)
        raise HTTPException(status_code=500, detail=f"Failed to send receipt: {e}")

    if not success:
        raise HTTPException(
            status_code=500,
            detail="Email delivery failed. Check backend logs for SMTP errors.",
        )

    logger.info(
        "Admin %s emailed receipt for donation %s to %s",
        current_admin.email, donation.id, donation.email,
    )
    return {"message": f"Receipt sent to {donation.email}"}


@router.get("/{donation_id}/stripe-timeline")
async def admin_stripe_timeline(
    donation_id: int,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: ask Stripe, step by step, what happened to this payment."""
    from donation_timeline import TimelineUnavailable, detail_from_timeline, stripe_timeline

    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")
    try:
        timeline = stripe_timeline(donation)
    except TimelineUnavailable as e:
        raise HTTPException(status_code=422, detail=str(e))

    # Keep what we learned, so the list shows the real reason from now on.
    if not donation.failure_detail and followups.is_unsuccessful(donation.frequency):
        detail = detail_from_timeline(timeline)
        if detail:
            donation.failure_detail = detail
            db.commit()

    later = followups.completed_after(db, donation) if followups.is_unsuccessful(donation.frequency) else None
    if later is not None:
        timeline["steps"].append({
            "at": later.donated_at.isoformat() + "Z", "tone": "success",
            "label": "The same donor completed a donation of ${:,.2f} (#{})".format(later.amount, later.id),
        })
    timeline["failure_explanation"] = donation.failure_explanation
    timeline["failure_detail"] = donation.failure_detail
    return timeline


@router.post("/{donation_id}/send-followup", response_model=DonationResponse)
async def admin_send_followup(
    donation_id: int,
    force: bool = False,
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin),
):
    """Admin-only: send the donor the "may we help you complete your gift?" email now.

    Refuses with 409 when the donor has completed a donation since, unless
    `force` is set: staff are asked to confirm rather than prevented.
    """
    donation = db.query(Donation).filter(Donation.id == donation_id).first()
    if not donation:
        raise HTTPException(status_code=404, detail="Donation not found")
    if not force:
        later = followups.completed_after(db, donation)
        if later is not None:
            raise HTTPException(status_code=409, detail=(
                "{} already completed a donation of ${:,.2f} on {} after this one. Send the email anyway?".format(
                    donation.name or donation.email, later.amount, later.donated_at.strftime("%B %d, %Y"))))
    try:
        followups.send_now(db, donation)
    except followups.NotSendable as e:
        raise HTTPException(status_code=400, detail=str(e))
    db.refresh(donation)
    return donation


@router.get("/stats")
async def get_donation_stats(db: Session = Depends(get_db)):
    from models import Setting
    
    # Only count confirmed payments (exclude Failed, Abandoned, Pending)
    confirmed_filter = ~Donation.frequency.like('Failed%') & \
                       ~Donation.frequency.like('Abandoned%') & \
                       ~Donation.frequency.like('Pending%')
    total_donations = db.query(func.sum(Donation.amount)).filter(confirmed_filter).scalar() or 0
    total_donors = db.query(Donation.email).filter(confirmed_filter).distinct().count()
    recent_donations = db.query(Donation).filter(confirmed_filter).order_by(Donation.donated_at.desc()).limit(5).all()
    
    # Get impact stats from settings
    settings = db.query(Setting).filter(Setting.key.in_([
        'meals_provided',
        'families_supported', 
        'orphans_cared_for',
        'total_raised'
    ])).all()
    
    settings_dict = {s.key: s.value for s in settings}
    
    return {
        "total_donations": total_donations,
        "total_donors": total_donors,
        # Public endpoint: never return emails, Stripe session ids, notes or
        # file names. Only a masked name, the amount and the date.
        "recent_donations": [
            {
                "name": _mask_donor_name(d.name),
                "amount": d.amount,
                "donated_at": d.donated_at,
            }
            for d in recent_donations
        ],
        "total_raised": float(settings_dict.get('total_raised', '0')),
        "impact": {
            "meals": int(settings_dict.get('meals_provided', '0')),
            "families": int(settings_dict.get('families_supported', '0')),
            "orphans": int(settings_dict.get('orphans_cared_for', '0'))
        }
    }


def _mask_donor_name(full_name: Optional[str]) -> str:
    """Return a privacy-safe display name: first name + last initial.

    "Sarah Mitchell"  -> "Sarah M."
    "Ahmed"           -> "Ahmed"
    "" / None         -> "Anonymous"
    """
    if not full_name or not full_name.strip():
        return "Anonymous"
    parts = full_name.strip().split()
    first = parts[0]
    if len(parts) == 1:
        return first
    last_initial = parts[-1][0].upper()
    return f"{first} {last_initial}."


@router.get("/recent-public")
async def get_recent_public_donations(limit: int = 5, db: Session = Depends(get_db)):
    """Public, privacy-safe list of top recent donations for the donate page.

    Returns only a masked donor name and amount — never email or full name.
    Sorted by amount (largest first). Excludes failed/abandoned/pending.
    """
    limit = max(1, min(limit, 10))
    confirmed_filter = (
        ~Donation.frequency.like('Failed%')
        & ~Donation.frequency.like('Abandoned%')
        & ~Donation.frequency.like('Pending%')
    )
    donations = (
        db.query(Donation)
        .filter(confirmed_filter, Donation.amount > 0)
        .order_by(Donation.amount.desc())
        .limit(limit)
        .all()
    )
    return [
        {"name": _mask_donor_name(d.name), "amount": d.amount}
        for d in donations
    ]


@router.post("/calculate-zakat", response_model=ZakatResult)
async def calculate_zakat(calculation: ZakatCalculation, db: Session = Depends(get_db)):
    """Calculate Zakat with Nisab threshold check and proper liability deduction.

    Methodology:
      1. Compute total zakatable assets (cash + gold + silver + business + ...).
      2. Subtract liabilities to get the net zakatable amount.
      3. Determine the Nisab threshold from the nisab mass and a gold price:
         the caller's price when they supplied one, otherwise the cached price
         from nisab_service — the same figure /api/nisab publishes.
      4. If net zakatable < Nisab → no Zakat due (return zeros + meets_nisab=False).
      5. Otherwise apply the standard 2.5% rate to wealth/gold/silver/business
         and 5% to agriculture (agriculture is per-harvest and not subject to
         the wealth Nisab check in classical jurisprudence — kept separate).

    There is no fallback price. This endpoint used to substitute $65/g when the
    caller sent none, which was harmless only while the form always sent a
    price of its own; once the form stopped inventing one, the fallback became
    the default path and the page printed a threshold roughly a third below the
    real one, undated and invented. When no price can be vouched for, the
    threshold and the verdict both come back as null and the caller shows the
    method instead. The zakatable total is still returned — it needs no price.

    Liabilities are deducted from the combined wealth pool (cash + investments
    + business + metals + other), prorated. This avoids the previous bug
    where debts only reduced the cash-bucket Zakat.
    """
    # 1. Compute USD values of each bucket
    gold_value = calculation.gold_weight * calculation.gold_price_per_gram
    silver_value = calculation.silver_weight * calculation.silver_price_per_gram

    wealth_bucket = (
        calculation.cash
        + calculation.receivables
        + calculation.stocks
        + calculation.retirement
        + calculation.investment_property
        + calculation.other_valuables
        + calculation.livestock
        + calculation.other_assets
    )
    business_bucket = calculation.business_goods
    agriculture_bucket = calculation.agriculture_value  # Treated separately (5%)

    # 2. Total zakatable assets (excluding agriculture which has its own rules)
    zakatable_for_nisab = wealth_bucket + gold_value + silver_value + business_bucket
    net_zakatable = max(zakatable_for_nisab - calculation.liabilities, 0)

    # 3. Nisab threshold — a mass of gold times a price. The mass comes from
    # the nisab snapshot, so the threshold applied here and the one published
    # on /nisab are one value and cannot drift. The price is the caller's when
    # they gave one; failing that, the cached price the site is willing to
    # vouch for. Failing that too, there is no threshold: we return none and
    # reach no verdict rather than multiply by a number we made up.
    try:
        snapshot = nisab_service.build_snapshot(db)
    except Exception:
        logger.exception("Zakat: could not read the nisab snapshot")
        snapshot = {}

    gold_grams = snapshot.get("gold_grams") or DEFAULT_GOLD_GRAMS
    gold_price = calculation.gold_price_per_gram
    if not gold_price or gold_price <= 0:
        gold_price = snapshot.get("gold_price_per_gram_usd")

    if gold_price and gold_price > 0:
        nisab_threshold = gold_grams * gold_price
        meets_nisab = net_zakatable >= nisab_threshold
    else:
        nisab_threshold = None
        meets_nisab = None

    # 4. If below Nisab — or if there is no Nisab to compare against — no
    # Zakat figure is asserted for the wealth pool.
    if not meets_nisab:
        wealth_zakat = 0.0
        gold_zakat = 0.0
        silver_zakat = 0.0
        business_zakat = 0.0
    else:
        # 5. Apply 2.5% on each net component (after liabilities prorated)
        if zakatable_for_nisab > 0:
            wealth_share = wealth_bucket / zakatable_for_nisab
            gold_share = gold_value / zakatable_for_nisab
            silver_share = silver_value / zakatable_for_nisab
            business_share = business_bucket / zakatable_for_nisab

            net_wealth = max(wealth_bucket - calculation.liabilities * wealth_share, 0)
            net_gold = max(gold_value - calculation.liabilities * gold_share, 0)
            net_silver = max(silver_value - calculation.liabilities * silver_share, 0)
            net_business = max(business_bucket - calculation.liabilities * business_share, 0)
        else:
            net_wealth = net_gold = net_silver = net_business = 0.0

        wealth_zakat = round(net_wealth * 0.025, 2)
        gold_zakat = round(net_gold * 0.025, 2)
        silver_zakat = round(net_silver * 0.025, 2)
        business_zakat = round(net_business * 0.025, 2)

    # Agriculture Zakat is per-harvest, not bound by annual Nisab on wealth.
    # 5% applies (matches classical scholarly opinion for irrigated land;
    # 10% for naturally rain-watered land — we use 5% as the conservative default).
    agriculture_zakat = round(agriculture_bucket * 0.05, 2)

    total_zakat = round(
        wealth_zakat + gold_zakat + silver_zakat + business_zakat + agriculture_zakat,
        2,
    )
    total_assets = round(zakatable_for_nisab + agriculture_bucket, 2)

    return ZakatResult(
        wealth=wealth_zakat,
        gold=gold_zakat,
        silver=silver_zakat,
        business_goods=business_zakat,
        agriculture=agriculture_zakat,
        total=total_zakat,
        total_assets=total_assets,
        net_zakatable=round(net_zakatable, 2),
        nisab_threshold=None if nisab_threshold is None else round(nisab_threshold, 2),
        meets_nisab=meets_nisab,
    )


@router.post("/create-payment-session", response_model=PaymentSession)
async def create_payment_session(payment: PaymentCreate, db: Session = Depends(get_db)):
    # Validate amount
    if not payment.amount or payment.amount < 1:
        logger.event(
            ev.DONATION_SESSION_FAILED, "rejected a donation with an invalid amount",
            level=logging.WARNING, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_INVALID_AMOUNT,
            amount=payment.amount, email=mask_email(payment.email),
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid amount"
        )

    # Check if Stripe is configured
    if not stripe.api_key or not stripe_secret_key:
        logger.event(
            ev.DONATION_SESSION_FAILED, "Stripe API key is missing, so no donation can be taken",
            level=logging.ERROR, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_STRIPE_NOT_CONFIGURED,
            amount=payment.amount, email=mask_email(payment.email),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Payment processing is not configured. Please contact support."
        )
    
    try:
        # Get frontend URL from environment
        frontend_url = os.getenv("FRONTEND_URL", "https://myzakat.org")
        
        # A chosen project must still be open; the donor is told if it closed.
        from routers.fundraising_projects import open_project
        project = open_project(db, payment.fundraising_project_id)

        # Create Stripe checkout session
        purpose = payment.purpose or "General Donation"
        # Marketing attribution — forward any UTMs supplied by the donate page
        # into Stripe metadata so the webhook can persist them on the Donation row.
        stripe_metadata = {
            "purpose": purpose,
            "frequency": payment.frequency,
            "donor_name": payment.name,
            "donor_email": payment.email,
        }
        if project is not None:
            stripe_metadata["fundraising_project_id"] = str(project.id)
            stripe_metadata["fundraising_project"] = project.title[:100]
        for utm_field in ("utm_source", "utm_medium", "utm_campaign", "utm_content"):
            value = getattr(payment, utm_field, None)
            if value:
                stripe_metadata[utm_field] = str(value)[:100]

        checkout_session = stripe.checkout.Session.create(
            payment_method_types=["card"],
            line_items=[{
                "price_data": {
                    "currency": "usd",
                    "product_data": {
                        "name": f"{purpose} - {payment.frequency}" + (f" - {project.title}" if project else ""),
                        "description": f"Donation from {payment.name}",
                    },
                    "unit_amount": int(payment.amount * 100),  # Convert to cents
                },
                "quantity": 1,
            }],
            mode="payment",
            customer_email=payment.email,
            metadata=stripe_metadata,
            success_url=f"{frontend_url}/donation-success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{frontend_url}/donate",
        )
        
        # No pending record created. The webhook creates the donation
        # when Stripe confirms payment succeeded. If the webhook fails,
        # admins can recover missing donations via the "Sync Stripe" button.

        # Intent, not money: most sessions that never get paid were simply
        # abandoned. Pairing this with donation.succeeded on the same
        # stripe_session is what makes the funnel measurable.
        logger.event(
            ev.DONATION_SESSION_CREATED, "handed the donor a Stripe checkout session",
            amount=payment.amount, currency="usd", purpose=purpose,
            frequency=payment.frequency, email=mask_email(payment.email),
            stripe_session=checkout_session.id,
        )
        return PaymentSession(id=checkout_session.id)

    except HTTPException:
        raise
    # Both handlers fold the exception into the single event record via exc=,
    # instead of the three separate lines this used to emit (message, error
    # type, then a multi-line traceback that Loki received as unrelated
    # entries and scattered away from the failure it belonged to).
    except stripe.error.StripeError as e:
        logger.event(
            ev.DONATION_SESSION_FAILED, "Stripe refused to create the checkout session",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_STRIPE_ERROR,
            stripe_code=getattr(e, "code", None),
            amount=payment.amount, email=mask_email(payment.email),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Stripe error: {str(e)}"
        )
    except Exception as e:
        logger.event(
            ev.DONATION_SESSION_FAILED, "could not create the checkout session",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_UNEXPECTED,
            amount=payment.amount, email=mask_email(payment.email),
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Payment processing error: {str(e)}"
        )


def calculate_next_payment_date(payment_day: int, payment_month: Optional[int] = None, interval: str = "month") -> datetime:
    """Calculate the next payment date based on interval and payment day/month"""
    now = datetime.utcnow()
    
    if interval == "month":
        # For monthly payments, find next occurrence of payment_day
        year = now.year
        month = now.month
        
        # Ensure payment_day doesn't exceed days in month
        max_day = monthrange(year, month)[1]
        actual_day = min(payment_day, max_day)
        
        try:
            next_date = datetime(year, month, actual_day)
            if next_date <= now:
                # Move to next month
                if month == 12:
                    year += 1
                    month = 1
                else:
                    month += 1
                max_day = monthrange(year, month)[1]
                actual_day = min(payment_day, max_day)
                next_date = datetime(year, month, actual_day)
        except ValueError:
            # Handle edge case for invalid dates
            next_date = datetime(year, month, min(payment_day, 28))
            
        return next_date
        
    elif interval == "year":
        # For annual payments, find next occurrence of payment_month and payment_day
        if not payment_month:
            payment_month = 1
            
        year = now.year
        max_day = monthrange(year, payment_month)[1]
        actual_day = min(payment_day, max_day)
        
        try:
            next_date = datetime(year, payment_month, actual_day)
            if next_date <= now:
                year += 1
                max_day = monthrange(year, payment_month)[1]
                actual_day = min(payment_day, max_day)
                next_date = datetime(year, payment_month, actual_day)
        except ValueError:
            next_date = datetime(year, payment_month, min(payment_day, 28))
            
        return next_date
    
    return now + timedelta(days=30)  # fallback


@router.post("/create-subscription", response_model=SubscriptionSession)
async def create_subscription(subscription: SubscriptionCreate, db: Session = Depends(get_db)):
    # Validate input
    if not subscription.amount or subscription.amount < 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid amount"
        )
    
    if subscription.interval not in ["month", "year"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Interval must be 'month' or 'year'"
        )
    
    if subscription.payment_day < 1 or subscription.payment_day > 31:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Payment day must be between 1 and 31"
        )
    
    if subscription.interval == "year" and subscription.payment_month:
        if subscription.payment_month < 1 or subscription.payment_month > 12:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Payment month must be between 1 and 12"
            )
    
    # Check if Stripe is configured
    if not stripe.api_key or not stripe_secret_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Payment processing is not configured. Please contact support."
        )
    
    try:
        frontend_url = os.getenv("FRONTEND_URL", "https://myzakat.org")
        
        # A chosen project must still be open; the donor is told if it closed.
        from routers.fundraising_projects import open_project
        project = open_project(db, subscription.fundraising_project_id)
        project_meta = {"fundraising_project_id": str(project.id)} if project else {}

        # Create or retrieve customer
        customer = stripe.Customer.create(
            email=subscription.email,
            name=subscription.name,
            metadata={
                "purpose": subscription.purpose,
                "payment_day": str(subscription.payment_day),
                "payment_month": str(subscription.payment_month) if subscription.payment_month else "",
            }
        )
        
        # Create product first
        purpose = subscription.purpose or "General Donation"
        product = stripe.Product.create(
            name=f"{purpose} - {subscription.interval.title()}ly Donation",
            description=f"Recurring {purpose} donation from {subscription.name}",
            metadata={
                "purpose": purpose,
                "donor_name": subscription.name,
                "payment_day": str(subscription.payment_day),
                "payment_month": str(subscription.payment_month) if subscription.payment_month else "",
            }
        )
        
        # Create price for the subscription
        price = stripe.Price.create(
            unit_amount=int(subscription.amount * 100),  # Convert to cents
            currency="usd",
            recurring={
                "interval": subscription.interval,
                "interval_count": 1,
            },
            product=product.id,
            metadata={
                "purpose": purpose,
                "donor_name": subscription.name,
                "payment_day": str(subscription.payment_day),
                "payment_month": str(subscription.payment_month) if subscription.payment_month else "",
            }
        )
        
        # Create checkout session for subscription - charge immediately, set billing cycle after
        checkout_session = stripe.checkout.Session.create(
            payment_method_types=["card"],
            line_items=[{
                "price": price.id,
                "quantity": 1,
            }],
            mode="subscription",
            customer=customer.id,
            subscription_data={
                "metadata": {
                    "purpose": purpose,
                    "donor_name": subscription.name,
                    "payment_day": str(subscription.payment_day),
                    "payment_month": str(subscription.payment_month) if subscription.payment_month else "",
                    **project_meta,
                }
            },
            success_url=f"{frontend_url}/donation-success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{frontend_url}/donate",
            metadata={
                "type": "subscription",
                "purpose": purpose,
                "donor_name": subscription.name,
                "payment_day": str(subscription.payment_day),
                "payment_month": str(subscription.payment_month) if subscription.payment_month else "",
                **project_meta,
                # P3b marketing attribution
                **{f: str(getattr(subscription, f))[:100] for f in
                   ("utm_source", "utm_medium", "utm_campaign", "utm_content")
                   if getattr(subscription, f, None)},
            }
        )
        
        # No pending records created. The webhook creates both the subscription
        # and donation records when Stripe confirms the payment succeeded.
        # Abandoned checkouts never clutter the admin console.

        # The recurring counterpart of donation.session_created: intent only.
        # subscription.activated is what says money actually moved.
        logger.event(
            ev.SUBSCRIPTION_CREATED, "handed the donor a recurring checkout session",
            amount=subscription.amount, currency="usd", purpose=purpose,
            interval=subscription.interval, email=mask_email(subscription.email),
            stripe_session=checkout_session.id,
        )
        return SubscriptionSession(id=checkout_session.id)
        
    except HTTPException:
        raise
    except stripe.error.StripeError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Stripe error: {str(e)}"
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Subscription processing error: {str(e)}"
        )


@router.post("/cancel-subscription")
async def cancel_subscription(request: dict, db: Session = Depends(get_db), current_admin = Depends(get_current_admin)):
    """Cancel a subscription (admin only)"""
    if not stripe.api_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Payment processing is not configured."
        )
    
    subscription_id = request.get("subscription_id")
    if not subscription_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subscription ID is required"
        )
    
    try:
        # Cancel subscription in Stripe
        stripe.Subscription.cancel(subscription_id)
        
        # Update local database
        db_subscription = db.query(DonationSubscription).filter(
            DonationSubscription.stripe_subscription_id == subscription_id
        ).first()
        
        if db_subscription:
            db_subscription.status = "canceled"
            db_subscription.updated_at = datetime.utcnow()
            db.commit()

        logger.event(
            ev.SUBSCRIPTION_CANCELLED, "recurring donation cancelled",
            outcome=ev.OUTCOME_SUCCESS,
            stripe_subscription=subscription_id,
            email=mask_email(getattr(db_subscription, "email", None)),
        )
        return {"status": "success", "message": "Subscription canceled"}
        
    except stripe.error.StripeError as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to cancel subscription: {str(e)}"
        )


@router.get("/subscriptions", response_model=List[dict])
async def get_subscriptions(
    skip: int = 0, 
    limit: int = 100, 
    db: Session = Depends(get_db),
    current_admin = Depends(get_current_admin)
):
    """Get all donation subscriptions (admin only)"""
    subscriptions = db.query(DonationSubscription).offset(skip).limit(limit).all()
    
    return [{
        "id": sub.id,
        "stripe_subscription_id": sub.stripe_subscription_id,
        "name": sub.name,
        "email": sub.email,
        "amount": sub.amount,
        "purpose": sub.purpose,
        "interval": sub.interval,
        "payment_day": sub.payment_day,
        "payment_month": sub.payment_month,
        "status": sub.status,
        "created_at": sub.created_at,
        "next_payment_date": sub.next_payment_date,
    } for sub in subscriptions]


@router.post("/update-subscription-status")
async def update_subscription_status(db: Session = Depends(get_db)):
    """Update subscription status from Stripe"""
    if not stripe.api_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stripe not configured"
        )
    
    try:
        # Get all pending subscriptions
        pending_subs = db.query(DonationSubscription).filter(
            DonationSubscription.status == "pending"
        ).all()
        
        updated_count = 0
        for sub in pending_subs:
            if sub.stripe_subscription_id.startswith("pending_"):
                # Try to find the actual subscription ID
                session_id = sub.stripe_subscription_id.replace("pending_", "")
                try:
                    session = stripe.checkout.Session.retrieve(session_id)
                    if session.subscription:
                        stripe_sub = stripe.Subscription.retrieve(session.subscription)
                        sub.stripe_subscription_id = session.subscription
                        sub.status = stripe_sub.status
                        sub.updated_at = datetime.utcnow()
                        updated_count += 1
                except Exception as e:
                    logger.warning("Failed to update pending subscription %s: %s", sub.id, e)
                    continue
            else:
                # Update status from existing subscription ID
                try:
                    stripe_sub = stripe.Subscription.retrieve(sub.stripe_subscription_id)
                    if sub.status != stripe_sub.status:
                        sub.status = stripe_sub.status
                        sub.updated_at = datetime.utcnow()
                        updated_count += 1
                except Exception as e:
                    logger.warning("Failed to retrieve subscription %s: %s", sub.stripe_subscription_id, e)
                    continue
        
        db.commit()
        return {"status": "success", "updated": updated_count}
        
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Update failed: {str(e)}"
        )


@router.get("/sync-debug")
async def sync_debug_info(current_admin = Depends(get_current_admin)):
    """Debug info for Stripe sync (development only)"""
    environment = os.getenv("ENVIRONMENT", "development").lower()
    if environment == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Debug endpoint disabled in production"
        )
    
    return {
        "environment": environment,
        "stripe_configured": bool(stripe.api_key),
        "stripe_key_prefix": stripe.api_key[:7] + "..." if stripe.api_key else None,
        "stripe_secret_key_env": bool(os.getenv("STRIPE_SECRET_KEY"))
    }

@router.post("/sync-stripe-data")
async def sync_stripe_data(db: Session = Depends(get_db), current_admin = Depends(get_current_admin)):
    """Manually sync recent Stripe data (development helper)"""
    # Only allow in development/local environment
    environment = os.getenv("ENVIRONMENT", "development").lower()
    if environment == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Stripe sync is disabled in production"
        )
    
    if not stripe.api_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Stripe not configured"
        )
    
    try:
        # Get recent checkout sessions
        sessions = stripe.checkout.Session.list(limit=20)
        synced_count = 0
        
        for session in sessions.data:
            if session.payment_status == "paid":
                if session.mode == "payment":
                    # One-time payment
                    existing = db.query(Donation).filter(
                        Donation.email == session.customer_email,
                        Donation.amount == session.amount_total / 100.0
                    ).first()
                    
                    if not existing:
                        # Handle missing customer details gracefully
                        customer_name = "Unknown"
                        if session.customer_details and hasattr(session.customer_details, 'name'):
                            customer_name = session.customer_details.name or "Unknown"
                        
                        donation = Donation(
                            name=customer_name,
                            email=session.customer_email or "unknown@example.com",
                            amount=session.amount_total / 100.0,
                            frequency="One-Time (Synced)"
                        )
                        db.add(donation)
                        synced_count += 1
                        
                elif session.mode == "subscription" and session.subscription:
                    # Subscription
                    existing = db.query(DonationSubscription).filter(
                        DonationSubscription.stripe_subscription_id == session.subscription
                    ).first()
                    
                    if not existing:
                        try:
                            stripe_sub = stripe.Subscription.retrieve(session.subscription)
                            customer = stripe.Customer.retrieve(session.customer)
                            
                            # Handle missing customer data gracefully
                            customer_name = "Unknown"
                            customer_email = "unknown@example.com"
                            
                            if hasattr(customer, 'name') and customer.name:
                                customer_name = customer.name
                            if hasattr(customer, 'email') and customer.email:
                                customer_email = customer.email
                            
                            # Handle subscription data safely
                            amount = 0.0
                            interval = "month"
                            if stripe_sub.items and stripe_sub.items.data:
                                price = stripe_sub.items.data[0].price
                                if price.unit_amount:
                                    amount = price.unit_amount / 100.0
                                if price.recurring and price.recurring.interval:
                                    interval = price.recurring.interval
                            
                            subscription = DonationSubscription(
                                stripe_subscription_id=session.subscription,
                                stripe_customer_id=session.customer,
                                name=customer_name,
                                email=customer_email,
                                amount=amount,
                                purpose="General Donation (Synced)",
                                interval=interval,
                                payment_day=1,  # Default
                                status=stripe_sub.status,
                                next_payment_date=datetime.utcfromtimestamp(stripe_sub.current_period_end) if stripe_sub.current_period_end else None
                            )
                            db.add(subscription)
                            synced_count += 1
                        except Exception as sub_error:
                            # Log subscription sync error but continue with other sessions
                            logger.error("Error syncing subscription %s: %s", session.subscription, str(sub_error))
                            continue
        
        db.commit()
        return {"status": "success", "synced": synced_count}
        
    except Exception as e:
        db.rollback()
        # Log the full error for debugging
        import traceback
        logger.event(
            ev.WEBHOOK_FAILED, "the manual Stripe sync failed",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_STRIPE_ERROR,
        )
        
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Sync failed: {str(e)}"
        )



@router.get("/debug-subscriptions")
async def debug_subscriptions(db: Session = Depends(get_db), current_admin = Depends(get_current_admin)):
    """Debug endpoint to check subscription records (admin only, development only)"""
    environment = os.getenv("ENVIRONMENT", "development").lower()
    if environment == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Debug endpoint disabled in production"
        )

    subscriptions = db.query(DonationSubscription).all()
    return {
        "total_subscriptions": len(subscriptions),
        "subscriptions": [
            {
                "id": sub.id,
                "stripe_subscription_id": sub.stripe_subscription_id,
                "stripe_session_id": sub.stripe_session_id,
                "status": sub.status,
                "email": sub.email
            } for sub in subscriptions
        ]
    }


@router.post("/stripe-webhook")
async def stripe_webhook(request: Request, db: Session = Depends(get_db)):
    """Handle Stripe webhooks for payment confirmation.

    Idempotency: Each event ID is tracked so Stripe retries don't create
    duplicate records. For one-time payments, the pending donation (created
    at session time) is updated — never duplicated. For subscriptions,
    only invoice.payment_succeeded creates a donation record.
    """
    global _processed_events

    try:
        payload = await request.body()
        sig_header = request.headers.get("stripe-signature")
        webhook_secret = os.getenv("STRIPE_WEBHOOK_SECRET")

        # Every rejection below means Stripe knows about money we do not. They
        # are logged at ERROR with a stable reason so the Donations dashboard
        # can surface "donors paid but nothing was recorded" as its own signal,
        # which is otherwise the most expensive way for this system to fail.
        if not webhook_secret:
            logger.event(
                ev.WEBHOOK_REJECTED, "STRIPE_WEBHOOK_SECRET is unset, so no payment can be recorded",
                level=logging.ERROR, outcome=ev.OUTCOME_FAILURE,
                reason=ev.REASON_WEBHOOK_SECRET_MISSING,
            )
            return JSONResponse(status_code=500, content={"status": "webhook secret not configured"})

        # Verify webhook signature
        try:
            event = stripe.Webhook.construct_event(payload, sig_header, webhook_secret)
        except ValueError as e:
            logger.event(
                ev.WEBHOOK_REJECTED, "could not parse the webhook payload",
                level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                reason=ev.REASON_BAD_PAYLOAD,
            )
            return JSONResponse(status_code=400, content={"status": "invalid payload"})
        except stripe.error.SignatureVerificationError as e:
            logger.event(
                ev.WEBHOOK_REJECTED, "webhook signature did not verify",
                level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                reason=ev.REASON_BAD_SIGNATURE,
            )
            return JSONResponse(status_code=400, content={"status": "invalid signature"})

        event_id = event.get("id", "")
        event_type = event["type"]

        # ── Idempotency: skip already-processed events ──
        if event_id in _processed_events:
            # Stripe retries are routine, so this stays at INFO and out of the
            # Problems panel; it is only interesting as a volume signal.
            logger.event(
                ev.WEBHOOK_DUPLICATE, "ignored a Stripe retry we already handled",
                stripe_event=event_id, stripe_event_type=event_type,
            )
            return {"status": "already_processed"}

        _processed_events.add(event_id)
        if len(_processed_events) > _MAX_PROCESSED_EVENTS:
            _processed_events = set(list(_processed_events)[_MAX_PROCESSED_EVENTS // 2:])

        logger.event(
            ev.WEBHOOK_RECEIVED, "processing a Stripe webhook",
            stripe_event=event_id, stripe_event_type=event_type,
        )

        # ── checkout.session.completed ──
        if event_type == "checkout.session.completed":
            session = event["data"]["object"]
            session_mode = session.get("mode", "payment")
            session_id = session.get("id")

            if session_mode == "payment":
                customer_email = session.get("customer_email", "")
                amount = session.get("amount_total", 0) / 100.0
                metadata = session.get("metadata") or {}
                donor_name = metadata.get("donor_name", "")
                if not donor_name:
                    details = session.get("customer_details") or {}
                    donor_name = details.get("name", "")
                frequency = metadata.get("frequency", "One-Time")

                # Marketing attribution carried through from Donate page → Stripe metadata.
                utm_source = metadata.get("utm_source")
                utm_medium = metadata.get("utm_medium")
                utm_campaign = metadata.get("utm_campaign")
                utm_content = metadata.get("utm_content")

                try:
                    existing = db.query(Donation).filter(
                        Donation.stripe_session_id == session_id
                    ).first()

                    if existing:
                        existing.name = donor_name or existing.name
                        existing.email = customer_email or existing.email
                        existing.amount = amount
                        existing.frequency = frequency
                        existing.certificate_filename = "available"
                        if utm_source:   existing.utm_source = utm_source
                        if utm_medium:   existing.utm_medium = utm_medium
                        if utm_campaign: existing.utm_campaign = utm_campaign
                        if utm_content:  existing.utm_content = utm_content
                        if _project_from_metadata(metadata):
                            existing.fundraising_project_id = _project_from_metadata(metadata)
                        if not existing.donated_at:
                            existing.donated_at = datetime.utcnow()
                        db.commit()
                        db.refresh(existing)
                        # THE success signal for the whole platform. Money has
                        # arrived and a Donation row exists.
                        logger.event(
                            ev.DONATION_SUCCEEDED, "donation succeeded",
                            outcome=ev.OUTCOME_SUCCESS,
                            donation_id=existing.id, amount=amount, currency="usd",
                            purpose=metadata.get("purpose") or "General Donation",
                            frequency=frequency, email=mask_email(existing.email),
                            stripe_session=session_id, stripe_event=event_id,
                            recorded_as="updated_pending",
                        )
                        _record_marketing_conversion(db, existing)
                        _send_certificate_safe(existing)
                    else:
                        new_donation = Donation(
                            name=donor_name or "Anonymous",
                            email=customer_email,
                            amount=amount,
                            frequency=frequency,
                            stripe_session_id=session_id,
                            donated_at=datetime.utcnow(),
                            certificate_filename="available",
                            utm_source=utm_source,
                            utm_medium=utm_medium,
                            utm_campaign=utm_campaign,
                            utm_content=utm_content,
                            fundraising_project_id=_project_from_metadata(metadata),
                        )
                        db.add(new_donation)
                        db.commit()
                        db.refresh(new_donation)
                        # Same success signal; recorded_as distinguishes the two
                        # routes without needing two event names, so one query
                        # still counts every donation that succeeded.
                        logger.event(
                            ev.DONATION_SUCCEEDED, "donation succeeded",
                            outcome=ev.OUTCOME_SUCCESS,
                            donation_id=new_donation.id, amount=amount, currency="usd",
                            purpose=metadata.get("purpose") or "General Donation",
                            frequency=frequency, email=mask_email(new_donation.email),
                            stripe_session=session_id, stripe_event=event_id,
                            recorded_as="created_fresh",
                        )
                        _record_marketing_conversion(db, new_donation)
                        _send_certificate_safe(new_donation)

                except Exception as e:
                    # Stripe has the money and we failed to write the row: the
                    # worst outcome in the system, so it is an explicit failure
                    # event carrying the session id needed to recover it.
                    logger.event(
                        ev.WEBHOOK_FAILED, "paid donation could not be recorded",
                        level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                        reason=ev.REASON_DB_ERROR,
                        amount=amount, email=mask_email(customer_email),
                        stripe_session=session_id, stripe_event=event_id,
                        stripe_event_type=event_type,
                    )
                    db.rollback()
                    raise

            elif session_mode == "subscription":
                try:
                    sub = db.query(DonationSubscription).filter(
                        DonationSubscription.stripe_session_id == session_id
                    ).first()
                    if sub:
                        sub.status = "checkout_completed"
                        db.commit()
                except Exception as e:
                    logger.event(
                        ev.SUBSCRIPTION_FAILED, "could not update a subscription checkout",
                        level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                        reason=ev.REASON_DB_ERROR, stripe_event=event_id,
                    )
                    db.rollback()
                _sponsorship_hook("checkout_completed", db, session, event_id)

        # ── customer.subscription.created — activate subscription, NO donation ──
        elif event_type == "customer.subscription.created":
            subscription = event["data"]["object"]
            subscription_id = subscription.get("id")
            customer_id = subscription.get("customer")
            _sponsorship_hook("subscription_created", db, subscription, event_id)

            try:
                customer = stripe.Customer.retrieve(customer_id)
                metadata = subscription.get("metadata") or customer.get("metadata") or {}
                amount = subscription["items"]["data"][0]["price"]["unit_amount"] / 100.0
                interval = subscription["items"]["data"][0]["price"]["recurring"]["interval"]

                # The first invoice may have been processed first and already
                # filed this subscription (see _record_recurring_invoice).
                existing_sub = db.query(DonationSubscription).filter(
                    DonationSubscription.stripe_subscription_id == subscription_id
                ).first() or db.query(DonationSubscription).filter(
                    DonationSubscription.email == customer.email,
                    DonationSubscription.status.in_(["pending", "checkout_completed"])
                ).first()

                if existing_sub:
                    existing_sub.stripe_subscription_id = subscription_id
                    existing_sub.stripe_customer_id = customer_id
                    existing_sub.status = "active"
                    existing_sub.fundraising_project_id = (
                        _project_from_metadata(metadata) or existing_sub.fundraising_project_id)
                    # Campaign tags: the ones stored at checkout stand; fill any gap from metadata.
                    for utm_field in UTM_FIELDS:
                        if not getattr(existing_sub, utm_field, None) and metadata.get(utm_field):
                            setattr(existing_sub, utm_field, str(metadata[utm_field])[:100])
                else:
                    # Sponsorship checkouts come straight here (no pending row):
                    # their campaign tags travel in the metadata.
                    db.add(DonationSubscription(
                        stripe_subscription_id=subscription_id,
                        stripe_customer_id=customer_id,
                        name=metadata.get("donor_name", customer.name or ""),
                        email=customer.email,
                        amount=amount,
                        purpose=metadata.get("purpose", "General Donation"),
                        interval=interval,
                        payment_day=1,
                        status="active",
                        fundraising_project_id=_project_from_metadata(metadata),
                        **{f: str(metadata[f])[:100] for f in UTM_FIELDS if metadata.get(f)},
                    ))

                # NOTE: No donation record here. invoice.payment_succeeded
                # creates exactly one donation per actual charge.
                db.commit()
                logger.event(
                    ev.SUBSCRIPTION_ACTIVATED, "recurring donation activated",
                    outcome=ev.OUTCOME_SUCCESS,
                    stripe_subscription=subscription_id,
                    email=mask_email(customer.email), stripe_event=event_id,
                )

            except Exception as e:
                logger.event(
                    ev.SUBSCRIPTION_FAILED, "could not activate a recurring donation",
                    level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                    reason=ev.REASON_DB_ERROR, stripe_event=event_id,
                )
                db.rollback()

        # ── invoice.payment_succeeded — ONE donation per actual charge ──
        elif event_type == "invoice.payment_succeeded":
            invoice = event["data"]["object"]
            try:
                donation = _record_recurring_invoice(db, invoice, event_id)
                if donation is not None:
                    _send_certificate_safe(donation)
            except Exception as e:
                logger.event(
                    ev.SUBSCRIPTION_FAILED, "a recurring charge could not be recorded",
                    level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                    reason=ev.REASON_DB_ERROR, stripe_event=event_id,
                )
                db.rollback()

            # After the generic path: it may have just written the Donation,
            # which the hook then tags; when it skipped the invoice, the hook
            # writes it. Either way the invoice is recorded exactly once.
            _sponsorship_hook("invoice_paid", db, invoice, event_id)

        # ── invoice.payment_failed ──
        elif event_type == "invoice.payment_failed":
            _sponsorship_hook("invoice_failed", db, event["data"]["object"], event_id)
            subscription_id = event["data"]["object"].get("subscription")
            if subscription_id:
                db_sub = db.query(DonationSubscription).filter(
                    DonationSubscription.stripe_subscription_id == subscription_id
                ).first()
                if db_sub:
                    db_sub.status = "past_due"
                    db_sub.updated_at = datetime.utcnow()
                    db.commit()

        # ── customer.subscription.deleted ──
        elif event_type == "customer.subscription.deleted":
            _sponsorship_hook("subscription_deleted", db, event["data"]["object"], event_id)
            subscription_id = event["data"]["object"].get("id")
            if subscription_id:
                db_sub = db.query(DonationSubscription).filter(
                    DonationSubscription.stripe_subscription_id == subscription_id
                ).first()
                if db_sub:
                    db_sub.status = "canceled"
                    db_sub.updated_at = datetime.utcnow()
                    db.commit()

        # ── checkout.session.expired — user abandoned checkout ──
        elif event_type == "checkout.session.expired":
            session = event["data"]["object"]
            session_id = session.get("id")
            _sponsorship_hook("checkout_expired", db, session, event_id)
            amount = session.get("amount_total", 0) / 100.0
            customer_email = session.get("customer_email", "")
            details = session.get("customer_details") or {}
            if not customer_email:
                customer_email = details.get("email", "")
            donor_name = details.get("name", "") or (session.get("metadata") or {}).get("donor_name", "")

            if customer_email and amount > 0:
                # Avoid duplicates if the same session already recorded
                exists = db.query(Donation).filter(
                    Donation.stripe_session_id == session_id
                ).first()
                if not exists:
                    try:
                        abandoned = Donation(
                            name=donor_name or "Anonymous",
                            email=customer_email,
                            amount=amount,
                            frequency="Abandoned",
                            stripe_session_id=session_id,
                            donated_at=datetime.utcnow(),
                            failure_code=followups.CHECKOUT_EXPIRED,
                            failure_detail=_last_payment_error(session.get("payment_intent")),
                        )
                        followups.schedule_followup(abandoned)
                        db.add(abandoned)
                        db.commit()
                        # Expected in volume and not a fault, so INFO with no
                        # outcome field: it must not count against the success
                        # rate, but it is the funnel's denominator.
                        logger.event(
                            ev.DONATION_ABANDONED, "donor left checkout without paying",
                            amount=amount, email=mask_email(customer_email),
                            stripe_session=session_id, stripe_event=event_id,
                        )
                    except Exception as e:
                        logger.event(
                            ev.WEBHOOK_FAILED, "could not record an abandoned checkout",
                            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                            reason=ev.REASON_DB_ERROR,
                            stripe_session=session_id, stripe_event=event_id,
                            stripe_event_type=event_type,
                        )
                        db.rollback()

        # ── charge.failed — payment was declined ──
        elif event_type == "charge.failed":
            charge = event["data"]["object"]
            charge_id = charge.get("id", "")
            amount = charge.get("amount", 0) / 100.0
            customer_email = charge.get("billing_details", {}).get("email") or charge.get("receipt_email", "")
            donor_name = charge.get("billing_details", {}).get("name", "") or "Anonymous"
            failure_code = charge.get("failure_code") or charge.get("outcome", {}).get("reason") or "declined"
            failure_message = charge.get("failure_message") or charge.get("outcome", {}).get("seller_message", "")

            if customer_email and amount > 0:
                exists = db.query(Donation).filter(
                    Donation.stripe_session_id == charge_id
                ).first()
                if not exists:
                    try:
                        reason = failure_code[:40]  # keep frequency column short
                        failed = Donation(
                            name=donor_name,
                            email=customer_email,
                            amount=amount,
                            frequency=f"Failed - {reason}",
                            stripe_session_id=charge_id,
                            donated_at=datetime.utcnow(),
                            failure_code=_specific_decline_code(charge)[:100],
                            failure_detail=_charge_failure_detail(charge),
                        )
                        # Charges of a subscription invoice get no email from
                        # here: a declined renewal has its own notices, and a
                        # first recurring checkout that is never completed is
                        # covered by checkout.session.expired.
                        if not charge.get("invoice"):
                            followups.schedule_followup(failed)
                        db.add(failed)
                        db.commit()
                        # A declined card is a real donation failure: the donor
                        # tried to give and could not. WARNING rather than ERROR
                        # because nothing on our side is broken, but it carries
                        # outcome=failure so it lands on the dashboard, grouped
                        # by Stripe's failure_code.
                        logger.event(
                            ev.DONATION_FAILED, failure_message or "the card was declined",
                            level=logging.WARNING, outcome=ev.OUTCOME_FAILURE,
                            reason=ev.REASON_CARD_DECLINED,
                            stripe_code=failure_code,
                            amount=amount, email=mask_email(customer_email),
                            stripe_charge=charge_id, stripe_event=event_id,
                        )
                    except Exception as e:
                        logger.event(
                            ev.WEBHOOK_FAILED, "could not record a failed charge",
                            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
                            reason=ev.REASON_DB_ERROR,
                            stripe_charge=charge_id, stripe_event=event_id,
                            stripe_event_type=event_type,
                        )
                        db.rollback()

        logger.event(
            ev.WEBHOOK_PROCESSED, "webhook handled",
            outcome=ev.OUTCOME_SUCCESS,
            stripe_event=event_id, stripe_event_type=event_type,
        )
        return {"status": "success"}

    except stripe.error.SignatureVerificationError as e:
        logger.event(
            ev.WEBHOOK_REJECTED, "webhook signature did not verify",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_BAD_SIGNATURE,
        )
        return JSONResponse(status_code=400, content={"status": "signature verification failed"})
    except Exception as e:
        # Catch-all: Stripe will retry, but if the retry fails too the payment
        # is recorded by Stripe and not by us, so this must be loud.
        logger.event(
            ev.WEBHOOK_FAILED, "webhook handler raised",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_UNEXPECTED,
        )
        return JSONResponse(status_code=500, content={"status": "webhook error"})


def _specific_decline_code(charge: dict) -> str:
    """The most telling code: Stripe's failure_code is often just
    card_declined, while outcome.reason says insufficient_funds."""
    outcome = charge.get("outcome") or {}
    reason = outcome.get("reason")
    if reason and reason not in ("generic_decline",):
        return reason
    return charge.get("failure_code") or reason or "declined"


def _charge_failure_detail(charge: dict) -> Optional[str]:
    """Stripe's own words about a failed charge, plus which card, for staff."""
    outcome = charge.get("outcome") or {}
    card = ((charge.get("payment_method_details") or {}).get("card")) or {}
    parts = []
    msg = charge.get("failure_message") or outcome.get("seller_message")
    if msg:
        parts.append(msg)
    if card.get("last4"):
        parts.append("Card: %s •••• %s%s" % (
            (card.get("brand") or "card").title(), card["last4"],
            " (%s)" % card["country"] if card.get("country") else ""))
    codes = [c for c in (charge.get("failure_code"), outcome.get("reason"), outcome.get("network_status"))
             if c]
    if codes:
        parts.append("Stripe codes: %s" % ", ".join(dict.fromkeys(codes)))
    return "\n".join(parts) or None


def _last_payment_error(payment_intent_id) -> Optional[str]:
    """If the donor tried a card before leaving checkout, why it failed.

    A Checkout session that expires unpaid may still have a PaymentIntent with
    a declined attempt on it; that is the real reason the gift did not happen.
    """
    if not payment_intent_id or not isinstance(payment_intent_id, str):
        return None
    try:
        pi = stripe.PaymentIntent.retrieve(payment_intent_id)
        err = pi.get("last_payment_error") if hasattr(pi, "get") else None
    except Exception:
        return None
    if not err:
        return None
    codes = [c for c in (err.get("code"), err.get("decline_code")) if c]
    parts = ["Last attempt failed: %s" % (err.get("message") or "declined")]
    if codes:
        parts.append("Stripe codes: %s" % ", ".join(dict.fromkeys(codes)))
    return "\n".join(parts)


def _invoice_paid_at(invoice: dict) -> datetime:
    """When the charge happened: matters for an import of old invoices."""
    ts = ((invoice.get("status_transitions") or {}).get("paid_at")) or invoice.get("created")
    return datetime.utcfromtimestamp(ts) if ts else datetime.utcnow()


def _invoice_metadata(invoice: dict) -> dict:
    """The subscription's metadata as an invoice carries it, across API versions."""
    for holder in (invoice.get("subscription_details") or {},
                   ((invoice.get("parent") or {}).get("subscription_details") or {})):
        if holder.get("metadata"):
            return dict(holder["metadata"])
    return {}


def _ensure_subscription_record(db: Session, subscription_id: str, invoice: dict) -> DonationSubscription:
    """The DonationSubscription for a paid invoice, filed now if it is missing.

    Stripe sends customer.subscription.created and the first
    invoice.payment_succeeded together and in no guaranteed order. The invoice
    used to be dropped when it came first, which is how monthly gifts went
    missing from the donations list. Does not commit.
    """
    db_sub = db.query(DonationSubscription).filter(
        DonationSubscription.stripe_subscription_id == subscription_id).first()
    if db_sub is not None:
        return db_sub
    metadata = _invoice_metadata(invoice)
    amount = (invoice.get("amount_paid") or 0) / 100.0
    interval = "month"
    try:
        stripe_sub = stripe.Subscription.retrieve(subscription_id)
        metadata = dict(stripe_sub.get("metadata") or {}) or metadata
        price = stripe_sub["items"]["data"][0]["price"]
        amount = (price.get("unit_amount") or 0) / 100.0 or amount
        interval = (price.get("recurring") or {}).get("interval") or interval
    except Exception as e:  # the invoice alone is enough to record the money
        logger.warning("Could not read subscription %s from Stripe: %s", subscription_id, e)
    try:
        payment_day = int(metadata.get("payment_day") or 1)
    except (TypeError, ValueError):
        payment_day = 1
    db_sub = DonationSubscription(
        stripe_subscription_id=subscription_id,
        stripe_customer_id=invoice.get("customer") or "",
        name=metadata.get("donor_name") or invoice.get("customer_name") or "Donor",
        email=invoice.get("customer_email") or "",
        amount=amount,
        purpose=metadata.get("purpose") or "General Donation",
        interval=interval,
        payment_day=payment_day,
        status="active",
        fundraising_project_id=_project_from_metadata(metadata),
    )
    db.add(db_sub)
    db.flush()
    return db_sub


def _record_recurring_invoice(db: Session, invoice: dict, event_id: str,
                              *, recorded_as: str = "webhook") -> Optional[Donation]:
    """Record one paid recurring-gift invoice as a Donation, exactly once.

    Returns the new Donation, or None when there is nothing to record: not a
    subscription invoice, nothing paid, already recorded, or a sponsorship
    (those are recorded by the sponsorship hook, tagged to their case).
    Commits.
    """
    import sponsorship_service as sp_svc
    from models import Sponsorship

    subscription_id = sp_svc.invoice_subscription_id(invoice)
    invoice_id = invoice.get("id") or ""
    amount = (invoice.get("amount_paid") or 0) / 100.0
    if not subscription_id or amount <= 0:
        return None
    if sp_svc.invoice_sponsorship_id(invoice) or db.query(Sponsorship.id).filter(
            Sponsorship.stripe_subscription_id == subscription_id).first():
        return None
    if db.query(Donation.id).filter(Donation.stripe_session_id == invoice_id).first():
        return None

    db_sub = _ensure_subscription_record(db, subscription_id, invoice)
    donation = Donation(
        name=db_sub.name,
        email=db_sub.email or invoice.get("customer_email") or "",
        amount=amount,
        frequency=f"Recurring {db_sub.interval}ly",
        stripe_session_id=invoice_id,
        donated_at=_invoice_paid_at(invoice),
        certificate_filename="available",
        payment_method="Stripe",
        fundraising_project_id=db_sub.fundraising_project_id,
    )
    db.add(donation)
    db_sub.next_payment_date = calculate_next_payment_date(db_sub.payment_day, db_sub.payment_month, db_sub.interval)
    db_sub.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(donation)
    logger.event(
        ev.SUBSCRIPTION_PAYMENT_RECORDED, "recurring donation charged",
        outcome=ev.OUTCOME_SUCCESS, donation_id=donation.id, amount=amount,
        currency="usd", stripe_event=event_id, recorded_as=recorded_as,
    )
    return donation


@router.post("/sync-recurring-payments")
async def sync_recurring_payments(days: int = 400, db: Session = Depends(get_db),
                                  current_admin = Depends(get_current_admin)):
    """Import the recurring charges Stripe has and the donations list lacks.

    For gifts the webhook could not record (see _ensure_subscription_record).
    Safe to run any number of times: an invoice already recorded is skipped.
    No receipt is emailed for an imported charge — the donor would get a pile
    of old receipts at once.
    """
    import time as _time
    import sponsorship_service as sp_svc
    if not stripe.api_key:
        raise HTTPException(status_code=500, detail="Stripe not configured")
    since = int(_time.time()) - max(1, min(days, 3 * 365)) * 86400
    checked = imported = sponsorship_payments = 0
    try:
        invoices = stripe.Invoice.list(status="paid", created={"gte": since}, limit=100)
        for inv in invoices.auto_paging_iter():
            data = inv.to_dict_recursive() if hasattr(inv, "to_dict_recursive") else inv.to_dict()
            checked += 1
            if _record_recurring_invoice(db, data, "sync", recorded_as="backfill") is not None:
                imported += 1
                continue
            sp, _donation, created, _started = sp_svc.record_payment(db, data, "sync")
            if sp is not None and created:
                sponsorship_payments += 1
    except stripe.error.StripeError as e:
        db.rollback()
        raise HTTPException(status_code=502, detail=f"Stripe error: {e}")
    logger.info("Recurring sync by %s: checked=%d imported=%d sponsorship=%d",
                mask_email(current_admin.email), checked, imported, sponsorship_payments)
    return {"checked": checked, "imported": imported, "sponsorship_payments": sponsorship_payments}


def _sponsorship_hook(kind: str, db: Session, obj: dict, event_id: str) -> None:
    """Carry a Stripe event over to the sponsorship it belongs to, if any.

    Called alongside the generic donation handling, never instead of it, and
    fenced: a fault in the sponsorship bookkeeping is logged loudly but must
    not make Stripe retry an event whose donation was already recorded.
    """
    import sponsorship_service as sp_svc
    import sponsorship_emails as sp_emails
    try:
        if kind == "checkout_completed":
            metadata = obj.get("metadata") or {}
            if metadata.get("type") != "sponsorship":
                return
            sp = sp_svc.find_sponsorship(db, session_id=obj.get("id"),
                                         sponsorship_id=metadata.get("sponsorship_id"))
            if sp is None:
                return
            sub = obj.get("subscription")
            cust = obj.get("customer")
            started = sp_svc.activate(
                db, sp, subscription_id=sub.get("id") if isinstance(sub, dict) else sub,
                customer_id=cust.get("id") if isinstance(cust, dict) else cust, event_id=event_id)
            if started:
                _sponsorship_started_emails(db, sp)
        elif kind == "subscription_created":
            sid = (obj.get("metadata") or {}).get("sponsorship_id")
            sp = sp_svc.find_sponsorship(db, sponsorship_id=sid) if sid else None
            if sp is not None and not sp.stripe_subscription_id:
                sp.stripe_subscription_id = obj.get("id")
                sp.stripe_customer_id = sp.stripe_customer_id or obj.get("customer")
                db.commit()
        elif kind == "invoice_paid":
            sp, donation, created, started = sp_svc.record_payment(db, obj, event_id)
            if sp is None:
                return
            if created:
                _send_certificate_safe(donation)
            if started:
                _sponsorship_started_emails(db, sp)
        elif kind == "invoice_failed":
            sub_id = sp_svc.invoice_subscription_id(obj)
            if sub_id:
                sp_svc.mark_past_due(db, sub_id, event_id)
        elif kind == "subscription_deleted":
            if obj.get("id"):
                sp_svc.end_from_stripe(db, obj["id"])
        elif kind == "checkout_expired":
            if obj.get("id"):
                sp_svc.expire_checkout(db, obj["id"])
    except Exception as exc:
        db.rollback()
        logger.event(
            ev.WEBHOOK_FAILED, "a Stripe event could not be applied to its sponsorship",
            level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE, reason=ev.REASON_DB_ERROR,
            stripe_event=event_id, hook=kind,
        )


def _sponsorship_started_emails(db: Session, sp) -> None:
    import sponsorship_emails as sp_emails
    from models import SponsorshipCase
    case = db.query(SponsorshipCase).get(sp.case_id)
    if case is None:
        return
    for send in (lambda: sp_emails.sponsor_started(sp, case),
                 lambda: sp_emails.applicant_sponsor_found(case, sp.monthly_amount_cents, sp.id)):
        try:
            send()
        except Exception as exc:
            logger.event(
                ev.SPONSORSHIP_STARTED, "could not queue a sponsorship email",
                level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                reason=ev.REASON_EMAIL_SEND_FAILED, sponsorship_id=sp.id,
            )


def _send_certificate_safe(donation: Donation):
    """Send certificate email without failing the webhook if it errors.

    Receipt delivery is logged separately from the donation itself on purpose:
    the money is safe even when the email is not. Folding the two together
    would either mark a successful donation as failed, or — as before — bury a
    failed receipt among success lines where nobody would look for it.
    """
    try:
        if email_certificate(donation):
            logger.event(
                ev.DONATION_CERTIFICATE_EMAILED, "receipt emailed to the donor",
                donation_id=donation.id, amount=donation.amount,
                email=mask_email(donation.email),
            )
        else:
            logger.event(
                ev.DONATION_CERTIFICATE_FAILED, "receipt was not emailed",
                level=logging.ERROR, outcome=ev.OUTCOME_FAILURE,
                reason=ev.REASON_EMAIL_SEND_FAILED,
                donation_id=donation.id, amount=donation.amount,
                email=mask_email(donation.email),
            )
    except Exception as e:
        logger.event(
            ev.DONATION_CERTIFICATE_FAILED, "sending the receipt raised",
            level=logging.ERROR, exc=e, outcome=ev.OUTCOME_FAILURE,
            reason=ev.REASON_UNEXPECTED,
            donation_id=donation.id, email=mask_email(donation.email),
        )


def _record_marketing_conversion(db: Session, donation: Donation) -> None:
    """If the donation carries marketing UTMs, log a conversion EmailEvent and
    bump the originating campaign's revenue + converted_count counters.

    Designed to never break the webhook — any failure is logged and swallowed.
    """
    if not donation.utm_campaign and not donation.utm_content:
        return  # not a marketing-attributed donation

    try:
        from models import CampaignSend, EmailEvent, MarketingCampaign

        campaign_id: Optional[int] = None
        send_id: Optional[int] = None
        try:
            if donation.utm_campaign:
                campaign_id = int(donation.utm_campaign)
        except (TypeError, ValueError):
            pass
        try:
            if donation.utm_content:
                send_id = int(donation.utm_content)
        except (TypeError, ValueError):
            pass

        # Verify the send actually exists and belongs to the named campaign so a
        # malicious link can't credit an arbitrary campaign.
        cs = None
        if send_id is not None:
            cs = db.query(CampaignSend).filter(CampaignSend.id == send_id).first()
            if cs is None:
                send_id = None
            elif campaign_id is not None and cs.campaign_id != campaign_id:
                # Mismatch — trust the send_id over the URL-supplied campaign_id.
                campaign_id = cs.campaign_id

        amount_cents = int(round((donation.amount or 0) * 100))

        # Idempotency: don't double-credit if the webhook fires twice for the
        # same Stripe session. Check whether a conversion event already exists
        # for this donation.
        existing = (
            db.query(EmailEvent)
            .filter(
                EmailEvent.event_type == "conversion",
                EmailEvent.event_metadata["donation_id"].astext == str(donation.id),
            )
            .first()
        ) if hasattr(EmailEvent.event_metadata, "astext") else None
        # The JSONB-on-Postgres / JSON-on-SQLite split means astext only works
        # on Postgres. On SQLite (CI) we just do a naive duplicate check.
        if existing is None:
            existing = (
                db.query(EmailEvent)
                .filter(
                    EmailEvent.event_type == "conversion",
                    EmailEvent.campaign_send_id == send_id,
                    EmailEvent.recipient_email == (donation.email or "").lower(),
                )
                .first()
            )
        if existing is not None:
            return

        event = EmailEvent(
            campaign_send_id=send_id,
            outbox_id=None,
            recipient_email=(donation.email or "").lower(),
            campaign_id=campaign_id,
            event_type="conversion",
            event_metadata={
                "donation_id": str(donation.id),
                "amount_cents": amount_cents,
                "frequency": donation.frequency or "",
                "utm_source": donation.utm_source or "",
                "utm_medium": donation.utm_medium or "",
            },
        )
        db.add(event)

        # Roll up to per-campaign aggregates so the analytics page reads fast.
        if campaign_id is not None:
            camp = db.query(MarketingCampaign).filter(MarketingCampaign.id == campaign_id).first()
            if camp is not None:
                camp.converted_count = (camp.converted_count or 0) + 1
                camp.revenue_cents = (camp.revenue_cents or 0) + amount_cents

        db.commit()
        logger.info(
            "Marketing conversion recorded for donation %s — campaign=%s send=%s amount_cents=%s",
            donation.id, campaign_id, send_id, amount_cents,
        )
    except Exception as e:
        import traceback
        logger.warning(
            "could not record the marketing conversion", exc_info=e,
            extra={"donation_id": donation.id},
        )
        db.rollback()
