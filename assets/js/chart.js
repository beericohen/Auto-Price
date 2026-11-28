/**
 * Scatter chart drawn with plain SVG (no chart library): every listing is a dot and the user's car is highlighted.
 * Exposes window.ScatterChart. The x axis can be switched between mileage and year.
 */
(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const WIDTH = 900;
  const HEIGHT = 460;
  const PADDING = { top: 24, right: 28, bottom: 52, left: 74 }; // space left for the axis labels

  // Create an SVG element with the given attributes
  function svgElement(tag, attributes = {}) {
    const element = document.createElementNS(SVG_NS, tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    return element;
  }

  const money = (n) => "₪" + Math.round(n).toLocaleString("en-US");

  class ScatterChart {
    constructor(svg, records) {
      this.svg = svg;
      this.records = records;
      this.axis = "mileage"; // which field is on the x axis: "mileage" or "year"
      this.you = null;       // the user's car: { mileage, year, price }, or null before the first valuation
      svg.setAttribute("viewBox", `0 0 ${WIDTH} ${HEIGHT}`);
      this.render();
    }

    setAxis(axis) {
      this.axis = axis;
      this.render();
    }

    setYou(car) {
      this.you = car;
      this.render();
    }

    // The chart is simply redrawn from scratch every time something changes (about 2,700 dots: fast enough)
    render() {
      this.svg.replaceChildren();

      // The user's car is included when the axis range is calculated, so it never falls outside the chart
      const xValues = this.records.map((r) => r[this.axis]);
      const yValues = this.records.map((r) => r.price);
      if (this.you) {
        xValues.push(this.you[this.axis]);
        yValues.push(this.you.price);
      }

      const xMin = Math.min(...xValues);
      const xMax = Math.max(...xValues);
      const yMax = Math.max(...yValues) * 1.08; // 8% empty space above the highest dot
      const plotWidth = WIDTH - PADDING.left - PADDING.right;
      const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;

      // Convert a data value to a position in the SVG (y grows downwards in SVG, so it is flipped)
      const toX = (value) => PADDING.left + ((value - xMin) / (xMax - xMin || 1)) * plotWidth;
      const toY = (value) => PADDING.top + plotHeight - (value / yMax) * plotHeight;

      // Horizontal grid lines with the price on the y axis
      for (let i = 0; i < 5; i++) {
        const y = PADDING.top + plotHeight - (i * plotHeight) / 4;
        this.svg.append(svgElement("line", { x1: PADDING.left, x2: PADDING.left + plotWidth, y1: y, y2: y, class: "gridline" }));

        const label = svgElement("text", { x: PADDING.left - 12, y: y + 4, "text-anchor": "end", class: "axis-text" });
        label.textContent = money((yMax * i) / 4);
        this.svg.append(label);
      }

      // Labels on the x axis (mileage is written in thousands: 80k)
      for (let i = 0; i < 6; i++) {
        const value = xMin + ((xMax - xMin) * i) / 5;
        const label = svgElement("text", { x: toX(value), y: HEIGHT - PADDING.bottom + 25, "text-anchor": "middle", class: "axis-text" });
        label.textContent = this.axis === "mileage" ? Math.round(value / 1000) + "k" : Math.round(value);
        this.svg.append(label);
      }

      const xTitle = svgElement("text", { x: PADDING.left + plotWidth / 2, y: HEIGHT - 10, "text-anchor": "middle", class: "axis-title" });
      xTitle.textContent = this.axis === "mileage" ? "קילומטראז' (ק״מ)" : "שנה";
      this.svg.append(xTitle);

      // One dot per listing. The <title> is the tooltip that appears when the mouse is over the dot.
      for (const r of this.records) {
        const dot = svgElement("circle", { cx: toX(r[this.axis]), cy: toY(r.price), r: 2.8, class: "market-point" });
        const tooltip = svgElement("title");
        tooltip.textContent = `${r.manufacturer} ${r.model} · ${r.year} · ${money(r.price)}`;
        dot.append(tooltip);
        this.svg.append(dot);
      }

      // The user's car: a big dot with a halo and a label, drawn last so it is on top
      if (this.you) {
        const x = toX(this.you[this.axis]);
        const y = toY(this.you.price);

        const halo = svgElement("circle", { cx: x, cy: y, r: 15, class: "you-halo" });
        const pin = svgElement("circle", { cx: x, cy: y, r: 6, class: "you-point" });
        const label = svgElement("text", { x, y: y - 20, "text-anchor": "middle", class: "you-label" });
        label.textContent = "הרכב שלך";
        this.svg.append(halo, pin, label);
      }
    }
  }

  window.ScatterChart = ScatterChart;
})();
