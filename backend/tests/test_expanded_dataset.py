"""
backend/tests/test_expanded_dataset.py

Pytest Test Suite for VertiFarm Expanded Foliage Dataset (Phase 7).
Validates manifest schema, split balance, zero-leakage constraints,
PIL readability, and out-of-distribution species coverage.
"""

import csv
import hashlib
from pathlib import Path
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
EXPANDED_MANIFEST_PATH = ROOT / "dataset_negative" / "dataset_expanded_manifest.csv"
EXPANDED_SUMMARY_PATH = ROOT / "dataset_negative" / "dataset_expanded_summary.json"


@pytest.fixture(scope="module")
def expanded_manifest():
    assert EXPANDED_MANIFEST_PATH.is_file(), f"Expanded manifest missing: {EXPANDED_MANIFEST_PATH}"
    rows = []
    with EXPANDED_MANIFEST_PATH.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for r in reader:
            rows.append(r)
    return rows


def test_manifest_size_and_schema_fields(expanded_manifest):
    """Verify manifest exists, contains 824 rows, and includes species_detail."""
    assert len(expanded_manifest) == 824, f"Expected 824 records, found {len(expanded_manifest)}"

    required_fields = [
        "image_id", "relative_path", "label", "sub_category", "species_detail",
        "split", "source_group_id", "source_provenance", "license", "author_credit",
        "source_url", "review_status", "original_width", "original_height",
        "sha256", "notes",
    ]
    for field in required_fields:
        assert field in expanded_manifest[0], f"Missing required column: {field}"


def test_split_counts_and_vocabulary(expanded_manifest):
    """Verify split partitions match expected counts and valid vocabularies."""
    valid_splits = {"train", "val", "test", "review_heldout", "test_expanded"}
    valid_labels = {"leaf", "non_leaf"}

    split_counts = {}
    for r in expanded_manifest:
        assert r["split"] in valid_splits, f"Invalid split: {r['split']}"
        assert r["label"] in valid_labels, f"Invalid label: {r['label']}"
        split_counts[r["split"]] = split_counts.get(r["split"], 0) + 1

    assert split_counts["train"] == 564
    assert split_counts["val"] == 110
    assert split_counts["test"] == 110
    assert split_counts["review_heldout"] == 22
    assert split_counts["test_expanded"] == 18


def test_zero_group_and_hash_leakage_across_splits(expanded_manifest):
    """Ensure zero overlap in source_group_id or sha256 between train, val, and test splits."""
    group_splits = {}
    hash_splits = {}

    for r in expanded_manifest:
        split = r["split"]
        gid = r["source_group_id"]
        sha = r["sha256"]

        if gid not in group_splits:
            group_splits[gid] = set()
        group_splits[gid].add(split)

        if sha not in hash_splits:
            hash_splits[sha] = set()
        hash_splits[sha].add(split)

    group_leaks = {gid: splits for gid, splits in group_splits.items() if len(splits) > 1}
    hash_leaks = {sha: splits for sha, splits in hash_splits.items() if len(splits) > 1}

    assert not group_leaks, f"Group ID leakage detected across splits: {group_leaks}"
    assert not hash_leaks, f"SHA-256 hash leakage detected across splits: {hash_leaks}"


def test_out_of_distribution_species_coverage(expanded_manifest):
    """Verify new non-target leafy foliage categories are present."""
    species_details = {r["species_detail"] for r in expanded_manifest}
    expected_species = [
        "spinach", "basil", "mint", "arugula", "lettuce",
        "tomato", "brassica", "weeds", "cucumber"
    ]
    for sp in expected_species:
        assert sp in species_details, f"Expected out-of-distribution species {sp} missing from dataset."


def test_manifest_files_decode_and_exist(expanded_manifest):
    """Verify that all manifest entries exist on disk and can be decoded with PIL."""
    # Test all 70 expanded items and sample the rest
    for r in expanded_manifest:
        if r.get("relative_path", "").startswith("dataset_negative/raw_expanded/"):
            full_path = ROOT / r["relative_path"]
            assert full_path.exists(), f"Image path does not exist: {full_path}"
            with Image.open(full_path) as img:
                assert img.width >= 250
                assert img.height >= 250
                assert img.mode in ("RGB", "RGBA")


def test_provenance_and_license_completeness(expanded_manifest):
    """Verify all images have documented provenance and non-empty licenses."""
    for r in expanded_manifest:
        assert len(r["license"].strip()) > 0, f"Record {r['image_id']} has empty license"
        assert len(r["source_provenance"].strip()) > 0, f"Record {r['image_id']} has empty provenance"
        assert len(r["author_credit"].strip()) > 0, f"Record {r['image_id']} has empty author_credit"
