// Four cohort-level views for the Data page: adherence by week, data
// completeness, today-to-tomorrow transitions, and check-in reasons.
// Each builder returns { chart, table } built from rows already in memory:
// the chart for looking, the table so every number can also be read as text.
import { svg, hover } from "./charts.js";

const pctText = (n) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a, b) =>
  Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
function simpleTable(headings, rows) {
  return el("div", { class: "table-scroll tall", tabindex: "0", "aria-label": "Table, scrollable" },
    el("table", {},
      el("thead", {}, el("tr", {}, ...headings.map((t) => el("th", { scope: "col" }, t)))),
      el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c) => el("td", {}, String(c))))))));
}
const observed = (d) => d.outcomeStatus === "met" || d.outcomeStatus === "not_met";

/* 1. Adherence by week since enrollment ----------------------------------- */

export const MIN_PARTICIPANTS = 3;

export function weeklyAdherence(rows) {
  const weeks = new Map();
  for (const r of rows) {
    for (const d of r.days.filter(observed)) {
      const w = Math.floor(d.studyDay / 7);
      if (!weeks.has(w)) weeks.set(w, { week: w, met: 0, days: 0, codes: new Set() });
      const slot = weeks.get(w);
      slot.days += 1;
      if (d.outcomeStatus === "met") slot.met += 1;
      slot.codes.add(r.studyCode);
    }
  }
  const list = [...weeks.values()].sort((a, b) => a.week - b.week)
    .map((s) => ({ week: s.week, rate: s.met / s.days, days: s.days, people: s.codes.size }));
  const w = 720, h = 260, m = { l: 48, r: 14, t: 16, b: 38 };
  const plotW = w - m.l - m.r, plotH = h - m.t - m.b;
  const x = (i) => m.l + (list.length <= 1 ? plotW / 2 : (i / (list.length - 1)) * plotW);
  const y = (v) => m.t + plotH - v * plotH;
  const root = svg("svg", {
    viewBox: `0 0 ${w} ${h}`, class: "fluid", role: "img",
    "aria-label": "Percent of observed days that met the target, by week since enrollment. A table with the same numbers is available.",
  });
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    root.append(svg("line", { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), class: "grid-line" }));
    const t = svg("text", { x: m.l - 8, y: y(v) + 4, class: "axis-text", "text-anchor": "end" });
    t.textContent = `${v * 100}%`;
    root.append(t);
  }
  const step = Math.ceil(list.length / 14);
  list.forEach((s, i) => {
    if (i % step) return;
    const t = svg("text", { x: x(i), y: h - 16, class: "axis-text", "text-anchor": "middle" });
    t.textContent = `Wk ${s.week + 1}`;
    root.append(t);
  });
  if (list.length > 1) {
    root.append(svg("path", {
      d: list.map((s, i) => `${i ? "L" : "M"}${x(i)},${y(s.rate)}`).join(""),
      class: "line-main", fill: "none", "pointer-events": "none",
    }));
  }
  list.forEach((s, i) => {
    const small = s.people < MIN_PARTICIPANTS;
    root.append(svg("circle", { cx: x(i), cy: y(s.rate), r: 5, class: small ? "dot-main thin" : "dot-main", "pointer-events": "none" }));
    const hit = svg("rect", { x: x(i) - 14, y: m.t, width: 28, height: plotH, fill: "transparent" });
    hover(hit, [
      `Week ${s.week + 1} since enrollment`,
      `${pctText(s.rate)} of observed days met the target`,
      `${s.days.toLocaleString()} days from ${s.people} participant${s.people === 1 ? "" : "s"}`,
      ...(small ? [`Fewer than ${MIN_PARTICIPANTS} participants: read with care`] : []),
    ]);
    root.append(hit);
  });
  root.style.minWidth = "480px";
  return {
    chart: root,
    note: `Each point is the share of observed days that met the target, pooled over participants. Hollow points have fewer than ${MIN_PARTICIPANTS} participants. Days the watch was not worn are left out.`,
    table: simpleTable(["Week since enrollment", "Met the target", "Observed days", "Participants"],
      list.map((s) => [s.week + 1, pctText(s.rate), s.days.toLocaleString(), s.people])),
    empty: list.length === 0,
  };
}

/* 2. Data completeness ----------------------------------------------------- */

const COMPLETE_LABEL = { worn: "Watch worn", unworn: "Watch not worn", missing: "No data uploaded" };

export function completeness(rows, today) {
  const yesterday = addDays(today, -1);
  const list = rows.map((r) => {
    const last = r.endDate && r.endDate < yesterday ? r.endDate : yesterday;
    const expected = Math.max(0, daysBetween(r.startDate, last) + 1);
    const past = r.days.filter((d) => d.date <= last);
    const worn = past.filter(observed).length;
    const unworn = past.filter((d) => d.outcomeStatus === "unobservable").length;
    const missing = Math.max(0, expected - worn - unworn);
    return { code: r.studyCode, worn, unworn, missing, total: worn + unworn + missing };
  });
  const rowH = 24, labelW = 74, w = 720, top = 6;
  const h = top + list.length * rowH + 6;
  const plotW = w - labelW - 14;
  const maxTotal = Math.max(1, ...list.map((r) => r.total));
  const root = svg("svg", {
    viewBox: `0 0 ${w} ${h}`, class: "fluid", role: "img",
    "aria-label": "For each participant, how many days the watch was worn, not worn, or had no uploaded data. A table with the same numbers is available.",
  });
  list.forEach((r, i) => {
    const y = top + i * rowH;
    const label = svg("text", { x: 0, y: y + 14, class: "row-label" });
    label.textContent = r.code;
    root.append(label);
    let cursor = labelW;
    for (const key of ["worn", "unworn", "missing"]) {
      const n = r[key];
      if (!n) continue;
      const width = Math.max(1, (n / maxTotal) * plotW - 2);
      const rect = svg("rect", { x: cursor, y: y + 3, width, height: 14, rx: 3, class: `seg ${key}` });
      hover(rect, [`${r.code}: ${COMPLETE_LABEL[key]}`, `${n} of ${r.total} days (${pctText(n / r.total)})`]);
      root.append(rect);
      cursor += width + 2;
    }
  });
  root.style.minWidth = "480px";
  return {
    chart: root,
    legend: ["worn", "unworn", "missing"].map((k) => [k, COMPLETE_LABEL[k]]),
    note: "Days from each participant's start through yesterday. “No data uploaded” means the watch has not sent that day yet, or the watch recorded nothing.",
    table: simpleTable(["Participant", "Watch worn", "Not worn", "No data uploaded", "Days"],
      list.map((r) => [r.code, r.worn, r.unworn, r.missing, r.total])),
    empty: list.length === 0,
  };
}

/* 3. Does today predict tomorrow? ------------------------------------------ */

export function transitions(rows) {
  const counts = { met: { met: 0, not_met: 0 }, not_met: { met: 0, not_met: 0 } };
  for (const r of rows) {
    const byDay = new Map(r.days.map((d) => [d.studyDay, d]));
    for (const d of r.days) {
      const next = byDay.get(d.studyDay + 1);
      if (observed(d) && next && observed(next)) counts[d.outcomeStatus][next.outcomeStatus] += 1;
    }
  }
  const total = (s) => counts[s].met + counts[s].not_met;
  const rate = (s) => (total(s) ? counts[s].met / total(s) : null);
  const cell = (from, to) => {
    const n = counts[from][to], t = total(from);
    const share = t ? n / t : 0;
    const td = el("td", { class: `trans ${to}` },
      el("strong", {}, t ? pctText(share) : "–"), el("span", {}, ` ${n.toLocaleString()} day${n === 1 ? "" : "s"}`));
    // Shade by share so the pattern shows at a glance; the number is always printed too.
    td.style.setProperty("--share", String(share));
    return td;
  };
  const row = (from, label) => el("tr", {}, el("th", { scope: "row" }, label), cell(from, "met"), cell(from, "not_met"),
    el("td", {}, total(from).toLocaleString()));
  const table = el("table", { class: "trans-table" },
    el("caption", { class: "sr-only" }, "Next-day outcome after a met or not-met day"),
    el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Today"),
      el("th", { scope: "col" }, "Tomorrow: met"), el("th", { scope: "col" }, "Tomorrow: not met"),
      el("th", { scope: "col" }, "Days"))),
    el("tbody", {}, row("met", "Met the target"), row("not_met", "Did not meet it")));
  const a = rate("met"), b = rate("not_met");
  const summary = a !== null && b !== null
    ? `After a day that met the target, ${pctText(a)} of next days met it. After a day that did not, ${pctText(b)} did.`
    : "Not enough consecutive observed days yet.";
  return {
    chart: el("div", {}, table),
    note: `${summary} Only pairs of back-to-back days with the watch worn are counted.`,
    empty: total("met") + total("not_met") === 0,
  };
}

/* 4. Reasons given at the 6 pm check-in ------------------------------------ */

const REASONS = {
  yes: [
    ["had_energy", "Had enough energy"], ["felt_well", "Felt well"], ["had_time", "Had time"],
    ["think_helps", "Think the exercises help"], ["like_them", "Like the exercises"],
    ["know_how", "Know how to do the exercises"], ["other", "Other"],
  ],
  no: [
    ["too_tired", "Felt too tired"], ["not_well", "Did not feel well"],
    ["didnt_feel_like", "Did not feel like it"], ["no_time", "Did not have time"],
    ["think_no_help", "Don't think they help"], ["dont_know_how", "Don't know how"], ["other", "Other"],
  ],
};

export function reasons(rows) {
  const answered = rows.flatMap((r) => r.days).filter((d) => d.didExercise !== null && d.didExercise !== undefined);
  const groups = [["yes", "Said they exercised: why", true], ["no", "Said they did not: what got in the way", false]]
    .map(([key, title, flag]) => {
      const days = answered.filter((d) => d.didExercise === flag);
      const known = new Set(REASONS[key].map(([id]) => id));
      const counted = REASONS[key].map(([id, text]) => ({
        text, n: days.filter((d) => (d.reasons ?? []).includes(id)).length,
      }));
      // Anything the app sends that this page does not know yet is still shown.
      const extra = new Set(days.flatMap((d) => d.reasons ?? []).filter((id) => !known.has(id)));
      for (const id of extra) counted.push({ text: id, n: days.filter((d) => (d.reasons ?? []).includes(id)).length });
      return { key, title, total: days.length, items: counted.sort((a, b) => b.n - a.n) };
    });
  const rowH = 26, labelW = 210, w = 640;
  const root = el("div", { class: "reasons" });
  for (const g of groups) {
    const max = Math.max(1, ...g.items.map((i) => i.n));
    const plotW = w - labelW - 70;
    const h = g.items.length * rowH + 4;
    const chart = svg("svg", {
      viewBox: `0 0 ${w} ${h}`, class: "fluid", role: "img",
      "aria-label": `${g.title}. ${g.items.map((i) => `${i.text}: ${i.n}`).join("; ")}.`,
    });
    g.items.forEach((item, i) => {
      const y = i * rowH + 2;
      const label = svg("text", { x: labelW - 10, y: y + 15, class: "axis-text", "text-anchor": "end" });
      label.textContent = item.text;
      chart.append(label);
      const width = Math.max(item.n ? 3 : 0, (item.n / max) * plotW);
      const bar = svg("rect", { x: labelW, y: y + 3, width, height: 14, rx: 3, class: "seg worn" });
      hover(bar, [item.text, `${item.n} of ${g.total} check-ins (${pctText(g.total ? item.n / g.total : null)})`]);
      chart.append(bar);
      const value = svg("text", { x: labelW + width + 6, y: y + 15, class: "axis-text" });
      value.textContent = item.n.toLocaleString();
      chart.append(value);
    });
    chart.style.minWidth = "420px";
    root.append(el("h3", {}, `${g.title} (${g.total.toLocaleString()} check-ins)`), chart);
  }
  return {
    chart: root,
    note: "Counts of reasons chosen at the 6 pm check-in. A check-in can name more than one reason, so counts add up to more than the number of check-ins. Free-text notes are not shown.",
    empty: answered.length === 0,
  };
}
