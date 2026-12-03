// Checkable chips for picking labels and tags, used on the Settings page and
// in the Send dialog. A chip is a <label> around a real checkbox, so it works
// with the keyboard and screen readers like any checkbox.

function escapeChipText(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function chipHtml(value, checked) {
  const text = escapeChipText(value);
  return `<label class="ne-chip"><input type="checkbox" value="${text}" ${checked ? "checked" : ""} /><span class="ne-chip__box" aria-hidden="true"><i class="fa fa-check"></i></span><span class="ne-chip__text">${text}</span></label>`;
}

export function chipListHtml(values, selected = [], emptyText = "") {
  if (!values.length) {
    return `<span class="ne-chip-list__empty">${escapeChipText(emptyText)}</span>`;
  }
  return values.map((value) => chipHtml(value, selected.includes(value))).join("");
}

export function checkedChipValues(container) {
  return Array.from(container?.querySelectorAll("input[type='checkbox']:checked") || []).map(
    (cb) => cb.value,
  );
}

// single: ticking a chip unticks the others (Deluge puts one label on a
// torrent). onChange gets the ticked values.
export function wireChipList(container, { single = false, onChange } = {}) {
  if (!container) return;
  container.onchange = (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== "checkbox") return;
    if (single && input.checked) {
      container.querySelectorAll("input[type='checkbox']:checked").forEach((cb) => {
        if (cb !== input) cb.checked = false;
      });
    }
    onChange?.(checkedChipValues(container));
  };
}

export function renderChipList(container, values, selected, options = {}) {
  if (!container) return;
  container.classList.add("ne-chip-list");
  container.innerHTML = chipListHtml(values, selected, options.emptyText || "");
  wireChipList(container, options);
}
