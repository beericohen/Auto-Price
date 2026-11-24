"""Step 3 - turn the clean data into numbers the neural network can use.

Only one-hot encoding and one engineered feature happen here. Scaling is NOT done here any more:
it is done inside the model (model.py) so that, during cross-validation, each fold only uses its own
training rows to learn the scaling. That keeps the reported scores honest.
"""
import pandas as pd

from config import CLEAN_CSV, PROCESSED_CSV, REFERENCE_YEAR

NUMERIC_COLS = ["year", "hand", "engine_liters", "horsepower", "mileage", "km_per_year"]


def add_km_per_year(df):
    """Mileage divided by the car's age in years (+1 so a brand-new car does not divide by zero)."""
    age = (REFERENCE_YEAR - df["year"]).clip(lower=0) + 1
    df["km_per_year"] = df["mileage"] / age
    return df


def preprocess():
    df = pd.read_csv(CLEAN_CSV).fillna(0)  # electric cars have no engine size / horsepower -> 0
    df = add_km_per_year(df)

    # One-hot encode text columns (manufacturer, model, submodel, fuel, ...)
    data = pd.get_dummies(df, dtype="uint8")

    data.to_csv(PROCESSED_CSV, index=False)
    print(f"Saved processed data: {data.shape[0]} rows, {data.shape[1]} columns")


if __name__ == "__main__":
    preprocess()
