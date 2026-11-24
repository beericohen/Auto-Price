"""Step 2 - exploratory data analysis: saves one PNG per question in graphs/."""
import os

import matplotlib
matplotlib.use("Agg")  # draw to files only, no window
import matplotlib.pyplot as plt
import pandas as pd
import seaborn as sns

from config import CLEAN_CSV, GRAPHS_DIR


def save(name, title, xticks_rotation=None, **labels):
    """Finish the current figure: title, optional labels, save as graphs/<name>.png."""
    plt.title(title)
    if "xlabel" in labels:
        plt.xlabel(labels["xlabel"])
    if "ylabel" in labels:
        plt.ylabel(labels["ylabel"])
    if xticks_rotation:
        plt.xticks(rotation=xticks_rotation, ha="right")
    plt.tight_layout()
    plt.savefig(os.path.join(GRAPHS_DIR, f"{name}.png"))
    plt.close()


def median_order(df, column):
    """Categories sorted by median price, highest first (used to order the boxplots)."""
    return df.groupby(column)["price"].median().sort_values(ascending=False).index


def eda():
    os.makedirs(GRAPHS_DIR, exist_ok=True)
    df = pd.read_csv(CLEAN_CSV)
    print(f"Dataset size: {len(df)} rows")

    # Price distribution
    plt.figure(figsize=(10, 6))
    sns.histplot(df["price"], bins=30, kde=True)
    save("price_distribution", "Price Distribution", xlabel="Price (ILS)", ylabel="Count")

    # Price vs each numeric feature (scatter, coloured by manufacturer)
    for column, name, title in [
        ("mileage", "price_vs_mileage", "Price vs Mileage"),
        ("year", "price_vs_year", "Price vs Year"),
        ("horsepower", "price_vs_horsepower", "Price vs Horsepower"),
        ("engine_liters", "price_vs_engine_liters", "Price vs Engine Liters"),
    ]:
        plt.figure(figsize=(10, 6))
        sns.scatterplot(data=df, x=column, y="price", hue="manufacturer", alpha=0.6)
        save(name, title)

    # Price per category (boxplots ordered by median price)
    for column, name, title, size, rotation in [
        ("manufacturer", "price_by_manufacturer", "Price by Manufacturer", (14, 6), 45),
        ("fuel", "price_by_fuel", "Price by Fuel Type", (10, 6), None),
        ("transmission", "price_by_transmission", "Price by Transmission Type", (10, 6), None),
        ("drive_type", "price_by_drive_type", "Price by Drive Type (FWD / AWD / RWD)", (8, 6), None),
    ]:
        plt.figure(figsize=size)
        sns.boxplot(data=df, x=column, y="price", order=median_order(df, column))
        save(name, title, xticks_rotation=rotation)

    # Price by number of previous owners ("hand")
    plt.figure(figsize=(10, 6))
    sns.boxplot(data=df, x="hand", y="price", order=sorted(df["hand"].unique()))
    save("price_by_hand", "Price by Hand (Ownership Count)", xlabel="Hand")

    # Correlation between the numeric columns
    plt.figure(figsize=(8, 6))
    sns.heatmap(df[["year", "mileage", "price", "hand", "engine_liters", "horsepower"]].corr(),
                annot=True, cmap="coolwarm", fmt=".2f")
    save("correlation_heatmap", "Correlation Heatmap")

    # Median price per model, and the 20 most expensive submodels
    plt.figure(figsize=(16, 6))
    by_model = df.groupby("model")["price"].median().sort_values(ascending=False)
    sns.barplot(x=by_model.index, y=by_model.values)
    save("price_by_model", "Median Price by Model", xticks_rotation=45)

    plt.figure(figsize=(14, 6))
    top_submodels = df.groupby("submodel")["price"].median().sort_values(ascending=False).head(20)
    sns.barplot(x=top_submodels.index, y=top_submodels.values)
    save("price_by_submodel_top20", "Top 20 Submodels by Median Price", xticks_rotation=45)

    # How many listings have a known submodel, per manufacturer
    plt.figure(figsize=(14, 6))
    coverage = df.groupby("manufacturer")["submodel"].apply(lambda s: s.notna().mean() * 100)
    sns.barplot(x=coverage.index, y=coverage.values)
    plt.ylim(0, 100)
    save("submodel_coverage_by_manufacturer", "Submodel Coverage by Manufacturer (%)",
         xticks_rotation=45, ylabel="Coverage (%)")

    # Listings per year, and median price per year
    plt.figure(figsize=(10, 6))
    df["year"].value_counts().sort_index().plot(kind="bar")
    save("year_distribution", "Number of Cars by Year", xlabel="Year", ylabel="Count")

    plt.figure(figsize=(10, 6))
    by_year = df.groupby("year")["price"].median()
    sns.lineplot(x=by_year.index, y=by_year.values, marker="o")
    save("median_price_by_year", "Median Price by Year", xlabel="Year", ylabel="Median Price (ILS)")

    print(f"Graphs saved to {GRAPHS_DIR}")


if __name__ == "__main__":
    eda()
