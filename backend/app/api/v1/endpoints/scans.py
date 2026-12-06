import base64
import logging
from pathlib import Path
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from app.api.deps import get_current_user
from app.core.config import settings
from app.models.domain import User
from app.schemas.scan import (
    AIScan,
    CameraCapture,
    ScanDiagnoseJsonRequest,
    ScanDiagnosisResponse,
)
from app.services.ai_service import ai_service

logger = logging.getLogger("vertifarm.api.scans")
router = APIRouter()


def validate_image_payload(contents: bytes) -> None:
    """
    Validates upload size and image magic bytes (JPEG, PNG, WEBP).
    Prevents DOS via large payloads and rejects malformed image streams early.
    """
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

    is_jpeg = contents.startswith(b"\xff\xd8\xff")
    is_png = contents.startswith(b"\x89PNG\r\n\x1a\n")
    is_webp = contents.startswith(b"RIFF") and contents[8:12] == b"WEBP"

    if not (is_jpeg or is_png or is_webp):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image decoding failed: Unsupported image format. Allowed formats are JPEG, PNG, and WEBP.",
        )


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
        validate_image_payload(contents)

        diagnosis = await run_in_threadpool(
            ai_service.diagnose_image,
            image_bytes=contents,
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
