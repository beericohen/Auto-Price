"""Central place for every file path used by the pipeline."""
import os

# Project root = one folder above src/
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DATA_DIR = os.path.join(ROOT, "data")
MODELS_DIR = os.path.join(ROOT, "Models")
GRAPHS_DIR = os.path.join(ROOT, "graphs")
SITE_DATA_DIR = os.path.join(ROOT, "assets", "data")  # JSON files read by the website

RAW_CSV = os.path.join(DATA_DIR, "autoboom_raw.csv")          # input: collected listings
CLEAN_CSV = os.path.join(DATA_DIR, "autoboom_clean.csv")      # after cleaning
PROCESSED_CSV = os.path.join(DATA_DIR, "preprocessing.csv")   # one-hot + scaled, ready for the model

# The scalers are now part of the trained model itself (see model.py), so there are no separate scaler files.
MODEL_PATH = os.path.join(MODELS_DIR, "price_ensemble.pkl")
METRICS_PATH = os.path.join(MODELS_DIR, "metrics.json")       # cross-validation scores

# "Mileage per year" is computed as mileage / (REFERENCE_YEAR - year + 1). The same value is exported
# to the website, so the browser computes the feature exactly like training did.
REFERENCE_YEAR = 2026

# How many neural networks are averaged. More networks = steadier prices, but a bigger model.json.
N_MODELS = 5
