// Placeholder signed-in page. This redirect is only a convenience: the data
// must be protected in Cloud Code, which checks the caller on every request.
import { currentUser, logOut, session } from "./api.js";

async function start() {
  if (!session.get()) return location.replace("index.html");
  try {
    const user = await currentUser();
    document.getElementById("who").textContent = user.username;
    document.getElementById("content").hidden = false;
  } catch {
    session.clear();
    location.replace("index.html");
  }
}

document.getElementById("sign-out").addEventListener("click", async () => {
  await logOut().catch(() => {});
  location.replace("index.html");
});

start();
