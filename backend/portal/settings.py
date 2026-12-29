"""
Django settings for portal project.
"""
import os
from pathlib import Path
from datetime import timedelta
from decouple import config, Csv

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

from django.core.exceptions import ImproperlyConfigured

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = config('SECRET_KEY')

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = config('DEBUG', default=False, cast=bool)

# Production security check
if not DEBUG and ('django-insecure' in SECRET_KEY or len(SECRET_KEY) < 32):
    raise ImproperlyConfigured(
        "A secure, unpredictable SECRET_KEY of at least 32 characters must be set when DEBUG is False."
    )

# ALLOWED_HOSTS
ALLOWED_HOSTS = [h.strip() for h in config('ALLOWED_HOSTS', cast=Csv(), default='localhost,127.0.0.1,backend,0.0.0.0')]

# Application definition
INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    
    # Third Party Apps
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
    
    # Local Apps
    'tenants',
    'accounts',
    'academics',
    'finance',
    'attendance',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'accounts.middleware.ActiveUserMiddleware',
    'tenants.middleware.TenantMiddleware',
    'tenants.middleware.AuditLogMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'portal.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'portal.wsgi.application'

# Database
import socket

def resolve_db_host():
    configured_host = config('DB_HOST', default='127.0.0.1')
    if configured_host == 'db':
        try:
            socket.gethostbyname('db')
        except socket.gaierror:
            return '127.0.0.1'
    return configured_host

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': config('DB_NAME', default='pry_school_portal'),
        'USER': config('DB_USER', default='portal_user'),
        'PASSWORD': config('DB_PASSWORD', default='portal_secure_password'),
        'HOST': resolve_db_host(),
        'PORT': config('DB_PORT', default='5432'),
    }
}

AUTH_USER_MODEL = 'accounts.User'

# CORS Configuration
CORS_ALLOWED_ORIGINS = [o.strip() for o in config(
    'CORS_ALLOWED_ORIGINS',
    cast=Csv(),
    default='http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174'
)]

CORS_ALLOW_CREDENTIALS = True

from corsheaders.defaults import default_headers
CORS_ALLOW_HEADERS = list(default_headers) + [
    'x-school-slug',
    'x-tenant-slug',
]

# Cookie security settings & Proxy SSL
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
USE_X_FORWARDED_HOST = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = 'DENY'

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SECURE = not DEBUG

if not DEBUG:
    SECURE_SSL_REDIRECT = config('SECURE_SSL_REDIRECT', default=False, cast=bool)
    SECURE_HSTS_SECONDS = config('SECURE_HSTS_SECONDS', default=31536000, cast=int)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True

# CSRF Trusted Origins
_extra_csrf = config("CSRF_TRUSTED_ORIGINS", default="")
CSRF_TRUSTED_ORIGINS = [
    o.strip() for o in _extra_csrf.split(',') if o.strip()
]
if DEBUG:
    CSRF_TRUSTED_ORIGINS += [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ]




# Media files & optional S3-compatible object storage
# (Cloudflare R2, Backblaze B2, Supabase Storage, AWS S3, or MinIO)
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

S3_BUCKET_NAME = config('S3_BUCKET_NAME', default='').strip()
S3_ACCESS_KEY_ID = config('S3_ACCESS_KEY_ID', default='').strip()
S3_SECRET_ACCESS_KEY = config('S3_SECRET_ACCESS_KEY', default='').strip()
S3_ENDPOINT_URL = config('S3_ENDPOINT_URL', default='').strip()
S3_REGION_NAME = config('S3_REGION_NAME', default='auto').strip()
S3_CUSTOM_DOMAIN = config('S3_CUSTOM_DOMAIN', default='').strip()
S3_QUERYSTRING_AUTH = config('S3_QUERYSTRING_AUTH', default=True, cast=bool)
S3_QUERYSTRING_EXPIRE = config('S3_QUERYSTRING_EXPIRE', default=900, cast=int)
S3_ADDRESSING_STYLE = config('S3_ADDRESSING_STYLE', default='path').strip()
S3_LOCATION = config('S3_LOCATION', default='media').strip()

USE_S3_STORAGE = bool(S3_BUCKET_NAME and S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY)

if USE_S3_STORAGE:
    INSTALLED_APPS += ['storages']
    AWS_STORAGE_BUCKET_NAME = S3_BUCKET_NAME
    AWS_ACCESS_KEY_ID = S3_ACCESS_KEY_ID
    AWS_SECRET_ACCESS_KEY = S3_SECRET_ACCESS_KEY
    AWS_S3_ENDPOINT_URL = S3_ENDPOINT_URL or None
    AWS_S3_REGION_NAME = S3_REGION_NAME
    AWS_S3_CUSTOM_DOMAIN = None if S3_QUERYSTRING_AUTH else (S3_CUSTOM_DOMAIN or None)
    AWS_QUERYSTRING_AUTH = S3_QUERYSTRING_AUTH
    AWS_QUERYSTRING_EXPIRE = S3_QUERYSTRING_EXPIRE
    AWS_S3_ADDRESSING_STYLE = S3_ADDRESSING_STYLE
    AWS_S3_SIGNATURE_VERSION = 's3v4'
    AWS_DEFAULT_ACL = None
    AWS_S3_OBJECT_PARAMETERS = {'CacheControl': 'max-age=86400'}
    STORAGES = {
        'default': {
            'BACKEND': 'portal.storage.S3MediaStorage',
        },
        'staticfiles': {
            'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage',
        },
    }
    if S3_CUSTOM_DOMAIN:
        MEDIA_URL = f'https://{S3_CUSTOM_DOMAIN}/{S3_LOCATION}/'
else:
    STORAGES = {
        'default': {
            'BACKEND': 'django.core.files.storage.FileSystemStorage',
        },
        'staticfiles': {
            'BACKEND': 'django.contrib.staticfiles.storage.StaticFilesStorage',
        },
    }

# Static files
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

# Upload limits (support base64 photos in enrollment requests and file uploads)
DATA_UPLOAD_MAX_MEMORY_SIZE = 26214400  # 25 MB (Django default is 2.5 MB)
FILE_UPLOAD_MAX_MEMORY_SIZE = 26214400  # 25 MB

# REST Framework - CHANGED TO JWT
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',  # Changed from SessionAuthentication
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_PAGINATION_CLASS': 'portal.pagination.StandardResultsSetPagination',
    'PAGE_SIZE': 20,
    # ── Rate limiting ─────────────────────────────────────────────────────────
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon':           '60/min',    # global anon safety net
        'user':           '300/min',   # global authenticated safety net
        'login':          '5/min',     # per-IP on the login endpoint
        'otp_request':    '3/hour',    # per-IP: request a password-reset OTP
        'otp_verify':     '5/hour',    # per-IP: submit OTP + new password
        'enrollment':     '10/hour',   # per-IP: submit an enrollment request
    },
}

# JWT Settings
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=15),  # Changed from minutes to hours
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': True,  # Changed to True
    'ALGORITHM': 'HS256',
    'SIGNING_KEY': SECRET_KEY,
    'AUTH_HEADER_TYPES': ('Bearer',),
}

# Redis Cache
def _resolve_redis_url(raw_url: str) -> str:
    if '://redis:' in raw_url:
        try:
            socket.gethostbyname('redis')
        except socket.gaierror:
            return raw_url.replace('://redis:', '://127.0.0.1:')
    return raw_url

CACHES = {
    'default': {
        'BACKEND': 'django_redis.cache.RedisCache',
        'LOCATION': _resolve_redis_url(config('REDIS_URL', default='redis://redis:6379/1')),
        'OPTIONS': {
            'CLIENT_CLASS': 'django_redis.client.DefaultClient',
        }
    }
}

# Celery Configuration
CELERY_BROKER_URL = _resolve_redis_url(config('CELERY_BROKER_URL', default='redis://redis:6379/0'))
CELERY_RESULT_BACKEND = _resolve_redis_url(config('CELERY_RESULT_BACKEND', default='redis://redis:6379/0'))
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = 'Africa/Lagos'  # Changed from UTC
# Suppress Celery 6.0 deprecation warning — keep retrying broker connections on startup
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

# Internationalization
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Africa/Lagos'
USE_I18N = True
USE_TZ = True

# Default primary key field type
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# ── Email Configuration ───────────────────────────────────────────────────────
# Uses console backend by default (OTPs print to Docker logs).
# Set EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend in .env for production.
EMAIL_BACKEND = config('EMAIL_BACKEND', default='django.core.mail.backends.console.EmailBackend')
EMAIL_HOST = config('EMAIL_HOST', default='smtp.gmail.com')
EMAIL_PORT = config('EMAIL_PORT', default=587, cast=int)
EMAIL_USE_TLS = config('EMAIL_USE_TLS', default=True, cast=bool)
EMAIL_HOST_USER = config('EMAIL_HOST_USER', default='')
EMAIL_HOST_PASSWORD = config('EMAIL_HOST_PASSWORD', default='')
DEFAULT_FROM_EMAIL = config('DEFAULT_FROM_EMAIL', default='noreply@skulify.edu')

# Paystack API Keys
PAYSTACK_SECRET_KEY = config('PAYSTACK_SECRET_KEY', default='')
PAYSTACK_PUBLIC_KEY = config('PAYSTACK_PUBLIC_KEY', default='')

# Frontend base URL (used for login links in emails)
FRONTEND_URL = config('FRONTEND_URL', default='http://localhost:5173')
