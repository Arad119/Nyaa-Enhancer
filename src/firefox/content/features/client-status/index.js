import { loadStoredPreferences } from "../../../shared/prefs.js";
import {
  getTorrentProfilePassword,
  getTorrentProfiles,
} from "../../../shared/torrent-profiles.js";
import { showNotification } from "../../core/notifications.js";
import {
  getInfoHashFromMagnet,
  getTorrentInfoHashFromRow,
  isNyaaTorrentDataRow,
  placeTitleCellBadges,
} from "../../core/rows.js";
import { TORRENTS_SENT_EVENT } from "../send-to-client/index.js";

// Marks torrent rows (and the view page) that are already in one of your
// clients, e.g. "Downloading 45%" or "Seeding". Each client is asked only
// about the torrents on the page. Clicking a badge offers pause/resume,
// opening the client and removing the torrent from it.

export const CLIENT_STATUS_CLASS = "ne-client-status";

// How often badges refresh while a page is open (seconds; 0 = only when the
// page loads, after a send, when the tab is shown again or on Refresh).
export const CLIENT_STATUS_REFRESH_OPTIONS = [
  { value: 0, label: "Off (on page load and after sends only)" },
  { value: 15, label: "Every 15 seconds" },
  { value: 60, label: "Every minute" },
  { value: 300, label: "Every 5 minutes" },
];
export const CLIENT_STATUS_REFRESH_DEFAULT = 60;

export function normalizeClientStatusRefresh(value) {
  const parsed = Number(value);
  return CLIENT_STATUS_REFRESH_OPTIONS.some((option) => option.value === parsed)
    ? parsed
    : CLIENT_STATUS_REFRESH_DEFAULT;
}
const AFTER_SEND_DELAY_MS = 1500;
const NEW_ROWS_DELAY_MS = 1500;
// A client that doesn't answer keeps its badges for a few refreshes and is
// asked again at most once a minute.
const FAILED_REFRESH_MIN_MS = 60 * 1000;
const FAILED_KEEP_BADGES = 3;
// Asking again can't fix these, and repeated wrong logins make qBittorrent
// ban the browser's address. Refresh, a send or a changed login asks again.
const LOGIN_ERRORS = new Set(["auth_failed", "auth_required"]);

const STATUS_LABELS = {
  downloading: "Downloading",
  metadata: "Getting metadata",
  seeding: "Seeding",
  paused: "Paused",
  completed: "Completed",
  queued: "Queued",
  checking: "Checking",
  error: "Error",
  unknown: "In client",
};


const PAUSABLE_STATUSES = new Set(["downloading", "metadata", "seeding", "queued", "checking"]);

// hash -> [{ profileId, profileName, status, progress }]
let statusByHash = new Map();
// Hashes the last refresh asked about; rows added later trigger a refresh.
let queriedHashes = new Set();
let showProfileNames = false;
let refreshTimer = 0;
let refreshing = null;
// profileId -> failed refreshes in a row
const failedRefreshes = new Map();
// profileId -> the login that was refused
const refusedLogins = new Map();
let listenersBound = false;

function pageInfoHashes() {
  const hashes = new Set();
  document.querySelectorAll("table.torrent-list tbody tr").forEach((row) => {
    if (!isNyaaTorrentDataRow(row)) return;
    const hash = getTorrentInfoHashFromRow(row);
    if (/^[a-f0-9]{40}$/.test(hash)) hashes.add(hash);
  });
  const viewHash = viewPageInfoHash();
  if (/^[a-f0-9]{40}$/.test(viewHash)) hashes.add(viewHash);
  return [...hashes];
}

function statusText(status, progress) {
  const label = STATUS_LABELS[status] || STATUS_LABELS.unknown;
  const showPercent =
    (status === "downloading" || status === "paused" || status === "queued") && progress < 1;
  return `${label}${showPercent ? ` ${Math.floor(progress * 100)}%` : ""}`;
}

// Clients reporting the same state share one badge, so a torrent in three
// clients doesn't stack three near-identical badges on its row.
function groupEntries(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = `${entry.status}|${Math.floor(entry.progress * 100)}`;
    const group = groups.get(key) || { status: entry.status, progress: entry.progress, entries: [] };
    group.entries.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function formatGroup(group) {
  const text = statusText(group.status, group.progress);
  if (!showProfileNames) return text;
  if (group.entries.length === 1) return `${group.entries[0].profileName}: ${text}`;
  return `${text} · ${group.entries.length} clients`;
}

function buildBadges(groups, hash) {
  return groups.map((group) => {
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = `${CLIENT_STATUS_CLASS} ${CLIENT_STATUS_CLASS}--${group.status}`;
    badge.textContent = formatGroup(group);
    badge.title = `In ${group.entries.map((e) => e.profileName).join(", ")}. Click for actions.`;
    badge.setAttribute("aria-haspopup", "menu");
    badge.setAttribute("aria-expanded", "false");
    badge.dataset.hash = hash;
    if (group.status === "downloading") {
      badge.style.setProperty("--ne-client-progress", `${Math.round(group.progress * 100)}%`);
    }
    badge.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openStatusMenu(badge, group.entries, hash);
    });
    return badge;
  });
}

function badgesMatch(container, groups) {
  const existing = container.querySelectorAll(`:scope > .${CLIENT_STATUS_CLASS}`);
  if (existing.length !== groups.length) return false;
  return groups.every((group, i) => existing[i].textContent === formatGroup(group));
}

function setBadges(container, entries, hash) {
  if (!container) return;
  const groups = groupEntries(entries);
  if (badgesMatch(container, groups)) return;
  container
    .querySelectorAll(`:scope > .${CLIENT_STATUS_CLASS}`)
    .forEach((badge) => badge.remove());
  const badges = buildBadges(groups, hash);
  if (container.matches('td[colspan="2"]')) placeTitleCellBadges(container, badges);
  else container.append(...badges);
}

function viewPageBadgeContainer() {
  return document.querySelector(".container .panel .panel-heading .panel-title");
}

function viewPageInfoHash() {
  if (!window.location.pathname.startsWith("/view/")) return "";
  const magnet = document.querySelector('.container a[href^="magnet:"]');
  return magnet ? getInfoHashFromMagnet(magnet.href) : "";
}

export function renderClientStatus() {
  document.querySelectorAll("table.torrent-list tbody tr").forEach((row) => {
    if (!isNyaaTorrentDataRow(row)) return;
    const cell = row.querySelector('td[colspan="2"]');
    const hash = getTorrentInfoHashFromRow(row);
    setBadges(cell, statusByHash.get(hash) || [], hash);
  });
  const viewHash = viewPageInfoHash();
  if (viewHash) {
    setBadges(viewPageBadgeContainer(), statusByHash.get(viewHash) || [], viewHash);
  }
  // Rows added by Show more / Auto-load haven't been asked about yet.
  if (statusByHash.size || queriedHashes.size) {
    const unseen = pageInfoHashes().some((hash) => !queriedHashes.has(hash));
    if (unseen) scheduleRefresh(NEW_ROWS_DELAY_MS);
  }
}

export function clearClientStatus() {
  statusByHash = new Map();
  queriedHashes = new Set();
  closeStatusMenu();
  document.querySelectorAll(`.${CLIENT_STATUS_CLASS}`).forEach((badge) => badge.remove());
}

function profileMessage(profile, prefs) {
  return {
    client: profile.client,
    url: profile.url,
    username: profile.client === "deluge" ? "" : profile.username,
    password: getTorrentProfilePassword(prefs, profile.id),
  };
}

// Returns { torrents } or { retry }: retry is false when only a change by the
// user can help.
async function fetchProfileStatus(profile, prefs, hashes, fresh) {
  const login = JSON.stringify(profileMessage(profile, prefs));
  if (!fresh && refusedLogins.get(profile.id) === login) return { retry: false };
  try {
    const result = await browser.runtime.sendMessage({
      type: "clientTorrentList",
      ...profileMessage(profile, prefs),
      hashes,
      fresh,
    });
    if (result?.ok) {
      refusedLogins.delete(profile.id);
      return { torrents: result.torrents || {} };
    }
    if (LOGIN_ERRORS.has(result?.error)) {
      refusedLogins.set(profile.id, login);
      return { retry: false };
    }
    return { retry: result?.error !== "permission_denied" && result?.error !== "wrong_client" };
  } catch {
    return { retry: true };
  }
}

function scheduleRefresh(delayMs) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refreshClientStatus(), delayMs);
}

// fresh: skip the short cache the background shares between tabs.
export async function refreshClientStatus({ fresh = false } = {}) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    clearTimeout(refreshTimer);
    const prefs = await loadStoredPreferences();
    const profiles = getTorrentProfiles(prefs);
    const hashes = pageInfoHashes();
    if (!prefs.showClientStatus || !profiles.length || !hashes.length) {
      clearClientStatus();
      return;
    }
    if (document.visibilityState === "hidden") return;

    const results = await Promise.all(
      profiles.map((profile) => fetchProfileStatus(profile, prefs, hashes, fresh)),
    );
    const next = new Map();
    let retryFailed = false;
    results.forEach(({ torrents, retry }, i) => {
      if (!torrents) {
        if (!retry) return;
        retryFailed = true;
        const failures = (failedRefreshes.get(profiles[i].id) || 0) + 1;
        failedRefreshes.set(profiles[i].id, failures);
        if (failures > FAILED_KEEP_BADGES) return;
        for (const [hash, entries] of statusByHash) {
          const kept = entries.filter((entry) => entry.profileId === profiles[i].id);
          if (kept.length) next.set(hash, [...(next.get(hash) || []), ...kept]);
        }
        return;
      }
      failedRefreshes.delete(profiles[i].id);
      for (const [hash, info] of Object.entries(torrents)) {
        const entry = {
          profileId: profiles[i].id,
          profileName: profiles[i].name,
          status: info.status,
          progress: Number(info.progress) || 0,
        };
        const list = next.get(hash) || [];
        list.push(entry);
        next.set(hash, list);
      }
    });
    statusByHash = next;
    queriedHashes = new Set(hashes);
    showProfileNames = profiles.length > 1;
    renderClientStatus();
    // Nothing on this page is in a client: stop polling until rows are
    // added, a torrent is sent or the tab is shown again.
    const seconds = normalizeClientStatusRefresh(prefs.clientStatusRefreshSeconds);
    if ((next.size || retryFailed) && seconds > 0) {
      scheduleRefresh(
        retryFailed ? Math.max(seconds * 1000, FAILED_REFRESH_MIN_MS) : seconds * 1000,
      );
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// ── Badge actions ───────────────────────────────────────────────────────────

let openMenu = null;

function closeStatusMenu() {
  if (!openMenu) return;
  openMenu.menu.remove();
  openMenu.badge.setAttribute("aria-expanded", "false");
  document.removeEventListener("mousedown", openMenu.onOutside, true);
  document.removeEventListener("keydown", openMenu.onKey, true);
  window.removeEventListener("scroll", openMenu.onScroll, true);
  window.removeEventListener("resize", openMenu.onScroll);
  openMenu = null;
}

async function runTorrentAction(entry, hash, action) {
  const prefs = await loadStoredPreferences();
  const profile = getTorrentProfiles(prefs).find((p) => p.id === entry.profileId);
  if (!profile) return;
  let result;
  try {
    result = await browser.runtime.sendMessage({
      type: "clientTorrentAction",
      ...profileMessage(profile, prefs),
      hash,
      action,
    });
  } catch (err) {
    result = { ok: false, message: err.message };
  }
  const done = { pause: "Paused", resume: "Resumed", remove: "Removed" }[action];
  if (result?.ok) {
    showNotification(`${done} in ${profile.name}`, true);
  } else {
    showNotification(
      result?.error === "permission_denied"
        ? `Missing permission for ${profile.name}. Use Test Connection in the extension popup.`
        : `Couldn't update the torrent in ${profile.name}.`,
      false,
    );
  }
  scheduleRefresh(800);
}

function positionMenu(menu, badge) {
  const rect = badge.getBoundingClientRect();
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  let left = rect.left;
  let top = rect.bottom + 6;
  if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
  if (top + height > window.innerHeight - 8) top = rect.top - height - 6;
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;
}

function menuSectionHtml(entry) {
  const canPause = PAUSABLE_STATUSES.has(entry.status);
  const state = STATUS_LABELS[entry.status] || STATUS_LABELS.unknown;
  return `
    <div class="ne-client-menu__section" data-profile="${entry.profileId}">
      <div class="ne-client-menu__head">
        <span class="ne-client-menu__name"></span>
        <span class="ne-client-menu__state">${entry.progress < 1 ? `${state} · ${Math.floor(entry.progress * 100)}%` : state}</span>
      </div>
      <button type="button" role="menuitem" class="ne-client-menu__item" data-action="${canPause ? "pause" : "resume"}">
        <i class="fa fa-${canPause ? "pause" : "play"}" aria-hidden="true"></i> ${canPause ? "Pause" : "Resume"}
      </button>
      <button type="button" role="menuitem" class="ne-client-menu__item" data-action="open">
        <i class="fa fa-external-link" aria-hidden="true"></i> Open client
      </button>
      <button type="button" role="menuitem" class="ne-client-menu__item ne-client-menu__item--danger" data-action="remove">
        <i class="fa fa-trash" aria-hidden="true"></i> <span>Remove from client</span>
      </button>
    </div>
  `;
}

function openStatusMenu(badge, entries, hash) {
  const reopening = openMenu?.badge === badge;
  closeStatusMenu();
  if (reopening) return;

  const menu = document.createElement("div");
  menu.className = "ne-client-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = `${entries.map(menuSectionHtml).join("")}
    <div class="ne-client-menu__section ne-client-menu__footer">
      <button type="button" role="menuitem" class="ne-client-menu__item" data-action="refresh">
        <i class="fa fa-refresh" aria-hidden="true"></i> Refresh status
      </button>
    </div>`;
  menu.querySelectorAll(".ne-client-menu__section[data-profile]").forEach((section, i) => {
    section.querySelector(".ne-client-menu__name").textContent = entries[i].profileName;
  });
  document.body.appendChild(menu);
  positionMenu(menu, badge);
  badge.setAttribute("aria-expanded", "true");

  menu.addEventListener("click", async (event) => {
    const item = event.target.closest("[data-action]");
    if (!item) return;
    if (item.dataset.action === "refresh") {
      closeStatusMenu();
      await refreshClientStatus({ fresh: true });
      showNotification("Client status refreshed", true);
      return;
    }
    const section = item.closest(".ne-client-menu__section");
    const entry = entries.find((e) => e.profileId === section?.dataset.profile);
    if (!entry) return;
    const action = item.dataset.action;
    if (action === "open") {
      const prefs = await loadStoredPreferences();
      const profile = getTorrentProfiles(prefs).find((p) => p.id === entry.profileId);
      if (profile) window.open(profile.url, "_blank", "noopener");
      closeStatusMenu();
      return;
    }
    // Removing asks for a second click; the files are always kept.
    if (action === "remove" && !item.classList.contains("is-confirming")) {
      item.classList.add("is-confirming");
      item.querySelector("span").textContent = "Click again to remove (keeps files)";
      return;
    }
    closeStatusMenu();
    runTorrentAction(entry, hash, action);
  });

  const onOutside = (event) => {
    if (!menu.contains(event.target) && event.target !== badge) closeStatusMenu();
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      closeStatusMenu();
      badge.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const items = [...menu.querySelectorAll(".ne-client-menu__item")];
      const index = items.indexOf(document.activeElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length].focus();
    }
  };
  const onScroll = () => closeStatusMenu();
  document.addEventListener("mousedown", onOutside, true);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", onScroll);
  openMenu = { menu, badge, onOutside, onKey, onScroll };
  menu.querySelector(".ne-client-menu__item").focus();
}

export function initClientStatus() {
  if (!listenersBound) {
    listenersBound = true;
    document.addEventListener(TORRENTS_SENT_EVENT, () => {
      scheduleRefresh(AFTER_SEND_DELAY_MS);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") scheduleRefresh(500);
    });
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.torrentClientProfiles || changes.torrentClientPasswords) {
        scheduleRefresh(500);
      }
    });
  }
  return refreshClientStatus();
}
