# VertiSense AI — Phase 4: Leaf Gatekeeper Pipeline Integration Report

## 1. Executive Summary

- **Objective:** Deploy a two-stage computer vision inference pipeline that validates foliage presence before invoking the 6-class plant disease classifier. This resolves the critical production defect where photographs of non-leaf objects (growers' faces, hands, pots, nursery trays, greenhouse framing, or floors) were assigned plant disease labels (such as coriander bacterial blight).
- **Core Outcome:** Full integration of the Stage 1 Binary Leaf Gatekeeper (`models/mobilenet_v3_small_leaf_gatekeeper.pth`) into the FastAPI backend service (`backend/app/services/ai_service.py`) and Expo React Native mobile client (`app/ai/result.tsx`).
- **Key Safety Invariants:**
  1. **Strict Rejection:** Non-leaf inputs are rejected before Stage 2 six-class inference is invoked (Stage 2 call count $= 0$).
  2. **Fail-Closed Architecture:** If the gatekeeper checkpoint is missing, corrupted, or encounters an unexpected runtime error, the service fails closed with `RuntimeError` mapped to `HTTP 503 Service Unavailable`, strictly preventing unvalidated fallback to disease inference.
  3. **Preserved Positive Inference:** Valid leaf inputs continue to pass Stage 1 ($P(\text{leaf}) \ge 0.75$) and receive full disease diagnosis from `models/mobilenet_v3_small_class_weighted.pth`.
  4. **Singleton Lifecycle:** Both Stage 1 and Stage 2 models are instantiated once in memory at startup as persistent singletons on `ai_service`.

---

## 2. Two-Stage Pipeline Architecture

```
Client Image Upload (Multipart File / Base64 / Local Path)
                         │
                         ▼
           ┌───────────────────────────┐
           │ Layer 1: Image Decoding   │
           │ PIL verify() & EXIF Trans │
           └─────────────┬─────────────┘
                         │
                         ▼
           ┌───────────────────────────┐
           │ Layer 2: Stage 1 Gate     │
           │ Binary Leaf Classifier    │
           │ MobileNetV3-Small (224px) │
           └─────────────┬─────────────┘
                         │
         ┌───────────────┴───────────────┐
         │                               │
         ▼ P(leaf) < 0.75                ▼ P(leaf) >= 0.75
┌─────────────────────────────┐   ┌─────────────────────────────┐
│  REJECT: Structured Payload │   │ Layer 3: Stage 2 Disease    │
│  HTTP 200                   │   │ 6-Class Disease Classifier  │
│  isLeaf: false              │   │ MobileNetV3-Small (224px)   │
│  status: "rejected"         │   └──────────────┬──────────────┘
│  diseaseName: "Non-Leaf"    │                  │
│  topPredictions: []         │                  ▼
│  Stage 2 Invocation: ZERO   │   ┌─────────────────────────────┐
└─────────────────────────────┘   │ PASS: Diagnostic Report     │
                                  │ HTTP 200                    │
                                  │ isLeaf: true                │
                                  │ status: "diagnosed"         │
                                  │ crop & disease prediction   │
                                  └─────────────────────────────┘
```

---

## 3. Backend Implementation Details

### 3.1 Configuration (`backend/app/core/config.py`)
Centralized settings governing the gatekeeper pipeline:
- `AI_GATEKEEPER_MODEL_PATH`: Points to `models/mobilenet_v3_small_leaf_gatekeeper.pth`.
- `AI_GATEKEEPER_METADATA_PATH`: Points to `models/mobilenet_v3_small_leaf_gatekeeper_metadata.json`.
- `AI_GATEKEEPER_THRESHOLD`: Default `0.75` ($P(\text{leaf}) \ge 0.75$ required for admission).
- `AI_GATEKEEPER_ENABLED`: Default `True` (allows instant bypass for testing or rollbacks).

### 3.2 Schemas & Domain Models (`backend/app/schemas/scan.py`, `backend/app/models/domain.py`)
Extended `AIScan` and `ScanDiagnosisResponse` with structured gatekeeper attributes:
- `isLeaf: bool = Field(default=True, alias="isLeaf")`
- `status: Optional[str] = Field(default="diagnosed", alias="status")`
- `rejectionReason: Optional[str] = Field(default=None, alias="rejectionReason")`
- `gatekeeperConfidence: Optional[float] = Field(default=None, alias="gatekeeperConfidence")`

### 3.3 Two-Stage Inference Execution (`backend/app/services/ai_service.py`)
- `_load_gatekeeper_model()` loads the 2-class `MobileNetV3-Small` architecture and state dict at startup into `self.gatekeeper_model`.
- `preprocess_gatekeeper_image()` executes aspect-ratio-preserving EXIF transposition, direct $224 \times 224$ resizing, and standard ImageNet normalization matching the training distribution.
- `diagnose_image()` evaluates Stage 1 logits via Softmax:
  - If $P(\text{leaf}) < 0.75$: Records structured rejection domain scan in `db.scans` and returns `ScanDiagnosisResponse` with `isLeaf=False`, `rejectionReason="non_leaf_detected"`, and `diseaseName="Non-Leaf Object Detected"`. Stage 2 is skipped completely.
  - If $P(\text{leaf}) \ge 0.75$: Evaluates Stage 2 six-class disease model, attaching `isLeaf=True` and `gatekeeperConfidence=round(p_leaf, 4)`.

---

## 4. Response Payload Contracts

### 4.1 Rejected Non-Leaf Payload (HTTP 200)
```json
{
  "id": "scan-a7b3c2d1",
  "isLeaf": false,
  "status": "rejected",
  "rejectionReason": "non_leaf_detected",
  "gatekeeperConfidence": 0.991,
  "confidence": 0.0,
  "plantType": "Unknown",
  "diseaseName": "Non-Leaf Object Detected",
  "isHealthy": false,
  "isUncertain": true,
  "uncertaintyMessage": "The uploaded photograph does not appear to contain coriander or fenugreek foliage. Please ensure the camera is focused directly on a plant leaf.",
  "recommendations": [
    "Position the camera 10–20 cm above a single plant canopy.",
    "Avoid capturing hands, growers, greenhouse framing, or floor media.",
    "Ensure uniform diffuse lighting without direct glare or deep shadows.",
    "Focus directly on a cluster of coriander or fenugreek foliage."
  ],
  "imageUrl": "https://images.unsplash.com/photo-1592417817098-8f3d6910a566?w=600&scan=scan-a7b3c2d1",
  "timestamp": "Today, 04:52 AM",
  "predictedCrop": "Unknown",
  "predictedDisease": "Non-Leaf Object Detected",
  "rawClass": "non_leaf",
  "topPredictions": [],
  "thresholdApplied": 0.75
}
```

### 4.2 Admitted Plant Foliage Payload (HTTP 200)
```json
{
  "id": "scan-e4f5a6b7",
  "isLeaf": true,
  "status": "diagnosed",
  "rejectionReason": null,
  "gatekeeperConfidence": 1.0,
  "confidence": 83.2,
  "plantType": "Coriander",
  "diseaseName": "Healthy",
  "isHealthy": true,
  "isUncertain": false,
  "uncertaintyMessage": null,
  "recommendations": [
    "Foliage demonstrates strong chlorophyll density and healthy leaf morphology.",
    "Maintain current EC, pH, and photoperiod targets for the vegetative growth phase.",
    "Continue automated microclimate regulation and preventive scouting."
  ],
  "imageUrl": "https://images.unsplash.com/photo-1592417817098-8f3d6910a566?w=600&scan=scan-e4f5a6b7",
  "timestamp": "Today, 04:52 AM",
  "predictedCrop": "Coriander",
  "predictedDisease": "Healthy",
  "rawClass": "coriander_healthy",
  "topPredictions": [
    {
      "class_name": "coriander_healthy",
      "crop": "Coriander",
      "disease": "Healthy",
      "is_healthy": true,
      "confidence": 83.2
    },
    {
      "class_name": "coriander_bacterial_blight",
      "crop": "Coriander",
      "disease": "Bacterial Blight",
      "is_healthy": false,
      "confidence": 12.1
    },
    {
      "class_name": "coriander_powdery_mildew",
      "crop": "Coriander",
      "disease": "Powdery Mildew",
      "is_healthy": false,
      "confidence": 4.7
    }
  ],
  "thresholdApplied": 0.60
}
```

---

## 5. Mobile Client Integration

### 5.1 Type Definitions (`types/index.ts`)
Updated `AIScan` and `ScanDiagnosisResponse` with optional `isLeaf?: boolean`, `status?: string`, `rejectionReason?: string | null`, and `gatekeeperConfidence?: number | null`.

### 5.2 AI Service Abstraction (`services/aiService.ts`)
Updated mock fallback to mirror the backend contract with `isLeaf: true`, `status: "diagnosed"`, and `gatekeeperConfidence: 0.992`.

### 5.3 Diagnostic Result Screen (`app/ai/result.tsx`)
Added dynamic rejection state handling (`isRejected`):
1. **Photo Header Overlay:** Displays `"Non-Leaf Detected"` badge instead of generic crop name.
2. **Rejection Banner Card:** High-contrast botanical alert card (`Ionicons alert-circle`) with clear rejection messaging.
3. **Rejection Summary Card:** Replaces disease condition gauges and treatment instructions with validation status, rejection confidence percentage, and non-crop filtering explanations.
4. **Conditional Probabilities Card:** Hides the 6-class probability distribution completely for rejected inputs.
5. **Guidance Section:** Changes title to `"Foliage Capture Guidance"` with camera positioning instructions.
6. **Primary Call to Action:** Replaces `"Scan Another Plant"` with `"Retake Leaf Photo"` routing directly back to camera view.

---

## 6. Empirical Validation Results

### 6.1 End-to-End Fixture Diagnostics (Live Service Checks)

| Fixture Name | Category | Fixture Path | `isLeaf` | Status | Disease Label | Conf | Gatekeeper Conf | Stage 2 Called |
|---|---|---|---|---|---|---|---|---|
| `healthy_coriander` | Target Foliage | `dataset_processed/test/coriander_healthy/*.png` | `True` | `diagnosed` | Healthy | 83.2% | 1.0000 | **YES** |
| `diseased_coriander` | Target Foliage | `dataset_processed/test/coriander_bacterial_blight/*.png` | `True` | `diagnosed` | Bacterial Blight | 34.9% | 1.0000 | **YES** |
| `face` | People / Face | `dataset_negative/raw/people_faces/*.jpg` | `False` | `rejected` | Non-Leaf Object Detected | 0.0% | 0.9910 | **NO (0 calls)** |
| `hand` | Hands / Skin | `dataset_negative/raw/hands_skin/*.jpg` | `False` | `rejected` | Non-Leaf Object Detected | 0.0% | 1.0000 | **NO (0 calls)** |
| `tray` | Growing Media | `dataset_negative/raw/growing_media/*.jpg` | `False` | `rejected` | Non-Leaf Object Detected | 0.0% | 1.0000 | **NO (0 calls)** |
| `non_target_foliage` | General Foliage | `dataset_negative/raw/non_target_foliage/*.jpg` | `False` | `rejected` | Non-Leaf Object Detected | 0.0% | 1.0000 | **NO (0 calls)** |

### 6.2 Automated Test Suites
Full test execution across all 4 backend test suites:
```bash
python -m pytest backend/tests/test_gatekeeper_pipeline.py backend/tests/test_scans.py backend/tests/test_gatekeeper_model.py backend/tests/test_gatekeeper_dataset.py -v
```
**Result: 38 passed in 11.56s (100% passing).**

Breakdown:
- `backend/tests/test_gatekeeper_pipeline.py`: 9/9 passed (singleton persistence, positive admission, face rejection, hand rejection, media rejection, infrastructure rejection, non-target foliage rejection, missing checkpoint fail-closed, inference crash fail-closed).
- `backend/tests/test_scans.py`: 15/15 passed (list, get, camera status, upload, JSON filepath, base64, corrupted image, auth headers, token validation, real leaf inference, schema completeness, non-leaf rejection, multipart name, confidence range).
- `backend/tests/test_gatekeeper_model.py`: 6/6 passed (binary label mapping, preprocessing tensor shape, augmentation isolation, architecture head, checkpoint loading, deterministic eval).
- `backend/tests/test_gatekeeper_dataset.py`: 8/8 passed (minimum size, vocabulary, zero group leakage, path resolution, no collages, license documentation, negative categories, positive test preservation).

### 6.3 TypeScript Typecheck
```bash
npx tsc --noEmit
```
**Result: 0 errors.**

### 6.4 Git Whitespace Hygiene Check
```bash
git diff --check
```
**Result: Clean, 0 whitespace warnings.**
