"""churn: train models, score customers and inspect the data."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

import pandas as pd

from .data import make_dataset, read_customers
from .features import TARGET
from .model import load_model, predict_frame, save_model, top_features, train_all

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATA = ROOT / "data" / "customers.csv"
DEFAULT_MODEL = ROOT / "models" / "churn-model.joblib"
HEADER = (f"{'model':<22} {'accuracy':>8} {'precision':>9} {'recall':>7} {'f1':>6} "
          f"{'roc_auc':>7} {'pr_auc':>7} {'brier':>6} {'cv_auc':>6}")


def _load(path: Path) -> pd.DataFrame:
    if not path.exists():
        print(f"{path} not found. Run `churn generate` first.", file=sys.stderr)
        raise SystemExit(2)
    return read_customers(path)


def generate(args: argparse.Namespace) -> int:
    df = make_dataset(args.n, args.seed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(args.output, index=False)
    print(f"wrote {len(df):,} rows to {args.output} ({df[TARGET].mean():.1%} churned)")
    return 0


def summary(args: argparse.Namespace) -> int:
    df = _load(args.data)
    percent = "{:.1%}".format
    print(f"{len(df):,} customers, churn rate {df[TARGET].mean():.1%}")
    print(f"missing values: {int(df.isna().sum().sum())}")
    print("\nchurn rate by contract:")
    by_contract = df.groupby("contract")[TARGET].agg(churn_rate="mean", count="count")
    print(by_contract.sort_values("churn_rate", ascending=False).to_string(float_format=percent))
    print("\nchurn rate by tenure bucket:")
    buckets = pd.cut(df.tenure_months, [-1, 6, 12, 24, 48, 1000], labels=["0-6m", "6-12m", "1-2y", "2-4y", "4y+"])
    print(df.groupby(buckets, observed=True)[TARGET].mean().to_string(float_format=percent))
    return 0


def train(args: argparse.Namespace) -> int:
    scores, fitted, (_, X_test, _, y_test) = train_all(_load(args.data), cv=args.cv)
    print(HEADER)
    print("-" * len(HEADER))
    for score in scores:
        print(score.row())
    best = max((s for s in scores if "baseline" not in s.name), key=lambda s: s.pr_auc).name
    importances = top_features(fitted[best])
    print(f"\nbest by PR-AUC: {best}")
    print("\ntop features:")
    print(importances.to_string(float_format="{:.3f}".format))
    save_model(fitted[best], args.model)
    print(f"\nsaved {args.model}")
    if args.charts:
        from .plots import (
            save_report_charts,  # matplotlib is slow to load, so only when it's needed
        )

        for chart in save_report_charts(fitted, best, X_test, y_test, importances, args.charts):
            print(f"chart: {chart}")
    return 0


def predict(args: argparse.Namespace) -> int:
    df = _load(args.csv)
    if not args.model.exists():
        print(f"{args.model} not found. Run `churn train` first.", file=sys.stderr)
        return 2
    out = predict_frame(load_model(args.model), df, args.threshold)
    if args.output:
        out.to_csv(args.output, index=False)
        print(f"wrote {len(out):,} predictions to {args.output}")
    print(f"\n{args.top} highest-risk customers:")
    print(out.sort_values("churn_probability", ascending=False).head(args.top).to_string(index=False))
    print(f"\n{int(out.predicted_churn.sum()):,} of {len(out):,} flagged at threshold {args.threshold}")
    return 0


def _parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="churn", description=__doc__)
    sub = ap.add_subparsers(required=True)

    g = sub.add_parser("generate", help="write a synthetic customer dataset")
    g.add_argument("-n", type=int, default=7000)
    g.add_argument("--seed", type=int, default=42)
    g.add_argument("-o", "--output", type=Path, default=DEFAULT_DATA)
    g.set_defaults(run=generate)

    t = sub.add_parser("train", help="train and compare models, save the best")
    t.add_argument("-d", "--data", type=Path, default=DEFAULT_DATA)
    t.add_argument("-o", "--model", type=Path, default=DEFAULT_MODEL)
    t.add_argument("--cv", type=int, default=0, help="also run k-fold cross-validation")
    t.add_argument("--charts", type=Path, default=None, help="write report charts to this folder")
    t.set_defaults(run=train)

    p = sub.add_parser("predict", help="score customers from a CSV")
    p.add_argument("csv", type=Path)
    p.add_argument("-m", "--model", type=Path, default=DEFAULT_MODEL)
    p.add_argument("-o", "--output", type=Path, default=None)
    p.add_argument("--threshold", type=float, default=0.5)
    p.add_argument("--top", type=int, default=10, help="print the N riskiest customers")
    p.set_defaults(run=predict)

    s = sub.add_parser("summary", help="describe the dataset")
    s.add_argument("-d", "--data", type=Path, default=DEFAULT_DATA)
    s.set_defaults(run=summary)
    return ap


def main(argv: list[str] | None = None) -> int:
    """Entry point. Piping into `head`, which closes the pipe early, ends quietly instead of
    printing a BrokenPipeError."""
    args = _parser().parse_args(argv)
    try:
        return args.run(args)
    except BrokenPipeError:
        # The reader went away. Point stdout at the void so the interpreter's
        # own flush on exit does not raise the same error again.
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        return 0
    except KeyboardInterrupt:
        print(file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
