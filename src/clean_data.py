"""Step 1 - clean the raw listings (data/autoboom_raw.csv -> data/autoboom_clean.csv)."""
import pandas as pd

from config import RAW_CSV, CLEAN_CSV

MIN_YEAR = 2015
MIN_PRICE = 10_000      # lower prices are usually fake or placeholder listings
MAX_MILEAGE = 400_000   # higher mileage is usually a typo
MIN_LISTINGS = 3        # a model / submodel needs at least this many listings to be learnable


def clean_data():
    df = pd.read_csv(RAW_CSV)
    print(f"Before cleaning: {len(df)} rows")

    # Drop empty rows. A missing engine_liters / horsepower is allowed because it means an electric car,
    # so those two columns are left out of the "no missing values" check.
    df = df.dropna(how="all")
    df = df.dropna(subset=df.columns.difference(["engine_liters", "horsepower"]))

    # Trim spaces from text values, then remove duplicate listings
    df = df.map(lambda value: value.strip() if isinstance(value, str) else value)
    df = df.drop_duplicates()

    # Remove old cars and suspicious prices / mileage
    df = df[(df["year"] >= MIN_YEAR) & (df["price"] >= MIN_PRICE) & (df["mileage"] <= MAX_MILEAGE)]

    # Remove models with too few listings (the network cannot learn from 1-2 examples).
    # value_counts() gives how many times each model appears; map() looks that number up for every row.
    model_counts = df["model"].map(df["model"].value_counts())
    df = df[model_counts >= MIN_LISTINGS]

    # Same for submodels, but keep rows where the submodel is simply unknown (empty)
    submodel_counts = df["submodel"].map(df["submodel"].value_counts())
    df = df[df["submodel"].isna() | (submodel_counts >= MIN_LISTINGS)]

    # Colour is not used as a feature
    df = df.drop(columns=["body_color"])

    print(f"After cleaning: {len(df)} rows")
    df.to_csv(CLEAN_CSV, index=False)


if __name__ == "__main__":
    clean_data()
