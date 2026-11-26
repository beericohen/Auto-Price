/**
 * Page logic: fills the form, runs the model on submit, and draws the results
 * (price, market position, similar cars, deal score, "why this price?", what-if sliders).
 * The model itself lives in model.js, the scatter chart in chart.js.
 */

// Query selectors
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// Formatting utilities
const money = (n) => `\u2066₪${Math.round(n).toLocaleString("en-US")}\u2069`;
const whole = (n) => Math.round(n).toLocaleString("en-US");

// Dropdown population helper
function fill(sel, values, placeholder, labels) {
  sel.innerHTML = "";
  if (placeholder) {
    const o = document.createElement("option");
    o.textContent = placeholder;
    o.value = "";
    o.disabled = true;
    o.selected = true;
    sel.append(o);
  }
  for (const v of values || []) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = (labels && labels[v]) || v;
    sel.append(o);
  }
}

// Range slider styling helper
function slider(input) {
  const paint = () => {
    const percentage = ((input.value - input.min) / (input.max - input.min)) * 100;
    input.style.setProperty("--fill", `${percentage}%`);
  };
  input.addEventListener("input", paint);
  paint();
}

// Smooth number counting animation
function animateNumber(el, to, duration = 650) {
  const from = Number(el.dataset.value || 0);
  const start = performance.now();

  const step = (t) => {
    const p = Math.min(1, (t - start) / duration);
    const easeOutCubic = 1 - Math.pow(1 - p, 3);
    const currentVal = from + (to - from) * easeOutCubic;

    el.textContent = whole(currentVal);

    if (p < 1) {
      requestAnimationFrame(step);
    } else {
      el.dataset.value = to;
    }
  };
  requestAnimationFrame(step);
}

// Signed money formatting, e.g. "+₪4,200" / "−₪1,100"
const moneySigned = (n) => `\u2066${n > 0 ? "+" : n < 0 ? "\u2212" : "±"}₪${Math.round(Math.abs(n)).toLocaleString("en-US")}\u2069`;

// ---------- Theme toggle ----------
function setupTheme() {
  const btn = $("#theme-toggle");
  const root = document.documentElement;

  btn.addEventListener("click", () => {
    const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("autoprice-theme", next); } catch (e) {}
  });
}

// ---------- Progressive 3-step form ----------
function setupStepper() {
  const steps = $$(".form-step");
  const dots = $$(".step-dot");
  const bar = $("#step-bar-fill");
  const panel = $("#valuation-form");
  let current = 1;

  function requiredOk(step) {
    if (step !== 1) return true;
    return !!($("#f-manufacturer").value && $("#f-model").value && $("#f-submodel").value);
  }

  function render(dir) {
    steps.forEach((s) => {
      const n = +s.dataset.step;
      s.classList.toggle("is-active", n === current);
      s.classList.toggle("dir-back", n === current && dir === "back");
    });
    dots.forEach((d) => {
      const n = +d.dataset.dot;
      d.classList.toggle("active", n === current);
      d.classList.toggle("done", n < current);
      d.setAttribute("aria-selected", n === current ? "true" : "false");
    });
    bar.style.width = `${(current / steps.length) * 100}%`;
  }

  function goTo(n, dir) {
    if (n > current && !requiredOk(current)) {
      $("#load-status").textContent = "בחרו קודם יצרן, דגם ותת־דגם.";
      panel.classList.remove("shake");
      void panel.offsetWidth;
      panel.classList.add("shake");
      return;
    }
    $("#load-status").textContent = "";
    current = n;
    render(dir);
  }

  $$(".step-next").forEach((b) => (b.onclick = () => goTo(+b.dataset.goto, "next")));
  $$(".step-back").forEach((b) => (b.onclick = () => goTo(+b.dataset.goto, "back")));
  dots.forEach((d) => {
    d.onclick = () => goTo(+d.dataset.dot, +d.dataset.dot < current ? "back" : "next");
    d.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); d.onclick(); }
    };
  });

  render();
  return { goTo, reset: () => goTo(1, "back") };
}

// Gather all form inputs
function inputs() {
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

// Compare the seller's asking price with the model's estimate.
// score: 100 = very cheap, 0 = very expensive (clamped to 0-100).
function dealScore(value, asking) {
  const ratio = asking / value;
  const score = Math.max(0, Math.min(100, Math.round(100 - (ratio - 0.7) * 100)));

  if (ratio <= 0.9) return { score, label: "עסקה מצוינת", cls: "good" };
  if (ratio <= 1.05) return { score, label: "מחיר הוגן", cls: "fair" };
  return { score, label: "ייתכן שהמחיר מופרז", cls: "bad" };
}

// Main application startup routine
async function boot() {
  const status = $("#load-status");
  
  try {
    await window.CarModel.ready;
  } catch (e) {
    status.textContent = "לא הצלחנו לטעון את נתוני ההערכה. ודאו שהקבצים assets/data/model.json ו-assets/data/dataset.json קיימים ורעננו את הדף.";
    console.error(e);
    return;
  }
  
  const M = window.CarModel;

  setupTheme();
  const stepper = setupStepper();
  
  // Form fields
  const man = $("#f-manufacturer");
  const model = $("#f-model");
  const sub = $("#f-submodel");
  const fuel = $("#f-fuel");
  const trans = $("#f-transmission");
  const drive = $("#f-drive");
  
  fill(man, M.options.manufacturer, "בחרו יצרן");
  fill(fuel, M.options.fuel, null, window.HE.fuel);
  fill(trans, M.options.transmission, null, window.HE.transmission);
  fill(drive, M.options.drive_type, null, window.HE.drive_type);
  
  model.disabled = true;
  sub.disabled = true;
  fill(model, [], "בחרו קודם יצרן");
  fill(sub, [], "בחרו קודם דגם");
  
  // Set up range sliders and formatting
  const ranges = [
    ["#f-year", (v) => v],
    ["#f-hand", (v) => `יד ${v}`],
    ["#f-mileage", (v) => `${whole(v)} ק״מ`],
    ["#f-engine", (v) => `${(+v).toFixed(1)} ליטר`],
    ["#f-horsepower", (v) => `${v} כ״ס`],
  ];
  
  ranges.forEach(([s, fmt]) => {
    const i = $(s);
    const o = document.querySelector(`[data-out-for="${i.id}"]`);
    slider(i);
    const render = () => (o.textContent = fmt(i.value));
    i.addEventListener("input", render);
    render();
  });
  
  // Handle cascading dropdowns
  man.addEventListener("change", () => {
    const models = M.manufacturerToModels[man.value] || [];
    fill(model, models, "בחרו דגם");
    model.disabled = models.length === 0;
    sub.disabled = true;
    fill(sub, [], "בחרו קודם דגם");
  });
  
  model.addEventListener("change", () => {
    const subs = M.modelToSubmodels[model.value] || [];
    fill(sub, subs, "בחרו תת־דגם");
    sub.disabled = subs.length === 0;
  });
  
  // Scatter chart (price vs mileage / year) with a toggle for the x axis
  const chart = new window.ScatterChart($("#scatter-svg"), M.records);
  $$(".axis-toggle button").forEach((b) => {
    b.onclick = () => {
      $$(".axis-toggle button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      chart.setAxis(b.dataset.axis);
    };
  });

  let lastInputs = null;
  let lastPrice = null;
  let mode = "buy";
  
  // Render similar vehicles
  function renderSimilar(xs, price) {
    const rows = M.comparableRecords(xs, 6);
    const grid = $("#similar-grid");
    grid.innerHTML = "";
    
    if (!rows.length) {
      grid.innerHTML = '<div class="empty-card">לא נמצאו רכבים דומים במאגר הנתונים.</div>';
      return;
    }
    
    rows.forEach((r) => {
      const d = Math.round(r.price - price);
      const card = document.createElement("article");
      card.className = "similar-card";
      card.innerHTML = `
        <div class="similar-title">
          <strong>${r.manufacturer} ${r.model}</strong>
          <span>${r.year}</span>
        </div>
        <div class="similar-meta">
          ${r.submodel} · ${whole(r.mileage)} ק״מ · יד ${r.hand}
        </div>
        <div class="similar-bottom">
          <strong>${money(r.price)}</strong>
          <span class="${d >= 0 ? "above" : "below"}">${moneySigned(d)} לעומת ההערכה</span>
        </div>
      `;
      grid.append(card);
    });
  }
  
  // Render dashboard statistics
  function renderBars() {
    const S = M.datasetStats;
    
    $("#dash-vehicles").textContent = whole(S.vehicles);
    $("#dash-makers").textContent = whole(S.manufacturers);
    $("#dash-models").textContent = whole(S.models);
    $("#dash-median").textContent = money(S.medianPrice);
    $("#dash-average").textContent = money(S.averagePrice);
    $("#dash-mileage").textContent = whole(S.averageMileage) + " ק״מ";
    
    const bars = (id, data) => {
      if (!data?.length) {
        $(id).innerHTML = "<p>אין נתונים זמינים.</p>";
        return;
      }
      const max = Math.max(...data.map((x) => x[1])) || 1;
      $(id).innerHTML = data
        .map(([k, v]) => `
          <div class="bar-row">
            <span>${k}</span>
            <div><i style="width:${(v / max) * 100}%"></i></div>
            <b>${v}</b>
          </div>
        `)
        .join("");
    };
    
    bars("#maker-bars", S.topManufacturers);
    bars("#year-bars", [...(S.topYears || [])].sort((a, b) => +a[0] - +b[0]));
  }
  
  renderBars();
  
  // Output ML validation statistics
  $("#stat-r2").textContent = M.meta.validation.r2.toFixed(4);
  $("#stat-mae").textContent = money(M.meta.validation.mae);
  $("#stat-rmse").textContent = money(M.meta.validation.rmse);
  
  $("#stat-rows").textContent = whole(M.stats.n_rows);
  $("#stat-features").textContent = M.meta.nFeatures;
  $("#stat-hidden-1").textContent = M.meta.hiddenLayers[0];
  $("#stat-hidden-2").textContent = M.meta.hiddenLayers[1];
  $("#stat-networks").textContent = M.meta.networkCount;
  document.querySelectorAll(".stat-activation").forEach(el => {
    el.textContent = M.meta.activation === "relu" ? "ReLU" : M.meta.activation;
  });

  // Training date
  const trained = new Date(M.meta.trainedAt + "T00:00:00");
  $("#stat-trained").textContent = trained.toLocaleDateString("he-IL", { year: "numeric", month: "short", day: "numeric" });

  // Feature importance bars
  $("#importance-method").textContent = M.meta.featureImportanceMethod.startsWith("Sum of absolute") ? "סכום גדלי המשקלים המוחלטים של שכבת הקלט לכל מאפיין (קבוצות one-hot מאוחדות), בממוצע על כל הרשתות ומנורמל ל-100%. משקף את רגישות הרשת המאומנת לכל מאפיין — לא פירוק SHAP או פירוק בשקלים." : M.meta.featureImportanceMethod;
  $("#importance-bars").innerHTML = M.meta.featureImportance
    .map((it) => `
      <div class="imp-row">
        <span>${window.HE.importance[it.key] || it.label}</span>
        <div class="imp-track"><i class="imp-fill" style="--pct:${it.pct}%"></i></div>
        <b>${it.pct}%</b>
      </div>
    `).join("");

  // Handle Buy/Sell toggle
  $$(".mode-toggle button").forEach((b) => {
    b.onclick = () => {
      $$(".mode-toggle button").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      mode = b.dataset.mode;
      $("#submit-label").textContent = mode === "buy" ? "חישוב שווי שוק" : "חישוב מחיר מבוקש";
    };
  });
  
  // Main Valuation Submit event
  $("#valuation-form").onsubmit = async (e) => {
    e.preventDefault();
    const xs = inputs();
    
    if (!xs.manufacturer || !xs.model || !xs.submodel) {
      status.textContent = "בחרו קודם יצרן, דגם ותת־דגם.";
      return;
    }
    
    status.textContent = "מנתח נתוני שוק…";
    $("#valuation-form").classList.add("is-loading");
    $(".calc-submit").classList.add("is-busy");
    
    // Artificial delay for UI feedback
    await new Promise((r) => setTimeout(r, 120));
    
    try {
      const price = Math.max(0, M.predict(xs).price);
      lastInputs = xs;
      lastPrice = price;
      
      animateNumber($("#price-value"), price);
      $("#price-value").classList.remove("bump");
      void $("#price-value").offsetWidth;
      $("#price-value").classList.add("bump");
      $("#range-low").textContent = money(Math.max(0, price - M.meta.validation.mae));
      $("#range-high").textContent = money(price + M.meta.validation.mae);
      
      const pos = M.marketPosition(xs, price);
      const cov = M.coverage(xs);
      
      $("#percentile").textContent = pos.percentile;
      $("#position-marker").style.insetInlineStart = `${pos.percentile}%`;
      $("#position-scope").textContent = pos.scope;
      
      $("#position-title").textContent =
        pos.percentile >= 70
          ? "מחיר גבוה מרוב המודעות הדומות"
          : pos.percentile <= 30
          ? "מחיר נמוך מרוב המודעות הדומות"
          : "באמצע השוק";
          
      $("#position-text").textContent = `הרכב שלכם יקר מ-${pos.percentile}% מתוך ${whole(pos.count)} מודעות (${pos.scope}).`;
      $("#market-summary").textContent = `${pos.comparableCount} מודעות ${xs.manufacturer} ${xs.model} זמינות להשוואה.`;
      
      chart.setYou({ mileage: xs.mileage, year: xs.year, price });
      renderSimilar(xs, price);
      
      const covScore = cov.level === "High" ? 90 : cov.level === "Medium" ? 65 : 35;
      $("#coverage-level").textContent = window.HE.coverage[cov.level] || cov.level;
      $("#coverage-fill").style.width = covScore + "%";
      
      $("#coverage-text").textContent = cov.count
        ? `נמצאו ${cov.count} מודעות ${xs.manufacturer} ${xs.model} תואמות; המהימנות משקפת כיסוי ודמיון במאגר, ולא רווח סמך סטטיסטי.`
        : "לא נמצאו מודעות תואמות לדגם, ולכן הכיסוי מוגבל.";
        
      const asking = +$("#f-asking").value;
      const dc = $("#deal-card");
      
      if (asking > 0) {
        const d = dealScore(price, asking);
        dc.hidden = false;
        dc.className = "deal-card " + d.cls;
        $("#deal-score").textContent = d.score + " / 100";
        $("#deal-label").textContent = d.label;
        $("#deal-fill").style.width = d.score + "%";
        $("#deal-explain").textContent = `המוכר מבקש ${money(asking)} — ${Math.round((Math.abs(price - asking) / price) * 100)}% ${asking < price ? "מתחת" : "מעל"} להערכת המודל.`;
      } else {
        dc.hidden = true;
      }
      
      status.textContent = "ההערכה הושלמה";
      
      // Update What-If Simulator (year / owners / mileage all seeded from this result)
      const wiYear = $("#whatif-year"), wiHand = $("#whatif-hand"), wiMileage = $("#whatif-mileage");
      wiYear.value = xs.year;
      wiHand.value = xs.hand;
      wiMileage.value = xs.mileage;
      [wiYear, wiHand, wiMileage].forEach((el) => el.dispatchEvent(new Event("input")));
      $("#whatif-current").textContent = money(price);
      $("#whatif-new").textContent = money(price);
      $("#whatif-delta").textContent = "הזיזו מחוון כדי להריץ חיזוי נוסף של המודל.";
      $("#whatif-delta").classList.remove("flash");

      renderReceipt(M, xs, price);
      
      $("#valuation").classList.add("has-result");
      
    } catch (err) {
      console.error(err);
      status.textContent = "לא הצלחנו לחשב את ההערכה. בדקו את פרטי הרכב שנבחרו ונסו שוב.";
    } finally {
      $("#valuation-form").classList.remove("is-loading");
      $(".calc-submit").classList.remove("is-busy");
    }
  };
  
  // What-If Simulator: year / owners / mileage each re-run the real model
  const wiFmt = {
    "#whatif-year": (v) => `${v}`,
    "#whatif-hand": (v) => `יד ${v}`,
    "#whatif-mileage": (v) => `${whole(v)} ק״מ`,
  };
  $$("#whatif-year, #whatif-hand, #whatif-mileage").forEach((el) => {
    slider(el);
    const out = $(`${el.id === "whatif-year" ? "#whatif-year-value" : el.id === "whatif-hand" ? "#whatif-hand-value" : "#whatif-mileage-value"}`);
    const paintLabel = () => (out.textContent = wiFmt[`#${el.id}`](el.value));
    paintLabel();
    el.addEventListener("input", () => {
      paintLabel();
      if (!lastInputs) return;

      const xs = { ...lastInputs, year: +$("#whatif-year").value, hand: +$("#whatif-hand").value, mileage: +$("#whatif-mileage").value };
      const p = Math.max(0, M.predict(xs).price);

      const newEl = $("#whatif-new");
      newEl.textContent = money(p);
      newEl.classList.remove("pulse");
      void newEl.offsetWidth;
      newEl.classList.add("pulse");

      const d = p - lastPrice;
      const note = $("#whatif-delta");
      note.textContent = `${moneySigned(d)} לעומת ההערכה הנוכחית · הרצה אמיתית של המודל`;
      note.classList.remove("flash");
      void note.offsetWidth;
      note.classList.add("flash");
    });
  });

  // "Why this price?" receipt — one line per factor, each a real re-run of the network
  function renderReceipt(M, xs, price) {
    const exp = M.explainPrice(xs, price);

    $("#receipt-empty").hidden = true;
    $("#receipt").hidden = false;

    $("#receipt-car").textContent = `${xs.manufacturer} ${xs.model} ${xs.submodel}`;
    $("#receipt-date").textContent = new Date().toLocaleDateString("he-IL", { year: "numeric", month: "short", day: "numeric" });
    $("#receipt-base-value").textContent = money(exp.basePrice);
    $("#receipt-base-note").textContent = exp.baseline._scoped
      ? `(${xs.manufacturer} ${xs.model} טיפוסי)`
      : "(רכב טיפוסי במאגר)";

    const items = [...exp.items];
    if (Math.abs(exp.residual) >= 50) {
      items.push({
        key: "residual",
        label: "אינטראקציות נוספות במודל",
        fromLabel: "השפעות לא ליניאריות מעבר להחלפת גורם בודד",
        toLabel: "",
        delta: exp.residual,
        isResidual: true,
      });
    }

    const itemsWrap = $("#receipt-items");
    itemsWrap.innerHTML = items.map((it, i) => {
      const cls = it.delta >= 0 ? "pos" : "neg";
      const detail = it.isResidual ? it.fromLabel : `${it.fromLabel} ← ${it.toLabel}`;
      return `
        <div class="receipt-item" style="animation-delay:${i * 90}ms">
          <div class="ri-text"><span class="ri-label">${it.label}</span><span class="ri-detail">${detail}</span></div>
          <span class="ri-amount ${cls}">${moneySigned(it.delta)}</span>
        </div>
      `;
    }).join("");

    $("#receipt-total").textContent = money(exp.actualPrice);
    $("#receipt-note").textContent = "הערכת הבסיס בתוספת כל השורות שלמעלה משחזרת בדיוק את החיזוי בפועל של המודל.";
  }
  
  $("#cta-start").onclick = () => $("#valuation").scrollIntoView({ behavior: "smooth" });
  
  // Setup intersection observer for scroll animations
  const io = new IntersectionObserver(
    (es) => {
      es.forEach((e) => {
        if (e.isIntersecting) e.target.classList.add("in-view");
      });
    },
    { threshold: 0.08 }
  );
  $$(".section,.hero-copy,.hero-visual").forEach((e) => io.observe(e));
}

// Start the app
boot().catch((err) => {
  console.error("Auto-Price startup failed:", err);
  const status = $("#load-status");
  if (status) {
    status.textContent = "המחשבון לא הצליח לעלות. בדקו את קונסולת הדפדפן לפרטי השגיאה.";
  }
});