import logging
from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3, default_retry_delay=30)
def send_portal_email_task(self, subject: str, message: str, recipient_list: list, from_email: str = None):
    """Asynchronous Celery task for sending transactional Skulify portal emails."""
    try:
        send_mail(
            subject=subject,
            message=message,
            from_email=from_email or getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@skulify.app'),
            recipient_list=recipient_list,
            fail_silently=False,
        )
    except Exception as exc:
        logger.warning('Email delivery attempt failed (%s); retrying...', exc)
        raise self.retry(exc=exc)


def dispatch_portal_email(subject: str, message: str, recipient_list: list, from_email: str = None):
    """
    Dispatch an email asynchronously via Celery when running in live server mode,
    or synchronously under test mail backends (`locmem`) or if the broker is unreachable.
    """
    sender = from_email or getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@skulify.app')
    email_backend = getattr(settings, 'EMAIL_BACKEND', '')

    if 'locmem' in email_backend or getattr(settings, 'CELERY_TASK_ALWAYS_EAGER', False):
        send_mail(
            subject=subject,
            message=message,
            from_email=sender,
            recipient_list=recipient_list,
            fail_silently=True,
        )
        return

    try:
        send_portal_email_task.delay(subject, message, recipient_list, sender)
    except Exception as exc:
        logger.warning('Celery broker unavailable (%s); falling back to synchronous send_mail.', exc)
        try:
            send_mail(
                subject=subject,
                message=message,
                from_email=sender,
                recipient_list=recipient_list,
                fail_silently=True,
            )
        except Exception:
            pass
