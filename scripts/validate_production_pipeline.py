#!/usr/bin/env python3
"""
scripts/validate_production_pipeline.py

Phase 8: End-to-End Production AI Pipeline Validation & Benchmark.
Executes instrumented verification across 14 distinct visual and corruption categories:
1. Healthy Coriander
2. Coriander Bacterial Blight
3. Coriander Powdery Mildew
4. Healthy Fenugreek
5. Fenugreek Bacterial Blight
6. Fenugreek Cercospora Leaf Spot
7. Unsupported Foliage (Spinach)
8. Unsupported Foliage (Lettuce)
9. Non-Leaf Photograph (Face)
10. Non-Leaf Photograph (Hand)
11. Mixed Scene (Human with Plant)
12. Blurry Leaf Photograph (Gaussian Blur Perturbation)
13. Dark / Poorly Illuminated Leaf Photograph (Underexposure Perturbation)
14. Corrupted Image File (Invalid Bytes)

Records for every test:
- Expected Outcome vs Actual Outcome
- Stage Reached (Stage 1 / Stage 2 / Stage 3)
- Predicted Crop & Disease
- Confidence Score
- Rejection Reason
- Whether Disease Classifier was invoked
- Per-stage and end-to-end latency metrics (mean, p50, p95)
"""

import io
import json
from pathlib import Path
import sys
import time
from typing import Any, Dict, List

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
import torch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.core.config import settings
from app.services.ai_service import CROP_MAPPING, ai_service


def find_first_image(folder: Path, glob_pattern: str = "*.*") -> Path:
    for ext in ["*.png", "*.jpg", "*.jpeg"]:
        files = list(folder.glob(ext))
        if files:
            return files[0]
    raise FileNotFoundError(f"No image files found in {folder}")


def run_instrumented_inference(image_bytes: bytes, filename: str) -> Dict[str, Any]:
    """
    Executes instrumented inference through AIService, tracking intermediate stage timings.
    """
    t0 = time.perf_counter()
    disease_invoked = False
    stage_reached = "Stage 1 (Leaf Gatekeeper)"

    try:
        # Pre-check image validity (replicates AIService PIL verify)
        try:
            img = Image.open(io.BytesIO(image_bytes))
            img.verify()
            img = Image.open(io.BytesIO(image_bytes))
        except Exception as e:
            t_total = (time.perf_counter() - t0) * 1000.0
            return {
                "status": "error",
                "stage_reached": "Image Decoding (Pre-Stage 1)",
                "predicted_crop": "None",
                "predicted_disease": "None",
                "confidence": 0.0,
                "rejection_reason": "corrupt_or_unsupported_format",
                "disease_invoked": False,
                "latency_ms": round(t_total, 2),
                "error_detail": str(e),
            }

        # Stage 1: Leaf Gatekeeper
        t_s1_start = time.perf_counter()
        gk_tensor = ai_service.preprocess_gatekeeper_image(img)
        with torch.no_grad():
            gk_logits = ai_service.gatekeeper_model(gk_tensor)
            gk_probs = torch.softmax(gk_logits, dim=1)[0].cpu().numpy()
        t_s1 = (time.perf_counter() - t_s1_start) * 1000.0

        p_leaf = float(gk_probs[1])
        p_non_leaf = float(gk_probs[0])

        if p_leaf < ai_service.gatekeeper_threshold:
            t_total = (time.perf_counter() - t0) * 1000.0
            return {
                "status": "rejected",
                "stage_reached": "Stage 1 (Leaf Gatekeeper)",
                "predicted_crop": "Unknown",
                "predicted_disease": "Non-Leaf Object Detected",
                "confidence": round(p_non_leaf * 100, 2),
                "rejection_reason": "non_leaf_detected",
                "disease_invoked": False,
                "latency_ms": round(t_total, 2),
                "stage_latencies": {"stage1_ms": round(t_s1, 2)},
            }

        # Stage 2: Crop Identifier
        stage_reached = "Stage 2 (Crop Identifier)"
        t_s2_start = time.perf_counter()
        crop_tensor = ai_service.preprocess_crop_image(img)
        with torch.no_grad():
            crop_logits = ai_service.crop_model(crop_tensor)
            crop_probs = torch.softmax(crop_logits, dim=1)[0].cpu().numpy()
        t_s2 = (time.perf_counter() - t_s2_start) * 1000.0

        pred_crop_idx = int(np.argmax(crop_probs))
        p_uns = float(crop_probs[2])
        pred_crop_prob = float(crop_probs[pred_crop_idx])

        if pred_crop_idx == 2 or p_uns >= 0.50:
            t_total = (time.perf_counter() - t0) * 1000.0
            return {
                "status": "rejected",
                "stage_reached": "Stage 2 (Crop Identifier)",
                "predicted_crop": "Unknown",
                "predicted_disease": "Unsupported Plant Detected",
                "confidence": round(p_uns * 100, 2),
                "rejection_reason": "unsupported_crop",
                "disease_invoked": False,
                "latency_ms": round(t_total, 2),
                "stage_latencies": {"stage1_ms": round(t_s1, 2), "stage2_ms": round(t_s2, 2)},
            }

        if pred_crop_prob < ai_service.crop_threshold:
            t_total = (time.perf_counter() - t0) * 1000.0
            return {
                "status": "rejected",
                "stage_reached": "Stage 2 (Crop Identifier)",
                "predicted_crop": "Unknown",
                "predicted_disease": "Unable to Identify Crop",
                "confidence": round(pred_crop_prob * 100, 2),
                "rejection_reason": "uncertain_crop",
                "disease_invoked": False,
                "latency_ms": round(t_total, 2),
                "stage_latencies": {"stage1_ms": round(t_s1, 2), "stage2_ms": round(t_s2, 2)},
            }

        detected_crop = "Coriander" if pred_crop_idx == 0 else "Fenugreek"

        # Stage 3: Six-Class Disease Classifier
        stage_reached = "Stage 3 (Disease Classifier)"
        disease_invoked = True
        t_s3_start = time.perf_counter()
        disease_tensor = ai_service.preprocess_image(img)
        with torch.no_grad():
            logits = ai_service.model(disease_tensor)
            probs = torch.softmax(logits, dim=1)[0].cpu().numpy()
        t_s3 = (time.perf_counter() - t_s3_start) * 1000.0

        pred_disease_idx = int(np.argmax(probs))
        pred_disease_conf = float(probs[pred_disease_idx])
        raw_class = ai_service.class_names[pred_disease_idx]
        diag_info = CROP_MAPPING.get(raw_class, {})

        t_total = (time.perf_counter() - t0) * 1000.0
        return {
            "status": "diagnosed",
            "stage_reached": "Stage 3 (Disease Classifier)",
            "predicted_crop": detected_crop,
            "predicted_disease": diag_info.get("disease", raw_class),
            "raw_class": raw_class,
            "is_healthy": diag_info.get("is_healthy", False),
            "confidence": round(pred_disease_conf * 100, 2),
            "rejection_reason": None,
            "disease_invoked": True,
            "latency_ms": round(t_total, 2),
            "stage_latencies": {
                "stage1_ms": round(t_s1, 2),
                "stage2_ms": round(t_s2, 2),
                "stage3_ms": round(t_s3, 2),
            },
        }

    except Exception as e:
        import traceback
        traceback.print_exc()
        t_total = (time.perf_counter() - t0) * 1000.0
        return {
            "status": "error",
            "stage_reached": stage_reached,
            "predicted_crop": "Unknown",
            "predicted_disease": "Error",
            "confidence": 0.0,
            "rejection_reason": "internal_error",
            "disease_invoked": disease_invoked,
            "latency_ms": round(t_total, 2),
            "error_detail": str(e),
        }


def main():
    print("=" * 80)
    print("VERTISENSE AI — PHASE 8 PRODUCTION PIPELINE VALIDATION & AUDIT")
    print("=" * 80)

    # 1. Verify Active Checkpoints
    print("\n--- [1] ACTIVE PRODUCTION CHECKPOINTS & HASHES ---")
    active_models = {
        "Stage 1 Gatekeeper": Path(settings.AI_GATEKEEPER_MODEL_PATH),
        "Stage 2 Crop Identifier": Path(settings.AI_CROP_MODEL_PATH),
        "Stage 3 Disease Classifier": Path(settings.AI_MODEL_PATH),
    }
    import hashlib
    for name, p in active_models.items():
        assert p.is_file(), f"Active model missing: {p}"
        sha = hashlib.sha256(p.read_bytes()).hexdigest()
        size_mb = p.stat().st_size / (1024 * 1024)
        print(f"  {name:26}: {p.name} ({size_mb:.2f} MiB) | SHA256: {sha[:16]}...")

    # 2. Gather Test Categories
    print("\n--- [2] GATHERING TEST SAMPLES ACROSS 14 CATEGORIES ---")
    cor_h = find_first_image(ROOT / "dataset_processed" / "test" / "coriander_healthy")
    cor_bb = find_first_image(ROOT / "dataset_processed" / "test" / "coriander_bacterial_blight")
    cor_pm = find_first_image(ROOT / "dataset_processed" / "test" / "coriander_powdery_mildew")
    fen_h = find_first_image(ROOT / "dataset_processed" / "test" / "fenugreek_healthy")
    fen_bb = find_first_image(ROOT / "dataset_processed" / "test" / "fenugreek_bacterial_blight")
    fen_cls = find_first_image(ROOT / "dataset_processed" / "test" / "fenugreek_cercospora_leaf_spot")
    spinach = find_first_image(ROOT / "dataset_negative" / "raw_expanded" / "non_target_foliage_spinach")
    lettuce = find_first_image(ROOT / "dataset_negative" / "raw_expanded" / "non_target_foliage_lettuce")
    face = find_first_image(ROOT / "dataset_negative" / "raw" / "people_faces")
    hand = find_first_image(ROOT / "dataset_negative" / "raw" / "hands_skin")
    mixed = find_first_image(ROOT / "dataset_negative" / "raw" / "mixed_scenes")

    # Synthetic perturbations (blurry leaf, dark leaf, corrupt file)
    with Image.open(cor_h) as img:
        blurry_img = img.filter(ImageFilter.GaussianBlur(radius=5.0))
        buf_blur = io.BytesIO()
        blurry_img.save(buf_blur, format="PNG")
        blurry_bytes = buf_blur.getvalue()

    with Image.open(fen_h) as img:
        dark_img = ImageEnhance.Brightness(img).enhance(0.20)
        buf_dark = io.BytesIO()
        dark_img.save(buf_dark, format="PNG")
        dark_bytes = buf_dark.getvalue()

    corrupt_bytes = b"CORRUPTED_NON_IMAGE_BINARY_STREAM_XYZ9876543210"

    test_matrix = [
        {"id": "01", "cat": "Healthy Coriander", "file": cor_h.name, "bytes": cor_h.read_bytes(), "exp_outcome": "diagnosed", "exp_crop": "Coriander", "exp_disease": "Healthy", "source": "Real Test Image"},
        {"id": "02", "cat": "Coriander Bacterial Blight", "file": cor_bb.name, "bytes": cor_bb.read_bytes(), "exp_outcome": "diagnosed", "exp_crop": "Coriander", "exp_disease": "Bacterial Blight", "source": "Real Test Image"},
        {"id": "03", "cat": "Coriander Powdery Mildew", "file": cor_pm.name, "bytes": cor_pm.read_bytes(), "exp_outcome": "diagnosed", "exp_crop": "Coriander", "exp_disease": "Powdery Mildew", "source": "Real Test Image"},
        {"id": "04", "cat": "Healthy Fenugreek", "file": fen_h.name, "bytes": fen_h.read_bytes(), "exp_outcome": "diagnosed", "exp_crop": "Fenugreek", "exp_disease": "Healthy", "source": "Real Test Image"},
        {"id": "05", "cat": "Fenugreek Bacterial Blight", "file": fen_bb.name, "bytes": fen_bb.read_bytes(), "exp_outcome": "diagnosed", "exp_crop": "Fenugreek", "exp_disease": "Bacterial Blight", "source": "Real Test Image"},
        {"id": "06", "cat": "Fenugreek Cercospora Spot", "file": fen_cls.name, "bytes": fen_cls.read_bytes(), "exp_outcome": "diagnosed", "exp_crop": "Fenugreek", "exp_disease": "Cercospora Leaf Spot", "source": "Real Test Image"},
        {"id": "07", "cat": "Unsupported Plant (Spinach)", "file": spinach.name, "bytes": spinach.read_bytes(), "exp_outcome": "rejected", "exp_crop": "Unknown", "exp_disease": "Unsupported Plant Detected", "source": "Real Negative Dataset"},
        {"id": "08", "cat": "Unsupported Plant (Lettuce)", "file": lettuce.name, "bytes": lettuce.read_bytes(), "exp_outcome": "rejected", "exp_crop": "Unknown", "exp_disease": "Unsupported Plant Detected", "source": "Real Negative Dataset"},
        {"id": "09", "cat": "Non-Leaf Photo (Face)", "file": face.name, "bytes": face.read_bytes(), "exp_outcome": "rejected", "exp_crop": "Unknown", "exp_disease": "Non-Leaf Object Detected", "source": "Real Negative Dataset"},
        {"id": "10", "cat": "Non-Leaf Photo (Hand)", "file": hand.name, "bytes": hand.read_bytes(), "exp_outcome": "rejected", "exp_crop": "Unknown", "exp_disease": "Non-Leaf Object Detected", "source": "Real Negative Dataset"},
        {"id": "11", "cat": "Mixed Scene (Grower & Plant)", "file": mixed.name, "bytes": mixed.read_bytes(), "exp_outcome": "rejected", "exp_crop": "Unknown", "exp_disease": "Non-Leaf Object Detected", "source": "Real Negative Dataset"},
        {"id": "12", "cat": "Blurry Foliage (Severe Blur)", "file": "synthetic_blur_coriander.png", "bytes": blurry_bytes, "exp_outcome": "rejected", "exp_crop": "Unknown", "exp_disease": "Unable to Identify Crop", "source": "Synthetic Perturbation (Blur)"},
        {"id": "13", "cat": "Dark / Underexposed Foliage", "file": "synthetic_dark_fenugreek.png", "bytes": dark_bytes, "exp_outcome": "diagnosed_or_uncertain", "exp_crop": "Fenugreek", "exp_disease": "Healthy / Inconclusive", "source": "Synthetic Perturbation (Dark)"},
        {"id": "14", "cat": "Corrupted File Stream", "file": "corrupt_bytes.bin", "bytes": corrupt_bytes, "exp_outcome": "error", "exp_crop": "None", "exp_disease": "None", "source": "Synthetic Corrupted Bytes"},
    ]

    print(f"Loaded {len(test_matrix)} test cases across real dataset archives and controlled perturbations.")

    # 3. Execute Pipeline Validation
    print("\n--- [3] EXECUTING PIPELINE INFERENCE & RECORDING METRICS ---")
    results = []
    for item in test_matrix:
        res = run_instrumented_inference(item["bytes"], item["file"])
        item_res = {**item, **res}
        # Don't print raw bytes in json
        item_res.pop("bytes", None)
        results.append(item_res)

        status_flag = "PASS" if (
            res["status"] == item["exp_outcome"] or
            (item["exp_outcome"] == "diagnosed_or_uncertain" and res["status"] in ("diagnosed", "rejected"))
        ) else "DISCREPANCY"

        print(f"[{item['id']}] {item['cat']:30} -> Status: {res['status']:9} | Reached: {res['stage_reached']:25} | Pred: {res.get('predicted_crop', 'None')} - {res.get('predicted_disease', 'None')[:20]:20} | Conf: {res.get('confidence', 0.0):5.1f}% | Stage 3 Ran: {str(res['disease_invoked']):5} | Latency: {res['latency_ms']:5.1f}ms [{status_flag}]")

    # 4. Latency Distribution Benchmark (30 Runs)
    print("\n--- [4] LATENCY BENCHMARKING (30 ITERATIONS ON CPU) ---")
    sample_bytes = cor_h.read_bytes()
    latencies_e2e = []
    latencies_s1 = []
    latencies_s2 = []
    latencies_s3 = []

    # Warmup
    for _ in range(5):
        run_instrumented_inference(sample_bytes, "warmup.png")

    for _ in range(30):
        t_run = run_instrumented_inference(sample_bytes, "bench.png")
        latencies_e2e.append(t_run["latency_ms"])
        if "stage_latencies" in t_run:
            latencies_s1.append(t_run["stage_latencies"]["stage1_ms"])
            latencies_s2.append(t_run["stage_latencies"]["stage2_ms"])
            latencies_s3.append(t_run["stage_latencies"]["stage3_ms"])

    latency_stats = {
        "end_to_end_ms": {
            "mean": round(float(np.mean(latencies_e2e)), 2),
            "median_p50": round(float(np.median(latencies_e2e)), 2),
            "p95": round(float(np.percentile(latencies_e2e, 95)), 2),
            "min": round(float(np.min(latencies_e2e)), 2),
            "max": round(float(np.max(latencies_e2e)), 2),
        },
        "stage1_gatekeeper_ms": {
            "mean": round(float(np.mean(latencies_s1)), 2),
            "median_p50": round(float(np.median(latencies_s1)), 2),
            "p95": round(float(np.percentile(latencies_s1, 95)), 2),
        },
        "stage2_crop_identifier_ms": {
            "mean": round(float(np.mean(latencies_s2)), 2),
            "median_p50": round(float(np.median(latencies_s2)), 2),
            "p95": round(float(np.percentile(latencies_s2, 95)), 2),
        },
        "stage3_disease_classifier_ms": {
            "mean": round(float(np.mean(latencies_s3)), 2),
            "median_p50": round(float(np.median(latencies_s3)), 2),
            "p95": round(float(np.percentile(latencies_s3, 95)), 2),
        },
    }

    print(f"End-to-End Latency: Mean = {latency_stats['end_to_end_ms']['mean']} ms | Median (p50) = {latency_stats['end_to_end_ms']['median_p50']} ms | p95 = {latency_stats['end_to_end_ms']['p95']} ms")
    print(f"Stage 1 Gatekeeper: Mean = {latency_stats['stage1_gatekeeper_ms']['mean']} ms")
    print(f"Stage 2 Crop ID   : Mean = {latency_stats['stage2_crop_identifier_ms']['mean']} ms")
    print(f"Stage 3 Disease   : Mean = {latency_stats['stage3_disease_classifier_ms']['mean']} ms")

    # 5. Save Full Validation Report JSON
    output_path = ROOT / "docs" / "production_validation_results.json"
    report_data = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "hardware_device": "CPU (Intel / AMD x86_64)",
        "active_models": {k: str(v.name) for k, v in active_models.items()},
        "test_results": results,
        "latency_statistics": latency_stats,
    }
    with output_path.open("w", encoding="utf-8") as f:
        json.dump(report_data, f, indent=2)
    print(f"\n[Validation] Complete validation report written to {output_path}")


if __name__ == "__main__":
    main()
