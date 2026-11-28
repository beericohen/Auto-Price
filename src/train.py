"""Step 4 - tune, evaluate and train the price model (an average of several neural networks)."""
import json
import os
from datetime import date

import joblib
import pandas as pd
from scipy.stats import uniform
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, RandomizedSearchCV, train_test_split

from config import PROCESSED_CSV, MODELS_DIR, MODEL_PATH, METRICS_PATH, N_MODELS, TEST_SIZE
from model import PriceEnsemble


def find_best_settings(X, y):
    """Random search: try 30 random network settings and keep the one with the lowest error.

    Each candidate is a single network here, which keeps the search fast. A candidate is scored by its mean
    absolute error (in shekels) with 5-fold cross-validation. It only sees the training part of the data.
    """
    search = RandomizedSearchCV(
        PriceEnsemble(n_models=1),
        param_distributions={
            # Two hidden layers only: the website's architecture panel draws exactly two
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
    return search.best_params_


def evaluate(model, X_test, y_test):
    """Score a trained model on cars it has never seen (neither training nor tuning touched them)."""
    predictions = model.predict(X_test)
    return {
        "mae": round(mean_absolute_error(y_test, predictions)),                  # average error in shekels
        "rmse": round(mean_squared_error(y_test, predictions) ** 0.5),           # punishes big mistakes more
        "r2": round(r2_score(y_test, predictions), 4),                           # 1.0 = perfect
        "method": f"{int(TEST_SIZE * 100)}% hold-out test set",
        "n_models": N_MODELS,
        "trained_at": date.today().isoformat(),
    }


def train():
    df = pd.read_csv(PROCESSED_CSV)
    X = df.drop(columns=["price"])
    y = df["price"]

    # Put the test set aside FIRST. Tuning and training never see it, so the final score is not leaked.
    # (Tuning on all the data and scoring on the same rows would flatter the score, even with different folds,
    # because every row would already have influenced the choice of settings.)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=TEST_SIZE, random_state=42)

    best_settings = find_best_settings(X_train, y_train)

    # The scored model = the best settings, repeated N_MODELS times with different random starts,
    # trained on the training part only
    model = PriceEnsemble(**best_settings, n_models=N_MODELS).fit(X_train, y_train)
    metrics = evaluate(model, X_test, y_test)
    print("Results on the unseen test set:", metrics)

    # The score is now measured, so the model we keep and ship is trained again on ALL the data
    model.fit(X, y)
    os.makedirs(MODELS_DIR, exist_ok=True)
    joblib.dump(model, MODEL_PATH)
    with open(METRICS_PATH, "w") as f:
        json.dump(metrics, f, indent=2)
    print(f"Model saved to {MODEL_PATH}")


if __name__ == "__main__":
    train()
