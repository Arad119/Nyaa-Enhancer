export function normalizeUrl(url) {
  // "http://host:9091/" would otherwise give "//transmission/rpc".
  return url ? url.trim().replace(/\/+$/, "") : "";
}

export function extractInfohash(magnetUrl) {
  const m = magnetUrl.match(/xt=urn:btih:([a-zA-Z0-9]+)/i);
  return m ? m[1].toLowerCase() : null;
}

export function looksLikeHtml(text) {
  return /<!doctype\s+html|<html[\s>]/i.test(text);
}

export function detectClientFromHtml(html) {
  const h = html.toLowerCase();
  if (
    h.includes("transmission web interface") ||
    h.includes("transmission web control") ||
    h.includes("transmission-app")
  ) {
    return "transmission";
  }
  if (h.includes("qbittorrent") || h.includes("mousetrap.min.js")) {
    return "qbittorrent";
  }
  if (
    h.includes("deluge web") ||
    h.includes("deluge.ui") ||
    h.includes("deluge-webui") ||
    (h.includes("deluge") &&
      (h.includes("webui") || h.includes("ext-all") || h.includes("ext-base")))
  ) {
    return "deluge";
  }
  return null;
}

export function detectClientFromJson(data) {
  if (!data || typeof data !== "object") return null;
  if (
    Number.isInteger(data.id) &&
    ("error" in data ||
      typeof data.result === "boolean" ||
      data.result === null ||
      (typeof data.result === "object" && data.result !== null))
  ) {
    return "deluge";
  }
  if (typeof data.result === "string") return "transmission";
  return null;
}

export function detectClientFromResponse(body, contentType) {
  if (contentType?.includes("text/html") || looksLikeHtml(body)) {
    return detectClientFromHtml(body);
  }
  return null;
}

export function detectClientFromBody(body, contentType) {
  const fromHtml = detectClientFromResponse(body, contentType);
  if (fromHtml) return fromHtml;
  try {
    return detectClientFromJson(JSON.parse(body));
  } catch {
    return null;
  }
}

export function isDelugeRpcResponse(data) {
  return (
    data &&
    typeof data === "object" &&
    Number.isInteger(data.id) &&
    ("error" in data ||
      typeof data.result === "boolean" ||
      data.result === null ||
      (typeof data.result === "object" && data.result !== null))
  );
}

export function isValidQbtVersion(text) {
  if (!text || text.length > 64 || looksLikeHtml(text)) return false;
  return /^v?\d+(\.\d+){0,3}([-.][\w]+)?$/i.test(text);
}

export function wrongClientResult(detectedClient) {
  return { ok: false, error: "wrong_client", detectedClient };
}

let probeImpl = async () => null;

export function bindProbeAlternateClients(fn) {
  probeImpl = fn;
}

export async function probeAlternateClients(baseUrl, except) {
  return probeImpl(baseUrl, except);
}

// Firefox cannot include a port in match patterns (unlike Chrome's `${origin}/*`).
// Hostname-only patterns still cover every port on that host (e.g. :8114).
export function torrentOriginsForUrl(url) {
  const u = new URL(normalizeUrl(url));
  return [`${u.protocol}//${u.hostname}/*`];
}

export async function hasTorrentClientHostAccess(url) {
  return browser.permissions.contains({ origins: torrentOriginsForUrl(url) });
}

// Connections checked in the last minute skip the connection test and the
// login, so a batch of sends doesn't repeat them for every torrent. A send
// that then fails on auth forgets the session and tries once more.
const SESSION_TTL_MS = 60 * 1000;
const sessions = new Map();

export function sessionKey(client, baseUrl, username = "") {
  return `${client}|${baseUrl}|${username}`;
}

export function getSession(key) {
  const session = sessions.get(key);
  if (!session) return null;
  if (Date.now() > session.until) {
    sessions.delete(key);
    return null;
  }
  return session;
}

export function rememberSession(key, data = {}) {
  sessions.set(key, { ...data, until: Date.now() + SESSION_TTL_MS });
}

const pendingChecks = new Map();

// Requests that start together share one login, so a wrong password counts
// once (qBittorrent bans an address after a few failed logins).
export function shareSessionCheck(key, password, check) {
  const id = `${key}|${password || ""}`;
  let pending = pendingChecks.get(id);
  if (!pending) {
    pending = check().finally(() => pendingChecks.delete(id));
    pendingChecks.set(id, pending);
  }
  return pending;
}

export function forgetSession(key) {
  sessions.delete(key);
}

// Status lookups ask only for the torrents on the page, in chunks that keep
// URLs short.
export function chunkList(list, size) {
  const chunks = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
}
