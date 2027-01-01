// noCache skips the browser's HTTP cache (for feeds that must be current).
export function fetchUrlViaBackground(url, { noCache = false } = {}) {
  return new Promise((resolve) => {
    browser.runtime.sendMessage({ type: "fetchUrl", url, noCache }, resolve);
  });
}

// The background answers ok for error pages too (404, 429, 5xx); this is true
// only for a page that really loaded.
export function isFetchOk(result) {
  return !!result?.ok && !(Number(result.status) >= 400);
}

export function fetchJsonRequestViaBackground({
  url,
  method = "GET",
  body,
  headers,
  maxWaitMs,
} = {}) {
  return new Promise((resolve) => {
    browser.runtime.sendMessage(
      { type: "fetchJson", url, method, body, headers, maxWaitMs },
      resolve,
    );
  });
}

export async function fetchJsonViaBackground(url) {
  const result = await fetchUrlViaBackground(url);
  if (!result?.ok) {
    return { ok: false, error: result?.error || "Request failed" };
  }
  if (!isFetchOk(result)) {
    return {
      ok: false,
      status: result.status,
      error: result.status === 429 ? "rate_limited" : `HTTP ${result.status}`,
    };
  }
  try {
    return { ok: true, data: JSON.parse(result.text) };
  } catch {
    return { ok: false, error: "Invalid JSON response" };
  }
}
