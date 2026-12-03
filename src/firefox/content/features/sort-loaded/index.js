import { withTorrentTableObserverPaused } from "../../core/observer.js";
import { getTorrentIdFromRow, isNyaaTorrentDataRow } from "../../core/rows.js";
import { showNotification } from "../../core/notifications.js";
import { convertToBytes } from "../filters/index.js";

// Nyaa sorts on the server, so clicking a column header reloads page 1 and
// drops every page Show more / Auto-load added. Once extra pages are loaded,
// header clicks sort the loaded rows in place instead.

const SORT_VALUE = {
  comments: (row) =>
    parseInt(row.querySelector('td[colspan="2"] a.comments')?.textContent, 10) || 0,
  size: (row) => convertToBytes(row.querySelector("td:nth-of-type(4)")?.textContent || ""),
  id: (row) =>
    parseInt(row.querySelector("td[data-timestamp]")?.dataset.timestamp, 10) ||
    parseInt(getTorrentIdFromRow(row), 10) ||
    0,
  seeders: (row) => parseInt(row.querySelector("td:nth-of-type(6)")?.textContent, 10) || 0,
  leechers: (row) => parseInt(row.querySelector("td:nth-of-type(7)")?.textContent, 10) || 0,
  downloads: (row) => parseInt(row.querySelector("td:nth-of-type(8)")?.textContent, 10) || 0,
};

const SORT_CLASSES = ["sorting", "sorting_asc", "sorting_desc"];

function hasLoadedPages() {
  return !!document.querySelector("table.torrent-list tbody tr.ne-show-more-page");
}

function sortKeyOf(link) {
  try {
    const params = new URL(link.href, window.location.href).searchParams;
    const key = params.get("s");
    return SORT_VALUE[key] ? key : null;
  } catch {
    return null;
  }
}

function currentOrder(th) {
  if (th.classList.contains("sorting_desc")) return "desc";
  if (th.classList.contains("sorting_asc")) return "asc";
  return null;
}

// The sort picked here ({ key, order }), kept so rows that Show more /
// Auto-load add later go into the same order instead of the bottom.
let activeSort = null;
let reordering = false;

function sortedRows(tbody, key, order) {
  const rows = Array.from(tbody.rows);
  const dataRows = rows.filter(isNyaaTorrentDataRow);
  const others = rows.filter((row) => !isNyaaTorrentDataRow(row));
  const value = SORT_VALUE[key];
  const sorted = dataRows
    .map((row, index) => ({ row, index, value: value(row) }))
    .sort((a, b) => (order === "desc" ? b.value - a.value : a.value - b.value) || a.index - b.index)
    .map((item) => item.row);
  return { dataRows, sorted, others };
}

async function applySort(tbody, key, order) {
  const { dataRows, sorted, others } = sortedRows(tbody, key, order);
  const current = Array.from(tbody.rows);
  if ([...sorted, ...others].every((row, i) => current[i] === row)) return dataRows.length;
  reordering = true;
  try {
    await withTorrentTableObserverPaused(async () => {
      const fragment = document.createDocumentFragment();
      sorted.forEach((row) => fragment.appendChild(row));
      others.forEach((row) => fragment.appendChild(row));
      tbody.appendChild(fragment);
    });
  } finally {
    // The MutationObserver callback for this reorder runs after this.
    setTimeout(() => {
      reordering = false;
    });
  }
  return dataRows.length;
}

let resortTimer = 0;

function watchForNewRows(tbody) {
  if (tbody.dataset.neSortWatched) return;
  tbody.dataset.neSortWatched = "1";
  new MutationObserver((mutations) => {
    if (!activeSort || reordering) return;
    const added = mutations.some((m) =>
      [...m.addedNodes].some((node) => node.nodeType === 1 && isNyaaTorrentDataRow(node)),
    );
    if (!added) return;
    clearTimeout(resortTimer);
    resortTimer = setTimeout(() => {
      if (activeSort && tbody.isConnected) applySort(tbody, activeSort.key, activeSort.order);
    }, 150);
  }).observe(tbody, { childList: true });
}

async function sortLoadedRows(th, key) {
  const table = th.closest("table.torrent-list");
  const tbody = table?.querySelector("tbody");
  if (!tbody) return;
  // Same column again flips the order; a new column starts high to low.
  const order = currentOrder(th) === "desc" ? "asc" : "desc";
  activeSort = { key, order };
  watchForNewRows(tbody);
  const count = await applySort(tbody, key, order);

  table.querySelectorAll("thead th").forEach((header) => {
    if (!header.querySelector("a[href]")) return;
    header.classList.remove(...SORT_CLASSES);
    header.classList.add(header === th ? `sorting_${order}` : "sorting");
    header.setAttribute("aria-sort", header === th ? (order === "desc" ? "descending" : "ascending") : "none");
  });
  showNotification(
    `Sorted ${count} loaded torrents by ${th.title || th.textContent.trim() || key}`,
    true,
  );
}

let bound = false;

export function initLoadedRowSorting() {
  if (bound) return;
  bound = true;
  document.addEventListener(
    "click",
    (event) => {
      const link = event.target.closest?.("table.torrent-list thead th a[href]");
      if (!link || !hasLoadedPages()) return;
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
        return;
      }
      const key = sortKeyOf(link);
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      sortLoadedRows(link.closest("th"), key);
    },
    true,
  );
  // Show more adds rows without table events, so tooltips refresh on hover.
  document.addEventListener("mouseover", (event) => {
    if (event.target.closest?.("table.torrent-list thead th")) updateSortHeaderHints();
  });
}

// Header tooltips say what a click will do once pages have been loaded.
export function updateSortHeaderHints() {
  const loaded = hasLoadedPages();
  document.querySelectorAll("table.torrent-list thead th").forEach((th) => {
    if (!th.querySelector("a[href]")) return;
    if (!th.dataset.neTitle) th.dataset.neTitle = th.title || "";
    th.title = loaded
      ? `${th.dataset.neTitle ? `${th.dataset.neTitle} · ` : ""}Sorts the loaded torrents here (Ctrl-click opens Nyaa's own sort in a new tab)`
      : th.dataset.neTitle;
  });
}
