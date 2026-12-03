let nyaaOriginFallback = "";

export function setNyaaOriginFallback(origin) {
  if (typeof origin !== "string") return;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      nyaaOriginFallback = parsed.origin;
    }
  } catch {
    /* ignore invalid origins */
  }
}

export function getNyaaOrigin() {
  try {
    if (typeof window !== "undefined" && /^https?:$/.test(window.location.protocol)) {
      return window.location.origin;
    }
  } catch {
    /* ignore */
  }
  return nyaaOriginFallback || "https://nyaa.si";
}

export function toCurrentNyaaUrl(urlOrPath) {
  try {
    const parsed = new URL(urlOrPath, getNyaaOrigin());
    return `${getNyaaOrigin()}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return urlOrPath;
  }
}

// "nyaa" or "sukebei", for the page this runs on.
export function getCurrentNyaaSite() {
  try {
    return /^sukebei\./i.test(new URL(getNyaaOrigin()).hostname) ? "sukebei" : "nyaa";
  } catch {
    return "nyaa";
  }
}

// Mirrors that also serve Sukebei at sukebei.<mirror>. The others (nyaa.land,
// nyaa.digital, the iss.one mirrors) have no working Sukebei host.
const SUKEBEI_MIRRORS = new Set(["nyaa.si", "nyaa.media"]);

// Origin of Nyaa or Sukebei on the mirror currently in use, so a Sukebei
// monitor is always checked on Sukebei even while browsing Nyaa. Mirrors
// without Sukebei use sukebei.nyaa.si.
export function getNyaaSiteOrigin(site) {
  try {
    const current = new URL(getNyaaOrigin());
    const onSukebei = /^sukebei\./i.test(current.host);
    const base = current.host.replace(/^sukebei\./i, "");
    if (site !== "sukebei") return `${current.protocol}//${base}`;
    if (onSukebei) return current.origin;
    if (SUKEBEI_MIRRORS.has(current.hostname.toLowerCase())) {
      return `${current.protocol}//sukebei.${base}`;
    }
    return "https://sukebei.nyaa.si";
  } catch {
    return site === "sukebei" ? "https://sukebei.nyaa.si" : "https://nyaa.si";
  }
}

// Search scope used by keyword monitors: site, category, filter
// (0 none, 1 no remakes, 2 trusted only) and an optional uploader.
function searchParams({ keyword = "", category = "0_0", filter = "0", uploader = "", page = 1 } = {}) {
  const params = new URLSearchParams();
  params.set("f", ["0", "1", "2"].includes(String(filter)) ? String(filter) : "0");
  params.set("c", /^\d+_\d+$/.test(category || "") ? category : "0_0");
  params.set("q", keyword || "");
  if (uploader) params.set("u", uploader);
  if (Number(page) > 1) params.set("p", String(page));
  return params;
}

export function getKeywordSearchUrl(keyword, scope = {}) {
  const params = searchParams({ ...scope, keyword });
  return `${getNyaaSiteOrigin(scope.site || getCurrentNyaaSite())}/?${params}`;
}

export function getMonitorRssUrl(scope = {}) {
  const params = searchParams(scope);
  params.set("page", "rss");
  return `${getNyaaSiteOrigin(scope.site)}/?${params}`;
}

export function getUserPageUrl(username, site) {
  return `${getNyaaSiteOrigin(site)}/user/${encodeURIComponent(username)}`;
}

export function getAnimeSearchUrl(query) {
  return `${getNyaaOrigin()}/?f=0&c=1_0&q=${encodeURIComponent(query)}`;
}

export function getTorrentViewUrl(torrentId) {
  return `${getNyaaOrigin()}/view/${torrentId}`;
}

export function getTorrentDownloadUrl(torrentId) {
  return `${getNyaaOrigin()}/download/${torrentId}.torrent`;
}

// The trackers Nyaa puts in its own magnet links.
export const NYAA_MAGNET_TRACKERS = [
  "http://nyaa.tracker.wf:7777/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://exodus.desync.com:6969/announce",
  "udp://tracker.torrent.eu.org:451/announce",
];

export function buildNyaaMagnetUrl(hash, title) {
  const infoHash = String(hash || "").trim();
  if (!infoHash) return "";
  const dn = encodeURIComponent(title || "torrent");
  const trackers = NYAA_MAGNET_TRACKERS.map(
    (tracker) => `&tr=${encodeURIComponent(tracker)}`,
  ).join("");
  return `magnet:?xt=urn:btih:${infoHash}&dn=${dn}${trackers}`;
}

export function getTorrentDownloadUrlForSite(torrentId, site) {
  return `${getNyaaSiteOrigin(site)}/download/${torrentId}.torrent`;
}

export function getTorrentViewUrlForSite(torrentId, site) {
  return `${getNyaaSiteOrigin(site)}/view/${torrentId}`;
}
