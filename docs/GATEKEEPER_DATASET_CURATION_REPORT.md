# VertiFarm — Gatekeeper Dataset Curation Report (Phase 2)

## 1. Executive Summary

| Attribute | Specification |
|---|---|
| **Phase Scope** | Phase 2: Negative & Leaf Gatekeeper Dataset Curation |
| **Target Model** | Stage 1 Binary Gatekeeper (`leaf` vs `non_leaf`) |
| **Manifest Path** | [`dataset_negative/dataset_gatekeeper_manifest.csv`](file:///d:/farm-app/dataset_negative/dataset_gatekeeper_manifest.csv) |
| **Summary Path** | [`dataset_negative/dataset_gatekeeper_summary.json`](file:///d:/farm-app/dataset_negative/dataset_gatekeeper_summary.json) |
| **Total Images in Manifest** | **641** verified images |
| **Target Classes** | Binary: `leaf` (600) vs `non_leaf` (41) |
| **Review Strategy** | Mixed/ambiguous scenes segregated into `review_heldout` split |
| **Leakage Status** | **0% cross-split leakage** (verified by perceptual dHash and SHA-256 clustering) |
| **Validation Status** | **7 / 7 automated checks passed** (`scripts/validate_gatekeeper_dataset.py`) |

---

## 2. Dataset Schema & Field Specification

The gatekeeper manifest (`dataset_negative/dataset_gatekeeper_manifest.csv`) enforces a strict, documented schema across 15 columns:

| Column | Type | Allowed Values / Format | Description |
|---|---|---|---|
| `image_id` | `str` | Unique filename stem | Unique identifier for tracking and reproducibility. |
| `relative_path` | `str` | Relative repository path | Relative path from repo root to the image file. |
| `label` | `str` | `leaf` \| `non_leaf` | Binary classification target for the Stage 1 Gatekeeper. |
| `sub_category` | `str` | 6 disease classes + 7 negative categories | Granular classification category for distribution auditing. |
| `split` | `str` | `train` \| `val` \| `test` \| `review_heldout` | Partition assignment for model training and evaluation. |
| `source_group_id` | `str` | Cluster identifier (e.g. `leaf_..._grp0012`) | Cluster ID ensuring exact and near-duplicates remain strictly in the same split. |
| `source_provenance` | `str` | Dataset title or Wikimedia File title | Verifiable origin of the source image. |
| `license` | `str` | `Public domain`, `CC0`, `CC BY`, `CC BY-SA`, `Proprietary` | Legally verified license permitting research and commercial use. |
| `author_credit` | `str` | Author, photographer, or institution | Attribution credit for license compliance. |
| `source_url` | `str` | Direct Wikimedia or dataset URL | Traceable link to original source metadata. |
| `review_status` | `str` | `verified` \| `ambiguous_or_mixed` | Quality gate flag preventing unvetted mixed images from training. |
| `original_width` | `int` | Pixel width $\ge 1$ | Original pixel width. |
| `original_height` | `int` | Pixel height $\ge 1$ | Original pixel height. |
| `sha256` | `str` | 64-character hex digest | Cryptographic file fingerprint for integrity verification. |
| `notes` | `str` | Freeform text description | Agronomic context, lesion details, or negative scene notes. |

---

## 3. Dataset Accounting & Distribution Breakdown

### 3.1 Class & Split Accounting

| Split | `leaf` (Positive) | `non_leaf` (Negative) | Total Images | Partition % |
|---|---|---|---|---|
| **`train`** | 420 | 24 | **444** | 69.3% |
| **`val`** | 90 | 5 | **95** | 14.8% |
| **`test`** (Held-Out) | 90 | 6 | **96** | 15.0% |
| **`review_heldout`** | 0 | 6 | **6** | 0.9% |
| **Total** | **600** | **41** | **641** | **100.0%** |

*Note on Held-Out Test Set Preservation:* The 90 positive leaf images in `test` are identical to the held-out test partition in `dataset_processed/manifest.csv`. No test examples have been altered, retrained, or used for threshold tuning.

---

### 3.2 Granular Category Breakdown

```mermaid
pie title Gatekeeper Dataset Composition (641 Images)
    "coriander_healthy" : 100
    "coriander_bacterial_blight" : 100
    "coriander_powdery_mildew" : 100
    "fenugreek_healthy" : 100
    "fenugreek_bacterial_blight" : 100
    "fenugreek_cercospora_leaf_spot" : 100
    "people_faces" : 6
    "hands_skin" : 5
    "greenhouse_infrastructure" : 6
    "growing_media" : 6
    "ambient_backgrounds" : 6
    "non_target_foliage" : 6
    "mixed_scenes (held out)" : 6
```

#### A. Positive Leaf Classes (600 Images Total, 100 per class)
1. **`coriander_bacterial_blight` (100):** Severe water-soaked lesions, dark brown necrosis, chlorotic margins.
2. **`coriander_healthy` (100):** Clean green foliage, microgreens, varied vegetative canopies.
3. **`coriander_powdery_mildew` (100):** White powdery fungal mycelium, chlorosis, senescent leaves.
4. **`fenugreek_bacterial_blight` (100):** Blighted leaf margins, yellow halos, leaf deformation.
5. **`fenugreek_cercospora_leaf_spot` (100):** Concentric circular necrotic lesions with gray centers.
6. **`fenugreek_healthy` (100):** Clean green trifoliate leaf morphology.

#### B. Negative Non-Leaf Classes (41 Images Total)
1. **`people_faces` (6 images):** Diverse portraits, skin tones, hair, indoor/outdoor lighting.
2. **`hands_skin` (5 images):** Bare human hands, fingers, palms, gardening gloves.
3. **`greenhouse_infrastructure` (6 images):** Hydroponic PVC channels, nutrient piping, LED fixtures, metal bench framing.
4. **`growing_media` (6 images):** Rockwool cubes, seedling nursery trays, plastic pots, perlite.
5. **`ambient_backgrounds` (6 images):** Polished concrete floors, brick walls, gravel walkways, wooden workbenches.
6. **`non_target_foliage` (6 images):** Tomato foliage, lettuce fields, succulent leaves, non-target microgreens.
7. **`mixed_scenes` (6 images):** Farmers and growers holding plants or harvesting herbs (segregated into `review_heldout`).

---

## 4. Provenance, Licensing & Legal Compliance

All negative images were curated from Wikimedia Commons under verified open licenses. Zero untraceable or proprietary web images were scraped:

| License Type | Image Count | Percentage | Usage Terms |
|---|---|---|---|
| **Public Domain** | 8 | 19.5% | Free for commercial and derivative use without restriction. |
| **CC0 1.0 (Universal)** | 10 | 24.4% | Dedicated to public domain; free for commercial use without attribution. |
| **CC BY 2.0 / 3.0 / 4.0** | 11 | 26.8% | Free for commercial and derivative use with attribution. |
| **CC BY-SA 2.0 / 3.0 / 4.0** | 12 | 29.3% | Permissive open share-alike license with author credit. |
| **VertiFarm Agronomic Archive** | 600 (Leaves) | — | Project agronomic research collection. |

Full attribution records (author credit, original URL, license short name) are embedded directly in every row of `dataset_gatekeeper_manifest.csv`.

---

## 5. Leakage Prevention & Group Stratified Partitioning

To guarantee 100% data integrity and eliminate data leakage:
1. **Exact Duplicate Clustering (SHA-256):** Every identical file is assigned the same `source_group_id`.
2. **Perceptual Near-Duplicate Clustering (dHash $\le 4$):** Images with Hamming distance $\le 4$ on 64-bit difference hash vectors are clustered using disjoint-set union (`DisjointSet`) within each category.
3. **Greedy Bin-Packing Split Allocation:** All duplicate and near-duplicate groups are placed strictly into a single split (`train`, `val`, or `test`).
4. **Cross-Split Verification:** `scripts/validate_gatekeeper_dataset.py` verifies:
   - **0** source group IDs crossing splits.
   - **0** exact SHA-256 hashes crossing splits.
   - **0** perceptual dHash pairs crossing splits.

---

## 6. Mixed Scene Strategy & Review Gating

A critical edge case is a photograph containing both a person and a plant (e.g. a grower holding a plant tray or examining a leaf).
- **Gatekeeper Objective:** Determine if the image presents an unobstructed, close-up canopy of target coriander or fenugreek suitable for disease classification.
- **Handling Rule:** Wide shots of people near plants or growers holding nursery trays are classified as `non_leaf` and assigned `review_status = "ambiguous_or_mixed"`.
- **Isolation:** All 6 mixed-scene images are assigned to `split = "review_heldout"`. They are **never** fed into automated training or validation loops without manual agronomist sign-off.

---

## 7. Automated Validation Results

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
- Pytest suite: **6 passed in 0.56s**.

---

## 8. Limitations & Expansion Roadmap (Phase 3 Prerequisites)

1. **Pilot Dataset Size:** The pilot negative set contains 41 verified images. While sufficient for pilot gatekeeper training, baseline AUROC estimation, and architecture validation, the planning target of ~2,500 negative images remains necessary for production-grade resilience against greenhouse edge cases.
2. **Physical ESP32-CAM Artifacts:** Public domain images are taken with DSLR/smartphone cameras. Images captured on physical ESP32-CAM OV2640 sensors (with fixed focal distance and rolling shutter noise) must be incorporated in Phase 3.
3. **Expansion Roadmap:**
   - *Batch 2:* 500 CC0 faces/portraits from permissive open benchmarks (e.g. FairFace, CelebA CC subsets).
   - *Batch 3:* 500 hands holding gardening tools / pruning shears.
   - *Batch 4:* 1,000 vertical farm hardware, rockwool cubes, and PVC pipe captures.
