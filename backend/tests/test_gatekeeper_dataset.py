"""
backend/tests/test_gatekeeper_dataset.py

Pytest Test Suite for VertiFarm Gatekeeper Dataset (Phase 2).
Validates manifest structure, label vocabulary, split leakage prevention,
PIL decodability, and license documentation.
"""

import csv
import hashlib
from pathlib import Path
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
MANIFEST_PATH = ROOT / "dataset_negative" / "dataset_gatekeeper_manifest.csv"
SUMMARY_PATH = ROOT / "dataset_negative" / "dataset_gatekeeper_summary.json"


@pytest.fixture(scope="module")
def gatekeeper_manifest():
    assert MANIFEST_PATH.is_file(), f"Gatekeeper manifest missing: {MANIFEST_PATH}"
    rows = []
    with MANIFEST_PATH.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for r in reader:
            rows.append(r)
    return rows


def test_manifest_minimum_size_and_fields(gatekeeper_manifest):
    """Verify manifest exists and has all required schema fields."""
    assert len(gatekeeper_manifest) >= 600, f"Expected at least 600 records, found {len(gatekeeper_manifest)}"

    required_fields = [
        "image_id", "relative_path", "label", "sub_category", "split",
        "source_group_id", "source_provenance", "license", "author_credit",
        "source_url", "review_status", "original_width", "original_height",
        "sha256", "notes",
    ]
    for field in required_fields:
        assert field in gatekeeper_manifest[0], f"Missing required column: {field}"


def test_labels_and_splits_vocabulary(gatekeeper_manifest):
    """Verify labels are strictly binary and splits are valid."""
    valid_labels = {"leaf", "non_leaf"}
    valid_splits = {"train", "val", "test", "review_heldout"}
    valid_review = {"verified", "ambiguous_or_mixed"}

    for r in gatekeeper_manifest:
        assert r["label"] in valid_labels, f"Invalid label: {r['label']}"
        assert r["split"] in valid_splits, f"Invalid split: {r['split']}"
        assert r["review_status"] in valid_review, f"Invalid review_status: {r['review_status']}"

        # Mixed/ambiguous scenes must strictly be held out from training
        if r["review_status"] == "ambiguous_or_mixed":
            assert r["split"] == "review_heldout", (
                f"Image {r['image_id']} has ambiguous_or_mixed status but split '{r['split']}'"
            )


def test_zero_group_leakage_across_splits(gatekeeper_manifest):
    """Verify no source_group_id crosses active train, val, or test splits."""
    group_splits = {}
    for r in gatekeeper_manifest:
        group_splits.setdefault(r["source_group_id"], set()).add(r["split"])

    cross_split_groups = [
        g for g, s in group_splits.items()
        if len(s - {"review_heldout"}) > 1
    ]
    assert not cross_split_groups, f"Groups crossing splits: {cross_split_groups}"


def test_all_manifest_paths_resolve_and_decode(gatekeeper_manifest):
    """Verify every image file exists on disk and decodes via PIL."""
    for r in gatekeeper_manifest:
        p = ROOT / r["relative_path"]
        assert p.is_file(), f"Manifest file missing on disk: {r['relative_path']}"

        with Image.open(p) as im:
            im.verify()


def test_no_collages_or_preview_sheets_in_manifest(gatekeeper_manifest):
    """Verify no generated contact sheets or preview grids were indexed."""
    forbidden = ["preview", "contact_sheet", "grid", "collage"]
    for r in gatekeeper_manifest:
        p_lower = r["relative_path"].lower()
        for kw in forbidden:
            assert kw not in p_lower, f"Forbidden artifact found in dataset: {r['relative_path']}"


def test_licenses_and_provenance_documented(gatekeeper_manifest):
    """Verify 100% of rows have documented licenses, authors, and source URLs."""
    for r in gatekeeper_manifest:
        assert len(r["license"].strip()) > 0, f"Missing license for {r['image_id']}"
        assert len(r["author_credit"].strip()) > 0, f"Missing author for {r['image_id']}"
        assert len(r["source_url"].strip()) > 0, f"Missing source URL for {r['image_id']}"


def test_negative_dataset_expansion_and_categories(gatekeeper_manifest):
    """Verify Phase 2.5 negative dataset expansion and 7-category representation."""
    negs = [r for r in gatekeeper_manifest if r["label"] == "non_leaf"]
    assert len(negs) >= 100, f"Expected at least 100 negative images in Phase 2.5, found {len(negs)}"

    expected_categories = {
        "people_faces", "hands_skin", "greenhouse_infrastructure",
        "growing_media", "ambient_backgrounds", "non_target_foliage", "mixed_scenes",
    }
    cat_counts = {cat: sum(1 for r in negs if r["sub_category"] == cat) for cat in expected_categories}
    for cat, count in cat_counts.items():
        assert count >= 15, f"Category '{cat}' underrepresented: expected >= 15, found {count}"


def test_positive_leaves_and_held_out_test_preserved(gatekeeper_manifest):
    """Verify all 600 positive leaves and exactly 90 held-out test leaves are preserved."""
    leaves = [r for r in gatekeeper_manifest if r["label"] == "leaf"]
    assert len(leaves) == 600, f"Expected 600 positive leaf images, found {len(leaves)}"

    # Check 6 plant disease subcategories
    classes = [
        "coriander_bacterial_blight", "coriander_healthy", "coriander_powdery_mildew",
        "fenugreek_bacterial_blight", "fenugreek_cercospora_leaf_spot", "fenugreek_healthy",
    ]
    for c in classes:
        cnt = sum(1 for r in leaves if r["sub_category"] == c)
        assert cnt == 100, f"Class {c} count mismatch: expected 100, found {cnt}"

    # Verify held-out test partition untouched
    test_leaves = [r for r in leaves if r["split"] == "test"]
    assert len(test_leaves) == 90, f"Held-out test leaf partition modified: expected 90, found {len(test_leaves)}"
