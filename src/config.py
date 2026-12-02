"""Settings shared by every step of the pipeline: file paths and a few constants.

Keeping them in one place means a path or a column name is never typed twice.
"""
import os
import datetime

# ---------- Folders ----------
# The project root is the folder above src/
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DATA_DIR = os.path.join(ROOT, "data")
MODELS_DIR = os.path.join(ROOT, "Models")
GRAPHS_DIR = os.path.join(ROOT, "graphs")
SITE_DATA_DIR = os.path.join(ROOT, "assets", "data")  # JSON files that the website loads

# ---------- Files ----------
RAW_CSV = os.path.join(DATA_DIR, "autoboom_raw.csv")         # input: the collected listings
CLEAN_CSV = os.path.join(DATA_DIR, "autoboom_clean.csv")     # after clean_data.py
PROCESSED_CSV = os.path.join(DATA_DIR, "preprocessing.csv")  # after preprocess.py (one-hot encoded)

# The scaling is stored inside the trained model itself (see model.py), so there are no separate scaler files.
MODEL_PATH = os.path.join(MODELS_DIR, "price_ensemble.pkl")
METRICS_PATH = os.path.join(MODELS_DIR, "metrics.json")      # scores on the hold-out test set

# ---------- Model settings ----------
# Share of the cars kept aside as a test set. Tuning and training never see them; they are only used for the final score.
TEST_SIZE = 0.2

# How many neural networks are averaged. More networks = steadier prices, but a bigger model.json.
N_MODELS = 5

# "Mileage per year" is mileage / (REFERENCE_YEAR - year + 1). The same number is exported to the website,
# so the browser computes this feature exactly like the training code did.
REFERENCE_YEAR = int(datetime.datetime.now().year)

# ---------- Column groups ----------
# Numeric columns: the only ones that get scaled (inside model.py). Everything else is a 0/1 one-hot column.
NUMERIC_COLS = ["year", "hand", "engine_liters", "horsepower", "mileage", "km_per_year"]

# Text columns that become one-hot columns, e.g. the value "Diesel" in "fuel" becomes the column "fuel_Diesel".
CATEGORY_COLS = ["manufacturer", "submodel", "model", "fuel", "transmission", "drive_type"]
