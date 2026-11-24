"""Runs the whole pipeline: raw CSV -> clean data -> graphs -> trained model -> website JSON."""
from clean_data import clean_data
from eda import eda
from preprocess import preprocess
from train import train
from export_model import export_model

if __name__ == "__main__":
    clean_data()
    eda()
    preprocess()
    train()
    export_model()
