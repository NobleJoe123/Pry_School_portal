import os
from cloudinary_storage.storage import MediaCloudinaryStorage, RESOURCE_TYPES

IMAGE_EXTENSIONS = {
    '.jpg', '.jpeg', '.jpe', '.jpc', '.jp2', '.j2k',
    '.png', '.gif', '.webp', '.bmp', '.tif', '.tiff',
    '.ico', '.svg', '.avif', '.heic', '.heif',
}

VIDEO_EXTENSIONS = {
    '.mp4', '.webm', '.flv', '.mov', '.ogv',
    '.3gp', '.3g2', '.wmv', '.mpeg', '.mkv', '.avi',
}


class CloudinaryMediaStorage(MediaCloudinaryStorage):
    """
    Routes image uploads (including extensionless Cloudinary image public_ids)
    to Cloudinary's `image` resource type, videos to `video`, and non-image
    documents (e.g. PDFs, Word/Excel/PowerPoint files) to `raw`.
    """

    def _get_resource_type(self, name):
        ext = os.path.splitext(name or '')[1].lower()
        if not ext or ext in IMAGE_EXTENSIONS:
            return RESOURCE_TYPES['IMAGE']
        if ext in VIDEO_EXTENSIONS:
            return RESOURCE_TYPES['VIDEO']
        return RESOURCE_TYPES['RAW']
