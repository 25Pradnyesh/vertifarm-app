# VertiFarm — Gatekeeper Dataset Curation Report (Phase 2.5)

## 1. Executive Summary

| Attribute | Specification |
|---|---|
| **Phase Scope** | Phase 2.5: Expand and Strengthen Negative Gatekeeper Dataset |
| **Target Model** | Stage 1 Binary Gatekeeper (`leaf` vs `non_leaf`) |
| **Manifest Path** | [`dataset_negative/dataset_gatekeeper_manifest.csv`](file:///d:/farm-app/dataset_negative/dataset_gatekeeper_manifest.csv) |
| **Summary Path** | [`dataset_negative/dataset_gatekeeper_summary.json`](file:///d:/farm-app/dataset_negative/dataset_gatekeeper_summary.json) |
| **Total Images in Manifest** | **754** verified images |
| **Target Classes** | Binary: `leaf` (600) vs `non_leaf` (154) |
| **Review Strategy** | All 22 mixed/ambiguous scenes strictly segregated into `review_heldout` split |
| **Leakage Status** | **0% cross-split leakage** (verified by perceptual dHash and SHA-256 clustering) |
| **Validation Status** | **7 / 7 automated checks passed** (`scripts/validate_gatekeeper_dataset.py`) |
| **Pytest Status** | **8 / 8 regression tests passed in 0.61s** (`backend/tests/test_gatekeeper_dataset.py`) |
| **Training Readiness** | **Ready for Preliminary Baseline & Meaningful Validation; Not Ready for Production Deployment** |

---

## 2. Audit of Phase 2 Pilot & Quality Hardening (Phase 2.5)

### 2.1 Audit Findings in Phase 2 Pilot
Before expanding the negative dataset, a line-by-line inspection of the 41 pilot negative images in `dataset_negative/raw/` revealed several critical data-quality flaws:
1. **Archive & Book Scan Contamination:** Generic Wikimedia search queries returned scanned 1920s seed catalog covers and USDA proceedings uploaded from the Biodiversity Heritage Library / Internet Archive (`IA_CAT...`). All 6 files in `growing_media`, `mixed_scenes`, and `non_target_foliage` were scanned book covers rather than genuine photographs.
2. **Animal & Non-Human Portraits:** In `people_faces`, 4 of the 6 downloaded files were animal portraits (Coquerel's sifaka lemur, red-ruffed lemur, jaguar, and kookaburra bird).
3. **Anatomical Diagrams:** In `hands_skin`, 2 of the 5 files were medical textbook cross-sectional diagrams (`Human_skin_structure` and `Wrist_and_hand_deeper_palmar_dissection`).
4. **URL & Metadata Truncation:** Manifest source URLs had malformed title paths (`File:people_fac...`), and author credits defaulted to generic placeholders (`Wikimedia Contributor`).

### 2.2 Quality Hardening Implemented in Phase 2.5
To eliminate low-quality samples, the curation pipeline in [`scripts/curate_gatekeeper_dataset.py`](file:///d:/farm-app/scripts/curate_gatekeeper_dataset.py) was completely re-engineered:
- **Token-Based Content Filter:** Added an automated token-based exclusion filter (`FORBIDDEN_TOKENS`) that automatically discards candidates containing keywords such as `diagram`, `scheme`, `structure`, `drawing`, `illustration`, `scan`, `archive`, `catalog`, `book`, `sifaka`, `lemur`, `jaguar`, `bird`, `dissection`, `preview`, `contact_sheet`, `grid`, and `collage`.
- **Targeted Multi-Query Search:** Expanded each category to 4–6 specific photographic search queries (33 queries total across the 7 categories).
- **Format & Resolution Constraints:** Required valid photographic bitmap extensions (`.jpg`, `.jpeg`, `.png` stripped of URL query parameters) and minimum dimensions of $250\times 250$ pixels.
- **Traceable Attribution:** Extracted HTML-stripped photographer credits from Wikimedia `Artist` / `Credit` metadata, verified legal licenses (`CC0`, `Public domain`, `CC BY`, `CC BY-SA`), and recorded permanent Wikimedia File permalinks.
- **Legacy Cleanup:** Automatically pruned all 20 invalid legacy book scans, animal heads, and medical diagrams from `dataset_negative/raw/`.

---

## 3. Dataset Schema & Field Specification

The gatekeeper manifest ([`dataset_negative/dataset_gatekeeper_manifest.csv`](file:///d:/farm-app/dataset_negative/dataset_gatekeeper_manifest.csv)) enforces a strict, documented schema across 15 columns:

| Column | Type | Allowed Values / Format | Description |
|---|---|---|---|
| `image_id` | `str` | Unique filename stem | Unique identifier for tracking and reproducibility. |
| `relative_path` | `str` | Relative repository path | Relative path from repo root to the image file. |
| `label` | `str` | `leaf` \| `non_leaf` | Binary classification target for the Stage 1 Gatekeeper. |
| `sub_category` | `str` | 6 disease classes + 7 negative categories | Granular classification category for distribution auditing. |
| `split` | `str` | `train` \| `val` \| `test` \| `review_heldout` | Partition assignment for model training and evaluation. |
| `source_group_id` | `str` | Cluster identifier (e.g. `leaf_..._grp0012`, `neg_..._grp0005`) | Cluster ID ensuring exact and near-duplicates remain strictly in the same split. |
| `source_provenance` | `str` | Dataset title or Wikimedia File title | Verifiable origin of the source image. |
| `license` | `str` | `Public domain`, `CC0`, `CC BY`, `CC BY-SA`, `Proprietary` | Legally verified license permitting research and commercial use. |
| `author_credit` | `str` | Author, photographer, or institution | Attribution credit for license compliance. |
| `source_url` | `str` | Direct Wikimedia permalink or dataset path | Traceable link to original source metadata. |
| `review_status` | `str` | `verified` \| `ambiguous_or_mixed` | Quality gate flag preventing unvetted mixed images from training. |
| `original_width` | `int` | Pixel width $\ge 1$ | Original pixel width. |
| `original_height` | `int` | Pixel height $\ge 1$ | Original pixel height. |
| `sha256` | `str` | 64-character hex digest | Cryptographic file fingerprint for integrity verification. |
| `notes` | `str` | Freeform text description | Agronomic context, lesion details, or negative scene notes. |

---

## 4. Dataset Accounting & Distribution Breakdown

### 4.1 Class & Split Accounting

| Split | `leaf` (Positive) | `non_leaf` (Negative) | Total Images | Partition % |
|---|---|---|---|---|
| **`train`** | 420 | 92 | **512** | 67.9% |
| **`val`** | 90 | 20 | **110** | 14.6% |
| **`test`** (Held-Out) | 90 | 20 | **110** | 14.6% |
| **`review_heldout`** | 0 | 22 | **22** | 2.9% |
| **Total** | **600** | **154** | **754** | **100.0%** |

*Note on Held-Out Test Set Preservation:* The 90 positive leaf images in `test` are identical to the held-out test partition in `dataset_processed/manifest.csv`. No test examples have been altered, retrained, or used for threshold tuning.

---

### 4.2 Granular Category Breakdown

```mermaid
pie title Expanded Gatekeeper Dataset Composition (754 Images)
    "coriander_healthy" : 100
    "coriander_bacterial_blight" : 100
    "coriander_powdery_mildew" : 100
    "fenugreek_healthy" : 100
    "fenugreek_bacterial_blight" : 100
    "fenugreek_cercospora_leaf_spot" : 100
    "people_faces" : 22
    "hands_skin" : 22
    "greenhouse_infrastructure" : 22
    "growing_media" : 22
    "ambient_backgrounds" : 22
    "non_target_foliage" : 22
    "mixed_scenes (held out)" : 22
```

#### A. Positive Leaf Classes (600 Images Total, 100 per class)
1. **`coriander_bacterial_blight` (100):** Water-soaked lesions, dark brown necrosis, chlorotic margins.
2. **`coriander_healthy` (100):** Clean green foliage, microgreens, varied vegetative canopies.
3. **`coriander_powdery_mildew` (100):** White powdery fungal mycelium, chlorosis, senescent leaves.
4. **`fenugreek_bacterial_blight` (100):** Blighted leaf margins, yellow halos, leaf deformation.
5. **`fenugreek_cercospora_leaf_spot` (100):** Concentric circular necrotic lesions with gray centers.
6. **`fenugreek_healthy` (100):** Clean green trifoliate leaf morphology.

#### B. Negative Non-Leaf Classes (154 Images Total, exactly 22 per category)
1. **`people_faces` (22 images):** Diverse photographic portraits across age, gender, and skin tones.
2. **`hands_skin` (22 images):** Bare fingers, palms, wrists, nitrile gloves, and heavy gardening work gloves holding tools.
3. **`greenhouse_infrastructure` (22 images):** Commercial hydroponic NFT channels, PVC nutrient pipes, LED grow lights, and vertical racking.
4. **`growing_media` (22 images):** Seedling nursery plug trays, horticultural rockwool cubes, plastic flowerpots, and potting soil mix.
5. **`ambient_backgrounds` (22 images):** Concrete workshop floors, red brick walls, gravel walkways, and wooden workbench surfaces.
6. **`non_target_foliage` (22 images):** Non-target plant leaves (tomato, cucumber, lettuce field, monstera deliciosa, bell pepper).
7. **`mixed_scenes` (22 images):** Agronomists, farmers, and greenhouse workers harvesting or inspecting crops (segregated into `review_heldout`).

---

## 5. Provenance, Licensing & Legal Compliance

All 154 negative images were curated from Wikimedia Commons under verified open licenses. Zero untraceable or proprietary web images were scraped:

| License Type | Image Count | Percentage | Usage Terms |
|---|---|---|---|
| **Public Domain / CC0 1.0** | 38 | 24.7% | Dedicated to public domain; free for commercial and derivative use. |
| **CC BY 2.0 / 3.0 / 4.0** | 46 | 29.9% | Free for commercial and derivative use with attribution. |
| **CC BY-SA 2.0 / 3.0 / 4.0** | 68 | 44.1% | Permissive open share-alike license with author credit. |
| **GNU FDL / Other Permissive** | 2 | 1.3% | Permissive open documentation license. |
| **VertiFarm Agronomic Archive** | 600 (Leaves) | — | Project agronomic research collection. |

Full attribution records (author credit, original permalink URL, license short name) are embedded directly in every row of `dataset_gatekeeper_manifest.csv`.

---

## 6. Leakage Prevention & Group Stratified Partitioning

To guarantee 100% data integrity and eliminate data leakage:
1. **Exact Duplicate Clustering (SHA-256):** Every identical file is assigned the same `source_group_id`.
2. **Perceptual Near-Duplicate Clustering (dHash $\le 4$):** Images with Hamming distance $\le 4$ on 64-bit difference hash vectors are clustered using disjoint-set union (`DisjointSet`) within each category. The 132 standard negatives form 125 independent visual clusters.
3. **Greedy Bin-Packing Split Allocation:** All duplicate and near-duplicate groups are placed strictly into a single split (`train`, `val`, or `test`).
4. **Cross-Split Verification:** [`scripts/validate_gatekeeper_dataset.py`](file:///d:/farm-app/scripts/validate_gatekeeper_dataset.py) verifies:
   - **0** source group IDs crossing splits.
   - **0** exact SHA-256 hashes crossing splits.
   - **0** perceptual dHash pairs crossing splits.

---

## 7. Mixed Scene Strategy & Review Gating

A critical operational challenge is a photograph containing both a person and foliage (e.g. a grower holding a plant tray or examining a leaf).
- **Gatekeeper Objective:** Determine whether an image presents an unobstructed, close-up canopy of target coriander or fenugreek suitable for disease classification.
- **Handling Rule:** Shots containing growers holding plants, hands harvesting vegetables, or farm workers near crops are labeled `non_leaf`, flagged with `review_status = "ambiguous_or_mixed"`, and assigned to `split = "review_heldout"`.
- **Isolation Guarantee:** All 22 mixed-scene images are strictly isolated from `train`, `val`, and `test`. They will never be used in automated training or validation loops without manual agronomist review.

---

## 8. Automated Validation Results

Executed via standalone validator and pytest suite:

```bash
# Standalone integrity validation (7 checks)
python scripts/validate_gatekeeper_dataset.py

# Pytest regression suite
python -m pytest backend/tests/test_gatekeeper_dataset.py -v
```

**Results:**
- Manifest path resolution: **100% resolved on disk (0 errors)**.
- Image decodability: **100% decoded via PIL (0 corrupt files)**.
- Group leakage: **0 groups cross splits**.
- License documentation: **100% of rows contain valid license, author, and source URL**.
- Preview collages: **0 preview collages or contact sheets indexed**.
- Pytest suite: **8 passed in 0.61s**.

---

## 9. Training Readiness Assessment (Phase 2.5 Verdict)

Based on the empirical evidence gathered during Phase 2.5, we assess dataset readiness across three operational thresholds:

### A. Preliminary Experimental Baseline: ✅ READY
- **Evidence:** With 512 training images (420 positive leaves, 92 negative objects) and 110 validation images (90 positive leaves, 20 negative objects), the dataset is well-structured for training an initial prototype MobileNetV3 binary classifier.
- **Expected Utility:** This baseline will allow verifying the two-stage inference gating architecture in the backend and measuring whether basic non-leaf inputs (faces, hands, walls, pots) are rejected before reaching the 6-class disease classifier.

### B. Meaningful Validation Exercise: ✅ READY
- **Evidence:** The 110-sample validation set and 110-sample test set (each with 90 leaf + 20 negatives across 6 negative categories) provide a rigorous, leak-free benchmark.
- **Expected Utility:** It enables reliable measurement of AUROC, False Positive Rate at 95% True Positive Rate (FPR@95%TPR), and threshold sensitivity curves across diverse non-leaf categories without data leakage.

### C. Production Deployment: ❌ NOT READY
- **Missing Elements for Live Production Deployment:**
  1. **Physical Edge Sensor Artifacts:** All negative images currently originate from high-quality web/smartphone photography. Physical vertical farming deployments will capture images via ESP32-CAM (OV2640) sensors characterized by rolling shutter noise, fixed focal length distortion, and distinct sensor chroma characteristics.
  2. **Greenhouse Lighting Spectrum:** Real vertical farm canopies are illuminated by narrow-band LED grow lights (e.g. 660nm deep red and 450nm royal blue), creating stark color cast that does not exist in standard daylight portraits.
  3. **Sample Scale:** While 154 negatives across 7 categories are sufficient for baseline prototyping, full production resilience requires ~1,000–2,500 domain-specific captures, including close-ups of specific grower gloves and rack hardware used in the target facility.
