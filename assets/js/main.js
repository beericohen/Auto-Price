/**
 * Page logic: fills the form, runs the model when the form is submitted and draws the results
 * (price, market position, similar cars, deal score, "why this price?", what-if sliders).
 *
 * The neural network lives in model.js (window.CarModel), the scatter chart in chart.js, and the
 * Hebrew names of dataset values in i18n.js. This file only connects them to the page.
 * (It is loaded with type="module", so it starts after the page has been parsed.)
 */

const M = window.CarModel;

// ---------- Small helpers ----------

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

// \u2066 ... \u2069 keep "₪" and the digits in the right order inside the right-to-left Hebrew text
const money = (n) => `\u2066₪${Math.round(n).toLocaleString("en-US")}\u2069`;
const moneySigned = (n) =>
  `\u2066${n > 0 ? "+" : n < 0 ? "\u2212" : "±"}₪${Math.round(Math.abs(n)).toLocaleString("en-US")}\u2069`;
const whole = (n) => Math.round(n).toLocaleString("en-US");

// What the page remembers about the last valuation (the what-if sliders compare against it)
const state = { lastInputs: null, lastPrice: null, mode: "buy" };

// Put a list of options into a <select>. `labels` optionally translates a value to the text shown.
function fillSelect(select, values, placeholder, labels) {
  select.innerHTML = "";
  if (placeholder) {
    const option = document.createElement("option");
    option.textContent = placeholder;
    option.value = "";
    option.disabled = true;
    option.selected = true;
    select.append(option);
  }
  for (const value of values) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = (labels && labels[value]) || value;
    select.append(option);
  }
}

// Colour the filled part of a range slider (CSS reads the --fill variable)
function setupSliderFill(input) {
  const paint = () => {
    const percentage = ((input.value - input.min) / (input.max - input.min)) * 100;
    input.style.setProperty("--fill", `${percentage}%`);
  };
  input.addEventListener("input", paint);
  paint();
}

// A range slider with a text next to it that always shows its current value
function setupSlider(inputSelector, outputSelector, format) {
  const input = $(inputSelector);
  const output = $(outputSelector);
  const showValue = () => { output.textContent = format(input.value); };
  setupSliderFill(input);
  input.addEventListener("input", showValue);
  showValue();
  return input;
}

// Count a number up (or down) to its new value in 650 ms
function animateNumber(element, to, duration = 650) {
  const from = Number(element.dataset.value || 0);
  const start = performance.now();

  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3); // fast at first, slow at the end
    element.textContent = whole(from + (to - from) * eased);

    if (progress < 1) {
      requestAnimationFrame(step);
    } else {
      element.dataset.value = to;
    }
  };
  requestAnimationFrame(step);
}

// Play a CSS animation again: remove the class, force the browser to notice, add it back
function replayAnimation(element, className) {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

// ---------- Theme (dark / light) ----------
// The saved theme is applied by a tiny script in index.html's <head>, so the page never flashes the wrong colours.

function setupTheme() {
  $("#theme-toggle").addEventListener("click", () => {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("autoprice-theme", next); } catch (e) { /* storage can be blocked: ignore */ }
  });
}

// ---------- The 3-step form ----------

function setupStepper() {
  const steps = $$(".form-step");
  const dots = $$(".step-dot");
  const panel = $("#valuation-form");
  let current = 1;

  // Step 1 needs the manufacturer, model and submodel before the user can move on
  const canLeave = (step) => step !== 1 || !!($("#f-manufacturer").value && $("#f-model").value && $("#f-submodel").value);

  function render(direction) {
    steps.forEach((step) => {
      const n = +step.dataset.step;
      step.classList.toggle("is-active", n === current);
      step.classList.toggle("dir-back", n === current && direction === "back");
    });
    dots.forEach((dot) => {
      const n = +dot.dataset.dot;
      dot.classList.toggle("active", n === current);
      dot.classList.toggle("done", n < current);
      dot.setAttribute("aria-selected", n === current ? "true" : "false");
    });
    $("#step-bar-fill").style.width = `${(current / steps.length) * 100}%`;
  }

  function goTo(step, direction) {
    if (step > current && !canLeave(current)) {
      $("#load-status").textContent = "בחרו קודם יצרן, דגם ותת־דגם.";
      replayAnimation(panel, "shake");
      return;
    }
    $("#load-status").textContent = "";
    current = step;
    render(direction);
  }

  $$(".step-next").forEach((button) => { button.onclick = () => goTo(+button.dataset.goto, "next"); });
  $$(".step-back").forEach((button) => { button.onclick = () => goTo(+button.dataset.goto, "back"); });
  dots.forEach((dot) => {
    dot.onclick = () => goTo(+dot.dataset.dot, +dot.dataset.dot < current ? "back" : "next");
    dot.onkeydown = (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        dot.onclick();
      }
    };
  });

  render();
}

// ---------- Form fields ----------

// Read everything the user chose, in the same format the model expects
function readForm() {
  return {
    manufacturer: $("#f-manufacturer").value,
    model: $("#f-model").value,
    submodel: $("#f-submodel").value,
    fuel: $("#f-fuel").value,
    transmission: $("#f-transmission").value,
    drive_type: $("#f-drive").value,
    year: +$("#f-year").value,
    hand: +$("#f-hand").value,
    engine_liters: +$("#f-engine").value,
    horsepower: +$("#f-horsepower").value,
    mileage: +$("#f-mileage").value,
  };
}

function setupFormFields() {
  const manufacturer = $("#f-manufacturer");
  const model = $("#f-model");
  const submodel = $("#f-submodel");

  fillSelect(manufacturer, M.options.manufacturer, "בחרו יצרן");
  fillSelect($("#f-fuel"), M.options.fuel, null, window.HE.fuel);
  fillSelect($("#f-transmission"), M.options.transmission, null, window.HE.transmission);
  fillSelect($("#f-drive"), M.options.drive_type, null, window.HE.drive_type);

  // Model and submodel stay disabled until the choice before them is made
  fillSelect(model, [], "בחרו קודם יצרן");
  fillSelect(submodel, [], "בחרו קודם דגם");
  model.disabled = true;
  submodel.disabled = true;

  // Cascading dropdowns: manufacturer -> its models -> that model's submodels
  manufacturer.addEventListener("change", () => {
    const models = M.manufacturerToModels[manufacturer.value] || [];
    fillSelect(model, models, "בחרו דגם");
    model.disabled = models.length === 0;
    fillSelect(submodel, [], "בחרו קודם דגם");
    submodel.disabled = true;
  });
  model.addEventListener("change", () => {
    const submodels = M.modelToSubmodels[model.value] || [];
    fillSelect(submodel, submodels, "בחרו תת־דגם");
    submodel.disabled = submodels.length === 0;
  });

  // Sliders: [input, the text that shows its value, how to write the value]
  setupSlider("#f-year", '[data-out-for="f-year"]', (v) => v);
  setupSlider("#f-hand", '[data-out-for="f-hand"]', (v) => `יד ${v}`);
  setupSlider("#f-mileage", '[data-out-for="f-mileage"]', (v) => `${whole(v)} ק״מ`);
  setupSlider("#f-engine", '[data-out-for="f-engine"]', (v) => `${(+v).toFixed(1)} ליטר`);
  setupSlider("#f-horsepower", '[data-out-for="f-horsepower"]', (v) => `${v} כ״ס`);

  // Buy / sell switch: only the text of the submit button changes
  $$(".mode-toggle button").forEach((button) => {
    button.onclick = () => {
      $$(".mode-toggle button").forEach((b) => b.classList.remove("active"));
      button.classList.add("active");
      state.mode = button.dataset.mode;
      $("#submit-label").textContent = state.mode === "buy" ? "חישוב שווי שוק" : "חישוב מחיר מבוקש";
    };
  });
}

// ---------- Static parts of the page (do not depend on the user's car) ----------

// Horizontal bars, e.g. the most common manufacturers. `rows` is a list of [name, count].
function renderBars(selector, rows) {
  if (!rows.length) {
    $(selector).innerHTML = "<p>אין נתונים זמינים.</p>";
    return;
  }
  const max = Math.max(...rows.map(([, count]) => count)) || 1;
  $(selector).innerHTML = rows
    .map(([name, count]) => `
      <div class="bar-row">
        <span>${name}</span>
        <div><i style="width:${(count / max) * 100}%"></i></div>
        <b>${count}</b>
      </div>
    `)
    .join("");
}

// The "dataset at a glance" section (the numbers were calculated by export_model.py)
function renderDashboard() {
  const stats = M.stats;
  $("#dash-vehicles").textContent = whole(stats.n_rows);
  $("#dash-makers").textContent = whole(stats.manufacturer_count);
  $("#dash-models").textContent = whole(stats.model_count);
  $("#dash-median").textContent = money(stats.median_price);
  $("#dash-average").textContent = money(stats.average_price);
  $("#dash-mileage").textContent = whole(stats.average_mileage) + " ק״מ";

  renderBars("#maker-bars", stats.top_manufacturers);
  renderBars("#year-bars", [...stats.top_years].sort((a, b) => +a[0] - +b[0])); // oldest year first
}

// The "model" section: validation scores, architecture and feature importance
function renderModelFacts() {
  const { validation, architecture, feature_order, feature_importance, trained_at } = M.model;

  $("#stat-r2").textContent = validation.r2.toFixed(4);
  $("#stat-mae").textContent = money(validation.mae);
  $("#stat-rmse").textContent = money(validation.rmse);
  $("#stat-rows").textContent = whole(M.stats.n_rows);

  $("#stat-features").textContent = feature_order.length;
  $("#stat-hidden-1").textContent = architecture.hidden_layer_sizes[0];
  $("#stat-hidden-2").textContent = architecture.hidden_layer_sizes[1];
  $("#stat-networks").textContent = architecture.n_networks;
  $$(".stat-activation").forEach((element) => {
    element.textContent = architecture.activation === "relu" ? "ReLU" : architecture.activation;
  });

  const trainedAt = new Date(trained_at + "T00:00:00");
  $("#stat-trained").textContent = trainedAt.toLocaleDateString("he-IL", { year: "numeric", month: "short", day: "numeric" });

  $("#importance-method").textContent = window.HE.importanceMethod;
  $("#importance-bars").innerHTML = feature_importance
    .map((item) => `
      <div class="imp-row">
        <span>${window.HE.importance[item.key] || item.label}</span>
        <div class="imp-track"><i class="imp-fill" style="--pct:${item.pct}%"></i></div>
        <b>${item.pct}%</b>
      </div>
    `)
    .join("");
}

// ---------- Showing the result of a valuation ----------

// Compare the seller's asking price with the estimate.
// score: 100 = very cheap, 0 = very expensive. The label depends on asking price / estimate.
function dealScore(estimate, asking) {
  const ratio = asking / estimate;
  const score = Math.max(0, Math.min(100, Math.round(100 - (ratio - 0.7) * 100)));

  if (ratio <= 0.9) return { score, label: "עסקה מצוינת", cls: "good" };
  if (ratio <= 1.05) return { score, label: "מחיר הוגן", cls: "fair" };
  return { score, label: "ייתכן שהמחיר מופרז", cls: "bad" };
}

// The price, and the range of +/- the model's average error (MAE) around it
function showPrice(price) {
  const mae = M.model.validation.mae;

  animateNumber($("#price-value"), price);
  replayAnimation($("#price-value"), "bump");
  $("#range-low").textContent = money(Math.max(0, price - mae));
  $("#range-high").textContent = money(price + mae);
}

// "Where does the car stand among the listings?" (the percentage bar)
function showMarketPosition(xs, price) {
  const position = M.marketPosition(xs, price);

  $("#percentile").textContent = position.percentile;
  $("#position-marker").style.insetInlineStart = `${position.percentile}%`;
  $("#position-scope").textContent = position.scope;
  $("#position-title").textContent =
    position.percentile >= 70 ? "מחיר גבוה מרוב המודעות הדומות"
    : position.percentile <= 30 ? "מחיר נמוך מרוב המודעות הדומות"
    : "באמצע השוק";
  $("#position-text").textContent = `הרכב שלכם יקר מ-${position.percentile}% מתוך ${whole(position.count)} מודעות (${position.scope}).`;
  $("#market-summary").textContent = `${position.comparableCount} מודעות ${xs.manufacturer} ${xs.model} זמינות להשוואה.`;
}

// How reliable the estimate is, based on how many similar listings exist
function showCoverage(xs) {
  const coverage = M.coverage(xs);
  const fillPercent = { High: 90, Medium: 65, Limited: 35 }[coverage.level];

  $("#coverage-level").textContent = window.HE.coverage[coverage.level] || coverage.level;
  $("#coverage-fill").style.width = fillPercent + "%";
  // colour + number for the meter (the level is also written in words next to it)
  const coverageMeter = $("#coverage-meter");
  coverageMeter.dataset.level = { High: "high", Medium: "mid", Limited: "low" }[coverage.level];
  coverageMeter.setAttribute("aria-valuenow", fillPercent);
  $("#coverage-text").textContent = coverage.count
    ? `נמצאו ${coverage.count} מודעות ${xs.manufacturer} ${xs.model} תואמות; המהימנות משקפת כיסוי ודמיון במאגר, ולא רווח סמך סטטיסטי.`
    : "לא נמצאו מודעות תואמות לדגם, ולכן הכיסוי מוגבל.";
}

// The nearest real listings
function showSimilarCars(xs, price) {
  const rows = M.comparableRecords(xs, 6);
  const grid = $("#similar-grid");
  grid.innerHTML = "";

  if (!rows.length) {
    grid.innerHTML = '<div class="empty-card ds-card">לא נמצאו רכבים דומים במאגר הנתונים.</div>';
    return;
  }

  for (const car of rows) {
    const difference = Math.round(car.price - price);
    const card = document.createElement("article");
    card.className = "similar-card ds-card";
    card.innerHTML = `
      <div class="similar-title">
        <strong>${car.manufacturer} ${car.model}</strong>
        <span>${car.year}</span>
      </div>
      <div class="similar-meta">
        ${car.submodel} · ${whole(car.mileage)} ק״מ · יד ${car.hand}
      </div>
      <div class="similar-bottom">
        <strong>${money(car.price)}</strong>
        <span class="${difference >= 0 ? "above" : "below"}"><bdi dir="ltr">${moneySigned(difference)}</bdi> לעומת ההערכה</span>
      </div>
    `;
    grid.append(card);
  }
}

// The deal score is shown only if the user typed the seller's asking price
function showDealScore(price) {
  const asking = +$("#f-asking").value;
  const card = $("#deal-card");

  if (!(asking > 0)) {
    card.hidden = true;
    return;
  }

  const deal = dealScore(price, asking);
  const percentDifference = Math.round((Math.abs(price - asking) / price) * 100);

  card.hidden = false;
  card.className = "deal-card " + deal.cls;
  $("#deal-score").textContent = deal.score + " / 100";
  $("#deal-label").textContent = deal.label;
  $("#deal-fill").style.width = deal.score + "%";
  $("#deal-meter").dataset.level = { good: "high", fair: "mid", bad: "low" }[deal.cls];
  $("#deal-meter").setAttribute("aria-valuenow", deal.score);
  $("#deal-explain").textContent =
    `המוכר מבקש ${money(asking)} — ${percentDifference}% ${asking < price ? "מתחת" : "מעל"} להערכת המודל.`;
}

// "Why this price?" - one line per factor, each one is a real re-run of the network
function showReceipt(xs, price) {
  const explanation = M.explainPrice(xs, price);

  $("#receipt-empty").hidden = true;
  $("#receipt").hidden = false;

  $("#receipt-car").textContent = `${xs.manufacturer} ${xs.model} ${xs.submodel}`;
  $("#receipt-date").textContent = new Date().toLocaleDateString("he-IL", { year: "numeric", month: "short", day: "numeric" });
  $("#receipt-base-value").textContent = money(explanation.basePrice);
  $("#receipt-base-note").textContent = explanation.baseline._scoped
    ? `(${xs.manufacturer} ${xs.model} טיפוסי)`
    : "(רכב טיפוסי במאגר)";

  // The single-factor changes do not add up exactly (the network is not linear), so the
  // leftover is shown as one more line - unless it is tiny
  const lines = explanation.items.map((item) => ({ ...item, detail: `${item.fromLabel} ← ${item.toLabel}` }));
  if (Math.abs(explanation.residual) >= 50) {
    lines.push({
      label: "אינטראקציות נוספות במודל",
      detail: "השפעות לא ליניאריות מעבר להחלפת גורם בודד",
      delta: explanation.residual,
    });
  }

  $("#receipt-items").innerHTML = lines
    .map((line, i) => `
      <div class="receipt-item" style="animation-delay:${i * 90}ms">
        <div class="ri-text"><span class="ri-label">${line.label}</span><span class="ri-detail">${line.detail}</span></div>
        <span class="ri-amount ${line.delta >= 0 ? "pos" : "neg"}">${moneySigned(line.delta)}</span>
      </div>
    `)
    .join("");

  $("#receipt-total").textContent = money(explanation.actualPrice);
  $("#receipt-note").textContent = "הערכת הבסיס בתוספת כל השורות שלמעלה משחזרת בדיוק את החיזוי בפועל של המודל.";
}

// ---------- What-if simulator ----------
// Three sliders (year, owners, mileage). Each move runs the real network again.

const WHATIF_SLIDERS = [
  { input: "#whatif-year", output: "#whatif-year-value", field: "year", format: (v) => `${v}` },
  { input: "#whatif-hand", output: "#whatif-hand-value", field: "hand", format: (v) => `יד ${v}` },
  { input: "#whatif-mileage", output: "#whatif-mileage-value", field: "mileage", format: (v) => `${whole(v)} ק״מ` },
];

// Run the model for the last car, with the year / owners / mileage taken from the sliders
function runWhatIf() {
  if (!state.lastInputs) return;

  const changes = {};
  WHATIF_SLIDERS.forEach(({ input, field }) => { changes[field] = +$(input).value; });
  const price = Math.max(0, M.predict({ ...state.lastInputs, ...changes }).price);

  const newValue = $("#whatif-new");
  newValue.textContent = money(price);
  replayAnimation(newValue, "pulse");

  const note = $("#whatif-delta");
  note.textContent = `${moneySigned(price - state.lastPrice)} לעומת ההערכה הנוכחית · הרצה אמיתית של המודל`;
  replayAnimation(note, "flash");
}

function setupWhatIf() {
  WHATIF_SLIDERS.forEach(({ input, output, format }) => {
    setupSlider(input, output, format);
    $(input).addEventListener("input", runWhatIf);
  });
}

// After a new valuation: move the sliders to the car's values and reset the comparison
function resetWhatIf(xs, price) {
  WHATIF_SLIDERS.forEach(({ input, field }) => {
    $(input).value = xs[field];
    $(input).dispatchEvent(new Event("input")); // repaints the slider and its text (and re-runs the model)
  });

  $("#whatif-current").textContent = money(price);
  $("#whatif-new").textContent = money(price);
  $("#whatif-delta").textContent = "הזיזו מחוון כדי להריץ חיזוי נוסף של המודל.";
  $("#whatif-delta").classList.remove("flash");
}

// ---------- Submitting the form ----------

async function handleSubmit(event, chart) {
  event.preventDefault();
  const status = $("#load-status");
  const form = $("#valuation-form");
  const xs = readForm();

  if (!xs.manufacturer || !xs.model || !xs.submodel) {
    status.textContent = "בחרו קודם יצרן, דגם ותת־דגם.";
    return;
  }

  status.textContent = "מנתח נתוני שוק…";
  form.classList.add("is-loading");
  $(".calc-submit").classList.add("is-busy");

  // A short pause so the "analysing" spinner is visible (the calculation itself takes a few milliseconds)
  await new Promise((resolve) => setTimeout(resolve, 120));

  try {
    const price = Math.max(0, M.predict(xs).price);
    state.lastInputs = xs;
    state.lastPrice = price;

    showPrice(price);
    showMarketPosition(xs, price);
    chart.setYou({ mileage: xs.mileage, year: xs.year, price });
    showSimilarCars(xs, price);
    showCoverage(xs);
    showDealScore(price);
    status.textContent = "ההערכה הושלמה";
    resetWhatIf(xs, price);
    showReceipt(xs, price);

    $("#valuation").classList.add("has-result");
  } catch (error) {
    console.error(error);
    status.textContent = "לא הצלחנו לחשב את ההערכה. בדקו את פרטי הרכב שנבחרו ונסו שוב.";
  } finally {
    form.classList.remove("is-loading");
    $(".calc-submit").classList.remove("is-busy");
  }
}

// ---------- Start ----------

async function start() {
  // Wait until model.json and dataset.json are loaded
  try {
    await M.ready;
  } catch (error) {
    $("#load-status").textContent =
      "לא הצלחנו לטעון את נתוני ההערכה. ודאו שהקבצים assets/data/model.json ו-assets/data/dataset.json קיימים ורעננו את הדף.";
    console.error(error);
    return;
  }

  setupTheme();
  setupStepper();
  setupFormFields();
  setupWhatIf();
  renderDashboard();
  renderModelFacts();

  // Scatter chart of all listings (price vs mileage or year); the buttons switch the x axis
  const chart = new window.ScatterChart($("#scatter-svg"), M.records);
  $$(".axis-toggle button").forEach((button) => {
    button.onclick = () => {
      $$(".axis-toggle button").forEach((b) => b.classList.remove("active"));
      button.classList.add("active");
      chart.setAxis(button.dataset.axis);
    };
  });

  $("#valuation-form").onsubmit = (event) => handleSubmit(event, chart);
  $("#cta-start").onclick = () => $("#valuation").scrollIntoView({ behavior: "smooth" });

  // Sections fade in the first time they scroll into view
  const observer = new IntersectionObserver(
    (entries) => entries.forEach((entry) => { if (entry.isIntersecting) entry.target.classList.add("in-view"); }),
    { threshold: 0.08 }
  );
  $$(".section,.hero-copy,.hero-visual").forEach((element) => observer.observe(element));
}

start().catch((error) => {
  console.error("Auto-Price startup failed:", error);
  $("#load-status").textContent = "המחשבון לא הצליח לעלות. בדקו את קונסולת הדפדפן לפרטי השגיאה.";
});
