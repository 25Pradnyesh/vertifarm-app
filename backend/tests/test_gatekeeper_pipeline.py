import io
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from PIL import Image

from app.core.config import settings
from app.services.ai_service import ai_service


ROOT_DIR = Path(__file__).resolve().parent.parent.parent


def _get_fixture_image(rel_path_pattern: str) -> Path:
    """Finds an actual image file matching the pattern from project directory."""
    matches = list(ROOT_DIR.glob(rel_path_pattern))
    assert len(matches) > 0, f"Fixture not found for pattern: {rel_path_pattern}"
    return matches[0]


def test_gatekeeper_singleton_persistence():
    """Verify that Stage 1 gatekeeper model and Stage 2 model are loaded as singletons."""
    assert ai_service.gatekeeper_model is not None, "Gatekeeper model not loaded in singleton"
    assert ai_service.model is not None, "Disease model not loaded in singleton"

    first_gk_id = id(ai_service.gatekeeper_model)
    first_disease_id = id(ai_service.model)

    # Perform a dummy call
    dummy_img = Image.new("RGB", (224, 224), color=(34, 139, 34))
    buf = io.BytesIO()
    dummy_img.save(buf, format="PNG")
    ai_service.diagnose_image(buf.getvalue())

    assert id(ai_service.gatekeeper_model) == first_gk_id, "Gatekeeper model reloaded unexpectedly"
    assert id(ai_service.model) == first_disease_id, "Disease model reloaded unexpectedly"


def test_positive_leaf_passes_gatekeeper_and_reaches_stage2(client, auth_headers):
    """Verify that real leaf images pass Stage 1 gatekeeper and reach Stage 2 disease classifier."""
    leaf_path = _get_fixture_image("dataset_processed/test/*/*.png")

    with open(leaf_path, "rb") as f:
        response = client.post(
            "/api/v1/ai/scans/diagnose",
            headers=auth_headers,
            files={"file": (leaf_path.name, f, "image/png")},
            data={"farm_id": "farm-1"},
        )

    assert response.status_code == 200
    data = response.json()

    assert data["isLeaf"] is True
    assert data["status"] == "diagnosed"
    assert data["rejectionReason"] is None
    assert data["gatekeeperConfidence"] is not None
    assert data["gatekeeperConfidence"] >= settings.AI_GATEKEEPER_THRESHOLD
    assert data["predictedCrop"] in ("Coriander", "Fenugreek")
    assert len(data["topPredictions"]) == 3
    assert data["confidence"] > 0


def test_negative_face_rejected_at_stage1_without_invoking_stage2(client, auth_headers):
    """Verify that human face photo is rejected at Stage 1 and disease model is NEVER called."""
    face_path = _get_fixture_image("dataset_negative/raw/people_faces/*.*")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(face_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (face_path.name, f, "image/jpeg")},
                data={"farm_id": "farm-1"},
            )

        assert response.status_code == 200
        data = response.json()

        # Crucial ML guarantee: Stage 2 disease model must NOT have been called!
        assert mock_disease_model.call_count == 0, (
            f"Disease model was invoked {mock_disease_model.call_count} times on a non-leaf face image!"
        )

    # Rejection response schema verification
    assert data["isLeaf"] is False
    assert data["status"] == "rejected"
    assert data["rejectionReason"] == "non_leaf_detected"
    assert data["plantType"] == "Unknown"
    assert data["diseaseName"] == "Non-Leaf Object Detected"
    assert data["confidence"] == 0.0
    assert data["isHealthy"] is False
    assert data["isUncertain"] is True
    assert len(data["topPredictions"]) == 0
    assert len(data["recommendations"]) >= 3
    assert data["gatekeeperConfidence"] is not None
    assert data["gatekeeperConfidence"] > 0.50


def test_negative_hand_rejected_at_stage1(client, auth_headers):
    """Verify that human hand photo is rejected at Stage 1."""
    hand_path = _get_fixture_image("dataset_negative/raw/hands_skin/*.*")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(hand_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (hand_path.name, f, "image/jpeg")},
            )

        assert response.status_code == 200
        data = response.json()
        assert mock_disease_model.call_count == 0
        assert data["isLeaf"] is False
        assert data["status"] == "rejected"
        assert data["diseaseName"] == "Non-Leaf Object Detected"


def test_negative_growing_media_rejected_at_stage1(client, auth_headers):
    """Verify that nursery tray / growing media photo is rejected at Stage 1."""
    tray_path = _get_fixture_image("dataset_negative/raw/growing_media/*.*")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(tray_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (tray_path.name, f, "image/jpeg")},
            )

        assert response.status_code == 200
        data = response.json()
        assert mock_disease_model.call_count == 0
        assert data["isLeaf"] is False
        assert data["status"] == "rejected"


def test_negative_infrastructure_rejected_at_stage1(client, auth_headers):
    """Verify that greenhouse infrastructure/channel photo is rejected at Stage 1."""
    infra_path = _get_fixture_image("dataset_negative/raw/greenhouse_infrastructure/*.*")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(infra_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (infra_path.name, f, "image/jpeg")},
            )

        assert response.status_code == 200
        data = response.json()
        assert mock_disease_model.call_count == 0
        assert data["isLeaf"] is False
        assert data["status"] == "rejected"


def test_negative_non_target_foliage_rejected_at_stage1(client, auth_headers):
    """Verify that non-target foliage (e.g. general shrubs/trees) is rejected at Stage 1."""
    foliage_path = _get_fixture_image("dataset_negative/raw/non_target_foliage/*.*")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(foliage_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (foliage_path.name, f, "image/jpeg")},
            )

        assert response.status_code == 200
        data = response.json()
        assert mock_disease_model.call_count == 0
        assert data["isLeaf"] is False
        assert data["status"] == "rejected"


def test_fail_closed_when_gatekeeper_checkpoint_missing(client, auth_headers):
    """Fail-closed: If gatekeeper checkpoint cannot be loaded, API must return HTTP 503 and NOT run disease model."""
    leaf_path = _get_fixture_image("dataset_processed/test/*/*.png")

    original_gk = ai_service.gatekeeper_model
    try:
        # Simulate missing gatekeeper model
        ai_service.gatekeeper_model = None

        with patch.object(ai_service, "_load_gatekeeper_model", return_value=None):
            with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
                with open(leaf_path, "rb") as f:
                    response = client.post(
                        "/api/v1/ai/scans/diagnose",
                        headers=auth_headers,
                        files={"file": (leaf_path.name, f, "image/png")},
                    )

                # HTTP 503 Service Unavailable
                assert response.status_code == 503
                assert "AI inference unavailable" in response.json()["detail"]
                assert "Gatekeeper" in response.json()["detail"]
                # Must NOT fall back to unvalidated disease inference
                assert mock_disease_model.call_count == 0
    finally:
        ai_service.gatekeeper_model = original_gk


def test_fail_closed_when_gatekeeper_inference_crashes(client, auth_headers):
    """Fail-closed: If gatekeeper raises an unexpected tensor or runtime exception, API must return HTTP 503."""
    leaf_path = _get_fixture_image("dataset_processed/test/*/*.png")

    with patch.object(ai_service, "preprocess_gatekeeper_image", side_effect=RuntimeError("GPU OOM / CUDA error")):
        with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
            with open(leaf_path, "rb") as f:
                response = client.post(
                    "/api/v1/ai/scans/diagnose",
                    headers=auth_headers,
                    files={"file": (leaf_path.name, f, "image/png")},
                )

            assert response.status_code == 503
            assert "Gatekeeper leaf validation failed" in response.json()["detail"]
            assert mock_disease_model.call_count == 0


def test_mixed_scene_rejected_at_stage1_without_invoking_stage2(client, auth_headers):
    """Verify that a mixed scene (person in greenhouse garden) is rejected at Stage 1."""
    mixed_path = _get_fixture_image("dataset_negative/raw/mixed_scenes/*1927*.*")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(mixed_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (mixed_path.name, f, "image/jpeg")},
            )

        assert response.status_code == 200
        data = response.json()
        assert mock_disease_model.call_count == 0
        assert data["isLeaf"] is False
        assert data["status"] == "rejected"
        assert data["rejectionReason"] == "non_leaf_detected"
