import {
  detectClientFromBody,
  detectClientFromJson,
  extractInfohash,
  forgetSession,
  getSession,
  isDelugeRpcResponse,
  probeAlternateClients,
  rememberSession,
  sessionKey,
  shareSessionCheck,
  wrongClientResult,
} from "./detect.js";

export async function delugePost(baseUrl, body) {
  return fetch(`${baseUrl}/json`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "include",
  });
}

export async function probeDelugeRpc(baseUrl) {
  try {
    const resp = await delugePost(baseUrl, {
      method: "auth.login",
      params: [""],
      id: 0,
    });
    if (!resp.ok) return null;
    const data = JSON.parse(await resp.text());
    return isDelugeRpcResponse(data) ? "deluge" : null;
  } catch {
    return null;
  }
}

export async function testDeluge(baseUrl, password) {
  const resp = await delugePost(baseUrl, {
    method: "auth.login",
    params: [password || ""],
    id: 1,
  });
  const text = await resp.text();
  if (!resp.ok) {
    const detected = detectClientFromBody(
      text,
      resp.headers.get("content-type"),
    );
    if (detected) return wrongClientResult(detected);
    const probed = await probeAlternateClients(baseUrl, "deluge");
    if (probed) return wrongClientResult(probed);
    return { ok: false, error: "connection_failed" };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const detected = detectClientFromBody(
      text,
      resp.headers.get("content-type"),
    );
    if (detected) return wrongClientResult(detected);
    const probed = await probeAlternateClients(baseUrl, "deluge");
    if (probed) return wrongClientResult(probed);
    return { ok: false, error: "connection_failed" };
  }
  if (isDelugeRpcResponse(data)) {
    if (data.result === true) {
      const daemon = await ensureDelugeDaemon(baseUrl);
      if (!daemon.ok) return daemon;
      let downloadDir = "";
      try {
        const cfg = await delugeCall(baseUrl, "core.get_config_value", ["download_location"], 55);
        if (cfg.ok && typeof cfg.result === "string") {
          downloadDir = cfg.result.trim();
        }
      } catch {
        /* default download_location is optional */
      }
      return { ok: true, downloadDir };
    }
    if (data.error) return { ok: false, error: "connection_failed" };
    return { ok: false, error: "auth_failed" };
  }
  const detected = detectClientFromJson(data);
  if (detected) return wrongClientResult(detected);
  const probed = await probeAlternateClients(baseUrl, "deluge");
  if (probed) return wrongClientResult(probed);
  return { ok: false, error: "connection_failed" };
}

const DELUGE_NO_DAEMON = {
  ok: false,
  error: "connection_failed",
  message:
    "Deluge's Web UI isn't connected to a Deluge daemon. Open the Web UI's Connection Manager and start or add one.",
};

// The Web UI only passes core.* calls on once it's connected to a daemon,
// which a fresh start isn't until someone clicks Connect in its Connection
// Manager. Connects to the first daemon that's online, like that button.
async function ensureDelugeDaemon(baseUrl) {
  const connected = await delugeCall(baseUrl, "web.connected", [], 50);
  if (!connected.ok) return { ok: false, error: "connection_failed" };
  if (connected.result === true) return { ok: true };
  const hosts = await delugeCall(baseUrl, "web.get_hosts", [], 51);
  if (!hosts.ok || !Array.isArray(hosts.result) || !hosts.result.length) return DELUGE_NO_DAEMON;
  for (const host of hosts.result) {
    const hostId = Array.isArray(host) ? host[0] : null;
    if (typeof hostId !== "string") continue;
    // Deluge 2 answers [id, status, version], Deluge 1.3 [id, host, port, status, version].
    const status = await delugeCall(baseUrl, "web.get_host_status", [hostId], 52);
    const online =
      status.ok &&
      Array.isArray(status.result) &&
      status.result.some((item) => typeof item === "string" && /^(online|connected)$/i.test(item));
    if (!online) continue;
    await delugeCall(baseUrl, "web.connect", [hostId], 53);
    const now = await delugeCall(baseUrl, "web.connected", [], 54);
    if (now.ok && now.result === true) return { ok: true };
  }
  return DELUGE_NO_DAEMON;
}

// Tests and logs in once per minute instead of before every request. The
// Web UI keeps the login in a cookie.
async function ensureDelugeSession(baseUrl, password) {
  const key = sessionKey("deluge", baseUrl);
  if (getSession(key)) return { ok: true, key, cached: true };
  return shareSessionCheck(key, password, async () => {
    const check = await testDeluge(baseUrl, password);
    if (!check.ok) return check;
    rememberSession(key);
    return { ok: true, key, cached: false };
  });
}

async function delugeCall(baseUrl, method, params, id = 10) {
  const resp = await delugePost(baseUrl, { method, params, id });
  if (!resp.ok) return { ok: false };
  const data = await resp.json();
  return data.error ? { ok: false, error: data.error } : { ok: true, result: data.result };
}

// Deluge answers error code 1 when the login cookie has expired.
function isDelugeAuthError(result) {
  return result?.error?.code === 1;
}

// Runs a call with a fresh login if the remembered one turned out stale.
async function delugeAuthedCall(baseUrl, password, method, params, id) {
  const session = await ensureDelugeSession(baseUrl, password);
  if (!session.ok) return { ok: false, failure: session };
  let result = await delugeCall(baseUrl, method, params, id);
  if (isDelugeAuthError(result) && session.cached) {
    forgetSession(session.key);
    const fresh = await ensureDelugeSession(baseUrl, password);
    if (!fresh.ok) return { ok: false, failure: fresh };
    result = await delugeCall(baseUrl, method, params, id);
  }
  return result;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

// The Label plugin keeps labels lowercase and needs them created first.
// Returns false when the plugin is off or the label could not be set.
async function applyDelugeLabel(baseUrl, torrentId, label) {
  const name = label.trim().toLowerCase();
  if (!torrentId || !name) return true;
  const labels = await delugeCall(baseUrl, "label.get_labels", [], 20);
  if (!labels.ok) return false;
  if (!Array.isArray(labels.result) || !labels.result.includes(name)) {
    const added = await delugeCall(baseUrl, "label.add", [name], 21);
    if (!added.ok) return false;
  }
  const set = await delugeCall(baseUrl, "label.set_torrent", [torrentId, name], 22);
  return set.ok;
}

// options: { magnetUrl, torrentFile: { data, name }, savePath, paused, labels }
export async function sendDeluge(baseUrl, password, options = {}) {
  const magnetUrl = options.magnetUrl || "";
  const infohash = extractInfohash(magnetUrl);
  if (infohash) {
    const chk = await delugeAuthedCall(baseUrl, password, "core.get_torrent_status", [infohash, ["name"]], 2);
    if (chk.failure) return chk.failure;
    if (chk.ok && chk.result && Object.keys(chk.result).length > 0) {
      return { ok: false, error: "already_exists" };
    }
  }

  const addOptions = {};
  if (options.savePath?.trim()) addOptions.download_location = options.savePath.trim();
  if (options.paused) addOptions.add_paused = true;

  const added = options.torrentFile?.data
    ? await delugeAuthedCall(
        baseUrl,
        password,
        "core.add_torrent_file",
        [
          options.torrentFile.name || "torrent.torrent",
          arrayBufferToBase64(options.torrentFile.data),
          addOptions,
        ],
        3,
      )
    : await delugeAuthedCall(baseUrl, password, "core.add_torrent_magnet", [magnetUrl, addOptions], 3);
  if (added.failure) return added.failure;
  if (!added.ok) return { ok: false, error: "request_failed" };

  const label = Array.isArray(options.labels) ? options.labels[0] : "";
  if (label) {
    const torrentId = typeof added.result === "string" ? added.result : infohash;
    if (!(await applyDelugeLabel(baseUrl, torrentId, label))) {
      return { ok: true, warning: "label_failed" };
    }
  }
  return { ok: true };
}

function delugeStatus(state) {
  switch (String(state || "").toLowerCase()) {
    case "downloading":
      return "downloading";
    case "seeding":
      return "seeding";
    case "paused":
      return "paused";
    case "queued":
      return "queued";
    case "checking":
    case "allocating":
    case "moving":
      return "checking";
    case "error":
      return "error";
    default:
      return "unknown";
  }
}

// hashes: only these torrents (the ones on the page).
export async function listDelugeTorrents(baseUrl, password, hashes = []) {
  if (!hashes.length) return { ok: true, torrents: {} };
  const list = await delugeAuthedCall(
    baseUrl,
    password,
    "core.get_torrents_status",
    [{ id: hashes }, ["state", "progress"]],
    30,
  );
  if (list.failure) return list.failure;
  if (!list.ok || !list.result || typeof list.result !== "object") {
    return { ok: false, error: "request_failed" };
  }
  const torrents = {};
  for (const [hash, item] of Object.entries(list.result)) {
    const progress = (Number(item?.progress) || 0) / 100;
    let status = delugeStatus(item?.state);
    if (status === "paused" && progress >= 1) status = "completed";
    torrents[hash.toLowerCase()] = { status, progress };
  }
  return { ok: true, torrents };
}

// action: "pause" | "resume" | "remove" (keeps the downloaded files)
export async function delugeTorrentAction(baseUrl, password, hash, action) {
  const [method, params] =
    action === "remove"
      ? ["core.remove_torrent", [hash, false]]
      : [action === "pause" ? "core.pause_torrent" : "core.resume_torrent", [[hash]]];
  const result = await delugeAuthedCall(baseUrl, password, method, params, 40);
  if (result.failure) return result.failure;
  return result.ok ? { ok: true } : { ok: false, error: "request_failed" };
}

// The Label plugin's labels. Deluge answers "Unknown method" when the
// plugin is off.
export async function listDelugeLabels(baseUrl, password) {
  const result = await delugeAuthedCall(baseUrl, password, "label.get_labels", [], 60);
  if (result.failure) return result.failure;
  if (!result.ok) {
    return {
      ok: false,
      error: "label_plugin_off",
      message: "Deluge's Label plugin is off. Turn it on under Preferences → Plugins in Deluge.",
    };
  }
  const labels = Array.isArray(result.result)
    ? result.result.filter((label) => typeof label === "string" && label.trim())
    : [];
  return { ok: true, labels };
}
