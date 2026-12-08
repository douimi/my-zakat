"""
S3-compatible storage service using MinIO
Handles file uploads, downloads, and URL generation

The website's media can live in Google Drive instead (site_media_store.py,
SITE_MEDIA_STORAGE=drive). Every function here keeps its name and contract and
routes per key: a key recorded in drive_objects is read from Drive (through a
disposable disk cache), anything else from MinIO, and new website media is
written to Drive when that is switched on. Callers do not change, and neither do
the URLs stored in content rows. The application's private files
(site_media_store.APPLICATION_PREFIXES) always stay in MinIO.
"""
import os
import boto3
from botocore.client import Config
from botocore.exceptions import ClientError, NoCredentialsError
from typing import Optional, BinaryIO
from datetime import datetime
import io
import logging
from dotenv import load_dotenv
from logging_config import get_logger

load_dotenv()

logger = get_logger(__name__)


def _drive_row(object_key: str):
    """The Drive record for a website media key, or None to use MinIO.

    Never raises: if the lookup itself fails, MinIO is tried, which still holds
    everything not yet moved.
    """
    try:
        import site_media_store
        if not object_key or not site_media_store.reads_enabled():
            return None
        if not site_media_store.is_site_key(object_key):
            return None
        return site_media_store.lookup(object_key)
    except Exception as exc:
        logger.warning("Drive lookup failed for %s, trying MinIO: %s", object_key, exc)
        return None

# S3 Configuration
S3_ENDPOINT = os.getenv("S3_ENDPOINT", "http://minio:9000")
S3_ACCESS_KEY = os.getenv("S3_ACCESS_KEY", "minioadmin")
S3_SECRET_KEY = os.getenv("S3_SECRET_KEY", "minioadmin")
S3_BUCKET_NAME = os.getenv("S3_BUCKET_NAME", "myzakat-media")
S3_REGION = os.getenv("S3_REGION", "us-east-1")
S3_USE_SSL = os.getenv("S3_USE_SSL", "false").lower() == "true"
S3_PUBLIC_URL = os.getenv("S3_PUBLIC_URL", "")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")

# Initialize S3 client
s3_client = None
bucket_exists = False


def get_s3_client():
    """Get or create S3 client"""
    global s3_client
    if s3_client is None:
        s3_client = boto3.client(
            's3',
            endpoint_url=S3_ENDPOINT,
            aws_access_key_id=S3_ACCESS_KEY,
            aws_secret_access_key=S3_SECRET_KEY,
            config=Config(signature_version='s3v4'),
            region_name=S3_REGION,
            use_ssl=S3_USE_SSL
        )
    return s3_client


def ensure_bucket_cors():
    """
    Ensure CORS is configured on the bucket for direct browser access
    Note: MinIO doesn't support PutBucketCors via boto3 API.
    CORS must be configured manually with the mc CLI. The embedded MinIO Console
    was removed from the community edition, so the browser workflow this docstring
    used to describe no longer exists on RELEASE.2025-09-07 and later.
    
    However, since we're using Traefik with CORS middleware, CORS is handled at the proxy level.
    If you ever need CORS for direct browser access, set it with mc:
    1. mc alias set myzakat https://minio.myzakat.org <user> <password>
    2. mc admin config set myzakat api cors_allow_origin="https://myzakat.org,https://www.myzakat.org"
    3. mc admin service restart myzakat
       Equivalent to the old console rule:
       - Allowed Origins: https://myzakat.org, https://www.myzakat.org
       - Allowed Methods: GET, HEAD, OPTIONS
       - Allowed Headers: *
       - Exposed Headers: ETag
       - Max Age: 3600
    """
    logger.info("CORS is handled by Traefik middleware; set it on MinIO itself with mc if ever needed")
    logger.info("   mc admin config set <alias> api cors_allow_origin=\"https://myzakat.org\"")
    return True


def ensure_bucket_exists():
    """Ensure the S3 bucket exists, create if it doesn't"""
    global bucket_exists
    if bucket_exists:
        # Still ensure CORS is configured
        ensure_bucket_cors()
        return
    
    try:
        client = get_s3_client()
        # Check if bucket exists
        try:
            client.head_bucket(Bucket=S3_BUCKET_NAME)
            bucket_exists = True
            # No public-read policy: the application is the only path to a byte.
            # Access is decided per asset by media_library_files.py.
            # Ensure CORS is configured on existing bucket
            ensure_bucket_cors()
        except ClientError as e:
            error_code = e.response.get('Error', {}).get('Code', '')
            if error_code == '404':
                # Bucket doesn't exist, create it
                client.create_bucket(Bucket=S3_BUCKET_NAME)
                # No public-read policy: the application is the only path to a byte.
                # Access is decided per asset by media_library_files.py.

                # Set CORS configuration
                ensure_bucket_cors()

                bucket_exists = True
            else:
                raise
    except Exception as e:
        logger.error("Error ensuring bucket exists: %s", e)
        raise


def upload_file(
    file_content: bytes,
    object_key: str,
    content_type: Optional[str] = None,
    metadata: Optional[dict] = None
) -> str:
    """
    Upload a file to S3
    
    Args:
        file_content: File content as bytes
        object_key: S3 object key (path/filename)
        content_type: MIME type of the file
        metadata: Optional metadata dictionary
    
    Returns:
        Public URL of the uploaded file
    """
    import site_media_store
    if site_media_store.writes_enabled() and site_media_store.is_site_key(object_key):
        try:
            site_media_store.put(object_key, file_content, content_type, metadata)
            return get_file_url(object_key)
        except Exception as exc:
            # Kept on the server rather than lost: the move script picks it
            # up once Drive is reachable again.
            import log_events as ev
            logger.event(ev.DRIVE_SYNC_FAILED, "could not store a website file in Drive; kept on the server",
                         level=logging.ERROR, exc=exc, outcome=ev.OUTCOME_FAILURE,
                         reason=ev.REASON_DRIVE_ERROR, object_key=object_key)

    ensure_bucket_exists()
    client = get_s3_client()
    
    try:
        extra_args = {}
        if content_type:
            extra_args['ContentType'] = content_type
        
        if metadata:
            extra_args['Metadata'] = {str(k): str(v) for k, v in metadata.items()}
        
        logger.info("Uploading to S3 bucket '%s' with key '%s'", S3_BUCKET_NAME, object_key)
        logger.info("   Content-Type: %s", content_type)
        logger.info("   File size: %s bytes", len(file_content))
        logger.info("   S3 Endpoint: %s", S3_ENDPOINT)
        
        client.put_object(
            Bucket=S3_BUCKET_NAME,
            Key=object_key,
            Body=file_content,
            **extra_args
        )
        
        # Verify upload by checking if file exists
        try:
            client.head_object(Bucket=S3_BUCKET_NAME, Key=object_key)
            logger.info("Verified file exists in S3: %s", object_key)
        except Exception as verify_error:
            logger.warning("Could not verify upload: %s", verify_error)
        
        # Return public URL
        url = get_file_url(object_key)
        logger.info("Upload successful. URL: %s", url)
        return url
    except Exception as e:
        import traceback
        logger.error("Error uploading file to S3:")
        logger.error("   Error type: %s", type(e).__name__)
        logger.error("   Error message: %s", str(e))
        logger.error("   Bucket: %s", S3_BUCKET_NAME)
        logger.error("   Object key: %s", object_key)
        logger.error("   Endpoint: %s", S3_ENDPOINT)
        logger.error("   Traceback:")
        logger.error(traceback.format_exc())
        raise


def delete_file(object_key: str, cleanup_db: bool = True) -> bool:
    """
    Delete a file from S3 and optionally clean up database references
    
    Args:
        object_key: S3 object key (path/filename)
        cleanup_db: If True, automatically remove database references to this file
    
    Returns:
        True if deleted successfully, False otherwise
    """
    try:
        if _drive_row(object_key) is not None:
            import site_media_store
            site_media_store.delete(object_key)
            logger.info("Deleted website file from Drive (to the Drive trash): %s", object_key)
        client = get_s3_client()
        client.delete_object(Bucket=S3_BUCKET_NAME, Key=object_key)
        logger.info("Deleted file from S3: %s", object_key)
        
        # Automatically clean up database references if requested
        # Note: This runs in background and may cause a brief delay
        if cleanup_db:
            try:
                # Import here to avoid circular dependencies
                import threading
                def cleanup_db_refs():
                    try:
                        from database import SessionLocal
                        from routers.cleanup import cleanup_orphaned_media
                        db = SessionLocal()
                        try:
                            # Clean up any references to orphaned files
                            cleanup_orphaned_media(db=db, current_admin=None, auto_delete=True)
                        except Exception as e:
                            logger.warning("Could not cleanup DB references for %s: %s", object_key, e)
                        finally:
                            db.close()
                    except ImportError as e:
                        logger.warning("Could not import cleanup module: %s", e)
                    except Exception as e:
                        logger.warning("Could not trigger DB cleanup: %s", e)
                
                cleanup_thread = threading.Thread(target=cleanup_db_refs, daemon=True)
                cleanup_thread.start()
            except Exception as e:
                logger.warning("Could not trigger DB cleanup: %s", e)

        return True
    except Exception as e:
        logger.error("Error deleting file from S3: %s", e)
        return False


def file_exists(object_key: str) -> bool:
    """
    Check if a file exists in S3
    
    Args:
        object_key: S3 object key (path/filename)
    
    Returns:
        True if file exists, False otherwise
    """
    if _drive_row(object_key) is not None:
        return True
    try:
        client = get_s3_client()
        client.head_object(Bucket=S3_BUCKET_NAME, Key=object_key)
        return True
    except ClientError as e:
        if e.response.get('Error', {}).get('Code') == '404':
            return False
        raise
    except Exception:
        return False


def get_file_url(object_key: str) -> str:
    """
    Get public URL for a file in S3
    Returns backend API URL that proxies from S3 (avoids authentication issues)
    
    Args:
        object_key: S3 object key (path/filename)
    
    Returns:
        Backend API URL that proxies the file from S3
    """
    # If object_key is already a full URL, extract the object key
    if object_key.startswith('http://') or object_key.startswith('https://'):
        # Extract object key from URL
        extracted_key = extract_object_key_from_url(object_key)
        if extracted_key:
            object_key = extracted_key
        else:
            # If we can't extract, return as-is (might be external URL)
            return object_key
    
    # Construct public URL
    # Remove leading slash if present
    object_key = object_key.lstrip('/')
    
    # Extract filename and determine media type
    filename = object_key.split('/')[-1]
    if object_key.startswith('images/'):
        media_type = 'images'
    elif object_key.startswith('videos/'):
        media_type = 'videos'
    else:
        # Try to infer from filename extension
        if filename.lower().endswith(('.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp')):
            media_type = 'images'
        elif filename.lower().endswith(('.mp4', '.webm', '.ogg', '.avi', '.mov', '.mkv')):
            media_type = 'videos'
        else:
            media_type = 'images'  # Default
    
    # Route through backend API proxy (HTTPS, handles authentication, avoids mixed content)
    # The backend efficiently proxies files from S3, serving them over HTTPS
    if FRONTEND_URL:
        base_url = FRONTEND_URL.rstrip('/')
        proxy_url = f"{base_url}/api/uploads/media/{media_type}/{filename}"
        logger.info("Generated backend proxy URL (serves from S3): %s", proxy_url)
        return proxy_url
    
    # Fallback: use direct S3 URL if FRONTEND_URL not configured
    if S3_PUBLIC_URL:
        base_url = S3_PUBLIC_URL.rstrip('/')
        return f"{base_url}/{S3_BUCKET_NAME}/{object_key}"
    
    # Fallback: construct from endpoint
    endpoint = S3_ENDPOINT
    # Replace internal Docker service name with localhost for external access
    if 'minio:' in endpoint:
        # For Docker internal access, use the endpoint as-is
        # But for public URLs, we need the external IP/domain
        if S3_PUBLIC_URL:
            endpoint = S3_PUBLIC_URL
        else:
            # Default to localhost if no public URL configured
            endpoint = endpoint.replace('minio:', 'localhost:')
    
    if not endpoint.startswith('http'):
        endpoint = f"http://{endpoint}"
    
    return f"{endpoint}/{S3_BUCKET_NAME}/{object_key}"


def download_file(object_key: str) -> Optional[bytes]:
    """
    Download a file from S3
    
    Args:
        object_key: S3 object key (path/filename)
    
    Returns:
        File content as bytes, or None if not found
    """
    row = _drive_row(object_key)
    if row is not None:
        try:
            import site_media_store
            return site_media_store.read(row)
        except Exception as exc:
            logger.error("Could not read %s from Drive, trying MinIO: %s", object_key, exc)
    try:
        client = get_s3_client()
        response = client.get_object(Bucket=S3_BUCKET_NAME, Key=object_key)
        return response['Body'].read()
    except ClientError as e:
        if e.response.get('Error', {}).get('Code') == 'NoSuchKey':
            return None
        raise
    except Exception as e:
        logger.error("Error downloading file from S3: %s", e)
        return None


def iter_file_chunks(object_key: str, chunk_size: int = 1024 * 1024):
    """Yield an object's bytes in chunks, without holding it all in memory.

    For downloads of originals, which can be multi-gigabyte videos: unlike
    download_file(), nothing here reads the whole body at once. Raises
    whatever boto raises if the object is missing; callers check first.
    """
    row = _drive_row(object_key)
    if row is not None:
        import site_media_store
        yield from site_media_store.iter_chunks(row, chunk_size)
        return
    client = get_s3_client()
    response = client.get_object(Bucket=S3_BUCKET_NAME, Key=object_key)
    body = response['Body']
    try:
        for chunk in body.iter_chunks(chunk_size):
            if chunk:
                yield chunk
    finally:
        body.close()


def get_file_info(object_key: str) -> Optional[dict]:
    """
    Get file metadata from S3
    
    Args:
        object_key: S3 object key (path/filename)
    
    Returns:
        Dictionary with file info (size, content_type, last_modified) or None
    """
    row = _drive_row(object_key)
    if row is not None:
        import site_media_store
        return site_media_store.info(row)
    try:
        client = get_s3_client()
        response = client.head_object(Bucket=S3_BUCKET_NAME, Key=object_key)
        return {
            'size': response.get('ContentLength', 0),
            'content_type': response.get('ContentType', 'application/octet-stream'),
            'last_modified': response.get('LastModified'),
            'etag': response.get('ETag', '').strip('"')
        }
    except ClientError as e:
        if e.response.get('Error', {}).get('Code') == '404':
            return None
        raise
    except Exception as e:
        logger.error("Error getting file info from S3: %s", e)
        return None


def list_files(prefix: str = "") -> list:
    """
    List files in S3 bucket with optional prefix
    
    Args:
        prefix: Optional prefix to filter files
    
    Returns:
        List of file objects with key, size, last_modified
    """
    try:
        client = get_s3_client()
        response = client.list_objects_v2(Bucket=S3_BUCKET_NAME, Prefix=prefix)
        
        files = []
        if 'Contents' in response:
            for obj in response['Contents']:
                files.append({
                    'key': obj['Key'],
                    'size': obj['Size'],
                    'last_modified': obj['LastModified'],
                    'url': get_file_url(obj['Key'])
                })
        _merge_drive_listing(files, prefix)
        return files
    except Exception as e:
        logger.error("Error listing files from S3: %s", e)
        files = []
        _merge_drive_listing(files, prefix)
        return files


def _merge_drive_listing(files: list, prefix: str) -> None:
    """Add the website files stored in Drive under `prefix` to a MinIO listing."""
    try:
        import site_media_store
        seen = {f['key'] for f in files}
        for row in site_media_store.list_keys(prefix):
            if row.object_key not in seen:
                files.append({'key': row.object_key, 'size': row.size_bytes,
                              'last_modified': row.created_at,
                              'url': get_file_url(row.object_key)})
    except Exception as exc:
        logger.warning("Could not list website files in Drive: %s", exc)


def read_range(object_key: str, start: int, end: int) -> bytes:
    """Bytes start..end inclusive, for HTTP Range requests (video seeking)."""
    row = _drive_row(object_key)
    if row is not None:
        import site_media_store
        return site_media_store.read_range(row, start, end)
    client = get_s3_client()
    response = client.get_object(Bucket=S3_BUCKET_NAME, Key=object_key, Range=f'bytes={start}-{end}')
    return response['Body'].read()


def generate_object_key(media_type: str, filename: str) -> str:
    """
    Generate a standardized S3 object key for media files
    
    Args:
        media_type: 'images' or 'videos'
        filename: Original filename
    
    Returns:
        S3 object key (path) - simple structure: images/filename or videos/filename
    """
    # Sanitize filename
    safe_filename = filename.replace(' ', '_').replace('..', '').replace('/', '').replace('\\', '')
    
    # Ensure media_type is either 'images' or 'videos'
    if media_type not in ['images', 'videos']:
        # Try to infer from filename extension
        if safe_filename.lower().endswith(('.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.bmp')):
            media_type = 'images'
        elif safe_filename.lower().endswith(('.mp4', '.webm', '.ogg', '.avi', '.mov', '.mkv')):
            media_type = 'videos'
        else:
            media_type = 'images'  # Default to images
    
    return f"{media_type}/{safe_filename}"


def private_object_key(prefix: str, filename: str) -> str:
    """A unique key under `prefix` for a file that must never be public.

    generate_object_key() keeps only 'images' or 'videos' as a prefix and the
    uploader's own filename as the rest, which is right for site media and
    wrong for anything private: two uploads named `invoice.pdf` land on the
    same key and the second overwrites the first, and the result sits under
    images/, which /api/uploads/media/images/{filename} serves to anyone who
    guesses the name. Here the name is random and only its extension is kept,
    so neither can happen.
    """
    import os as _os
    import uuid as _uuid
    ext = _os.path.splitext(filename or "")[1].lower()
    if not ext or len(ext) > 10 or not ext[1:].isalnum():
        ext = ""
    clean_prefix = "/".join(part for part in prefix.split("/") if part and part not in (".", ".."))
    return f"{clean_prefix}/{_uuid.uuid4().hex}{ext}"


def extract_object_key_from_url(url: str) -> Optional[str]:
    """
    Extract S3 object key from a URL
    
    Args:
        url: Full S3 URL or backend proxy URL
    
    Returns:
        Object key or None if not a valid S3 URL
    """
    if not url or not (url.startswith('http://') or url.startswith('https://')):
        return None
    
    try:
        parts = url.split('/')
        
        # Handle backend proxy URLs: https://myzakat.org/api/uploads/media/images/filename.png
        # or https://myzakat.org/api/uploads/media/videos/filename.mp4
        if 'api/uploads/media' in url:
            media_idx = -1
            for i, part in enumerate(parts):
                if part == 'media':
                    media_idx = i
                    break
            
            if media_idx >= 0 and media_idx < len(parts) - 2:
                # Extract media type (images or videos) and filename
                media_type = parts[media_idx + 1] if media_idx + 1 < len(parts) else 'images'
                filename = parts[media_idx + 2] if media_idx + 2 < len(parts) else None
                if filename:
                    # Construct object key: images/filename or videos/filename
                    return f"{media_type}/{filename}"
        
        # Handle direct S3 URLs: Look for bucket name in URL
        bucket_name = S3_BUCKET_NAME
        bucket_idx = -1
        
        for i, part in enumerate(parts):
            if bucket_name in part or 'myzakat-media' in part:
                bucket_idx = i
                break
        
        if bucket_idx >= 0 and bucket_idx < len(parts) - 1:
            # Reconstruct key from parts after bucket
            key_parts = parts[bucket_idx + 1:]
            return '/'.join(key_parts)
        
        return None
    except Exception:
        return None

