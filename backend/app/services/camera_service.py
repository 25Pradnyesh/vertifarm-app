from collections.abc import Callable
import uuid

from fastapi import HTTPException, status

from app.core.config import settings
from app.db.session import db
from app.models.domain import CameraCapture, Farm, Sensor
from app.schemas.scan import ScanDiagnosisResponse
from app.services.ai_service import ai_service

CAMERA_UPLOADS_PATH = "/uploads"
CAMERA_UPLOADS_NAME = "camera_uploads"
IMAGE_EXTENSIONS = frozenset({".jpg", ".jpeg", ".png", ".webp"})


def validate_image_payload(contents: bytes) -> str:
    """Validate the size and signature and return the detected image extension."""
    if not contents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Empty file uploaded. Please upload a valid image.",
        )

    if len(contents) > settings.AI_MAX_UPLOAD_SIZE_BYTES:
        max_mb = settings.AI_MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Uploaded file exceeds maximum permitted size of {max_mb} MB.",
        )

    if len(contents) < 12:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image decoding failed: File is too small to be a valid image.",
        )

    if contents.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if contents.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if contents.startswith(b"RIFF") and contents[8:12] == b"WEBP":
        return ".webp"

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Image decoding failed: Unsupported image format. Allowed formats are JPEG, PNG, and WEBP.",
    )


def get_camera_registration(camera_id: str) -> tuple[Sensor, Farm]:
    sensor = db.sensors.get(camera_id)
    if sensor is None:
        raise HTTPException(status_code=404, detail="Camera is not registered as a sensor.")
    farm = db.farms.get(sensor.farm_id)
    if farm is None:
        raise HTTPException(status_code=404, detail="Camera is not registered to an existing farm.")
    return sensor, farm


def save_and_diagnose_image(
    contents: bytes,
    *,
    user_id: str,
    farm_id: str,
    filename: str | None = None,
    request_id: str | None = None,
    capture_id: str | None = None,
    jpeg_only: bool = False,
    image_url_for: Callable[[str], str] | None = None,
) -> ScanDiagnosisResponse:
    extension = validate_image_payload(contents)
    if jpeg_only and extension != ".jpg":
        raise HTTPException(status_code=400, detail="Expected a JPEG image.")

    image_id = capture_id or f"scan-{uuid.uuid4().hex}"
    path = settings.CAMERA_UPLOAD_DIR / f"{image_id}{extension}"
    image_url = image_url_for(path.name) if image_url_for else f"{CAMERA_UPLOADS_PATH}/{path.name}"
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        path.write_bytes(contents)
        return ai_service.diagnose_image(
            image_bytes=contents,
            filename=filename or path.name,
            user_id=user_id,
            farm_id=farm_id,
            image_url=image_url,
            request_id=request_id,
        )
    except Exception:
        path.unlink(missing_ok=True)
        raise


def save_and_diagnose_camera_image(
    contents: bytes,
    sensor: Sensor,
    farm: Farm,
    timestamp: str,
    *,
    jpeg_only: bool = False,
    image_url_for: Callable[[str], str] | None = None,
) -> ScanDiagnosisResponse:
    capture_id = f"capture-{uuid.uuid4().hex}"
    diagnosis = save_and_diagnose_image(
        contents,
        user_id=farm.owner_id,
        farm_id=farm.id,
        capture_id=capture_id,
        jpeg_only=jpeg_only,
        image_url_for=image_url_for,
    )
    db.camera_captures[capture_id] = CameraCapture(
        id=capture_id,
        camera_id=sensor.id,
        farm_id=farm.id,
        zone_name=sensor.zone_name,
        image_url=diagnosis.imageUrl,
        timestamp=timestamp,
    )
    return diagnosis
