// Public sample page: made-up data generated in the browser. No sign-in and no
// server calls (the page's Content-Security-Policy forbids them).
import { demoData } from "./demoData.js";
import { renderData } from "./dataView.js";

renderData(document.getElementById("data-root"), demoData());
