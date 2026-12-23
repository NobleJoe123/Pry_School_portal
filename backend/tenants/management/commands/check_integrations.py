import os
from django.conf import settings
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = 'Check connectivity and configuration status for Cloudinary, Paystack, SMTP, Redis, and Database.'

    def handle(self, *args, **options):
        self.stdout.write(self.style.MIGRATE_HEADING('\n=== Skulify Integration Health Check ===\n'))

        # 1. Database
        try:
            from django.db import connection
            with connection.cursor() as cursor:
                cursor.execute('SELECT 1')
            self.stdout.write(self.style.SUCCESS('[OK]   PostgreSQL: Connected'))
        except Exception as exc:
            self.stdout.write(self.style.ERROR(f'[FAIL] PostgreSQL: {exc}'))

        # 2. Redis / Cache
        try:
            from django.core.cache import cache
            cache.set('_skulify_health', 'ok', timeout=5)
            val = cache.get('_skulify_health')
            if val == 'ok':
                self.stdout.write(self.style.SUCCESS('[OK]   Redis Cache: Connected'))
            else:
                self.stdout.write(self.style.WARNING('[WARN] Redis Cache: Unexpected response'))
        except Exception as exc:
            self.stdout.write(self.style.ERROR(f'[FAIL] Redis Cache: {exc}'))

        # 3. S3-Compatible Object Storage (Cloudflare R2 / S3 / B2 / MinIO / Supabase)
        if getattr(settings, 'USE_S3_STORAGE', False):
            try:
                import boto3
                from botocore.config import Config

                client = boto3.client(
                    's3',
                    aws_access_key_id=settings.S3_ACCESS_KEY_ID,
                    aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY,
                    endpoint_url=settings.S3_ENDPOINT_URL or None,
                    region_name=settings.S3_REGION_NAME or 'auto',
                    config=Config(
                        signature_version='s3v4',
                        s3={'addressing_style': getattr(settings, 'S3_ADDRESSING_STYLE', 'path')},
                    ),
                )
                client.head_bucket(Bucket=settings.S3_BUCKET_NAME)
                endpoint_label = settings.S3_ENDPOINT_URL or 'AWS S3'
                self.stdout.write(self.style.SUCCESS(
                    f'[OK]   S3 Storage: Connected (bucket={settings.S3_BUCKET_NAME}, endpoint={endpoint_label})'
                ))
            except Exception as exc:
                self.stdout.write(self.style.ERROR(f'[FAIL] S3 Storage: {exc}'))
        else:
            self.stdout.write(self.style.WARNING(
                '[WARN] S3 Storage: Not configured (falling back to local FileSystemStorage). '
                'Set S3_BUCKET_NAME, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY (and S3_ENDPOINT_URL for R2/B2/MinIO/Supabase) in .env.'
            ))

        # 4. Paystack
        ps_pub = getattr(settings, 'PAYSTACK_PUBLIC_KEY', '') or os.getenv('PAYSTACK_PUBLIC_KEY', '')
        ps_sec = getattr(settings, 'PAYSTACK_SECRET_KEY', '') or os.getenv('PAYSTACK_SECRET_KEY', '')
        if ps_pub and ps_sec:
            mode = 'LIVE' if ps_sec.startswith('sk_live_') else 'TEST'
            self.stdout.write(self.style.SUCCESS(f'[OK]   Paystack: Configured ({mode} mode)'))
        else:
            self.stdout.write(self.style.WARNING(
                '[WARN] Paystack: Missing PAYSTACK_PUBLIC_KEY or PAYSTACK_SECRET_KEY in .env.'
            ))

        # 5. Email / SMTP
        backend = getattr(settings, 'EMAIL_BACKEND', '')
        email_user = getattr(settings, 'EMAIL_HOST_USER', '')
        email_pass = getattr(settings, 'EMAIL_HOST_PASSWORD', '')
        if 'console' in backend.lower():
            self.stdout.write(self.style.WARNING(
                f'[WARN] Email/SMTP: Using console backend ({backend}). '
                'Set EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend, EMAIL_HOST_USER, and EMAIL_HOST_PASSWORD for live delivery.'
            ))
        elif email_user and email_pass:
            self.stdout.write(self.style.SUCCESS(f'[OK]   Email/SMTP: Configured ({settings.EMAIL_HOST} as {email_user})'))
        else:
            self.stdout.write(self.style.WARNING('[WARN] Email/SMTP: SMTP backend enabled but credentials are empty.'))

        self.stdout.write('')
