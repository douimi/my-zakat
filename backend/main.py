from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os
from dotenv import load_dotenv
from sqlalchemy.orm import Session

load_dotenv()

from logging_config import setup_logging, get_logger
setup_logging()
logger = get_logger("main")

from database import engine, Base, get_db
from models import User, Setting
from auth_utils import get_password_hash
from s3_service import ensure_bucket_exists
from audit_middleware import AuditMiddleware
from routers import auth, admin, donations, events, stories, contact, testimonials, subscriptions, volunteers, settings, user, slideshow, urgent_needs, media, static_files, gallery, program_categories, programs, cleanup, s3_media, campaigns, marketing, marketing_templates, marketing_segments, marketing_campaigns, fundraising_projects, tracking, project_proposals, proposal_portal, media_library, media_library_files, nisab
from routers import sponsorship_public, sponsorship_portal, sponsorship_admin
from routers import mail as mail_router
from routers import drive_uploads as drive_uploads_router
from routers import drive_filing as drive_filing_router
from routers import field_projects
from routers import impact_reports as impact_reports_router

# Check if running in test mode
TESTING_MODE = os.getenv("TESTING", "false").lower() == "true"

# Create database tables from the models in development and tests only.
#
# NOT in production: create_all() creates missing TABLES but never a missing
# COLUMN, so on a schema that has drifted it quietly produces a half-right
# table instead of an error — which is how the proposal-versioning deploy ended
# up 500ing on a column that did not exist, and why migration 34 exists at all.
#
# In production the schema comes from migrations/ via scripts/migrate.sh, which
# the deploy job runs before this image starts. A missing table is then a loud
# failure pointing at a migration that did not run, instead of a silent one.
IS_PRODUCTION = os.getenv("ENVIRONMENT", "development") == "production"
if not TESTING_MODE and not IS_PRODUCTION:
    Base.metadata.create_all(bind=engine)
elif IS_PRODUCTION:
    logger.info("Production: schema is owned by migrations/, skipping create_all()")

def ensure_admin_user():
    """Ensure at least one admin user exists"""
    db = next(get_db())
    try:
        # Check if any admin user exists
        admin_user = db.query(User).filter(User.is_admin == True).first()
        if not admin_user:
            # Creating default admin user
            hashed_password = get_password_hash("admin123")
            admin_user = User(
                email="admin@example.com",
                password=hashed_password,
                name="Super Admin",
                is_active=True,
                is_admin=True,
                email_verified=True  # Admin users don't need email verification
            )
            db.add(admin_user)
            db.commit()
            pass  # Admin user created successfully
        else:
            pass  # Admin user exists
            
        # Ensure default settings exist
        default_settings = [
            ('meals_provided', '25000', 'Total number of meals provided to families in need'),
            ('families_supported', '1200', 'Total number of families supported through our programs'),
            ('orphans_cared_for', '800', 'Total number of orphans receiving care and support'),
            ('total_raised', '500000', 'Total amount raised in USD for all programs'),
            ('hero_video', '', 'Main video displayed on the homepage hero section'),
            ('gallery_item_1', '', 'Gallery image/video 1'),
            ('gallery_item_2', '', 'Gallery image/video 2'),
            ('gallery_item_3', '', 'Gallery image/video 3'),
            ('gallery_item_4', '', 'Gallery image/video 4'),
            ('gallery_item_5', '', 'Gallery image/video 5'),
            ('gallery_item_6', '', 'Gallery image/video 6'),
            ('sticky_donation_bar_enabled', 'false', 'Enable or disable the sticky donation bar on the homepage'),
        ]
        
        for key, value, description in default_settings:
            setting = db.query(Setting).filter(Setting.key == key).first()
            if not setting:
                setting = Setting(key=key, value=value, description=description)
                db.add(setting)
        
        db.commit()
        # Default settings ensured
        
    except Exception as e:
        logger.error("Error ensuring admin user: %s", e)
        db.rollback()
    finally:
        db.close()

# Ensure admin user exists on startup (skip in test mode)
if not TESTING_MODE:
    ensure_admin_user()

# Ensure media directories exist
def ensure_media_directories():
    """Ensure media upload directories exist"""
    import os
    directories = [
        "uploads/media/videos",
        "uploads/media/images",
        "uploads/events",
        "uploads/stories",
        "uploads/testimonials",
        "uploads/program_categories",
        "uploads/programs"
    ]
    
    for directory in directories:
        os.makedirs(directory, exist_ok=True)
        # Directory ensured
    
    # Ensure video upload directory
    video_dir = "uploads/media/videos"
    if not os.path.exists(video_dir):
        os.makedirs(video_dir, exist_ok=True)

# Ensure media directories (skip in test mode)
if not TESTING_MODE:
    ensure_media_directories()
    # Initialize S3 bucket
    try:
        ensure_bucket_exists()
        logger.info("S3 bucket initialized successfully")
    except Exception as e:
        logger.warning("Could not initialize S3 bucket: %s — uploads will fall back to local storage", e)
    
    # Run automatic cleanup of orphaned media on startup (in background)
    import threading
    def run_startup_cleanup():
        try:
            from routers.cleanup import cleanup_orphaned_media
            from database import SessionLocal
            import time
            # Wait a bit for database to be ready
            time.sleep(5)
            logger.info("Running automatic cleanup of orphaned media")
            db = SessionLocal()
            try:
                result = cleanup_orphaned_media(db=db, current_admin=None, auto_delete=True)
                if result["orphaned_count"] > 0:
                    logger.info("Cleaned up %d orphaned media entries", result["deleted_count"])
                else:
                    logger.info("No orphaned media found")
            except Exception as e:
                logger.warning("Could not run automatic cleanup: %s", e)
            finally:
                db.close()
        except Exception as e:
            logger.warning("Could not initialize cleanup system: %s", e)
    
    # Run cleanup in background thread. STARTUP_MEDIA_CLEANUP=false turns it
    # off: the dev environment shares production's database and media, and
    # only production may delete files (docker-compose.dev.yml).
    if os.getenv("STARTUP_MEDIA_CLEANUP", "true").lower() != "false":
        cleanup_thread = threading.Thread(target=run_startup_cleanup, daemon=True)
        cleanup_thread.start()
    else:
        logger.info("Startup media cleanup disabled (STARTUP_MEDIA_CLEANUP=false)")

app = FastAPI(
    title="MyZakat API",
    description="Professional donation platform API",
    version="1.0.0"
)

# CORS middleware - Allow both local development and production
# For production deployment, we need to be more permissive to allow mobile access
allowed_origins = [
    "http://localhost:3000",  # Local React dev
    "http://localhost:5173",  # Local Vite dev
    "http://38.242.253.204:3000",  # Your VPS frontend
    "https://38.242.253.204:3000",  # HTTPS version if needed
]

# Add custom domain if environment variable is set
custom_origin = os.getenv("FRONTEND_URL")
if custom_origin:
    allowed_origins.append(custom_origin)

# Check if we're in production mode (based on environment)
is_production = os.getenv("ENVIRONMENT", "development") == "production"

if is_production:
    # In production, restrict to specific allowed origins
    production_origins = [
        "https://myzakat.org",
        "https://www.myzakat.org",
    ]
    if custom_origin and custom_origin not in production_origins:
        production_origins.append(custom_origin)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=production_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    # In development, use specific origins
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

# Audit middleware — logs every state-changing request with user email
# Must be added AFTER CORS so CORS preflight requests aren't audited
app.add_middleware(AuditMiddleware)

# Use router for all static file serving (videos with range support, images, etc.)
# This ensures proper video streaming with range request support
app.include_router(static_files.router, prefix="/api/uploads", tags=["static-files"])

# Include routers
app.include_router(auth.router, prefix="/api/auth", tags=["authentication"])
app.include_router(admin.router, prefix="/api/admin", tags=["admin"])
app.include_router(user.router, prefix="/api/user", tags=["user"])
app.include_router(donations.router, prefix="/api/donations", tags=["donations"])
app.include_router(events.router, prefix="/api/events", tags=["events"])
app.include_router(media.router, prefix="/api/media", tags=["media"])
app.include_router(stories.router, prefix="/api/stories", tags=["stories"])
app.include_router(contact.router, prefix="/api/contact", tags=["contact"])
app.include_router(testimonials.router, prefix="/api/testimonials", tags=["testimonials"])
app.include_router(subscriptions.router, prefix="/api/subscriptions", tags=["subscriptions"])
app.include_router(volunteers.router, prefix="/api/volunteers", tags=["volunteers"])
app.include_router(settings.router, prefix="/api/settings", tags=["settings"])
app.include_router(slideshow.router, prefix="/api/slideshow", tags=["slideshow"])
app.include_router(urgent_needs.router, prefix="/api/urgent-needs", tags=["urgent-needs"])
app.include_router(gallery.router, prefix="/api/gallery", tags=["gallery"])
app.include_router(program_categories.router, prefix="/api/program-categories", tags=["program-categories"])
app.include_router(programs.router, prefix="/api/programs", tags=["programs"])
app.include_router(cleanup.router, prefix="/api/cleanup", tags=["cleanup"])
app.include_router(s3_media.router, prefix="/api/s3-media", tags=["s3-media"])
app.include_router(media_library.router, prefix="/api/media-library", tags=["media-library"])
app.include_router(media_library_files.router, prefix="/api/media-library", tags=["media-library"])
app.include_router(campaigns.router, prefix="/api/campaigns", tags=["campaigns"])
app.include_router(marketing.router, prefix="/api/marketing", tags=["marketing"])
app.include_router(marketing_templates.router, prefix="/api/marketing", tags=["marketing-templates"])
app.include_router(marketing_segments.router, prefix="/api/marketing", tags=["marketing-segments"])
app.include_router(marketing_campaigns.router, prefix="/api/marketing", tags=["marketing-campaigns"])
app.include_router(proposal_portal.router, prefix="/api/project-proposals/portal", tags=["proposal-portal"])
app.include_router(drive_uploads_router.router, prefix="/api/drive-uploads", tags=["drive-uploads"])
# Folders staff made by hand in the Drive's root, filed from the admin (drive_filing.py).
app.include_router(drive_filing_router.router, prefix="/api/drive-folders", tags=["drive-folders"])
app.include_router(project_proposals.router, prefix="/api/project-proposals", tags=["project-proposals"])
app.include_router(fundraising_projects.router, prefix="/api/fundraising-projects", tags=["fundraising-projects"])
app.include_router(field_projects.router, prefix="/api/field-projects", tags=["field-projects"])
# Impact reports, beside each kind of project with that kind's roles (routers/impact_reports.py).
app.include_router(impact_reports_router.partner_router, prefix="/api/project-proposals", tags=["impact-reports"])
app.include_router(impact_reports_router.appeal_router, prefix="/api/fundraising-projects", tags=["impact-reports"])
app.include_router(tracking.router, prefix="/api/tracking", tags=["tracking"])
app.include_router(nisab.router, prefix="/api/nisab", tags=["nisab"])
# Sponsorship. The public router's prefix is the parent of the other two, so
# it is mounted last and can never shadow a portal or admin path.
app.include_router(sponsorship_portal.router, prefix="/api/sponsorship/portal", tags=["sponsorship-portal"])
app.include_router(sponsorship_admin.router, prefix="/api/sponsorship/admin", tags=["sponsorship-admin"])
app.include_router(sponsorship_public.router, prefix="/api/sponsorship", tags=["sponsorship"])
app.include_router(mail_router.router, prefix="/api/mail", tags=["mail"])

@app.get("/")
async def root():
    return {"message": "MyZakat API is running"}

@app.get("/health")
async def health_check():
    return {"status": "healthy"}
