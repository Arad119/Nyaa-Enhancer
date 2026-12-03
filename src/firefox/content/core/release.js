// Reading release details out of torrent titles, and keyword matching that
// understands /regex/ entries. Used by Filters, Highlights and Monitoring.

// ── Keywords ────────────────────────────────────────────────────────────────

const REGEX_KEYWORD = /^\/(.+)\/([a-z]*)$/s;
const keywordMatcherCache = new Map();

// "/pattern/flags" is a regular expression, always matched ignoring case;
// anything else is matched as plain text, ignoring case.
export function isRegexKeyword(keyword) {
  return REGEX_KEYWORD.test(String(keyword || "").trim());
}

export function regexKeywordError(keyword) {
  const match = String(keyword || "").trim().match(REGEX_KEYWORD);
  if (!match) return "";
  try {
    new RegExp(match[1], cleanRegexFlags(match[2]));
    return "";
  } catch (err) {
    // Browsers prefix the message with "Invalid regular expression: /…/: ".
    const message = String(err.message || "").replace(/^Invalid regular expression: \/.*\/[a-z]*: /s, "");
    return message || "Invalid regular expression";
  }
}

function cleanRegexFlags(flags) {
  const allowed = [...new Set(String(flags || "").replace(/[^imsu]/g, ""))];
  if (!allowed.includes("i")) allowed.push("i");
  return allowed.join("");
}

export function compileKeywordMatcher(keyword) {
  const key = String(keyword ?? "");
  const cached = keywordMatcherCache.get(key);
  if (cached) return cached;

  let matcher;
  const trimmed = key.trim();
  const match = trimmed.match(REGEX_KEYWORD);
  if (match) {
    try {
      const regex = new RegExp(match[1], cleanRegexFlags(match[2]));
      matcher = {
        isRegex: true,
        test: (title) => regex.test(title || ""),
        // Longest-match ordering for highlights uses the pattern length.
        weight: match[1].length,
      };
    } catch {
      matcher = null;
    }
  }
  if (!matcher) {
    const needle = trimmed.toLowerCase();
    matcher = {
      isRegex: false,
      test: (title) => !!needle && (title || "").toLowerCase().includes(needle),
      weight: needle.length,
    };
  }
  if (keywordMatcherCache.size > 500) keywordMatcherCache.clear();
  keywordMatcherCache.set(key, matcher);
  return matcher;
}

export function keywordMatchesTitle(keyword, title) {
  return compileKeywordMatcher(keyword).test(title);
}

// ── Resolution and codec ────────────────────────────────────────────────────

export const RESOLUTION_OPTIONS = [
  { id: "2160p", label: "2160p / 4K", pattern: /(?:^|[^a-z0-9])(?:2160p|4k|uhd)(?![a-z0-9])/i },
  { id: "1080p", label: "1080p", pattern: /(?:^|[^a-z0-9])1080[pi](?![a-z0-9])|1920x1080/i },
  { id: "720p", label: "720p", pattern: /(?:^|[^a-z0-9])720p(?![a-z0-9])|1280x720/i },
  { id: "480p", label: "480p or lower", pattern: /(?:^|[^a-z0-9])(?:576p|540p|480p|360p)(?![a-z0-9])/i },
  { id: "other", label: "Not stated", pattern: null },
];

export const CODEC_OPTIONS = [
  { id: "hevc", label: "HEVC / x265", pattern: /(?:^|[^a-z0-9])(?:hevc|[xh]\.?265)(?![a-z0-9])/i },
  { id: "av1", label: "AV1", pattern: /(?:^|[^a-z0-9])av1(?![a-z0-9])/i },
  { id: "avc", label: "AVC / x264", pattern: /(?:^|[^a-z0-9])(?:avc|[xh]\.?264)(?![a-z0-9])/i },
  { id: "other", label: "Not stated", pattern: null },
];

function detectOption(options, title) {
  for (const option of options) {
    if (option.pattern?.test(title)) return option.id;
  }
  return "other";
}

export function getTitleResolution(title) {
  return detectOption(RESOLUTION_OPTIONS, title || "");
}

export function getTitleCodec(title) {
  return detectOption(CODEC_OPTIONS, title || "");
}

// ── Release group ───────────────────────────────────────────────────────────

const TRAILING_GROUP_STOPWORDS = new Set([
  "dl",
  "rip",
  "web",
  "x264",
  "x265",
  "h264",
  "h265",
  "hevc",
  "avc",
  "aac",
  "flac",
  "dual",
  "audio",
]);

// "[SubsPlease] Show - 01" → "SubsPlease"; "Show.S01E01.1080p.WEB-DL-GROUP"
// → "GROUP". Returns "" when no group is written in the title.
export function getTitleReleaseGroup(title) {
  const text = String(title || "").trim();
  const leading = text.match(/^[[【(]([^\]】)]{1,60})[\]】)]/);
  if (leading) return leading[1].trim();
  const trailing = text.match(
    /-([A-Za-z0-9][A-Za-z0-9_.]{1,30})(?:\s*\[[^\]]*\])*\s*(?:\.(?:mkv|mp4|avi))?\s*$/,
  );
  if (trailing && !TRAILING_GROUP_STOPWORDS.has(trailing[1].toLowerCase())) {
    return trailing[1];
  }
  return "";
}

export function releaseGroupsMatch(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

// ── Versions and duplicates ─────────────────────────────────────────────────

const VERSION_PATTERN = /(\d|[\s\-_[(.])v(\d{1,2})(?=$|[\s\])._,-])/i;
const REVISION_PATTERN = /(?:^|[^a-z])(repack|proper|reupload|re-upload|fixed|rev\d*)(?![a-z])/gi;
const CRC_PATTERN = /[[(][0-9a-f]{8}[\])]/gi;

// v2, v3 … count as newer releases; REPACK / PROPER / (Fixed) / (Reupload)
// rank just above the same version without them.
export function getTitleVersion(title) {
  const text = String(title || "");
  const match = text.match(VERSION_PATTERN);
  const version = match ? parseInt(match[2], 10) || 1 : 1;
  REVISION_PATTERN.lastIndex = 0;
  const revised = REVISION_PATTERN.test(text);
  return version + (revised ? 0.5 : 0);
}

// Titles that differ only by version, checksum, revision tag or punctuation
// share a key: same group, same episode and quality, uploaded again.
export function getReleaseDuplicateKey(title) {
  let text = String(title || "").toLowerCase();
  text = text.replace(CRC_PATTERN, " ");
  text = text.replace(VERSION_PATTERN, "$1");
  text = text.replace(REVISION_PATTERN, " ");
  text = text.replace(/\.(?:mkv|mp4|avi)\s*$/, "");
  text = text.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return text;
}

// items: [{ key, title, id }] → Set of the items that an equal or newer
// release replaces (all but the highest version, then the highest ID).
export function findReplacedReleases(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.key ?? getReleaseDuplicateKey(item.title);
    if (!key) continue;
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  }
  const replaced = new Map();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const ranked = list
      .map((item) => ({ item, version: getTitleVersion(item.title), id: Number(item.id) || 0 }))
      .sort((a, b) => b.version - a.version || b.id - a.id);
    const winner = ranked[0];
    for (const entry of ranked.slice(1)) {
      replaced.set(entry.item, entry.version < winner.version ? "older" : "duplicate");
    }
  }
  return replaced;
}
