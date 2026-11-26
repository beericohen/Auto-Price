/**
 * Runs the trained neural networks (exported from scikit-learn) inside the browser.
 * Loads assets/data/model.json (weights) and assets/data/dataset.json (listings),
 * then exposes one global object: window.CarModel.
 */
(function () {
  const DATA_DIR = "assets/data/";

  // Linear scaling function matching scikit-learn's MinMaxScaler
  const linScale = (v, min, max) => max === min ? 0 : (v - min) / (max - min);
  
  // Activation functions used between the layers (the training script chooses which one;
  // the choice is stored in model.json as architecture.activation)
  const ACTIVATIONS = {
    relu: v => v < 0 ? 0 : v,
    tanh: v => Math.tanh(v),
    logistic: v => 1 / (1 + Math.exp(-v)),
    identity: v => v
  };
  function activate(vec, name) {
    const fn = ACTIVATIONS[name];
    if (!fn) throw new Error("Unsupported activation: " + name);
    for (let i = 0; i < vec.length; i++) {
        vec[i] = fn(vec[i]);
    }
    return vec;
  }
  
  // Dense (fully connected) layer math implementation
  function dense(x, W, b) { 
    const out = new Array(b.length).fill(0); 
    for (let j = 0; j < b.length; j++) {
        let sum = b[j]; // Start with the bias
        for (let i = 0; i < x.length; i++) {
            sum += x[i] * W[i][j]; // Add weight * input
        }
        out[j] = sum;
    } 
    return out; 
  }

  class CarModel {
    constructor(){ 
        this.ready = this._load(); 
    }

    // Load the model weights and the dataset JSON files
    async _load(){
      const [modelRes, datasetRes] = await Promise.all([
        fetch(DATA_DIR + "model.json", { cache: "no-store" }),
        fetch(DATA_DIR + "dataset.json", { cache: "no-store" })
      ]);
      if (!modelRes.ok || !datasetRes.ok) {
        throw new Error(`Could not load model data (HTTP ${modelRes.status}/${datasetRes.status})`);
      }

      this.model = await modelRes.json();
      this.dataset = await datasetRes.json();
      this.options = this.dataset.options; 
      this.records = this.dataset.records; 
      this.stats = this.dataset.stats;
      this.modelToManufacturer = this.dataset.model_to_manufacturer;
      this.modelToSubmodels = this.dataset.model_to_submodels;
      this.manufacturerToModels = this.dataset.manufacturer_to_models;
      this.validation = this.model.validation;
      
      this.meta = {
          hiddenLayers: this.model.architecture.hidden_layer_sizes,
          networkCount: this.model.architecture.n_networks,
          activation: this.model.architecture.activation,
          nFeatures: this.model.feature_order.length,
          nRows: this.stats.n_rows,
          validation: this.validation,
          groups: this.model.groups,
          trainedAt: this.model.trained_at,
          featureImportance: this.model.feature_importance,
          featureImportanceMethod: this.model.feature_importance_method
      };
      
      this.datasetStats = this._stats(); 
      return true;
    }

    // Run inference (prediction): every network predicts, then the results are averaged
    predict(inputs){
      const m = this.model;

      // Values the network was trained on: the form inputs plus "mileage per year",
      // calculated exactly like in training (mileage / (reference year - year + 1))
      const values = { ...inputs };
      const ageYears = Math.max(m.reference_year - Number(inputs.year), 0) + 1;
      values.km_per_year = Number(inputs.mileage) / ageYears;

      // Scale numeric inputs
      const ns = {};
      m.numeric_cols.forEach((c, i) => {
          ns[c] = linScale(Number(values[c]), m.numeric_scaler.data_min[i], m.numeric_scaler.data_max[i]);
      });

      // Build the input vector mapping categorical/one-hot variables
      const x = new Array(m.feature_order.length).fill(0);
      m.feature_order.forEach((col, i) => {
          if (m.numeric_cols.includes(col)) {
              x[i] = ns[col];
              return;
          }
          for (const g of Object.keys(m.groups)) {
              const prefix = g + "_";
              if (col.startsWith(prefix)) {
                  if (inputs[g] === col.slice(prefix.length)) {
                      x[i] = 1;
                  }
                  return;
              }
          }
      });

      // Forward pass through every network, then average their outputs
      let sum = 0;
      m.networks.forEach(net => {
          let a = x;
          for (let l = 0; l < net.weights.length; l++) {
              a = dense(a, net.weights[l], net.biases[l]);
              if (l < net.weights.length - 1) {
                  a = activate(a, m.architecture.activation);
              }
          }
          sum += a[0];
      });
      const scaledPrice = sum / m.networks.length;

      // The networks output a standardised log(price): undo the standardising, then the log
      return {
          scaledPrice,
          price: Math.exp(scaledPrice * m.target.std + m.target.mean)
      };
    }

    // Find similar cars based on distance metrics
    comparableRecords(inputs, limit = 6){
      const exact = this.records.filter(r => r.manufacturer === inputs.manufacturer && r.model === inputs.model);
      const pool = exact.length ? exact : this.records.filter(r => r.manufacturer === inputs.manufacturer);
      const source = pool.length ? pool : this.records;
      
      const keys = ["year", "mileage", "hand", "engine_liters", "horsepower"];
      const ranges = {};
      
      keys.forEach(k => {
          const v = this.records.map(r => Number(r[k]));
          ranges[k] = Math.max(...v) - Math.min(...v) || 1;
      });
      
      // Calculate a distance score for each comparable car
      return source.map(r => {
          let d = 0;
          keys.forEach(k => {
              d += Math.abs(Number(r[k]) - Number(inputs[k])) / ranges[k];
          });
          d /= keys.length;
          
          if (r.fuel !== inputs.fuel) d += 0.08;
          if (r.transmission !== inputs.transmission) d += 0.05;
          if (r.drive_type !== inputs.drive_type) d += 0.05;
          if (r.submodel !== inputs.submodel) d += 0.04;
          
          return { ...r, _distance: d };
      }).sort((a, b) => a._distance - b._distance).slice(0, limit);
    }

    // Determine how the car sits compared to market data
    marketPosition(inputs, price){
      const same = this.records.filter(r => r.manufacturer === inputs.manufacturer && r.model === inputs.model);
      const pool = same.length >= 8 ? same : this.records;
      const lowerPricedCount = pool.filter(r => r.price < price).length;
      
      return {
          percentile: Math.round((lowerPricedCount / pool.length) * 100),
          count: pool.length,
          scope: same.length >= 8 ? `${inputs.manufacturer} ${inputs.model}` : "כל מאגר הנתונים",
          comparableCount: same.length
      };
    }

    // Determine reliability based on dataset representation
    coverage(inputs){
      const same = this.records.filter(r => r.manufacturer === inputs.manufacturer && r.model === inputs.model);
      const nearest = this.comparableRecords(inputs, Math.min(12, this.records.length));
      
      let totalDistance = 0;
      nearest.forEach(r => totalDistance += r._distance);
      const d = nearest.length ? (totalDistance / nearest.length) : 1;
      
      let level = "Limited"; 
      if (same.length >= 20 && d < 0.16) {
          level = "High";
      } else if (same.length >= 8 && d < 0.28) {
          level = "Medium";
      }
      
      return { level, count: same.length, avgDistance: d };
    }

    // Most frequent value in an array (used to build a "typical" baseline car)
    _mode(arr){
      const c = {};
      arr.forEach(v => { c[v] = (c[v] || 0) + 1; });
      let best = null, bestCount = -1;
      for (const k in c) {
        if (c[k] > bestCount) { best = k; bestCount = c[k]; }
      }
      return best;
    }

    // Median value in a numeric array
    _median(arr){
      const s = [...arr].sort((a, b) => a - b);
      const n = s.length;
      if (!n) return 0;
      const mid = Math.floor(n / 2);
      return n % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    }

    // Build a "typical" reference car for the same manufacturer/model, used
    // as the baseline for the price-breakdown receipt.
    referenceProfile(inputs){
      const same = this.records.filter(r => r.manufacturer === inputs.manufacturer && r.model === inputs.model);
      const pool = same.length >= 5 ? same : this.records;

      return {
        manufacturer: inputs.manufacturer,
        model: inputs.model,
        submodel: this._mode(pool.map(r => r.submodel)),
        fuel: this._mode(pool.map(r => r.fuel)),
        transmission: this._mode(pool.map(r => r.transmission)),
        drive_type: this._mode(pool.map(r => r.drive_type)),
        year: Math.round(this._median(pool.map(r => r.year))),
        hand: Math.round(this._median(pool.map(r => r.hand))),
        engine_liters: this._median(pool.map(r => r.engine_liters)),
        horsepower: Math.round(this._median(pool.map(r => r.horsepower))),
        mileage: Math.round(this._median(pool.map(r => r.mileage))),
        _scoped: same.length >= 5,
        _poolSize: pool.length
      };
    }

    /**
     * "Why this price?" receipt.
     * Starts from a typical car for the same manufacturer/model (the
     * baseline), then swaps in the actual value of one factor at a time and
     * re-runs the real exported network to see how much that single change
     * moves the price versus the baseline. Every number here is a genuine
     * prediction from the network, not a fabricated split — but because the
     * network is non-linear, the individual deltas won't sum to exactly
     * (actual price − base price); the leftover is reported as `residual`.
     */
    explainPrice(inputs, actualPrice){
      const ref = this.referenceProfile(inputs);
      const basePrice = Math.max(0, this.predict(ref).price);

      const FACTORS = [
        { key: "year", label: "שנה", fmt: v => `${v}` },
        { key: "mileage", label: "קילומטראז'", fmt: v => `${Math.round(v).toLocaleString("en-US")} ק״מ` },
        { key: "submodel", label: "רמת גימור / תת־דגם", fmt: v => `${v}` },
        { key: "hand", label: "יד", fmt: v => `יד ${v}` },
        { key: "engine_liters", label: "נפח מנוע", fmt: v => `${(+v).toFixed(1)} ליטר` },
        { key: "horsepower", label: "כוח סוס", fmt: v => `${v} כ״ס` },
        { key: "fuel", label: "סוג דלק", fmt: v => (window.HE.fuel[v] || v) },
        { key: "transmission", label: "תיבת הילוכים", fmt: v => (window.HE.transmission[v] || v) },
        { key: "drive_type", label: "סוג הנעה", fmt: v => (window.HE.drive_type[v] || v) }
      ];

      const items = FACTORS.map(f => {
        if (inputs[f.key] === ref[f.key]) return null;
        const swappedPrice = Math.max(0, this.predict({ ...ref, [f.key]: inputs[f.key] }).price);
        const delta = swappedPrice - basePrice;
        if (Math.abs(delta) < 1) return null;
        return {
          key: f.key,
          label: f.label,
          fromLabel: f.fmt(ref[f.key]),
          toLabel: f.fmt(inputs[f.key]),
          delta
        };
      }).filter(Boolean).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

      const explainedTotal = basePrice + items.reduce((s, i) => s + i.delta, 0);

      return {
        baseline: ref,
        basePrice,
        items,
        explainedTotal,
        residual: actualPrice - explainedTotal,
        actualPrice
      };
    }

    // Generate summary stats for the dashboard view
    _stats(){
      const r = this.records;
      const prices = r.map(x => x.price).sort((a, b) => a - b);
      
      const med = this._median(prices);
      
      const uniq = k => new Set(r.map(x => x[k])).size;
      const avg = k => r.reduce((sum, x) => sum + Number(x[k]), 0) / r.length;
      
      const count = k => r.reduce((map, x) => {
          map[x[k]] = (map[x[k]] || 0) + 1;
          return map;
      }, {});
      
      const top = k => Object.entries(count(k))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6);
          
      return {
          vehicles: r.length,
          manufacturers: uniq("manufacturer"),
          models: uniq("model"),
          averagePrice: avg("price"),
          medianPrice: med,
          averageMileage: avg("mileage"),
          priceMin: Math.min(...prices),
          priceMax: Math.max(...prices),
          topManufacturers: top("manufacturer"),
          topYears: top("year")
      };
    }
  }
  
  window.CarModel = new CarModel();
})();