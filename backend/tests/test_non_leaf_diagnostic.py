"""
backend/tests/test_non_leaf_diagnostic.py

DIAGNOSTIC TEST SUITE — PHASE 1 AUDIT
Objective: Reproduce and verify the root cause of non-leaf disease misclassifications.

LIMITATION DISCLOSURE:
In-memory synthetic sketches and repo UI assets are used here because no real-world
negative/human image dataset is committed to the repository.
These diagnostic tests prove the structural absence of leaf-vs-non-leaf validation
in the current inference pipeline. They DO NOT prove real-world rejection capability.
"""

import io
from pathlib import Path
from PIL import Image, ImageDraw
import pytest

from app.core.config import settings
from app.services.ai_service import CLASS_NAMES, ai_service


def test_model_loaded_and_num_classes():
    """Verify runtime model checkpoint identity and closed-set 6-class head."""
    assert ai_service.model is not None, "Model failed to load in AIService"

    # Verify the classification head is strictly 6 classes
    # MobileNetV3-Small classifier[3] is nn.Linear(1024, 6)
    classifier_linear = ai_service.model.classifier[3]
    assert classifier_linear.out_features == 6, (
        f"Expected 6 output features in closed-set classifier, found {classifier_linear.out_features}"
    )
    assert len(CLASS_NAMES) == 6
    assert len(ai_service.class_names) == 6


def test_diagnose_accepts_non_leaf_face_sketch(monkeypatch):
    """
    DIAGNOSTIC REPRODUCTION TEST:
    Demonstrates that without gatekeeping, a non-leaf input (a synthetic portrait/face sketch)
    is accepted by the ungated 6-class classifier and assigned a plant disease label.
    With gatekeeping enabled, it is properly rejected.
    """
    # Create a non-leaf sketch image (skin tones with facial features)
    face_img = Image.new("RGB", (300, 300), color=(240, 210, 190))
    draw = ImageDraw.Draw(face_img)
    draw.ellipse([(80, 80), (120, 120)], fill=(50, 30, 20))    # Left eye
    draw.ellipse([(180, 80), (220, 120)], fill=(50, 30, 20))  # Right eye
    draw.arc([(100, 150), (200, 220)], 0, 180, fill=(180, 50, 50), width=6)  # Mouth

    buf = io.BytesIO()
    face_img.save(buf, format="JPEG")
    image_bytes = buf.getvalue()

    # 1. Active Production Behavior: Gatekeeper rejects non-leaf face
    prod_diagnosis = ai_service.diagnose_image(
        image_bytes=image_bytes,
        filename="non_leaf_face.jpg",
        user_id="usr-test",
        farm_id="farm-1",
    )
    assert prod_diagnosis.status == "rejected"
    assert prod_diagnosis.rejectionReason == "non_leaf_detected"

    # 2. Legacy Ungated Reproduction (Phase 1 Bug): Without gatekeeper, reaches 6-class classifier
    monkeypatch.setattr(settings, "AI_GATEKEEPER_ENABLED", False)
    monkeypatch.setattr(settings, "AI_CROP_ENABLED", False)

    diagnosis = ai_service.diagnose_image(
        image_bytes=image_bytes,
        filename="non_leaf_face.jpg",
        user_id="usr-test",
        farm_id="farm-1",
    )

    # Root-cause proof: The ungated pipeline assigns a plantType and diseaseName
    assert diagnosis.predictedCrop in ("Coriander", "Fenugreek")
    assert diagnosis.rawClass in CLASS_NAMES
    assert diagnosis.confidence > 0
    assert len(diagnosis.topPredictions) == 3


def test_diagnose_accepts_non_leaf_ui_asset(monkeypatch):
    """
    DIAGNOSTIC REPRODUCTION TEST:
    Demonstrates that without gatekeeping, an app icon (assets/icon.png) is accepted
    by the ungated pipeline and classified as a plant disease.
    With gatekeeper active, it is rejected.
    """
    icon_path = Path(__file__).resolve().parent.parent.parent / "assets" / "icon.png"
    assert icon_path.is_file(), "assets/icon.png fixture missing"

    # 1. Active Production Behavior: Gatekeeper rejects app icon
    prod_diagnosis = ai_service.diagnose_image(
        image_bytes=icon_path.read_bytes(),
        filename="icon.png",
        user_id="usr-test",
        farm_id="farm-1",
    )
    assert prod_diagnosis.status == "rejected"
    assert prod_diagnosis.rejectionReason == "non_leaf_detected"

    # 2. Legacy Ungated Reproduction (Phase 1 Bug)
    monkeypatch.setattr(settings, "AI_GATEKEEPER_ENABLED", False)
    monkeypatch.setattr(settings, "AI_CROP_ENABLED", False)

    diagnosis = ai_service.diagnose_image(
        image_bytes=icon_path.read_bytes(),
        filename="icon.png",
        user_id="usr-test",
        farm_id="farm-1",
    )

    assert diagnosis.rawClass in CLASS_NAMES
    assert diagnosis.predictedCrop in ("Coriander", "Fenugreek")


def test_real_leaf_test_sample_produces_valid_disease():
    """
    VERIFICATION BASELINE:
    Confirms that real leaf images from dataset_processed/test are evaluated
    by the exact same pipeline.
    """
    test_image_dir = Path(__file__).resolve().parent.parent.parent / "dataset_processed" / "test"
    sample_images = list(test_image_dir.rglob("*.png"))
    assert len(sample_images) > 0, "No processed test images found."

    sample = sample_images[0]
    diagnosis = ai_service.diagnose_image(
        image_bytes=sample.read_bytes(),
        filename=sample.name,
        user_id="usr-test",
        farm_id="farm-1",
    )

    assert diagnosis.rawClass in CLASS_NAMES
    assert diagnosis.confidence > 0
    assert diagnosis.predictedCrop in ("Coriander", "Fenugreek")


def test_corrupt_bytes_rejected_vs_valid_non_leaf_accepted(monkeypatch):
    """
    STRUCTURAL BOUNDARY COMPARISON:
    PIL format validation only checks container integrity (valid JPEG/PNG headers).
    Corrupt bytes raise ValueError.
    Active production pipeline rejects solid color as non-leaf.
    Without gatekeeping, solid color bypasses verification and reaches 6-class classifier.
    """
    # 1. Corrupt byte stream is rejected
    with pytest.raises(ValueError, match="Corrupt or unsupported image format"):
        ai_service.diagnose_image(b"Not a valid image file", filename="corrupt.png")

    # 2. Valid image bytes of a non-leaf object
    solid_color = Image.new("RGB", (100, 100), color=(200, 100, 50))
    buf = io.BytesIO()
    solid_color.save(buf, format="PNG")

    # 2a. Active production rejects as non-leaf
    prod_diag = ai_service.diagnose_image(buf.getvalue(), filename="solid.png")
    assert prod_diag.status == "rejected"
    assert prod_diag.rejectionReason == "non_leaf_detected"

    # 2b. Legacy ungated mode accepts to 6-class classifier
    monkeypatch.setattr(settings, "AI_GATEKEEPER_ENABLED", False)
    monkeypatch.setattr(settings, "AI_CROP_ENABLED", False)
    diagnosis = ai_service.diagnose_image(buf.getvalue(), filename="solid.png")
    assert diagnosis.rawClass in CLASS_NAMES
