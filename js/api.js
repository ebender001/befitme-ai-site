// Minimal Back4App (Parse REST) client: sign in, check the session, sign out.
import { config } from "./config.js";

const SESSION_KEY = "befitme.session";

// sessionStorage: the sign-in ends when the tab is closed.
export const session = {
  get: () => sessionStorage.getItem(SESSION_KEY),
  set: (token) => sessionStorage.setItem(SESSION_KEY, token),
  clear: () => sessionStorage.removeItem(SESSION_KEY),
};

async function request(path, { method = "GET", body } = {}) {
  const headers = {
    "X-Parse-Application-Id": config.applicationId,
    "X-Parse-Javascript-Key": config.javascriptKey,
  };
  if (session.get()) headers["X-Parse-Session-Token"] = session.get();
  if (body) headers["Content-Type"] = "application/json";

  const response = await fetch(config.serverURL + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status}).`);
    error.code = data.code;
    throw error;
  }
  return data;
}

export async function logIn(username, password) {
  session.clear();
  const user = await request("/login", {
    method: "POST",
    body: { username, password },
  });
  session.set(user.sessionToken);
  return user;
}

/** Runs a Cloud Code function and returns its result. */
export async function callFunction(name, params = {}) {
  const data = await request(`/functions/${name}`, { method: "POST", body: params });
  return data.result;
}

export const currentUser = () => request("/users/me");

export async function logOut() {
  try {
    await request("/logout", { method: "POST" });
  } finally {
    session.clear();
  }
}

export const whoAmI = () => callFunction("whoAmI");

/** Sends the "forgot password" email. Succeeds quietly for unknown addresses. */
export const requestPasswordReset = (email) =>
  request("/requestPasswordReset", { method: "POST", body: { email } });
