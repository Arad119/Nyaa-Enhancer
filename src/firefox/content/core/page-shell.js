// Settings, History and Changelog are drawn over the site's own 404 page at
// /settings, /history and /changelog. Nyaa serves that 404 in the normal Nyaa
// layout (navbar, styles, a .container with an h1). Mirrors often don't:
// nyaa.media answers with a bare server 404, the iss.one mirrors (nyaa.ink,
// nyaa.digital, nya.iss.one, ny.iss.one) usually with a Cloudflare 502 page,
// and nyaa.land with its torrent list. There the layout is rebuilt from the
// site's home page first: its stylesheets and navbar only, never its scripts.

const EXTENSION_PAGE_PATHS = new Set(["/settings", "/history", "/changelog"]);

function isExtensionPagePath(path = window.location.pathname) {
  return EXTENSION_PAGE_PATHS.has(path);
}

function hasNyaaLayout() {
  return !!document.querySelector(".container > h1") && !!document.querySelector("nav.navbar");
}

// Nyaa-style dark theme: the bootstrap link swaps to its dark file and the
// body gets .dark. Done here because the home page's own script doesn't run.
function applyStoredTheme() {
  let dark = false;
  try {
    dark = localStorage.getItem("theme") === "dark";
  } catch {
    /* storage blocked */
  }
  if (!dark) return;
  const themeLink = document.getElementById("bsThemeLink");
  if (themeLink) {
    themeLink.href = themeLink.href.replace("bootstrap.min.css", "bootstrap-dark.min.css");
  }
  document.body.classList.add("dark");
}

export async function ensureNyaaPageShell() {
  if (!isExtensionPagePath() || hasNyaaLayout()) return false;
  let doc;
  try {
    const resp = await fetch("/", { credentials: "include" });
    if (!resp.ok) return false;
    doc = new DOMParser().parseFromString(await resp.text(), "text/html");
  } catch {
    return false;
  }
  const nav = doc.querySelector("nav.navbar");
  if (!nav) return false;

  // The parsed page's relative URLs resolve against this page, same origin.
  // Stylesheets are taken from the whole page, not just its <head>: the
  // iss.one mirrors put a <noscript><p><img> tracking pixel in theirs, and
  // DOMParser (scripting off) ends the head at that <p>, moving every later
  // stylesheet into the body.
  document.head
    .querySelectorAll('link[rel~="stylesheet"], style')
    .forEach((el) => el.remove());
  for (const el of doc.querySelectorAll('link[rel~="stylesheet"], style')) {
    if (el.closest("noscript")) continue;
    document.head.appendChild(document.importNode(el, true));
  }

  const container = document.createElement("div");
  container.className = "container";
  container.appendChild(document.createElement("h1"));
  document.body.className = doc.body.className;
  document.body.removeAttribute("style");
  document.body.replaceChildren(document.importNode(nav, true), container);
  applyStoredTheme();
  return true;
}
