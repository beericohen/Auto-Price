"""Step 5 - export the trained networks and the data to JSON files for the website.

The website runs the neural networks in the browser, so it needs two files:
  assets/data/model.json    -> weights and biases of every network, scaling values, column order, metrics
  assets/data/dataset.json  -> the listings (for the charts and the "similar cars"), dropdown options, statistics
"""
import json
import os

import joblib
import numpy as np
import pandas as pd

from config import (MODEL_PATH, PROCESSED_CSV, METRICS_PATH, SITE_DATA_DIR,
                    REFERENCE_YEAR, NUMERIC_COLS, CATEGORY_COLS)
from model import PriceEnsemble  # noqa: F401  (not used directly, but joblib needs the class to load the model)

# The listings shown on the site have these numeric fields (km_per_year is calculated, it is not a listing field)
LISTING_NUMERIC_COLS = [col for col in NUMERIC_COLS if col != "km_per_year"]

# Names shown on the website's "feature importance" chart
LABELS = {
    "manufacturer": "Manufacturer", "model": "Model", "submodel": "Trim / submodel",
    "fuel": "Fuel type", "transmission": "Transmission", "drive_type": "Drive type",
    "year": "Year", "hand": "Owners", "engine_liters": "Engine size",
    "horsepower": "Horsepower", "mileage": "Mileage", "km_per_year": "Mileage per year",
}


def columns_of(feature_cols, group):
    """All one-hot columns of a group, e.g. 'fuel' -> ['fuel_Diesel', 'fuel_Gasoline', ...]."""
    return [col for col in feature_cols if col.startswith(group + "_")]


def values_of(feature_cols, group):
    """The original text values of a group, e.g. 'fuel' -> ['Diesel', 'Gasoline', ...]."""
    return [col[len(group) + 1:] for col in columns_of(feature_cols, group)]


def feature_importance(ensemble, feature_cols):
    """Rough importance of each feature: the sum of the absolute first-layer weights that leave it.

    A feature the network ignores gets weights near 0. The one-hot columns of a group (all the fuel types,
    for example) are added together, the result is averaged over all networks and shown as percentages.
    It shows how sensitive the network is to a feature, it is not an exact price breakdown.
    """
    weight_per_column = np.mean([np.abs(net.coefs_[0]).sum(axis=1) for net in ensemble.models_], axis=0)
    by_column = dict(zip(feature_cols, weight_per_column))

    totals = {col: by_column[col] for col in NUMERIC_COLS}
    for group in CATEGORY_COLS:
        totals[group] = sum(by_column[col] for col in columns_of(feature_cols, group))

    grand_total = sum(totals.values())
    ranked = sorted(totals.items(), key=lambda item: -item[1])
    return [{"key": key, "label": LABELS[key], "pct": round(value / grand_total * 100, 2)}
            for key, value in ranked]


def build_model_json(ensemble, feature_cols, metrics):
    """Everything the browser needs to run the networks (see assets/js/model.js)."""
    first_net = ensemble.models_[0]

    return {
        "feature_order": feature_cols,
        "numeric_cols": ensemble.numeric_cols_,
        "numeric_scaler": {
            "cols": ensemble.numeric_cols_,
            "data_min": ensemble.scaler_.data_min_.tolist(),
            "data_max": ensemble.scaler_.data_max_.tolist(),
        },
        # The networks predict a standardised log(price): price = exp(output * std + mean)
        "target": {"transform": "log_standardized", "mean": ensemble.target_mean_, "std": ensemble.target_std_},
        # km_per_year = mileage / (reference_year - year + 1), the same formula that training used
        "reference_year": REFERENCE_YEAR,
        "architecture": {
            "hidden_layer_sizes": list(first_net.hidden_layer_sizes),
            "activation": first_net.activation,
            "out_activation": first_net.out_activation_,
            "n_layers": first_net.n_layers_,
            "n_networks": len(ensemble.models_),
        },
        # The browser runs every network and averages their outputs.
        # Weights are rounded to 5 decimals to keep the file small, which does not change the price noticeably.
        "networks": [
            {
                "weights": [np.round(w, 5).tolist() for w in net.coefs_],
                "biases": [np.round(b, 5).tolist() for b in net.intercepts_],
            }
            for net in ensemble.models_
        ],
        "groups": {group: values_of(feature_cols, group) for group in CATEGORY_COLS},
        "validation": {key: metrics[key] for key in ("mae", "rmse", "r2", "method", "n_models")},
        "feature_importance": feature_importance(ensemble, feature_cols),
        "feature_importance_method": (
            "Sum of absolute input-layer weight magnitudes per feature (one-hot groups combined), "
            "averaged over all networks and normalized to 100%. Reflects the trained network's sensitivity "
            "to each feature -- not a SHAP/₪ decomposition."
        ),
        "trained_at": metrics["trained_at"],
        "export_version": 3,
    }


def build_records(df, feature_cols):
    """Turn the one-hot table back into readable listings (real units, text categories)."""
    records = df[LISTING_NUMERIC_COLS + ["price"]].copy()

    # In each group, the column that holds a 1 tells us the original text value of the listing
    for group in CATEGORY_COLS:
        columns = columns_of(feature_cols, group)
        values = np.array(values_of(feature_cols, group))
        records[group] = values[df[columns].to_numpy().argmax(axis=1)]

    for col in ["year", "hand", "horsepower", "mileage", "price"]:
        records[col] = records[col].round().astype(int)
    records["engine_liters"] = records["engine_liters"].round(1)
    return records


def top_counts(series, limit=6):
    """The most common values with their counts, e.g. [['Toyota', 410], ...]. Ties are sorted alphabetically."""
    counts = series.value_counts()
    pairs = zip(counts.index.tolist(), counts.tolist())  # .tolist() gives plain Python types that JSON accepts
    return [list(pair) for pair in sorted(pairs, key=lambda pair: (-pair[1], str(pair[0])))[:limit]]


def build_dataset_json(records, groups, validation):
    """Listings, dropdown options and summary numbers for the website."""
    # Which manufacturer and which submodels belong to each model (used by the cascading dropdowns)
    model_to_manufacturer = records.groupby("model")["manufacturer"].agg(lambda s: s.value_counts().idxmax()).to_dict()
    model_to_submodels = records.groupby("model")["submodel"].agg(lambda s: sorted(set(s))).to_dict()
    manufacturer_to_models = {
        manufacturer: sorted(records.loc[records["manufacturer"] == manufacturer, "model"].unique())
        for manufacturer in sorted(records["manufacturer"].unique())
    }

    return {
        "records": records.to_dict("records"),
        "options": {group: groups[group] for group in CATEGORY_COLS},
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
            "top_manufacturers": top_counts(records["manufacturer"]),
            "top_years": top_counts(records["year"]),
        },
        "validation": validation,
    }


def write_json(path, data, compact=False):
    """compact=True removes all spaces and new lines (used for model.json, which is mostly long weight lists)."""
    with open(path, "w", encoding="utf-8") as f:
        if compact:
            json.dump(data, f, separators=(",", ":"))
        else:
            json.dump(data, f, indent=4)
    print(f"Wrote {path} ({os.path.getsize(path) / 1024:.0f} KB)")


def export_model():
    os.makedirs(SITE_DATA_DIR, exist_ok=True)

    ensemble = joblib.load(MODEL_PATH)
    with open(METRICS_PATH) as f:
        metrics = json.load(f)

    df = pd.read_csv(PROCESSED_CSV)
    feature_cols = [col for col in df.columns if col != "price"]
    # The columns of the data must be exactly the ones the model was trained on, in the same order
    assert feature_cols == ensemble.feature_cols_, "Processed data does not match the trained model"

    model_json = build_model_json(ensemble, feature_cols, metrics)
    write_json(os.path.join(SITE_DATA_DIR, "model.json"), model_json, compact=True)

    records = build_records(df, feature_cols)
    dataset_json = build_dataset_json(records, model_json["groups"], model_json["validation"])
    write_json(os.path.join(SITE_DATA_DIR, "dataset.json"), dataset_json)


if __name__ == "__main__":
    export_model()
