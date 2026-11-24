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

FEATURES_SCALER = os.path.join(DATA_DIR, "scaler.pkl")        # scales year/hand/engine/hp/mileage
PRICE_SCALER = os.path.join(DATA_DIR, "minmax_scaler.pkl")    # scales the price (target)

MODEL_PATH = os.path.join(MODELS_DIR, "MLPRegressor_tuned.pkl")
METRICS_PATH = os.path.join(MODELS_DIR, "metrics.json")       # cross-validation scores
