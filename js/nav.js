// Shared page start: checks the sign-in, enforces the page's roles, shows the
// name and the menu for this role, and wires Sign out. The redirects are only
// a convenience: Cloud Code checks the role again on every request.
import { logOut, session, whoAmI } from "./api.js";

const PAGES = [
  { href: "admin.html", label: "Admin codes", roles: ["admin"] },
  { href: "users.html", label: "Users", roles: ["admin"] },
  { href: "data.html", label: "Data", roles: ["admin", "data"] },
];

export const homeFor = (role) =>
  PAGES.find((page) => page.roles.includes(role))?.href ?? null;

const INVALID_SESSION = 209;

function leave() {
  session.clear();
  location.replace("index.html");
}

/** Resolves with { username, email, role } once the page may be shown. */
export async function startPage(allowedRoles) {
  if (!session.get()) return leave();
  let me;
  try {
    me = await whoAmI();
  } catch (error) {
    if (error.code === INVALID_SESSION) return leave();
    throw error;
  }
  if (!allowedRoles.includes(me.role)) {
    const home = homeFor(me.role);
    if (home) location.replace(home);
    else leave();
    return new Promise(() => {}); // stay blank while the browser navigates
  }

  document.getElementById("who").textContent = me.email || me.username;
  const menu = document.getElementById("menu");
  const here = location.pathname.split("/").pop() || "index.html";
  menu.replaceChildren(...PAGES.filter((page) => page.roles.includes(me.role))
    .map((page) => {
      const link = document.createElement("a");
      link.href = page.href;
      link.textContent = page.label;
      if (page.href === here) link.setAttribute("aria-current", "page");
      return link;
    }));
  document.getElementById("sign-out").addEventListener("click", async () => {
    await logOut().catch(() => {});
    location.replace("index.html");
  });
  document.getElementById("content").hidden = false;
  return me;
}
