"""Step 2 - exploratory data analysis: saves one PNG per question in graphs/."""
import os

import matplotlib
matplotlib.use("Agg")  # draw straight to files, no window
import matplotlib.pyplot as plt
import pandas as pd
import seaborn as sns

from config import CLEAN_CSV, GRAPHS_DIR


def save(name, title, xlabel=None, ylabel=None, rotation=None):
    """Finish the current figure (title, labels, layout) and save it as graphs/<name>.png."""
    plt.title(title)
    if xlabel:
        plt.xlabel(xlabel)
    if ylabel:
        plt.ylabel(ylabel)
    if rotation:
        plt.xticks(rotation=rotation, ha="right")  # long category names would overlap if left horizontal
    plt.tight_layout()
    plt.savefig(os.path.join(GRAPHS_DIR, f"{name}.png"))
    plt.close()


def eda():
    os.makedirs(GRAPHS_DIR, exist_ok=True)
    df = pd.read_csv(CLEAN_CSV)
    print(f"Dataset size: {len(df)} rows")

    # 1. How are the prices distributed? (right-skewed: a few expensive cars stretch the tail)
    plt.figure(figsize=(10, 6))
    sns.histplot(df["price"], bins=30, kde=True)
    save("price_distribution", "Price Distribution", xlabel="Price (ILS)", ylabel="Count")

    # 2. Price against each numeric feature (one scatter plot each, coloured by manufacturer)
    for column, name, title in [
        ("mileage", "price_vs_mileage", "Price vs Mileage"),
        ("year", "price_vs_year", "Price vs Year"),
        ("horsepower", "price_vs_horsepower", "Price vs Horsepower"),
        ("engine_liters", "price_vs_engine_liters", "Price vs Engine Liters"),
    ]:
        plt.figure(figsize=(10, 6))
        sns.scatterplot(data=df, x=column, y="price", hue="manufacturer", alpha=0.6)
        save(name, title)

    # 3. Price per category, as boxplots. The boxes are ordered by median price, highest first.
    for column, name, title, figsize, rotation in [
        ("manufacturer", "price_by_manufacturer", "Price by Manufacturer", (14, 6), 45),
        ("fuel", "price_by_fuel", "Price by Fuel Type", (10, 6), None),
        ("transmission", "price_by_transmission", "Price by Transmission Type", (10, 6), None),
        ("drive_type", "price_by_drive_type", "Price by Drive Type (FWD / AWD / RWD)", (8, 6), None),
    ]:
        median_order = df.groupby(column)["price"].median().sort_values(ascending=False).index
        plt.figure(figsize=figsize)
        sns.boxplot(data=df, x=column, y="price", order=median_order)
        save(name, title, rotation=rotation)

    # 4. Price by number of previous owners ("hand")
    plt.figure(figsize=(10, 6))
    sns.boxplot(data=df, x="hand", y="price", order=sorted(df["hand"].unique()))
    save("price_by_hand", "Price by Hand (Ownership Count)", xlabel="Hand")

    # 5. Correlation between the numeric columns (the heatmap shows which features move with the price)
    plt.figure(figsize=(8, 6))
    numeric = df[["year", "mileage", "price", "hand", "engine_liters", "horsepower"]]
    sns.heatmap(numeric.corr(), annot=True, cmap="coolwarm", fmt=".2f")
    save("correlation_heatmap", "Correlation Heatmap")

    # 6. Median price per model, and the 20 submodels with the highest median price
    plt.figure(figsize=(16, 6))
    by_model = df.groupby("model")["price"].median().sort_values(ascending=False)
    sns.barplot(x=by_model.index, y=by_model.values)
    save("price_by_model", "Median Price by Model", rotation=45)

    plt.figure(figsize=(14, 6))
    top_submodels = df.groupby("submodel")["price"].median().sort_values(ascending=False).head(20)
    sns.barplot(x=top_submodels.index, y=top_submodels.values)
    save("price_by_submodel_top20", "Top 20 Submodels by Median Price", rotation=45)

    # 7. How many listings per manufacturer have a known submodel (the rest are empty)
    plt.figure(figsize=(14, 6))
    coverage = df.groupby("manufacturer")["submodel"].apply(lambda s: s.notna().mean() * 100)
    sns.barplot(x=coverage.index, y=coverage.values)
    plt.ylim(0, 100)
    save("submodel_coverage_by_manufacturer", "Submodel Coverage by Manufacturer (%)",
         ylabel="Coverage (%)", rotation=45)

    # 8. Number of listings per year, and median price per year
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
