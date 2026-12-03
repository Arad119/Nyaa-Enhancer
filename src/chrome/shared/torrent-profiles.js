// Torrent client profiles. Each profile is one client connection (say, a home
// NAS and a seedbox) with its own send options. Passwords are kept apart in
// `torrentClientPasswords` ({ [profileId]: password }) so exports and cloud
// sync can leave them out with the other credentials.

export const TORRENT_CLIENTS = ["qbittorrent", "transmission", "deluge"];

export const TORRENT_CLIENT_LABELS = {
  qbittorrent: "qBittorrent",
  transmission: "Transmission",
  deluge: "Deluge",
};

export const TORRENT_PROFILES_MAX = 10;
export const TORRENT_PROFILE_NAME_MAX = 40;

export const TORRENT_PROFILE_DEFAULTS = {
  id: "",
  name: "",
  client: "qbittorrent",
  url: "",
  username: "",
  isDefault: false,
  savePath: "",
  labels: "",
  addPaused: false,
  sendTorrentFile: false,
  sequential: false,
  firstLastPiece: false,
  useNyaaName: false,
};

const BOOLEAN_FIELDS = [
  "isDefault",
  "addPaused",
  "sendTorrentFile",
  "sequential",
  "firstLastPiece",
  "useNyaaName",
];

export function createTorrentProfileId() {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

// Same input, same ID: every browser (and every tab racing on first load)
// that migrates the same old setup gives it the same profile ID, so synced
// profiles still find this device's password.
function stableProfileId(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ code, 0x5bd1e995) >>> 0;
  }
  return `pl${h1.toString(36)}${h2.toString(36)}`;
}

function cleanString(value, max = 512) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function normalizeTorrentProfile(raw, index = 0) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const profile = { ...TORRENT_PROFILE_DEFAULTS };
  profile.id = /^[\w-]{1,40}$/.test(raw.id || "") ? raw.id : createTorrentProfileId();
  profile.client = TORRENT_CLIENTS.includes(raw.client) ? raw.client : "qbittorrent";
  profile.name =
    cleanString(raw.name, TORRENT_PROFILE_NAME_MAX) ||
    `${TORRENT_CLIENT_LABELS[profile.client]}${index ? ` ${index + 1}` : ""}`;
  profile.url = cleanString(raw.url, 2048);
  profile.username = cleanString(raw.username, 256);
  profile.savePath = cleanString(raw.savePath, 1024);
  profile.labels = cleanString(raw.labels, 512);
  for (const field of BOOLEAN_FIELDS) profile[field] = raw[field] === true;
  return profile;
}

// A new profile's name: the client's name, numbered when another profile
// already uses it ("Transmission", "Transmission 2"…).
export function defaultTorrentProfileName(client, profiles = [], selfId = "") {
  const base = TORRENT_CLIENT_LABELS[client] || TORRENT_CLIENT_LABELS.qbittorrent;
  const taken = new Set(
    profiles.filter((p) => p.id !== selfId).map((p) => (p.name || "").trim().toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    if (!taken.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
  }
}

// Whether a name was filled in automatically (so changing the client may
// rename it) rather than typed by the user.
export function isAutoTorrentProfileName(name) {
  const value = String(name || "").trim();
  if (!value) return true;
  const numbered = value.replace(/ \d+$/, "").toLowerCase();
  return (
    Object.values(TORRENT_CLIENT_LABELS).some((label) => label.toLowerCase() === numbered) ||
    /^Client \d+$/i.test(value)
  );
}

export function normalizeTorrentProfiles(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const profile = normalizeTorrentProfile(item, out.length);
    if (!profile || seen.has(profile.id)) continue;
    seen.add(profile.id);
    out.push(profile);
    if (out.length >= TORRENT_PROFILES_MAX) break;
  }
  return out;
}

export function normalizeTorrentPasswords(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [id, value] of Object.entries(raw)) {
    if (/^[\w-]{1,40}$/.test(id) && typeof value === "string") out[id] = value;
  }
  return out;
}

export function isValidTorrentPasswords(value) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every((item) => typeof item === "string")
  );
}

export function getTorrentProfiles(prefs) {
  return normalizeTorrentProfiles(prefs?.torrentClientProfiles).filter(
    (profile) => profile.url,
  );
}

// Profiles a plain Send goes to: the ones marked default, else the first.
export function getDefaultTorrentProfiles(prefs) {
  const profiles = getTorrentProfiles(prefs);
  const defaults = profiles.filter((profile) => profile.isDefault);
  return defaults.length ? defaults : profiles.slice(0, 1);
}

export function hasTorrentProfiles(prefs) {
  return getTorrentProfiles(prefs).length > 0;
}

export function hasQbtProfile(prefs) {
  return getTorrentProfiles(prefs).some((profile) => profile.client === "qbittorrent");
}

export function getTorrentProfilePassword(prefs, profileId) {
  const passwords = normalizeTorrentPasswords(prefs?.torrentClientPasswords);
  return passwords[profileId] || "";
}

export function splitProfileLabels(labels) {
  return String(labels || "")
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);
}

// Builds the profile list from the single-client settings used before
// profiles existed. Returns null when there is nothing to migrate.
export function legacyTorrentClientProfile(prefs) {
  const url = cleanString(prefs?.torrentClientUrl, 2048);
  if (!url) return null;
  const client = TORRENT_CLIENTS.includes(prefs.torrentClient)
    ? prefs.torrentClient
    : "qbittorrent";
  let username = "";
  let password = "";
  if (client === "transmission") {
    username = prefs.transmissionUsername || "";
    password = prefs.transmissionPassword || "";
  } else if (client === "deluge") {
    password = prefs.delugePassword || "";
  } else {
    username = prefs.qbtUsername || "";
    password = prefs.qbtPassword || "";
  }
  const id = stableProfileId(`${client}|${url.replace(/\/+$/, "").toLowerCase()}|${username}`);
  return {
    profile: normalizeTorrentProfile({
      id,
      name: TORRENT_CLIENT_LABELS[client],
      client,
      url,
      username,
      isDefault: true,
    }),
    password,
  };
}

// ── qBittorrent categories and tags, per profile ────────────────────────────
// `qbtProfileLists` holds each qBittorrent profile's own lists. A profile
// that has none yet uses the older shared lists (qbtCategories, qbtTags…),
// so nothing changes until you edit a profile's lists.

function cleanStringList(value) {
  return Array.isArray(value)
    ? [...new Set(value.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()))]
    : [];
}

export function normalizeQbtLists(raw = {}) {
  return {
    categories: cleanStringList(raw.categories),
    tags: cleanStringList(raw.tags),
    defaultCategory: typeof raw.defaultCategory === "string" ? raw.defaultCategory : "",
    defaultTags: cleanStringList(raw.defaultTags),
    lastCategory: typeof raw.lastCategory === "string" ? raw.lastCategory : null,
    lastTags: Array.isArray(raw.lastTags) ? cleanStringList(raw.lastTags) : null,
  };
}

export function normalizeQbtProfileLists(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [id, lists] of Object.entries(raw)) {
    if (/^[\w-]{1,40}$/.test(id) && lists && typeof lists === "object") {
      out[id] = normalizeQbtLists(lists);
    }
  }
  return out;
}

export function getQbtLists(prefs, profileId) {
  const own = normalizeQbtProfileLists(prefs?.qbtProfileLists)[profileId];
  if (own) return own;
  return normalizeQbtLists({
    categories: prefs?.qbtCategories,
    tags: prefs?.qbtTags,
    defaultCategory: prefs?.qbtDefaultCategory,
    defaultTags: prefs?.qbtDefaultTags,
    lastCategory: prefs?.qbtLastCategory,
    lastTags: prefs?.qbtLastTags,
  });
}

// Returns the updated qbtProfileLists value with one profile's lists set.
export function withQbtLists(prefs, profileId, lists) {
  return {
    ...normalizeQbtProfileLists(prefs?.qbtProfileLists),
    [profileId]: normalizeQbtLists(lists),
  };
}

// The category and tags a Send dialog starts on: the last ones used with
// that profile, else its defaults.
export function initialQbtChoice(lists) {
  const useLast = lists.lastCategory !== null || lists.lastTags !== null;
  return {
    category: useLast ? lists.lastCategory || "" : lists.defaultCategory,
    tags: useLast && lists.lastTags ? lists.lastTags : lists.defaultTags,
  };
}

// ── Transmission and Deluge labels, per profile ─────────────────────────────
// `clientLabelLists` holds each Transmission or Deluge profile's labels:
// { labels, defaultLabels, lastLabels }. A profile with no entry yet uses the
// labels typed into it before these lists existed (`profile.labels`).
// Transmission puts any number of labels on a torrent; Deluge's Label plugin
// one, lowercase letters, digits, "-", "_" and "." only.

export const LABEL_CLIENTS = ["transmission", "deluge"];

export function profileUsesLabels(profile) {
  return LABEL_CLIENTS.includes(profile?.client);
}

export function hasLabelProfile(prefs, client) {
  return getTorrentProfiles(prefs).some((profile) => profile.client === client);
}

// Returns { ok, label } or { ok: false, error } with a message to show.
export function cleanClientLabel(client, value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return { ok: false, error: "" };
  if (raw.length > 64) return { ok: false, error: "Labels can be at most 64 characters." };
  if (client === "deluge") {
    const label = raw.toLowerCase();
    if (!/^[a-z0-9_.-]+$/.test(label)) {
      return {
        ok: false,
        error: 'Deluge labels can only use letters, digits, "-", "_" and ".".',
      };
    }
    return { ok: true, label };
  }
  if (raw.includes(",")) return { ok: false, error: "Labels can't contain commas." };
  return { ok: true, label: raw };
}

function cleanLabelList(client, value) {
  const out = [];
  for (const item of Array.isArray(value) ? value : []) {
    const clean = cleanClientLabel(client, item);
    if (clean.ok && !out.includes(clean.label)) out.push(clean.label);
  }
  return out;
}

export function normalizeLabelLists(raw = {}, client = "transmission") {
  const single = client === "deluge";
  const labels = cleanLabelList(client, raw.labels);
  const defaultLabels = cleanLabelList(client, raw.defaultLabels).slice(0, single ? 1 : undefined);
  const lastLabels = Array.isArray(raw.lastLabels)
    ? cleanLabelList(client, raw.lastLabels).slice(0, single ? 1 : undefined)
    : null;
  return { labels, defaultLabels, lastLabels };
}

// Stored entries keep their client so they can be cleaned without the profile.
export function normalizeClientLabelLists(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [id, lists] of Object.entries(raw)) {
    if (!/^[\w-]{1,40}$/.test(id) || !lists || typeof lists !== "object") continue;
    const client = LABEL_CLIENTS.includes(lists.client) ? lists.client : "transmission";
    out[id] = { client, ...normalizeLabelLists(lists, client) };
  }
  return out;
}

export function getLabelLists(prefs, profile) {
  const own = normalizeClientLabelLists(prefs?.clientLabelLists)[profile?.id];
  if (own && own.client === profile.client) return normalizeLabelLists(own, profile.client);
  const legacy = splitProfileLabels(profile?.labels);
  return normalizeLabelLists(
    { labels: legacy, defaultLabels: legacy, lastLabels: null },
    profile?.client,
  );
}

// Returns the updated clientLabelLists value with one profile's lists set.
export function withLabelLists(prefs, profile, lists) {
  return {
    ...normalizeClientLabelLists(prefs?.clientLabelLists),
    [profile.id]: { client: profile.client, ...normalizeLabelLists(lists, profile.client) },
  };
}

// The labels a Send dialog starts on: the last ones used with that profile,
// else its defaults.
export function initialLabelChoice(lists) {
  return lists.lastLabels !== null ? lists.lastLabels : lists.defaultLabels;
}
