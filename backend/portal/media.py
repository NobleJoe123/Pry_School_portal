import base64
import hashlib
import hmac
import io
import logging
import os
import uuid
import zipfile
from typing import Iterable, Optional

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.files.base import ContentFile
from django.core.signing import BadSignature, SignatureExpired, TimestampSigner
from django.db import transaction
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError as DRFValidationError

logger = logging.getLogger(__name__)

# ── Limits & Policy ───────────────────────────────────────────────────────────
MAX_IMAGE_SIZE_BYTES = getattr(settings, 'MEDIA_MAX_IMAGE_SIZE', 5 * 1024 * 1024)        # 5 MB
MAX_DOCUMENT_SIZE_BYTES = getattr(settings, 'MEDIA_MAX_DOCUMENT_SIZE', 10 * 1024 * 1024) # 10 MB
MAX_MATERIAL_SIZE_BYTES = getattr(settings, 'MEDIA_MAX_MATERIAL_SIZE', 15 * 1024 * 1024) # 15 MB
MAX_IMAGE_WIDTH = getattr(settings, 'MEDIA_MAX_IMAGE_WIDTH', 4096)
MAX_IMAGE_HEIGHT = getattr(settings, 'MEDIA_MAX_IMAGE_HEIGHT', 4096)
MAX_IMAGE_PIXELS = getattr(settings, 'MEDIA_MAX_IMAGE_PIXELS', 16_777_216)               # 16 MP
DEFAULT_SIGNED_URL_EXPIRY = int(getattr(settings, 'S3_QUERYSTRING_EXPIRE', 900))         # 15 min

# Executable, script, and active-content extensions that are always forbidden
DANGEROUS_EXTENSIONS = frozenset({
    '.exe', '.dll', '.bat', '.cmd', '.sh', '.bash', '.zsh', '.ps1', '.vbs', '.vbe',
    '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.php', '.phtml', '.phar',
    '.py', '.pyc', '.rb', '.pl', '.cgi', '.jar', '.war', '.ear', '.jsp', '.jspx',
    '.asp', '.aspx', '.html', '.htm', '.xhtml', '.svg', '.svgz', '.xml', '.xsl',
    '.msi', '.msp', '.scr', '.com', '.pif', '.hta', '.lnk', '.reg', '.inf',
    '.so', '.dylib', '.elf', '.bin', '.app', '.dmg', '.apk', '.deb', '.rpm',
})

IMAGE_EXTENSIONS = frozenset({'.jpg', '.jpeg', '.png', '.webp', '.gif'})
DOCUMENT_EXTENSIONS = frozenset({'.jpg', '.jpeg', '.png', '.webp', '.pdf'})
LESSON_MATERIAL_EXTENSIONS = frozenset({
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.txt', '.jpg', '.jpeg', '.png', '.webp',
})

# Canonical extension -> expected Pillow format(s)
_EXT_TO_PIL_FORMAT = {
    '.jpg': {'JPEG'},
    '.jpeg': {'JPEG'},
    '.png': {'PNG'},
    '.webp': {'WEBP'},
    '.gif': {'GIF'},
}

# Canonical extension -> expected OOXML archive directory marker
_EXT_TO_OOXML_MARKER = {
    '.docx': 'word/',
    '.xlsx': 'xl/',
    '.pptx': 'ppt/',
}

_OLE2_MAGIC = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'
_ZIP_MAGIC = b'PK\x03\x04'
_PDF_MAGIC = b'%PDF-'
_PNG_MAGIC = b'\x89PNG\r\n\x1a\n'
_JPEG_MAGIC = b'\xff\xd8\xff'
_GIF_MAGICS = (b'GIF87a', b'GIF89a')

_EXECUTABLE_SIGNATURES = (
    b'MZ',           # Windows PE / EXE / DLL
    b'\x7fELF',      # Linux ELF
    b'\xfe\xed\xfa', # Mach-O
    b'\xcf\xfa\xed\xfe',
    b'#!/',          # Shell script shebang
    b'#! /',
    b'<?php',        # PHP script
)


def _raise_validation_error(message: str, field_name: Optional[str] = None):
    if field_name:
        raise DRFValidationError({field_name: [message]})
    raise DRFValidationError(message)


def _read_header_bytes(uploaded_file, num_bytes: int = 64) -> bytes:
    pos = uploaded_file.tell() if hasattr(uploaded_file, 'tell') else 0
    try:
        uploaded_file.seek(0)
        return uploaded_file.read(num_bytes)
    finally:
        if hasattr(uploaded_file, 'seek'):
            uploaded_file.seek(pos)


def _extract_safe_extension(raw_name: str, field_name: Optional[str] = None) -> str:
    if not raw_name or '\x00' in raw_name:
        _raise_validation_error('Invalid filename.', field_name)

    normalized = raw_name.replace('\\', '/')
    if '..' in normalized.split('/'):
        _raise_validation_error('Invalid filename: path traversal is not allowed.', field_name)

    base = os.path.basename(normalized).strip()
    if not base or base in ('.', '..'):
        _raise_validation_error('Invalid filename.', field_name)

    # Check double extensions for hidden executables (e.g. report.pdf.exe or photo.php.jpg)
    parts = [p.lower() for p in base.split('.') if p]
    if len(parts) < 2:
        _raise_validation_error('File must have a valid extension.', field_name)

    ext = f'.{parts[-1]}'
    if ext in DANGEROUS_EXTENSIONS:
        _raise_validation_error(f"File type '{ext}' is not permitted for security reasons.", field_name)

    # Block sneaky dangerous inner extensions like payload.php.jpg
    for inner in parts[1:-1]:
        if f'.{inner}' in DANGEROUS_EXTENSIONS:
            _raise_validation_error('Double extensions containing executable or script types are not permitted.', field_name)

    return ext


def _check_magic_and_content(uploaded_file, ext: str, field_name: Optional[str] = None) -> None:
    header = _read_header_bytes(uploaded_file, 64)
    if not header:
        _raise_validation_error('Uploaded file is empty.', field_name)

    header_lower = header.lstrip().lower()
    for sig in _EXECUTABLE_SIGNATURES:
        if header.startswith(sig) or header_lower.startswith(sig.lower()):
            _raise_validation_error('Executable or script content is not permitted.', field_name)

    # Block HTML/SVG/XML payloads regardless of claimed extension
    if any(header_lower.startswith(prefix) for prefix in (b'<!doctype html', b'<html', b'<script', b'<svg', b'<?xml')):
        _raise_validation_error('Active HTML, script, or SVG content is not permitted.', field_name)

    # 1. Image formats: verify magic bytes + Pillow decode + dimensions
    if ext in IMAGE_EXTENSIONS:
        if ext in ('.jpg', '.jpeg') and not header.startswith(_JPEG_MAGIC):
            _raise_validation_error('File content does not match JPEG image signature.', field_name)
        elif ext == '.png' and not header.startswith(_PNG_MAGIC):
            _raise_validation_error('File content does not match PNG image signature.', field_name)
        elif ext == '.webp' and not (len(header) >= 12 and header[:4] == b'RIFF' and header[8:12] == b'WEBP'):
            _raise_validation_error('File content does not match WEBP image signature.', field_name)
        elif ext == '.gif' and not any(header.startswith(m) for m in _GIF_MAGICS):
            _raise_validation_error('File content does not match GIF image signature.', field_name)

        pos = uploaded_file.tell() if hasattr(uploaded_file, 'tell') else 0
        try:
            uploaded_file.seek(0)
            with Image.open(uploaded_file) as img:
                width, height = img.size
                fmt = (img.format or '').upper()
                if fmt not in _EXT_TO_PIL_FORMAT.get(ext, set()):
                    _raise_validation_error(
                        f"Image format '{fmt or 'unknown'}' does not match file extension '{ext}'.",
                        field_name,
                    )
                if width <= 0 or height <= 0:
                    _raise_validation_error('Image has invalid dimensions.', field_name)
                if width > MAX_IMAGE_WIDTH or height > MAX_IMAGE_HEIGHT or (width * height) > MAX_IMAGE_PIXELS:
                    _raise_validation_error(
                        f'Image dimensions ({width}x{height}) exceed maximum allowed ({MAX_IMAGE_WIDTH}x{MAX_IMAGE_HEIGHT}).',
                        field_name,
                    )
                img.verify()
        except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
            _raise_validation_error('Uploaded image is corrupted or malformed.', field_name)
        finally:
            if hasattr(uploaded_file, 'seek'):
                uploaded_file.seek(pos)
        return

    # 2. PDF format
    if ext == '.pdf':
        if not header.startswith(_PDF_MAGIC):
            _raise_validation_error('File content does not match PDF signature.', field_name)
        return

    # 3. OOXML Office formats (.docx, .xlsx, .pptx)
    if ext in _EXT_TO_OOXML_MARKER:
        if not header.startswith(_ZIP_MAGIC):
            _raise_validation_error(f"File content does not match '{ext}' document signature.", field_name)
        pos = uploaded_file.tell() if hasattr(uploaded_file, 'tell') else 0
        try:
            uploaded_file.seek(0)
            with zipfile.ZipFile(uploaded_file) as zf:
                names = set(zf.namelist())
                marker = _EXT_TO_OOXML_MARKER[ext]
                if '[Content_Types].xml' not in names or not any(n.startswith(marker) for n in names):
                    _raise_validation_error(f"File is not a valid '{ext}' Office document.", field_name)
        except zipfile.BadZipFile:
            _raise_validation_error(f"Uploaded '{ext}' file is corrupted or malformed.", field_name)
        finally:
            if hasattr(uploaded_file, 'seek'):
                uploaded_file.seek(pos)
        return

    # 4. Legacy Office formats (.doc, .xls, .ppt)
    if ext in ('.doc', '.xls', '.ppt'):
        if not header.startswith(_OLE2_MAGIC):
            _raise_validation_error(f"File content does not match '{ext}' Office signature.", field_name)
        return

    # 5. Plain text (.txt)
    if ext == '.txt':
        sample = _read_header_bytes(uploaded_file, 4096)
        if b'\x00' in sample:
            _raise_validation_error('Binary content is not allowed in plain text files.', field_name)
        try:
            sample.decode('utf-8')
        except UnicodeDecodeError:
            _raise_validation_error('Text file must be valid UTF-8.', field_name)
        return


def generate_safe_filename(ext: str, school_slug: Optional[str] = None) -> str:
    """Generate a collision-free, path-traversal-proof filename with optional tenant prefix."""
    clean_ext = ext.lower() if ext.startswith('.') else f'.{ext.lower()}'
    token = uuid.uuid4().hex
    if school_slug:
        safe_slug = ''.join(ch for ch in str(school_slug).lower() if ch.isalnum() or ch in ('-', '_'))[:48]
        if safe_slug:
            return f'{safe_slug}__{token}{clean_ext}'
    return f'{token}{clean_ext}'


def validate_uploaded_file(
    uploaded_file,
    *,
    allowed_extensions: Iterable[str],
    max_size_bytes: int,
    field_name: Optional[str] = None,
    school_slug: Optional[str] = None,
    rename: bool = True,
):
    """
    Validate an uploaded file using extension allowlist, size limits,
    magic-byte/signature inspection, and Pillow verification (for images).
    Never trusts the browser-provided Content-Type header.
    """
    if uploaded_file is None:
        return None

    raw_name = getattr(uploaded_file, 'name', '') or ''
    ext = _extract_safe_extension(raw_name, field_name=field_name)

    allowed_set = {e.lower() for e in allowed_extensions}
    if ext not in allowed_set:
        allowed_display = ', '.join(sorted(allowed_set))
        _raise_validation_error(
            f"Unsupported file type '{ext}'. Allowed types: {allowed_display}.",
            field_name,
        )

    size = getattr(uploaded_file, 'size', None)
    if size is None:
        pos = uploaded_file.tell() if hasattr(uploaded_file, 'tell') else 0
        uploaded_file.seek(0, os.SEEK_END)
        size = uploaded_file.tell()
        uploaded_file.seek(pos)

    if size <= 0:
        _raise_validation_error('Uploaded file is empty.', field_name)
    if size > max_size_bytes:
        max_mb = round(max_size_bytes / (1024 * 1024), 2)
        _raise_validation_error(f'File exceeds maximum allowed size of {max_mb} MB.', field_name)

    _check_magic_and_content(uploaded_file, ext, field_name=field_name)

    if rename:
        uploaded_file.name = generate_safe_filename(ext, school_slug=school_slug)

    if hasattr(uploaded_file, 'seek'):
        uploaded_file.seek(0)
    return uploaded_file


def validate_image_upload(
    uploaded_file,
    *,
    max_size_bytes: int = MAX_IMAGE_SIZE_BYTES,
    field_name: Optional[str] = None,
    school_slug: Optional[str] = None,
    allowed_extensions: Iterable[str] = ('.jpg', '.jpeg', '.png', '.webp'),
):
    return validate_uploaded_file(
        uploaded_file,
        allowed_extensions=allowed_extensions,
        max_size_bytes=max_size_bytes,
        field_name=field_name,
        school_slug=school_slug,
    )


def validate_document_upload(
    uploaded_file,
    *,
    max_size_bytes: int = MAX_DOCUMENT_SIZE_BYTES,
    field_name: Optional[str] = None,
    school_slug: Optional[str] = None,
):
    return validate_uploaded_file(
        uploaded_file,
        allowed_extensions=DOCUMENT_EXTENSIONS,
        max_size_bytes=max_size_bytes,
        field_name=field_name,
        school_slug=school_slug,
    )


def validate_lesson_material_upload(
    uploaded_file,
    *,
    max_size_bytes: int = MAX_MATERIAL_SIZE_BYTES,
    field_name: Optional[str] = None,
    school_slug: Optional[str] = None,
):
    return validate_uploaded_file(
        uploaded_file,
        allowed_extensions=LESSON_MATERIAL_EXTENSIONS,
        max_size_bytes=max_size_bytes,
        field_name=field_name,
        school_slug=school_slug,
    )


def decode_and_validate_base64_image(
    base64_str: str,
    *,
    school_slug: Optional[str] = None,
    max_size_bytes: int = MAX_IMAGE_SIZE_BYTES,
) -> Optional[ContentFile]:
    """Safely decode a base64 image string and validate magic bytes, dimensions, and size."""
    if not base64_str or not isinstance(base64_str, str):
        return None
    raw_b64 = base64_str
    ext = '.jpg'
    if ';base64,' in base64_str:
        header, raw_b64 = base64_str.split(';base64,', 1)
        header_low = header.lower()
        if 'image/png' in header_low:
            ext = '.png'
        elif 'image/webp' in header_low:
            ext = '.webp'
        elif 'image/jpeg' in header_low or 'image/jpg' in header_low:
            ext = '.jpg'
        else:
            return None
    try:
        raw_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception:
        return None

    if not raw_bytes or len(raw_bytes) > max_size_bytes:
        return None

    # Infer actual extension from magic bytes so Pillow format check matches
    if raw_bytes.startswith(_PNG_MAGIC):
        ext = '.png'
    elif raw_bytes.startswith(_JPEG_MAGIC):
        ext = '.jpg'
    elif len(raw_bytes) >= 12 and raw_bytes[:4] == b'RIFF' and raw_bytes[8:12] == b'WEBP':
        ext = '.webp'
    else:
        return None

    content = ContentFile(raw_bytes, name=f'upload{ext}')
    try:
        validate_image_upload(content, max_size_bytes=max_size_bytes, school_slug=school_slug)
    except (DRFValidationError, DjangoValidationError):
        return None
    return content


# ── Safe Storage Lifecycle ────────────────────────────────────────────────────

def safe_delete_storage_file(storage, file_name: str) -> bool:
    """Safely delete an object from storage without raising on missing files."""
    if not storage or not file_name:
        return False
    try:
        if storage.exists(file_name):
            storage.delete(file_name)
            return True
    except Exception as exc:
        logger.warning('Failed to delete storage object %s: %s', file_name, exc)
    return False


def schedule_storage_cleanup(storage, file_name: str) -> None:
    """Delete an old/orphaned storage object after DB commit (never before)."""
    if not storage or not file_name:
        return
    transaction.on_commit(lambda: safe_delete_storage_file(storage, file_name))


def replace_model_file(instance, field_name: str, new_file, *, extra_update_fields=None) -> str:
    """
    Atomically replace a FileField/ImageField on `instance`:
    - Saves the new file and DB record first.
    - Only deletes the previous storage object AFTER commit succeeds.
    - If DB save fails after writing the new object, cleans up the new orphan.
    """
    old_field = getattr(instance, field_name, None)
    old_name = getattr(old_field, 'name', '') or ''
    storage = getattr(old_field, 'storage', None)

    update_fields = [field_name]
    if extra_update_fields:
        update_fields.extend(f for f in extra_update_fields if f not in update_fields)

    try:
        with transaction.atomic():
            setattr(instance, field_name, new_file)
            instance.save(update_fields=update_fields)
            new_field = getattr(instance, field_name, None)
            new_name = getattr(new_field, 'name', '') or ''
            if storage is None and new_field is not None:
                storage = getattr(new_field, 'storage', None)
            if old_name and old_name != new_name:
                schedule_storage_cleanup(storage, old_name)
            return new_name
    except Exception:
        # If Django already wrote a new file to storage before DB commit failed, remove the orphan
        failed_field = getattr(instance, field_name, None)
        failed_name = getattr(failed_field, 'name', '') or ''
        failed_storage = getattr(failed_field, 'storage', None) or storage
        if failed_name and failed_name != old_name:
            safe_delete_storage_file(failed_storage, failed_name)
        raise


# ── Private Signed Download Tokens ────────────────────────────────────────────
_MEDIA_SIGNER_SALT = 'skulify.private.media.download.v1'


def _file_name_digest(file_name: str) -> str:
    return hashlib.sha256((file_name or '').encode('utf-8')).hexdigest()[:16]


def build_signed_media_token(
    *,
    resource_type: str,
    object_id: str,
    field_name: str,
    school_id: Optional[str],
    user_id: str,
    file_name: str = '',
) -> str:
    signer = TimestampSigner(salt=_MEDIA_SIGNER_SALT)
    file_hash = _file_name_digest(file_name) if file_name else ''
    payload = f'{resource_type}:{object_id}:{field_name}:{school_id or ""}:{user_id}:{file_hash}'
    return signer.sign(payload)


def verify_signed_media_token(token: str, *, max_age: int = DEFAULT_SIGNED_URL_EXPIRY) -> dict:
    signer = TimestampSigner(salt=_MEDIA_SIGNER_SALT)
    unsigned = signer.unsign(token, max_age=max_age)
    parts = unsigned.split(':')
    if len(parts) != 6:
        raise BadSignature('Malformed media download token.')
    return {
        'resource_type': parts[0],
        'object_id': parts[1],
        'field_name': parts[2],
        'school_id': parts[3] or None,
        'user_id': parts[4],
        'file_hash': parts[5],
    }


def token_matches_file(claims: dict, file_name: str) -> bool:
    expected = claims.get('file_hash') or ''
    if not expected:
        return True
    return hmac.compare_digest(expected, _file_name_digest(file_name))


def generate_private_download_url(
    request,
    *,
    field_file,
    resource_type: str,
    object_id: str,
    field_name: str,
    school_id: Optional[str],
    user_id: str,
    expire_seconds: int = DEFAULT_SIGNED_URL_EXPIRY,
) -> dict:
    """
    Generate a time-limited authorized download URL for a private file:
    - On S3MediaStorage: returns a SigV4 presigned URL with `expire=expire_seconds`.
    - On local FileSystemStorage: returns a TimestampSigner-protected backend URL.
    Raises FileNotFoundError if the underlying storage object is missing.
    """
    if not field_file or not getattr(field_file, 'name', None):
        raise FileNotFoundError('No file attached to this record.')

    storage = field_file.storage
    if not storage.exists(field_file.name):
        raise FileNotFoundError('Stored file is missing or unavailable.')

    filename = os.path.basename(field_file.name)

    if getattr(settings, 'USE_S3_STORAGE', False) or hasattr(storage, 'bucket_name'):
        try:
            url = storage.url(field_file.name, expire=expire_seconds)
        except TypeError:
            url = storage.url(field_file.name)
        return {
            'download_url': url,
            'expires_in': expire_seconds,
            'filename': filename,
            'storage': 's3',
        }

    token = build_signed_media_token(
        resource_type=resource_type,
        object_id=str(object_id),
        field_name=field_name,
        school_id=str(school_id) if school_id else None,
        user_id=str(user_id),
        file_name=field_file.name,
    )
    rel_url = f'/api/tenant/media/download/?token={token}'
    full_url = request.build_absolute_uri(rel_url) if request else rel_url
    return {
        'download_url': full_url,
        'expires_in': expire_seconds,
        'filename': filename,
        'storage': 'local',
    }
