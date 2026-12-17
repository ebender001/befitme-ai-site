// Two small SVG charts for the Data page. Colors come from classes in
// styles.css (blue = met, orange = not met, gray = watch not worn), so meaning
// is never carried by color alone: each state also has a shape or label and a
// tooltip, and the page has a table view of the same numbers.

const NS = "http://www.w3.org/2000/svg";

export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}

const STATE_LABEL = {
  met: "Met the target",
  not_met: "Did not meet the target",
  unobservable: "Watch not worn",
};

// One tooltip shared by both charts.
let tip;
function tooltip() {
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "chart-tip";
    tip.hidden = true;
    document.body.append(tip);
  }
  return tip;
}
function showTip(event, lines) {
  const t = tooltip();
  t.replaceChildren(...lines.map((text, i) => {
    const row = document.createElement(i === 0 ? "strong" : "div");
    row.textContent = text;
    return row;
  }));
  t.hidden = false;
  const pad = 14;
  const x = Math.min(event.clientX + pad, window.innerWidth - t.offsetWidth - 8);
  const y = event.clientY + pad + t.offsetHeight > window.innerHeight
    ? event.clientY - t.offsetHeight - pad : event.clientY + pad;
  t.style.left = `${Math.max(8, x)}px`;
  t.style.top = `${Math.max(8, y)}px`;
}
const hideTip = () => { if (tip) tip.hidden = true; };

export function hover(el, lines) {
  el.addEventListener("pointermove", (e) => showTip(e, lines));
  el.addEventListener("pointerleave", hideTip);
}

const formatValue = (type, value) => {
  if (value === null || value === undefined) return "no data";
  const unit = type === "exercise_minutes" ? " min" : type === "steps" ? " steps" : "";
  return `${Math.round(value).toLocaleString()}${unit}`;
};

const shortDate = (day) => {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};

/**
 * Cohort grid: one row per participant, one cell per study day.
 * rows: [{ studyCode, days: [{ studyDay, date, outcomeStatus, ... }] }]
 */
export function adherenceGrid(rows, { onSelect, selected } = {}) {
  const cell = 16, gap = 2, labelW = 74, top = 22, rowH = cell + gap;
  const maxDay = Math.max(0, ...rows.flatMap((r) => r.days.map((d) => d.studyDay)));
  const width = labelW + (maxDay + 1) * (cell + gap) + 8;
  const height = top + rows.length * rowH + 4;
  const root = svg("svg", {
    width, height, viewBox: `0 0 ${width} ${height}`, role: "img",
    "aria-label": "Daily target outcome for each participant. Each row is a participant and each square is a day.",
  });

  for (let day = 0; day <= maxDay; day += 7) {
    const t = svg("text", { x: labelW + day * (cell + gap), y: 12, class: "axis-text" });
    t.textContent = `Day ${day}`;
    root.append(t);
  }

  rows.forEach((row, r) => {
    const y = top + r * rowH;
    const label = svg("text", { x: 0, y: y + cell - 4, class: "row-label" + (row.studyCode === selected ? " is-selected" : "") });
    label.textContent = row.studyCode;
    root.append(label);

    const byDay = new Map(row.days.map((d) => [d.studyDay, d]));
    for (let day = 0; day <= maxDay; day++) {
      const d = byDay.get(day);
      if (!d) continue;
      const state = d.outcomeStatus ?? "pending";
      const rect = svg("rect", {
        x: labelW + day * (cell + gap), y, width: cell, height: cell, rx: 3,
        class: `cell ${state}`,
      });
      const lines = [`${row.studyCode}, day ${d.studyDay} (${shortDate(d.date)})`];
      lines.push(state === "pending" ? "Today: not decided yet" : STATE_LABEL[state]);
      if (d.targetValue !== null && d.targetValue !== undefined) {
        lines.push(`Target ${formatValue(d.targetType, d.targetValue)}`);
        if (d.actualValue !== null) lines.push(`Recorded ${formatValue(d.targetType, d.actualValue)}`);
      }
      hover(rect, lines);
      root.append(rect);
      // A dot marks days the watch was not worn, so gray is not color alone.
      if (state === "unobservable") {
        root.append(svg("circle", {
          cx: labelW + day * (cell + gap) + cell / 2, cy: y + cell / 2, r: 2, class: "cell-dot",
          "pointer-events": "none",
        }));
      }
    }
    const hit = svg("rect", {
      x: 0, y: y - 1, width: labelW - 6, height: cell + 2, class: "row-hit",
      tabindex: "0", role: "button", "aria-label": `Show ${row.studyCode}`,
    });
    hit.addEventListener("click", () => onSelect?.(row.studyCode));
    hit.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(row.studyCode); }
    });
    root.append(hit);
  });
  return root;
}

/** Bars of the recorded value per day with the target drawn as a step line. */
export function dayBars(days) {
  const w = Math.max(640, days.length * 22 + 80), h = 260;
  const m = { l: 56, r: 12, t: 18, b: 40 };
  const plotW = w - m.l - m.r, plotH = h - m.t - m.b;
  const type = days.find((d) => d.targetType)?.targetType ?? "steps";
  const max = Math.max(1, ...days.map((d) => Math.max(d.actualValue ?? 0, d.targetValue ?? 0)));
  const top = niceMax(max);
  const x = (i) => m.l + (i + 0.5) * (plotW / days.length);
  const bw = Math.min(18, plotW / days.length - 4);
  const y = (v) => m.t + plotH - (v / top) * plotH;

  const root = svg("svg", {
    viewBox: `0 0 ${w} ${h}`, role: "img", class: "fluid",
    "aria-label": `Daily ${type === "steps" ? "steps" : "exercise minutes"} against the target. A table with the same numbers is below.`,
  });

  for (let i = 0; i <= 4; i++) {
    const v = (top / 4) * i;
    root.append(svg("line", { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), class: "grid-line" }));
    const t = svg("text", { x: m.l - 8, y: y(v) + 4, class: "axis-text", "text-anchor": "end" });
    t.textContent = Math.round(v).toLocaleString();
    root.append(t);
  }

  days.forEach((d, i) => {
    const state = d.outcomeStatus ?? "pending";
    const cx = x(i);
    if (d.actualValue !== null && d.actualValue !== undefined) {
      const bh = Math.max(1, plotH - (y(d.actualValue) - m.t));
      root.append(svg("path", {
        d: roundedTop(cx - bw / 2, y(d.actualValue), bw, bh, 4),
        class: `bar ${state}`,
      }));
    } else {
      root.append(svg("circle", { cx, cy: m.t + plotH - 4, r: 3.5, class: "bar-missing" }));
    }
    const hit = svg("rect", { x: cx - plotW / days.length / 2, y: m.t, width: plotW / days.length, height: plotH, fill: "transparent" });
    hover(hit, [
      `${shortDate(d.date)} (day ${d.studyDay})`,
      state === "pending" ? "Today: not decided yet" : STATE_LABEL[state],
      `Target ${formatValue(d.targetType, d.targetValue)}`,
      `Recorded ${formatValue(d.targetType, d.actualValue)}`,
    ]);
    root.append(hit);
    if (i % Math.ceil(days.length / 12) === 0) {
      const t = svg("text", { x: cx, y: h - 18, class: "axis-text", "text-anchor": "middle" });
      t.textContent = shortDate(d.date);
      root.append(t);
    }
  });

  // Target as a step line so a change in the prescription shows where it happened.
  let path = "";
  const step = plotW / days.length;
  days.forEach((d, i) => {
    if (d.targetValue === null || d.targetValue === undefined) return;
    const x0 = m.l + i * step, x1 = x0 + step;
    path += `${path ? "L" : "M"}${x0},${y(d.targetValue)}L${x1},${y(d.targetValue)}`;
  });
  if (path) root.append(svg("path", { d: path, class: "target-line", fill: "none", "pointer-events": "none" }));
  const label = svg("text", { x: w - m.r, y: m.t - 5, class: "axis-text", "text-anchor": "end" });
  label.textContent = "Target";
  root.append(label);
  root.style.minWidth = `${Math.min(w, 520 + days.length * 8)}px`;
  return root;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  const step = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].find((s) => s * p >= v);
  return step * p;
}

function roundedTop(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
