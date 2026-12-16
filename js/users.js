// Website user management (admin role only). Cloud Code enforces the role and
// the safeguards (no self-demotion, always one admin); this page only asks.
import { callFunction, session } from "./api.js";
import { startPage } from "./nav.js";

// Parse error codes.
const INVALID_SESSION = 209;
const FORBIDDEN = 119;

const $ = (id) => document.getElementById(id);
const ROLE_LABELS = { admin: "Admin", data: "Data" };

let me;

function showMessage(text) {
  $("message").textContent = text;
  $("message").hidden = !text;
}

function report(error) {
  if (error.code === INVALID_SESSION) {
    session.clear();
    return location.replace("index.html");
  }
  if (error.code === FORBIDDEN) {
    $("invite").disabled = true;
    return showMessage("This account is not an administrator.");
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

/** The user dialog for inviting (no row) or editing. Null if cancelled. */
async function askUser(row) {
  $("user-title").textContent = row ? "Edit user" : "Invite user";
  $("user-ok").textContent = row ? "Save" : "Send invitation";
  $("user-note").textContent = row ? "" :
    "They get an email with a link to choose a password.";
  $("email").value = row ? row.email : "";
  $("role").value = row ? row.role : "data";
  if (!(await ask($("user-dialog")))) return null;
  return { email: $("email").value.trim(), role: $("role").value };
}

function askConfirm(title, text, action) {
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = text;
  $("confirm-ok").textContent = action;
  return ask($("confirm-dialog"));
}

/** Runs one change, then reloads the list (also after a failure). */
async function change(work) {
  showMessage("");
  let failure;
  try {
    await work();
  } catch (error) {
    failure = error;
  }
  await load().catch(report);
  if (failure) report(failure);
}

async function invite() {
  const entry = await askUser(null);
  if (entry) await change(() => callFunction("inviteSiteUser", entry));
}

async function edit(row) {
  const entry = await askUser(row);
  if (!entry) return;
  const changes = { id: row.id };
  if (entry.role !== row.role) changes.role = entry.role;
  if (entry.email.toLowerCase() !== row.email) changes.email = entry.email;
  if (Object.keys(changes).length > 1) {
    await change(() => callFunction("updateSiteUser", changes));
  }
}

async function resend(row) {
  await change(async () => {
    await callFunction("resendInvite", { id: row.id });
    showMessage(`Invitation sent again to ${row.email}.`);
  });
}

async function remove(row) {
  const ok = await askConfirm(`Remove ${row.email}?`,
    "They are signed out and can no longer sign in. This cannot be undone.",
    "Remove");
  if (ok) await change(() => callFunction("removeSiteUser", { id: row.id }));
}

const formatDate = (iso) => new Date(iso)
  .toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function status(row) {
  if (row.lastSignInAt) return `Signed in ${formatDate(row.lastSignInAt)}`;
  return row.invitedAt ? `Invited ${formatDate(row.invitedAt)}` : "Never signed in";
}

// textContent only: nothing from the server is treated as HTML.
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
  button.setAttribute("aria-label", `${text} ${row.email || row.username}`);
  button.addEventListener("click", () => handler(row));
  return button;
}

async function load() {
  const rows = await callFunction("listSiteUsers");
  $("users").replaceChildren(...rows.map((row) => {
    const tr = document.createElement("tr");
    const actions = document.createElement("td");
    actions.className = "row-actions";
    actions.append(actionButton("Edit", row, edit));
    if (!row.lastSignInAt) actions.append(actionButton("Resend", row, resend));
    if (row.id !== me.id) actions.append(actionButton("Remove", row, remove));
    const you = row.id === me.id ? " (you)" : "";
    tr.append(cell((row.email || row.username) + you),
      cell(ROLE_LABELS[row.role]), cell(status(row)), actions);
    return tr;
  }));
}

async function start() {
  me = await startPage(["admin"]);
  await load().catch(report);
}

$("invite").addEventListener("click", invite);

start().catch(report);
