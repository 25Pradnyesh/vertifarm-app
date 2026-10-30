import io
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
import torch
from PIL import Image

from app.core.config import settings
from app.services.ai_service import ai_service


ROOT_DIR = Path(__file__).resolve().parent.parent.parent


def _get_fixture_image(rel_path_pattern: str) -> Path:
    """Finds an actual image file matching the pattern from project directory."""
    matches = list(ROOT_DIR.glob(rel_path_pattern))
    assert len(matches) > 0, f"Fixture not found for pattern: {rel_path_pattern}"
    return matches[0]


def test_three_stage_singletons_loaded():
    """Verify that Stage 1 (gatekeeper), Stage 2 (crop identifier), and Stage 3 (disease) models are loaded."""
    assert ai_service.gatekeeper_model is not None, "Stage 1 gatekeeper model not loaded in singleton"
    assert ai_service.crop_model is not None, "Stage 2 crop identifier model not loaded in singleton"
    assert ai_service.model is not None, "Stage 3 disease classifier model not loaded in singleton"

    first_gk_id = id(ai_service.gatekeeper_model)
    first_crop_id = id(ai_service.crop_model)
    first_disease_id = id(ai_service.model)

    # Perform a dummy call
    dummy_img = Image.new("RGB", (224, 224), color=(34, 139, 34))
    buf = io.BytesIO()
    dummy_img.save(buf, format="PNG")
    ai_service.diagnose_image(buf.getvalue())

    assert id(ai_service.gatekeeper_model) == first_gk_id, "Gatekeeper reloaded unexpectedly"
    assert id(ai_service.crop_model) == first_crop_id, "Crop model reloaded unexpectedly"
    assert id(ai_service.model) == first_disease_id, "Disease model reloaded unexpectedly"


def test_coriander_leaf_passes_to_stage3(client, auth_headers):
    """Verify that coriander leaf passes Stage 1 & Stage 2 and is diagnosed with Coriander condition."""
    coriander_path = _get_fixture_image("dataset_processed/test/coriander_*/*.png")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(coriander_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (coriander_path.name, f, "image/png")},
                data={"farm_id": "farm-1"},
            )

        assert response.status_code == 200
        assert mock_disease_model.call_count == 1, "Disease classifier must be called for valid coriander"

    data = response.json()
    assert data["isLeaf"] is True
    assert data["status"] == "diagnosed"
    assert data["rejectionReason"] is None
    assert data["cropName"] == "Coriander"
    assert data["cropStatus"] == "accepted"
    assert data["cropConfidence"] is not None
    assert data["cropConfidence"] >= settings.AI_CROP_THRESHOLD
    assert data["predictedCrop"] == "Coriander"
    assert data["gatekeeperConfidence"] >= settings.AI_GATEKEEPER_THRESHOLD
    assert len(data["topPredictions"]) > 0


def test_fenugreek_leaf_passes_to_stage3(client, auth_headers):
    """Verify that fenugreek leaf passes Stage 1 & Stage 2 and is diagnosed with Fenugreek condition."""
    fenugreek_path = _get_fixture_image("dataset_processed/test/fenugreek_*/*.png")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(fenugreek_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (fenugreek_path.name, f, "image/png")},
                data={"farm_id": "farm-1"},
            )

        assert response.status_code == 200
        assert mock_disease_model.call_count == 1, "Disease classifier must be called for valid fenugreek"

    data = response.json()
    assert data["isLeaf"] is True
    assert data["status"] == "diagnosed"
    assert data["rejectionReason"] is None
    assert data["cropName"] == "Fenugreek"
    assert data["cropStatus"] == "accepted"
    assert data["cropConfidence"] is not None
    assert data["cropConfidence"] >= settings.AI_CROP_THRESHOLD
    assert data["predictedCrop"] == "Fenugreek"
    assert data["gatekeeperConfidence"] >= settings.AI_GATEKEEPER_THRESHOLD
    assert len(data["topPredictions"]) > 0


def test_unsupported_foliage_rejected_without_stage3(client, auth_headers):
    """Verify that non-target foliage predicted as unsupported is rejected before Stage 3 disease model."""
    # Test with monstera foliage
    monstera_path = _get_fixture_image("dataset_negative/raw/non_target_foliage/*Monstera*.jpg")

    with patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(monstera_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (monstera_path.name, f, "image/jpeg")},
                data={"farm_id": "farm-1"},
            )

        assert response.status_code == 200
        # Core safety guarantee: Stage 3 disease model must NEVER be called
        assert mock_disease_model.call_count == 0, (
            f"Stage 3 disease model was called {mock_disease_model.call_count} times on unsupported foliage!"
        )

    data = response.json()
    assert data["status"] == "rejected"
    assert data["rejectionReason"] in ("unsupported_crop", "non_leaf_detected")
    assert data["isUncertain"] is True
    assert len(data["topPredictions"]) == 0


def test_non_leaf_face_rejected_at_stage1_never_calls_stage2_or_stage3(client, auth_headers):
    """Verify that human face is rejected at Stage 1 and NEITHER Stage 2 nor Stage 3 is called."""
    face_path = _get_fixture_image("dataset_negative/raw/people_faces/*.*")

    with patch.object(ai_service, "crop_model", wraps=ai_service.crop_model) as mock_crop_model, \
         patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(face_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (face_path.name, f, "image/jpeg")},
                data={"farm_id": "farm-1"},
            )

        assert response.status_code == 200
        assert mock_crop_model.call_count == 0, "Crop model should not be called when gatekeeper rejects"
        assert mock_disease_model.call_count == 0, "Disease model should not be called when gatekeeper rejects"

    data = response.json()
    assert data["isLeaf"] is False
    assert data["status"] == "rejected"
    assert data["rejectionReason"] == "non_leaf_detected"
    assert data["cropStatus"] == "rejected"


def test_uncertain_crop_rejection_policy(client, auth_headers):
    """Verify that when crop confidence is below threshold, input is rejected as uncertain_crop."""
    coriander_path = _get_fixture_image("dataset_processed/test/coriander_*/*.png")

    # Mock crop model output to return low confidence (0.50 coriander, 0.45 fenugreek, 0.05 unsupported)
    # This is below settings.AI_CROP_THRESHOLD (0.70)
    low_conf_logits = torch.tensor([[0.50, 0.45, 0.05]])

    with patch.object(ai_service.crop_model, "forward", return_value=low_conf_logits), \
         patch.object(ai_service, "model", wraps=ai_service.model) as mock_disease_model:
        with open(coriander_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (coriander_path.name, f, "image/png")},
                data={"farm_id": "farm-1"},
            )

        assert response.status_code == 200
        assert mock_disease_model.call_count == 0, "Disease model must not run for uncertain crop"

    data = response.json()
    assert data["status"] == "rejected"
    assert data["rejectionReason"] == "uncertain_crop"
    assert data["cropStatus"] == "uncertain"
    assert data["diseaseName"] == "Unable to Identify Crop"
    assert data["isUncertain"] is True
    assert len(data["topPredictions"]) == 0


def test_fail_closed_missing_crop_checkpoint(client, auth_headers):
    """Verify fail-closed behavior (HTTP 503) if crop model checkpoint is missing or fails to load."""
    coriander_path = _get_fixture_image("dataset_processed/test/coriander_*/*.png")

    with patch.object(ai_service, "crop_model", None), \
         patch.object(ai_service, "_load_crop_model", return_value=None):
        with open(coriander_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (coriander_path.name, f, "image/png")},
                data={"farm_id": "farm-1"},
            )

    assert response.status_code == 503
    assert "Crop identification service is unavailable" in response.json()["detail"]


def test_fail_closed_crop_inference_crash(client, auth_headers):
    """Verify fail-closed behavior (HTTP 503) if crop inference throws an unexpected exception."""
    coriander_path = _get_fixture_image("dataset_processed/test/coriander_*/*.png")

    with patch.object(ai_service.crop_model, "forward", side_effect=RuntimeError("CUDA out of memory")):
        with open(coriander_path, "rb") as f:
            response = client.post(
                "/api/v1/ai/scans/diagnose",
                headers=auth_headers,
                files={"file": (coriander_path.name, f, "image/png")},
                data={"farm_id": "farm-1"},
            )

    assert response.status_code == 503
    assert "Crop identification failed" in response.json()["detail"]
