"""Synthetic telecom-style customer dataset.

Real churn datasets cannot be redistributed, so this generates one with the same
shape and the relationships a telecom analyst would expect: month-to-month
contracts, short tenure, high monthly charges and recent support calls raise the
risk of churn, while long tenure and yearly contracts lower it.

The label is drawn from a logistic model plus noise, so no model can reach 100%
accuracy — which is what makes it useful for comparing models honestly.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

CONTRACTS = ["Month-to-month", "One year", "Two year"]
INTERNET = ["DSL", "Fibre optic", "None"]
PAYMENT = ["Bank transfer", "Credit card", "Electronic cheque", "Post"]



def read_customers(path: str | Path) -> pd.DataFrame:
    """Read a customer export. Only an empty cell counts as missing.

    pandas reads the word "None" as a missing value by default. Here it means "no
    internet service", so the default would hand those customers the most common
    service, fibre optic, which is the one with the highest churn.
    """
    return pd.read_csv(path, keep_default_na=False, na_values=[""])


def log_odds(df: pd.DataFrame) -> pd.Series:
    """What the columns say about leaving, before the part nobody can know is added.

    No model can rank customers better than this does, so it marks the ceiling on this data.
    """
    contract = df.contract.map({"Month-to-month": 1.25, "One year": 0.15, "Two year": -0.65})
    internet = df.internet_service.map({"Fibre optic": 0.55, "None": -0.35, "DSL": 0.0})
    return (
        -1.15
        - 0.045 * df.tenure_months
        + 0.016 * (df.monthly_charges - 60)
        + 0.42 * df.support_calls_6m
        + 0.30 * df.late_payments_12m
        + contract
        + internet
        + 0.45 * (df.payment_method == "Electronic cheque")
        + 0.25 * df.senior_citizen
        - 0.30 * df.has_dependents
        - 0.10 * df.extra_services
        + 0.20 * df.paperless_billing
    )


def make_dataset(n: int = 7000, seed: int = 42, missing_rate: float = 0.02) -> pd.DataFrame:
    """Return a customer table with a `churned` column (1 = left in the next month)."""
    rng = np.random.default_rng(seed)

    tenure = np.clip(rng.gamma(2.0, 9.0, n), 0, 72).round().astype(int)
    contract = rng.choice(CONTRACTS, n, p=[0.55, 0.25, 0.20])
    internet = rng.choice(INTERNET, n, p=[0.35, 0.45, 0.20])
    monthly = np.where(internet == "Fibre optic", rng.normal(85, 18, n),
                       np.where(internet == "DSL", rng.normal(58, 14, n), rng.normal(22, 7, n)))
    monthly = np.clip(monthly, 15, 130).round(2)
    support_calls = rng.poisson(np.where(internet == "Fibre optic", 1.3, 0.7), n)
    late_payments = rng.poisson(0.5, n)
    paperless = rng.random(n) < 0.6
    payment = rng.choice(PAYMENT, n, p=[0.22, 0.25, 0.35, 0.18])
    senior = rng.random(n) < 0.16
    dependents = rng.random(n) < 0.3
    extra_services = rng.integers(0, 6, n)
    total = (monthly * np.maximum(tenure, 1) * rng.normal(1.0, 0.03, n)).round(2)

    df = pd.DataFrame({
        "customer_id": [f"C{i:06d}" for i in range(1, n + 1)],
        "tenure_months": tenure,
        "monthly_charges": monthly,
        "total_charges": total,
        "support_calls_6m": support_calls,
        "late_payments_12m": late_payments,
        "extra_services": extra_services,
        "contract": contract,
        "internet_service": internet,
        "payment_method": payment,
        "paperless_billing": paperless,
        "senior_citizen": senior,
        "has_dependents": dependents,
    })
    unexplained = rng.normal(0, 0.55, n)  # nobody can predict this part
    chance = 1 / (1 + np.exp(-(log_odds(df) + unexplained)))
    df["churned"] = (rng.random(n) < chance).astype(int)

    # A real export always has some holes; the pipeline has to cope with them.
    if missing_rate:
        for col in ("total_charges", "payment_method"):
            idx = rng.choice(n, int(n * missing_rate), replace=False)
            df.loc[idx, col] = np.nan
    return df

