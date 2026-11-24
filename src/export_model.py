"""Step 5 - export the trained network and the data to JSON files for the website.

The website runs the neural network in the browser, so it needs:
  assets/data/model.json    -> weights, biases, scaler min/max values, column order, metrics
  assets/data/dataset.json  -> the listings (for charts and similar cars) and dropdown options
"""
import json
import os

import joblib
import numpy as np
import pandas as pd

from config import (MODEL_PATH, FEATURES_SCALER, PRICE_SCALER, PROCESSED_CSV,
                    METRICS_PATH, SITE_DATA_DIR)
from preprocess import NUMERIC_COLS

# One-hot column groups: "fuel_Diesel" belongs to the group "fuel"
CATEGORY_GROUPS = ["manufacturer", "submodel", "model", "fuel", "transmission", "drive_type"]

# Names shown on the website's "Feature importance" chart
LABELS = {
    "manufacturer": "Manufacturer", "model": "Model", "submodel": "Trim / submodel",
    "fuel": "Fuel type", "transmission": "Transmission", "drive_type": "Drive type",
    "year": "Year", "hand": "Owners", "engine_liters": "Engine size",
    "horsepower": "Horsepower", "mileage": "Mileage",
}


def group_columns(feature_cols, group):
    """All one-hot columns of a group, e.g. 'fuel' -> ['fuel_Diesel', 'fuel_Gasoline', ...]."""
    return [c for c in feature_cols if c.startswith(group + "_")]


def feature_importance(model, feature_cols):
    """Rough importance: sum of absolute first-layer weights per feature (one-hot columns combined)."""
    weight_per_column = np.abs(model.coefs_[0]).sum(axis=1)
    by_column = dict(zip(feature_cols, weight_per_column))

    totals = {name: by_column[name] for name in NUMERIC_COLS}
    for group in CATEGORY_GROUPS:
        totals[group] = sum(by_column[c] for c in group_columns(feature_cols, group))

    grand_total = sum(totals.values())
    ranked = sorted(totals.items(), key=lambda item: -item[1])
    return [{"key": k, "label": LABELS[k], "pct": round(v / grand_total * 100, 2)} for k, v in ranked]


def build_records(df, feature_cols, features_scaler, price_scaler):
    """Turn the one-hot / scaled table back into readable listings (real units, text categories)."""
    records = pd.DataFrame(features_scaler.inverse_transform(df[NUMERIC_COLS]), columns=NUMERIC_COLS)
    records["price"] = price_scaler.inverse_transform(df[["price"]])[:, 0]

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

    model = joblib.load(MODEL_PATH)
    features_scaler = joblib.load(FEATURES_SCALER)
    price_scaler = joblib.load(PRICE_SCALER)
    with open(METRICS_PATH) as f:
        metrics = json.load(f)

    df = pd.read_csv(PROCESSED_CSV)
    feature_cols = [c for c in df.columns if c != "price"]
    assert len(feature_cols) == model.n_features_in_, "Processed data does not match the trained model"

    # ---- model.json: everything the browser needs to run the network ----
    model_json = {
        "feature_order": feature_cols,
        "numeric_cols": NUMERIC_COLS,
        "numeric_scaler": {
            "cols": NUMERIC_COLS,
            "data_min": features_scaler.data_min_.tolist(),
            "data_max": features_scaler.data_max_.tolist(),
        },
        "price_scaler": {
            "data_min": price_scaler.data_min_.tolist(),
            "data_max": price_scaler.data_max_.tolist(),
        },
        "architecture": {
            "hidden_layer_sizes": list(model.hidden_layer_sizes),
            "activation": model.activation,
            "out_activation": model.out_activation_,
            "n_layers": model.n_layers_,
        },
        "weights": [w.tolist() for w in model.coefs_],
        "biases": [b.tolist() for b in model.intercepts_],
        "groups": {g: [c[len(g) + 1:] for c in group_columns(feature_cols, g)] for g in CATEGORY_GROUPS},
        "validation": {k: metrics[k] for k in ("mae", "rmse", "r2", "method")},
        "feature_importance": feature_importance(model, feature_cols),
        "feature_importance_method": (
            "Sum of absolute input-layer weight magnitudes per feature (one-hot groups combined), "
            "normalized to 100%. Reflects the trained network's sensitivity to each feature -- "
            "not a SHAP/₪ decomposition."
        ),
        "trained_at": metrics["trained_at"],
        "export_version": 2,
    }
    write_json(os.path.join(SITE_DATA_DIR, "model.json"), model_json)

    # ---- dataset.json: listings + dropdown options + summary numbers ----
    records = build_records(df, feature_cols, features_scaler, price_scaler)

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


def write_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=4)
    print(f"Wrote {path} ({os.path.getsize(path) / 1024:.0f} KB)")


if __name__ == "__main__":
    export_model()
