"""Report charts: ROC, precision-recall, confusion matrix and feature importance."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib
import pandas as pd

matplotlib.use("Agg")  # noqa: E402  (headless: must be set before pyplot)
import matplotlib.pyplot as plt  # noqa: E402
from sklearn.metrics import (  # noqa: E402
    ConfusionMatrixDisplay,
    PrecisionRecallDisplay,
    RocCurveDisplay,
)

STYLE: dict[Any, Any] = {"figure.dpi": 130, "axes.grid": True, "grid.alpha": 0.25, "axes.spines.top": False,
                         "axes.spines.right": False, "font.size": 9}


def _save(fig, path: Path) -> Path:
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)
    return path


def _curves(fitted: dict, X_test, y_test, path: Path) -> Path:
    fig, (roc, precision) = plt.subplots(1, 2, figsize=(9, 3.6))
    for name, pipe in fitted.items():
        RocCurveDisplay.from_estimator(pipe, X_test, y_test, ax=roc, name=name)
        PrecisionRecallDisplay.from_estimator(pipe, X_test, y_test, ax=precision, name=name)
    roc.set_title("ROC curve")
    precision.set_title("Precision-recall")
    roc.plot([0, 1], [0, 1], "--", lw=0.8, color="grey")
    for ax in (roc, precision):
        ax.legend(fontsize=7)
    return _save(fig, path)


def _confusion(name: str, pipe, X_test, y_test, path: Path) -> Path:
    fig, ax = plt.subplots(figsize=(5, 3.6))
    ConfusionMatrixDisplay.from_estimator(pipe, X_test, y_test, ax=ax, colorbar=False,
                                          display_labels=["stayed", "churned"])
    ax.grid(False)
    ax.set_title(f"Confusion matrix: {name}")
    return _save(fig, path)


def _importances(values: pd.Series, path: Path) -> Path:
    fig, ax = plt.subplots(figsize=(6, 3.8))
    values.sort_values().plot.barh(ax=ax, color="#2563eb")
    ax.set_title("Most important features")
    ax.set_xlabel("importance")
    return _save(fig, path)


def save_report_charts(
    fitted: dict, best: str, X_test, y_test, importances: pd.Series, out_dir: str | Path
) -> list[Path]:
    """Curves for every model, and the confusion matrix and importances of the best one."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    with plt.rc_context(STYLE):
        return [
            _curves(fitted, X_test, y_test, out / "curves.png"),
            _confusion(best, fitted[best], X_test, y_test, out / "confusion-matrix.png"),
            _importances(importances, out / "feature-importance.png"),
        ]
