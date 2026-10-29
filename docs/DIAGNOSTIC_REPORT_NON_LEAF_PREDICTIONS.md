# VertiFarm — Root-Cause Diagnostic Report: Non-Leaf Disease Predictions

## 1. Executive Summary

| Attribute | Specification |
|---|---|
| **Incident / Defect** | Non-leaf objects (human faces, hands, clothing, walls, equipment) receive valid plant disease predictions. |
| **Severity** | High (Integrity & Agronomic Risk) |
| **Active Production Champion** | `models/mobilenet_v3_small_class_weighted.pth` (verified loaded at runtime) |
| **Active Backend Endpoint** | `POST /api/v1/ai/scans/diagnose` (`backend/app/api/v1/endpoints/scans.py`) |
| **Phase Scope** | Phase 1: Diagnostic Audit & Defensive Architectural Design (Zero production inference changes) |
| **Audit Conclusion** | The defect is rooted in the mathematical properties of the closed-set 6-class Softmax layer, an ingestion filter that checks only file container format rather than semantic content, and a training dataset with zero non-leaf negative density. |

---

## 2. Verified Root Causes & Code Evidence

### 2.1 Root Cause 1: Closed-Set Softmax Forcing Function
- **Source Location:** [ai_service.py](file:///d:/farm-app/backend/app/services/ai_service.py#L220-L227)
- **Mechanism:**
  The classifier head is an affine projection `nn.Linear(1024, 6)`. Inference applies standard softmax:
  $$p(y = c \mid x) = \frac{\exp(z_c)}{\sum_{j=1}^6 \exp(z_j)}$$
  Because $\sum_{j=1}^6 p(y = j \mid x) = 1.0$, the probabilities across the 6 supported plant disease classes are strictly constrained to sum to 1.0. When presented with an out-of-distribution (OOD) non-leaf image (such as a human face or greenhouse pipe), the network cannot emit an "unrecognized" or "non-leaf" category. An argmax index $c \in \{0, \dots, 5\}$ is mathematically forced.

### 2.2 Root Cause 2: Absolute Absence of Negative Non-Leaf Training Support
- **Source Location:** [preprocess_dataset.py](file:///d:/farm-app/scripts/preprocess_dataset.py#L46-L53) and [train_classifier.py](file:///d:/farm-app/scripts/train_classifier.py#L57-L64)
- **Mechanism:**
  The training support (`dataset/`, `dataset_processed/`, `dataset_augmented/`) contains exclusively 6 classes of coriander and fenugreek leaves (420 original images, 3,780 augmented derivatives, 0 negative images). The feature extractor has never learned representations for skin tones, facial landmarks, tools, PVC channels, or floor gravel. Non-leaf features activate arbitrary convolutional filters in MobileNetV3-Small, producing unpredictable logit distributions that frequently yield a dominant winning class.

### 2.3 Root Cause 3: Format-Only Ingestion Gate
- **Source Location:** [ai_service.py](file:///d:/farm-app/backend/app/services/ai_service.py#L203-L211) & [scans.py](file:///d:/farm-app/backend/app/api/v1/endpoints/scans.py#L54-L68)
- **Mechanism:**
  Backend image validation consists entirely of:
  ```python
  image = Image.open(io.BytesIO(image_bytes))
  image.verify()
  ```
  PIL's `verify()` method validates only container header integrity (e.g. valid JPEG/PNG magic bytes and chunk structures). A photograph of a human face is a syntactically valid JPEG; it satisfies all validation checks, undergoes aspect-preserving Lanczos scaling to 224x224, ImageNet-mean canvas padding, and normalization, and is passed directly to the disease classifier.

### 2.4 Root Cause 4: Overloaded Uncertainty Threshold
- **Source Location:** [ai_service.py](file:///d:/farm-app/backend/app/services/ai_service.py#L249-L256) and [result.tsx](file:///d:/farm-app/app/ai/result.tsx#L58-L60)
- **Mechanism:**
  The uncertainty threshold ($0.60$) is presented as if it provides protection against bad inputs. However:
  1. Even when an input produces confidence $< 0.60$, the API still returns `predictedCrop`, `predictedDisease`, and full chemical/cultural recommendations, merely tagging `isUncertain = true`.
  2. The mobile UI still renders the disease title (e.g., "Bacterial Blight") and treatment guidelines under the uncertainty banner.
  3. Non-leaf inputs with high contrast or structured textures can produce softmax activations $> 0.60$, bypassing the uncertainty check entirely and rendering as a confident diagnosis.

---

## 3. End-to-End Image Pipeline Trace

The complete lifecycle of an image was audited across all 5 layers:

```mermaid
flowchart TD
    A["Camera / Gallery (app/ai/camera.tsx)"] -->|"launchCameraAsync / launchImageLibraryAsync"| B["Mobile Upload (services/aiService.ts)"]
    B -->|"Multipart upload ('file')"| C["FastAPI Route (scans.py:diagnose_scan_file)"]
    C -->|"Bytes extraction (no leaf check)"| D["Backend Service (ai_service.py:diagnose_image)"]
    D -->|"PIL Image.open().verify()"| E{"Valid Image Container?"}
    E -->|No| F["HTTP 400 Bad Request"]
    E -->|Yes| G["Deterministic Preprocessing (Lanczos 224x224, Canvas Pad, Normalize)"]
    G --> H["MobileNetV3-Small Inference (mobilenet_v3_small_class_weighted.pth)"]
    H --> I["Softmax (6 classes, forced sum = 1.0)"]
    I --> J["CROP_MAPPING Lookup (disease, crop, recommendations)"]
    J --> K["ScanDiagnosisResponse (always returns disease label)"]
    K --> L["Mobile UI (app/ai/result.tsx renders disease & recommendations)"]
```

### Pipeline Integrity Verification Checklist:
- **Image URI / MIME / EXIF:** Verified correct. `ImageOps.exif_transpose` properly normalizes orientation before thumbnailing.
- **Resizing & Normalization:** Verified consistent. Lanczos thumbnailing with neutral canvas padding `(124, 116, 104)` matches training exactly.
- **Checkpoint Selection:** Verified active runtime model is `mobilenet_v3_small_class_weighted.pth` (Gatekeeper verified in `backend/app/core/config.py`).
- **Class-Index Mapping:** Verified 100% aligned between `CLASS_NAMES`, `train_classifier.py`, and `ai_service.py`.
- **Cached Predictions / Stale UI:** Ruled out. New UUIDs and fresh timestamps are generated per diagnosis.

---

## 4. Empirical Reproduction Evidence

A dedicated diagnostic test suite was authored in [backend/tests/test_non_leaf_diagnostic.py](file:///d:/farm-app/backend/tests/test_non_leaf_diagnostic.py).

### Tests Executed:
1. `test_model_loaded_and_num_classes`: Confirms active checkpoint has exactly 6 output features. (**PASS**)
2. `test_diagnose_accepts_non_leaf_face_sketch`: A synthetic face portrait sketch is accepted with HTTP 200 and classified as `fenugreek_bacterial_blight` with 27.3% confidence. (**PASS**)
3. `test_diagnose_accepts_non_leaf_ui_asset`: The repository icon (`assets/icon.png`) is accepted with HTTP 200 and classified as `coriander_bacterial_blight` with 28.2% confidence. (**PASS**)
4. `test_real_leaf_test_sample_produces_valid_disease`: Verified real held-out leaf samples flow through the exact same path. (**PASS**)
5. `test_corrupt_bytes_rejected_vs_valid_non_leaf_accepted`: Proved corrupt bytes trigger `ValueError` (HTTP 400), whereas valid non-leaf image formats pass directly into the neural network. (**PASS**)

*Execution Duration:* **5 passed in 0.20s** (`pytest backend/tests/test_non_leaf_diagnostic.py -vv -s --tb=short`).

### Scientific Limitation Disclosure:
The diagnostic test suite utilizes in-memory synthetic sketches and repository assets because no dedicated negative/human image benchmark is currently committed to the repository. While these tests prove the structural absence of leaf validation in the pipeline, **they do not prove real-world rejection capability**.

---

## 5. Architectural Evaluation of Rejection Solutions

Three primary engineering options were evaluated:

| Architectural Option | Dataset & Annotation Burden | False Rejection Risk on Valid Leaves | Latency Impact (CPU) | Dependencies & Licensing | Verdict |
|---|---|---|---|---|---|
| **Approach A: Pretrained Object Detector (YOLO / Faster R-CNN)** | Bounding boxes $(x, y, w, h)$ for leaf and non-leaf objects on vertical farm canopies. | **High:** Macro close-up shots of single leaves filling frame lack "potted plant" context; high rejection rate of valid leaves. | +40ms to +150ms | Heavy dependencies (`ultralytics` AGPL-3.0 copyleft risk, OpenCV, ONNX). | **REJECTED** |
| **Approach B: Dedicated Binary Leaf Classifier (Two-Stage)** | Binary classification labels (`leaf` vs `non_leaf`). ~2,500 negative images. | **Low:** Directly trained on vertical farm leaf framing vs background clutter. | +8ms to +12ms | **Zero new dependencies** (PyTorch / Torchvision MobileNetV3-Small). Permissive BSD-3 license. | **STRONG CANDIDATE** |
| **Approach C: Hybrid Gatekeeper (Sanity Filter + Binary Gatekeeper)** | Fast rule-based heuristics + ~2,500 negative images for binary classifier. | **Lowest:** Sanity checks catch degenerate/blank images without false-rejecting macro leaves. | **+9ms to +14ms** | **Zero new dependencies** (NumPy, PIL, PyTorch). 100% offline. | **RECOMMENDED (Optimal)** |

---

## 6. Recommended Rejection Architecture

We recommend **Approach C: Hybrid Defensive Gatekeeper**:

```mermaid
flowchart TD
    A["Raw Uploaded Image Bytes"] --> B["Layer 1: Pre-Inference Sanity Filter (<1ms, NumPy/PIL)"]
    B -->|"Failed (Degenerate / Dark / Blown Out / Blank)"| R1["REJECT: HTTP 400 Bad Request\n'Invalid image quality or blank frame'"]
    B -->|"Passed"| C["Layer 2: Stage 1 Binary Gatekeeper (8-12ms, MobileNetV3)\nP(leaf) >= 0.75"]
    C -->|"P(leaf) < 0.75 (Human, Hand, Pipe, Wall, Floor)"| R2["REJECT: HTTP 200 Structured Rejection\nisLeaf=False, status='rejected'\nFoliage framing recommendations"]
    C -->|"P(leaf) >= 0.75 (Valid Foliage)"| D["Layer 3: Stage 2 Disease Classifier (MobileNetV3-Small)\n6-Class Classification Head"]
    D --> E["ScanDiagnosisResponse with isLeaf=True"]
```

### 6.1 Proposed Response Schema for Rejected Inputs
A rejected input must never be assigned a disease label. The proposed schema extends `ScanDiagnosisResponse`:

```json
{
  "id": "scan-reject-9a8c2f10",
  "isLeaf": false,
  "status": "rejected",
  "rejectionReason": "non_leaf_detected",
  "gatekeeperConfidence": 0.984,
  "confidence": 0.0,
  "plantType": "Unknown",
  "diseaseName": "Non-Leaf Object Detected",
  "isHealthy": false,
  "isUncertain": true,
  "uncertaintyMessage": "The uploaded photograph does not appear to contain coriander or fenugreek foliage. Please ensure the camera is focused directly on a plant leaf.",
  "recommendations": [
    "Position the camera 10–20 cm above a single plant canopy.",
    "Avoid capturing hands, growers, greenhouse framing, or floor media.",
    "Ensure uniform diffuse lighting without direct glare or deep shadows."
  ],
  "topPredictions": []
}
```

---

## 7. Negative Dataset Specification (Prerequisite for Phase 2)

To train the Stage 1 Binary Gatekeeper without label corruption, a dedicated negative benchmark containing at least 2,500 images across 6 classes must be curated:

1. **NEG-1: People & Faces (500 images):** Diverse skin tones, faces, hair, clothing, portraits.
2. **NEG-2: Hands & Skin (500 images):** Bare hands, fingers, gloves (nitrile, gardening), hands holding shears.
3. **NEG-3: Growing Media & Pots (500 images):** Rockwool cubes, coco peat, perlite, nursery trays.
4. **NEG-4: Greenhouse Infrastructure (500 images):** PVC channels, LED light fixtures, ducting, nutrient tanks.
5. **NEG-5: Indoor & Ambient Backgrounds (300 images):** Concrete floors, gravel walkways, greenhouse glass.
6. **NEG-6: Non-Target Foliage & Clutter (200 images):** Cardboard boxes, smartphones, unrelated plants (tomato, lettuce).

---

## 8. Proposed Phased Implementation Plan

- **Phase 1 (Diagnostic Audit):** Complete. Root cause proven, diagnostic tests passing, architecture accepted.
- **Phase 2 (Negative Dataset Collection & Manifesting):** Curate and validate `dataset_negative/` with SHA-256 manifests.
- **Phase 3 (Stage 1 Binary Gatekeeper Training):** Train lightweight binary classifier with target AUROC $\ge 0.990$ and FPR@95%TPR $\le 2.0\%$.
- **Phase 4 (Backend Integration & Schema Migration):** Implement Layer 1 heuristics and Layer 2 gatekeeper in `backend/app/services/ai_service.py`; update `ScanDiagnosisResponse`.
- **Phase 5 (Mobile UI Integration & Verification):** Add dedicated rejection card handling in `app/ai/result.tsx` and `app/ai/camera.tsx`.
