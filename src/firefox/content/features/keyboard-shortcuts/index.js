import { loadStoredPreferences } from "../../../shared/prefs.js";
import { copySelectedMagnets, countVisibleCheckedTorrents, downloadSelectedTorrents, downloadTorrents, getInfoHashFromMagnet, getSelectedVisibleTorrentRows, getTitleFromRow, getTorrentIdFromRow, getVisibleTorrentDataRows, invertSelection, sendSelectedTorrents, sendTorrents, setTorrentCheckboxAnchor, setVisibleTorrentSelection, showNotification, showQuickFilterPopup, torrentFromRow, torrentFromViewPage, updateSelectionCounterDisplay } from "../../internal.js";
import { recordHistoryAction } from "../history/index.js";
import {
  getSidebarKeyboardFocus,
  isMonitorSidebarOpen,
  setSidebarKeyboardFocus,
  showKeywordMonitorPopup,
  toggleMonitorSidebar,
} from "../monitoring/index.js";

// ── Keyboard shortcuts ──────────────────────────────────────────────────────
// Keys are stored as combos like "j", "/", "Shift+D" or "Ctrl+Alt+K". On the
// torrent list they act on the highlighted row, or on the selected torrents
// when no row is highlighted; on a view page they act on that torrent.

export const KEYBOARD_ACTIONS = [
  { id: "nextRow", label: "Next torrent", hint: "Highlight the next torrent in the list.", defaultKey: "j" },
  { id: "prevRow", label: "Previous torrent", hint: "Highlight the previous torrent in the list.", defaultKey: "k" },
  { id: "toggleSelect", label: "Select torrent", hint: "Tick or untick the highlighted torrent's checkbox.", defaultKey: "x" },
  { id: "copyMagnet", label: "Copy magnet link", hint: "Copies the highlighted torrent, or every selected one.", defaultKey: "c" },
  { id: "send", label: "Send to torrent client", hint: "Sends the highlighted torrent, or every selected one.", defaultKey: "s" },
  { id: "download", label: "Download .torrent file", hint: "Downloads the highlighted torrent, or every selected one.", defaultKey: "d" },
  { id: "selectAll", label: "Select all visible", hint: "Ticks every visible torrent, or unticks them all when they already are.", defaultKey: "a" },
  { id: "invertSelection", label: "Invert selection", hint: "Swaps which visible torrents are ticked.", defaultKey: "i" },
  { id: "openTorrent", label: "Open torrent page", hint: "Opens the highlighted torrent's page.", defaultKey: "o" },
  { id: "openNewTab", label: "Open in a new tab", hint: "Opens the highlighted torrent's page in a background tab.", defaultKey: "Shift+o" },
  { id: "nextPage", label: "Next page", hint: "Loads more results with Show more, or goes to the next page.", defaultKey: "n" },
  { id: "prevPage", label: "Previous page", hint: "Goes to the previous page of results.", defaultKey: "p" },
  { id: "quickSearch", label: "Open Quick Search", hint: "Opens the Quick Search popup.", defaultKey: "q" },
  { id: "focusSearch", label: "Focus the search box", hint: "Jumps to Nyaa's search field.", defaultKey: "/" },
  { id: "toggleMonitored", label: "Open the Monitored sidebar", hint: "Opens or closes it. While it's open, J/K, S, C, D, O and X act on its uploads (X dismisses one).", defaultKey: "m" },
  { id: "monitorPage", label: "Monitor this user or search", hint: "On a user page, presses Monitor / Unmonitor; on search results, opens Keyword Monitor for that search.", defaultKey: "Shift+m" },
];

export const NE_KB_FOCUS_CLASS = "ne-kb-focus";

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Dead"]);

// Turns a keydown into a combo string, or null for lone modifier presses.
export function comboFromEvent(event) {
  if (!event?.key || MODIFIER_KEYS.has(event.key)) return null;
  let key = event.key;
  if (key === " ") key = "Space";
  const parts = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.metaKey) parts.push("Meta");
  if (key.length === 1) {
    // Letters keep Shift explicitly; other characters already show it
    // ("?" rather than Shift+/).
    if (/[a-z]/i.test(key)) {
      if (event.shiftKey) parts.push("Shift");
      key = key.toLowerCase();
    }
  } else if (event.shiftKey) {
    parts.push("Shift");
  }
  parts.push(key.length === 1 ? key : key[0].toUpperCase() + key.slice(1));
  return parts.join("+");
}

export function formatCombo(combo) {
  if (!combo) return "Not set";
  return combo
    .split("+")
    .map((part) => (part.length === 1 ? part.toUpperCase() : part))
    .join(" + ");
}

export function getShortcutBindings(prefs) {
  const custom =
    prefs?.keyboardShortcuts && typeof prefs.keyboardShortcuts === "object"
      ? prefs.keyboardShortcuts
      : {};
  const bindings = {};
  // Keys you picked yourself win: a default that clashes with one of them
  // (say, from an action added in an update) starts out unset.
  const taken = new Set(
    KEYBOARD_ACTIONS.map((action) => custom[action.id]).filter(
      (value) => typeof value === "string" && value,
    ),
  );
  for (const action of KEYBOARD_ACTIONS) {
    const value = custom[action.id];
    if (typeof value === "string") bindings[action.id] = value;
    else bindings[action.id] = taken.has(action.defaultKey) ? "" : action.defaultKey;
  }
  return bindings;
}

let shortcutState = { enabled: false, byCombo: new Map() };
let focusedRow = null;
let listenerBound = false;

// Shortcuts switched off one by one; they keep their key for when they're
// switched back on.
export function getDisabledShortcuts(prefs) {
  return new Set(Array.isArray(prefs?.keyboardShortcutsOff) ? prefs.keyboardShortcutsOff : []);
}

async function loadShortcutState() {
  const prefs = await loadStoredPreferences();
  const byCombo = new Map();
  const off = getDisabledShortcuts(prefs);
  for (const [action, combo] of Object.entries(getShortcutBindings(prefs))) {
    if (combo && !off.has(action)) byCombo.set(combo, action);
  }
  shortcutState = { enabled: prefs.keyboardShortcutsEnabled !== false, byCombo };
  if (!shortcutState.enabled) setFocusedRow(null);
}

function isTypingTarget(target) {
  if (!(target instanceof Element)) return false;
  return !!target.closest(
    "input, textarea, select, [contenteditable=''], [contenteditable='true']",
  );
}

function isDialogOpen() {
  return !!document.querySelector(
    ".qbt-modal-overlay, .ne-monitor-modal-overlay, .quick-filter-popup, .quick-filter-overlay, .ne-settings-confirm-overlay, .changelog-container, .nyaa-enhancer-similar-modal-overlay, .nyaa-enhancer-screenshot-modal",
  );
}

function setFocusedRow(row) {
  if (focusedRow && focusedRow !== row) focusedRow.classList.remove(NE_KB_FOCUS_CLASS);
  focusedRow = row;
  if (!row) return;
  row.classList.add(NE_KB_FOCUS_CLASS);
  row.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function currentFocusedRow() {
  if (focusedRow && (!focusedRow.isConnected || focusedRow.style.display === "none")) {
    setFocusedRow(null);
  }
  return focusedRow;
}

function moveFocus(step) {
  const rows = getVisibleTorrentDataRows();
  if (!rows.length) return;
  const index = rows.indexOf(currentFocusedRow());
  const next =
    index === -1
      ? step > 0
        ? 0
        : rows.length - 1
      : Math.min(rows.length - 1, Math.max(0, index + step));
  setFocusedRow(rows[next]);
}

function isViewPage() {
  return window.location.pathname.startsWith("/view/");
}

function viewPageMagnet() {
  return document.querySelector('.container a[href^="magnet:"]')?.href || "";
}

async function copyMagnet(magnetUrl, historyItem) {
  try {
    await navigator.clipboard.writeText(magnetUrl);
    if (historyItem) recordHistoryAction("save", historyItem);
    showNotification("Magnet link copied to clipboard!", true);
  } catch {
    showNotification("Failed to copy magnet link", false);
  }
}

function rowDownload(row) {
  const link = row.querySelector('a[href$=".torrent"]');
  if (!link) return null;
  return {
    url: link.href,
    filename: getTitleFromRow(row) || "",
    id: getTorrentIdFromRow(row),
    hash: getInfoHashFromMagnet(row.querySelector('a[href^="magnet:"]')?.href || ""),
  };
}

function nothingToActOn() {
  showNotification("Highlight a torrent (J/K) or select some first.", false);
}

const ACTIONS = {
  nextRow: () => moveFocus(1),
  prevRow: () => moveFocus(-1),
  toggleSelect: () => {
    const checkbox = currentFocusedRow()?.querySelector(".magnet-checkbox");
    if (!checkbox) return;
    checkbox.checked = !checkbox.checked;
    setTorrentCheckboxAnchor(checkbox);
    updateSelectionCounterDisplay(
      document.querySelector(".magnet-selection-counter"),
      countVisibleCheckedTorrents(),
    );
  },
  copyMagnet: () => {
    if (isViewPage()) {
      const magnet = viewPageMagnet();
      if (magnet) copyMagnet(magnet, torrentFromViewPage(magnet).historyItem);
      return;
    }
    const row = currentFocusedRow();
    if (row) {
      const torrent = torrentFromRow(row);
      if (torrent) copyMagnet(torrent.magnetUrl, torrent.historyItem);
    } else if (getSelectedVisibleTorrentRows().length) {
      copySelectedMagnets();
    } else {
      nothingToActOn();
    }
  },
  send: () => {
    if (isViewPage()) {
      const magnet = viewPageMagnet();
      if (magnet) sendTorrents([torrentFromViewPage(magnet)]);
      return;
    }
    const row = currentFocusedRow();
    if (row) sendTorrents([torrentFromRow(row)]);
    else if (getSelectedVisibleTorrentRows().length) sendSelectedTorrents();
    else nothingToActOn();
  },
  download: () => {
    if (isViewPage()) {
      document.querySelector('.container a[href^="/download/"][href$=".torrent"]')?.click();
      return;
    }
    const row = currentFocusedRow();
    if (row) {
      const torrent = rowDownload(row);
      if (torrent) downloadTorrents([torrent], "torrent.zip");
    } else if (getSelectedVisibleTorrentRows().length) {
      downloadSelectedTorrents();
    } else {
      nothingToActOn();
    }
  },
  selectAll: () => {
    const boxes = getVisibleTorrentDataRows()
      .map((row) => row.querySelector(".magnet-checkbox"))
      .filter(Boolean);
    if (!boxes.length) return;
    setVisibleTorrentSelection(!boxes.every((box) => box.checked));
  },
  invertSelection: () => invertSelection(),
  openTorrent: () => {
    const link = focusedTorrentLink();
    if (link) window.location.href = link.href;
  },
  openNewTab: () => {
    const link = focusedTorrentLink();
    if (link) window.open(link.href, "_blank", "noopener");
  },
  nextPage: () => {
    const showMore = document.querySelector(".ne-show-more__button");
    if (showMore && !showMore.disabled && showMore.offsetParent !== null) {
      showMore.click();
      return;
    }
    const next = document.querySelector('ul.pagination a[rel="next"], ul.pagination li.next a');
    if (next?.href) window.location.href = next.href;
  },
  prevPage: () => {
    const prev = document.querySelector('ul.pagination a[rel="prev"], ul.pagination li.previous a');
    if (prev?.href) window.location.href = prev.href;
  },
  quickSearch: () => {
    const button = document.querySelector(".quick-filter-button");
    if (button && !button.classList.contains("nyaa-enhancer-toolbar__btn--hidden")) button.click();
    else showQuickFilterPopup?.();
  },
  focusSearch: () => {
    // Nyaa has more than one search box (some hidden by the layout).
    const input = [...document.querySelectorAll('input[name="q"]')].find(
      (el) => el.offsetParent !== null,
    );
    if (!input) return;
    input.focus();
    input.select();
  },
};

// ── Monitored sidebar ───────────────────────────────────────────────────────
// While the sidebar is open, the row shortcuts work on its uploads instead
// of the torrent list.

function sidebarItems() {
  return [...document.querySelectorAll(".ne-monitor-sidebar .ne-monitor-item")];
}

function focusedSidebarItem() {
  const key = getSidebarKeyboardFocus();
  return key ? sidebarItems().find((item) => item.dataset.kbKey === key) || null : null;
}

function moveSidebarFocus(step) {
  const items = sidebarItems();
  if (!items.length) return;
  const index = items.indexOf(focusedSidebarItem());
  const next =
    index === -1 ? (step > 0 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, index + step));
  setSidebarKeyboardFocus(items[next].dataset.kbKey);
  items[next].scrollIntoView({ block: "nearest" });
}

function clickInFocusedItem(selector) {
  const item = focusedSidebarItem();
  if (!item) {
    showNotification("Highlight an upload with J/K first.", false);
    return;
  }
  item.querySelector(selector)?.click();
}

const SIDEBAR_ACTIONS = {
  nextRow: () => moveSidebarFocus(1),
  prevRow: () => moveSidebarFocus(-1),
  send: () => clickInFocusedItem('[data-action="send"]'),
  copyMagnet: () => clickInFocusedItem('[data-action="copy"]'),
  download: () => clickInFocusedItem('[data-action="download"]'),
  toggleSelect: () => {
    // X dismisses the highlighted upload and moves on to the next one.
    const item = focusedSidebarItem();
    if (!item) {
      showNotification("Highlight an upload with J/K first.", false);
      return;
    }
    const items = sidebarItems();
    const neighbour = items[items.indexOf(item) + 1] || items[items.indexOf(item) - 1];
    setSidebarKeyboardFocus(neighbour?.dataset.kbKey || "");
    item.querySelector('[data-action="dismiss"]')?.click();
  },
  openTorrent: () => {
    const link = focusedSidebarItem()?.querySelector(".ne-monitor-item__title");
    if (link) window.location.href = link.href;
  },
  openNewTab: () => {
    const link = focusedSidebarItem()?.querySelector(".ne-monitor-item__title");
    if (link) window.open(link.href, "_blank", "noopener");
  },
};

function monitorCurrentPage() {
  const userButton = document.querySelector(".monitor-button");
  if (userButton) {
    userButton.click();
    return;
  }
  if (document.querySelector("table.torrent-list")) showKeywordMonitorPopup();
}

function onKeyDown(event) {
  if (!shortcutState.enabled || event.defaultPrevented) return;
  if (document.body?.dataset.neRecordingShortcut) return;
  if (isTypingTarget(event.target) || isDialogOpen()) return;
  const combo = comboFromEvent(event);
  const action = combo && shortcutState.byCombo.get(combo);
  if (!action) return;
  // Holding J/K keeps moving; other actions run once per press.
  if (event.repeat && action !== "nextRow" && action !== "prevRow") return;
  if (action === "toggleMonitored") {
    if (toggleMonitorSidebar()) event.preventDefault();
    return;
  }
  if (action === "monitorPage") {
    event.preventDefault();
    monitorCurrentPage();
    return;
  }
  if (isMonitorSidebarOpen() && SIDEBAR_ACTIONS[action]) {
    event.preventDefault();
    SIDEBAR_ACTIONS[action]();
    return;
  }
  const listOnly = [
    "nextRow",
    "prevRow",
    "toggleSelect",
    "selectAll",
    "invertSelection",
    "openTorrent",
    "openNewTab",
    "nextPage",
    "prevPage",
    "quickSearch",
  ].includes(action);
  if (listOnly && !document.querySelector("table.torrent-list")) return;
  event.preventDefault();
  ACTIONS[action]?.();
}

export async function initKeyboardShortcuts() {
  await loadShortcutState();
  if (listenerBound) return;
  listenerBound = true;
  document.addEventListener("keydown", onKeyDown);
  // A click on a row moves the highlight there, so J/K continue from it.
  document.addEventListener("click", (event) => {
    if (!shortcutState.enabled || !focusedRow) return;
    const row = event.target.closest?.("table.torrent-list tbody tr");
    if (row && getVisibleTorrentDataRows().includes(row)) setFocusedRow(row);
  });
}

export function refreshKeyboardShortcuts() {
  return loadShortcutState();
}

function focusedTorrentLink() {
  const links = currentFocusedRow()?.querySelectorAll('td[colspan="2"] a[href^="/view/"]');
  return links?.[links.length - 1] || null;
}
