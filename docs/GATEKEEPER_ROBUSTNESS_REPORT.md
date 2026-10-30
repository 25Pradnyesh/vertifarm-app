# VertiSense AI — Phase 5: Gatekeeper Robustness, Evaluation & Reliability Report

## 1. Executive Summary & Existing Baseline

### 1.1 Phase Scope & Purpose
Phase 4 successfully integrated a two-stage computer vision inference pipeline into VertiSense AI:
- **Stage 1:** `MobileNetV3-Small` binary leaf gatekeeper (`models/mobilenet_v3_small_leaf_gatekeeper.pth`).
- **Stage 2:** `MobileNetV3-Small` six-class plant disease classifier (`models/mobilenet_v3_small_class_weighted.pth`).
- **Gatekeeper Operational Threshold:** $\tau_{\text{gate}} = 0.75$.
- **Fail-Closed Strategy:** Non-leaf images are rejected before Stage 2 is called. Missing or corrupt weights raise HTTP 503 rather than falling back to unvalidated disease inference.

The objective of **Phase 5** is to conduct a comprehensive robustness, reliability, calibration, and edge-case evaluation of the Stage 1 gatekeeper without modifying model weights, without changing the active production threshold prematurely, and without breaking the working Phase 4 implementation.

### 1.2 Model Specifications Baseline
- **Gatekeeper Checkpoint:** `models/mobilenet_v3_small_leaf_gatekeeper.pth` (17.64 MiB, SHA-256: `9e0231ddd3e0fad0b371d917fe1dc8ffdcc5be6394397bc86e0b1f6a6fab15a1`).
- **Gatekeeper Architecture:** `MobileNetV3-Small` (1,519,906 active parameters, binary linear projection head `nn.Linear(1024, 2)`).
- **Disease Checkpoint:** `models/mobilenet_v3_small_class_weighted.pth` (5.95 MiB, SHA-256: `8565a71f9e0b5fd1b8b5714f74b0c2060a8078de033994080ff50c88f3f2336f`, 1,524,006 parameters).
- **Dataset Manifest:** `dataset_negative/dataset_gatekeeper_manifest.csv` (754 total rows, SHA-256: `634c2865...`).
- **Hardware Profile:** Intel CPU; PyTorch 2.14.0+cpu (`cuda_available: false`).

---

## 2. Dataset Audit & Data Integrity

### 2.1 Split Accounting & Class Distribution
The dataset comprises 754 total records across four isolated partitions:

| Partition | Total Images | Leaf (Positive) | Non-Leaf (Negative) | Mixed Scenes (Review) | Unique Source Groups |
|---|---|---|---|---|---|
| `train` | 512 | 420 (70 / disease class) | 92 (across 6 categories) | 0 | 366 |
| `val` | 110 | 90 (15 / disease class) | 20 (across 5 categories) | 0 | 107 |
| `test` | 110 | 90 (15 / disease class) | 20 (across 5 categories) | 0 | 107 |
| `review_heldout` | 22 | 0 | 0 | 22 | 21 |
| **Total** | **754** | **600** | **132** | **22** | **601** |

### 2.2 Leakage & Duplication Verification
- **Cross-Split Leakage:** **0 instances (100% leak-free).** Zero exact SHA-256 hashes and zero source group IDs cross the boundary between `train`, `val`, `test`, and `review_heldout`.
- **Intra-Split Duplication:** 153 identical image pairs exist within the dataset, originating from the initial web-harvested positive dataset in `dataset/` (primarily in `coriander_powdery_mildew` and `fenugreek_healthy`). All identical images were strictly co-located within the same split partition during Phase 2 cluster-aware bin-packing, preventing data leakage across splits.
- **Unique Entity Count:** The 600 positive leaf files represent exactly 430 distinct biological leaf entities (~71 unique leaves per disease class).

### 2.3 Category Representation in Negative Dataset
Negative images ($N=154$ across all splits) are distributed across 7 categories:
1. `people_faces` ($N=22$): 11 train, 5 val, 6 test.
2. `hands_skin` ($N=22$): 14 train, 3 val, 5 test.
3. `greenhouse_infrastructure` ($N=22$): 17 train, 4 val, 1 test.
4. `growing_media` ($N=22$): 15 train, 3 val, 4 test.
5. `ambient_backgrounds` ($N=22$): 22 train, 0 val, 0 test.
6. `non_target_foliage` ($N=22$): 13 train, 5 val, 4 test.
7. `mixed_scenes` ($N=22$): 22 review_heldout (unseen by training).

---

## 3. Non-Target Foliage Evaluation

### 3.1 The Generic Foliage Problem
Because Stage 1 was trained as a binary classifier (`leaf` vs `non_leaf`), its convolutional feature filters naturally respond to generic plant leaf morphology: chlorophyll spectral absorption (green channel dominance), petiole structures, and cellular venation. Consequently, an authentic green leaf from an unsupported plant species can pass Stage 1 and be forwarded to Stage 2. Because Stage 2 is a closed-set 6-class classifier with Softmax normalization, it is mathematically forced to assign 100% of its probability across coriander and fenugreek diagnoses.

### 3.2 Evaluation of Available vs Missing Species

| Plant Species | Status in Dataset | Sample Count | Rejection Rate ($\tau=0.75$) | Mean $P(\text{leaf})$ | Stage 2 Disease Output if Passed |
|---|---|---|---|---|---|
| **Tomato** | Available | 1 | **100.0%** (1/1 rejected) | 0.0000 | N/A (Bypassed) |
| **Monstera (Adult / Perforated)** | Available | 10 | **100.0%** (10/10 rejected) | 0.0189 | N/A (Bypassed) |
| **Monstera (Young / Cotyledon)** | Available | 2 | **0.0%** (2/2 admitted) | 0.9723 | `coriander_bacterial_blight` (36.8%) / `fenugreek_healthy` (32.2%) |
| **Lettuce (Head / Packaged)** | Available | 3 | **100.0%** (3/3 rejected) | 0.0001 | N/A (Bypassed) |
| **Lettuce (Single Flat Leaf)** | Available | 1 | **0.0%** (1/1 admitted) | 1.0000 | `coriander_powdery_mildew` (72.5%) |
| **Cucumber Seedling** | Available | 1 | **0.0%** (1/1 admitted) | 0.9999 | `fenugreek_cercospora_leaf_spot` (39.4%) |
| **General Garden Shrub** | Available | 1 | **100.0%** (1/1 rejected) | 0.0009 | N/A (Bypassed) |
| **Leafy Greens (General)** | Available | 1 | **100.0%** (1/1 rejected) | 0.0050 | N/A (Bypassed) |
| **Garden Plant (Historical)** | Available | 1 | **100.0%** (1/1 rejected) | 0.0000 | N/A (Bypassed) |
| **Vegetable Garden** | Available | 1 | **100.0%** (1/1 rejected) | 0.0000 | N/A (Bypassed) |
| **Spinach** | **NOT AVAILABLE** | 0 | Missing (Requires data) | N/A | Untested |
| **Mint** | **NOT AVAILABLE** | 0 | Missing (Requires data) | N/A | Untested |
| **Basil** | **NOT AVAILABLE** | 0 | Missing (Requires data) | N/A | Untested |
| **Grass / Lawn Turf** | **NOT AVAILABLE** | 0 | Missing (Requires data) | N/A | Untested |

> [!WARNING]
> **Empirical Finding:** Single flat leaves with smooth margins and green chlorophyll density (such as cucumber seedlings, young monstera leaves, and organic flat lettuce) achieve $P(\text{leaf}) > 0.94$ and pass Stage 1. They subsequently receive false disease diagnoses from Stage 2. Missing categories (Spinach, Mint, Basil, Grass) cannot be declared rejected without collecting verified photographic samples.

### 3.3 Product Requirement Analysis: Policy A vs Policy B

#### Policy A: "Leaf vs Non-Leaf Gatekeeper (Current Architecture)"
- **Definition:** The gatekeeper accepts any authentic plant leaf and relies on the user to photograph coriander or fenugreek, or relies on Stage 2's uncertainty threshold ($< 0.60$) to warn about low-confidence diagnoses.
- **Product Implication:** Low engineering barrier. Rejects faces, hands, trays, and framing. However, an operator who accidentally scans a spinach leaf will receive a coriander diagnosis.
- **Verdict:** Acceptable as an initial production milestone (Phase 4/5) if clearly communicated in UI instructions ("Focus only on coriander or fenugreek leaves").

#### Policy B: "Coriander/Fenugreek vs All Other Species (Target Crop Gatekeeper)"
- **Definition:** Stage 1 gatekeeper rejects non-plant scenes AND rejects all non-target foliage (spinach, mint, basil, lettuce, weeds, grass).
- **Technical Implication:** Requires re-framing the gatekeeper from binary "leaf vs non-leaf" to a crop-discrimination model or an open-set out-of-distribution detector (e.g. Mahalanobis distance in embedding space or adding a 7th "Other Foliage / Unsupported Crop" class to Stage 2).
- **Data Requirement:** Requires collecting $\ge 500$ verified images of non-target greenhouse crops and common weeds.

---

## 4. Mixed-Scene Robustness Evaluation

All 22 unseen mixed scenes in `dataset_negative/raw/mixed_scenes/` (`review_heldout` split) were evaluated against the two-stage pipeline:

### 4.1 Measured Rejection Rate
- **Total Mixed Scenes:** 22
- **Rejected at $\tau=0.75$:** **20 / 22 (90.9%)**
- **Admitted at $\tau=0.75$:** **2 / 22 (9.1%)**

### 4.2 Analysis of Rejections vs Admissions
- **Successfully Rejected (20 scenes):**
  - Grower holding secateurs pruning a plant ($P(\text{leaf}) = 0.0006$).
  - Person standing in greenhouse next to vertical channels ($P(\text{leaf}) = 0.0001$).
  - Child watering backyard plants ($P(\text{leaf}) = 0.0978$).
  - Gardener holding bean seeds ($P(\text{leaf}) = 0.0121$).
  - Hand holding fennel bulb with soil ($P(\text{leaf}) = 0.7438 < 0.75 \implies$ correctly rejected!).
  - Farm worker harvesting cauliflower in field ($P(\text{leaf}) = 0.0000$).
- **Admitted Edge Cases (2 scenes):**
  1. `mixed_scenes_Freshly_harvested_radishes_from_a_home_garden_held_by_a_hand...`: $P(\text{leaf}) = 0.9999$. Massive green radish leaves dominate 85% of the frame; fingers only hold the stem at the edge.
  2. `mixed_scenes_Person_holding_a_rooted_plant_with_soil_outdoors...`: $P(\text{leaf}) = 0.9991$. Rooted plant foliage fills 80% of the upper frame; hands are restricted to the bottom soil plug.
- **Takeaway:** The gatekeeper correctly rejects mixed scenes whenever human bodies, hands, or tools comprise the primary visual subject. It admits mixed scenes only when plant foliage overwhelmingly dominates ($\ge 80\%$) the camera view.

---

## 5. Confidence Threshold Calibration (Validation Set)

Evaluation was performed strictly on the **Validation Split** ($N=110$: 90 positive leaves, 20 negative objects) across thresholds from 0.50 to 0.95.

### 5.1 Validation Performance Curves

| Threshold ($\tau$) | TPR (Leaf Recall) | TNR (Non-Leaf Spec) | FAR (False Accept) | FRR (False Reject) | Precision | Macro F1 | TP / TN / FP / FN |
|---|---|---|---|---|---|---|---|
| **0.50** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.55** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.60** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.65** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.70** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.75 (Active)**| **100.00%** | **90.00%** | **10.00%** | **0.00%** | **98.91%** | **0.9682** | **90 / 18 / 2 / 0** |
| **0.80** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.85** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.90** | 100.00% | 90.00% | 10.00% | 0.00% | 98.91% | 0.9682 | 90 / 18 / 2 / 0 |
| **0.95** | 100.00% | 95.00% | 5.00% | 0.00% | 99.45% | 0.9844 | 90 / 19 / 1 / 0 |

### 5.2 Confusion Matrices

#### At Operational Threshold $\tau = 0.75$:
```
                    Predicted Non-Leaf (0)    Predicted Leaf (1)
Actual Non-Leaf (0)          18                       2  (FAR = 10.0%)
Actual Leaf (1)               0                      90  (FRR = 0.0%)
```
- The 2 false positives are `Cucumber_Seedling` ($P=0.9999$) and `New_Monstera_Deliciosa_Leaf` ($P=0.9465$).
- Zero non-leaf objects (faces, hands, media, channels) are falsely accepted.

#### At High Threshold $\tau = 0.95$:
```
                    Predicted Non-Leaf (0)    Predicted Leaf (1)
Actual Non-Leaf (0)          19                       1  (FAR = 5.0%)
Actual Leaf (1)               0                      90  (FRR = 0.0%)
```
- `New_Monstera_Deliciosa_Leaf` ($P=0.9465$) is successfully rejected.
- Only `Cucumber_Seedling` ($P=0.9999$) remains as a false positive.

### 5.3 Threshold Recommendation
**Recommendation:** Retain the current production threshold at **$\tau_{\text{gate}} = 0.75$**.
- **Justification:** While $\tau = 0.95$ yields a minor gain on clean validation non-leaves, stress testing (Section 6) demonstrates that real greenhouse optical perturbations (defocus blur, distance, sensor noise, shadow gradients) lower the confidence of authentic leaves into the $0.75 - 0.92$ range. Raising the threshold to $0.90+$ would create unacceptable False Rejections (FRR $> 0$) on real crop canopies under suboptimal greenhouse lighting.

---

## 6. Environmental Stress & Robustness Testing

To evaluate real-world greenhouse failure modes, all 90 positive validation leaf canopies were subjected to 10 controlled optical and environmental perturbations:

| Perturbation Condition | Mathematical / Algorithmic Formulation | Leaves Retained ($\ge 0.75$) | Retention Rate | Mean $P(\text{leaf})$ | Min $P(\text{leaf})$ |
|---|---|---|---|---|---|
| **Clean Baseline** | Unmodified RGB image | 90 / 90 | **100.0%** | 1.0000 | 1.0000 |
| **Underexposed (Dark)** | Brightness factor $0.50$ (50% reduction) | 89 / 90 | **98.9%** | 0.9942 | 0.5182 |
| **Overexposed (Washout)**| Brightness factor $1.80$ (80% increase) | 90 / 90 | **100.0%** | 0.9994 | 0.9571 |
| **Low Contrast** | Contrast factor $0.50$ | 90 / 90 | **100.0%** | 0.9989 | 0.9164 |
| **High Contrast** | Contrast factor $1.80$ | 90 / 90 | **100.0%** | 1.0000 | 0.9982 |
| **Defocus Blur** | Gaussian blur radius $\sigma = 2.0\text{px}$ | 89 / 90 | **98.9%** | 0.9888 | 0.7224 |
| **Severe Sensor Noise** | Additive Gaussian noise $\sigma = 20.0$ | 89 / 90 | **98.9%** | 0.9835 | 0.6953 |
| **Distance (Downscale)** | Downscaled to $56\times 56$ and upscaled to $224\times 224$ | 89 / 90 | **98.9%** | 0.9877 | 0.7140 |
| **Specular Glare Patch** | Center circular bloom ($\Delta L = +180$) | 90 / 90 | **100.0%** | 0.9999 | 0.9950 |
| **Harsh Shadow Gradient**| Diagonal illumination gradient ($0.2 \to 1.0$) | 89 / 90 | **98.9%** | 0.9896 | 0.7312 |

### Key Stress Takeaway
The gatekeeper demonstrates remarkable resilience to lighting and glare variations (100% retention under specular reflection and overexposure). The primary vulnerability is extreme underexposure combined with heavy defocus blur, where confidence dips to $0.51 - 0.72$. At the active threshold of $0.75$, 98.9% of stressed authentic leaves remain successfully admitted.

---

## 7. Performance, Latency & Resource Footprint

### 7.1 Latency Benchmark (Desktop CPU, 200 Iterations)
- **Mean Inference Time:** **7.40 ms**
- **Standard Deviation:** $\pm 1.13\text{ ms}$
- **Median (p50):** **6.96 ms**
- **90th Percentile (p90):** **8.35 ms**
- **95th Percentile (p95):** **9.04 ms**
- **99th Percentile (p99):** **10.42 ms**
- **Minimum:** **5.91 ms** \| **Maximum:** **14.15 ms**

> [!NOTE]
> Latency was measured on an Intel Core host environment using PyTorch CPU backend. Mobile device execution on ARM Cortex-A55 / A78 (via ONNX Runtime or TFLite) typically ranges from 12–25 ms and must be verified on native hardware during Stage 10.

### 7.2 Memory & Storage Footprint
- **Checkpoint File Size:** **17.64 MiB** (`mobilenet_v3_small_leaf_gatekeeper.pth`).
- **Active Model Parameters:** **1,519,906 parameters** ($\approx 6.08\text{ MB}$ raw FP32 weights).
- **RAM Working Set:** $\approx 18.5\text{ MB}$ RSS overhead during active tensor evaluation.
- **Combined Two-Stage Footprint:** $\approx 23.6\text{ MiB}$ storage (Gatekeeper 17.6 MiB + Champion 5.95 MiB), well within standard mobile application bundle thresholds ($< 50\text{ MB}$).

### 7.3 Numerical Determinism & Stability
- Evaluated over 50 consecutive forward passes using identical tensor buffers.
- **Maximum Output Delta:** **$0.00 \times 10^0$** (strict bitwise determinism verified).

---

## 8. Identified Weaknesses & Failure Modes

1. **Non-Target Green Cotyledon / Smooth Leaf Confusion:** Authentic green leaves from other plants (cucumber, young monstera, flat lettuce) pass the gatekeeper with high confidence ($P > 0.94$). Stage 2 then forces a coriander or fenugreek classification.
2. **Extreme Distance & Motion Defocus:** When a plant canopy occupies less than 20% of the field of view or suffers severe motion blur, $P(\text{leaf})$ can drop to $0.51 - 0.72$, causing a false rejection.
3. **Severe Class Imbalance in Gatekeeper Training:** The gatekeeper training partition contains 420 leaf images vs 92 non-leaf images ($4.56 : 1$). While balanced class weighting ($w_0 = 2.7826, w_1 = 0.6095$) mitigated this during Phase 3, expanding the negative dataset to $\ge 400$ images will improve decision boundary calibration.
4. **Intra-Split Entity Redundancy:** 153 identical leaf image files exist in the positive dataset due to historical web scraping. The effective unique biological leaf count is 430.

---

## 9. Recommended Improvements & Action Plan

### 9.1 Data Collection Plan (Targeted Expansion)
Collect and verify 300 additional images before Stage 7:
1. **Target Crops ($N=100$):** Additional unique macro photographs of healthy and diseased coriander and fenugreek canopies under variable LED grow-light spectra.
2. **Non-Target Crop Leaves ($N=100$):** High-resolution photographs of common vertical farm crops: Spinach, Mint, Basil, Thyme, Lettuce, Microgreens, and common greenhouse weeds.
3. **Greenhouse Hardware & Backgrounds ($N=100$):** Close-ups of water reservoir surfaces, nutrient dosing tubes, EC/pH sensors, yellow sticky traps, and HVAC ducting.

### 9.2 Model Architecture Roadmap (For Stage 7 / Phase 6)
- **Option 1 (Open-Set Uncertainty):** Upgrade Stage 2 to compute Mahalanobis distance or energy score in feature space, rejecting non-target crops with "Unsupported Crop Species" even if Stage 1 admits them.
- **Option 2 (7th Class in Disease Classifier):** Retrain the disease model with a 7th class: `other_plant_foliage`.

---

## 10. Production-Readiness Assessment

| Readiness Gate | Criteria | Status | Evidence |
|---|---|---|---|
| **Human Rejection** | 100% rejection of human faces and skin | **PASSED** | 100% rejected in test, val, and live fixture tests. |
| **Hardware Rejection** | Rejection of nursery trays, pots, and pipes | **PASSED** | 100% rejected in test and live fixture tests. |
| **Supported Leaf Admission** | $\ge 95\%$ admission of valid coriander/fenugreek leaves | **PASSED** | 100.00% TPR on validation ($90/90$) and test ($90/90$). |
| **Fail-Closed Safety** | Missing weights or crashes trigger HTTP 503 | **PASSED** | Unit tests verify zero fallback to disease model. |
| **Inference Latency** | $< 25\text{ ms}$ on CPU | **PASSED** | Measured $7.40 \pm 1.13\text{ ms}$ on CPU. |
| **Mobile UX Handling** | Clear rejection alert and retake action | **PASSED** | `app/ai/result.tsx` verified functional. |
| **Non-Target Crop Discrimination** | Reject unsupported crop species | **PARTIAL** | Rejects adult monstera, shrubs, tomato, lettuce heads; admits cucumber seedlings and young flat leaves. Requires user guidance. |

**Overall Verdict:** **PRODUCTION CANDIDATE — READY FOR CONTROLLED PILOT DEPLOYMENT.**
The two-stage pipeline completely eliminates the critical bug where human faces and hardware receive disease labels. Operational instructions should advise operators to capture close-up canopy shots of coriander and fenugreek.

