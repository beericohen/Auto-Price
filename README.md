# Auto-Price

**Estimate the market value of a used car in Israel, entirely in your browser.**

Live site: https://beericohen.github.io/Auto-Price/

You choose a car (manufacturer, model, trim, year, owners, mileage, engine...) and a neural network
trained on ~2,700 real Israeli listings returns an estimated price. There is no server and no backend:
the trained network is exported to JSON and runs in JavaScript on the visitor's device.

## What the site shows

- **Estimated price** with a ±MAE range (the model's average error)
- **Deal score** - compare a seller's asking price with the estimate (Buy / Sell modes)
- **Market position** - where the car sits compared to similar listings, on a price scatter chart
- **Similar cars** - the nearest real listings in the dataset
- **Why this price?** - a "receipt" showing how much each feature (year, mileage, trim...) moves the price
- **What-if simulator** - change year, owners or mileage and re-run the network instantly
- **Model facts** - cross-validation scores, feature importance and the network architecture

## How it works

```
data/autoboom_raw.csv
        |  clean_data.py      remove duplicates, old cars, outliers, rare models
        v
  clean listings
        |  eda.py             16 graphs  ->  graphs/
        |  preprocess.py      one-hot encoding + 0-1 scaling
        v
  numeric table
        |  train.py           MLPRegressor, random search + 5-fold cross-validation
        v
Models/MLPRegressor_tuned.pkl
        |  export_model.py    weights + data as JSON
        v
assets/data/model.json + dataset.json   ->   read by the website (assets/js/)
```

### Model results

| Metric (5-fold cross-validation) | Value |
|---|---|
| R² | 0.9053 |
| MAE (average error) | ₪7,973 |
| RMSE | ₪11,525 |

The final network has two hidden layers (128 and 64 neurons, ReLU) and is trained on the full dataset
after the hyper-parameters were chosen.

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
│   ├── js/model.js         runs the neural network in the browser
│   ├── js/chart.js         SVG scatter chart
│   ├── js/main.js          page logic (form, results, what-if, receipt)
│   ├── data/               model.json + dataset.json (created by export_model.py)
│   └── images/icon.png
├── src/                    the Python pipeline
│   ├── config.py           all file paths
|   ├── scraper.py          scrapes the data from autoboom
│   ├── clean_data.py       step 1
│   ├── eda.py              step 2
│   ├── preprocess.py       step 3
│   ├── train.py            step 4
│   ├── export_model.py     step 5
│   └── main.py             runs steps 1-5
├── data/                   raw listings + the scalers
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
Training takes a few minutes (30 hyper-parameter combinations x 5 folds).

To use new data, replace `data/autoboom_raw.csv`. Required columns:
`manufacturer, model, submodel, year, hand, mileage, engine_liters, horsepower, fuel, transmission, drive_type, body_color, price`.
Leave `engine_liters` and `horsepower` empty for electric cars.

## Limitations

- Estimates are not professional appraisals. The model does not know accident history, service records,
  condition, location or seller motivation.
- It only knows the 14 manufacturers and the models in the dataset; rare models were removed.
- Prices are asking prices from listings, not final sale prices.
- Scrapper is no longer working because the website is blocking it.

