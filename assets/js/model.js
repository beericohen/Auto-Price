/**
 * Runs the trained neural networks (exported from scikit-learn) inside the browser.
 *
 * It loads two files that src/export_model.py creates:
 *   assets/data/model.json    - weights of every network, scaling values, column order, validation scores
 *   assets/data/dataset.json  - the real listings, dropdown options and summary statistics
 * and exposes one global object, window.CarModel, that main.js uses.
 *
 * The prediction here must give the same price as model.predict() in Python, so every step below mirrors
 * the training code (see src/model.py and src/preprocess.py).
 */
(function () {
  const DATA_DIR = "assets/data/";

  // ---------- Neural network math ----------

  // The activation functions scikit-learn can use between layers. model.json says which one was trained.
  const ACTIVATIONS = {
    relu: (v) => (v < 0 ? 0 : v),
    tanh: (v) => Math.tanh(v),
    logistic: (v) => 1 / (1 + Math.exp(-v)),
    identity: (v) => v,
  };

  // Same as scikit-learn's MinMaxScaler: maps [min, max] to [0, 1]
  function minMaxScale(value, min, max) {
    return max === min ? 0 : (value - min) / (max - min);
  }

  // One fully connected layer: output[j] = bias[j] + sum over i of input[i] * weights[i][j]
  function denseLayer(input, weights, biases) {
    return biases.map((bias, j) => {
      let sum = bias;
      for (let i = 0; i < input.length; i++) {
        sum += input[i] * weights[i][j];
      }
      return sum;
    });
  }

  // Forward pass of ONE network: dense layer + activation for every hidden layer, a plain dense layer at the end
  function runNetwork(x, network, activationName) {
    const activation = ACTIVATIONS[activationName];
    if (!activation) throw new Error("Unsupported activation: " + activationName);

    let values = x;
    const lastLayer = network.weights.length - 1;
    for (let layer = 0; layer <= lastLayer; layer++) {
      values = denseLayer(values, network.weights[layer], network.biases[layer]);
      if (layer < lastLayer) values = values.map(activation);
    }
    return values[0]; // the output layer has a single neuron
  }

  // ---------- Small statistics helpers ----------

  // The most frequent value in a list (if two values are tied, the one counted first wins)
  function mode(list) {
    const counts = {};
    for (const value of list) {
      counts[value] = (counts[value] || 0) + 1;
    }
    let best = null;
    for (const value in counts) {
      if (best === null || counts[value] > counts[best]) best = value;
    }
    return best;
  }

  // The median of a list of numbers
  function median(list) {
    const sorted = [...list].sort((a, b) => a - b);
    if (!sorted.length) return 0;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  // The factors shown in the "Why this price?" receipt, with the text that describes a value of each one
  const RECEIPT_FACTORS = [
    { key: "year", label: "שנה", format: (v) => `${v}` },
    { key: "mileage", label: "קילומטראז'", format: (v) => `${Math.round(v).toLocaleString("en-US")} ק״מ` },
    { key: "submodel", label: "רמת גימור / תת־דגם", format: (v) => `${v}` },
    { key: "hand", label: "יד", format: (v) => `יד ${v}` },
    { key: "engine_liters", label: "נפח מנוע", format: (v) => `${(+v).toFixed(1)} ליטר` },
    { key: "horsepower", label: "כוח סוס", format: (v) => `${v} כ״ס` },
    { key: "fuel", label: "סוג דלק", format: (v) => window.HE.fuel[v] || v },
    { key: "transmission", label: "תיבת הילוכים", format: (v) => window.HE.transmission[v] || v },
    { key: "drive_type", label: "סוג הנעה", format: (v) => window.HE.drive_type[v] || v },
  ];

  // The numeric fields that "how similar is this listing to the user's car" is measured on
  const SIMILARITY_FIELDS = ["year", "mileage", "hand", "engine_liters", "horsepower"];

  class CarModel {
    constructor() {
      this.ready = this._load(); // main.js waits for this promise before it builds the page
    }

    async _load() {
      const [modelResponse, datasetResponse] = await Promise.all([
        fetch(DATA_DIR + "model.json", { cache: "no-store" }),
        fetch(DATA_DIR + "dataset.json", { cache: "no-store" }),
      ]);
      if (!modelResponse.ok || !datasetResponse.ok) {
        throw new Error(`Could not load model data (HTTP ${modelResponse.status}/${datasetResponse.status})`);
      }

      this.model = await modelResponse.json();
      const dataset = await datasetResponse.json();
      this.records = dataset.records;
      this.options = dataset.options;
      this.stats = dataset.stats;
      this.modelToSubmodels = dataset.model_to_submodels;
      this.manufacturerToModels = dataset.manufacturer_to_models;

      // Position of every input column, e.g. "fuel_Diesel" -> 87, so predict() can find it without searching
      this.featureIndex = {};
      this.model.feature_order.forEach((name, i) => { this.featureIndex[name] = i; });

      // How wide each numeric range is (used to compare listings on the same 0-1 scale)
      this.ranges = {};
      for (const field of SIMILARITY_FIELDS) {
        const values = this.records.map((r) => Number(r[field]));
        this.ranges[field] = Math.max(...values) - Math.min(...values) || 1;
      }
    }

    // ---------- Prediction ----------

    // Estimate the price of a car. Every network predicts, then the outputs are averaged.
    predict(inputs) {
      const m = this.model;

      // "Mileage per year" is not a form field, it is calculated the same way as in training
      const values = { ...inputs };
      const ageYears = Math.max(m.reference_year - Number(inputs.year), 0) + 1;
      values.km_per_year = Number(inputs.mileage) / ageYears;

      // Build the input vector: scaled numbers first, then a 1 for the chosen value of each text column
      const x = new Array(m.feature_order.length).fill(0);
      m.numeric_cols.forEach((col, i) => {
        const { data_min, data_max } = m.numeric_scaler;
        x[this.featureIndex[col]] = minMaxScale(Number(values[col]), data_min[i], data_max[i]);
      });
      for (const group of Object.keys(m.groups)) {
        const index = this.featureIndex[`${group}_${inputs[group]}`];
        if (index !== undefined) x[index] = 1;
      }

      // Average the networks' outputs
      const outputs = m.networks.map((network) => runNetwork(x, network, m.architecture.activation));
      const scaledPrice = outputs.reduce((sum, v) => sum + v, 0) / outputs.length;

      // The networks output a standardised log(price): undo the standardising, then the log
      return {
        scaledPrice,
        price: Math.exp(scaledPrice * m.target.std + m.target.mean),
      };
    }

    // ---------- Comparing with the real listings ----------

    // The listings with the same manufacturer and model
    _sameModel(inputs) {
      return this.records.filter((r) => r.manufacturer === inputs.manufacturer && r.model === inputs.model);
    }

    // The `limit` listings that are most similar to the user's car.
    // Distance = average difference of the numeric fields (each divided by its range), plus a small
    // penalty for every text field that is different.
    comparableRecords(inputs, limit = 6) {
      // Prefer the same model; if there is none, the same manufacturer; if there is none, everything
      const sameModel = this._sameModel(inputs);
      const sameManufacturer = this.records.filter((r) => r.manufacturer === inputs.manufacturer);
      const pool = sameModel.length ? sameModel : sameManufacturer.length ? sameManufacturer : this.records;

      return pool
        .map((r) => {
          let distance = 0;
          for (const field of SIMILARITY_FIELDS) {
            distance += Math.abs(Number(r[field]) - Number(inputs[field])) / this.ranges[field];
          }
          distance /= SIMILARITY_FIELDS.length;

          if (r.fuel !== inputs.fuel) distance += 0.08;
          if (r.transmission !== inputs.transmission) distance += 0.05;
          if (r.drive_type !== inputs.drive_type) distance += 0.05;
          if (r.submodel !== inputs.submodel) distance += 0.04;

          return { ...r, _distance: distance };
        })
        .sort((a, b) => a._distance - b._distance)
        .slice(0, limit);
    }

    // Where the estimated price sits among the listings: the percentage of listings that are cheaper.
    // Needs at least 8 listings of the same model to be meaningful, otherwise all listings are used.
    marketPosition(inputs, price) {
      const sameModel = this._sameModel(inputs);
      const enoughData = sameModel.length >= 8;
      const pool = enoughData ? sameModel : this.records;
      const cheaperCount = pool.filter((r) => r.price < price).length;

      return {
        percentile: Math.round((cheaperCount / pool.length) * 100),
        count: pool.length,
        scope: enoughData ? `${inputs.manufacturer} ${inputs.model}` : "כל מאגר הנתונים",
        comparableCount: sameModel.length,
      };
    }

    // How well the dataset covers this car: many listings of the model AND close neighbours = a reliable estimate
    coverage(inputs) {
      const sameModelCount = this._sameModel(inputs).length;
      const nearest = this.comparableRecords(inputs, Math.min(12, this.records.length));
      const averageDistance = nearest.length
        ? nearest.reduce((sum, r) => sum + r._distance, 0) / nearest.length
        : 1;

      let level = "Limited";
      if (sameModelCount >= 20 && averageDistance < 0.16) level = "High";
      else if (sameModelCount >= 8 && averageDistance < 0.28) level = "Medium";

      return { level, count: sameModelCount, avgDistance: averageDistance };
    }

    // ---------- "Why this price?" ----------

    // A "typical" car of the same model (the most common text values, the median numbers).
    // It is the starting point of the price breakdown.
    referenceProfile(inputs) {
      const sameModel = this._sameModel(inputs);
      const scoped = sameModel.length >= 5;
      const pool = scoped ? sameModel : this.records;
      const column = (key) => pool.map((r) => r[key]);

      return {
        manufacturer: inputs.manufacturer,
        model: inputs.model,
        submodel: mode(column("submodel")),
        fuel: mode(column("fuel")),
        transmission: mode(column("transmission")),
        drive_type: mode(column("drive_type")),
        year: Math.round(median(column("year"))),
        hand: Math.round(median(column("hand"))),
        engine_liters: median(column("engine_liters")),
        horsepower: Math.round(median(column("horsepower"))),
        mileage: Math.round(median(column("mileage"))),
        _scoped: scoped, // true = based on this model's own listings, false = on the whole dataset
      };
    }

    /**
     * Breaks the price down: start from the typical car, change ONE factor at a time to the user's value,
     * and run the real network again to see how much that single change moves the price.
     * Every number is a real prediction, not an invented split. Because the network is non-linear the
     * changes do not add up exactly to (price - base price); the leftover is returned as `residual`.
     */
    explainPrice(inputs, actualPrice) {
      const reference = this.referenceProfile(inputs);
      const basePrice = Math.max(0, this.predict(reference).price);

      const items = RECEIPT_FACTORS
        .map((factor) => {
          if (inputs[factor.key] === reference[factor.key]) return null; // same as the typical car: no effect

          const changedPrice = Math.max(0, this.predict({ ...reference, [factor.key]: inputs[factor.key] }).price);
          const delta = changedPrice - basePrice;
          if (Math.abs(delta) < 1) return null; // less than 1 shekel: not worth a line

          return {
            key: factor.key,
            label: factor.label,
            fromLabel: factor.format(reference[factor.key]),
            toLabel: factor.format(inputs[factor.key]),
            delta,
          };
        })
        .filter(Boolean)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)); // biggest effect first

      const explainedTotal = basePrice + items.reduce((sum, item) => sum + item.delta, 0);

      return {
        baseline: reference,
        basePrice,
        items,
        explainedTotal,
        residual: actualPrice - explainedTotal,
        actualPrice,
      };
    }
  }

  window.CarModel = new CarModel();
})();
