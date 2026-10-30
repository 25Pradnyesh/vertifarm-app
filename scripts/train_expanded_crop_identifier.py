#!/usr/bin/env python3
"""
scripts/train_expanded_crop_identifier.py

Phase 7: Expanded Crop Identifier & Open-Set Foliage Training Script.
Trains MobileNetV3-Small on the expanded dataset (564 training images, 62 non-target foliage),
evaluates on validation set (N=110), and tests on both the original test set (N=110)
and the new independent held-out expanded test set (N=18).

Saves experimental checkpoint to models/experiments/mobilenet_v3_small_crop_identifier_expanded.pth.
"""

import argparse
from collections import Counter, defaultdict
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
MANIFEST_PATH = ROOT / "dataset_negative" / "dataset_expanded_manifest.csv"
OUTPUT_DIR = ROOT / "models" / "experiments"

IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]

CROP_LABEL_MAP = {"coriander": 0, "fenugreek": 1, "unsupported": 2}
INV_CROP_LABEL_MAP = {0: "coriander", 1: "fenugreek", 2: "unsupported"}


def compute_file_sha256(filepath: Path) -> str:
    h = hashlib.sha256()
    with filepath.open("rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def get_crop_label(sub_category: str) -> Tuple[int, str]:
    if sub_category.startswith("coriander_"):
        return 0, "coriander"
    elif sub_category.startswith("fenugreek_"):
        return 1, "fenugreek"
    else:
        return 2, "unsupported"


class ExpandedCropDataset(Dataset):
    def __init__(
        self,
        manifest_path: Path,
        splits: List[str],
        transform: Optional[transforms.Compose] = None,
    ):
        self.manifest_path = manifest_path
        self.splits = set(splits)
        self.transform = transform
        self.samples = []

        with manifest_path.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                if row["split"] in self.splits:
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
                        "species_detail": row.get("species_detail", sub_cat),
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


def build_model(dropout: float = 0.20) -> nn.Module:
    model = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.DEFAULT)
    in_features = model.classifier[3].in_features
    model.classifier[2] = nn.Dropout(p=dropout, inplace=True)
    model.classifier[3] = nn.Linear(in_features, 3)
    return model


def train_expanded_crop_identifier(args: argparse.Namespace) -> None:
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    device = torch.device("cpu")
    print(f"[Device] Using {device} for training.")

    train_tf, eval_tf = get_transforms()
    train_ds = ExpandedCropDataset(MANIFEST_PATH, ["train"], transform=train_tf)
    val_ds = ExpandedCropDataset(MANIFEST_PATH, ["val"], transform=eval_tf)

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, drop_last=False)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False)

    counts = [sum(1 for s in train_ds.samples if s["label"] == c) for c in range(3)]
    total_train = len(train_ds)
    weights = [total_train / (3.0 * c) for c in counts]
    class_weights = torch.tensor(weights, dtype=torch.float, device=device)
    print(f"[Dataset] Train sample counts: {counts} (Total: {total_train})")
    print(f"[Dataset] Balanced class weights: {[round(w, 4) for w in weights]}")

    model = build_model(dropout=args.dropout).to(device)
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

    total_duration = time.time() - t_start
    print(f"\n[Completed] Best Validation Epoch: {best_epoch} with Macro F1: {best_val_f1:.4f}")

    # Save experimental checkpoint
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    ckpt_path = OUTPUT_DIR / args.checkpoint_name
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
    print(f"[Checkpoint] Saved experimental checkpoint to {ckpt_path}")

    # Load best state for evaluation
    model.load_state_dict(best_state)
    model.eval()

    # Save metadata
    meta_path = OUTPUT_DIR / f"{Path(args.checkpoint_name).stem}_metadata.json"
    metadata = {
        "checkpoint_name": args.checkpoint_name,
        "checkpoint_sha256": compute_file_sha256(ckpt_path),
        "manifest_sha256": compute_file_sha256(MANIFEST_PATH),
        "model_architecture": "mobilenet_v3_small",
        "num_classes": 3,
        "class_mapping": CROP_LABEL_MAP,
        "hyperparameters": {
            "epochs": args.epochs,
            "best_epoch": best_epoch,
            "batch_size": args.batch_size,
            "learning_rate": args.lr,
            "weight_decay": args.weight_decay,
            "dropout": args.dropout,
            "class_weights": [float(w) for w in weights],
            "seed": args.seed,
        },
        "dataset_summary": {
            "train_samples": total_train,
            "val_samples": len(val_ds),
            "train_counts_by_crop": {
                "coriander": counts[0],
                "fenugreek": counts[1],
                "unsupported": counts[2],
            },
        },
        "best_val_macro_f1": best_val_f1,
        "training_duration_s": round(total_duration, 2),
    }
    with meta_path.open("w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    # Evaluate on partitions
    eval_json_path = OUTPUT_DIR / f"{Path(args.checkpoint_name).stem}_test_evaluation.json"
    evaluate_all(model, eval_tf, device, eval_json_path)


def evaluate_all(
    model: nn.Module,
    eval_tf: transforms.Compose,
    device: torch.device,
    output_eval_json: Optional[Path] = None,
) -> Dict:
    res_orig = eval_partition(model, eval_tf, device, ["test"], "Original Test Split (N=110)")
    res_exp = eval_partition(model, eval_tf, device, ["test_expanded"], "New Expanded Test Split (N=18)")
    res_comb = eval_partition(model, eval_tf, device, ["test", "test_expanded"], "Combined Test Splits (N=128)")

    results = {
        "original_test_split": res_orig,
        "expanded_test_split": res_exp,
        "combined_test_split": res_comb,
    }
    if output_eval_json:
        with output_eval_json.open("w", encoding="utf-8") as f:
            json.dump(results, f, indent=2)
        print(f"\n[Evaluation] Saved evaluation metrics to {output_eval_json}")
    return results


def eval_partition(
    model: nn.Module,
    transform: transforms.Compose,
    device: torch.device,
    splits: List[str],
    partition_name: str,
) -> Dict:
    print(f"\n=================== EVALUATION: {partition_name.upper()} ===================")
    ds = ExpandedCropDataset(MANIFEST_PATH, splits, transform=transform)
    loader = DataLoader(ds, batch_size=32, shuffle=False)

    y_true, y_pred, y_probs = [], [], []
    meta_list = []
    with torch.no_grad():
        for x, y, meta in loader:
            x = x.to(device)
            logits = model(x)
            probs = torch.softmax(logits, dim=1).cpu().numpy()
            y_probs.extend(probs)
            y_pred.extend(np.argmax(probs, axis=1))
            y_true.extend(y.numpy())
            for i in range(len(y)):
                meta_list.append({k: meta[k][i] for k in meta})

    cm = confusion_matrix(y_true, y_pred)
    report = classification_report(
        y_true, y_pred, target_names=["coriander", "fenugreek", "unsupported"], digits=4
    )
    acc = accuracy_score(y_true, y_pred)
    f1 = f1_score(y_true, y_pred, average="macro")

    print(f"Overall Accuracy: {acc:.4f} | Macro F1: {f1:.4f}")
    print("Classification Report:")
    print(report)
    print("Confusion Matrix:")
    print(cm)

    # Breakdown by species_detail
    sub_stats = defaultdict(lambda: {"total": 0, "correct": 0, "preds": Counter()})
    for i, m in enumerate(meta_list):
        sp = m["species_detail"]
        sub_stats[sp]["total"] += 1
        pred_c = INV_CROP_LABEL_MAP[y_pred[i]]
        sub_stats[sp]["preds"][pred_c] += 1
        if y_pred[i] == y_true[i]:
            sub_stats[sp]["correct"] += 1

    print("\nBreakdown by Species Detail:")
    species_breakdown = {}
    for sp, s in sorted(sub_stats.items()):
        pct = (s["correct"] / s["total"]) * 100
        print(f"  {sp:25} ({s['total']:2d} samples): {s['correct']:2d} correct ({pct:5.1f}%) | Preds: {dict(s['preds'])}")
        species_breakdown[sp] = {
            "total": s["total"],
            "correct": s["correct"],
            "accuracy": round(pct, 2),
            "predictions": dict(s["preds"]),
        }

    return {
        "accuracy": acc,
        "macro_f1": f1,
        "confusion_matrix": cm.tolist(),
        "species_breakdown": species_breakdown,
    }


def parse_args():
    parser = argparse.ArgumentParser(description="Train Expanded Crop Identifier.")
    parser.add_argument("--epochs", type=int, default=15)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=5e-4)
    parser.add_argument("--weight-decay", type=float, default=1e-2)
    parser.add_argument("--dropout", type=float, default=0.20)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--checkpoint-name",
        type=str,
        default="mobilenet_v3_small_crop_identifier_expanded.pth",
    )
    parser.add_argument(
        "--eval-only",
        action="store_true",
        help="Run evaluation only on existing checkpoint.",
    )
    parser.add_argument(
        "--checkpoint-path",
        type=str,
        default="",
        help="Path to checkpoint file for evaluation.",
    )
    parser.add_argument(
        "--save-eval-json",
        type=str,
        default="",
        help="Path to save evaluation JSON results.",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    if args.eval_only:
        ckpt_path = Path(args.checkpoint_path) if args.checkpoint_path else OUTPUT_DIR / args.checkpoint_name
        if not ckpt_path.exists():
            print(f"Error: checkpoint {ckpt_path} does not exist.")
            sys.exit(1)
        device = torch.device("cpu")
        print(f"[Device] Using {device} for evaluation.")
        print(f"[Model] Loading checkpoint from {ckpt_path}...")
        _, eval_tf = get_transforms()
        model = build_model(dropout=args.dropout)
        ckpt = torch.load(ckpt_path, map_location=device, weights_only=False)
        if isinstance(ckpt, dict) and "model_state_dict" in ckpt:
            model.load_state_dict(ckpt["model_state_dict"])
        else:
            model.load_state_dict(ckpt)
        model.to(device)
        model.eval()
        save_path = (
            Path(args.save_eval_json)
            if args.save_eval_json
            else OUTPUT_DIR / f"{ckpt_path.stem}_test_evaluation.json"
        )
        evaluate_all(model, eval_tf, device, save_path)
    else:
        train_expanded_crop_identifier(args)

