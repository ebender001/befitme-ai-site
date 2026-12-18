// Draws the Data page (summary, grid, participants, charts, download) into
// `root` from rows already in memory. It makes no network calls, so the signed-in
// page and the public sample page share it.
import { adherenceGrid, dayBars } from "./charts.js";
import { weeklyAdherence, completeness, transitions, reasons } from "./cohortCharts.js";
import { EXPORT_TABLES, buildExportFiles, makeZip } from "./dataExport.js";

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const pct = (n) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const dateText = (day) => (day ? new Date(`${day}T12:00:00Z`)
  .toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "–");
const outcomeText = { met: "Met", not_met: "Not met", unobservable: "Not worn" };

function adherence(days) {
  const seen = days.filter((d) => d.outcomeStatus === "met" || d.outcomeStatus === "not_met");
  if (!seen.length) return null;
  return seen.filter((d) => d.outcomeStatus === "met").length / seen.length;
}

export function renderData(root, data) {
  const byCode = new Map(data.participants.map((p) => [p.studyCode, {
    ...p, days: data.days.filter((d) => d.studyCode === p.studyCode).sort((a, b) => a.studyDay - b.studyDay),
  }]));
  const rows = [...byCode.values()].sort((a, b) => a.studyCode.localeCompare(b.studyCode));
  let selected = rows[0]?.studyCode ?? null;

  root.replaceChildren();
  if (!data.participants.length) {
    root.append(h("p", { class: "note" },
      "No participants yet. Rows appear here after a watch uploads from the app (tap Upload data), and participants appear once their watch is set up."));
    return;
  }

  if (data.isDemo) {
    root.append(h("p", { class: "demo-banner", role: "note" },
      h("strong", {}, "Sample data. "),
      "These numbers are made up to preview this page. Nothing here comes from the study."));
  }

  // --- Summary tiles
  const allDays = rows.flatMap((r) => r.days);
  const observable = allDays.filter((d) => d.outcomeStatus && d.outcomeStatus !== "unobservable").length;
  const notWorn = allDays.filter((d) => d.outcomeStatus === "unobservable").length;
  const decided = allDays.filter((d) => d.outcomeStatus).length;
  const tile = (value, label) => h("div", { class: "tile" }, h("div", { class: "tile-value" }, value), h("div", { class: "tile-label" }, label));
  root.append(h("div", { class: "tiles" },
    tile(String(rows.length), `participants (${rows.filter((r) => r.status === "active").length} active)`),
    tile(allDays.length.toLocaleString(), "participant-days"),
    tile(pct(adherence(allDays)), `of ${observable.toLocaleString()} observed days met the target`),
    tile(pct(decided ? notWorn / decided : null), "of days the watch was not worn")));

  // --- Cohort grid
  const gridHost = h("div", { class: "chart-scroll v-scroll", tabindex: "0", "aria-label": "Adherence grid, scrollable" });
  const legend = h("ul", { class: "legend", "aria-label": "Legend" },
    legendItem("met", "Met the target"), legendItem("not_met", "Did not meet it"),
    legendItem("unobservable", "Watch not worn", true), legendItem("pending", "Today"));
  root.append(h("section", {},
    h("h2", {}, "Adherence at a glance"),
    h("p", { class: "note" }, "Each row is a participant and each square is a day. Select a code to see that participant below."),
    legend, gridHost));

  // --- Cohort views
  root.append(
    insight("Adherence by week", weeklyAdherence(rows)),
    insight("Data completeness", completeness(rows, data.today)),
    insight("Does today predict tomorrow?", transitions(rows)),
    insight("Reasons at the 6 pm check-in", reasons(rows)));

  // --- Participant table
  const tableHost = h("div", { class: "table-scroll tall", tabindex: "0", "aria-label": "Participants, scrollable" });
  root.append(h("section", {}, h("h2", {}, "Participants"), tableHost));

  // --- Detail
  const detailHost = h("section", { "aria-live": "polite" });
  root.append(detailHost);

  // --- Export
  root.append(exportPanel(data, rows));

  function renderAll() {
    gridHost.replaceChildren(adherenceGrid(rows, { selected, onSelect: (code) => { selected = code; renderAll(); } }));
    tableHost.replaceChildren(participantTable());
    renderDetail();
  }

  function participantTable() {
    return h("table", {},
      h("thead", {}, h("tr", {}, ...["Code", "Status", "Started", "Days", "Met target", "Last upload"]
        .map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", {}, ...rows.map((r) => h("tr", { class: r.studyCode === selected ? "is-selected" : false },
        h("td", {}, h("button", {
          type: "button", class: "link-cell",
          "aria-current": r.studyCode === selected ? "true" : false,
          onclick: () => { selected = r.studyCode; renderAll(); },
        }, r.studyCode)),
        h("td", {}, h("span", { class: `badge ${r.status}` }, r.status === "active" ? "Active" : "Ended")),
        h("td", {}, dateText(r.startDate)),
        h("td", {}, String(r.days.length)),
        h("td", {}, pct(adherence(r.days))),
        h("td", {}, dateText(r.lastUploadAt?.slice(0, 10)))))));
  }

  function renderDetail() {
    const r = byCode.get(selected);
    if (!r) { detailHost.replaceChildren(); return; }
    const showTable = detailHost.dataset.table === "1";
    const toggle = h("button", {
      type: "button", class: "secondary small",
      onclick: () => { detailHost.dataset.table = showTable ? "0" : "1"; renderDetail(); },
    }, showTable ? "Show chart" : "Show table");
    const type = r.days.find((d) => d.targetType)?.targetType;
    const body = showTable ? dayTable(r.days) : h("div", { class: "chart-scroll", tabindex: "0", "aria-label": "Daily chart, scrollable" }, dayBars(r.days));
    detailHost.replaceChildren(
      h("div", { class: "section-head" },
        h("h2", {}, `${r.studyCode}: daily ${type === "exercise_minutes" ? "exercise minutes" : "steps"}`), toggle),
      h("p", { class: "note" },
        `${r.days.length} days from ${dateText(r.startDate)}. Bars are colored by whether the day's target was met.`),
      body);
  }

  function dayTable(days) {
    return h("div", { class: "table-scroll tall" }, h("table", {},
      h("thead", {}, h("tr", {}, ...["Date", "Target", "Recorded", "Outcome", "Worn", "6 pm check-in"]
        .map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", {}, ...days.map((d) => h("tr", {},
        h("td", {}, dateText(d.date)),
        h("td", {}, d.targetValue === null ? "–" : d.targetValue.toLocaleString()),
        h("td", {}, d.actualValue === null ? "–" : d.actualValue.toLocaleString()),
        h("td", {}, d.outcomeStatus ? outcomeText[d.outcomeStatus] : "Today"),
        h("td", {}, pct(d.wearFraction)),
        h("td", {}, d.didExercise === null ? "No answer" : d.didExercise ? "Yes" : "No"))))));
  }

  renderAll();
}

// One titled section: note, optional legend, the chart, and a table switch when
// the chart has a table version of the same numbers.
function insight(title, view) {
  const body = h("div", { class: "chart-scroll", tabindex: "0", "aria-label": `${title}, scrollable` }, view.chart);
  const tableToggle = view.table ? h("button", {
    type: "button", class: "secondary small",
    onclick: () => {
      const showing = body.firstChild === view.table;
      body.replaceChildren(showing ? view.chart : view.table);
      tableToggle.textContent = showing ? "Show table" : "Show chart";
    },
  }, "Show table") : null;
  return h("section", {},
    h("div", { class: "section-head" }, h("h2", {}, title), tableToggle),
    h("p", { class: "note" }, view.note),
    view.legend ? h("ul", { class: "legend", "aria-label": "Legend" },
      ...view.legend.map(([k, text]) => segLegend(k, text))) : null,
    view.empty ? h("p", { class: "note" }, "Nothing to show yet.") : body);
}

function segLegend(kind, text) {
  const swatch = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  swatch.setAttribute("width", "16");
  swatch.setAttribute("height", "16");
  swatch.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [k, v] of Object.entries({ x: 1, y: 1, width: 14, height: 14, rx: 3, class: `seg ${kind}` })) rect.setAttribute(k, v);
  swatch.append(rect);
  return h("li", {}, swatch, text);
}

function legendItem(state, text, dot = false) {
  const swatch = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  swatch.setAttribute("width", "16");
  swatch.setAttribute("height", "16");
  swatch.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [k, v] of Object.entries({ width: 16, height: 16, rx: 3, class: `cell ${state}` })) rect.setAttribute(k, v);
  swatch.append(rect);
  if (dot) {
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    for (const [k, v] of Object.entries({ cx: 8, cy: 8, r: 2, class: "cell-dot" })) c.setAttribute(k, v);
    swatch.append(c);
  }
  return h("li", {}, swatch, text);
}

function exportPanel(data, rows) {
  const tableBoxes = new Map();
  const codeBoxes = new Map();
  const note = h("input", { type: "checkbox", id: "x-note", checked: true });
  const names = h("select", { id: "x-names", onchange: () => refresh() },
    h("option", { value: "readable" }, "Readable (Resting heart rate (bpm))"),
    h("option", { value: "code" }, "Short code names (resting_hr)"));
  const preview = h("pre", { class: "preview", tabindex: "0", "aria-label": "Preview of the main table" });
  const summary = h("p", { class: "note", "aria-live": "polite" });
  const download = h("button", { type: "button", onclick: save }, "Download ZIP");

  const tables = EXPORT_TABLES.map((t) => {
    const box = h("input", { type: "checkbox", id: `x-${t.key}`, checked: true, onchange: refresh });
    tableBoxes.set(t.key, box);
    return h("li", {}, box, h("label", { for: `x-${t.key}` }, h("strong", {}, t.file), h("span", { class: "hint" }, t.detail)));
  });

  const people = rows.map((r) => {
    const box = h("input", { type: "checkbox", id: `c-${r.studyCode}`, checked: true, onchange: refresh });
    codeBoxes.set(r.studyCode, box);
    return h("li", {}, box, h("label", { for: `c-${r.studyCode}` }, r.studyCode));
  });
  const setAll = (value) => { for (const b of codeBoxes.values()) b.checked = value; refresh(); };

  note.addEventListener("change", refresh);

  function options() {
    return {
      tables: new Set([...tableBoxes].filter(([, b]) => b.checked).map(([k]) => k)),
      codes: new Set([...codeBoxes].filter(([, b]) => b.checked).map(([k]) => k)),
      includeNote: note.checked,
      names: names.value,
    };
  }

  function refresh() {
    const o = options();
    const files = buildExportFiles(data, o);
    const dictionaryOnly = files.length === 1;
    download.disabled = dictionaryOnly || o.codes.size === 0;
    const count = (name) => (files.find((f) => f.name === name)?.text.split("\r\n").length ?? 1) - 2;
    summary.textContent = download.disabled
      ? "Choose at least one table and one participant."
      : `${o.codes.size} participants. ` + files.filter((f) => f.name !== "data_dictionary.csv")
        .map((f) => `${f.name}: ${count(f.name).toLocaleString()} rows`).join(", ") + ".";
    const main = files.find((f) => f.name === "participant_days.csv") ?? files[0];
    preview.textContent = main.text.split("\r\n").slice(0, 6).join("\n");
  }

  function save() {
    const files = buildExportFiles(data, options());
    const zip = makeZip(files);
    const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    const link = h("a", { href: url, download: `befitme-export-${data.today}${data.isDemo ? "-SAMPLE" : ""}.zip` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  queueMicrotask(refresh);
  return h("section", { class: "export" },
    h("h2", {}, "Download for analysis"),
    h("p", { class: "note" },
      "A ZIP of CSV files with a data dictionary. Rows use the study code only: no participant IDs, watch numbers or names. Dates are real calendar dates. Empty cells mean the watch recorded nothing, not zero."),
    h("div", { class: "export-grid" },
      h("fieldset", {}, h("legend", {}, "Files"), h("ul", { class: "checks" }, ...tables)),
      h("fieldset", {}, h("legend", {}, "Participants"),
        h("div", { class: "row-actions" },
          h("button", { type: "button", class: "link", onclick: () => setAll(true) }, "Select all"),
          h("button", { type: "button", class: "link", onclick: () => setAll(false) }, "Select none")),
        h("ul", { class: "checks codes" }, ...people))),
    h("p", { class: "names-row" },
      h("label", { for: "x-names" }, "Column headings", h("span", { class: "hint" },
        "The data dictionary lists both versions of every name either way.")), names),
    h("p", { class: "check-row" }, note,
      h("label", { for: "x-note" }, "Include the free-text note typed under “Other” at the check-in",
        h("span", { class: "hint" }, "On by default. Participants are asked not to give personal information, but they may type something identifying, so untick this before sharing the file outside the study team."))),
    summary,
    h("p", { class: "note" }, "Preview of the first rows of the main table:"),
    preview,
    h("div", { class: "export-actions" }, download));
}
