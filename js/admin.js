// Admin code management. The redirect to the sign-in page is only a
// convenience: Cloud Code checks the admin role on every request.
import { callFunction, currentUser, logOut, session } from "./api.js";

// Parse error codes.
const INVALID_SESSION = 209;
const FORBIDDEN = 119;
const MISSING_FUNCTION = 141;

const $ = (id) => document.getElementById(id);

function showMessage(text) {
  $("message").textContent = text;
  $("message").hidden = !text;
}

function signedOut() {
  session.clear();
  location.replace("index.html");
}

function report(error) {
  if (error.code === INVALID_SESSION) return signedOut();
  if (error.code === FORBIDDEN) {
    $("add").disabled = true;
    return showMessage("This account is not an administrator.");
  }
  if (error.code === MISSING_FUNCTION && /function/i.test(error.message)) {
    return showMessage("The server code is not deployed yet.");
  }
  showMessage(error.message || "Something went wrong. Try again.");
}

/** Shows a dialog; resolves true if it was closed with its OK button. */
function ask(dialog) {
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener(
    "close", () => resolve(dialog.returnValue === "ok"), { once: true }));
}

async function askName(title, current = "") {
  $("name-title").textContent = title;
  $("name").value = current;
  if (!(await ask($("name-dialog")))) return null;
  return $("name").value.trim();
}

function askConfirm(title, text, action) {
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = text;
  $("confirm-ok").textContent = action;
  return ask($("confirm-dialog"));
}

async function showCode({ label, code }) {
  $("code-title").textContent = `Code for ${label}`;
  $("code").textContent = code;
  await ask($("code-dialog"));
  $("code").textContent = "";
}

/** Runs one change, then reloads the list (also after a failure). */
async function change(work) {
  showMessage("");
  let result;
  let failure;
  try {
    result = await work();
  } catch (error) {
    failure = error;
  }
  if (result?.code) await showCode(result);
  await load().catch(report);
  if (failure) report(failure);
}

async function add() {
  const label = await askName("Add code");
  if (label === null) return;
  await change(() => callFunction("createAdminCode", { label }));
}

async function rename(row) {
  const label = await askName("Rename", row.label);
  if (label === null || label === row.label) return;
  await change(() => callFunction("renameAdminCode", { id: row.id, label }));
}

async function replace(row) {
  const ok = await askConfirm(`Replace the code for ${row.label}?`,
    "The current code stops working and a new one is shown.", "Replace");
  if (ok) await change(() => callFunction("replaceAdminCode", { id: row.id }));
}

async function revoke(row) {
  const ok = await askConfirm(`Revoke the code for ${row.label}?`,
    "It stops working and cannot be turned back on.", "Revoke");
  if (ok) await change(() => callFunction("revokeAdminCode", { id: row.id }));
}

const formatDate = (iso) => iso
  ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
  : "Never";

// textContent only: names are never treated as HTML.
function cell(text) {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
}

function actionButton(text, row, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary small";
  button.textContent = text;
  button.setAttribute("aria-label", `${text} ${row.label}`);
  button.addEventListener("click", () => handler(row));
  return button;
}

async function load() {
  const rows = await callFunction("listAdminCodes");
  // Active codes first; the server already sorts newest first.
  rows.sort((a, b) => Number(b.active) - Number(a.active));
  $("codes").replaceChildren(...rows.map((row) => {
    const tr = document.createElement("tr");
    const actions = document.createElement("td");
    actions.className = "row-actions";
    if (row.active) {
      actions.append(actionButton("Rename", row, rename),
        actionButton("Replace", row, replace),
        actionButton("Revoke", row, revoke));
    } else {
      tr.className = "revoked";
    }
    tr.append(cell(row.label), cell(row.active ? "Active" : "Revoked"),
      cell(formatDate(row.lastUsedAt)), actions);
    return tr;
  }));
  $("empty").hidden = rows.length > 0;
}

async function start() {
  if (!session.get()) return signedOut();
  try {
    const user = await currentUser();
    $("who").textContent = user.username;
  } catch {
    return signedOut();
  }
  $("content").hidden = false;
  await load().catch(report);
}

$("add").addEventListener("click", add);
$("sign-out").addEventListener("click", async () => {
  await logOut().catch(() => {});
  location.replace("index.html");
});

start();
