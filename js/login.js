import { logIn, logOut, requestPasswordReset, session, whoAmI } from "./api.js";
import { homeFor } from "./nav.js";
import { isConfigured } from "./config.js";

const form = document.getElementById("login-form");
const button = document.getElementById("submit");
const message = document.getElementById("message");

// Parse error code for a wrong username or password.
const INVALID_LOGIN = 101;

function showMessage(text) {
  message.textContent = text;
  message.hidden = !text;
}

/** Opens the page for this account's role, or explains that it has none. */
async function enter() {
  const me = await whoAmI();
  const home = homeFor(me.role);
  if (home) return location.assign(home);
  await logOut().catch(() => {});
  throw new Error("This account does not have access yet.");
}

if (session.get()) enter().catch(() => session.clear());

if (!isConfigured) {
  showMessage("Setup needed: add the Back4App keys to js/config.js.");
  button.disabled = true;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = form.username.value.trim();
  const password = form.password.value;
  if (!username || !password) {
    showMessage("Enter your username and password.");
    return;
  }

  showMessage("");
  button.disabled = true;
  button.textContent = "Signing in…";
  try {
    await logIn(username, password);
    await enter();
  } catch (error) {
    showMessage(error.code === INVALID_LOGIN
      ? "Wrong username or password."
      : error.code === undefined && error.message.startsWith("This account")
        ? error.message
        : "Could not sign in. Check your connection and try again.");
    form.password.value = "";
    button.disabled = false;
    button.textContent = "Sign in";
  }
});

// "Forgot password?": the reset email goes to the address typed in the
// username box. The answer is the same for any address, so it reveals nothing.
document.getElementById("forgot").addEventListener("click", async () => {
  const email = form.username.value.trim();
  if (!email.includes("@")) {
    showMessage("Enter your email address above, then choose Forgot password.");
    return;
  }
  showMessage("");
  await requestPasswordReset(email).catch(() => {});
  showMessage("If that address has an account, a reset email is on its way.");
});
