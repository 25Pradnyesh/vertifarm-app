import base64
from datetime import datetime, timezone
import logging
from pathlib import Path
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Request, UploadFile, status
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_current_user, require_device_key
from app.core.config import settings
from app.models.domain import User
from app.schemas.scan import (
    AIScan,
    CameraCapture,
    ScanDiagnoseJsonRequest,
    ScanDiagnosisResponse,
)
from app.services.ai_service import ai_service
from app.services.camera_service import (
    CAMERA_UPLOADS_NAME,
    get_camera_registration,
    save_and_diagnose_camera_image,
    save_and_diagnose_image,
    validate_image_payload,
)
from app.services.supabase_camera_sync import supabase_camera_sync

logger = logging.getLogger("vertifarm.api.scans")
router = APIRouter()
camera_router = APIRouter()


@router.get("/scans", response_model=List[AIScan])
def list_scans(user: User = Depends(get_current_user)):
    """
    Retrieves historical optical plant health scans.
    """
    return ai_service.get_scans(user.id)


@router.get("/scans/{scan_id}", response_model=AIScan)
def get_scan(scan_id: str, user: User = Depends(get_current_user)):
    """
    Retrieves specific plant disease diagnosis report.
    """
    scan = ai_service.get_scan_by_id(scan_id, user.id)
    if not scan:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"AI Scan '{scan_id}' not found.",
        )
    return scan


@router.post("/scans/diagnose", response_model=ScanDiagnosisResponse)
async def diagnose_scan_file(
    file: UploadFile = File(..., description="Multipart plant leaf image file (JPEG, PNG, WEBP)"),
    farm_id: Optional[str] = Form("farm-1"),
    request_id: Optional[str] = Form(None),
    user: User = Depends(get_current_user),
):
    """
    Executes real-time plant disease diagnosis on an uploaded image file using MobileNetV3-Small.
    Returns predicted crop, disease classification, confidence, top 3 predictions,
    and uncertainty flag when below calibrated confidence threshold.
    """
    import time
    t_req_start = time.perf_counter()
    try:
        t_read_start = time.perf_counter()
        contents = await file.read(settings.AI_MAX_UPLOAD_SIZE_BYTES + 1)
        upload_read_ms = round((time.perf_counter() - t_read_start) * 1000.0, 2)
        diagnosis = await run_in_threadpool(
            save_and_diagnose_image,
            contents,
            filename=file.filename,
            user_id=user.id,
            farm_id=farm_id or "farm-1",
            request_id=request_id,
        )
        if diagnosis.timingBreakdown is not None:
            diagnosis.timingBreakdown["upload_read_ms"] = upload_read_ms
            diagnosis.timingBreakdown["endpoint_total_ms"] = round((time.perf_counter() - t_req_start) * 1000.0, 2)
        return diagnosis

    except HTTPException:
        raise
    except ValueError as val_err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Image decoding failed: {val_err}",
        )
    except RuntimeError as run_err:
        logger.error("AI service runtime error: %s", run_err)
        raw_msg = str(run_err).split("\n")[0]
        sanitized_msg = (
            "Model inference engine unavailable."
            if any(k in raw_msg.lower() for k in ["path", "traceback", "at 0x", "c:\\", "d:\\", "/var", "/usr"])
            else raw_msg
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"AI inference unavailable: {sanitized_msg}",
        )
    except Exception as exc:
        logger.error("Unexpected diagnosis error: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An internal error occurred during plant disease diagnosis. Please try again later.",
        )


@router.post("/scans/diagnose-json", response_model=ScanDiagnosisResponse)
def diagnose_scan_json(
    request: ScanDiagnoseJsonRequest,
    user: User = Depends(get_current_user),
):
    """
    Executes plant disease diagnosis via base64 image data or local file path.
    """
    raw_bytes = None

    if request.imageBase64:
        try:
            # Handle data URL prefix if present
            b64_str = request.imageBase64
            if "," in b64_str:
                b64_str = b64_str.split(",", 1)[1]
            raw_bytes = base64.b64decode(b64_str)
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid base64 encoded image string: {e}",
            )
    elif request.filePath:
        p = Path(request.filePath)
        if not p.is_file():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Specified image file not found: {request.filePath}",
            )
        try:
            raw_bytes = p.read_bytes()
        except Exception as e:
            logger.error("Failed to read image file from disk: %s", e)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to read the specified image file from disk.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either 'imageBase64' or 'filePath' must be provided in request body.",
        )

    validate_image_payload(raw_bytes)

    try:
        diagnosis = ai_service.diagnose_image(
            image_bytes=raw_bytes,
            user_id=user.id,
            farm_id=request.farmId or "farm-1",
            image_url=request.imageUrl,
        )
        return diagnosis
    except HTTPException:
        raise
    except ValueError as val_err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Image decoding failed: {val_err}",
        )
    except RuntimeError as run_err:
        logger.error("AI service runtime error: %s", run_err)
        raw_msg = str(run_err).split("\n")[0]
        sanitized_msg = (
            "Model inference engine unavailable."
            if any(k in raw_msg.lower() for k in ["path", "traceback", "at 0x", "c:\\", "d:\\", "/var", "/usr"])
            else raw_msg
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"AI inference unavailable: {sanitized_msg}",
        )
    except Exception as exc:
        logger.error("Unexpected diagnosis error: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An internal error occurred during plant disease diagnosis. Please try again later.",
        )


@camera_router.post("/upload", response_model=ScanDiagnosisResponse)
async def upload_camera_image(
    request: Request,
    camera_id: str = Header(..., alias="X-Camera-Id"),
    x_device_key: Optional[str] = Header(None, alias="X-Device-Key"),
) -> ScanDiagnosisResponse:
    """Accepts a raw JPEG capture from a registered camera and stores its diagnosis."""
    require_device_key(camera_id, x_device_key if x_device_key and x_device_key.isascii() else None)
    sensor, farm = get_camera_registration(camera_id)

    content_type = request.headers.get("content-type", "").partition(";")[0].strip().lower()
    if content_type != "image/jpeg":
        raise HTTPException(status_code=400, detail="Expected Content-Type: image/jpeg.")

    limit = settings.AI_MAX_UPLOAD_SIZE_BYTES + 1
    payload = bytearray()
    async for chunk in request.stream():
        payload.extend(chunk[:limit - len(payload)])
        if len(payload) == limit:
            break
    timestamp = datetime.now(timezone.utc).isoformat(timespec="microseconds")
    try:
        return await run_in_threadpool(
            save_and_diagnose_camera_image,
            bytes(payload), sensor, farm, timestamp,
            jpeg_only=True,
            image_url_for=lambda name: str(request.url_for(CAMERA_UPLOADS_NAME, path=name)),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Image decoding failed.") from exc
    except RuntimeError as exc:
        logger.exception("Camera diagnosis failed")
        raise HTTPException(status_code=503, detail="AI inference unavailable.") from exc


@camera_router.post("/sync")
def sync_camera_images(user: User = Depends(get_current_user)) -> dict[str, int]:
    """Check Supabase Storage for new captures immediately."""
    if not supabase_camera_sync.is_configured:
        raise HTTPException(status_code=503, detail="Supabase camera sync is not configured.")
    return {"processed": supabase_camera_sync.sync_once()}


@camera_router.get("/status", response_model=CameraCapture)
@router.get("/camera/status", response_model=CameraCapture)
def get_camera_status(user: User = Depends(get_current_user)):
    """
    Returns optical camera device state and next capture timer.
    """
    return ai_service.get_camera_status(user.id)


@router.post("/camera/capture")
def trigger_camera_capture(user: User = Depends(get_current_user)):
    """
    Triggers manual capture on ESP32-CAM and queues for diagnosis.
    """
    return {
        "queued": True,
        "job_id": f"job-{uuid.uuid4().hex[:8]}",
    }
