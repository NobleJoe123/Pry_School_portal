from django.conf import settings
from storages.backends.s3 import S3Storage


class S3MediaStorage(S3Storage):
    """
    S3-compatible media storage supporting Cloudflare R2, AWS S3,
    Backblaze B2, Supabase Storage, and self-hosted MinIO.

    Handles images, PDFs, Office documents, and videos natively with
    unique filenames (`file_overwrite = False`) and tenant-safe paths.
    """

    file_overwrite = False
    default_acl = None

    def __init__(self, **options):
        options.setdefault('bucket_name', getattr(settings, 'S3_BUCKET_NAME', None))
        options.setdefault('access_key', getattr(settings, 'S3_ACCESS_KEY_ID', None))
        options.setdefault('secret_key', getattr(settings, 'S3_SECRET_ACCESS_KEY', None))
        options.setdefault('endpoint_url', getattr(settings, 'S3_ENDPOINT_URL', None) or None)
        options.setdefault('region_name', getattr(settings, 'S3_REGION_NAME', 'auto'))
        querystring_auth = options.setdefault('querystring_auth', getattr(settings, 'S3_QUERYSTRING_AUTH', True))
        options.setdefault('querystring_expire', int(getattr(settings, 'S3_QUERYSTRING_EXPIRE', 900)))
        # django-storages skips presigned URL signing when custom_domain is set.
        # Only attach custom_domain when querystring_auth is explicitly disabled (public CDN).
        if not querystring_auth:
            options.setdefault('custom_domain', getattr(settings, 'S3_CUSTOM_DOMAIN', None) or None)
        else:
            options.setdefault('custom_domain', None)
        options.setdefault('addressing_style', getattr(settings, 'S3_ADDRESSING_STYLE', 'path'))
        options.setdefault('location', getattr(settings, 'S3_LOCATION', 'media'))
        options.setdefault('signature_version', 's3v4')
        super().__init__(**options)
