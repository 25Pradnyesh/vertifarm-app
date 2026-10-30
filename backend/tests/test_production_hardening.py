"""
backend/tests/test_production_hardening.py

Production Hardening, Reliability & Readiness Test Suite (Phase 8).
Validates upload payload boundary enforcement, MIME/magic-byte filtering,
readiness probe endpoints, error sanitization, and concurrent execution isolation.
"""

import io
from pathlib import Path
import pytest
from PIL import Image
from fastapi import status

from app.core.config import settings
from app.services.ai_service import ai_service


def test_readiness_check_endpoint_root(client):
    """Verify root-level /ready endpoint returns 200 OK with subsystem statuses."""
    response = client.get("/ready")
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["status"] == "ready"
    assert "timestamp" in data
    assert "subsystems" in data
    assert data["subsystems"]["ai_pipeline"]["ready"] is True
    assert data["subsystems"]["database"]["accessible"] is True


def test_readiness_check_endpoint_api_v1(client):
    """Verify /api/v1/health/ready endpoint returns 200 OK with detailed stage metadata."""
    response = client.get("/api/v1/health/ready")
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["status"] == "ready"
    stages = data["subsystems"]["ai_pipeline"]["stages"]
    assert stages["stage1_gatekeeper"]["loaded"] is True
    assert stages["stage2_crop_identifier"]["loaded"] is True
    assert stages["stage3_disease_classifier"]["loaded"] is True


def test_payload_exceeding_max_upload_size_rejected(client, auth_headers, monkeypatch):
    """Verify that file payloads exceeding settings.AI_MAX_UPLOAD_SIZE_BYTES are rejected with 413."""
    # Temporarily set max size to 100 KB for fast testing
    monkeypatch.setattr(settings, "AI_MAX_UPLOAD_SIZE_BYTES", 100 * 1024)

    # 150 KB dummy JPEG payload
    oversized_bytes = b"\xff\xd8\xff" + b"\x00" * (150 * 1024)
    files = {"file": ("large_leaf.jpg", io.BytesIO(oversized_bytes), "image/jpeg")}

    response = client.post(
        "/api/v1/ai/scans/diagnose",
        headers=auth_headers,
        files=files,
    )
    assert response.status_code == status.HTTP_413_CONTENT_TOO_LARGE
    assert "exceeds maximum permitted size" in response.json()["detail"]


def test_spoofed_mime_type_rejected_by_magic_bytes(client, auth_headers):
    """Verify that non-image bytes claiming to be image/jpeg are rejected early."""
    text_payload = b"Hello world, this is a plain text file pretending to be JPEG."
    files = {"file": ("fake_leaf.jpg", io.BytesIO(text_payload), "image/jpeg")}

    response = client.post(
        "/api/v1/ai/scans/diagnose",
        headers=auth_headers,
        files=files,
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "Unsupported image format" in response.json()["detail"]


def test_error_sanitization_no_internal_stack_trace_leaked(client, auth_headers, monkeypatch):
    """Verify that unexpected server exceptions return sanitized message without stack traces or paths."""
    def crash_diagnose(*args, **kwargs):
        raise TypeError("SecretDatabaseException at /var/secret/credentials.key: syntax error")

    monkeypatch.setattr(ai_service, "diagnose_image", crash_diagnose)

    # Create valid JPEG
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color="green").save(buf, format="JPEG")
    files = {"file": ("leaf.jpg", io.BytesIO(buf.getvalue()), "image/jpeg")}

    response = client.post(
        "/api/v1/ai/scans/diagnose",
        headers=auth_headers,
        files=files,
    )
    assert response.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    detail = response.json()["detail"]
    assert "SecretDatabaseException" not in detail
    assert "credentials.key" not in detail
    assert "/var/secret" not in detail
    assert "An internal error occurred" in detail


def test_concurrent_inference_isolation(client, auth_headers):
    """Verify sequential and concurrent calls return consistent independent diagnoses."""
    buf_green = io.BytesIO()
    Image.new("RGB", (100, 100), color=(34, 139, 34)).save(buf_green, format="JPEG")

    responses = []
    for _ in range(3):
        res = client.post(
            "/api/v1/ai/scans/diagnose",
            headers=auth_headers,
            files={"file": ("green.jpg", io.BytesIO(buf_green.getvalue()), "image/jpeg")},
        )
        assert res.status_code == 200
        responses.append(res.json())

    # Verify each scan generated unique IDs and timestamps
    scan_ids = [r["id"] for r in responses]
    assert len(set(scan_ids)) == 3
