// noCache skips the browser's HTTP cache (for feeds that must be current).
export function fetchUrlViaBackground(url, { noCache = false } = {}) {
  return new Promise((resolve) => {
    browser.runtime.sendMessage({ type: "fetchUrl", url, noCache }, resolve);
  });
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
  try {
    return { ok: true, data: JSON.parse(result.text) };
  } catch {
    return { ok: false, error: "Invalid JSON response" };
  }
}
