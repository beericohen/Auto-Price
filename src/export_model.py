"""Step 5 - export the trained network and the data to JSON files for the website.

The website runs the neural networks in the browser, so it needs:
  assets/data/model.json    -> weights and biases of every network, scaling values, column order, metrics
  assets/data/dataset.json  -> the listings (for charts and similar cars) and dropdown options
"""
import json
import os

import joblib
import numpy as np
import pandas as pd

from config import MODEL_PATH, PROCESSED_CSV, METRICS_PATH, SITE_DATA_DIR, REFERENCE_YEAR
from model import PriceEnsemble  # noqa: F401  (needed so joblib can load the saved model)
from preprocess import NUMERIC_COLS

# The listings shown on the site use these columns (km_per_year is computed, not a listing field)
RECORD_NUMERIC_COLS = [c for c in NUMERIC_COLS if c != "km_per_year"]

# One-hot column groups: "fuel_Diesel" belongs to the group "fuel"
CATEGORY_GROUPS = ["manufacturer", "submodel", "model", "fuel", "transmission", "drive_type"]

# Names shown on the website's "Feature importance" chart
LABELS = {
    "manufacturer": "Manufacturer", "model": "Model", "submodel": "Trim / submodel",
    "fuel": "Fuel type", "transmission": "Transmission", "drive_type": "Drive type",
    "year": "Year", "hand": "Owners", "engine_liters": "Engine size",
    "horsepower": "Horsepower", "mileage": "Mileage", "km_per_year": "Mileage per year",
}


def group_columns(feature_cols, group):
    """All one-hot columns of a group, e.g. 'fuel' -> ['fuel_Diesel', 'fuel_Gasoline', ...]."""
    return [c for c in feature_cols if c.startswith(group + "_")]


def feature_importance(ensemble, feature_cols):
    """Rough importance: sum of absolute first-layer weights per feature (one-hot columns combined),
    averaged over all the networks."""
    weight_per_column = np.mean([np.abs(net.coefs_[0]).sum(axis=1) for net in ensemble.models_], axis=0)
    by_column = dict(zip(feature_cols, weight_per_column))

    totals = {name: by_column[name] for name in NUMERIC_COLS}  # includes km_per_year
    for group in CATEGORY_GROUPS:
        totals[group] = sum(by_column[c] for c in group_columns(feature_cols, group))

    grand_total = sum(totals.values())
    ranked = sorted(totals.items(), key=lambda item: -item[1])
    return [{"key": k, "label": LABELS[k], "pct": round(v / grand_total * 100, 2)} for k, v in ranked]


def build_records(df, feature_cols):
    """Turn the one-hot table back into readable listings (real units, text categories)."""
    records = df[RECORD_NUMERIC_COLS + ["price"]].copy()

    # For each group, the column that equals 1 tells us the original text value
    for group in CATEGORY_GROUPS:
        cols = group_columns(feature_cols, group)
        names = [c[len(group) + 1:] for c in cols]
        records[group] = np.array(names)[df[cols].to_numpy().argmax(axis=1)]

    records["year"] = records["year"].round().astype(int)
    records["hand"] = records["hand"].round().astype(int)
    records["engine_liters"] = records["engine_liters"].round(1)
    records["horsepower"] = records["horsepower"].round().astype(int)
    records["mileage"] = records["mileage"].round().astype(int)
    records["price"] = records["price"].round().astype(int)
    return records


def export_model():
    os.makedirs(SITE_DATA_DIR, exist_ok=True)

    ensemble = joblib.load(MODEL_PATH)
    first = ensemble.models_[0]
    with open(METRICS_PATH) as f:
        metrics = json.load(f)

    df = pd.read_csv(PROCESSED_CSV)
    feature_cols = [c for c in df.columns if c != "price"]
    assert feature_cols == ensemble.feature_cols_, "Processed data does not match the trained model"

    # ---- model.json: everything the browser needs to run the network ----
    model_json = {
        "feature_order": feature_cols,
        "numeric_cols": ensemble.numeric_cols_,
        "numeric_scaler": {
            "cols": ensemble.numeric_cols_,
            "data_min": ensemble.scaler_.data_min_.tolist(),
            "data_max": ensemble.scaler_.data_max_.tolist(),
        },
        # The networks predict a standardised log(price): price = exp(output * std + mean)
        "target": {"transform": "log_standardized", "mean": ensemble.target_mean_, "std": ensemble.target_std_},
        # km_per_year = mileage / (reference_year - year + 1), the same formula training used
        "reference_year": REFERENCE_YEAR,
        "architecture": {
            "hidden_layer_sizes": list(first.hidden_layer_sizes),
            "activation": first.activation,
            "out_activation": first.out_activation_,
            "n_layers": first.n_layers_,
            "n_networks": len(ensemble.models_),
        },
        # The browser runs every network and averages their outputs
        "networks": [
            {
                "weights": [np.round(w, 5).tolist() for w in net.coefs_],
                "biases": [np.round(b, 5).tolist() for b in net.intercepts_],
            }
            for net in ensemble.models_
        ],
        "groups": {g: [c[len(g) + 1:] for c in group_columns(feature_cols, g)] for g in CATEGORY_GROUPS},
        "validation": {k: metrics[k] for k in ("mae", "rmse", "r2", "method", "n_models")},
        "feature_importance": feature_importance(ensemble, feature_cols),
        "feature_importance_method": (
            "Sum of absolute input-layer weight magnitudes per feature (one-hot groups combined), "
            "averaged over all networks and normalized to 100%. Reflects the trained network's sensitivity to each feature -- "
            "not a SHAP/₪ decomposition."
        ),
        "trained_at": metrics["trained_at"],
        "export_version": 3,
    }
    write_json(os.path.join(SITE_DATA_DIR, "model.json"), model_json, compact=True)

    # ---- dataset.json: listings + dropdown options + summary numbers ----
    records = build_records(df, feature_cols)

    # Which manufacturer / submodels belong to each model (for the cascading dropdowns)
    model_to_manufacturer = records.groupby("model")["manufacturer"].agg(lambda s: s.value_counts().idxmax()).to_dict()
    model_to_submodels = records.groupby("model")["submodel"].agg(lambda s: sorted(set(s))).to_dict()
    manufacturer_to_models = {
        m: sorted(records.loc[records["manufacturer"] == m, "model"].unique())
        for m in sorted(records["manufacturer"].unique())
    }

    def top(column, limit=6):
        counts = records[column].value_counts()
        # most common first; ties broken alphabetically
        ordered = sorted(counts.items(), key=lambda kv: (-kv[1], str(kv[0])))[:limit]
        return [[k.item() if hasattr(k, "item") else k, int(v)] for k, v in ordered]

    dataset_json = {
        "records": records.to_dict("records"),
        "options": {g: model_json["groups"][g] for g in CATEGORY_GROUPS},
        "model_to_manufacturer": model_to_manufacturer,
        "model_to_submodels": model_to_submodels,
        "manufacturer_to_models": manufacturer_to_models,
        "stats": {
            "n_rows": len(records),
            "year_min": int(records["year"].min()),
            "year_max": int(records["year"].max()),
            "price_min": int(records["price"].min()),
            "price_max": int(records["price"].max()),
            "mileage_max": int(records["mileage"].max()),
            "average_price": float(records["price"].mean()),
            "median_price": float(records["price"].median()),
            "average_mileage": float(records["mileage"].mean()),
            "manufacturer_count": int(records["manufacturer"].nunique()),
            "model_count": int(records["model"].nunique()),
            "top_manufacturers": top("manufacturer"),
            "top_years": top("year"),
        },
        "validation": model_json["validation"],
    }
    write_json(os.path.join(SITE_DATA_DIR, "dataset.json"), dataset_json)


def write_json(path, data, compact=False):
    """compact=True drops all spaces/newlines (used for model.json, which is mostly long weight lists)."""
    with open(path, "w", encoding="utf-8") as f:
        if compact:
            json.dump(data, f, separators=(",", ":"))
        else:
            json.dump(data, f, indent=4)
    print(f"Wrote {path} ({os.path.getsize(path) / 1024:.0f} KB)")


if __name__ == "__main__":
    export_model()
