"""Step 3 - turn the clean data into numbers the neural network can use.

Only one-hot encoding and one engineered feature happen here. Scaling is NOT done here: it is done inside
the model (model.py), so that the scaling is learned from the training rows only. Scaling everything up front would leak
information from the test rows and flatter the scores.
"""
import pandas as pd

from config import CLEAN_CSV, PROCESSED_CSV, REFERENCE_YEAR


def add_km_per_year(df):
    """Add 'km_per_year': mileage divided by the car's age (+1 so a brand-new car does not divide by zero).

    It tells the network if a car was driven a lot or a little *for its age*, which neither the year nor
    the mileage shows alone.
    """
    age = (REFERENCE_YEAR - df["year"]).clip(lower=0) + 1
    df["km_per_year"] = df["mileage"] / age
    return df


def preprocess():
    # Electric cars have no engine size / horsepower, so the empty values become 0
    df = pd.read_csv(CLEAN_CSV).fillna(0)
    df = add_km_per_year(df)

    # One-hot encode all text columns (manufacturer, model, submodel, fuel, ...): one 0/1 column per value
    data = pd.get_dummies(df, dtype="uint8")

    data.to_csv(PROCESSED_CSV, index=False)
    print(f"Saved processed data: {data.shape[0]} rows, {data.shape[1]} columns")


if __name__ == "__main__":
    preprocess()
