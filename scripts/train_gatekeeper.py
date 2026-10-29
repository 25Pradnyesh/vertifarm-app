#!/usr/bin/env python3
"""
scripts/train_gatekeeper.py

VertiFarm Stage 1 Binary Leaf Gatekeeper Training & Evaluation Script (Phase 3).
Trains a lightweight binary classifier (MobileNetV3-Small) to discriminate between
target foliage (leaf) and non-leaf vertical farm objects/scenes.

Features:
- Deterministic initialization & reproducible seed (default: 42).
- Automatic hardware acceleration (CUDA, Apple Silicon MPS, or CPU).
- Local pretrained weights initialization (MobileNet_V3_Small_Weights.DEFAULT).
- Strict binary mapping: non_leaf -> 0, leaf -> 1.
- Balanced class weighting directly countering the 4.5:1 leaf/non-leaf training ratio.
- Train-only non-destructive data augmentations; pure deterministic eval transforms.
- Metrics tracking: Loss, Accuracy, Precision, Recall, Macro F1, Binary F1, AUROC, Confusion Matrix.
- Early stopping on validation Macro F1 score with checkpoint preservation.
- Full test evaluation option on held-out test split with per-category breakdowns.
- Mixed-scene review inspection mode strictly isolated from training/tuning.
- Fast smoke-test mode for pipeline verification.
"""

import argparse
import csv
import hashlib
import json
from pathlib import Path
import random
import sys
import time
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset
import torchvision.models as models
import torchvision.transforms as transforms
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "dataset_negative" / "dataset_gatekeeper_manifest.csv"
MODELS_DIR = ROOT / "models"

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]

LABEL_MAP = {"non_leaf": 0, "leaf": 1}
INV_LABEL_MAP = {0: "non_leaf", 1: "leaf"}


class GatekeeperDataset(Dataset):
    """PyTorch Dataset reading directly from the gatekeeper manifest."""

    def __init__(
        self,
        manifest_path: Path,
        split: str,
        transform: Optional[transforms.Compose] = None,
    ):
        self.manifest_path = manifest_path
        self.split = split
        self.transform = transform
        self.samples = []

        if not manifest_path.is_file():
            raise FileNotFoundError(f"Manifest not found: {manifest_path}")

        with manifest_path.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                if row["split"] == split:
                    rel_p = row["relative_path"]
                    full_p = ROOT / rel_p
                    label_str = row["label"]
                    if label_str not in LABEL_MAP:
                        continue
                    label_idx = LABEL_MAP[label_str]
                    self.samples.append({
                        "path": full_p,
                        "rel_path": rel_p,
                        "label": label_idx,
                        "label_str": label_str,
                        "sub_category": row.get("sub_category", "unknown"),
                        "group_id": row.get("source_group_id", "unknown"),
                        "image_id": row.get("image_id", full_p.stem),
                    })

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int, Dict[str, str]]:
        item = self.samples[idx]
        with Image.open(item["path"]) as im:
            im_rgb = im.convert("RGB")

        if self.transform is not None:
            tensor = self.transform(im_rgb)
        else:
            tensor = transforms.ToTensor()(im_rgb)

        return tensor, item["label"], {
            "rel_path": item["rel_path"],
            "sub_category": item["sub_category"],
            "group_id": item["group_id"],
            "image_id": item["image_id"],
            "label_str": item["label_str"],
        }


def get_transforms() -> Tuple[transforms.Compose, transforms.Compose]:
    """Builds train-only augmentations and purely deterministic eval transforms."""
    train_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.RandomHorizontalFlip(p=0.5),
        transforms.RandomVerticalFlip(p=0.2),
        transforms.RandomRotation(degrees=15),
        transforms.ColorJitter(brightness=0.10, contrast=0.10, saturation=0.10),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
    ])

    eval_transform = transforms.Compose([
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize(mean=IMAGENET_MEAN, std=IMAGENET_STD),
    ])

    return train_transform, eval_transform


def build_gatekeeper_model(num_classes: int = 2, dropout: float = 0.20) -> nn.Module:
    """Builds MobileNetV3-Small binary gatekeeper with local pretrained weights."""
    weights = models.MobileNet_V3_Small_Weights.DEFAULT
    model = models.mobilenet_v3_small(weights=weights)

    if dropout != 0.20:
        model.classifier[2] = nn.Dropout(p=dropout, inplace=True)

    in_features = model.classifier[3].in_features
    model.classifier[3] = nn.Linear(in_features, num_classes)
    return model


def get_device() -> torch.device:
    if torch.cuda.is_available():
        return torch.device("cuda")
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def compute_class_weights(dataset: GatekeeperDataset, device: torch.device) -> torch.Tensor:
    """Computes balanced inverse-frequency class weights for loss function."""
    labels = [s["label"] for s in dataset.samples]
    n_total = len(labels)
    n_0 = sum(1 for l in labels if l == 0) # non_leaf
    n_1 = sum(1 for l in labels if l == 1) # leaf

    w0 = n_total / (2.0 * max(1, n_0))
    w1 = n_total / (2.0 * max(1, n_1))

    weights = torch.tensor([w0, w1], dtype=torch.float32).to(device)
    print(f"Class counts in training: non_leaf={n_0}, leaf={n_1}")
    print(f"Computed balanced class weights: non_leaf={w0:.4f}, leaf={w1:.4f}")
    return weights


def train_one_epoch(
    model: nn.Module,
    dataloader: DataLoader,
    criterion: nn.Module,
    optimizer: torch.optim.Optimizer,
    device: torch.device,
    max_batches: Optional[int] = None,
) -> Tuple[float, float, float]:
    model.train()
    total_loss = 0.0
    all_preds = []
    all_targets = []
    total_samples = 0

    for b_idx, (images, targets, _) in enumerate(dataloader):
        if max_batches is not None and b_idx >= max_batches:
            break

        images = images.to(device)
        targets = targets.to(device)

        optimizer.zero_grad()
        logits = model(images)
        loss = criterion(logits, targets)
        loss.backward()
        optimizer.step()

        batch_sz = images.size(0)
        total_loss += loss.item() * batch_sz
        total_samples += batch_sz

        preds = torch.argmax(logits, dim=1).cpu().numpy()
        all_preds.extend(preds)
        all_targets.extend(targets.cpu().numpy())

    avg_loss = total_loss / max(1, total_samples)
    acc = accuracy_score(all_targets, all_preds)
    f1 = f1_score(all_targets, all_preds, average="macro", zero_division=0)
    return avg_loss, acc, f1


def evaluate_split(
    model: nn.Module,
    dataloader: DataLoader,
    criterion: nn.Module,
    device: torch.device,
    max_batches: Optional[int] = None,
) -> Dict[str, any]:
    model.eval()
    total_loss = 0.0
    all_preds = []
    all_targets = []
    all_probs = []
    all_metadata = []
    total_samples = 0

    with torch.no_grad():
        for b_idx, (images, targets, meta) in enumerate(dataloader):
            if max_batches is not None and b_idx >= max_batches:
                break

            images = images.to(device)
            targets = targets.to(device)

            logits = model(images)
            loss = criterion(logits, targets)

            probs = torch.softmax(logits, dim=1).cpu().numpy()
            preds = torch.argmax(logits, dim=1).cpu().numpy()

            batch_sz = images.size(0)
            total_loss += loss.item() * batch_sz
            total_samples += batch_sz

            all_preds.extend(preds)
            all_targets.extend(targets.cpu().numpy())
            all_probs.extend(probs[:, 1]) # P(leaf)

            # Metadata unpack
            batch_len = len(meta["rel_path"])
            for i in range(batch_len):
                all_metadata.append({
                    "rel_path": meta["rel_path"][i],
                    "sub_category": meta["sub_category"][i],
                    "group_id": meta["group_id"][i],
                    "image_id": meta["image_id"][i],
                    "label_str": meta["label_str"][i],
                })

    avg_loss = total_loss / max(1, total_samples)
    y_true = np.array(all_targets)
    y_pred = np.array(all_preds)
    y_prob = np.array(all_probs)

    acc = accuracy_score(y_true, y_pred)
    prec_macro = precision_score(y_true, y_pred, average="macro", zero_division=0)
    rec_macro = recall_score(y_true, y_pred, average="macro", zero_division=0)
    f1_macro = f1_score(y_true, y_pred, average="macro", zero_division=0)

    # Positive class (leaf = 1) metrics
    prec_leaf = precision_score(y_true, y_pred, pos_label=1, zero_division=0)
    rec_leaf = recall_score(y_true, y_pred, pos_label=1, zero_division=0) # TPR
    f1_leaf = f1_score(y_true, y_pred, pos_label=1, zero_division=0)

    # Negative class (non_leaf = 0) metrics
    prec_non_leaf = precision_score(y_true, y_pred, pos_label=0, zero_division=0)
    rec_non_leaf = recall_score(y_true, y_pred, pos_label=0, zero_division=0) # TNR
    f1_non_leaf = f1_score(y_true, y_pred, pos_label=0, zero_division=0)

    # AUROC
    try:
        if len(np.unique(y_true)) > 1:
            auroc = float(roc_auc_score(y_true, y_prob))
        else:
            auroc = 0.50
    except Exception:
        auroc = 0.50

    # Confusion matrix: [[TN, FP], [FN, TP]]
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = cm.ravel()

    return {
        "loss": avg_loss,
        "accuracy": acc,
        "macro_precision": prec_macro,
        "macro_recall": rec_macro,
        "macro_f1": f1_macro,
        "leaf_precision": prec_leaf,
        "leaf_recall": rec_leaf, # TPR
        "leaf_f1": f1_leaf,
        "non_leaf_precision": prec_non_leaf,
        "non_leaf_recall": rec_non_leaf, # TNR
        "non_leaf_f1": f1_non_leaf,
        "auroc": auroc,
        "confusion_matrix": {
            "tn": int(tn),
            "fp": int(fp),
            "fn": int(fn),
            "tp": int(tp),
            "matrix": cm.tolist(),
        },
        "rates": {
            "leaf_tpr": float(rec_leaf),
            "leaf_frr": float(1.0 - rec_leaf),
            "non_leaf_tnr": float(rec_non_leaf),
            "non_leaf_far": float(1.0 - rec_non_leaf),
        },
        "predictions": y_pred,
        "probabilities": y_prob,
        "targets": y_true,
        "metadata": all_metadata,
    }


def compute_file_sha256(filepath: Path) -> str:
    if not filepath.exists():
        return "UNKNOWN_HASH"
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def train_gatekeeper(
    manifest_path: Path = MANIFEST_PATH,
    output_dir: Path = MODELS_DIR,
    epochs: int = 15,
    batch_size: int = 32,
    learning_rate: float = 5e-4,
    weight_decay: float = 1e-2,
    dropout: float = 0.20,
    class_weight_mode: str = "balanced",
    patience: int = 5,
    seed: int = 42,
    checkpoint_name: str = "mobilenet_v3_small_leaf_gatekeeper.pth",
    smoke_test: bool = False,
    evaluate_test: bool = True,
) -> Dict[str, any]:
    print("=" * 65)
    print("VERTISENSE AI - BINARY LEAF GATEKEEPER TRAINING")
    print(f"Manifest: {manifest_path}")
    print(f"Output directory: {output_dir}")
    print(f"Seed: {seed} | Epochs: {epochs} | Batch size: {batch_size}")
    print(f"Class weight mode: {class_weight_mode}")
    print("=" * 65)

    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)

    device = get_device()
    print(f"Execution device: {device}")

    output_dir.mkdir(parents=True, exist_ok=True)
    manifest_sha = compute_file_sha256(manifest_path)
    print(f"Manifest SHA-256: {manifest_sha}")

    # Build transforms
    train_transform, eval_transform = get_transforms()

    # Load Train & Val datasets
    train_dataset = GatekeeperDataset(manifest_path, split="train", transform=train_transform)
    val_dataset = GatekeeperDataset(manifest_path, split="val", transform=eval_transform)

    print(f"Loaded datasets: Train={len(train_dataset)} samples, Val={len(val_dataset)} samples")

    train_loader = DataLoader(
        train_dataset,
        batch_size=batch_size if not smoke_test else 4,
        shuffle=True,
        num_workers=0,
    )
    val_loader = DataLoader(
        val_dataset,
        batch_size=batch_size if not smoke_test else 4,
        shuffle=False,
        num_workers=0,
    )

    # Loss criterion & weights
    if class_weight_mode == "balanced" and not smoke_test:
        class_weights = compute_class_weights(train_dataset, device)
        criterion = nn.CrossEntropyLoss(weight=class_weights)
    else:
        criterion = nn.CrossEntropyLoss()

    # Model, Optimizer & Scheduler
    model = build_gatekeeper_model(num_classes=2, dropout=dropout).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=learning_rate, weight_decay=weight_decay)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
        optimizer, T_max=epochs if not smoke_test else 1, eta_min=1e-6
    )

    if smoke_test:
        print("\n*** EXECUTING FAST SMOKE TEST (1 epoch, max 2 batches) ***")
        smoke_epochs = 1
        t0 = time.time()
        tr_loss, tr_acc, tr_f1 = train_one_epoch(
            model, train_loader, criterion, optimizer, device, max_batches=2
        )
        val_res = evaluate_split(model, val_loader, criterion, device, max_batches=2)
        elapsed = time.time() - t0

        smoke_ckpt = output_dir / "mobilenet_v3_small_gatekeeper_smoke_test.pth"
        torch.save({
            "model_state_dict": model.state_dict(),
            "manifest_sha256": manifest_sha,
            "label_map": LABEL_MAP,
            "smoke_test": True,
        }, smoke_ckpt)
        print(f"Smoke test completed in {elapsed:.2f}s. Saved: {smoke_ckpt.name}")
        return {"status": "SMOKE_TEST_PASS", "elapsed_s": elapsed}

    # Training loop
    best_val_f1 = -1.0
    best_epoch = 0
    best_val_metrics = {}
    epochs_no_improve = 0
    history = []

    checkpoint_path = output_dir / checkpoint_name
    metadata_path = output_dir / f"{checkpoint_name.replace('.pth', '_metadata.json')}"
    history_csv = output_dir / f"{checkpoint_name.replace('.pth', '_training_history.csv')}"
    history_json = output_dir / f"{checkpoint_name.replace('.pth', '_training_history.json')}"

    print(f"\nStarting training for {epochs} epochs (Early stopping patience: {patience})...")
    start_time = time.time()

    for epoch in range(1, epochs + 1):
        ep_t0 = time.time()
        tr_loss, tr_acc, tr_f1 = train_one_epoch(model, train_loader, criterion, optimizer, device)
        val_res = evaluate_split(model, val_loader, criterion, device)
        scheduler.step()
        ep_elapsed = time.time() - ep_t0

        ep_record = {
            "epoch": epoch,
            "lr": optimizer.param_groups[0]["lr"],
            "train_loss": round(tr_loss, 4),
            "train_acc": round(tr_acc, 4),
            "train_macro_f1": round(tr_f1, 4),
            "val_loss": round(val_res["loss"], 4),
            "val_acc": round(val_res["accuracy"], 4),
            "val_macro_f1": round(val_res["macro_f1"], 4),
            "val_leaf_tpr": round(val_res["rates"]["leaf_tpr"], 4),
            "val_non_leaf_tnr": round(val_res["rates"]["non_leaf_tnr"], 4),
            "val_auroc": round(val_res["auroc"], 4),
            "duration_s": round(ep_elapsed, 2),
        }
        history.append(ep_record)

        print(
            f"Epoch {epoch:2d}/{epochs:2d} | "
            f"Train Loss: {tr_loss:.4f} Acc: {tr_acc:.4f} F1: {tr_f1:.4f} | "
            f"Val Loss: {val_res['loss']:.4f} Acc: {val_res['accuracy']:.4f} "
            f"Macro F1: {val_res['macro_f1']:.4f} AUROC: {val_res['auroc']:.4f} | "
            f"TPR: {val_res['rates']['leaf_tpr']:.4f} TNR: {val_res['rates']['non_leaf_tnr']:.4f} "
            f"({ep_elapsed:.1f}s)"
        )

        if val_res["macro_f1"] > best_val_f1:
            best_val_f1 = val_res["macro_f1"]
            best_epoch = epoch
            best_val_metrics = val_res
            epochs_no_improve = 0

            # Save best checkpoint
            torch.save({
                "epoch": epoch,
                "model_state_dict": model.state_dict(),
                "optimizer_state_dict": optimizer.state_dict(),
                "best_val_macro_f1": best_val_f1,
                "best_val_auroc": val_res["auroc"],
                "manifest_sha256": manifest_sha,
                "label_map": LABEL_MAP,
                "inv_label_map": INV_LABEL_MAP,
                "model_architecture": "mobilenet_v3_small",
                "dropout": dropout,
                "class_weights": class_weights.tolist() if class_weight_mode == "balanced" else [1.0, 1.0],
                "seed": seed,
            }, checkpoint_path)
            print(f"  -> Best model saved to {checkpoint_path.name} (Val Macro F1: {best_val_f1:.4f})")
        else:
            epochs_no_improve += 1
            if epochs_no_improve >= patience:
                print(f"\nEarly stopping triggered: No validation improvement for {patience} consecutive epochs.")
                break

    total_training_duration = time.time() - start_time
    print(f"\nTraining completed in {total_training_duration:.1f}s. Best epoch: {best_epoch} with Val Macro F1: {best_val_f1:.4f}")

    # Save training history
    with history_json.open("w", encoding="utf-8") as f:
        json.dump(history, f, indent=2)

    with history_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(history[0].keys()))
        writer.writeheader()
        writer.writerows(history)

    # Save metadata
    metadata = {
        "checkpoint_name": checkpoint_name,
        "checkpoint_sha256": compute_file_sha256(checkpoint_path),
        "manifest_sha256": manifest_sha,
        "model_architecture": "mobilenet_v3_small",
        "num_classes": 2,
        "class_mapping": LABEL_MAP,
        "inverse_class_mapping": INV_LABEL_MAP,
        "hyperparameters": {
            "epochs": epochs,
            "best_epoch": best_epoch,
            "batch_size": batch_size,
            "learning_rate": learning_rate,
            "weight_decay": weight_decay,
            "dropout": dropout,
            "class_weights": class_weights.tolist() if class_weight_mode == "balanced" else [1.0, 1.0],
            "optimizer": "AdamW",
            "lr_schedule": "CosineAnnealingLR",
            "seed": seed,
            "patience": patience,
        },
        "dataset_summary": {
            "train_samples": len(train_dataset),
            "val_samples": len(val_dataset),
            "leaf_train": sum(1 for s in train_dataset.samples if s["label"] == 1),
            "non_leaf_train": sum(1 for s in train_dataset.samples if s["label"] == 0),
            "leaf_val": sum(1 for s in val_dataset.samples if s["label"] == 1),
            "non_leaf_val": sum(1 for s in val_dataset.samples if s["label"] == 0),
        },
        "best_val_metrics": {
            "loss": round(best_val_metrics["loss"], 4),
            "accuracy": round(best_val_metrics["accuracy"], 4),
            "macro_f1": round(best_val_metrics["macro_f1"], 4),
            "leaf_tpr": round(best_val_metrics["rates"]["leaf_tpr"], 4),
            "non_leaf_tnr": round(best_val_metrics["rates"]["non_leaf_tnr"], 4),
            "auroc": round(best_val_metrics["auroc"], 4),
            "confusion_matrix": best_val_metrics["confusion_matrix"],
        },
        "training_duration_s": round(total_training_duration, 2),
        "torch_version": torch.__version__,
    }

    with metadata_path.open("w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    # -------------------------------------------------------------
    # Held-Out Test Set Evaluation
    # -------------------------------------------------------------
    test_results = {}
    if evaluate_test:
        print("\n" + "=" * 65)
        print("HELD-OUT TEST SET EVALUATION (N=110: 90 Leaves, 20 Non-Leaves)")
        print("=" * 65)

        # Load best checkpoint
        ckpt_data = torch.load(checkpoint_path, map_location=device, weights_only=False)
        best_model = build_gatekeeper_model(num_classes=2, dropout=dropout).to(device)
        best_model.load_state_dict(ckpt_data["model_state_dict"])
        best_model.eval()

        test_dataset = GatekeeperDataset(manifest_path, split="test", transform=eval_transform)
        test_loader = DataLoader(test_dataset, batch_size=batch_size, shuffle=False, num_workers=0)

        test_res = evaluate_split(best_model, test_loader, criterion, device)

        # Measure latency
        dummy = torch.randn(1, 3, 224, 224).to(device)
        latencies = []
        for _ in range(50):
            t_start = time.perf_counter()
            with torch.no_grad():
                _ = best_model(dummy)
            latencies.append((time.perf_counter() - t_start) * 1000.0)
        mean_lat = float(np.mean(latencies[5:]))
        std_lat = float(np.std(latencies[5:]))
        ckpt_size_mb = checkpoint_path.stat().st_size / (1024 * 1024)

        # Per-category breakdown for negative test samples
        neg_cat_counts = {}
        neg_cat_correct = {}
        leaf_class_counts = {}
        leaf_class_correct = {}

        misclassifications = []
        for i, meta in enumerate(test_res["metadata"]):
            y_t = test_res["targets"][i]
            y_p = test_res["predictions"][i]
            p_leaf = test_res["probabilities"][i]
            sub = meta["sub_category"]

            if y_t == 0: # non_leaf
                neg_cat_counts[sub] = neg_cat_counts.get(sub, 0) + 1
                if y_p == 0:
                    neg_cat_correct[sub] = neg_cat_correct.get(sub, 0) + 1
            else: # leaf
                leaf_class_counts[sub] = leaf_class_counts.get(sub, 0) + 1
                if y_p == 1:
                    leaf_class_correct[sub] = leaf_class_correct.get(sub, 0) + 1

            if y_t != y_p:
                misclassifications.append({
                    "image_id": meta["image_id"],
                    "rel_path": meta["rel_path"],
                    "sub_category": sub,
                    "true_label": INV_LABEL_MAP[y_t],
                    "predicted_label": INV_LABEL_MAP[y_p],
                    "prob_leaf": round(float(p_leaf), 4),
                })

        print(f"Test Accuracy: {test_res['accuracy'] * 100:.2f}%")
        print(f"Test Macro F1: {test_res['macro_f1']:.4f} | AUROC: {test_res['auroc']:.4f}")
        print(f"Leaf TPR (Sensitivity): {test_res['rates']['leaf_tpr'] * 100:.2f}% (FRR: {test_res['rates']['leaf_frr'] * 100:.2f}%)")
        print(f"Non-Leaf TNR (Specificity): {test_res['rates']['non_leaf_tnr'] * 100:.2f}% (FAR: {test_res['rates']['non_leaf_far'] * 100:.2f}%)")
        print(f"Confusion Matrix: TN={test_res['confusion_matrix']['tn']}, FP={test_res['confusion_matrix']['fp']}, FN={test_res['confusion_matrix']['fn']}, TP={test_res['confusion_matrix']['tp']}")
        print(f"CPU Inference Latency: {mean_lat:.2f} ± {std_lat:.2f} ms | Checkpoint Size: {ckpt_size_mb:.2f} MiB")

        print("\nNegative Category Breakdown in Test:")
        for cat in sorted(neg_cat_counts):
            total = neg_cat_counts[cat]
            corr = neg_cat_correct.get(cat, 0)
            acc_cat = (corr / total) * 100.0 if total > 0 else 0.0
            print(f"  {cat:25}: {corr}/{total} correct ({acc_cat:.1f}%)")

        print("\nPositive Leaf Disease Class Breakdown in Test:")
        for cls in sorted(leaf_class_counts):
            total = leaf_class_counts[cls]
            corr = leaf_class_correct.get(cls, 0)
            acc_cls = (corr / total) * 100.0 if total > 0 else 0.0
            print(f"  {cls:30}: {corr}/{total} correct ({acc_cls:.1f}%)")

        print(f"\nMisclassified Test Samples: {len(misclassifications)}")
        for m in misclassifications:
            print(f"  {m['rel_path']} | True: {m['true_label']} -> Pred: {m['predicted_label']} (P(leaf)={m['prob_leaf']:.4f})")

        # -------------------------------------------------------------
        # Review Inspection of Mixed Scenes (review_heldout)
        # -------------------------------------------------------------
        print("\n" + "=" * 65)
        print("DIAGNOSTIC INSPECTION: MIXED SCENES (review_heldout, N=22)")
        print("(Segregated from training/tuning; diagnostic reference only)")
        print("=" * 65)
        mixed_dataset = GatekeeperDataset(manifest_path, split="review_heldout", transform=eval_transform)
        mixed_loader = DataLoader(mixed_dataset, batch_size=batch_size, shuffle=False, num_workers=0)
        mixed_res = evaluate_split(best_model, mixed_loader, criterion, device)

        mixed_preds = []
        for i, meta in enumerate(mixed_res["metadata"]):
            p_leaf = mixed_res["probabilities"][i]
            pred_lbl = mixed_res["predictions"][i]
            mixed_preds.append({
                "image_id": meta["image_id"],
                "rel_path": meta["rel_path"],
                "p_leaf": round(float(p_leaf), 4),
                "predicted": INV_LABEL_MAP[pred_lbl],
            })
            print(f"  {meta['rel_path'][:50]:50} -> {INV_LABEL_MAP[pred_lbl]:8} (P(leaf)={p_leaf:.4f})")

        mixed_leaf_count = sum(1 for m in mixed_preds if m["predicted"] == "leaf")
        print(f"\nMixed scenes predicted as leaf: {mixed_leaf_count}/22, as non_leaf: {22 - mixed_leaf_count}/22")

        test_report = {
            "checkpoint_name": checkpoint_name,
            "test_samples": len(test_dataset),
            "leaf_test_samples": 90,
            "non_leaf_test_samples": 20,
            "accuracy": round(test_res["accuracy"], 4),
            "macro_precision": round(test_res["macro_precision"], 4),
            "macro_recall": round(test_res["macro_recall"], 4),
            "macro_f1": round(test_res["macro_f1"], 4),
            "leaf_tpr": round(test_res["rates"]["leaf_tpr"], 4),
            "leaf_frr": round(test_res["rates"]["leaf_frr"], 4),
            "non_leaf_tnr": round(test_res["rates"]["non_leaf_tnr"], 4),
            "non_leaf_far": round(test_res["rates"]["non_leaf_far"], 4),
            "auroc": round(test_res["auroc"], 4),
            "confusion_matrix": test_res["confusion_matrix"],
            "inference_latency_ms": {
                "mean": round(mean_lat, 2),
                "std": round(std_lat, 2),
            },
            "checkpoint_size_mib": round(ckpt_size_mb, 2),
            "negative_category_breakdown": {
                cat: {
                    "total": neg_cat_counts[cat],
                    "correct": neg_cat_correct.get(cat, 0),
                    "accuracy": round((neg_cat_correct.get(cat, 0) / neg_cat_counts[cat]) * 100.0, 1),
                }
                for cat in neg_cat_counts
            },
            "positive_class_breakdown": {
                cls: {
                    "total": leaf_class_counts[cls],
                    "correct": leaf_class_correct.get(cls, 0),
                    "accuracy": round((leaf_class_correct.get(cls, 0) / leaf_class_counts[cls]) * 100.0, 1),
                }
                for cls in leaf_class_counts
            },
            "misclassifications": misclassifications,
            "mixed_scenes_inspection": {
                "total_mixed": len(mixed_dataset),
                "predicted_leaf": mixed_leaf_count,
                "predicted_non_leaf": len(mixed_dataset) - mixed_leaf_count,
                "predictions": mixed_preds,
            },
        }

        test_report_path = output_dir / f"{checkpoint_name.replace('.pth', '_test_evaluation.json')}"
        with test_report_path.open("w", encoding="utf-8") as f:
            json.dump(test_report, f, indent=2)

        test_results = test_report

    return {
        "status": "SUCCESS",
        "checkpoint": str(checkpoint_path),
        "best_epoch": best_epoch,
        "best_val_metrics": best_val_metrics,
        "training_duration_s": total_training_duration,
        "test_results": test_results,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train VertiFarm Binary Leaf Gatekeeper")
    parser.add_argument("--manifest", type=Path, default=MANIFEST_PATH, help="Path to gatekeeper manifest CSV")
    parser.add_argument("--output-dir", type=Path, default=MODELS_DIR, help="Directory to save model checkpoints")
    parser.add_argument("--checkpoint-name", type=str, default="mobilenet_v3_small_leaf_gatekeeper.pth", help="Checkpoint filename")
    parser.add_argument("--epochs", type=int, default=15, help="Number of training epochs")
    parser.add_argument("--batch-size", type=int, default=32, help="Batch size for training")
    parser.add_argument("--lr", type=float, default=5e-4, help="Learning rate for AdamW")
    parser.add_argument("--weight-decay", type=float, default=1e-2, help="Weight decay for regularization")
    parser.add_argument("--dropout", type=float, default=0.20, help="Dropout probability in classification head")
    parser.add_argument("--class-weights", type=str, default="balanced", choices=["balanced", "none"], help="Class weighting strategy")
    parser.add_argument("--patience", type=int, default=5, help="Early stopping patience (epochs)")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for reproducibility")
    parser.add_argument("--smoke-test", action="store_true", help="Run quick smoke test (1 epoch, 2 batches)")
    parser.add_argument("--no-test-eval", action="store_true", help="Skip held-out test set evaluation")
    args = parser.parse_args()

    train_gatekeeper(
        manifest_path=args.manifest,
        output_dir=args.output_dir,
        epochs=args.epochs,
        batch_size=args.batch_size,
        learning_rate=args.lr,
        weight_decay=args.weight_decay,
        dropout=args.dropout,
        class_weight_mode=args.class_weights,
        patience=args.patience,
        seed=args.seed,
        checkpoint_name=args.checkpoint_name,
        smoke_test=args.smoke_test,
        evaluate_test=not args.no_test_eval,
    )
