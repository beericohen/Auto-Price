"""Step 4 - tune, evaluate and train the neural network (MLPRegressor)."""
import json
import os
from datetime import date

import joblib
import pandas as pd
from scipy.stats import uniform
from sklearn.model_selection import KFold, RandomizedSearchCV, cross_validate
from sklearn.neural_network import MLPRegressor

from config import PROCESSED_CSV, PRICE_SCALER, MODELS_DIR, MODEL_PATH, METRICS_PATH


def train():
    df = pd.read_csv(PROCESSED_CSV)
    X = df.drop(columns=["price"])
    y = df["price"]

    folds = KFold(n_splits=5, shuffle=True, random_state=42)

    # Random search over the network's settings, scored by R2 with 5-fold cross-validation
    search = RandomizedSearchCV(
        MLPRegressor(max_iter=500, early_stopping=True, random_state=42),
        param_distributions={
            "hidden_layer_sizes": [(50,), (100,), (50, 50), (100, 50), (64, 32), (128, 64)],
            "activation": ["relu", "tanh"],
            "alpha": uniform(0.0001, 0.01),               # L2 regularisation
            "learning_rate_init": uniform(0.001, 0.01),
            "batch_size": [32, 64, 128, "auto"],
        },
        n_iter=30, cv=folds, scoring="r2", random_state=42, verbose=1,
    )
    search.fit(X, y)
    best = search.best_estimator_
    print("Best parameters:", search.best_params_)

    # Evaluate the best settings again with cross-validation
    scores = cross_validate(
        best, X, y, cv=folds,
        scoring=["neg_mean_absolute_error", "neg_root_mean_squared_error", "r2"],
    )

    # Errors were computed on the 0-1 price scale; multiply by the price range to get shekels
    price_scaler = joblib.load(PRICE_SCALER)
    price_range = price_scaler.data_max_[0] - price_scaler.data_min_[0]

    metrics = {
        "mae": round(-scores["test_neg_mean_absolute_error"].mean() * price_range),
        "rmse": round(-scores["test_neg_root_mean_squared_error"].mean() * price_range),
        "r2": round(scores["test_r2"].mean(), 4),
        "method": "5-fold cross-validation",
        "trained_at": date.today().isoformat(),
    }
    print("Results:", metrics)

    # Train the final model on ALL the data and save it together with its metrics
    best.fit(X, y)
    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(best, MODEL_PATH)
    with open(METRICS_PATH, "w") as f:
        json.dump(metrics, f, indent=2)
    print(f"Model saved to {MODEL_PATH}")


if __name__ == "__main__":
    train()
