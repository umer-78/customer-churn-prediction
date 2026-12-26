"""Give the web demo the trained models and the customers they never saw.

    python tools/export_demo.py

Trains exactly as `churn train` does, then writes docs/data/model.json (the preprocessing, the
logistic regression and the boosted trees), docs/data/customers.json (the 1,400 held-out customers)
and tests/web/expected.json, which the browser's probabilities and scores are compared with.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from churn.data import read_customers
from churn.features import BOOLEAN, CATEGORICAL, NUMERIC
from churn.model import make_pipeline, train_all

ROOT = Path(__file__).resolve().parents[1]


def dump(path: Path, value: object, **kwargs) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, **kwargs) + "\n", encoding="utf-8")


def recipe(pipeline) -> dict:
    """Every number the preprocessing step learned."""
    prep = pipeline.named_steps["prep"]
    numeric, categorical = prep.named_transformers_["num"], prep.named_transformers_["cat"]
    impute, scale, encode = numeric["impute"], numeric["scale"], categorical["encode"]
    return {
        "numeric": [{"name": n, "median": m, "mean": a, "scale": s} for n, m, a, s in
                    zip(NUMERIC, impute.statistics_.tolist(), scale.mean_.tolist(), scale.scale_.tolist(), strict=True)],
        "categorical": [{"name": n, "usual": u, "values": list(v)} for n, u, v in
                        zip(CATEGORICAL, categorical["impute"].statistics_, encode.categories_, strict=True)],
        "boolean": BOOLEAN,
    }


def trees(model) -> dict:
    grown = [stage[0].tree_ for stage in model.estimators_]
    prior = float(model.init_.class_prior_[1])
    return {"start": float(np.log(prior / (1 - prior))), "rate": model.learning_rate, "trees": [
        [t.feature.tolist(), [round(float(v), 9) for v in t.threshold], t.children_left.tolist(),
         t.children_right.tolist(), [float(v) for v in t.value[:, 0, 0]]] for t in grown]}


def main() -> None:
    raw = read_customers(ROOT / "data" / "customers.csv")
    scores, fitted, (x_train, x_test, y_train, y_test) = train_all(raw)
    logistic, boosting = fitted["logistic regression"], fitted["gradient boosting"]
    linear = logistic.named_steps["model"]
    dump(ROOT / "docs" / "data" / "model.json", {
        **recipe(logistic), "average": logistic.named_steps["prep"].transform(x_train).mean(axis=0).tolist(),
        "logistic": {"weights": linear.coef_[0].tolist(), "start": float(linear.intercept_[0])},
        "boosting": trees(boosting.named_steps["model"]),
    }, separators=(",", ":"))

    held = raw.loc[x_test.index]
    chance = {name: pipe.predict_proba(x_test)[:, 1] for name, pipe in fitted.items()}
    columns = {c: [None if pd.isna(v) else v for v in held[c].tolist()] for c in held.columns}
    dump(ROOT / "docs" / "data" / "customers.json",
         {**columns, "forest": [round(float(p), 6) for p in chance["random forest"]]}, separators=(",", ":"))

    # The package stops the solver early, which is plenty for ranking. The browser runs it to the end,
    # so its own training is compared with a fit that was also left to finish.
    finished = make_pipeline(LogisticRegression(max_iter=100_000, class_weight="balanced", tol=1e-12))
    finished.fit(x_train, y_train)

    dump(ROOT / "tests" / "web" / "expected.json", {
        "finished": finished.predict_proba(x_test)[::20, 1].tolist(),
        "count": len(held), "left": int(y_test.sum()), "names": logistic.named_steps["prep"].get_feature_names_out().tolist(),
        "row": logistic.named_steps["prep"].transform(x_test.iloc[:3]).tolist(),
        "scores": {s.name: {"accuracy": s.accuracy, "precision": s.precision, "recall": s.recall, "f1": s.f1,
                            "roc_auc": s.roc_auc, "pr_auc": s.pr_auc, "brier": s.brier, "confusion": s.confusion}
                   for s in scores},
        "chance": {name: chance[name][::20].tolist() for name in ("logistic regression", "gradient boosting")},
    }, indent=1)
    print(f"wrote the models, {len(held):,} held-out customers and tests/web/expected.json")


if __name__ == "__main__":
    main()
