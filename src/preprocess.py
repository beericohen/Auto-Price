"""Step 3 - turn the clean data into numbers the neural network can use."""
import joblib
import pandas as pd
from sklearn.preprocessing import MinMaxScaler

from config import CLEAN_CSV, PROCESSED_CSV, FEATURES_SCALER, PRICE_SCALER

NUMERIC_COLS = ["year", "hand", "engine_liters", "horsepower", "mileage"]


def preprocess():
    df = pd.read_csv(CLEAN_CSV).fillna(0)  # electric cars have no engine size / horsepower -> 0

    # One-hot encode text columns (manufacturer, model, submodel, fuel, ...)
    data = pd.get_dummies(df, dtype="uint8")

    # Scale numeric features and the price to the 0-1 range
    features_scaler = MinMaxScaler()
    price_scaler = MinMaxScaler()
    data[NUMERIC_COLS] = features_scaler.fit_transform(data[NUMERIC_COLS])
    data["price"] = price_scaler.fit_transform(df[["price"]])

    # Save the scalers: the website needs their min/max values to scale inputs and un-scale the price
    joblib.dump(features_scaler, FEATURES_SCALER)
    joblib.dump(price_scaler, PRICE_SCALER)

    data.to_csv(PROCESSED_CSV, index=False)
    print(f"Saved processed data: {data.shape[0]} rows, {data.shape[1]} columns")


if __name__ == "__main__":
    preprocess()
