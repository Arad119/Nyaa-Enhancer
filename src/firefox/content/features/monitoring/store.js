import { loadStoredPreferences, savePreferences } from "../../../shared/prefs.js";
import {
  getCurrentNyaaSite,
  getKeywordSearchUrl,
  getMonitorRssUrl,
  getUserPageUrl,
} from "../../../shared/urls.js";
import { fetchUrlViaBackground } from "../../core/fetch.js";
import { getTitleFromRow, getTorrentIdFromRow } from "../../core/rows.js";
import { convertToBytes } from "../filters/index.js";
import { findCategoryLabel, getCategoryGroupsForSite } from "../filters/categories.js";

// ── Monitor data ────────────────────────────────────────────────────────────
// Monitors themselves (what to watch) are settings: they're exported and
// synced. What each browser has seen is kept apart, in `monitorState`, which
// stays on this device, so two synced browsers never overwrite each other's
// new uploads or dismissals.
//
// User:    { id, username, site, name, applyFilters, mutedUntil, autoSendProfile }
// Keyword: { id, keyword, site, category, filter, uploader, name, applyFilters,
//            mutedUntil, autoSendProfile }
// monitorState[id]: { lastSeenId, lastChecked, lastError, pending, hidden, legacy }
// pending: [{ id, title, hash, size, sizeBytes, seeders, date, sent }]
// hidden:  { count, items: [{ id, title, reasons }] } (held back by Filters rules)

export const MONITOR_SITES = ["nyaa", "sukebei"];
export const MONITOR_SITE_LABELS = { nyaa: "Nyaa", sukebei: "Sukebei" };
export const MONITOR_FILTER_LABELS = {
  0: "No filter",
  1: "No remakes",
  2: "Trusted only",
};
// Minutes between automatic checks; -1 checks only when you press Check now.
export const MONITOR_CHECK_OPTIONS = [
  { value: 5, label: "Every 5 minutes" },
  { value: 10, label: "Every 10 minutes" },
  { value: 15, label: "Every 15 minutes" },
  { value: 30, label: "Every 30 minutes" },
  { value: 60, label: "Every hour" },
  { value: 180, label: "Every 3 hours" },
  { value: -1, label: "Only when I press Check now" },
];
export const MONITOR_CHECK_DEFAULT = 5;
// Muting: minutes, or -1 for "until I unmute".
export const MONITOR_MUTE_OPTIONS = [
  { value: 0, label: "Not muted" },
  { value: 60, label: "For 1 hour" },
  { value: 8 * 60, label: "For 8 hours" },
  { value: 24 * 60, label: "For 1 day" },
  { value: 7 * 24 * 60, label: "For 1 week" },
  { value: -1, label: "Until I unmute it" },
];
export const MONITOR_MUTED_FOREVER = Number.MAX_SAFE_INTEGER;
export const MONITOR_PENDING_MAX = 50;
const MONITOR_HIDDEN_MAX = 10;
// A feed page holds this many results; a page that's all new may have more.
const FEED_PAGE_SIZE = 75;
const FEED_MAX_PAGES = 4;
// Gap between feed requests, so many monitors don't trip Nyaa's rate limit.
export const MONITOR_REQUEST_GAP_MS = 1500;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizeMonitorCheckMinutes(value) {
  const parsed = Number(value);
  return MONITOR_CHECK_OPTIONS.some((option) => option.value === parsed)
    ? parsed
    : MONITOR_CHECK_DEFAULT;
}

export function siteOf(entry) {
  return MONITOR_SITES.includes(entry?.site) ? entry.site : "nyaa";
}

export function userMonitorKey(entry) {
  return `${siteOf(entry)}:user:${String(entry.username || "").toLowerCase()}`;
}

export function keywordMonitorKey(entry) {
  return [
    siteOf(entry),
    "kw",
    entry.keyword,
    entry.category || "0_0",
    entry.filter || "0",
    String(entry.uploader || "").toLowerCase(),
  ].join(":");
}

export function monitorKey(entry, kind) {
  return kind === "user" ? userMonitorKey(entry) : keywordMonitorKey(entry);
}

// IDs come from the monitor itself, so every browser migrating the same old
// monitor gives it the same ID.
function hashString(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ code, 0x5bd1e995) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

function newMonitorId(kind, entry) {
  return `m${hashString(`${kind}|${monitorKey(entry, kind)}`)}`;
}

// A monitor keeps its ID when its search is edited, so the ID made from a new
// monitor's search can already belong to another one.
function unusedMonitorId(kind, entry, list) {
  const base = newMonitorId(kind, entry);
  const taken = new Set(list.map((item) => item.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export function normalizeKeywordScope(scope = {}) {
  return {
    keyword: String(scope.keyword || "").trim(),
    site: siteOf(scope),
    category: /^\d+_\d+$/.test(scope.category || "") ? scope.category : "0_0",
    filter: ["0", "1", "2"].includes(String(scope.filter)) ? String(scope.filter) : "0",
    uploader: String(scope.uploader || "").trim(),
  };
}

export function getMonitorPageUrl(entry, kind) {
  return kind === "user"
    ? getUserPageUrl(entry.username, siteOf(entry))
    : getKeywordSearchUrl(entry.keyword, normalizeKeywordScope(entry));
}

export function monitorDisplayName(entry, kind) {
  if (entry.name) return entry.name;
  if (kind === "user") return entry.username;
  return entry.keyword || `Uploads by ${entry.uploader}`;
}

export function isMonitorMuted(entry, now = Date.now()) {
  return Number(entry?.mutedUntil) > now;
}

export function mutedLabel(entry) {
  if (!isMonitorMuted(entry)) return "";
  if (entry.mutedUntil >= MONITOR_MUTED_FOREVER) return "Muted";
  const until = new Date(entry.mutedUntil);
  const sameDay = until.toDateString() === new Date().toDateString();
  return `Muted until ${sameDay ? until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : until.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`;
}

// "Sukebei · Anime – Raw · Trusted only · by Uploader"
export function monitorScopeLabel(entry, kind) {
  const parts = [];
  const site = siteOf(entry);
  if (site === "sukebei" || getCurrentNyaaSite() === "sukebei") {
    parts.push(MONITOR_SITE_LABELS[site]);
  }
  if (kind === "keyword") {
    const scope = normalizeKeywordScope(entry);
    if (entry.name && scope.keyword) parts.push(`“${scope.keyword}”`);
    if (scope.category !== "0_0") {
      parts.push(findCategoryLabel(getCategoryGroupsForSite(site), scope.category));
    }
    if (scope.filter !== "0") parts.push(MONITOR_FILTER_LABELS[scope.filter]);
    if (scope.uploader) parts.push(`by ${scope.uploader}`);
  } else if (entry.name) {
    parts.push(entry.username);
  }
  if (entry.applyFilters) parts.push("Filters applied");
  return parts.join(" · ");
}

// ── Loading and migrating ───────────────────────────────────────────────────

const RUNTIME_FIELDS = ["lastSeenId", "lastChecked", "lastError", "pending", "hidden"];
const LEGACY_FIELDS = [
  "torrentCount",
  "lastDismissedCount",
  "lastTorrentId",
  "lastDismissedTorrentId",
  "lastCheckedAt",
];

function emptyState() {
  return { pending: [], hidden: { count: 0, items: [] } };
}

export function stateOf(state, id) {
  const entry = state?.[id];
  if (!entry || typeof entry !== "object") return emptyState();
  return {
    ...entry,
    pending: Array.isArray(entry.pending) ? entry.pending : [],
    hidden:
      entry.hidden && Array.isArray(entry.hidden.items)
        ? entry.hidden
        : { count: 0, items: [] },
  };
}

// Gives older monitors an ID and moves what they had seen out of the synced
// list into monitorState. Monitors that arrive from a backup or another
// browser with seen-state attached are cleaned the same way.
function migrateMonitorList(list, kind, state) {
  let changed = false;
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== "object") continue;
    const entry = { ...raw };
    if (!entry.id || typeof entry.id !== "string") {
      entry.id = newMonitorId(kind, entry);
      changed = true;
    }
    if (seen.has(entry.id)) {
      changed = true;
      continue;
    }
    seen.add(entry.id);
    const runtime = {};
    for (const field of RUNTIME_FIELDS) {
      if (field in entry) {
        runtime[field] = entry[field];
        delete entry[field];
        changed = true;
      }
    }
    const legacy = {};
    for (const field of LEGACY_FIELDS) {
      if (field in entry) {
        legacy[field] = entry[field];
        delete entry[field];
        changed = true;
      }
    }
    if ((Object.keys(runtime).length || Object.keys(legacy).length) && !state[entry.id]) {
      state[entry.id] = {
        ...runtime,
        ...(Object.keys(legacy).length ? { legacy } : {}),
      };
    }
    out.push(entry);
  }
  return { list: out, changed };
}

let migrationInFlight = null;

// Everything the sidebar, checks and settings need, with old data migrated.
export async function loadMonitorData() {
  if (migrationInFlight) await migrationInFlight;
  const prefs = await loadStoredPreferences();
  const state = { ...(prefs.monitorState || {}) };
  const users = migrateMonitorList(prefs.monitoredUsers, "user", state);
  const keywords = migrateMonitorList(prefs.monitoredKeywords, "keyword", state);
  // Drop the state of monitors that no longer exist.
  const ids = new Set([...users.list, ...keywords.list].map((entry) => entry.id));
  let stateChanged = false;
  for (const id of Object.keys(state)) {
    if (!ids.has(id)) {
      delete state[id];
      stateChanged = true;
    }
  }
  if (users.changed || keywords.changed || stateChanged) {
    const save = { monitorState: state };
    if (users.changed) save.monitoredUsers = users.list;
    if (keywords.changed) save.monitoredKeywords = keywords.list;
    migrationInFlight = savePreferences(save).finally(() => {
      migrationInFlight = null;
    });
    await migrationInFlight;
  }
  return { prefs, users: users.list, keywords: keywords.list, state };
}

export function allMonitors(data) {
  return [
    ...data.users.map((entry) => ({ entry, kind: "user" })),
    ...data.keywords.map((entry) => ({ entry, kind: "keyword" })),
  ];
}

export function countPending(data) {
  return allMonitors(data).reduce(
    (sum, { entry }) => sum + stateOf(data.state, entry.id).pending.length,
    0,
  );
}

// Applies `update(stateEntry)` to one monitor's state (or to all with id
// null), re-reading storage first so concurrent changes are kept.
export async function updateMonitorState(id, update) {
  const data = await loadMonitorData();
  const state = { ...data.state };
  const ids = id ? [id] : allMonitors(data).map(({ entry }) => entry.id);
  for (const key of ids) state[key] = update(stateOf(state, key));
  await savePreferences({ monitorState: state });
}

// ── Editing the monitor lists ───────────────────────────────────────────────

function listKey(kind) {
  return kind === "user" ? "monitoredUsers" : "monitoredKeywords";
}

export async function updateMonitor(kind, id, patch) {
  const data = await loadMonitorData();
  const list = (kind === "user" ? data.users : data.keywords).map((entry) =>
    entry.id === id ? { ...entry, ...patch } : entry,
  );
  await savePreferences({ [listKey(kind)]: list });
  return list;
}

export async function removeMonitor(kind, id) {
  const data = await loadMonitorData();
  const list = (kind === "user" ? data.users : data.keywords).filter((entry) => entry.id !== id);
  const state = { ...data.state };
  delete state[id];
  await savePreferences({ [listKey(kind)]: list, monitorState: state });
  return list;
}

export async function moveMonitor(kind, id, step) {
  const data = await loadMonitorData();
  const list = [...(kind === "user" ? data.users : data.keywords)];
  const from = list.findIndex((entry) => entry.id === id);
  const to = from + step;
  if (from === -1 || to < 0 || to >= list.length) return list;
  [list[from], list[to]] = [list[to], list[from]];
  await savePreferences({ [listKey(kind)]: list });
  return list;
}

// Returns false when the same search is already monitored.
export async function addKeywordMonitor(scope, options = {}) {
  const clean = normalizeKeywordScope(scope);
  if (!clean.keyword && !clean.uploader) return false;
  const data = await loadMonitorData();
  const key = keywordMonitorKey(clean);
  if (data.keywords.some((entry) => keywordMonitorKey(entry) === key)) return false;
  const entry = {
    id: unusedMonitorId("keyword", clean, data.keywords),
    ...clean,
    applyFilters: !!options.applyFilters,
  };
  await savePreferences({ monitoredKeywords: [...data.keywords, entry] });
  return true;
}

// Called from the settings page and the user page Monitor button.
export async function addUserMonitor(username, site, { lastSeenId } = {}) {
  const data = await loadMonitorData();
  const entry = { username, site: siteOf({ site }), applyFilters: false };
  const key = userMonitorKey(entry);
  if (data.users.some((item) => userMonitorKey(item) === key)) return false;
  entry.id = unusedMonitorId("user", entry, data.users);
  entry.url = `/user/${encodeURIComponent(username)}`;
  const save = { monitoredUsers: [...data.users, entry] };
  if (Number.isFinite(lastSeenId)) {
    save.monitorState = { ...data.state, [entry.id]: { ...emptyState(), lastSeenId } };
  }
  await savePreferences(save);
  return true;
}

export async function removeUserMonitor(username, site) {
  const data = await loadMonitorData();
  const key = userMonitorKey({ username, site });
  const entry = data.users.find((item) => userMonitorKey(item) === key);
  if (entry) await removeMonitor("user", entry.id);
}

// ── Reading feeds ───────────────────────────────────────────────────────────

const NYAA_XMLNS = "https://nyaa.si/xmlns/nyaa";

function nyaaField(item, name) {
  const byNs = item.getElementsByTagNameNS(NYAA_XMLNS, name)[0];
  const el = byNs || item.getElementsByTagName(`nyaa:${name}`)[0];
  return el?.textContent?.trim() || "";
}

export function parseMonitorRss(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror") || !doc.querySelector("channel")) return null;
  const items = [];
  doc.querySelectorAll("channel > item").forEach((item) => {
    const guid = item.querySelector("guid")?.textContent || "";
    const id = parseInt((guid.match(/\/view\/(\d+)/) || [])[1], 10);
    const hash = nyaaField(item, "infoHash").toLowerCase();
    const title = item.querySelector("title")?.textContent?.trim() || "";
    if (!Number.isFinite(id) || !/^[a-f0-9]{40}$/.test(hash) || !title) return;
    const size = nyaaField(item, "size");
    const date = Date.parse(item.querySelector("pubDate")?.textContent || "");
    items.push({
      id,
      title,
      hash,
      size,
      sizeBytes: convertToBytes(size),
      seeders: parseInt(nyaaField(item, "seeders"), 10) || 0,
      date: Number.isFinite(date) ? Math.floor(date / 1000) : 0,
    });
  });
  return items;
}

// Used when the RSS feed can't be read, and for pages after the first.
export function parseMonitorHtml(text) {
  const doc = new DOMParser().parseFromString(text, "text/html");
  const rows = doc.querySelectorAll("table.torrent-list tbody tr");
  if (!doc.querySelector("table.torrent-list") && !doc.querySelector(".container")) {
    return null;
  }
  const items = [];
  rows.forEach((row) => {
    const id = parseInt(getTorrentIdFromRow(row), 10);
    const magnet = row.querySelector('a[href^="magnet:"]')?.getAttribute("href") || "";
    const hash = ((magnet.match(/urn:btih:([a-f0-9]{40})/i) || [])[1] || "").toLowerCase();
    const title = getTitleFromRow(row) || "";
    if (!Number.isFinite(id) || !hash || !title) return;
    const size = row.querySelector("td:nth-of-type(4)")?.textContent?.trim() || "";
    items.push({
      id,
      title,
      hash,
      size,
      sizeBytes: convertToBytes(size),
      seeders: parseInt(row.querySelector("td:nth-of-type(6)")?.textContent, 10) || 0,
      date: parseInt(row.querySelector("td[data-timestamp]")?.dataset.timestamp, 10) || 0,
    });
  });
  return items;
}

function feedScope(entry, kind) {
  return kind === "user"
    ? { site: siteOf(entry), uploader: entry.username }
    : normalizeKeywordScope(entry);
}

// A usable answer: error pages (rate limits, server errors) don't count, or
// a first check would remember an empty feed and later list old uploads.
function fetchedOk(result) {
  return !!result?.ok && !(Number(result.status) >= 400);
}

// Results newer than `seenId`, reading further pages while a whole page is
// new (a busy search between two checks), up to FEED_MAX_PAGES.
export async function fetchMonitorItems(entry, kind, seenId = null) {
  const scope = feedScope(entry, kind);
  // Feeds skip the browser's HTTP cache, so a check always sees new uploads.
  const rss = await fetchUrlViaBackground(getMonitorRssUrl(scope), { noCache: true });
  let items = fetchedOk(rss) ? parseMonitorRss(rss.text) : null;
  if (!items) {
    const html = await fetchUrlViaBackground(getKeywordSearchUrl(scope.keyword, scope), {
      noCache: true,
    });
    items = fetchedOk(html) ? parseMonitorHtml(html.text) : null;
  }
  if (!items) return { ok: false };

  let pageItems = items;
  for (let page = 2; page <= FEED_MAX_PAGES; page++) {
    const allNew =
      seenId != null &&
      pageItems.length >= FEED_PAGE_SIZE &&
      pageItems.every((item) => item.id > seenId);
    if (!allNew) break;
    await sleep(MONITOR_REQUEST_GAP_MS);
    const html = await fetchUrlViaBackground(
      getKeywordSearchUrl(scope.keyword, { ...scope, page }),
      { noCache: true },
    );
    pageItems = fetchedOk(html) ? parseMonitorHtml(html.text) || [] : [];
    if (!pageItems.length) break;
    items = items.concat(pageItems);
  }

  const byId = new Map(items.map((item) => [item.id, item]));
  return { ok: true, items: [...byId.values()].sort((a, b) => b.id - a.id) };
}

export function mergePending(fresh, pending) {
  const byId = new Map();
  for (const item of [...fresh, ...pending]) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  return [...byId.values()].sort((a, b) => b.id - a.id).slice(0, MONITOR_PENDING_MAX);
}

export function mergeHidden(fresh, hidden) {
  if (!fresh.length) return hidden;
  const byId = new Map();
  for (const item of [...fresh, ...hidden.items]) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  return {
    count: hidden.count + fresh.length,
    items: [...byId.values()].sort((a, b) => b.id - a.id).slice(0, MONITOR_HIDDEN_MAX),
  };
}
