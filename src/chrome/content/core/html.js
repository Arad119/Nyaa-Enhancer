// Removes what could run code from another site's parsed HTML before it is
// shown on a Nyaa page.
export function removeActiveContent(root) {
  root
    .querySelectorAll("script, style, iframe, object, embed, form, link, meta, base, svg, math")
    .forEach((el) => el.remove());
  root.querySelectorAll("*").forEach((el) => {
    for (const { name, value } of [...el.attributes]) {
      // Browsers ignore spaces and control characters inside a scheme.
      const scheme = value.replace(/[\u0000-\u0020]/g, "").toLowerCase();
      if (/^on/i.test(name) || /^(javascript|vbscript|data:text)/.test(scheme)) {
        el.removeAttribute(name);
      }
    }
  });
}

export function escapeHtml(str) {
  if (typeof str !== "string") return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
