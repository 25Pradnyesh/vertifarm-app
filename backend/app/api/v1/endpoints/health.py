import time
from typing import Any, Dict
from fastapi import APIRouter, Response, status
from pydantic import BaseModel
from app.core.config import settings
from app.db.session import db
from app.services.ai_service import ai_service

router = APIRouter()

class HealthResponse(BaseModel):
    status: str
    version: str
    environment: str
    timestamp: str

class ReadinessResponse(BaseModel):
    status: str
    timestamp: str
    subsystems: Dict[str, Any]

@router.get("", response_model=HealthResponse)
def get_health():
    return HealthResponse(
        status="healthy",
        version=settings.VERSION,
        environment=settings.ENVIRONMENT,
        timestamp=time.strftime("%Y-%m-%dT%H:%M:%SZ"),
    )

@router.get("/ready", response_model=ReadinessResponse)
def get_readiness(response: Response):
    ai_status = ai_service.get_readiness_status()
    db_accessible = hasattr(db, "farms") and len(db.farms) > 0
    is_ready = ai_status["ready"] and db_accessible

    if not is_ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return ReadinessResponse(
        status="ready" if is_ready else "not_ready",
        timestamp=time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        subsystems={
            "ai_pipeline": ai_status,
            "database": {"accessible": db_accessible},
            "mqtt": {"enabled": settings.MQTT_ENABLED},
        },
    )
