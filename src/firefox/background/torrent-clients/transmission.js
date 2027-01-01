import {
  detectClientFromBody,
  detectClientFromHtml,
  detectClientFromJson,
  extractInfohash,
  forgetSession,
  getSession,
  looksLikeHtml,
  probeAlternateClients,
  rememberSession,
  sessionKey,
  shareSessionCheck,
  wrongClientResult,
} from "./detect.js";

export async function probeTransmissionRpc(baseUrl) {
  try {
    const resp = await fetch(`${baseUrl}/transmission/rpc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ method: "session-get", arguments: {} }),
      credentials: "include",
    });
    if (resp.headers.get("X-Transmission-Session-Id")) return "transmission";
    const body = await resp.text();
    if (/x-transmission-session-id/i.test(body)) return "transmission";
    try {
      if (typeof JSON.parse(body).result === "string") return "transmission";
    } catch {
      /* ignore */
    }
    return detectClientFromHtml(body) === "transmission"
      ? "transmission"
      : null;
  } catch {
    return null;
  }
}

// Sent when either a username or a password is set. Encoded as UTF-8 so
// non-ASCII credentials work (btoa alone only takes Latin-1).
function transmissionAuthHeader(username, password) {
  if (!username && !password) return null;
  const bytes = new TextEncoder().encode(`${username || ""}:${password || ""}`);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return "Basic " + btoa(binary);
}

// The session id normally comes in the 409 answer's header. Some builds
// (routers, proxies) answer 200 straight away and give it in the JSON, or
// not at all; the 409 page also repeats it in its body.
function extractSessionId(resp, body, data) {
  const fromHeader = resp.headers.get("X-Transmission-Session-Id");
  if (fromHeader) return fromHeader;
  const fromJson = data?.arguments?.["session-id"];
  if (typeof fromJson === "string" && fromJson) return fromJson;
  const match = body.match(/X-Transmission-Session-Id:\s*([^\s<]+)/i);
  return match ? match[1] : null;
}

async function transmissionGetSessionId(baseUrl, authHeader) {
  const headers = { "Content-Type": "application/json" };
  if (authHeader) headers["Authorization"] = authHeader;

  const resp = await fetch(`${baseUrl}/transmission/rpc`, {
    method: "POST",
    headers,
    body: JSON.stringify({ method: "session-get", arguments: {} }),
    credentials: "include",
  });
  const body = await resp.text();
  let data = null;
  try {
    data = JSON.parse(body);
  } catch {
    /* 409 page or not Transmission */
  }
  const sessionId = extractSessionId(resp, body, data);
  const detectedClient =
    !sessionId && !data && looksLikeHtml(body) ? detectClientFromHtml(body) : null;
  return { ok: resp.ok, status: resp.status, sessionId, data, detectedClient };
}

// sessionId may be null for servers that don't use one.
async function transmissionRequest(baseUrl, sessionId, authHeader, body) {
  const headers = { "Content-Type": "application/json" };
  if (sessionId) headers["X-Transmission-Session-Id"] = sessionId;
  if (authHeader) headers["Authorization"] = authHeader;
  return fetch(`${baseUrl}/transmission/rpc`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    credentials: "include",
  });
}

// A JSON answer with a non-success result is still Transmission; only another
// client's answer counts as the wrong client.
function transmissionJsonFailure(data) {
  const detected = detectClientFromJson(data);
  if (detected && detected !== "transmission") return wrongClientResult(detected);
  return { ok: false, error: "connection_failed" };
}

// Checks the connection and returns the session id to use (null when the
// server doesn't ask for one).
async function connectTransmission(baseUrl, username, password) {
  const auth = transmissionAuthHeader(username, password);
  const first = await transmissionGetSessionId(baseUrl, auth);
  if (first.status === 401) return { ok: false, error: "auth_failed" };
  // Answered straight away, without the 409 handshake.
  if (first.ok && first.data?.result === "success") {
    return {
      ok: true,
      version: first.data.arguments?.version,
      sessionId: first.sessionId,
      downloadDir: first.data.arguments?.["download-dir"] || "",
    };
  }
  if (first.detectedClient) return wrongClientResult(first.detectedClient);
  if (!first.sessionId) {
    if (first.data) return transmissionJsonFailure(first.data);
    const probed = await probeAlternateClients(baseUrl, "transmission");
    if (probed) return wrongClientResult(probed);
    return { ok: false, error: "connection_failed" };
  }

  const resp = await transmissionRequest(baseUrl, first.sessionId, auth, {
    method: "session-get",
    arguments: {},
  });
  if (resp.status === 401) return { ok: false, error: "auth_failed" };
  if (!resp.ok) return { ok: false, error: "connection_failed" };
  const text = await resp.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    const detected = detectClientFromBody(text, resp.headers.get("content-type"));
    if (detected && detected !== "transmission") return wrongClientResult(detected);
    return { ok: false, error: "connection_failed" };
  }
  if (data.result === "success") {
    return {
      ok: true,
      version: data.arguments?.version,
      sessionId: first.sessionId,
      downloadDir: data.arguments?.["download-dir"] || "",
    };
  }
  return transmissionJsonFailure(data);
}

export async function testTransmission(baseUrl, username, password) {
  const result = await connectTransmission(baseUrl, username, password);
  return result.ok
    ? { ok: true, version: result.version, downloadDir: result.downloadDir || "" }
    : result;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

// Keeps the RPC session id for a minute, so a batch of sends tests the
// connection once. A 409 means the id expired: take the new one and retry.
async function transmissionRpc(baseUrl, username, password, body) {
  const auth = transmissionAuthHeader(username, password);
  const key = sessionKey("transmission", baseUrl, username);
  let session = getSession(key);
  if (!session) {
    const check = await shareSessionCheck(key, password, () =>
      connectTransmission(baseUrl, username, password),
    );
    if (!check.ok) return { error: check };
    rememberSession(key, { sessionId: check.sessionId || null });
    session = getSession(key);
  }
  let resp = await transmissionRequest(baseUrl, session.sessionId, auth, body);
  if (resp.status === 409) {
    const sessionId = extractSessionId(resp, await resp.text(), null);
    if (sessionId) {
      rememberSession(key, { sessionId });
      resp = await transmissionRequest(baseUrl, sessionId, auth, body);
    }
  }
  if (resp.status === 401) {
    forgetSession(key);
    return { error: { ok: false, error: "auth_failed" } };
  }
  if (!resp.ok) return { error: { ok: false, error: "request_failed" } };
  try {
    return { data: await resp.json() };
  } catch {
    return { error: { ok: false, error: "request_failed" } };
  }
}

// options: { magnetUrl, torrentFile: { data }, savePath, paused, labels }
export async function sendTransmission(baseUrl, username, password, options = {}) {
  const magnetUrl = options.magnetUrl || "";
  const infohash = extractInfohash(magnetUrl);
  if (infohash) {
    const chk = await transmissionRpc(baseUrl, username, password, {
      method: "torrent-get",
      arguments: { fields: ["hashString"], ids: [infohash] },
    });
    if (chk.error) return chk.error;
    if (chk.data.arguments?.torrents?.length > 0) {
      return { ok: false, error: "already_exists" };
    }
  }

  const args = options.torrentFile?.data
    ? { metainfo: arrayBufferToBase64(options.torrentFile.data) }
    : { filename: magnetUrl };
  if (options.savePath?.trim()) args["download-dir"] = options.savePath.trim();
  if (options.paused) args.paused = true;
  // Labels need Transmission 4 (RPC 17); older versions ignore the field.
  if (Array.isArray(options.labels) && options.labels.length) {
    args.labels = options.labels;
  }

  const added = await transmissionRpc(baseUrl, username, password, {
    method: "torrent-add",
    arguments: args,
  });
  if (added.error) return added.error;
  if (added.data.result !== "success") return { ok: false, error: "request_failed" };
  if (added.data.arguments?.["torrent-duplicate"]) {
    return { ok: false, error: "already_exists" };
  }
  return { ok: true };
}

const TRANSMISSION_STATUS = [
  "paused", // 0 stopped
  "checking", // 1 queued to verify
  "checking", // 2 verifying
  "queued", // 3 queued to download
  "downloading", // 4 downloading
  "queued", // 5 queued to seed
  "seeding", // 6 seeding
];

// hashes: only these torrents (the ones on the page).
export async function listTransmissionTorrents(baseUrl, username, password, hashes = []) {
  if (!hashes.length) return { ok: true, torrents: {} };
  const result = await transmissionRpc(baseUrl, username, password, {
    method: "torrent-get",
    arguments: {
      ids: hashes,
      fields: ["hashString", "status", "percentDone", "error", "metadataPercentComplete"],
    },
  });
  if (result.error) return result.error;
  const torrents = {};
  for (const item of result.data.arguments?.torrents || []) {
    if (typeof item.hashString !== "string") continue;
    const progress = Number(item.percentDone) || 0;
    let state = TRANSMISSION_STATUS[item.status] || "unknown";
    if (item.error) state = "error";
    else if (state === "paused" && progress >= 1) state = "completed";
    else if (state === "downloading" && item.metadataPercentComplete < 1) state = "metadata";
    torrents[item.hashString.toLowerCase()] = { status: state, progress };
  }
  return { ok: true, torrents };
}

const TRANSMISSION_ACTIONS = {
  pause: "torrent-stop",
  resume: "torrent-start",
  remove: "torrent-remove",
};

// action: "pause" | "resume" | "remove" (keeps the downloaded files)
export async function transmissionTorrentAction(baseUrl, username, password, hash, action) {
  const args = { ids: [hash] };
  if (action === "remove") args["delete-local-data"] = false;
  const result = await transmissionRpc(baseUrl, username, password, {
    method: TRANSMISSION_ACTIONS[action],
    arguments: args,
  });
  if (result.error) return result.error;
  return result.data.result === "success" ? { ok: true } : { ok: false, error: "request_failed" };
}

// Every label used on the client's torrents. Labels need Transmission 4
// (RPC 17); older versions answer without them.
export async function listTransmissionLabels(baseUrl, username, password) {
  const session = await transmissionRpc(baseUrl, username, password, {
    method: "session-get",
    arguments: { fields: ["rpc-version"] },
  });
  if (session.error) return session.error;
  const rpcVersion = Number(session.data.arguments?.["rpc-version"]) || 0;
  if (rpcVersion && rpcVersion < 17) {
    return {
      ok: false,
      error: "labels_unsupported",
      message: "Labels need Transmission 4 or newer.",
    };
  }
  const result = await transmissionRpc(baseUrl, username, password, {
    method: "torrent-get",
    arguments: { fields: ["labels"] },
  });
  if (result.error) return result.error;
  const labels = new Set();
  for (const item of result.data.arguments?.torrents || []) {
    for (const label of Array.isArray(item.labels) ? item.labels : []) {
      if (typeof label === "string" && label.trim()) labels.add(label.trim());
    }
  }
  return { ok: true, labels: [...labels] };
}
