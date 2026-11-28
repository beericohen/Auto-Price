"""The price model: several neural networks that predict log(price), averaged together.

Why it is built this way:
  * log(price): a 5,000 shekel mistake matters much more on a 30k car than on a 300k car. Predicting the
    logarithm makes the network care about percentage error instead of shekels.
  * several networks: each one starts from different random weights and ends up slightly different.
    Averaging them cancels out their individual mistakes (a network stuck in a bad solution gets outvoted).
  * scaling inside fit(): the scaling is learned from the training rows only, so test rows (and the
    validation folds of the tuning search) never influence it.

Why a custom class and not a ready-made scikit-learn one: RandomizedSearchCV and cross_validate only need an
object with fit(), predict() and get_params(), and no built-in class combines "scale the numeric columns +
log the target + average N differently-seeded networks". Inheriting from BaseEstimator gives us get_params().
"""
import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import MinMaxScaler

from config import NUMERIC_COLS


class PriceEnsemble(BaseEstimator, RegressorMixin):
    # scikit-learn rule: __init__ only stores the settings (no logic), so the search can clone the model
    def __init__(self, hidden_layer_sizes=(128, 64), activation="relu", alpha=0.01,
                 learning_rate_init=0.003, batch_size="auto", n_models=1, random_state=0):
        self.hidden_layer_sizes = hidden_layer_sizes
        self.activation = activation
        self.alpha = alpha                            # L2 regularisation strength
        self.learning_rate_init = learning_rate_init
        self.batch_size = batch_size
        self.n_models = n_models                      # how many networks are averaged
        self.random_state = random_state

    def _scale(self, X):
        """Keep the training columns in the training order and scale the numeric ones to 0-1."""
        X = X[self.feature_cols_].astype(float).copy()
        X[self.numeric_cols_] = self.scaler_.transform(X[self.numeric_cols_])
        return X.to_numpy()

    def fit(self, X, y):
        X = pd.DataFrame(X)
        self.feature_cols_ = list(X.columns)
        self.numeric_cols_ = [col for col in NUMERIC_COLS if col in X.columns]
        self.scaler_ = MinMaxScaler().fit(X[self.numeric_cols_].astype(float))

        # Target: log(price), then standardised (mean 0, std 1) so the network's output is easy to learn
        log_price = np.log(np.asarray(y, dtype=float))
        self.target_mean_ = float(log_price.mean())
        self.target_std_ = float(log_price.std())
        target = (log_price - self.target_mean_) / self.target_std_

        X_scaled = self._scale(X)
        self.models_ = []
        for i in range(self.n_models):
            net = MLPRegressor(
                hidden_layer_sizes=self.hidden_layer_sizes, activation=self.activation, alpha=self.alpha,
                learning_rate_init=self.learning_rate_init, batch_size=self.batch_size,
                # early_stopping holds out 10% of the rows and stops when they stop improving (avoids overfitting)
                max_iter=1500, early_stopping=True, n_iter_no_change=30,
                random_state=self.random_state + i,  # a different starting point for every network
            )
            self.models_.append(net.fit(X_scaled, target))
        return self

    def predict(self, X):
        X_scaled = self._scale(pd.DataFrame(X))
        mean_output = np.mean([net.predict(X_scaled) for net in self.models_], axis=0)
        # Undo the standardising and the log to get a price in shekels
        return np.exp(mean_output * self.target_std_ + self.target_mean_)
