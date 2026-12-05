// The AnimeTosho link cache lives in storage.local, written by the
// background resolver (background/animetosho-resolve.js).
export const ANIMETOSHO_LOOKUP_CACHE_KEY = "animetoshoLookupCache";

export function isAnimetoshoCacheKey(key) {
  return key === ANIMETOSHO_LOOKUP_CACHE_KEY;
}

// Cleared through the background so its in-memory copy goes too.
export function clearAnimetoshoLookupCache() {
  return new Promise((resolve, reject) => {
    browser.runtime.sendMessage({ type: "animetoshoClearCache" }, (result) => {
      const error = browser.runtime.lastError;
      if (error || !result?.ok) {
        reject(new Error(error?.message || result?.error || "clear_failed"));
      } else {
        resolve();
      }
    });
  });
}
