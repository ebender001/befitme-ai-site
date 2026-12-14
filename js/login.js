import { logIn, session } from "./api.js";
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

if (session.get()) location.replace("admin.html");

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
    location.assign("admin.html");
  } catch (error) {
    showMessage(error.code === INVALID_LOGIN
      ? "Wrong username or password."
      : "Could not sign in. Check your connection and try again.");
    form.password.value = "";
    button.disabled = false;
    button.textContent = "Sign in";
  }
});
