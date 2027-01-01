// Finds the AnimeTosho page for a Nyaa torrent.
//
// animetosho.net/view/n<nyaaId> redirects to /view/<atId> when AT has the
// torrent and answers 404 when it doesn't, in about 100 ms. The feed API
// takes seconds per request and answers 429 to a page's worth of lookups, so
// it is only the fallback by info hash for a torrent AT knows under another
// source: one at a time, and only after a 404.
//
// Answers are shared by every tab and kept in storage.local: found pages for
// good, "not on AT" for a while (AT usually picks torrents up within minutes
// to hours), or until cleared when Recheck missing links is off. A 429 or
// network error is never stored as "not found".

import { getPreferencesAsync } from "../shared/prefs.js";

const AT_ORIGIN = "https://animetosho.net";
const FEED_ORIGIN = "https://feed.animetosho.net";
const CACHE_STORAGE_KEY = "animetoshoLookupCache";
const RECHECK_PREF_KEY = "atRecheckMissing";
const NOT_FOUND_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 5000;
const SAVE_DELAY_MS = 2000;
const MAX_ATTEMPTS = 3;
const DEFAULT_BACKOFF_MS = 5000;
const MAX_BACKOFF_MS = 60000;
const RATE_LIMIT_STRIKES = 3;
const MIN_BLOCK_MS = 10000;
// animetosho.net takes about 90 page lookups at once, then about 5 a second.
// Staying under that means long lists (Auto-load) get every link, a little
// later, instead of running into 429s and losing the rest.
const VIEW_BURST = 80;
const VIEW_PER_SECOND = 4;
const REQUEST_TIMEOUT_MS = 25000;

const INFO_HASH = /^[a-f0-9]{40}$/;
const VIEW_PATH = /^\/view\/(\d+)\/?$/;

function createQueue(concurrency, { burst = Infinity, perSecond = 0 } = {}) {
  let active = 0;
  let resumeAt = 0;
  let timer = 0;
  const waiting = [];
  let tokens = burst;
  let refilledAt = Date.now();

  // How long until the pace allows another request (0 = now).
  function paceWait() {
    if (!perSecond) return 0;
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - refilledAt) / 1000) * perSecond);
    refilledAt = now;
    return tokens >= 1 ? 0 : Math.ceil(((1 - tokens) / perSecond) * 1000);
  }

  function pump() {
    // After a 429, one request at a time until AT answers again.
    while (active < (strikes ? 1 : concurrency) && waiting.length) {
      // While blocked, lookups fail without a request, so they needn't wait.
      const blocked = Date.now() < blockedUntil;
      const wait = blocked ? 0 : Math.max(resumeAt - Date.now(), paceWait());
      if (wait > 0) {
        if (!timer) {
          timer = setTimeout(() => {
            timer = 0;
            pump();
          }, wait);
        }
        return;
      }
      const { task, resolve } = waiting.shift();
      if (!blocked) tokens--;
      active++;
      Promise.resolve()
        .then(task)
        .then(resolve, (err) => resolve({ error: err?.message || "request_failed" }))
        .finally(() => {
          active--;
          pump();
        });
    }
  }

  // A one-off 429 pauses the queue and the request tries again. Several in a
  // row mean AT is rate-limiting us: then every lookup fails straight away,
  // without a request, until the pause ends, instead of each row retrying.
  let strikes = 0;
  let blockedUntil = 0;

  return {
    // urgent: ahead of the list rows, for the torrent page being looked at.
    run(task, urgent = false) {
      return new Promise((resolve) => {
        if (urgent) waiting.unshift({ task, resolve });
        else waiting.push({ task, resolve });
        pump();
      });
    },
    isBlocked() {
      return Date.now() < blockedUntil;
    },
    rateLimited(ms) {
      // Requests already on their way when the limit hit count as one strike.
      const alreadyPaused = Date.now() < resumeAt;
      resumeAt = Math.max(resumeAt, Date.now() + ms);
      tokens = Math.min(tokens, 0);
      if (alreadyPaused) return;
      strikes++;
      if (strikes >= RATE_LIMIT_STRIKES) {
        blockedUntil = Math.max(blockedUntil, Date.now() + Math.max(ms, MIN_BLOCK_MS));
        strikes = 0;
      }
    },
    answered() {
      strikes = 0;
    },
  };
}

const viewQueue = createQueue(6, { burst: VIEW_BURST, perSecond: VIEW_PER_SECOND });
const hashQueue = createQueue(1);

function retryAfterMs(response) {
  const value = response.headers.get("Retry-After");
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, MAX_BACKOFF_MS);
  }
  const date = Date.parse(value || "");
  if (Number.isFinite(date)) {
    return Math.min(Math.max(date - Date.now(), 1000), MAX_BACKOFF_MS);
  }
  return DEFAULT_BACKOFF_MS;
}

function viewIdFromUrl(url) {
  try {
    const parsed = new URL(url);
    if (!/(^|\.)animetosho\.net$/.test(parsed.hostname)) return null;
    return parsed.pathname.match(VIEW_PATH)?.[1] || null;
  } catch {
    return null;
  }
}

// One request through a queue. 429s pause that queue and try again.
async function queuedRequest(queue, url, method, parse, urgent = false) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const result = await queue.run(async () => {
      if (queue.isBlocked()) return { blocked: true };
      const response = await fetch(url, {
        method,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 429) {
        queue.rateLimited(retryAfterMs(response));
        return { rateLimited: true };
      }
      queue.answered();
      if (response.status === 404) return { notFound: true };
      if (!response.ok) return { error: `HTTP ${response.status}` };
      return parse(response);
    }, urgent);
    if (result.blocked) return { error: "rate_limited" };
    if (!result.rateLimited) return result;
  }
  return { error: "rate_limited" };
}

// An animetosho.net page that redirects to /view/<atId> when AT has it.
function lookupAtPage(url, includeHtml) {
  return queuedRequest(viewQueue, url, includeHtml ? "GET" : "HEAD", async (response) => {
    const viewId = viewIdFromUrl(response.url);
    if (!viewId) return { notFound: true };
    return { viewId, html: includeHtml ? await response.text() : undefined };
  }, includeHtml);
}

// Fallback by info hash, for a torrent AT has under another source. Uses the
// feed API: slow, but animetosho.net's own /search answers 429 right after a
// page of /view/n lookups, so it would fail exactly when it's needed.
function lookupHashInFeed(infoHash, urgent) {
  const url = `${FEED_ORIGIN}/json/v1/releases?info_hash=${infoHash}&limit=1`;
  return queuedRequest(hashQueue, url, "GET", async (response) => {
    const json = await response.json().catch(() => null);
    if (!json?.ok) return { error: "bad_response" };
    const id = json.data?.[0]?.id;
    return id != null ? { viewId: String(id) } : { notFound: true };
  }, urgent);
}

let cache = null;
let cacheLoad = null;
let saveTimer = 0;

function loadCache() {
  if (cache) return Promise.resolve(cache);
  cacheLoad ??= browser.storage.local
    .get(CACHE_STORAGE_KEY)
    .then((stored) => {
      const entries = stored?.[CACHE_STORAGE_KEY];
      cache = new Map(
        entries && typeof entries === "object" ? Object.entries(entries) : [],
      );
      return cache;
    })
    .catch(() => {
      cache = new Map();
      return cache;
    });
  return cacheLoad;
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = 0;
    const now = Date.now();
    const kept = [...cache.entries()]
      .filter(([, entry]) => !isExpiredNotFound(entry, now))
      .sort((a, b) => b[1].t - a[1].t)
      .slice(0, MAX_CACHE_ENTRIES);
    cache = new Map(kept);
    browser.storage.local
      .set({ [CACHE_STORAGE_KEY]: Object.fromEntries(kept) })
      .catch(() => {});
  }, SAVE_DELAY_MS);
}

// Settings → AnimeTosho → Recheck missing links. On: "not on AT" answers
// expire after NOT_FOUND_TTL_MS and are asked again when a page shows that
// torrent. Off: they stay until the cache is cleared.
let recheckMissing = null;

async function loadRecheckMissing() {
  if (recheckMissing === null) {
    try {
      const prefs = await getPreferencesAsync({ [RECHECK_PREF_KEY]: true });
      recheckMissing = prefs[RECHECK_PREF_KEY] !== false;
    } catch {
      recheckMissing = true;
    }
  }
  return recheckMissing;
}

browser.storage?.onChanged?.addListener((changes) => {
  if (RECHECK_PREF_KEY in (changes || {})) {
    recheckMissing = changes[RECHECK_PREF_KEY].newValue !== false;
  }
});

function isExpiredNotFound(entry, now = Date.now()) {
  return !entry.v && recheckMissing !== false && now - entry.t >= NOT_FOUND_TTL_MS;
}

// undefined = not cached, null = cached as not on AT, string = AT view id.
function readCache(key) {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.v) return entry.v;
  return isExpiredNotFound(entry) ? undefined : null;
}

function writeCache(key, viewId) {
  cache.set(key, { v: viewId || null, t: Date.now() });
  scheduleSave();
}

function answer(viewId, html) {
  if (!viewId) return { ok: true, found: false };
  return {
    ok: true,
    found: true,
    viewId,
    viewUrl: `${AT_ORIGIN}/view/${viewId}`,
    ...(html != null ? { html } : {}),
  };
}

async function lookup(nyaaId, infoHash, includeHtml) {
  const keys = [nyaaId && `n${nyaaId}`, infoHash && `h${infoHash}`].filter(Boolean);
  const known = keys.map(readCache).find((value) => value !== undefined);

  if (known === null) return answer(null);
  if (known) {
    if (!includeHtml) return answer(known);
    const page = await lookupAtPage(`${AT_ORIGIN}/view/${known}`, true);
    if (page.viewId) return answer(page.viewId, page.html);
    // The page couldn't be loaded; the link is still good.
    return answer(known);
  }

  let result = { notFound: true };
  if (nyaaId) {
    result = await lookupAtPage(`${AT_ORIGIN}/view/n${nyaaId}`, includeHtml);
  }
  if (result.notFound && infoHash) {
    result = await lookupHashInFeed(infoHash, includeHtml);
    if (result.viewId && includeHtml) {
      const page = await lookupAtPage(`${AT_ORIGIN}/view/${result.viewId}`, true);
      if (page.html) result = { ...result, html: page.html };
    }
  }
  if (result.error) return { ok: false, error: result.error };

  keys.forEach((key) => writeCache(key, result.viewId));
  return answer(result.viewId, result.html);
}

// Settings → Clear cache. Goes through here, not storage directly, so the
// in-memory copy and a pending save don't put the old answers back.
export async function handleAnimetoshoClearCache() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  cache = new Map();
  cacheLoad = Promise.resolve(cache);
  await browser.storage.local.remove(CACHE_STORAGE_KEY);
  return { ok: true };
}

const inFlight = new Map();

export async function handleAnimetoshoResolve(message) {
  const nyaaId = /^\d+$/.test(String(message?.nyaaId ?? ""))
    ? String(message.nyaaId)
    : null;
  const hash = String(message?.infoHash ?? "").trim().toLowerCase();
  const infoHash = INFO_HASH.test(hash) ? hash : null;
  if (!nyaaId && !infoHash) return { ok: false, error: "bad_request" };

  const includeHtml = message.includeHtml === true;
  await Promise.all([loadCache(), loadRecheckMissing()]);

  const flightKey = `${nyaaId || ""}|${infoHash || ""}|${includeHtml ? 1 : 0}`;
  let pending = inFlight.get(flightKey);
  if (!pending) {
    pending = lookup(nyaaId, infoHash, includeHtml)
      .catch((err) => ({ ok: false, error: err?.message || "request_failed" }))
      .finally(() => inFlight.delete(flightKey));
    inFlight.set(flightKey, pending);
  }
  return pending;
}
