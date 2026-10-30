#!/usr/bin/env python3
"""
scripts/train_crop_identifier.py

VertiFarm Stage 2 Crop Identification & Open-Set Foliage Classifier (Phase 6).
Trains a lightweight 3-class classifier (MobileNetV3-Small) to discriminate between:
  0: coriander foliage
  1: fenugreek foliage
  2: unsupported plant foliage / negative domain classes

Features:
- Deterministic initialization & reproducible seed (default: 42).
- Automatic hardware acceleration (CUDA, Apple Silicon MPS, or CPU).
- Pretrained weights initialization (MobileNet_V3_Small_Weights.DEFAULT).
- Class mapping: coriander -> 0, fenugreek -> 1, unsupported -> 2.
- Balanced class weighting accounting for training sample distribution.
- Train-only non-destructive data augmentations; deterministic eval transforms.
- Metrics tracking: Loss, Accuracy, Per-class Precision/Recall/F1, Macro F1, Confusion Matrix.
- Early stopping on validation Macro F1 score with checkpoint preservation.
- Full test evaluation option on held-out test split with per-category breakdowns.
- Saves model checkpoint and comprehensive metadata JSON.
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
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "dataset_negative" / "dataset_gatekeeper_manifest.csv"
MODELS_DIR = ROOT / "models"

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]

CROP_LABEL_MAP = {"coriander": 0, "fenugreek": 1, "unsupported": 2}
INV_CROP_LABEL_MAP = {0: "coriander", 1: "fenugreek", 2: "unsupported"}


def compute_file_sha256(filepath: Path) -> str:
    """Compute hex sha256 of any file."""
    h = hashlib.sha256()
    with filepath.open("rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def get_crop_label(sub_category: str) -> Tuple[int, str]:
    """Map sub_category to 3-class crop label."""
    if sub_category.startswith("coriander_"):
        return 0, "coriander"
    elif sub_category.startswith("fenugreek_"):
        return 1, "fenugreek"
    else:
        return 2, "unsupported"


class CropDataset(Dataset):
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
                    sub_cat = row.get("sub_category", "")
                    lbl_idx, crop_name = get_crop_label(sub_cat)
                    rel_p = row["relative_path"]
                    full_p = ROOT / rel_p
                    self.samples.append({
                        "path": str(full_p),
                        "rel_path": rel_p,
                        "label": lbl_idx,
                        "crop_name": crop_name,
                        "sub_category": sub_cat,
                        "group_id": row.get("source_group_id", "unknown"),
                        "image_id": row.get("image_id", full_p.stem),
                    })

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, int, Dict[str, str]]:
        item = self.samples[idx]
        with Image.open(item["path"]) as img:
            rgb = img.convert("RGB")
        tensor = self.transform(rgb) if self.transform else transforms.ToTensor()(rgb)
        return tensor, item["label"], item


def get_transforms() -> Tuple[transforms.Compose, transforms.Compose]:
    """Data transformations for training and evaluation."""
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


def build_crop_model(dropout: float = 0.20) -> nn.Module:
    """Instantiate MobileNetV3-Small with 3-class classification head."""
    model = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.DEFAULT)
    in_features = model.classifier[3].in_features
    model.classifier[2] = nn.Dropout(p=dropout, inplace=True)
    model.classifier[3] = nn.Linear(in_features, 3)
    return model


def train_crop_identifier(args: argparse.Namespace) -> None:
    """Train the Stage 2 MobileNetV3-Small Crop Identifier."""
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    # Device selection
    if torch.cuda.is_available():
        device = torch.device("cuda")
    elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        device = torch.device("mps")
    else:
        device = torch.device("cpu")
    print(f"[Device] Using {device} for training.")

    train_tf, eval_tf = get_transforms()
    train_ds = CropDataset(MANIFEST_PATH, "train", transform=train_tf)
    val_ds = CropDataset(MANIFEST_PATH, "val", transform=eval_tf)

    train_loader = DataLoader(
        train_ds, batch_size=args.batch_size, shuffle=True, drop_last=False
    )
    val_loader = DataLoader(
        val_ds, batch_size=args.batch_size, shuffle=False
    )

    # Class balance weights
    counts = [sum(1 for s in train_ds.samples if s["label"] == c) for c in range(3)]
    total_train = len(train_ds)
    weights = [total_train / (3.0 * c) for c in counts]
    class_weights = torch.tensor(weights, dtype=torch.float, device=device)
    print(f"[Dataset] Train sample counts: {counts} (Total: {total_train})")
    print(f"[Dataset] Balanced class weights: {[round(w, 4) for w in weights]}")

    model = build_crop_model(dropout=args.dropout).to(device)
    criterion = nn.CrossEntropyLoss(weight=class_weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs, eta_min=1e-6)

    best_val_f1 = -1.0
    best_epoch = 0
    best_state = None
    epochs_no_improve = 0
    history = []
    t_start = time.time()

    print(f"\n[Training] Starting {args.epochs} epochs (Early stopping patience: {args.patience})...")
    for epoch in range(1, args.epochs + 1):
        t_ep = time.time()
        model.train()
        running_loss = 0.0
        y_train_true, y_train_pred = [], []

        for x, y, _ in train_loader:
            x, y = x.to(device), y.to(device)
            optimizer.zero_grad()
            logits = model(x)
            loss = criterion(logits, y)
            loss.backward()
            optimizer.step()
            running_loss += loss.item() * len(y)
            preds = torch.argmax(logits, dim=1).cpu().numpy()
            y_train_pred.extend(preds)
            y_train_true.extend(y.cpu().numpy())

        scheduler.step()
        train_loss = running_loss / total_train
        train_acc = accuracy_score(y_train_true, y_train_pred)
        train_f1 = f1_score(y_train_true, y_train_pred, average="macro")

        # Validation
        model.eval()
        val_loss = 0.0
        y_val_true, y_val_pred = [], []
        with torch.no_grad():
            for x, y, _ in val_loader:
                x, y = x.to(device), y.to(device)
                logits = model(x)
                loss = criterion(logits, y)
                val_loss += loss.item() * len(y)
                preds = torch.argmax(logits, dim=1).cpu().numpy()
                y_val_pred.extend(preds)
                y_val_true.extend(y.cpu().numpy())

        val_loss /= len(val_ds)
        val_acc = accuracy_score(y_val_true, y_val_pred)
        val_macro_f1 = f1_score(y_val_true, y_val_pred, average="macro")
        ep_duration = time.time() - t_ep

        history.append({
            "epoch": epoch,
            "train_loss": round(train_loss, 4),
            "train_acc": round(train_acc, 4),
            "train_macro_f1": round(train_f1, 4),
            "val_loss": round(val_loss, 4),
            "val_acc": round(val_acc, 4),
            "val_macro_f1": round(val_macro_f1, 4),
            "duration_s": round(ep_duration, 2),
        })

        improved = val_macro_f1 > best_val_f1
        marker = " *" if improved else ""
        print(
            f"Epoch {epoch:2d}/{args.epochs:2d} | "
            f"Train Loss: {train_loss:.4f} Acc: {train_acc:.4f} F1: {train_f1:.4f} | "
            f"Val Loss: {val_loss:.4f} Acc: {val_acc:.4f} F1: {val_macro_f1:.4f} "
            f"({ep_duration:.1f}s){marker}"
        )

        if improved:
            best_val_f1 = val_macro_f1
            best_epoch = epoch
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            epochs_no_improve = 0
        else:
            epochs_no_improve += 1
            if epochs_no_improve >= args.patience:
                print(f"[Early Stopping] Triggered after {epochs_no_improve} epochs without improvement.")
                break

    total_training_duration = time.time() - t_start
    print(f"\n[Completed] Best Validation Epoch: {best_epoch} with Macro F1: {best_val_f1:.4f}")

    # Save checkpoint
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = out_dir / args.checkpoint_name
    torch.save({
        "epoch": best_epoch,
        "model_state_dict": best_state,
        "best_val_macro_f1": best_val_f1,
        "crop_mapping": CROP_LABEL_MAP,
        "inverse_crop_mapping": INV_CROP_LABEL_MAP,
        "model_architecture": "mobilenet_v3_small",
        "num_classes": 3,
        "seed": args.seed,
    }, ckpt_path)
    print(f"[Checkpoint] Saved checkpoint to {ckpt_path}")

    # Re-evaluate best model on val
    model.load_state_dict(best_state)
    model.eval()

    y_val_true, y_val_pred, y_val_probs = [], [], []
    with torch.no_grad():
        for x, y, _ in val_loader:
            x = x.to(device)
            logits = model(x)
            probs = torch.softmax(logits, dim=1).cpu().numpy()
            y_val_probs.extend(probs)
            y_val_pred.extend(np.argmax(probs, axis=1))
            y_val_true.extend(y.numpy())

    val_cm = confusion_matrix(y_val_true, y_val_pred).tolist()
    val_report = classification_report(
        y_val_true, y_val_pred, target_names=["coriander", "fenugreek", "unsupported"], output_dict=True
    )

    # Save metadata JSON
    meta_path = out_dir / f"{Path(args.checkpoint_name).stem}_metadata.json"
    metadata = {
        "checkpoint_name": args.checkpoint_name,
        "checkpoint_sha256": compute_file_sha256(ckpt_path),
        "manifest_sha256": compute_file_sha256(MANIFEST_PATH),
        "model_architecture": "mobilenet_v3_small",
        "num_classes": 3,
        "class_mapping": CROP_LABEL_MAP,
        "inverse_class_mapping": {str(k): v for k, v in INV_CROP_LABEL_MAP.items()},
        "hyperparameters": {
            "epochs": args.epochs,
            "best_epoch": best_epoch,
            "batch_size": args.batch_size,
            "learning_rate": args.lr,
            "weight_decay": args.weight_decay,
            "dropout": args.dropout,
            "class_weights": [float(w) for w in weights],
            "optimizer": "AdamW",
            "lr_schedule": "CosineAnnealingLR",
            "seed": args.seed,
            "patience": args.patience,
        },
        "dataset_summary": {
            "train_samples": total_train,
            "val_samples": len(val_ds),
            "train_counts_by_crop": {
                "coriander": counts[0],
                "fenugreek": counts[1],
                "unsupported": counts[2],
            },
            "val_counts_by_crop": {
                "coriander": sum(1 for s in val_ds.samples if s["label"] == 0),
                "fenugreek": sum(1 for s in val_ds.samples if s["label"] == 1),
                "unsupported": sum(1 for s in val_ds.samples if s["label"] == 2),
            },
        },
        "best_val_metrics": {
            "accuracy": float(val_report["accuracy"]),
            "macro_f1": float(val_report["macro avg"]["f1-score"]),
            "coriander": {
                "precision": float(val_report["coriander"]["precision"]),
                "recall": float(val_report["coriander"]["recall"]),
                "f1": float(val_report["coriander"]["f1-score"]),
                "support": int(val_report["coriander"]["support"]),
            },
            "fenugreek": {
                "precision": float(val_report["fenugreek"]["precision"]),
                "recall": float(val_report["fenugreek"]["recall"]),
                "f1": float(val_report["fenugreek"]["f1-score"]),
                "support": int(val_report["fenugreek"]["support"]),
            },
            "unsupported": {
                "precision": float(val_report["unsupported"]["precision"]),
                "recall": float(val_report["unsupported"]["recall"]),
                "f1": float(val_report["unsupported"]["f1-score"]),
                "support": int(val_report["unsupported"]["support"]),
            },
            "confusion_matrix": val_cm,
        },
        "training_duration_s": round(total_training_duration, 2),
        "torch_version": torch.__version__,
    }

    with meta_path.open("w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)
    print(f"[Metadata] Saved metadata to {meta_path}")

    # Optional test evaluation
    if args.eval_test:
        evaluate_test_split(model, eval_tf, device, out_dir, args.checkpoint_name)


def evaluate_test_split(
    model: nn.Module,
    transform: transforms.Compose,
    device: torch.device,
    out_dir: Path,
    checkpoint_name: str,
) -> None:
    """Evaluate held-out test split."""
    print("\n[Evaluation] Evaluating held-out test split...")
    test_ds = CropDataset(MANIFEST_PATH, "test", transform=transform)
    test_loader = DataLoader(test_ds, batch_size=32, shuffle=False)

    y_test_true, y_test_pred, y_test_probs = [], [], []
    test_meta = []
    with torch.no_grad():
        for x, y, meta in test_loader:
            x = x.to(device)
            logits = model(x)
            probs = torch.softmax(logits, dim=1).cpu().numpy()
            y_test_probs.extend(probs)
            y_test_pred.extend(np.argmax(probs, axis=1))
            y_test_true.extend(y.numpy())
            for i in range(len(y)):
                test_meta.append({k: meta[k][i] for k in meta})

    test_cm = confusion_matrix(y_test_true, y_test_pred).tolist()
    test_report = classification_report(
        y_test_true, y_test_pred, target_names=["coriander", "fenugreek", "unsupported"], output_dict=True
    )

    # Sub-category breakdown
    subcat_stats = {}
    for i, m in enumerate(test_meta):
        sc = m["sub_category"]
        if sc not in subcat_stats:
            subcat_stats[sc] = {"total": 0, "correct": 0, "predictions": {}}
        subcat_stats[sc]["total"] += 1
        p_crop = INV_CROP_LABEL_MAP[y_test_pred[i]]
        subcat_stats[sc]["predictions"][p_crop] = subcat_stats[sc]["predictions"].get(p_crop, 0) + 1
        if y_test_pred[i] == y_test_true[i]:
            subcat_stats[sc]["correct"] += 1

    test_eval_data = {
        "checkpoint_name": checkpoint_name,
        "test_samples": len(test_ds),
        "overall_accuracy": float(test_report["accuracy"]),
        "macro_f1": float(test_report["macro avg"]["f1-score"]),
        "class_metrics": {
            "coriander": {
                "precision": float(test_report["coriander"]["precision"]),
                "recall": float(test_report["coriander"]["recall"]),
                "f1": float(test_report["coriander"]["f1-score"]),
                "support": int(test_report["coriander"]["support"]),
            },
            "fenugreek": {
                "precision": float(test_report["fenugreek"]["precision"]),
                "recall": float(test_report["fenugreek"]["recall"]),
                "f1": float(test_report["fenugreek"]["f1-score"]),
                "support": int(test_report["fenugreek"]["support"]),
            },
            "unsupported": {
                "precision": float(test_report["unsupported"]["precision"]),
                "recall": float(test_report["unsupported"]["recall"]),
                "f1": float(test_report["unsupported"]["f1-score"]),
                "support": int(test_report["unsupported"]["support"]),
            },
        },
        "confusion_matrix": test_cm,
        "sub_category_breakdown": subcat_stats,
    }

    eval_out_path = out_dir / f"{Path(checkpoint_name).stem}_test_evaluation.json"
    with eval_out_path.open("w", encoding="utf-8") as f:
        json.dump(test_eval_data, f, indent=2)
    print(f"[Test Evaluation] Results written to {eval_out_path}")
    print(f"[Test Accuracy] {test_report['accuracy']:.4f} | Macro F1: {test_report['macro avg']['f1-score']:.4f}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train Stage 2 Crop Identifier.")
    parser.add_argument("--epochs", type=int, default=15, help="Maximum training epochs.")
    parser.add_argument("--batch-size", type=int, default=32, help="DataLoader batch size.")
    parser.add_argument("--lr", type=float, default=5e-4, help="Learning rate.")
    parser.add_argument("--weight-decay", type=float, default=1e-2, help="Weight decay for AdamW.")
    parser.add_argument("--dropout", type=float, default=0.20, help="Classifier dropout probability.")
    parser.add_argument("--patience", type=int, default=5, help="Early stopping patience.")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for reproducibility.")
    parser.add_argument("--output-dir", type=str, default=str(MODELS_DIR), help="Output models directory.")
    parser.add_argument(
        "--checkpoint-name",
        type=str,
        default="mobilenet_v3_small_crop_identifier.pth",
        help="Name of output checkpoint file.",
    )
    parser.add_argument("--eval-test", action="store_true", help="Evaluate held-out test split upon completion.")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    train_crop_identifier(args)
