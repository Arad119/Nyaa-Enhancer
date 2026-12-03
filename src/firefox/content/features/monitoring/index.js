import { loadStoredPreferences, savePreferences } from "../../../shared/prefs.js";
import { getTorrentProfiles } from "../../../shared/torrent-profiles.js";
import {
  buildNyaaMagnetUrl,
  getCurrentNyaaSite,
  getTorrentDownloadUrlForSite,
  getTorrentViewUrlForSite,
} from "../../../shared/urls.js";
import { trapFocus } from "../../core/focus-trap.js";
import { keywordMatchesTitle } from "../../core/release.js";
import { countVisibleCheckedTorrents, escapeHtml, getTitleFromRow, getTitleAndSizeFilterFailures, getTorrentIdFromRow, qbtPlanForProfile, sendTorrentToProfile, sendTorrents, showNotification, updateSelectionCounterDisplay } from "../../internal.js";
import { getCategoryGroupsForSite } from "../filters/categories.js";
import { recordHistoryAction } from "../history/index.js";
import { getHistoryHashIndex } from "../history/store.js";
import {
  MONITOR_FILTER_LABELS,
  MONITOR_MUTED_FOREVER,
  MONITOR_MUTE_OPTIONS,
  MONITOR_PENDING_MAX,
  MONITOR_REQUEST_GAP_MS,
  MONITOR_SITES,
  MONITOR_SITE_LABELS,
  addKeywordMonitor,
  addUserMonitor,
  allMonitors,
  countPending,
  fetchMonitorItems,
  getMonitorPageUrl,
  isMonitorMuted,
  keywordMonitorKey,
  loadMonitorData,
  mergeHidden,
  mergePending,
  monitorDisplayName,
  monitorScopeLabel,
  mutedLabel,
  normalizeKeywordScope,
  normalizeMonitorCheckMinutes,
  removeUserMonitor,
  siteOf,
  sleep,
  stateOf,
  updateMonitor,
  updateMonitorState,
  userMonitorKey,
} from "./store.js";

export {
  MONITOR_CHECK_OPTIONS,
  MONITOR_FILTER_LABELS,
  MONITOR_MUTE_OPTIONS,
  MONITOR_SITES,
  MONITOR_SITE_LABELS,
  addKeywordMonitor,
  addUserMonitor,
  getMonitorPageUrl,
  isMonitorMuted,
  keywordMonitorKey,
  loadMonitorData,
  monitorDisplayName,
  monitorScopeLabel,
  moveMonitor,
  mutedLabel,
  normalizeMonitorCheckMinutes,
  removeMonitor,
  stateOf,
  updateMonitor,
  userMonitorKey,
} from "./store.js";

// ── Checking ────────────────────────────────────────────────────────────────
// A monitor watches an uploader or a search and keeps the torrents newer than
// the last one it saw as pending until you dismiss them. New torrents are
// found by comparing torrent IDs, so a deleted upload never looks new.

function legacySeenId(st) {
  const value = parseInt(st.legacy?.lastDismissedTorrentId, 10);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// Returns { ok, fresh, hidden, lastSeenId, baseline }: fresh items become
// pending, hidden ones were held back by the Filters panel rules.
async function checkOneMonitor(entry, kind, prefs, st) {
  const knownSeenId = Number.isFinite(st.lastSeenId) ? st.lastSeenId : legacySeenId(st);
  const result = await fetchMonitorItems(entry, kind, knownSeenId);
  if (!result.ok) return { ok: false };
  const items = result.items;
  const maxId = items[0]?.id || 0;

  const sortItems = (list) => {
    const fresh = [];
    const hidden = [];
    for (const item of list) {
      const reasons = entry.applyFilters ? getTitleAndSizeFilterFailures(item, prefs) : [];
      if (reasons.length) hidden.push({ id: item.id, title: item.title, reasons });
      else fresh.push(item);
    }
    return { fresh, hidden };
  };

  if (knownSeenId == null) {
    // First check: remember where the feed is now. Monitors saved before
    // feeds were used carry over their "N new" count.
    const legacy = st.legacy || {};
    const legacyNew =
      kind === "user"
        ? Math.max(0, (legacy.torrentCount || 0) - (legacy.lastDismissedCount ?? legacy.torrentCount ?? 0))
        : 0;
    return {
      ok: true,
      baseline: true,
      ...sortItems(items.slice(0, Math.min(legacyNew, MONITOR_PENDING_MAX))),
      lastSeenId: maxId,
    };
  }
  return {
    ok: true,
    baseline: false,
    ...sortItems(items.filter((item) => item.id > knownSeenId)),
    lastSeenId: Math.max(knownSeenId, maxId),
  };
}

let checkInFlight = null;
let checkingNow = false;

function needsBaseline(st) {
  return !Number.isFinite(st.lastSeenId) && legacySeenId(st) == null;
}

// Checks monitors that are due (one shared interval across all tabs) plus
// any that were just added. `force` checks everything now. Muted monitors
// are skipped.
export async function runMonitorChecks({ force = false } = {}) {
  if (checkInFlight) {
    if (!force) return checkInFlight;
    await checkInFlight;
  }
  checkInFlight = (async () => {
    const data = await loadMonitorData();
    if (!data.users.length && !data.keywords.length) {
      removeMonitorSidebar();
      return;
    }
    renderMonitorSidebar(data);

    const minutes = normalizeMonitorCheckMinutes(data.prefs.monitorCheckMinutes);
    const lastRun = Number(data.prefs.monitorLastRunAt) || 0;
    const due =
      force || (minutes > 0 && Date.now() - lastRun >= minutes * 60 * 1000);
    const targets = allMonitors(data).filter(
      ({ entry }) =>
        !isMonitorMuted(entry) && (due || needsBaseline(stateOf(data.state, entry.id))),
    );
    if (!targets.length) return;
    if (due) await savePreferences({ monitorLastRunAt: Date.now() });

    checkingNow = true;
    renderMonitorSidebar(data);
    const results = new Map();
    try {
      for (let i = 0; i < targets.length; i++) {
        if (i) await sleep(MONITOR_REQUEST_GAP_MS);
        const { entry, kind } = targets[i];
        try {
          results.set(
            entry.id,
            await checkOneMonitor(entry, kind, data.prefs, stateOf(data.state, entry.id)),
          );
        } catch (error) {
          console.error("[Nyaa Enhancer] Monitor check failed:", error);
          results.set(entry.id, { ok: false });
        }
      }
      await autoSendFresh(data, targets, results);
      await applyMonitorResults(results);
    } finally {
      checkingNow = false;
    }
    renderMonitorSidebar(await loadMonitorData());
  })().finally(() => {
    checkInFlight = null;
  });
  return checkInFlight;
}

// Re-reads the state before saving, so dismissals made while the check ran
// (here or in another tab) are kept.
async function applyMonitorResults(results) {
  const now = Date.now();
  const data = await loadMonitorData();
  const state = { ...data.state };
  for (const [id, result] of results) {
    if (!allMonitors(data).some(({ entry }) => entry.id === id)) continue;
    const st = stateOf(state, id);
    if (!result.ok) {
      state[id] = { ...st, lastChecked: now, lastError: true };
      continue;
    }
    const next = { ...st, lastChecked: now };
    delete next.lastError;
    delete next.legacy;
    next.pending = mergePending(result.fresh, st.pending);
    next.hidden = mergeHidden(result.hidden, st.hidden);
    next.lastSeenId = Math.max(Number.isFinite(st.lastSeenId) ? st.lastSeenId : 0, result.lastSeenId);
    state[id] = next;
  }
  await savePreferences({ monitorState: state });
}

// Kept under its old name: settings and messaging call it after changes.
export function checkMonitoredUsers() {
  return runMonitorChecks();
}

// ── Sending new matches automatically ───────────────────────────────────────

// Monitors with a client picked send their new matches straight to it,
// skipping torrents you already copied, downloaded or sent (History) and
// ones the client already has. Each sent item is labelled in the sidebar.
async function autoSendFresh(data, targets, results) {
  const profiles = getTorrentProfiles(data.prefs);
  const jobs = targets.filter(({ entry }) => {
    const result = results.get(entry.id);
    return entry.autoSendProfile && result?.ok && !result.baseline && result.fresh.length;
  });
  if (!jobs.length || !profiles.length) return;
  const history = await getHistoryHashIndex().catch(() => null);
  const handled = (hash) =>
    ["download", "save", "send"].some((action) => history?.hashes?.[action]?.has(hash));
  const sentItems = [];
  for (const { entry } of jobs) {
    const profile = profiles.find((p) => p.id === entry.autoSendProfile);
    if (!profile) continue;
    const plan = qbtPlanForProfile(data.prefs, profile);
    for (const item of results.get(entry.id).fresh) {
      if (handled(item.hash)) {
        item.sent = "Already in History";
        continue;
      }
      const torrent = monitorItemTorrent(item, siteOf(entry));
      const outcome = await sendTorrentToProfile(torrent, profile, data.prefs, plan);
      if (outcome.ok) {
        item.sent = `Sent to ${profile.name}`;
        sentItems.push(torrent.historyItem);
      } else if (outcome.error === "already_exists") {
        item.sent = `Already in ${profile.name}`;
      } else {
        item.sent = `Couldn't send to ${profile.name}`;
        item.sendFailed = true;
      }
    }
  }
  if (sentItems.length) {
    recordHistoryAction("send", sentItems);
    showNotification(
      `Sent ${sentItems.length} new monitored torrent${sentItems.length === 1 ? "" : "s"} to your client`,
      true,
    );
  }
}

// ── Dismissing ──────────────────────────────────────────────────────────────

const cleared = (st) => ({ ...st, pending: [], hidden: { count: 0, items: [] } });

export function dismissAllMonitorUpdates() {
  return updateMonitorState(null, cleared);
}

export function dismissMonitorGroup(id) {
  return updateMonitorState(id, cleared);
}

export function dismissMonitorItem(id, itemId) {
  return updateMonitorState(id, (st) => ({
    ...st,
    pending: st.pending.filter((item) => item.id !== itemId),
  }));
}

// ── Sidebar ─────────────────────────────────────────────────────────────────

let sidebarOpen = false;
let sidebarDocListenersBound = false;
// The upload highlighted with keyboard shortcuts ("monitorId:torrentId").
let sidebarKeyboardFocus = "";

export function isMonitorSidebarOpen() {
  return sidebarOpen && !!document.querySelector(".ne-monitor-sidebar");
}

export function toggleMonitorSidebar() {
  if (!document.querySelector(".ne-monitor-sidebar")) return false;
  setSidebarOpen(!sidebarOpen);
  return true;
}

export function getSidebarKeyboardFocus() {
  return sidebarKeyboardFocus;
}

export function setSidebarKeyboardFocus(key) {
  sidebarKeyboardFocus = key || "";
  document.querySelectorAll(".ne-monitor-sidebar .ne-monitor-item").forEach((item) => {
    item.classList.toggle("ne-kb-focus", !!key && item.dataset.kbKey === key);
  });
}
// Monitors whose "held back by filters" list is expanded.
const expandedHidden = new Set();

function setSidebarOpen(open) {
  sidebarOpen = open;
  if (!open) sidebarKeyboardFocus = "";
  const sidebar = document.querySelector(".ne-monitor-sidebar");
  if (!sidebar) return;
  sidebar.classList.toggle("is-open", open);
  sidebar.querySelector(".ne-monitor-sidebar__tab")?.setAttribute("aria-expanded", String(open));
}

function timeAgo(seconds) {
  if (!seconds) return "";
  const diff = Math.max(0, Date.now() / 1000 - seconds);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  return `${Math.floor(diff / 86400)} d ago`;
}

export function removeMonitorSidebar() {
  document.querySelector(".ne-monitor-sidebar")?.remove();
  clearTimeout(nextCheckTimer);
  lastSidebarData = null;
}

function ensureSidebar() {
  let sidebar = document.querySelector(".ne-monitor-sidebar");
  if (sidebar) return sidebar;
  sidebar = document.createElement("aside");
  sidebar.className = "ne-monitor-sidebar";
  sidebar.setAttribute("aria-label", "Monitored uploads");
  sidebar.innerHTML = `
    <button type="button" class="ne-monitor-sidebar__tab" aria-expanded="false" aria-controls="ne-monitor-panel" title="Monitored uploads">
      <i class="fa fa-bell" aria-hidden="true"></i>
      <span class="ne-monitor-sidebar__count" hidden>0</span>
    </button>
    <div class="ne-monitor-sidebar__panel" id="ne-monitor-panel" role="dialog" aria-label="Monitored uploads">
      <div class="ne-monitor-sidebar__head">
        <div class="ne-monitor-sidebar__heading">
          <h3 class="ne-monitor-sidebar__title">Monitored</h3>
          <span class="ne-monitor-sidebar__status" role="status"></span>
        </div>
        <button type="button" class="ne-monitor-sidebar__icon-btn ne-monitor-sidebar__check" title="Check now" aria-label="Check now">
          <i class="fa fa-refresh" aria-hidden="true"></i>
        </button>
        <a class="ne-monitor-sidebar__icon-btn" href="/settings#ne-settings-monitoring" title="Monitor settings" aria-label="Monitor settings">
          <i class="fa fa-cog" aria-hidden="true"></i>
        </a>
        <button type="button" class="ne-monitor-sidebar__icon-btn ne-monitor-sidebar__close" title="Close" aria-label="Close">
          <i class="fa fa-times" aria-hidden="true"></i>
        </button>
      </div>
      <div class="ne-monitor-sidebar__body"></div>
      <div class="ne-monitor-sidebar__footer" hidden>
        <button type="button" class="ne-monitor-sidebar__link ne-monitor-sidebar__dismiss-all">
          <i class="fa fa-check" aria-hidden="true"></i> Dismiss all
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(sidebar);

  sidebar
    .querySelector(".ne-monitor-sidebar__tab")
    .addEventListener("click", () => setSidebarOpen(!sidebarOpen));
  sidebar
    .querySelector(".ne-monitor-sidebar__close")
    .addEventListener("click", () => setSidebarOpen(false));
  // Closes on a click elsewhere on the page or Escape, like a popover.
  if (!sidebarDocListenersBound) {
    sidebarDocListenersBound = true;
    document.addEventListener("mousedown", (event) => {
      const current = document.querySelector(".ne-monitor-sidebar");
      const inPopup = event.target.closest?.(
        ".qbt-modal-overlay, .ne-monitor-modal-overlay, .magnet-notification-container",
      );
      if (sidebarOpen && current && !current.contains(event.target) && !inPopup) {
        setSidebarOpen(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && sidebarOpen && !document.querySelector(".qbt-modal-overlay")) {
        setSidebarOpen(false);
      }
    });
  }
  sidebar
    .querySelector(".ne-monitor-sidebar__dismiss-all")
    .addEventListener("click", async () => {
      await dismissAllMonitorUpdates();
      showNotification("Updates dismissed", true);
    });
  sidebar.querySelector(".ne-monitor-sidebar__check").addEventListener("click", () => {
    runMonitorChecks({ force: true });
  });
  setSidebarOpen(sidebarOpen);
  return sidebar;
}

function monitorItemTorrent(item, site) {
  return {
    magnetUrl: buildNyaaMagnetUrl(item.hash, item.title),
    torrentUrl: getTorrentDownloadUrlForSite(item.id, site),
    title: item.title,
    historyItem: { id: String(item.id), title: item.title, hash: item.hash },
  };
}

function buildItem(item, entry) {
  const site = siteOf(entry);
  const el = document.createElement("li");
  el.className = "ne-monitor-item";
  el.dataset.kbKey = `${entry.id}:${item.id}`;
  if (el.dataset.kbKey === sidebarKeyboardFocus) el.classList.add("ne-kb-focus");
  const meta = [item.size, item.seeders ? `${item.seeders} S` : "", timeAgo(item.date)]
    .filter(Boolean)
    .join(" · ");
  el.innerHTML = `
    <a class="ne-monitor-item__title" target="_blank" rel="noopener"></a>
    <div class="ne-monitor-item__row">
      <span class="ne-monitor-item__meta"></span>
      <span class="ne-monitor-item__actions">
        <button type="button" class="ne-monitor-item__action" data-action="copy" title="Copy magnet link" aria-label="Copy magnet link"><i class="fa fa-clipboard" aria-hidden="true"></i></button>
        <button type="button" class="ne-monitor-item__action" data-action="send" title="Send to torrent client" aria-label="Send to torrent client"><i class="fa fa-cloud-upload" aria-hidden="true"></i></button>
        <a class="ne-monitor-item__action" data-action="download" title="Download .torrent" aria-label="Download .torrent"><i class="fa fa-download" aria-hidden="true"></i></a>
        <button type="button" class="ne-monitor-item__action" data-action="dismiss" title="Dismiss" aria-label="Dismiss"><i class="fa fa-times" aria-hidden="true"></i></button>
      </span>
    </div>
  `;
  const title = el.querySelector(".ne-monitor-item__title");
  title.href = getTorrentViewUrlForSite(item.id, site);
  title.textContent = item.title;
  title.title = item.title;
  el.querySelector(".ne-monitor-item__meta").textContent = meta;
  if (item.sent) {
    const sent = document.createElement("span");
    sent.className = `ne-monitor-item__sent${item.sendFailed ? " is-failed" : ""}`;
    sent.textContent = item.sent;
    el.querySelector(".ne-monitor-item__row").before(sent);
  }
  el.querySelector('[data-action="download"]').href = getTorrentDownloadUrlForSite(item.id, site);

  const torrent = monitorItemTorrent(item, site);
  el.querySelector('[data-action="copy"]').addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(torrent.magnetUrl);
      recordHistoryAction("save", torrent.historyItem);
      showNotification("Magnet link copied to clipboard!", true);
    } catch {
      showNotification("Failed to copy magnet link", false);
    }
  });
  el.querySelector('[data-action="send"]').addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await sendTorrents([torrent]);
    } finally {
      button.disabled = false;
    }
  });
  el.querySelector('[data-action="dismiss"]').addEventListener("click", () => {
    dismissMonitorItem(entry.id, item.id);
  });
  return el;
}

function buildHiddenNote(entry, hidden) {
  const wrap = document.createElement("div");
  wrap.className = "ne-monitor-hidden";
  const open = expandedHidden.has(entry.id);
  wrap.innerHTML = `
    <button type="button" class="ne-monitor-hidden__toggle" aria-expanded="${open}">
      <i class="fa fa-filter" aria-hidden="true"></i>
      <span></span>
      <i class="fa fa-chevron-${open ? "up" : "down"} ne-monitor-hidden__chevron" aria-hidden="true"></i>
    </button>
    <ul class="ne-monitor-hidden__list" ${open ? "" : "hidden"}></ul>
  `;
  wrap.querySelector(".ne-monitor-hidden__toggle span").textContent =
    `${hidden.count} held back by your filters`;
  const list = wrap.querySelector(".ne-monitor-hidden__list");
  hidden.items.forEach((item) => {
    const li = document.createElement("li");
    const link = document.createElement("a");
    link.href = getTorrentViewUrlForSite(item.id, siteOf(entry));
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = item.title;
    const why = document.createElement("span");
    why.textContent = `Filtered by ${(item.reasons || []).join(", ")}`;
    li.append(link, why);
    list.appendChild(li);
  });
  if (hidden.count > hidden.items.length) {
    const more = document.createElement("li");
    more.className = "ne-monitor-hidden__more";
    more.textContent = `…and ${hidden.count - hidden.items.length} older`;
    list.appendChild(more);
  }
  wrap.querySelector(".ne-monitor-hidden__toggle").addEventListener("click", () => {
    if (expandedHidden.has(entry.id)) expandedHidden.delete(entry.id);
    else expandedHidden.add(entry.id);
    if (lastSidebarData) renderMonitorSidebar(lastSidebarData);
  });
  return wrap;
}

function buildGroup(entry, kind, st) {
  const pending = st.pending;
  const group = document.createElement("section");
  group.className = "ne-monitor-group";
  group.innerHTML = `
    <div class="ne-monitor-group__head">
      <div class="ne-monitor-group__info">
        <a class="ne-monitor-group__name" target="_blank" rel="noopener"></a>
        <span class="ne-monitor-group__scope"></span>
      </div>
      <span class="ne-monitor-group__count"></span>
      <span class="ne-monitor-group__actions">
        <button type="button" class="ne-monitor-sidebar__icon-btn" data-group="send" title="Send all to your client" aria-label="Send all to your client"><i class="fa fa-cloud-upload" aria-hidden="true"></i></button>
        <button type="button" class="ne-monitor-sidebar__icon-btn" data-group="open" title="Open all in new tabs" aria-label="Open all in new tabs"><i class="fa fa-external-link" aria-hidden="true"></i></button>
        <button type="button" class="ne-monitor-sidebar__icon-btn" data-group="dismiss" title="Dismiss these" aria-label="Dismiss these"><i class="fa fa-check" aria-hidden="true"></i></button>
      </span>
    </div>
    <ul class="ne-monitor-group__items"></ul>
  `;
  const name = group.querySelector(".ne-monitor-group__name");
  name.href = getMonitorPageUrl(entry, kind);
  name.innerHTML = `<i class="fa fa-${kind === "user" ? "user" : "search"}" aria-hidden="true"></i> ${escapeHtml(monitorDisplayName(entry, kind))}`;
  const scope = [monitorScopeLabel(entry, kind), mutedLabel(entry)].filter(Boolean).join(" · ");
  const scopeEl = group.querySelector(".ne-monitor-group__scope");
  scopeEl.textContent = scope;
  scopeEl.hidden = !scope;
  const count = group.querySelector(".ne-monitor-group__count");
  count.textContent = `${pending.length} new`;
  count.hidden = !pending.length;
  group.querySelectorAll('[data-group="send"], [data-group="open"]').forEach((button) => {
    button.hidden = pending.length < 2;
  });

  const torrents = () => pending.map((item) => monitorItemTorrent(item, siteOf(entry)));
  group.querySelector('[data-group="send"]').addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await sendTorrents(torrents());
    } finally {
      button.disabled = false;
    }
  });
  group.querySelector('[data-group="open"]').addEventListener("click", async () => {
    const urls = pending.map((item) => getTorrentViewUrlForSite(item.id, siteOf(entry)));
    try {
      const result = await browser.runtime.sendMessage({ type: "openTabs", urls });
      if (!result?.ok) throw new Error(result?.error || "failed");
    } catch {
      urls.forEach((url) => window.open(url, "_blank", "noopener"));
    }
  });
  group.querySelector('[data-group="dismiss"]').addEventListener("click", () => {
    expandedHidden.delete(entry.id);
    dismissMonitorGroup(entry.id);
  });
  const list = group.querySelector(".ne-monitor-group__items");
  pending.forEach((item) => list.appendChild(buildItem(item, entry)));
  if (st.hidden.count) group.appendChild(buildHiddenNote(entry, st.hidden));
  return group;
}

export function renderMonitorSidebar(data) {
  if (!data.users.length && !data.keywords.length) {
    removeMonitorSidebar();
    return;
  }
  const sidebar = ensureSidebar();
  const body = sidebar.querySelector(".ne-monitor-sidebar__body");
  const total = countPending(data);
  const groups = allMonitors(data)
    .map(({ entry, kind }) => ({ entry, kind, st: stateOf(data.state, entry.id) }))
    .filter(({ st }) => st.pending.length || st.hidden.count);

  const scrollTop = body.scrollTop;
  body.innerHTML = "";
  if (!groups.length) {
    const empty = document.createElement("div");
    empty.className = "ne-monitor-sidebar__empty";
    empty.innerHTML = checkingNow
      ? '<i class="fa fa-refresh fa-spin" aria-hidden="true"></i><span>Checking your monitors…</span>'
      : '<i class="fa fa-bell-o" aria-hidden="true"></i><span>You\'re all caught up</span>';
    body.appendChild(empty);
  } else {
    groups.forEach(({ entry, kind, st }) => body.appendChild(buildGroup(entry, kind, st)));
  }
  body.scrollTop = scrollTop;

  lastSidebarData = data;
  updateSidebarStatus(data);
  scheduleNextMonitorCheck(data.prefs);

  const count = sidebar.querySelector(".ne-monitor-sidebar__count");
  count.textContent = total > 99 ? "99+" : String(total);
  count.hidden = total === 0;
  sidebar.querySelector(".ne-monitor-sidebar__tab").title = total
    ? `${total} new upload${total === 1 ? "" : "s"} from your monitors`
    : "Monitored uploads";
  sidebar.classList.toggle("has-updates", total > 0);
  sidebar.classList.toggle("is-checking", checkingNow);
  sidebar.querySelector(".ne-monitor-sidebar__footer").hidden = !groups.length;
  sidebar.querySelector(".ne-monitor-sidebar__check").disabled = checkingNow;
}

// When the next automatic check is due, or null for "Check now" only.
function nextMonitorCheckAt(prefs) {
  const minutes = normalizeMonitorCheckMinutes(prefs.monitorCheckMinutes);
  if (minutes <= 0) return null;
  return (Number(prefs.monitorLastRunAt) || 0) + minutes * 60 * 1000;
}

function timeUntil(ms) {
  const minutes = Math.ceil((ms - Date.now()) / 60000);
  if (minutes <= 1) return "in under a minute";
  if (minutes < 60) return `in ${minutes} min`;
  return `in ${Math.round(minutes / 60)} h`;
}

// "Checked 4 min ago · next in 1 min", so a quiet sidebar is clearly waiting
// for its next check rather than stuck.
function updateSidebarStatus(data) {
  const status = document.querySelector(".ne-monitor-sidebar__status");
  if (!status) return;
  const states = allMonitors(data).map(({ entry }) => stateOf(data.state, entry.id));
  const failed = states.filter((st) => st.lastError).length;
  const lastChecked = Math.max(0, ...states.map((st) => st.lastChecked || 0));
  const nextAt = nextMonitorCheckAt(data.prefs);
  const parts = [];
  if (failed) parts.push(`${failed} couldn't be checked`);
  else if (lastChecked) parts.push(`Checked ${timeAgo(Math.floor(lastChecked / 1000))}`);
  parts.push(nextAt == null ? "checks only on Check now" : `next ${timeUntil(nextAt)}`);
  status.textContent = checkingNow ? "Checking…" : parts.join(" · ");
  status.title = nextAt == null
    ? "Automatic checks are off. Change this under Settings → Monitoring."
    : `Next automatic check at ${new Date(Math.max(nextAt, Date.now())).toLocaleTimeString()}. Change how often under Settings → Monitoring.`;
  status.classList.toggle("is-error", !checkingNow && failed > 0);
}

let lastSidebarData = null;
let nextCheckTimer = 0;

// While a page stays open, run the next check when it falls due. Every tab
// schedules one; the first to run claims it and the others then find it not
// due yet. A little jitter keeps tabs from starting at the same moment.
function scheduleNextMonitorCheck(prefs) {
  clearTimeout(nextCheckTimer);
  const nextAt = nextMonitorCheckAt(prefs);
  if (nextAt == null) return;
  const delay = Math.max(5000, nextAt - Date.now()) + Math.random() * 3000;
  nextCheckTimer = setTimeout(() => {
    if (document.visibilityState === "visible") runMonitorChecks();
  }, delay);
}

let storageListenerBound = false;

// Keeps the sidebar in step with dismissals and checks made in other tabs.
export function initMonitoring() {
  if (!storageListenerBound) {
    storageListenerBound = true;
    browser.storage.onChanged.addListener((changes, area) => {
      const listsChanged =
        area === "local" &&
        (changes.monitoredUsers ||
          changes.monitoredKeywords ||
          changes.monitorState ||
          changes.monitorLastRunAt);
      const intervalChanged = changes.monitorCheckMinutes;
      if (listsChanged || intervalChanged) {
        loadMonitorData().then(renderMonitorSidebar);
      }
    });
    // A tab in the background skips its timer; catch up when it's shown.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && lastSidebarData) runMonitorChecks();
    });
    // Keeps "Checked … · next in …" current while the page stays open.
    setInterval(() => {
      if (lastSidebarData && !checkingNow) updateSidebarStatus(lastSidebarData);
    }, 30 * 1000);
  }
  return runMonitorChecks();
}

// ── Editing a monitor (Settings page) ───────────────────────────────────────

function muteOptionsHtml(entry) {
  const muted = isMonitorMuted(entry);
  const current = muted
    ? `<option value="keep" selected>${escapeHtml(mutedLabel(entry))}</option>`
    : "";
  return (
    current +
    MONITOR_MUTE_OPTIONS.map(
      (option) =>
        `<option value="${option.value}" ${!muted && option.value === 0 ? "selected" : ""}>${option.value === 0 && muted ? "Unmute" : option.label}</option>`,
    ).join("")
  );
}

function muteValueToUntil(value, entry) {
  if (value === "keep") return entry.mutedUntil;
  const minutes = Number(value);
  if (minutes === -1) return MONITOR_MUTED_FOREVER;
  if (minutes > 0) return Date.now() + minutes * 60 * 1000;
  return 0;
}

export async function openMonitorEditor(kind, id, { onSaved } = {}) {
  const data = await loadMonitorData();
  const entry = (kind === "user" ? data.users : data.keywords).find((item) => item.id === id);
  if (!entry) return;
  const profiles = getTorrentProfiles(data.prefs);
  const scope = { ...normalizeKeywordScope(entry), applyFilters: entry.applyFilters };
  const autoSendOptions = [
    `<option value="">Don't send automatically</option>`,
    ...profiles.map(
      (p) =>
        `<option value="${escapeHtml(p.id)}" ${p.id === entry.autoSendProfile ? "selected" : ""}>Send to ${escapeHtml(p.name)}</option>`,
    ),
  ].join("");

  openMonitorModal({
    title: kind === "user" ? `Edit ${entry.username}` : "Edit keyword monitor",
    confirmLabel: "Save",
    bodyHtml: `
      <label class="ne-monitor-form__field">
        <span>Name <em>(optional, shown instead of the ${kind === "user" ? "username" : "keyword"})</em></span>
        <input type="text" id="ne-me-name" value="${escapeHtml(entry.name || "")}" placeholder="${escapeHtml(kind === "user" ? entry.username : entry.keyword || "")}" maxlength="60" autocomplete="off" />
      </label>
      ${
        kind === "keyword"
          ? `<label class="ne-monitor-form__field">
        <span>Keyword or search</span>
        <input type="text" id="ne-me-keyword" value="${escapeHtml(entry.keyword || "")}" autocomplete="off" />
      </label>
      ${keywordScopeFieldsHtml("ne-me", scope, { showSite: false })}`
          : `<label class="ne-monitor-form__check">
        <input type="checkbox" id="ne-me-apply-filters" ${entry.applyFilters ? "checked" : ""} />
        <span>Apply my Filters panel rules (blocked/required keywords, resolution, codec, release group and file size)</span>
      </label>`
      }
      <div class="ne-monitor-form__grid">
        <label class="ne-monitor-form__field">
          <span>Mute</span>
          <select id="ne-me-mute">${muteOptionsHtml(entry)}</select>
        </label>
        <label class="ne-monitor-form__field">
          <span>New matches</span>
          <select id="ne-me-autosend" ${profiles.length ? "" : "disabled"}>${autoSendOptions}</select>
        </label>
      </div>
      <p class="ne-monitor-form__hint">${
        !profiles.length
          ? "Add a torrent client to send new matches automatically."
          : data.prefs.historyEnabled
            ? "Sending automatically skips torrents already in your History (copied, downloaded or sent) and ones the client already has."
            : "Sending automatically skips torrents the client already has. History is off, so torrents you only copied or downloaded can still be sent; turn History on in Settings to skip those too."
      } ${siteOf(entry) === "sukebei" ? "This monitor checks Sukebei." : ""}</p>
    `,
    onConfirm: async (modal) => {
      const patch = {
        name: modal.querySelector("#ne-me-name").value.trim(),
        mutedUntil: muteValueToUntil(modal.querySelector("#ne-me-mute").value, entry),
        autoSendProfile: modal.querySelector("#ne-me-autosend").value || "",
      };
      if (kind === "keyword") {
        const keyword = modal.querySelector("#ne-me-keyword").value.trim();
        const fields = readKeywordScopeFields(modal, "ne-me");
        if (!keyword && !fields.uploader) {
          showNotification("Enter a keyword (or an uploader) to monitor", false);
          return false;
        }
        const next = normalizeKeywordScope({ ...fields, keyword, site: siteOf(entry) });
        const latest = await loadMonitorData();
        const clash = latest.keywords.some(
          (item) => item.id !== id && keywordMonitorKey(item) === keywordMonitorKey(next),
        );
        if (clash) {
          showNotification("Another monitor already watches that search", false);
          return false;
        }
        Object.assign(patch, next, { applyFilters: fields.applyFilters });
      } else {
        patch.applyFilters = modal.querySelector("#ne-me-apply-filters").checked;
      }
      await updateMonitor(kind, id, patch);
      showNotification("Monitor saved", true);
      onSaved?.();
      return true;
    },
  });
}

// ── Popups ──────────────────────────────────────────────────────────────────

export function openMonitorModal({ title, bodyHtml, confirmLabel, onConfirm, onOpen }) {
  document.querySelector(".ne-monitor-modal-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "ne-monitor-modal-overlay";
  overlay.innerHTML = `
    <div class="ne-monitor-modal" role="dialog" aria-modal="true" aria-labelledby="ne-monitor-modal-title">
      <div class="ne-monitor-modal__head">
        <h3 id="ne-monitor-modal-title"></h3>
        <button type="button" class="ne-monitor-modal__close" aria-label="Close">&times;</button>
      </div>
      <div class="ne-monitor-modal__body">${bodyHtml}</div>
      <div class="ne-monitor-modal__footer">
        <button type="button" class="ne-monitor-btn ne-monitor-btn--ghost" data-modal="cancel">Cancel</button>
        <button type="button" class="ne-monitor-btn" data-modal="confirm"></button>
      </div>
    </div>
  `;
  overlay.querySelector("#ne-monitor-modal-title").textContent = title;
  overlay.querySelector('[data-modal="confirm"]').textContent = confirmLabel;
  document.body.appendChild(overlay);
  document.body.classList.add("ne-monitor-modal-open");

  const modal = overlay.querySelector(".ne-monitor-modal");
  const releaseFocus = trapFocus(modal);
  const close = () => {
    document.removeEventListener("keydown", onKey, true);
    releaseFocus();
    document.body.classList.remove("ne-monitor-modal-open");
    overlay.classList.add("is-hiding");
    overlay.addEventListener("animationend", () => overlay.remove(), { once: true });
  };
  const confirm = async () => {
    const button = overlay.querySelector('[data-modal="confirm"]');
    button.disabled = true;
    try {
      if ((await onConfirm(modal)) !== false) close();
    } finally {
      button.disabled = false;
    }
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    } else if (event.key === "Enter" && event.target.matches?.("input[type='text']")) {
      event.preventDefault();
      confirm();
    }
  };
  document.addEventListener("keydown", onKey, true);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  overlay.querySelector(".ne-monitor-modal__close").addEventListener("click", close);
  overlay.querySelector('[data-modal="cancel"]').addEventListener("click", close);
  overlay.querySelector('[data-modal="confirm"]').addEventListener("click", confirm);
  onOpen?.(modal);
  setTimeout(() => modal.querySelector("input[type='text']")?.focus(), 50);
}

export function categoryOptionsHtml(site, selected = "0_0") {
  const groups = getCategoryGroupsForSite(site);
  const option = (id, label, indent = false) =>
    `<option value="${id}" ${id === selected ? "selected" : ""}>${indent ? "&nbsp;&nbsp;" : ""}${escapeHtml(label)}</option>`;
  return [
    option("0_0", "All categories"),
    ...groups.flatMap((group) => [
      option(group.id, group.label),
      ...group.subs.map((sub) => option(sub.id, `${group.label} – ${sub.label}`, true)),
    ]),
  ].join("");
}

// Keyword monitor fields, shared with the settings page form. Without
// `showSite` the monitor is for the site the page is on.
export function keywordScopeFieldsHtml(prefix, scope, { showSite = true } = {}) {
  const site = siteOf(scope);
  return `
    <div class="ne-monitor-form__grid">
      ${
        showSite
          ? `<label class="ne-monitor-form__field">
        <span>Site</span>
        <select id="${prefix}-site">
          ${MONITOR_SITES.map((id) => `<option value="${id}" ${id === site ? "selected" : ""}>${MONITOR_SITE_LABELS[id]}</option>`).join("")}
        </select>
      </label>`
          : ""
      }
      <label class="ne-monitor-form__field">
        <span>Category</span>
        <select id="${prefix}-category">${categoryOptionsHtml(site, scope.category)}</select>
      </label>
      <label class="ne-monitor-form__field">
        <span>Filter</span>
        <select id="${prefix}-filter">
          ${Object.entries(MONITOR_FILTER_LABELS).map(([id, label]) => `<option value="${id}" ${id === String(scope.filter || "0") ? "selected" : ""}>${label}</option>`).join("")}
        </select>
      </label>
      <label class="ne-monitor-form__field${showSite ? "" : " ne-monitor-form__field--wide"}">
        <span>Uploader <em>(optional)</em></span>
        <input type="text" id="${prefix}-uploader" value="${escapeHtml(scope.uploader || "")}" placeholder="Any uploader" autocomplete="off" spellcheck="false" />
      </label>
    </div>
    <label class="ne-monitor-form__check">
      <input type="checkbox" id="${prefix}-apply-filters" ${scope.applyFilters ? "checked" : ""} />
      <span>Apply my Filters panel rules (blocked/required keywords, resolution, codec, release group and file size)</span>
    </label>
  `;
}

export function wireKeywordScopeFields(root, prefix) {
  const site = root.querySelector(`#${prefix}-site`);
  const category = root.querySelector(`#${prefix}-category`);
  site?.addEventListener("change", () => {
    category.innerHTML = categoryOptionsHtml(site.value, "0_0");
  });
}

export function readKeywordScopeFields(root, prefix) {
  return {
    site: root.querySelector(`#${prefix}-site`)?.value || getCurrentNyaaSite(),
    category: root.querySelector(`#${prefix}-category`)?.value,
    filter: root.querySelector(`#${prefix}-filter`)?.value,
    uploader: root.querySelector(`#${prefix}-uploader`)?.value.trim(),
    applyFilters: !!root.querySelector(`#${prefix}-apply-filters`)?.checked,
  };
}

// Starts from the search on the current page, so "Keyword Monitor" on a
// results page monitors that search.
function currentPageScope() {
  const params = new URLSearchParams(window.location.search);
  const userMatch = window.location.pathname.match(/^\/user\/([^/?#]+)/);
  return {
    keyword: params.get("q") || "",
    site: getCurrentNyaaSite(),
    category: params.get("c") || "0_0",
    filter: params.get("f") || "0",
    uploader: userMatch ? decodeURIComponent(userMatch[1]) : params.get("u") || "",
  };
}

export function showKeywordMonitorPopup() {
  const scope = currentPageScope();
  openMonitorModal({
    title: "Keyword Monitor",
    confirmLabel: "Add Monitor",
    bodyHtml: `
      <label class="ne-monitor-form__field">
        <span>Keyword or search to monitor</span>
        <input type="text" id="ne-km-keyword" value="${escapeHtml(scope.keyword)}" placeholder="e.g. Frieren 1080p" autocomplete="off" />
      </label>
      ${keywordScopeFieldsHtml("ne-km", scope, { showSite: false })}
      <p class="ne-monitor-form__hint">New matches show up in the Monitored sidebar on the left edge of the page.</p>
    `,
    onOpen: (modal) => wireKeywordScopeFields(modal, "ne-km"),
    onConfirm: async (modal) => {
      const keyword = modal.querySelector("#ne-km-keyword").value.trim();
      const fields = readKeywordScopeFields(modal, "ne-km");
      if (!keyword && !fields.uploader) {
        showNotification("Enter a keyword (or an uploader) to monitor", false);
        return false;
      }
      const added = await addKeywordMonitor(
        { keyword, ...fields },
        { applyFilters: fields.applyFilters },
      );
      showNotification(
        added
          ? `Now monitoring uploads with "${keyword || `by ${fields.uploader}`}"`
          : "That search is already monitored",
        added,
      );
      if (added) runMonitorChecks();
      return true;
    },
  });
}

export function showKeywordSelectPopup() {
  openMonitorModal({
    title: "Keyword Select",
    confirmLabel: "Select",
    bodyHtml: `
      <label class="ne-monitor-form__field">
        <span>Select visible torrents whose title contains</span>
        <input type="text" id="ne-ks-keyword" placeholder="Keyword, or /regular expression/" autocomplete="off" />
      </label>
    `,
    onConfirm: (modal) => {
      const keyword = modal.querySelector("#ne-ks-keyword").value.trim();
      if (!keyword) {
        showNotification("Please enter a keyword to select", false);
        return false;
      }
      let matchCount = 0;
      document.querySelectorAll("table.torrent-list tbody tr").forEach((row) => {
        if (row.style.display === "none") return;
        const title = getTitleFromRow(row);
        const checkbox = row.querySelector(".magnet-checkbox");
        if (title && checkbox && keywordMatchesTitle(keyword, title)) {
          checkbox.checked = true;
          matchCount++;
        }
      });
      if (matchCount > 0) {
        showNotification(
          `Selected ${matchCount} torrent${matchCount === 1 ? "" : "s"} matching "${keyword}"`,
          true,
        );
        const counter = document.querySelector(".magnet-selection-counter");
        if (counter) updateSelectionCounterDisplay(counter, countVisibleCheckedTorrents());
      } else {
        showNotification(`No torrents found matching "${keyword}"`, false);
      }
      return true;
    },
  });
}

// ── User page Monitor button ────────────────────────────────────────────────

function newestTorrentIdOnPage() {
  const ids = Array.from(document.querySelectorAll("table.torrent-list tbody tr"))
    .map((row) => parseInt(getTorrentIdFromRow(row), 10))
    .filter(Number.isFinite);
  return ids.length ? Math.max(...ids) : null;
}

// The newest ID on a user page is only the newest upload on page 1 of an
// unfiltered list; otherwise the first check finds it from the feed.
function userPageBaselineId() {
  const params = new URLSearchParams(window.location.search);
  const filtered = params.get("q") || (params.get("c") && params.get("c") !== "0_0") ||
    (params.get("f") && params.get("f") !== "0") || (params.get("p") && params.get("p") !== "1");
  return filtered ? null : newestTorrentIdOnPage();
}

function setMonitorButtonState(button, monitored) {
  button.classList.toggle("is-monitored", monitored);
  button.innerHTML = monitored
    ? '<i class="fa fa-bell-slash"></i> Unmonitor'
    : '<i class="fa fa-bell"></i> Monitor';
}

export async function addMonitorButton() {
  if (!window.location.pathname.startsWith("/user/")) return;
  const username = decodeURIComponent(window.location.pathname.split("/")[2] || "");
  if (!username) return;

  const prefs = await loadStoredPreferences();
  if (!prefs.showMonitorButtons) return;

  const userHeading = document.querySelector("h3");
  if (!userHeading || userHeading.querySelector(".monitor-button")) return;

  const site = getCurrentNyaaSite();
  const key = userMonitorKey({ username, site });
  const isMonitored = (prefs.monitoredUsers || []).some(
    (user) => userMonitorKey(user) === key,
  );

  const monitorButton = document.createElement("button");
  monitorButton.type = "button";
  monitorButton.className = "copy-magnets-button monitor-button";
  setMonitorButtonState(monitorButton, isMonitored);

  monitorButton.addEventListener("click", async () => {
    monitorButton.disabled = true;
    try {
      if (monitorButton.classList.contains("is-monitored")) {
        await removeUserMonitor(username, site);
        setMonitorButtonState(monitorButton, false);
        showNotification(`Stopped monitoring ${username}`, true);
      } else {
        await addUserMonitor(username, site, { lastSeenId: userPageBaselineId() ?? undefined });
        setMonitorButtonState(monitorButton, true);
        showNotification(`Now monitoring ${username} for new uploads`, true);
        runMonitorChecks();
      }
    } finally {
      monitorButton.disabled = false;
    }
  });

  userHeading.insertBefore(monitorButton, userHeading.firstChild);
}
