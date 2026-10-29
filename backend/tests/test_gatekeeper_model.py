"""
backend/tests/test_gatekeeper_model.py

Pytest Test Suite for VertiFarm Stage 1 Binary Leaf Gatekeeper (Phase 3).
Validates:
1. Strict binary label mapping (non_leaf -> 0, leaf -> 1).
2. Input preprocessing and 224x224 tensor shape.
3. Data augmentation isolation (train only, purely deterministic eval/test).
4. Model architecture output shape (batch_size, 2).
5. Gatekeeper checkpoint loading, metadata integrity, and state dict verification.
6. Deterministic evaluation inference repeatability.
"""

import json
from pathlib import Path
import numpy as np
import pytest
from PIL import Image
import torch
import torch.nn as nn
import torchvision.transforms as transforms

from scripts.train_gatekeeper import (
    IMAGENET_MEAN,
    IMAGENET_STD,
    INV_LABEL_MAP,
    LABEL_MAP,
    build_gatekeeper_model,
    compute_file_sha256,
    get_transforms,
)

ROOT = Path(__file__).resolve().parent.parent.parent
MANIFEST_PATH = ROOT / "dataset_negative" / "dataset_gatekeeper_manifest.csv"
CHECKPOINT_PATH = ROOT / "models" / "mobilenet_v3_small_leaf_gatekeeper.pth"
METADATA_PATH = ROOT / "models" / "mobilenet_v3_small_leaf_gatekeeper_metadata.json"


def test_binary_label_mapping():
    """Verify strict binary mapping where non_leaf is 0 and leaf is 1."""
    assert LABEL_MAP["non_leaf"] == 0
    assert LABEL_MAP["leaf"] == 1
    assert INV_LABEL_MAP[0] == "non_leaf"
    assert INV_LABEL_MAP[1] == "leaf"
    assert len(LABEL_MAP) == 2


def test_preprocessing_and_input_tensor_shape():
    """Verify eval preprocessing produces normalized 3x224x224 float tensors."""
    _, eval_transform = get_transforms()

    # Create synthetic RGB PIL image of irregular size
    dummy_img = Image.new("RGB", (640, 480), color=(100, 150, 200))
    tensor = eval_transform(dummy_img)

    assert isinstance(tensor, torch.Tensor)
    assert tensor.shape == (3, 224, 224)
    assert tensor.dtype == torch.float32

    # Check normalization: tensor values should be centered roughly around ImageNet normalized space
    assert tensor.min() < 0.0
    assert tensor.max() > 0.0


def test_augmentation_isolated_to_training():
    """Verify train transform includes stochastic operations while eval transform is strictly deterministic."""
    train_transform, eval_transform = get_transforms()

    dummy_img = Image.new("RGB", (300, 300), color=(80, 140, 90))

    # Test that eval_transform is 100% deterministic
    t1 = eval_transform(dummy_img)
    t2 = eval_transform(dummy_img)
    t3 = eval_transform(dummy_img)
    assert torch.equal(t1, t2), "Eval transform produced non-deterministic output"
    assert torch.equal(t2, t3), "Eval transform produced non-deterministic output"

    # Verify train_transform has stochastic components
    train_types = [type(t) for t in train_transform.transforms]
    assert transforms.RandomHorizontalFlip in train_types
    assert transforms.RandomRotation in train_types
    assert transforms.ColorJitter in train_types

    # Verify eval_transform has NO stochastic components
    eval_types = [type(t) for t in eval_transform.transforms]
    assert transforms.RandomHorizontalFlip not in eval_types
    assert transforms.RandomRotation not in eval_types
    assert transforms.ColorJitter not in eval_types


def test_model_architecture_and_output_shape():
    """Verify MobileNetV3-Small binary gatekeeper outputs [B, 2] logits."""
    model = build_gatekeeper_model(num_classes=2, dropout=0.20)
    model.eval()

    # Verify classifier projection layer
    linear_layer = model.classifier[3]
    assert isinstance(linear_layer, nn.Linear)
    assert linear_layer.out_features == 2
    assert linear_layer.in_features == 1024

    # Forward pass with batch of 4
    dummy_batch = torch.randn(4, 3, 224, 224)
    with torch.no_grad():
        out = model(dummy_batch)

    assert out.shape == (4, 2)
    assert out.dtype == torch.float32


def test_checkpoint_loading_and_metadata():
    """Verify gatekeeper checkpoint exists, loads cleanly, and matches manifest hash."""
    assert CHECKPOINT_PATH.is_file(), f"Gatekeeper checkpoint missing: {CHECKPOINT_PATH}"
    assert METADATA_PATH.is_file(), f"Gatekeeper metadata missing: {METADATA_PATH}"

    # Load checkpoint
    ckpt = torch.load(CHECKPOINT_PATH, map_location="cpu", weights_only=False)
    required_keys = [
        "epoch",
        "model_state_dict",
        "best_val_macro_f1",
        "manifest_sha256",
        "label_map",
        "model_architecture",
    ]
    for k in required_keys:
        assert k in ckpt, f"Checkpoint missing key: {k}"

    assert ckpt["label_map"] == {"non_leaf": 0, "leaf": 1}
    assert ckpt["model_architecture"] == "mobilenet_v3_small"

    # Verify manifest hash matching
    current_manifest_sha = compute_file_sha256(MANIFEST_PATH)
    assert ckpt["manifest_sha256"] == current_manifest_sha, (
        f"Checkpoint manifest hash mismatch: {ckpt['manifest_sha256']} vs {current_manifest_sha}"
    )

    # Load state dict into fresh model
    model = build_gatekeeper_model(num_classes=2)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()


def test_deterministic_evaluation_inference():
    """Verify repeated inference on the same input produces identical logits."""
    assert CHECKPOINT_PATH.is_file()
    ckpt = torch.load(CHECKPOINT_PATH, map_location="cpu", weights_only=False)

    model = build_gatekeeper_model(num_classes=2)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    fixed_input = torch.randn(2, 3, 224, 224)

    with torch.no_grad():
        out_a = model(fixed_input)
        out_b = model(fixed_input)

    assert torch.allclose(out_a, out_b, atol=1e-7), "Inference produced differing logits for same input"
