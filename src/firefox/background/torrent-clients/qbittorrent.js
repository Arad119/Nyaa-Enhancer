import {
  chunkList,
  detectClientFromBody,
  extractInfohash,
  forgetSession,
  getSession,
  isValidQbtVersion,
  probeAlternateClients,
  rememberSession,
  sessionKey,
  shareSessionCheck,
  wrongClientResult,
} from "./detect.js";

export async function probeQbtVersion(baseUrl) {
  try {
    const resp = await fetch(`${baseUrl}/api/v2/app/version`, {
      credentials: "include",
    });
    const body = (await resp.text()).trim();
    return resp.ok && isValidQbtVersion(body) ? "qbittorrent" : null;
  } catch {
    return null;
  }
}

export async function qbtLogin(baseUrl, username, password) {
  const resp = await fetch(`${baseUrl}/api/v2/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`,
    credentials: "include",
  });
  return (await resp.text()).trim(); // "Ok." or "Fails."
}

export async function testQbt(baseUrl, username, password) {
  if (username && password) {
    if ((await qbtLogin(baseUrl, username, password)) === "Fails.") {
      return { ok: false, error: "auth_failed" };
    }
  }
  const resp = await fetch(`${baseUrl}/api/v2/app/version`, {
    credentials: "include",
  });
  const body = (await resp.text()).trim();
  if (resp.ok) {
    if (isValidQbtVersion(body)) {
      let downloadDir = "";
      try {
        const parsed = new URL(baseUrl);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          const pathUrl = new URL(
            `${parsed.pathname.replace(/\/+$/, "")}/api/v2/app/defaultSavePath`,
            parsed.origin,
          );
          const pathResp = await fetch(pathUrl, { credentials: "include" });
          if (pathResp.ok) {
            const raw = (await pathResp.text()).trim();
            if (raw && !raw.startsWith("<")) downloadDir = raw;
          }
        }
      } catch {
        /* default save path is optional */
      }
      return { ok: true, version: body, downloadDir };
    }
    const detected = detectClientFromBody(
      body,
      resp.headers.get("content-type"),
    );
    if (detected) return wrongClientResult(detected);
    const probed = await probeAlternateClients(baseUrl, "qbittorrent");
    if (probed) return wrongClientResult(probed);
    return { ok: false, error: "connection_failed" };
  }
  if (resp.status === 403) return { ok: false, error: "auth_required" };
  const probed = await probeAlternateClients(baseUrl, "qbittorrent");
  if (probed) return wrongClientResult(probed);
  return { ok: false, error: "connection_failed" };
}

// Tests and logs in once per minute instead of before every request.
async function ensureQbtSession(baseUrl, username, password) {
  const key = sessionKey("qbittorrent", baseUrl, username);
  if (getSession(key)) return { ok: true, key, cached: true };
  return shareSessionCheck(key, password, async () => {
    const check = await testQbt(baseUrl, username, password);
    if (!check.ok) return check;
    rememberSession(key);
    return { ok: true, key, cached: false };
  });
}

// options: { magnetUrl, torrentFile: { data, name }, category, tags, savePath,
// paused, sequential, firstLastPiece, rename }
export async function sendQbt(baseUrl, username, password, options = {}) {
  const session = await ensureQbtSession(baseUrl, username, password);
  if (!session.ok) return session;
  const result = await addQbtTorrent(baseUrl, options);
  if (result.error === "auth_required" && session.cached) {
    forgetSession(session.key);
    return sendQbt(baseUrl, username, password, options);
  }
  return result;
}

async function addQbtTorrent(baseUrl, options) {
  const infohash = extractInfohash(options.magnetUrl || "");
  if (infohash) {
    const chk = await fetch(
      `${baseUrl}/api/v2/torrents/info?hashes=${infohash}`,
      { credentials: "include" },
    );
    if (chk.status === 403) return { ok: false, error: "auth_required" };
    if (chk.ok) {
      const list = await chk.json();
      if (Array.isArray(list) && list.length > 0)
        return { ok: false, error: "already_exists" };
    }
  }
  const form = new FormData();
  if (options.torrentFile?.data) {
    form.append(
      "torrents",
      new Blob([options.torrentFile.data], { type: "application/x-bittorrent" }),
      options.torrentFile.name || "torrent.torrent",
    );
  } else {
    form.append("urls", options.magnetUrl);
  }
  if (options.category?.trim()) form.append("category", options.category.trim());
  const tagStr = (Array.isArray(options.tags) ? options.tags : [])
    .filter((t) => t && t.trim())
    .join(",");
  if (tagStr) form.append("tags", tagStr);
  if (options.savePath?.trim()) form.append("savepath", options.savePath.trim());
  if (options.paused) {
    // qBittorrent 5 renamed "paused" to "stopped"; older versions ignore it.
    form.append("paused", "true");
    form.append("stopped", "true");
  }
  if (options.sequential) form.append("sequentialDownload", "true");
  if (options.firstLastPiece) form.append("firstLastPiecePrio", "true");
  if (options.rename?.trim()) form.append("rename", options.rename.trim());
  const resp = await fetch(`${baseUrl}/api/v2/torrents/add`, {
    method: "POST",
    body: form,
    credentials: "include",
  });
  if (resp.ok) {
    const text = (await resp.text()).trim();
    if (/^fails\.?$/i.test(text)) return { ok: false, error: "request_failed" };
    return { ok: true };
  }
  if (resp.status === 403) return { ok: false, error: "auth_required" };
  if (resp.status === 415) return { ok: false, error: "invalid_torrent" };
  return { ok: false, error: "request_failed" };
}

function qbtStatus(state) {
  switch (state) {
    case "downloading":
    case "forcedDL":
    case "stalledDL":
      return "downloading";
    case "metaDL":
    case "forcedMetaDL":
      return "metadata";
    case "uploading":
    case "forcedUP":
    case "stalledUP":
      return "seeding";
    case "pausedDL":
    case "stoppedDL":
      return "paused";
    case "pausedUP":
    case "stoppedUP":
      return "completed";
    case "queuedDL":
    case "queuedUP":
      return "queued";
    case "checkingDL":
    case "checkingUP":
    case "checkingResumeData":
    case "allocating":
    case "moving":
      return "checking";
    case "error":
    case "missingFiles":
      return "error";
    default:
      return "unknown";
  }
}

// hashes: only these torrents (the ones on the page).
export async function listQbtTorrents(baseUrl, username, password, hashes = [], retried = false) {
  const session = await ensureQbtSession(baseUrl, username, password);
  if (!session.ok) return session;
  const torrents = {};
  for (const chunk of chunkList(hashes, 100)) {
    const resp = await fetch(
      `${baseUrl}/api/v2/torrents/info?hashes=${chunk.join("|")}`,
      { credentials: "include" },
    );
    if (resp.status === 403) {
      forgetSession(session.key);
      if (session.cached && !retried) {
        return listQbtTorrents(baseUrl, username, password, hashes, true);
      }
      return { ok: false, error: "auth_required" };
    }
    if (!resp.ok) return { ok: false, error: "request_failed" };
    const list = await resp.json();
    if (!Array.isArray(list)) return { ok: false, error: "request_failed" };
    for (const item of list) {
      const status = { status: qbtStatus(item.state), progress: Number(item.progress) || 0 };
      for (const hash of [item.hash, item.infohash_v1]) {
        if (typeof hash === "string" && hash) torrents[hash.toLowerCase()] = status;
      }
    }
  }
  return { ok: true, torrents };
}

async function qbtPost(baseUrl, path, params) {
  return fetch(`${baseUrl}/api/v2/torrents/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
    credentials: "include",
  });
}

// action: "pause" | "resume" | "remove" (keeps the downloaded files)
export async function qbtTorrentAction(baseUrl, username, password, hash, action, retried = false) {
  const session = await ensureQbtSession(baseUrl, username, password);
  if (!session.ok) return session;
  let resp;
  if (action === "remove") {
    resp = await qbtPost(baseUrl, "delete", { hashes: hash, deleteFiles: "false" });
  } else {
    // qBittorrent 5 renamed pause/resume to stop/start.
    const [current, legacy] = action === "pause" ? ["stop", "pause"] : ["start", "resume"];
    resp = await qbtPost(baseUrl, current, { hashes: hash });
    if (resp.status === 404) resp = await qbtPost(baseUrl, legacy, { hashes: hash });
  }
  if (resp.status === 403) {
    forgetSession(session.key);
    if (session.cached && !retried) {
      return qbtTorrentAction(baseUrl, username, password, hash, action, true);
    }
    return { ok: false, error: "auth_required" };
  }
  return resp.ok ? { ok: true } : { ok: false, error: "request_failed" };
}

export async function fetchQbtCategoriesAndTags(baseUrl, username, password) {
  const check = await testQbt(baseUrl, username, password);
  if (!check.ok) return check;
  if (username && password) {
    if ((await qbtLogin(baseUrl, username, password)) === "Fails.") {
      return { ok: false, error: "auth_failed" };
    }
  }
  try {
    const [catResp, tagsResp] = await Promise.all([
      fetch(`${baseUrl}/api/v2/torrents/categories`, {
        credentials: "include",
      }),
      fetch(`${baseUrl}/api/v2/torrents/tags`, { credentials: "include" }),
    ]);
    let categories = [];
    if (catResp.ok) {
      const catJson = await catResp.json();
      if (catJson && typeof catJson === "object") {
        categories = Object.keys(catJson).filter((k) => k && k.trim());
      }
    }
    let tags = [];
    if (tagsResp.ok) {
      const tagsText = await tagsResp.text();
      try {
        const parsed = JSON.parse(tagsText);
        if (Array.isArray(parsed)) {
          tags = parsed.filter((t) => typeof t === "string" && t.trim());
        }
      } catch (_) {
        // Some versions might return newline-separated list
        tags = tagsText
          .split(/[\n,]+/)
          .map((t) => t.trim())
          .filter((t) => t);
      }
    }
    return { ok: true, categories, tags };
  } catch (err) {
    return {
      ok: false,
      error: "request_failed",
      message: err.message,
    };
  }
}
