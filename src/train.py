"""Step 4 - tune, evaluate and train the price model (an average of several neural networks)."""
import json
import os
from datetime import date

import joblib
import pandas as pd
from scipy.stats import uniform
from sklearn.model_selection import KFold, RandomizedSearchCV, cross_validate

from config import PROCESSED_CSV, MODELS_DIR, MODEL_PATH, METRICS_PATH, N_MODELS
from model import PriceEnsemble


def train():
    df = pd.read_csv(PROCESSED_CSV)
    X = df.drop(columns=["price"])
    y = df["price"]

    # Random search over the network's settings. Each candidate is a single network here (fast);
    # scored by mean absolute error in shekels with 5-fold cross-validation.
    search = RandomizedSearchCV(
        PriceEnsemble(n_models=1),
        param_distributions={
            # two hidden layers only: the website's architecture panel draws exactly two
            "hidden_layer_sizes": [(64, 32), (128, 64), (128, 128), (256, 64), (256, 128)],
            "activation": ["relu", "tanh"],
            "alpha": uniform(0.0001, 0.03),               # L2 regularisation
            "learning_rate_init": uniform(0.001, 0.01),
            "batch_size": [32, 64, 128, "auto"],
        },
        n_iter=30, cv=KFold(5, shuffle=True, random_state=42),
        scoring="neg_mean_absolute_error", random_state=42, verbose=1, n_jobs=-1,
    )
    search.fit(X, y)
    print("Best parameters:", search.best_params_)

    # The final model = the best settings, repeated N_MODELS times with different random starts
    best = PriceEnsemble(**search.best_params_, n_models=N_MODELS)

    # Evaluate on DIFFERENT folds than the ones used to choose the settings (random_state 7 instead of 42),
    # so the score is not flattered by the search having already seen those exact splits.
    scores = cross_validate(
        best, X, y, cv=KFold(5, shuffle=True, random_state=7),
        scoring=["neg_mean_absolute_error", "neg_root_mean_squared_error", "r2"],
    )

    metrics = {
        "mae": round(-scores["test_neg_mean_absolute_error"].mean()),
        "rmse": round(-scores["test_neg_root_mean_squared_error"].mean()),
        "r2": round(scores["test_r2"].mean(), 4),
        "method": "5-fold cross-validation",
        "n_models": N_MODELS,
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
