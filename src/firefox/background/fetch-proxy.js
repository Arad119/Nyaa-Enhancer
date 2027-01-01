import { NYAA_DOMAINS, sendMessageToNyaaTabs } from "../shared/domains.js";
import { addReplyListener } from "./replies.js";
import {
  handleAnimetoshoClearCache,
  handleAnimetoshoResolve,
} from "./animetosho-resolve.js";
import {
  isTenraiUrl,
  noteTenraiResponse,
  reserveTenraiSlot,
} from "./tenrai-limit.js";
import {
  hasTorrentClientHostAccess,
  normalizeUrl,
} from "./torrent-clients/detect.js";
import {
  delugeTorrentAction,
  listDelugeLabels,
  listDelugeTorrents,
  sendDeluge,
  testDeluge,
} from "./torrent-clients/deluge.js";
import {
  fetchQbtCategoriesAndTags,
  listQbtTorrents,
  qbtTorrentAction,
  sendQbt,
  testQbt,
} from "./torrent-clients/qbittorrent.js";
import {
  listTransmissionLabels,
  listTransmissionTorrents,
  sendTransmission,
  testTransmission,
  transmissionTorrentAction,
} from "./torrent-clients/transmission.js";

const JSON_FETCH_HOSTS = new Set([
  "api.tenrai.org",
  "graphql.anilist.co",
  "animeapi.my.id",
  "api.themoviedb.org",
]);

function isAllowedJsonFetchUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && JSON_FETCH_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

// A server that never answers would leave a tab on "Loading…" for good. Kept
// under the 30 s after which Chrome stops a background waiting on a fetch.
const FETCH_TIMEOUT_MS = 25 * 1000;

function fetchErrorMessage(err) {
  return err?.name === "TimeoutError" ? "Timed out" : err?.message || "Request failed";
}

export function handleFetchUrl(message) {
  return fetch(message.url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    ...(message.noCache ? { cache: "no-store" } : {}),
  })
    .then(async (response) => ({ ok: true, text: await response.text(), status: response.status }))
    .catch((err) => ({ ok: false, error: fetchErrorMessage(err) }));
}

export function handleFetchJson(message) {
  if (!isAllowedJsonFetchUrl(message.url)) {
    return Promise.resolve({ ok: false, error: "host_not_allowed" });
  }

  const method = (message.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "POST") {
    return Promise.resolve({ ok: false, error: "method_not_allowed" });
  }

  const headers = {
    Accept: "application/json",
    ...(message.headers && typeof message.headers === "object"
      ? message.headers
      : {}),
  };
  const init = { method, headers };
  if (method === "POST" && message.body != null) {
    headers["Content-Type"] = "application/json";
    init.body =
      typeof message.body === "string"
        ? message.body
        : JSON.stringify(message.body);
  }

  if (isTenraiUrl(message.url)) {
    return fetchTenraiJson(message, init);
  }
  return fetchJsonResponse(message.url, init);
}

async function fetchTenraiJson(message, init) {
  const maxWaitMs = Number.isFinite(message.maxWaitMs)
    ? message.maxWaitMs
    : Infinity;
  const waitMs = await reserveTenraiSlot(maxWaitMs);
  if (waitMs) {
    return {
      ok: false,
      status: 429,
      retryAfter: String(Math.ceil(waitMs / 1000)),
      error: "rate_limited",
    };
  }
  const result = await fetchJsonResponse(message.url, init);
  noteTenraiResponse(result);
  return result;
}

function fetchJsonResponse(url, init) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    .then(async (response) => {
      const text = await response.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      return {
        ok: response.ok,
        status: response.status,
        retryAfter: response.headers.get("Retry-After"),
        data,
        text,
        error: response.ok ? undefined : `HTTP ${response.status}`,
      };
    })
    .catch((err) => ({ ok: false, error: fetchErrorMessage(err) }));
}

export async function handleTestConnection({ client, url, username, password }) {
  if (!(await hasTorrentClientHostAccess(url))) {
    return { ok: false, error: "permission_denied" };
  }
  const baseUrl = normalizeUrl(url);
  switch (client) {
    case "transmission":
      return testTransmission(baseUrl, username, password);
    case "deluge":
      return testDeluge(baseUrl, password);
    default:
      return testQbt(baseUrl, username, password);
  }
}

const TORRENT_FILE_MAX_BYTES = 20 * 1024 * 1024;

function isNyaaTorrentFileUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      /^https?:$/.test(parsed.protocol) &&
      NYAA_DOMAINS.some(
        (domain) => parsed.hostname === domain || parsed.hostname.endsWith(`.${domain}`),
      ) &&
      /^\/download\/\d+\.torrent$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

// Downloads the .torrent from Nyaa so it can be uploaded to the client.
// Returns null when the file can't be used; the caller then sends the magnet.
async function fetchNyaaTorrentFile(url) {
  if (!isNyaaTorrentFileUrl(url)) return null;
  try {
    const resp = await fetch(url, { credentials: "include" });
    if (!resp.ok) return null;
    const data = await resp.arrayBuffer();
    if (!data.byteLength || data.byteLength > TORRENT_FILE_MAX_BYTES) return null;
    // Bencoded torrents start with "d"; anything else is an error page.
    if (new Uint8Array(data)[0] !== 0x64) return null;
    const name = new URL(url).pathname.split("/").pop();
    return { data, name };
  } catch {
    return null;
  }
}

export async function handleSendTorrent(message) {
  const { client, url, username, password } = message;
  forgetClientStatus(message);
  if (!(await hasTorrentClientHostAccess(url))) {
    return { ok: false, error: "permission_denied" };
  }
  const baseUrl = normalizeUrl(url);
  const torrentFile =
    message.sendTorrentFile && message.torrentUrl
      ? await fetchNyaaTorrentFile(message.torrentUrl)
      : null;
  const options = {
    magnetUrl: message.magnetUrl || "",
    torrentFile,
    savePath: typeof message.savePath === "string" ? message.savePath : "",
    paused: message.paused === true,
    labels: Array.isArray(message.labels)
      ? message.labels.filter((label) => typeof label === "string" && label.trim())
      : [],
  };
  if (!options.magnetUrl && !torrentFile) {
    return { ok: false, error: "request_failed" };
  }
  switch (client) {
    case "transmission":
      return sendTransmission(baseUrl, username, password, options);
    case "deluge":
      return sendDeluge(baseUrl, password, options);
    default:
      return sendQbt(baseUrl, username, password, {
        ...options,
        category: typeof message.category === "string" ? message.category : "",
        tags: Array.isArray(message.tags) ? message.tags : [],
        sequential: message.sequential === true,
        firstLastPiece: message.firstLastPiece === true,
        rename: typeof message.rename === "string" ? message.rename : "",
      });
  }
}

const INFO_HASH = /^[a-f0-9]{40}$/;

// Status answers are shared by every Nyaa tab for a few seconds, so several
// open tabs don't each ask every client on their own schedule. A send or a
// badge action clears that client's entries; Refresh asks for fresh ones.
const STATUS_CACHE_TTL_MS = 10 * 1000;
// clientKey -> Map(hash -> { at, status | null }), null = not in the client
const statusCache = new Map();

function statusCacheKey({ client, url, username }) {
  return `${client}|${normalizeUrl(url)}|${username || ""}`;
}

export function forgetClientStatus(message) {
  statusCache.delete(statusCacheKey(message));
}

function listFromClient(client, baseUrl, username, password, hashes) {
  switch (client) {
    case "transmission":
      return listTransmissionTorrents(baseUrl, username, password, hashes);
    case "deluge":
      return listDelugeTorrents(baseUrl, password, hashes);
    default:
      return listQbtTorrents(baseUrl, username, password, hashes);
  }
}

export async function handleClientTorrentList(message) {
  const { client, url, username, password, hashes, fresh } = message;
  if (!url || !(await hasTorrentClientHostAccess(url))) {
    return { ok: false, error: "permission_denied" };
  }
  const baseUrl = normalizeUrl(url);
  const wanted = Array.isArray(hashes)
    ? [...new Set(hashes.map((h) => String(h).toLowerCase()).filter((h) => INFO_HASH.test(h)))]
    : [];
  const key = statusCacheKey(message);
  const cache = statusCache.get(key) || new Map();
  const now = Date.now();
  for (const [hash, entry] of cache) {
    if (now - entry.at >= STATUS_CACHE_TTL_MS) cache.delete(hash);
  }
  const missing = fresh
    ? wanted
    : wanted.filter((hash) => !(now - (cache.get(hash)?.at || 0) < STATUS_CACHE_TTL_MS));

  if (missing.length) {
    const result = await listFromClient(client, baseUrl, username, password, missing);
    if (!result.ok) return result;
    for (const hash of missing) {
      cache.set(hash, { at: now, status: result.torrents[hash] || null });
    }
    // qBittorrent may also report a torrent under its v1 hash.
    for (const [hash, status] of Object.entries(result.torrents)) {
      cache.set(hash, { at: now, status });
    }
    statusCache.set(key, cache);
  }

  const torrents = {};
  for (const hash of wanted) {
    const status = cache.get(hash)?.status;
    if (status) torrents[hash] = status;
  }
  return { ok: true, torrents, cached: !missing.length };
}

const TORRENT_ACTIONS = new Set(["pause", "resume", "remove"]);

export async function handleClientTorrentAction({ client, url, username, password, hash, action }) {
  if (!url || !(await hasTorrentClientHostAccess(url))) {
    return { ok: false, error: "permission_denied" };
  }
  const infoHash = String(hash || "").toLowerCase();
  if (!INFO_HASH.test(infoHash) || !TORRENT_ACTIONS.has(action)) {
    return { ok: false, error: "request_failed" };
  }
  forgetClientStatus({ client, url, username });
  const baseUrl = normalizeUrl(url);
  switch (client) {
    case "transmission":
      return transmissionTorrentAction(baseUrl, username, password, infoHash, action);
    case "deluge":
      return delugeTorrentAction(baseUrl, password, infoHash, action);
    default:
      return qbtTorrentAction(baseUrl, username, password, infoHash, action);
  }
}

function isNyaaPageUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      /^https?:$/.test(parsed.protocol) &&
      NYAA_DOMAINS.some(
        (domain) => parsed.hostname === domain || parsed.hostname.endsWith(`.${domain}`),
      )
    );
  } catch {
    return false;
  }
}

// "Open all" in the Monitored sidebar: background tabs, Nyaa pages only.
export async function handleOpenTabs({ urls }, sender) {
  const list = (Array.isArray(urls) ? urls : []).filter(isNyaaPageUrl).slice(0, 50);
  const opener = sender?.tab;
  for (let i = 0; i < list.length; i++) {
    await browser.tabs.create({
      url: list[i],
      active: false,
      ...(opener ? { index: opener.index + 1 + i, windowId: opener.windowId } : {}),
    });
  }
  return { ok: true, opened: list.length };
}

export async function handleQbtFetchCategoriesAndTags({
  url,
  username,
  password,
}) {
  if (!(await hasTorrentClientHostAccess(url))) {
    return { ok: false, error: "permission_denied" };
  }
  const baseUrl = normalizeUrl(url);
  return fetchQbtCategoriesAndTags(baseUrl, username, password);
}

// Transmission and Deluge labels for the Settings page.
export async function handleClientFetchLabels({ client, url, username, password }) {
  if (!(await hasTorrentClientHostAccess(url))) {
    return { ok: false, error: "permission_denied" };
  }
  const baseUrl = normalizeUrl(url);
  if (client === "transmission") return listTransmissionLabels(baseUrl, username, password);
  if (client === "deluge") return listDelugeLabels(baseUrl, password);
  return { ok: false, error: "request_failed" };
}

const BROADCAST_MESSAGE_TYPES = new Set([
  "settingChanged",
  "refreshMonitoring",
  "keywordsUpdated",
  "monitoredUsersUpdated",
]);

export function handleBroadcastToNyaaTabs(message, sender) {
  const payload = message?.message;
  if (
    !payload ||
    typeof payload !== "object" ||
    !BROADCAST_MESSAGE_TYPES.has(payload.type)
  ) {
    return Promise.resolve({ ok: false, error: "invalid_broadcast" });
  }
  const excludeTabId = message.excludeTabId ?? sender?.tab?.id;
  return sendMessageToNyaaTabs(payload, { excludeTabId }).then(() => ({
    ok: true,
  }));
}

// fetch() throws a bare TypeError ("fetch failed", "NetworkError...") when
// nothing answers, which says little in the popup.
function clientErrorMessage(err) {
  return err instanceof TypeError
    ? "Nothing answered at this address. Check the address and that the client is running."
    : err?.message || String(err);
}

export function initMessageProxy() {
  addReplyListener((message, sender) => {
    if (message.type === "broadcastToNyaaTabs") {
      return handleBroadcastToNyaaTabs(message, sender);
    }

    if (message.type === "fetchUrl") {
      return handleFetchUrl(message);
    }

    if (message.type === "animetoshoResolve") {
      return handleAnimetoshoResolve(message);
    }

    if (message.type === "animetoshoClearCache") {
      return handleAnimetoshoClearCache().catch((err) => ({
        ok: false,
        error: err?.message || "clear_failed",
      }));
    }

    if (message.type === "fetchJson") {
      return handleFetchJson(message);
    }

    if (message.type === "testConnection") {
      return handleTestConnection(message).catch((err) => ({
        ok: false,
        error: "connection_failed",
        message: clientErrorMessage(err),
      }));
    }

    if (message.type === "sendTorrent") {
      return handleSendTorrent(message).catch((err) => ({
        ok: false,
        error: "connection_failed",
        message: clientErrorMessage(err),
      }));
    }

    if (message.type === "clientTorrentList") {
      return handleClientTorrentList(message).catch((err) => ({
        ok: false,
        error: "connection_failed",
        message: clientErrorMessage(err),
      }));
    }

    if (message.type === "clientTorrentAction") {
      return handleClientTorrentAction(message).catch((err) => ({
        ok: false,
        error: "connection_failed",
        message: clientErrorMessage(err),
      }));
    }

    if (message.type === "openTabs") {
      return handleOpenTabs(message, sender).catch((err) => ({
        ok: false,
        error: err.message,
      }));
    }

    if (message.type === "clientFetchLabels") {
      return handleClientFetchLabels(message).catch((err) => ({
        ok: false,
        error: "connection_failed",
        message: clientErrorMessage(err),
      }));
    }
    if (message.type === "qbtFetchCategoriesAndTags") {
      return handleQbtFetchCategoriesAndTags(message).catch((err) => ({
        ok: false,
        error: "connection_failed",
        message: clientErrorMessage(err),
      }));
    }
  });
}
