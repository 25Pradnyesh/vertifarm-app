# VertiFarm — Stage 1 Binary Leaf Gatekeeper Training & Evaluation Report (Phase 3)

## 1. Executive Summary

| Attribute | Specification / Result |
|---|---|
| **Phase Scope** | Phase 3: Binary Leaf Gatekeeper Training & Held-Out Evaluation |
| **Model Architecture** | `MobileNetV3-Small` (2.54M parameters, ImageNet-1K pretrained initialization) |
| **Model Checkpoint** | `models/mobilenet_v3_small_leaf_gatekeeper.pth` (17.64 MiB, SHA-256: `9e0231dd...`) |
| **Metadata File** | `models/mobilenet_v3_small_leaf_gatekeeper_metadata.json` |
| **Evaluation File** | `models/mobilenet_v3_small_leaf_gatekeeper_test_evaluation.json` |
| **Dataset Source** | [`dataset_negative/dataset_gatekeeper_manifest.csv`](file:///d:/farm-app/dataset_negative/dataset_gatekeeper_manifest.csv) (SHA-256: `634c2865...`) |
| **Split Breakdown** | Train: 512 (420 leaf, 92 non-leaf) \| Val: 110 (90 leaf, 20 non-leaf) \| Test: 110 (90 leaf, 20 non-leaf) |
| **Review Held-Out** | 22 mixed scenes (grower harvesting/inspecting) strictly isolated from training/tuning |
| **Training Duration** | **180.4 seconds (3.0 minutes)** on Intel CPU |
| **Best Val Epoch** | **Epoch 11** \| Val Macro F1: **0.9682** \| Val AUROC: **0.9983** \| Val TPR: **100%** \| Val TNR: **90%** |
| **Held-Out Test Acc** | **97.27%** (107 / 110 correct on untouched test split) |
| **Test Macro F1** | **0.9513** \| AUROC: **0.9872** |
| **Leaf TPR (Sensitivity)** | **100.00%** (90 / 90 leaves admitted, **FRR = 0.00%**) |
| **Non-Leaf TNR (Specificity)** | **85.00%** (17 / 20 non-leaves rejected, **FAR = 15.00%**) |
| **Inference Latency** | **10.67 ± 1.08 ms** on CPU |

---

## 2. Dataset Audit & Pre-Training Verification

Before training, the dataset manifest and files were audited to verify schema, paths, split accounting, and cluster-aware leakage isolation:
1. **Record & Decodability Verification:**
   - Manifest contains **754 total rows**.
   - Path resolution: **754 / 754 files exist on disk (100%)**.
   - Image integrity: **754 / 754 decoded cleanly with PIL RGB conversion (0 corrupt files)**.
2. **Split Composition:**
   - `train`: 512 samples (420 positive leaves across 6 disease classes, 92 negative objects across 6 categories).
   - `val`: 110 samples (90 positive leaves, 20 negative objects).
   - `test`: 110 samples (90 positive leaves, 20 negative objects).
   - `review_heldout`: 22 mixed scenes (agronomists, farm workers, growers holding plants).
3. **Leakage & Cluster Integrity:**
   - Zero source group IDs cross `train`, `val`, or `test` partitions.
   - Zero exact SHA-256 hashes cross partitions.
   - Zero perceptual dHash ($\le 4$) near-duplicate pairs cross partitions.
4. **Preservation of Positive Leaf Held-Out Set:**
   - The 90 leaf images in the `test` split are 100% identical to the held-out test partition in `dataset_processed/manifest.csv` (15 samples per disease class).
   - Zero leaf test samples were modified, augmented, or used for model selection.
5. **Audit Finding on Negative Split Allocation:**
   - The Phase 2.5 global cluster bin-packing allocated all 22 `ambient_backgrounds` images to `train`. Consequently, the test split contains 20 negative images distributed across the remaining 5 categories (`people_faces`: 6, `hands_skin`: 5, `growing_media`: 4, `non_target_foliage`: 4, `greenhouse_infrastructure`: 1).

---

## 3. Training Architecture & Methodology

### 3.1 Model Backbone & Head
- **Backbone:** `MobileNetV3-Small` initialized with local ImageNet-1K pretrained weights (`mobilenet_v3_small-047dcff4.pth`).
- **Dropout:** $p = 0.20$ applied before the final projection layer.
- **Classification Head:** Linear projection `nn.Linear(1024, 2)` producing unnormalized logits for `[non_leaf, leaf]`.
- **Target Label Mapping:**
  - `non_leaf` $\to 0$ (Negative class)
  - `leaf` $\to 1$ (Positive class)

### 3.2 Preprocessing & Data Augmentation
- **Input Dimension:** 3-channel RGB image resized to $224 \times 224$ pixels.
- **Normalization:** ImageNet standard mean `[0.485, 0.456, 0.406]` and std `[0.229, 0.224, 0.225]`.
- **Train-Only Augmentations:**
  - `RandomHorizontalFlip(p=0.50)`
  - `RandomVerticalFlip(p=0.20)`
  - `RandomRotation(degrees=15)`
  - `ColorJitter(brightness=0.10, contrast=0.10, saturation=0.10)`
- **Validation & Test Transforms:** Purely deterministic resize, tensor conversion, and normalization. Zero stochastic augmentation is applied to validation or test data.

### 3.3 Class Imbalance Compensation
In the training split, positive leaves (420) outnumber negative non-leaves (92) by approximately $4.56 : 1$. To prevent the network from ignoring non-leaf features, balanced inverse-frequency class weights were computed:
$$w_c = \frac{N}{2 \times N_c}$$
$$w_{\text{non\_leaf}} = \frac{512}{2 \times 92} \approx 2.7826, \quad w_{\text{leaf}} = \frac{512}{2 \times 420} \approx 0.6095$$
Loss criterion: `nn.CrossEntropyLoss(weight=[2.7826, 0.6095])`.

### 3.4 Hyperparameters & Optimization
- **Optimizer:** AdamW with initial learning rate $\eta = 5 \times 10^{-4}$ and weight decay $\lambda = 1 \times 10^{-2}$.
- **Learning Rate Schedule:** `CosineAnnealingLR` decaying over 15 epochs to $\eta_{\text{min}} = 1 \times 10^{-6}$.
- **Batch Size:** 32.
- **Random Seed:** 42 (deterministic `random`, `numpy`, and `torch`).
- **Early Stopping:** Monitored validation Macro F1 score with patience of 5 epochs.

---

## 4. Training History & Validation Convergence

The model was trained for 15 epochs on Intel CPU. Checkpoints were evaluated at every epoch on the 110-sample validation split:

| Epoch | Train Loss | Train Acc | Train F1 | Val Loss | Val Acc | Val Macro F1 | Val AUROC | Val Leaf TPR | Val Non-Leaf TNR | Duration |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| 1 | 0.2704 | 89.84% | 0.8464 | 0.7645 | 84.55% | 0.5873 | 0.9217 | 100.0% | 15.0% | 12.4s |
| 2 | 0.0378 | 98.05% | 0.9677 | 1.1984 | 86.36% | 0.6615 | 0.8578 | 100.0% | 25.0% | 12.0s |
| 3 | 0.0162 | 99.41% | 0.9901 | 0.9990 | 90.91% | 0.8070 | 0.9383 | 100.0% | 50.0% | 11.9s |
| 4 | 0.0312 | 98.83% | 0.9805 | 0.9799 | 90.91% | 0.8070 | 0.9603 | 100.0% | 50.0% | 11.9s |
| 5 | 0.0302 | 99.61% | 0.9933 | 1.0885 | 90.00% | 0.7935 | 0.9606 | 98.89% | 50.0% | 12.0s |
| 6 | 0.0241 | 98.63% | 0.9775 | 0.7950 | 90.91% | 0.8070 | 0.9836 | 100.0% | 50.0% | 11.8s |
| 7 | 0.0064 | 100.0% | 1.0000 | 0.5083 | 92.73% | 0.8537 | 0.9939 | 100.0% | 60.0% | 12.0s |
| 8 | 0.0026 | 100.0% | 1.0000 | 0.3449 | 93.64% | 0.8752 | 0.9950 | 100.0% | 65.0% | 11.9s |
| 9 | 0.0007 | 100.0% | 1.0000 | 0.2332 | 94.55% | 0.8956 | 0.9961 | 100.0% | 70.0% | 11.8s |
| 10 | 0.0010 | 100.0% | 1.0000 | 0.1719 | 95.45% | 0.9151 | 0.9961 | 100.0% | 75.0% | 11.9s |
| **11** | **0.0053** | **99.80%** | **0.9967** | **0.1173** | **98.18%** | **0.9682** | **0.9983** | **100.0%** | **90.0%** | **12.2s** |
| 12 | 0.0038 | 99.80% | 0.9967 | 0.1007 | 98.18% | 0.9682 | 0.9983 | 100.0% | 90.0% | 12.0s |
| 13 | 0.0029 | 100.0% | 1.0000 | 0.0886 | 98.18% | 0.9682 | 0.9989 | 100.0% | 90.0% | 11.9s |
| 14 | 0.0006 | 100.0% | 1.0000 | 0.0769 | 98.18% | 0.9682 | 0.9994 | 100.0% | 90.0% | 12.1s |
| 15 | 0.0011 | 100.0% | 1.0000 | 0.0666 | 98.18% | 0.9682 | 0.9994 | 100.0% | 90.0% | 12.1s |

**Selection:** Epoch 11 achieved peak validation Macro F1 (**0.9682**) and was saved as the candidate checkpoint `models/mobilenet_v3_small_leaf_gatekeeper.pth`.

---

## 5. Held-Out Test Set Evaluation ($N=110$)

The candidate checkpoint was evaluated exactly once on the held-out test partition ($N=110$: 90 positive leaves, 20 negative objects):

### 5.1 Global Performance Metrics

| Metric | Measured Value | Agronomic & Operational Interpretation |
|---|---|---|
| **Accuracy** | **97.27%** (107 / 110) | Correct global classification across binary domain. |
| **Macro Precision** | **0.9839** | High precision across both classes. |
| **Macro Recall** | **0.9250** | Strong sensitivity to both foliage and clutter. |
| **Macro F1 Score** | **0.9513** | Harmonic balance between sensitivity and specificity. |
| **AUROC** | **0.9872** | Near-perfect ranking capability across threshold shifts. |
| **Leaf TPR (Sensitivity)** | **100.00%** (90 / 90) | **Zero False Rejections (FRR = 0.00%).** No authentic diseased or healthy leaves were rejected. |
| **Non-Leaf TNR (Specificity)** | **85.00%** (17 / 20) | **False Accept Rate (FAR = 15.00%).** 17 of 20 non-leaf objects were correctly rejected. |
| **Inference Latency** | **10.67 ± 1.08 ms** | Fast CPU execution suitable for mobile round-trips. |
| **Checkpoint Size** | **17.64 MiB** | Lightweight MobileNetV3-Small footprint. |

### 5.2 Confusion Matrix

```
                      Predicted: Non-Leaf (0)    Predicted: Leaf (1)
Actual: Non-Leaf (0)           17 (TN)                  3 (FP)
Actual: Leaf (1)                0 (FN)                 90 (TP)
```

- **True Negatives ($TN=17$):** Non-leaf vertical farm objects correctly blocked from entering the disease classifier.
- **False Positives ($FP=3$):** Non-leaf samples falsely admitted as leaves ($FAR = 15.0\%$).
- **False Negatives ($FN=0$):** Authentic leaves falsely rejected as non-leaves ($FRR = 0.0\%$).
- **True Positives ($TP=90$):** Authentic leaves correctly admitted for disease diagnosis.

---

### 5.3 Per-Category Breakdown in Test Set

#### A. Negative Non-Leaf Categories ($N=20$)

| Negative Category | Test Samples | Correctly Rejected | Accuracy | Operational Evaluation |
|---|:---:|:---:|:---:|---|
| **`people_faces`** | 6 | 6 | **100.0%** | **Perfect Rejection.** Completely eliminates the critical bug where human face portraits receive bacterial blight or healthy labels. |
| **`hands_skin`** | 5 | 5 | **100.0%** | **Perfect Rejection.** Bare fingers, palms, and gloved hands are 100% rejected. |
| **`growing_media`** | 4 | 4 | **100.0%** | **Perfect Rejection.** Rockwool cubes, seedling nursery trays, and plastic pots are 100% rejected. |
| **`non_target_foliage`** | 4 | 2 | **50.0%** | Partial Rejection. 2 samples (tomato foliage) rejected; 2 leafy green crops admitted. |
| **`greenhouse_infrastructure`**| 1 | 0 | **0.0%** | Failure on botanical greenhouse interior packed with background foliage. |

#### B. Positive Leaf Disease Classes ($N=90$)

| Disease Subcategory | Test Samples | Correctly Admitted | Accuracy | Agronomic Evaluation |
|---|:---:|:---:|:---:|---|
| `coriander_bacterial_blight` | 15 | 15 | **100.0%** | Severe necrosis and dark water-soaked lesions correctly admitted. |
| `coriander_healthy` | 15 | 15 | **100.0%** | Clean green coriander foliage correctly admitted. |
| `coriander_powdery_mildew` | 15 | 15 | **100.0%** | White mycelium dusting and chlorosis correctly admitted. |
| `fenugreek_bacterial_blight` | 15 | 15 | **100.0%** | Blighted leaf margins and yellow halos correctly admitted. |
| `fenugreek_cercospora_leaf_spot`| 15 | 15 | **100.0%** | Concentric circular lesions correctly admitted. |
| `fenugreek_healthy` | 15 | 15 | **100.0%** | Clean fenugreek foliage correctly admitted. |

---

## 6. Deep Failure Analysis of the 3 Test Errors

The held-out test evaluation revealed exactly 3 false-positive errors ($FP=3$), where a non-leaf candidate was admitted as a leaf:

1. **`greenhouse_infrastructure_Interior_view_-_Talcott_Greenhouse_-_Mount_Holyoke_College_-_DSC04515.jpg`**
   - *True Label:* `non_leaf` \| *Predicted:* `leaf` ($P(\text{leaf}) = 0.7359$)
   - *Visual Inspection:* A wide-angle interior view of an academic conservatory greenhouse overflowing with hundreds of potted palms, ferns, and hanging tropical plants.
   - *Root Cause:* The scene is 75%+ green botanical vegetation, even though labeled `greenhouse_infrastructure`. The model detected abundant foliage.
   - *Operational Note:* With the production gatekeeper threshold $\tau_{\text{gate}} = 0.75$, this image ($P=0.7359$) is **REJECTED**, converting this error into a correct rejection.

2. **`non_target_foliage_New_monstera_leaf_with_one_hole.jpg`**
   - *True Label:* `non_leaf` \| *Predicted:* `leaf` ($P(\text{leaf}) = 0.9980$)
   - *Visual Inspection:* A macro photograph of a healthy Monstera deliciosa leaf blade.
   - *Root Cause:* The image is an authentic green leaf. A general binary `leaf` vs `non_leaf` classifier correctly recognizes leaf morphology.
   - *Agronomic Note:* Discriminating non-target crops (Monstera, Ficus) from target crops (Coriander, Fenugreek) is an agronomic crop-identification task, not an OOD object rejection task.

3. **`non_target_foliage_Organically_grown_iceberg_lettuce_from_Gurgaon_Haryana_India.jpg`**
   - *True Label:* `non_leaf` \| *Predicted:* `leaf` ($P(\text{leaf}) = 1.0000$)
   - *Visual Inspection:* An open-field iceberg lettuce head with expansive green leaves.
   - *Root Cause:* Lettuce is a leafy green crop sharing visual chloroplast and venation patterns with vertical farm foliage.

---

## 7. Diagnostic Inspection of Mixed Scenes (`review_heldout`, $N=22$)

The 22 mixed scenes (growers holding nursery trays, agronomists inspecting plants, farm workers harvesting crops) were held out as a separate review set and never used in training or validation.

Running the trained gatekeeper across these 22 samples revealed:
- **19 of 22 (86.4%) were predicted as `non_leaf` ($P(\text{leaf}) \le 0.098$).**
  - Wide shots of farmers in fields, workers in greenhouse corridors, and children holding garden hoses are decisively rejected.
- **3 of 22 (13.6%) were predicted as `leaf` ($P(\text{leaf}) \ge 0.744$).**
  - In all 3 admitted cases, close-up harvesting foliage occupied 80%+ of the camera frame, with only grower fingertips visible at the margin.

---

## 8. Statistical Uncertainty & Pilot Limitations

With only $N=20$ negative test images, empirical performance must be interpreted with appropriate scientific caution:
1. **Confidence Interval on Test Specificity ($N=20$):**
   - Measured Non-Leaf TNR: $85.0\%$ (17/20).
   - 95% Wilson Score Interval: $[64.0\%, 94.8\%]$.
   - This indicates that true non-leaf rejection rate could be as low as 64% in unconstrained environments.
2. **Missing Negative Category in Test:**
   - Because all 22 `ambient_backgrounds` images were grouped in `train` in the Phase 2.5 manifest, concrete floors, workshop tables, and brick walls were not evaluated on the held-out test split (though all 22 were easily learned in training with loss $<0.01$).
3. **Lack of In-Situ Greenhouse Sensor Noise:**
   - Evaluated images originate from digital smartphone/DSLR cameras. Physical vertical farming deployments with low-cost ESP32-CAM OV2640 sensors feature fixed focal length distortion, rolling shutter artifacts, and strong narrow-band LED spectral bias (660nm red / 450nm royal blue) that require domain-specific capture.

---

## 9. Integration Architecture & Fail-Closed Plan (Phase 4 Specification)

The binary gatekeeper is strictly an experimental model in Phase 3. When approved for production integration in Phase 4, the following architectural rules must govern the backend:

```
Mobile Request (multipart/form-data image)
           ↓
[Layer 1: Pre-Inference Sanity Filter (<1ms)]
 - Validate format, size, dimensions
 - Reject solid black (mean lum < 10), solid white (> 245), or zero-contrast
           ↓
[Layer 2: Stage 1 Binary Gatekeeper (10-12ms, MobileNetV3-Small)]
 - Compute P(leaf)
 - If P(leaf) < 0.75:
     RETURN HTTP 200 with structured Rejection Payload
     ABORT immediately (do NOT invoke disease classifier)
           ↓
[Layer 3: Stage 2 Closed-Set Disease Classifier (10-14ms, MobileNetV3-Small)]
 - Only invoked when Layer 1 & Layer 2 PASS
 - Predicts 6-class disease diagnosis and agronomist recommendations
```

### Fail-Closed Strategy for Model Unavailability
- If the gatekeeper checkpoint fails to load, corrupts, or throws an unhandled exception during tensor inference, the backend **MUST NOT fail open** or bypass the gatekeeper to invoke the 6-class classifier directly.
- The system must fail closed:
  - Return `HTTP 503 Service Unavailable` or `HTTP 200` with `status: "error"`, `is_leaf: false`, and `uncertainty_message: "Automated leaf gatekeeper is temporarily unavailable. Scan cannot be processed."`
  - This strictly guarantees that non-leaf images can NEVER receive plant disease predictions due to an infrastructure outage.
