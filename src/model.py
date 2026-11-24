"""The price model: several neural networks that predict log(price), averaged together.

Why it is built this way:
  * log(price): a 5,000 shekel mistake matters much more on a cheap car than on an expensive one.
    Predicting the log makes the network care about percentage error instead.
  * several networks: each network starts from different random weights and ends up slightly different.
    Averaging them cancels out their individual mistakes (a "stuck in one bad solution" network gets outvoted).
  * scaling lives inside fit(): when used in cross-validation, each fold learns its own scaling from its own
    training rows only.
"""
import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import MinMaxScaler

from preprocess import NUMERIC_COLS


class PriceEnsemble(BaseEstimator, RegressorMixin):
    def __init__(self, hidden_layer_sizes=(128, 64), activation="relu", alpha=0.01,
                 learning_rate_init=0.003, batch_size="auto", n_models=1, random_state=0):
        self.hidden_layer_sizes = hidden_layer_sizes
        self.activation = activation
        self.alpha = alpha
        self.learning_rate_init = learning_rate_init
        self.batch_size = batch_size
        self.n_models = n_models
        self.random_state = random_state

    def _scale(self, X):
        X = X[self.feature_cols_].astype(float).copy()
        X[self.numeric_cols_] = self.scaler_.transform(X[self.numeric_cols_])
        return X.to_numpy()

    def fit(self, X, y):
        X = pd.DataFrame(X)
        self.feature_cols_ = list(X.columns)
        self.numeric_cols_ = [c for c in NUMERIC_COLS if c in X.columns]
        self.scaler_ = MinMaxScaler().fit(X[self.numeric_cols_].astype(float))

        # Target: log(price), then standardised (mean 0, std 1) so the network's output is easy to learn
        log_price = np.log(np.asarray(y, dtype=float))
        self.target_mean_ = float(log_price.mean())
        self.target_std_ = float(log_price.std())
        target = (log_price - self.target_mean_) / self.target_std_

        Xs = self._scale(X)
        self.models_ = []
        for i in range(self.n_models):
            net = MLPRegressor(
                hidden_layer_sizes=self.hidden_layer_sizes, activation=self.activation, alpha=self.alpha,
                learning_rate_init=self.learning_rate_init, batch_size=self.batch_size,
                max_iter=1500, early_stopping=True, n_iter_no_change=30,
                random_state=self.random_state + i,
            )
            self.models_.append(net.fit(Xs, target))
        return self

    def predict(self, X):
        Xs = self._scale(pd.DataFrame(X))
        mean_output = np.mean([net.predict(Xs) for net in self.models_], axis=0)
        return np.exp(mean_output * self.target_std_ + self.target_mean_)  # back to shekels
