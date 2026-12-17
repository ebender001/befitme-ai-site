import { startPage } from "./nav.js";
import { callFunction } from "./api.js";
import { h, renderData } from "./dataView.js";

const KINDS = ["participants", "dayRecords", "prescriptions", "prompts"];

async function loadKind(kind) {
  const rows = [];
  let after;
  do {
    const page = await callFunction("getStudyData", { kind, after });
    rows.push(...page.rows);
    after = page.next;
  } while (after);
  return rows;
}

async function loadData() {
  const [participants, days, prescriptions, prompts] = await Promise.all(KINDS.map(loadKind));
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return { isDemo: false, today, participants, days, prescriptions, prompts };
}

const me = await startPage(["admin", "data"]);
if (me) {
  const root = document.getElementById("data-root");
  try {
    renderData(root, await loadData());
  } catch (error) {
    root.replaceChildren(h("p", { class: "demo-banner", role: "alert" }, `Could not load the data: ${error.message}`));
  }
}
