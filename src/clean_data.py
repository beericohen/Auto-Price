"""Step 1 - clean the raw listings."""
import pandas as pd

from config import RAW_CSV, CLEAN_CSV


def clean_data():
    df = pd.read_csv(RAW_CSV)
    print(f"Before cleaning: {len(df)} rows")

    # Drop empty rows. Missing engine_liters / horsepower is allowed: it means an electric car.
    df = df.dropna(how="all")
    df = df.dropna(subset=df.columns.difference(["engine_liters", "horsepower"]))

    # Trim spaces from text values and remove duplicate listings
    df = df.map(lambda x: x.strip() if isinstance(x, str) else x)
    df = df.drop_duplicates()

    # Remove old cars and suspicious prices / mileage
    df = df[(df["year"] >= 2015) & (df["price"] >= 10_000) & (df["mileage"] <= 400_000)]

    # Remove models that appear fewer than 3 times (too little data to learn from)
    df = df[df["model"].map(df["model"].value_counts()) >= 3]

    # Same for submodels, but keep rows where the submodel is simply unknown
    submodel_counts = df["submodel"].map(df["submodel"].value_counts())
    df = df[df["submodel"].isna() | (submodel_counts >= 3)]

    # Colour is not used as a feature
    df = df.drop(columns=["body_color"])

    print(f"After cleaning: {len(df)} rows")
    df.to_csv(CLEAN_CSV, index=False)


if __name__ == "__main__":
    clean_data()
