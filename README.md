# Auto-Price

**Estimate the market value of a used car in Israel, entirely in your browser.**

Live site: https://beericohen.github.io/Auto-Price/

You choose a car (manufacturer, model, trim, year, owners, mileage, engine...) and a group of neural
networks trained on ~2,700 real Israeli listings returns an estimated price. There is no server and no
backend: the trained networks are exported to JSON and run in JavaScript on the visitor's device.

## What the site shows

- **Estimated price** with a ±MAE range (the model's average error)
- **Deal score** - compare a seller's asking price with the estimate (Buy / Sell modes)
- **Market position** - where the car sits compared to similar listings, on a price scatter chart
- **Similar cars** - the nearest real listings in the dataset
- **Why this price?** - a "receipt" showing how much each feature (year, mileage, trim...) moves the price
- **What-if simulator** - change year, owners or mileage and re-run the networks instantly
- **Model facts** - cross-validation scores, feature importance and the network architecture

## How it works

```
data/autoboom_raw.csv
        |  clean_data.py      remove duplicates, old cars, outliers, rare models
        v
  clean listings
        |  eda.py             16 graphs  ->  graphs/
        |  preprocess.py      one-hot encoding + "mileage per year" feature
        v
  numeric table
        |  train.py           random search (5-fold CV on the training part) + hold-out test
        |  model.py           5 neural networks that predict log(price), averaged
        v
Models/price_ensemble.pkl
        |  export_model.py    weights + data as JSON
        v
assets/data/model.json + dataset.json   ->   read by the website (assets/js/)
```

### Model results

| Metric (20% hold-out test set) | Value |
|---|---|
| R² | 0.9114 |
| MAE (average error) | ₪7,528 |
| RMSE | ₪11,472 |

The final model is an average of 5 networks. Each has two hidden layers (128 and 128 neurons, ReLU). 20% of the listings are kept aside as a test set that
tuning and training never see; the scores above are measured on it. The shipped model is then trained again on
the full dataset.

### How the model gets more out of the same data

The first version (one network predicting the price directly) scored R² 0.9053 / MAE ₪7,973.
Without adding a single listing, these changes improved it:

- **Predict log(price).** A ₪5,000 mistake matters far more on a ₪30k car than on a ₪300k car. Training on
  the logarithm of the price makes the network care about percentage error instead of shekels.
- **Average several networks.** Each network starts from different random weights and ends up a little
  different. Averaging 5 of them cancels out their individual mistakes, so one unlucky network can no longer
  drag the price in a wrong direction. The browser runs all 5 and averages them.
- **A new feature: mileage per year.** `mileage / (2026 - year + 1)` tells the network whether a car was
  driven a lot or a little *for its age*, which neither year nor mileage shows alone.
- **A wider hyper-parameter search.** More layer shapes and a wider range of regularisation.
- **Honest scoring (no data leakage).** Scaling is learned from the training rows only. The settings are tuned
  on 80% of the data and the score is measured on the other 20%, which tuning never touched. (Tuning on all
  the data and scoring on the same rows, even with different folds, gives slightly flattering numbers.)

More accuracy beyond this needs new information (for example last test date or the date the car went on the
road), not a bigger network: with ~2,700 listings and 117 models, a bigger network mostly memorises.

## Exploratory data analysis (EDA)

The dataset after cleaning: **2,696 listings**, 14 manufacturers, 117 models, years 2015-2026,
median price ₪78,958. All graphs are in [`graphs/`](graphs/).

### Prices are right-skewed
80% of the cars cost between about ₪39k and ₪129k; a few expensive cars stretch the tail.

![Price distribution](graphs/price_distribution.png)

### Newer cars cost more
Year has the strongest correlation with price (0.66). Mileage (-0.54) and number of owners (-0.41)
pull the price down; horsepower (0.52) and engine size (0.37) push it up.

![Correlation heatmap](graphs/correlation_heatmap.png)

![Median price by year](graphs/median_price_by_year.png)

![Price vs year](graphs/price_vs_year.png)

### Mileage lowers the price

![Price vs mileage](graphs/price_vs_mileage.png)

### The brand matters

![Price by manufacturer](graphs/price_by_manufacturer.png)

Other graphs: price by fuel, transmission, drive type, number of owners, model and submodel,
horsepower, engine size, and number of cars per year.

## Project structure

```
Auto-Price/
├── index.html              the website
├── assets/
│   ├── css/style.css       styling (dark / light theme)
│   ├── js/model.js         runs the neural networks in the browser
│   ├── js/chart.js         SVG scatter chart
│   ├── js/main.js          page logic (form, results, what-if, receipt)
│   ├── js/i18n.js          Hebrew texts for dataset values
│   ├── data/               model.json + dataset.json (created by export_model.py)
│   └── images/icon.png
├── src/                    the Python pipeline
│   ├── config.py           all file paths, column groups and model settings
│   ├── scraper.py          scraped the data from autoboom (no longer works)
│   ├── clean_data.py       step 1
│   ├── eda.py              step 2
│   ├── preprocess.py       step 3
│   ├── model.py            the price model (log price, 5 networks averaged, scaling inside)
│   ├── train.py            step 4
│   ├── export_model.py     step 5
│   └── main.py             runs steps 1-5
├── data/                   raw listings, cleaned listings, processed table
├── Models/                 trained model + its metrics
└── graphs/                 EDA images
```

## Run it locally

**The website** - any static server works (opening `index.html` directly will not load the JSON files):

```bash
python -m http.server 8000
# open http://localhost:8000
```

**Retrain the model:**

```bash
pip install -r requirements.txt
python src/main.py
```

This runs the whole pipeline and overwrites `graphs/`, `Models/` and `assets/data/`.
Training takes around 10 minutes on a single CPU core (30 hyper-parameter combinations x 5 folds on the training part, then
the final networks). Change `N_MODELS` in `src/config.py` to average more or fewer
networks (more networks = steadier prices, but a bigger `model.json`).

To use new data, replace `data/autoboom_raw.csv`. Required columns:
`manufacturer, model, submodel, year, hand, mileage, engine_liters, horsepower, fuel, transmission, drive_type, body_color, price`.
Leave `engine_liters` and `horsepower` empty for electric cars.

## Limitations

- Estimates are not professional appraisals. The model does not know accident history, service records,
  condition, location or seller motivation.
- It only knows the 14 manufacturers and the models in the dataset; rare models were removed.
- Prices are asking prices from listings, not final sale prices.
- The scraper is no longer working because the website is blocking it.

