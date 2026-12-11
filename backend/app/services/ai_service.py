import io
import json
import logging
import os
from pathlib import Path
import time
from typing import Any, Dict, List, Optional, Tuple
import uuid

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
import torch
import torch.nn as nn
import torchvision.models as models
import torchvision.transforms as transforms

from app.core.config import settings
from app.db.session import db
from app.models.domain import AIScan as DomainAIScan
from app.schemas.scan import (
    AIScan,
    CameraCapture,
    PredictionDetail,
    ScanDiagnosisResponse,
)

logger = logging.getLogger(__name__)

CLASS_NAMES = [
    "coriander_bacterial_blight",
    "coriander_healthy",
    "coriander_powdery_mildew",
    "fenugreek_bacterial_blight",
    "fenugreek_cercospora_leaf_spot",
    "fenugreek_healthy",
]

CROP_MAPPING = {
    "coriander_bacterial_blight": {
        "crop": "Coriander",
        "disease": "Bacterial Blight",
        "is_healthy": False,
        "recommendations": [
            "Prune and dispose of severely infected leaves to prevent bacterial spread.",
            "Reduce canopy humidity by improving ventilation and plant spacing.",
            "Avoid overhead irrigation; transition to drip or targeted root watering.",
            "Apply copper-based bactericide or approved biological control spray.",
        ],
    },
    "coriander_healthy": {
        "crop": "Coriander",
        "disease": "Healthy",
        "is_healthy": True,
        "recommendations": [
            "Foliage demonstrates strong chlorophyll density and healthy leaf morphology.",
            "Maintain current EC, pH, and photoperiod targets for the vegetative growth phase.",
            "Continue automated microclimate regulation and preventive scouting.",
        ],
    },
    "coriander_powdery_mildew": {
        "crop": "Coriander",
        "disease": "Powdery Mildew",
        "is_healthy": False,
        "recommendations": [
            "Isolate affected trays to prevent airborne conidiospore dissemination.",
            "Maintain relative humidity below 65% in the canopy layer.",
            "Apply potassium bicarbonate spray or neem-based organic bio-fungicide.",
            "Increase air circulation using oscillating airflow fans.",
        ],
    },
    "fenugreek_bacterial_blight": {
        "crop": "Fenugreek",
        "disease": "Bacterial Blight",
        "is_healthy": False,
        "recommendations": [
            "Excise symptomatic foliage with sterilized pruning instruments.",
            "Ensure foliage dries rapidly following any localized humidity spikes.",
            "Adjust nighttime temperatures to avoid condensation on leaf surfaces.",
            "Apply agricultural copper sulfate or bio-bactericide if lesions progress.",
        ],
    },
    "fenugreek_cercospora_leaf_spot": {
        "crop": "Fenugreek",
        "disease": "Cercospora Leaf Spot",
        "is_healthy": False,
        "recommendations": [
            "Remove lower foliage displaying dark circular necrotic leaf spots.",
            "Improve vertical airflow and reduce plant density in current bench.",
            "Apply protective bio-fungicide (e.g. Bacillus subtilis formulation).",
            "Monitor rootzone drainage and moderate high-nitrogen vegetative feeding.",
        ],
    },
    "fenugreek_healthy": {
        "crop": "Fenugreek",
        "disease": "Healthy",
        "is_healthy": True,
        "recommendations": [
            "Vibrant trifoliate leaf development with zero visible necrotic lesions.",
            "Maintain optimal nutrient solution EC (1.4 - 1.8 mS/cm) and pH (6.0 - 6.8).",
            "Maintain standard light level and regular optical camera inspection.",
        ],
    },
}


class AIService:
    """
    AIService provides real-time plant disease classification and optical camera monitoring.
    Loads MobileNetV3-Small classifier once at startup as a singleton.
    """

    def __init__(self):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.model: Optional[nn.Module] = None
        self.gatekeeper_model: Optional[nn.Module] = None
        self.crop_model: Optional[nn.Module] = None
        self.uncertainty_threshold: float = settings.AI_UNCERTAINTY_THRESHOLD
        self.gatekeeper_threshold: float = settings.AI_GATEKEEPER_THRESHOLD
        self.crop_threshold: float = settings.AI_CROP_THRESHOLD
        self.model_version: str = "MobileNetV3-Small-v2.1"
        self.mean: List[float] = [0.485, 0.456, 0.406]
        self.std: List[float] = [0.229, 0.224, 0.225]
        self.padding_color: Tuple[int, int, int] = (124, 116, 104)  # ImageNet mean RGB
        self.class_names: List[str] = CLASS_NAMES
        self.gatekeeper_class_names: List[str] = ["non_leaf", "leaf"]
        self.crop_class_names: List[str] = ["coriander", "fenugreek", "unsupported"]
        self.transform = None
        self.gatekeeper_transform = None
        self.crop_transform = None

        self._load_model()
        self._load_gatekeeper_model()
        self._load_crop_model()

    def _load_crop_model(self):
        """Loads Stage 2 crop identification classifier into memory."""
        crop_path = Path(settings.AI_CROP_MODEL_PATH)
        metadata_path = Path(settings.AI_CROP_METADATA_PATH)

        if metadata_path.exists():
            try:
                with metadata_path.open("r", encoding="utf-8") as f:
                    meta = json.load(f)
                    if "class_mapping" in meta:
                        mapping = meta["class_mapping"]
                        sorted_classes = sorted(mapping.keys(), key=lambda k: mapping[k])
                        if sorted_classes:
                            self.crop_class_names = sorted_classes
            except Exception as e:
                logger.warning(f"Failed to read crop model metadata: {e}")

        self.crop_transform = transforms.Compose([
            transforms.Resize((224, 224)),
            transforms.ToTensor(),
            transforms.Normalize(mean=self.mean, std=self.std),
        ])

        if crop_path.exists():
            try:
                checkpoint = torch.load(
                    crop_path, map_location=self.device, weights_only=False
                )
                cm = models.mobilenet_v3_small(weights=None)
                cm.classifier[2] = nn.Dropout(p=0.20, inplace=True)
                in_features = cm.classifier[3].in_features
                cm.classifier[3] = nn.Linear(in_features, len(self.crop_class_names))
                cm.load_state_dict(checkpoint["model_state_dict"])
                cm.to(self.device)
                cm.eval()
                self.crop_model = cm
                logger.info(
                    f"Successfully loaded MobileNetV3-Small crop identifier model from {crop_path} on {self.device}"
                )
            except Exception as e:
                logger.error(f"Failed to load crop identifier model checkpoint: {e}")
                self.crop_model = None
        else:
            logger.warning(
                f"Crop identifier checkpoint not found at {crop_path}."
            )
            self.crop_model = None

    def _load_gatekeeper_model(self):
        """Loads Stage 1 leaf gatekeeper binary classifier into memory."""
        gatekeeper_path = Path(settings.AI_GATEKEEPER_MODEL_PATH)
        metadata_path = Path(settings.AI_GATEKEEPER_METADATA_PATH)

        if metadata_path.exists():
            try:
                with metadata_path.open("r", encoding="utf-8") as f:
                    meta = json.load(f)
                    if "class_mapping" in meta:
                        mapping = meta["class_mapping"]
                        sorted_classes = sorted(mapping.keys(), key=lambda k: mapping[k])
                        if sorted_classes:
                            self.gatekeeper_class_names = sorted_classes
            except Exception as e:
                logger.warning(f"Failed to read gatekeeper metadata: {e}")

        self.gatekeeper_transform = transforms.Compose([
            transforms.Resize((224, 224)),
            transforms.ToTensor(),
            transforms.Normalize(mean=self.mean, std=self.std),
        ])

        if gatekeeper_path.exists():
            try:
                checkpoint = torch.load(
                    gatekeeper_path, map_location=self.device, weights_only=False
                )
                gk = models.mobilenet_v3_small(weights=None)
                in_features = gk.classifier[3].in_features
                gk.classifier[3] = nn.Linear(in_features, len(self.gatekeeper_class_names))
                gk.load_state_dict(checkpoint["model_state_dict"])
                gk.to(self.device)
                gk.eval()
                self.gatekeeper_model = gk
                logger.info(
                    f"Successfully loaded MobileNetV3-Small leaf gatekeeper model from {gatekeeper_path} on {self.device}"
                )
            except Exception as e:
                logger.error(f"Failed to load leaf gatekeeper model checkpoint: {e}")
                self.gatekeeper_model = None
        else:
            logger.warning(
                f"Leaf gatekeeper checkpoint not found at {gatekeeper_path}."
            )
            self.gatekeeper_model = None

    def _load_model(self):
        """Loads model weights and configuration once into memory."""
        model_path = Path(settings.AI_MODEL_PATH)
        metadata_path = Path(settings.AI_METADATA_PATH)

        if metadata_path.exists():
            try:
                with metadata_path.open("r", encoding="utf-8") as f:
                    meta = json.load(f)
                    self.uncertainty_threshold = meta.get(
                        "uncertainty_threshold", self.uncertainty_threshold
                    )
                    norm = meta.get("normalization", {})
                    self.mean = norm.get("mean", self.mean)
                    self.std = norm.get("std", self.std)
                    if "class_names" in meta:
                        self.class_names = meta["class_names"]
                    if "model_version" in meta:
                        self.model_version = str(meta["model_version"])
                    elif "version" in meta:
                        self.model_version = str(meta["version"])
            except Exception as e:
                logger.warning(f"Failed to read model metadata: {e}")

        self.transform = transforms.Compose([
            transforms.ToTensor(),
            transforms.Normalize(mean=self.mean, std=self.std),
        ])

        if model_path.exists():
            try:
                checkpoint = torch.load(
                    model_path, map_location=self.device, weights_only=False
                )
                m = models.mobilenet_v3_small(weights=None)
                in_features = m.classifier[3].in_features
                m.classifier[3] = nn.Linear(in_features, len(self.class_names))
                m.load_state_dict(checkpoint["model_state_dict"])
                m.to(self.device)
                m.eval()
                self.model = m
                logger.info(
                    f"Successfully loaded MobileNetV3-Small plant disease model from {model_path} on {self.device}"
                )
            except Exception as e:
                logger.error(f"Failed to load plant disease model checkpoint: {e}")
                self.model = None
        else:
            logger.warning(
                f"Model checkpoint not found at {model_path}. Inference will fallback or report unavailable."
            )
            self.model = None

    def preprocess_image(self, image: Image.Image) -> torch.Tensor:
        """
        Applies deterministic aspect-ratio-preserving fit to 224x224 with ImageNet-mean canvas padding.
        Matches the Stage 2 disease model training pipeline exactly.
        """
        image = ImageOps.exif_transpose(image).convert("RGB")
        image.thumbnail((224, 224), Image.Resampling.LANCZOS)

        canvas = Image.new("RGB", (224, 224), self.padding_color)
        x = (224 - image.width) // 2
        y = (224 - image.height) // 2
        canvas.paste(image, (x, y))

        tensor = self.transform(canvas)
        return tensor.unsqueeze(0).to(self.device)

    def preprocess_gatekeeper_image(self, image: Image.Image) -> torch.Tensor:
        """
        Applies direct 224x224 RGB resize and ImageNet normalization.
        Matches the Stage 1 gatekeeper training/eval pipeline.
        """
        image = ImageOps.exif_transpose(image).convert("RGB")
        tensor = self.gatekeeper_transform(image)
        return tensor.unsqueeze(0).to(self.device)

    def preprocess_crop_image(self, image: Image.Image) -> torch.Tensor:
        """
        Applies direct 224x224 RGB resize and ImageNet normalization.
        Matches the Stage 2 crop identifier training/eval pipeline.
        """
        image = ImageOps.exif_transpose(image).convert("RGB")
        tensor = self.crop_transform(image)
        return tensor.unsqueeze(0).to(self.device)

    def get_readiness_status(self) -> Dict[str, Any]:
        """
        Returns real-time readiness status across all 3 AI pipeline stages.
        """
        gk_ready = (self.gatekeeper_model is not None) if settings.AI_GATEKEEPER_ENABLED else True
        crop_ready = (self.crop_model is not None) if settings.AI_CROP_ENABLED else True
        disease_ready = (self.model is not None)
        all_ready = gk_ready and crop_ready and disease_ready

        return {
            "ready": all_ready,
            "stages": {
                "stage1_gatekeeper": {
                    "enabled": settings.AI_GATEKEEPER_ENABLED,
                    "loaded": self.gatekeeper_model is not None,
                    "threshold": self.gatekeeper_threshold,
                    "checkpoint": Path(settings.AI_GATEKEEPER_MODEL_PATH).name,
                },
                "stage2_crop_identifier": {
                    "enabled": settings.AI_CROP_ENABLED,
                    "loaded": self.crop_model is not None,
                    "threshold": self.crop_threshold,
                    "checkpoint": Path(settings.AI_CROP_MODEL_PATH).name,
                },
                "stage3_disease_classifier": {
                    "loaded": self.model is not None,
                    "threshold": self.uncertainty_threshold,
                    "checkpoint": Path(settings.AI_MODEL_PATH).name,
                },
            },
        }

    def diagnose_image(
        self,
        image_bytes: bytes,
        filename: Optional[str] = None,
        user_id: str = "usr-default",
        farm_id: str = "farm-1",
        image_url: Optional[str] = None,
        request_id: Optional[str] = None,
    ) -> ScanDiagnosisResponse:
        """
        Executes three-stage diagnosis pipeline on raw image bytes:
        Stage 1: Leaf Gatekeeper binary classifier (MobileNetV3-Small) validates foliage presence.
                 Rejects non-leaf inputs (people, hands, pots, floors, equipment) before crop inference.
        Stage 2: Crop Identifier & Open-Set Classifier (MobileNetV3-Small) validates supported crop species.
                 Rejects non-target foliage (lettuce, monstera, cucumber, weeds) and ambiguous leaves.
        Stage 3: 6-Class plant disease classifier (MobileNetV3-Small) identifies pathology on confirmed crops.
        """
        t_pipeline_start = time.perf_counter()
        resolved_request_id = request_id or f"req-{uuid.uuid4().hex[:12]}"
        image_id = f"img-{uuid.uuid4().hex[:12]}"
        stage1_ms: float = 0.0
        stage2_ms: float = 0.0
        stage3_ms: float = 0.0

        if not image_bytes:
            raise ValueError("Empty image data provided.")

        try:
            image = Image.open(io.BytesIO(image_bytes))
            image.verify()
        except (OSError, ValueError, UnidentifiedImageError) as exc:
            raise ValueError(f"Corrupt or unsupported image format: {exc}")

        # Reopen after verify()
        image = Image.open(io.BytesIO(image_bytes))

        # --- Stage 1: Leaf Gatekeeper Validation ---
        gk_confidence: Optional[float] = None
        if settings.AI_GATEKEEPER_ENABLED:
            if self.gatekeeper_model is None:
                self._load_gatekeeper_model()
                if self.gatekeeper_model is None:
                    raise RuntimeError("Gatekeeper leaf validation service is unavailable.")

            try:
                t_s1_start = time.perf_counter()
                gk_tensor = self.preprocess_gatekeeper_image(image)
                with torch.no_grad():
                    gk_logits = self.gatekeeper_model(gk_tensor)
                    gk_probs = torch.softmax(gk_logits, dim=1)[0].cpu().numpy()
                stage1_ms = round((time.perf_counter() - t_s1_start) * 1000.0, 2)
            except Exception as exc:
                logger.error(f"Gatekeeper leaf validation inference error: {exc}")
                raise RuntimeError(f"Gatekeeper leaf validation failed: {exc}")

            # Index 0 is non_leaf, Index 1 is leaf
            p_non_leaf = float(gk_probs[0])
            p_leaf = float(gk_probs[1])

            if p_leaf < self.gatekeeper_threshold:
                # REJECT: Non-leaf detected!
                scan_id = f"scan-{uuid.uuid4().hex[:8]}"
                timestamp_str = time.strftime("Today, %I:%M %p")
                resolved_img_url = (
                    image_url
                    or f"https://images.unsplash.com/photo-1592417817098-8f3d6910a566?w=600&scan={scan_id}"
                )
                rejection_recommendations = [
                    "Position the camera 10–20 cm above a single plant canopy.",
                    "Avoid capturing hands, growers, greenhouse framing, or floor media.",
                    "Ensure uniform diffuse lighting without direct glare or deep shadows.",
                    "Focus directly on a cluster of coriander or fenugreek foliage.",
                ]
                rejection_confidence = round(p_non_leaf, 4)
                total_pipeline_ms = round((time.perf_counter() - t_pipeline_start) * 1000.0, 2)
                timing_breakdown = {
                    "request_id": resolved_request_id,
                    "stage1_gatekeeper_ms": stage1_ms,
                    "stage2_crop_id_ms": 0.0,
                    "stage3_disease_ms": 0.0,
                    "model_inference_ms": stage1_ms,
                    "backend_processing_ms": total_pipeline_ms,
                }

                domain_scan = DomainAIScan(
                    id=scan_id,
                    farm_id=farm_id,
                    user_id=user_id,
                    plant_type="Unknown",
                    disease_name="Non-Leaf Object Detected",
                    is_healthy=False,
                    confidence=0.0,
                    image_url=resolved_img_url,
                    timestamp=timestamp_str,
                    recommendations=rejection_recommendations,
                    is_leaf=False,
                    status="rejected",
                    rejection_reason="non_leaf_detected",
                    gatekeeper_confidence=rejection_confidence,
                    crop_name="Unknown",
                    crop_confidence=0.0,
                    crop_status="rejected",
                    model_version=self.model_version,
                    request_id=resolved_request_id,
                    image_id=image_id,
                    inference_ms=stage1_ms,
                )
                db.scans[scan_id] = domain_scan

                return ScanDiagnosisResponse(
                    id=scan_id,
                    plantType="Unknown",
                    diseaseName="Non-Leaf Object Detected",
                    isHealthy=False,
                    confidence=0.0,
                    imageUrl=resolved_img_url,
                    timestamp=timestamp_str,
                    recommendations=rejection_recommendations,
                    predictedCrop="Unknown",
                    predictedDisease="Non-Leaf Object Detected",
                    rawClass="non_leaf",
                    isUncertain=True,
                    uncertaintyMessage=(
                        "The uploaded photograph does not appear to contain coriander or fenugreek foliage. "
                        "Please ensure the camera is focused directly on a plant leaf."
                    ),
                    topPredictions=[],
                    thresholdApplied=self.gatekeeper_threshold,
                    isLeaf=False,
                    status="rejected",
                    rejectionReason="non_leaf_detected",
                    gatekeeperConfidence=rejection_confidence,
                    cropName="Unknown",
                    cropConfidence=0.0,
                    cropStatus="rejected",
                    modelVersion=self.model_version,
                    requestId=resolved_request_id,
                    imageId=image_id,
                    inferenceMs=stage1_ms,
                    timingBreakdown=timing_breakdown,
                )
            else:
                gk_confidence = round(p_leaf, 4)

        # --- Stage 2: Crop Identification & Open-Set Foliage Validation ---
        detected_crop: Optional[str] = None
        crop_confidence: Optional[float] = None
        crop_status: str = "accepted"

        if settings.AI_CROP_ENABLED:
            if self.crop_model is None:
                self._load_crop_model()
                if self.crop_model is None:
                    raise RuntimeError("Crop identification service is unavailable.")

            try:
                t_s2_start = time.perf_counter()
                crop_tensor = self.preprocess_crop_image(image)
                with torch.no_grad():
                    crop_logits = self.crop_model(crop_tensor)
                    crop_probs = torch.softmax(crop_logits, dim=1)[0].cpu().numpy()
                stage2_ms = round((time.perf_counter() - t_s2_start) * 1000.0, 2)
            except Exception as exc:
                logger.error(f"Crop identification inference error: {exc}")
                raise RuntimeError(f"Crop identification failed: {exc}")

            pred_crop_idx = int(np.argmax(crop_probs))
            p_uns = float(crop_probs[2])
            pred_crop_prob = float(crop_probs[pred_crop_idx])

            # Case 1: Predicted as unsupported plant species
            if pred_crop_idx == 2 or p_uns >= 0.50:
                scan_id = f"scan-{uuid.uuid4().hex[:8]}"
                timestamp_str = time.strftime("Today, %I:%M %p")
                resolved_img_url = (
                    image_url
                    or f"https://images.unsplash.com/photo-1592417817098-8f3d6910a566?w=600&scan={scan_id}"
                )
                rejection_recommendations = [
                    "VertiFarm AI currently diagnoses coriander and fenugreek crops.",
                    "Ensure the camera is focused on supported vertical farm foliage.",
                    "Avoid uploading non-target foliage (e.g. lettuce, monstera, tomato, cucumber, or weeds).",
                    "Capture a single leaf in uniform diffuse lighting for best accuracy.",
                ]
                uns_conf = round(p_uns, 4)
                model_inference_ms = round(stage1_ms + stage2_ms, 2)
                total_pipeline_ms = round((time.perf_counter() - t_pipeline_start) * 1000.0, 2)
                timing_breakdown = {
                    "request_id": resolved_request_id,
                    "stage1_gatekeeper_ms": stage1_ms,
                    "stage2_crop_id_ms": stage2_ms,
                    "stage3_disease_ms": 0.0,
                    "model_inference_ms": model_inference_ms,
                    "backend_processing_ms": total_pipeline_ms,
                }

                domain_scan = DomainAIScan(
                    id=scan_id,
                    farm_id=farm_id,
                    user_id=user_id,
                    plant_type="Unknown",
                    disease_name="Unsupported Plant Detected",
                    is_healthy=False,
                    confidence=0.0,
                    image_url=resolved_img_url,
                    timestamp=timestamp_str,
                    recommendations=rejection_recommendations,
                    is_leaf=True,
                    status="rejected",
                    rejection_reason="unsupported_crop",
                    gatekeeper_confidence=gk_confidence,
                    crop_name="Unknown",
                    crop_confidence=uns_conf,
                    crop_status="rejected",
                    model_version=self.model_version,
                    request_id=resolved_request_id,
                    image_id=image_id,
                    inference_ms=model_inference_ms,
                )
                db.scans[scan_id] = domain_scan

                return ScanDiagnosisResponse(
                    id=scan_id,
                    plantType="Unknown",
                    diseaseName="Unsupported Plant Detected",
                    isHealthy=False,
                    confidence=0.0,
                    imageUrl=resolved_img_url,
                    timestamp=timestamp_str,
                    recommendations=rejection_recommendations,
                    predictedCrop="Unknown",
                    predictedDisease="Unsupported Plant Detected",
                    rawClass="unsupported",
                    isUncertain=True,
                    uncertaintyMessage=(
                        "The uploaded plant foliage does not match supported crops (Coriander or Fenugreek). "
                        "Disease diagnosis is restricted to supported crops to prevent misdiagnosis."
                    ),
                    topPredictions=[],
                    thresholdApplied=self.crop_threshold,
                    isLeaf=True,
                    status="rejected",
                    rejectionReason="unsupported_crop",
                    gatekeeperConfidence=gk_confidence,
                    cropName="Unknown",
                    cropConfidence=uns_conf,
                    cropStatus="rejected",
                    modelVersion=self.model_version,
                    requestId=resolved_request_id,
                    imageId=image_id,
                    inferenceMs=model_inference_ms,
                    timingBreakdown=timing_breakdown,
                )

            # Case 2: Predicted coriander or fenugreek, but confidence below threshold
            elif pred_crop_prob < self.crop_threshold:
                scan_id = f"scan-{uuid.uuid4().hex[:8]}"
                timestamp_str = time.strftime("Today, %I:%M %p")
                resolved_img_url = (
                    image_url
                    or f"https://images.unsplash.com/photo-1592417817098-8f3d6910a566?w=600&scan={scan_id}"
                )
                rejection_recommendations = [
                    "Crop classification confidence is below the required certainty threshold.",
                    "Position the camera 10–20 cm directly above a single healthy or diseased leaf.",
                    "Ensure adequate, non-reflective lighting across the plant surface.",
                    "Avoid partial occlusions, extreme blur, or multiple overlapping crop species.",
                ]
                unc_conf = round(pred_crop_prob, 4)
                model_inference_ms = round(stage1_ms + stage2_ms, 2)
                total_pipeline_ms = round((time.perf_counter() - t_pipeline_start) * 1000.0, 2)
                timing_breakdown = {
                    "request_id": resolved_request_id,
                    "stage1_gatekeeper_ms": stage1_ms,
                    "stage2_crop_id_ms": stage2_ms,
                    "stage3_disease_ms": 0.0,
                    "model_inference_ms": model_inference_ms,
                    "backend_processing_ms": total_pipeline_ms,
                }

                domain_scan = DomainAIScan(
                    id=scan_id,
                    farm_id=farm_id,
                    user_id=user_id,
                    plant_type="Unknown",
                    disease_name="Unable to Identify Crop",
                    is_healthy=False,
                    confidence=0.0,
                    image_url=resolved_img_url,
                    timestamp=timestamp_str,
                    recommendations=rejection_recommendations,
                    is_leaf=True,
                    status="rejected",
                    rejection_reason="uncertain_crop",
                    gatekeeper_confidence=gk_confidence,
                    crop_name="Unknown",
                    crop_confidence=unc_conf,
                    crop_status="uncertain",
                    model_version=self.model_version,
                    request_id=resolved_request_id,
                    image_id=image_id,
                    inference_ms=model_inference_ms,
                )
                db.scans[scan_id] = domain_scan

                return ScanDiagnosisResponse(
                    id=scan_id,
                    plantType="Unknown",
                    diseaseName="Unable to Identify Crop",
                    isHealthy=False,
                    confidence=0.0,
                    imageUrl=resolved_img_url,
                    timestamp=timestamp_str,
                    recommendations=rejection_recommendations,
                    predictedCrop="Unknown",
                    predictedDisease="Unable to Identify Crop",
                    rawClass="uncertain",
                    isUncertain=True,
                    uncertaintyMessage=(
                        f"Crop identification confidence ({pred_crop_prob * 100:.1f}%) is below the required "
                        f"diagnostic threshold ({self.crop_threshold * 100:.0f}%). Foliage identity is inconclusive."
                    ),
                    topPredictions=[],
                    thresholdApplied=self.crop_threshold,
                    isLeaf=True,
                    status="rejected",
                    rejectionReason="uncertain_crop",
                    gatekeeperConfidence=gk_confidence,
                    cropName="Unknown",
                    cropConfidence=unc_conf,
                    cropStatus="uncertain",
                    modelVersion=self.model_version,
                    requestId=resolved_request_id,
                    imageId=image_id,
                    inferenceMs=model_inference_ms,
                    timingBreakdown=timing_breakdown,
                )

            # Case 3: Confirmed supported crop
            else:
                detected_crop = "Coriander" if pred_crop_idx == 0 else "Fenugreek"
                crop_confidence = round(pred_crop_prob, 4)
                crop_status = "accepted"

        # --- Stage 3: 6-Class Disease Classification ---
        # Lazy re-load if model wasn't loaded initially
        if self.model is None:
            self._load_model()
            if self.model is None:
                raise RuntimeError("Diagnostic ML model is not available or failed to load.")

        t_s3_start = time.perf_counter()
        input_tensor = self.preprocess_image(image)

        with torch.no_grad():
            logits = self.model(input_tensor)
            probabilities = torch.softmax(logits, dim=1)[0].cpu().numpy()
        stage3_ms = round((time.perf_counter() - t_s3_start) * 1000.0, 2)

        # Restrict candidate diseases to the confirmed crop if Stage 2 identified the crop
        valid_indices = list(range(len(self.class_names)))
        if detected_crop == "Coriander":
            valid_indices = [i for i, name in enumerate(self.class_names) if name.startswith("coriander_")]
        elif detected_crop == "Fenugreek":
            valid_indices = [i for i, name in enumerate(self.class_names) if name.startswith("fenugreek_")]

        # Select top disease within the crop-specific valid indices
        sub_probs = [probabilities[i] for i in valid_indices]
        sub_best = int(np.argmax(sub_probs))
        pred_idx = valid_indices[sub_best]
        pred_class = self.class_names[pred_idx]
        confidence = float(probabilities[pred_idx])

        # Top predictions prioritized by probability within the crop
        sorted_sub_indices = sorted(valid_indices, key=lambda i: probabilities[i], reverse=True)
        top_predictions: List[PredictionDetail] = []
        for idx in sorted_sub_indices[:3]:
            cls_name = self.class_names[idx]
            info = CROP_MAPPING.get(cls_name, {"crop": "Unknown", "disease": cls_name, "is_healthy": False})
            top_predictions.append(
                PredictionDetail(
                    class_name=cls_name,
                    crop=info["crop"],
                    disease=info["disease"],
                    is_healthy=info["is_healthy"],
                    confidence=round(float(probabilities[idx]) * 100, 1),
                )
            )

        crop_info = CROP_MAPPING.get(
            pred_class,
            {"crop": detected_crop or "Unknown", "disease": pred_class, "is_healthy": False, "recommendations": []},
        )

        is_uncertain = confidence < self.uncertainty_threshold
        uncertainty_msg = None
        if is_uncertain:
            uncertainty_msg = (
                f"Prediction confidence ({confidence * 100:.1f}%) is below the diagnostic threshold "
                f"({self.uncertainty_threshold * 100:.0f}%). Symptoms may be early-stage or ambiguous. "
                "Manual agronomic confirmation recommended."
            )

        scan_id = f"scan-{uuid.uuid4().hex[:8]}"
        timestamp_str = time.strftime("Today, %I:%M %p")
        resolved_img_url = (
            image_url
            or f"https://images.unsplash.com/photo-1592417817098-8f3d6910a566?w=600&scan={scan_id}"
        )

        total_pipeline_ms = round((time.perf_counter() - t_pipeline_start) * 1000.0, 2)
        model_inference_ms = round(stage1_ms + stage2_ms + stage3_ms, 2)
        timing_breakdown = {
            "request_id": resolved_request_id,
            "stage1_gatekeeper_ms": stage1_ms,
            "stage2_crop_id_ms": stage2_ms,
            "stage3_disease_ms": stage3_ms,
            "model_inference_ms": model_inference_ms,
            "backend_processing_ms": total_pipeline_ms,
        }

        # Store in database
        domain_scan = DomainAIScan(
            id=scan_id,
            farm_id=farm_id,
            user_id=user_id,
            plant_type=detected_crop or crop_info["crop"],
            disease_name=crop_info["disease"],
            is_healthy=crop_info["is_healthy"],
            confidence=round(confidence * 100, 1),
            image_url=resolved_img_url,
            timestamp=timestamp_str,
            recommendations=crop_info.get("recommendations", []),
            is_leaf=True,
            status="diagnosed",
            rejection_reason=None,
            gatekeeper_confidence=gk_confidence,
            crop_name=detected_crop or crop_info["crop"],
            crop_confidence=crop_confidence,
            crop_status=crop_status,
            model_version=self.model_version,
            request_id=resolved_request_id,
            image_id=image_id,
            inference_ms=model_inference_ms,
        )
        db.scans[scan_id] = domain_scan

        return ScanDiagnosisResponse(
            id=scan_id,
            plantType=detected_crop or crop_info["crop"],
            diseaseName=crop_info["disease"],
            isHealthy=crop_info["is_healthy"],
            confidence=round(confidence * 100, 1),
            imageUrl=resolved_img_url,
            timestamp=timestamp_str,
            recommendations=crop_info.get("recommendations", []),
            predictedCrop=detected_crop or crop_info["crop"],
            predictedDisease=crop_info["disease"],
            rawClass=pred_class,
            isUncertain=is_uncertain,
            uncertaintyMessage=uncertainty_msg,
            topPredictions=top_predictions,
            thresholdApplied=self.uncertainty_threshold,
            isLeaf=True,
            status="diagnosed",
            rejectionReason=None,
            gatekeeperConfidence=gk_confidence,
            cropName=detected_crop or crop_info["crop"],
            cropConfidence=crop_confidence,
            cropStatus=crop_status,
            modelVersion=self.model_version,
            requestId=resolved_request_id,
            imageId=image_id,
            inferenceMs=model_inference_ms,
            timingBreakdown=timing_breakdown,
        )

    def get_scans(self, user_id: str) -> List[AIScan]:
        """
        Retrieves historical AI plant health diagnosis scans.
        """
        scans = [s for s in db.scans.copy().values() if s.user_id == user_id or s.id == "scan-1"]
        # Return newest first
        return [
            AIScan(
                id=s.id,
                plantType=s.plant_type,
                diseaseName=s.disease_name,
                isHealthy=s.is_healthy,
                confidence=s.confidence,
                imageUrl=s.image_url,
                timestamp=s.timestamp,
                recommendations=s.recommendations,
                isLeaf=getattr(s, "is_leaf", True),
                status=getattr(s, "status", "diagnosed"),
                rejectionReason=getattr(s, "rejection_reason", None),
                gatekeeperConfidence=getattr(s, "gatekeeper_confidence", None),
                cropName=getattr(s, "crop_name", None),
                cropConfidence=getattr(s, "crop_confidence", None),
                cropStatus=getattr(s, "crop_status", "accepted"),
                modelVersion=getattr(s, "model_version", self.model_version),
                requestId=getattr(s, "request_id", None),
                imageId=getattr(s, "image_id", None),
                inferenceMs=getattr(s, "inference_ms", None),
            )
            for s in reversed(scans)
        ]

    def get_scan_by_id(self, scan_id: str, user_id: str) -> Optional[AIScan]:
        """
        Retrieves specific scan details.
        """
        s = db.scans.get(scan_id)
        if not s or (s.user_id != user_id and s.id != "scan-1"):
            return None
        return AIScan(
            id=s.id,
            plantType=s.plant_type,
            diseaseName=s.disease_name,
            isHealthy=s.is_healthy,
            confidence=s.confidence,
            imageUrl=s.image_url,
            timestamp=s.timestamp,
            recommendations=s.recommendations,
            isLeaf=getattr(s, "is_leaf", True),
            status=getattr(s, "status", "diagnosed"),
            rejectionReason=getattr(s, "rejection_reason", None),
            gatekeeperConfidence=getattr(s, "gatekeeper_confidence", None),
            cropName=getattr(s, "crop_name", None),
            cropConfidence=getattr(s, "crop_confidence", None),
            cropStatus=getattr(s, "crop_status", "accepted"),
            modelVersion=getattr(s, "model_version", self.model_version),
            requestId=getattr(s, "request_id", None),
            imageId=getattr(s, "image_id", None),
            inferenceMs=getattr(s, "inference_ms", None),
        )

    def get_camera_status(self, user_id: str) -> CameraCapture:
        """
        Retrieves optical camera status.
        """
        owned_farm_ids = {farm.id for farm in db.farms.copy().values() if farm.owner_id == user_id}
        cam = max(
            (capture for capture in db.camera_captures.copy().values() if capture.farm_id in owned_farm_ids),
            key=lambda capture: capture.timestamp,  # UTC ISO timestamps sort after the seed's time-only value.
            default=None,
        )
        if cam:
            return CameraCapture(
                id=cam.id,
                cameraId=cam.camera_id,
                zoneName=cam.zone_name,
                imageUrl=cam.image_url,
                timestamp=cam.timestamp,
                isLive=cam.is_live,
                nextCaptureIn=cam.next_capture_in,
            )
        return CameraCapture(
            id="cam-1",
            cameraId="ESP32-CAM-01",
            zoneName="Greenhouse 1 - Zone 1",
            imageUrl="https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?w=800",
            timestamp="10:30 AM",
            isLive=False,
            nextCaptureIn="04:52",
        )


ai_service = AIService()
