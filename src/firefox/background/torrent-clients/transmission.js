import {
  detectClientFromBody,
  detectClientFromHtml,
  detectClientFromJson,
  extractInfohash,
  looksLikeHtml,
  probeAlternateClients,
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

function transmissionAuthHeader(username, password) {
  if (!username && !password) return null;
  const bytes = new TextEncoder().encode(
    `${username || ""}:${password || ""}`,
  );
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return "Basic " + btoa(bin);
}

function extractSessionId(resp, body, data) {
  const fromHeader = resp.headers.get("X-Transmission-Session-Id");
  if (fromHeader) return fromHeader;
  const fromJson = data?.arguments?.["session-id"];
  if (typeof fromJson === "string" && fromJson) return fromJson;
  const m = body.match(/X-Transmission-Session-Id:\s*([^\s<]+)/i);
  return m ? m[1] : null;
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

  // Session ID comes in the response header (409), JSON response (200), or HTML body
  const body = await resp.text();
  let data = null;
  try {
    data = JSON.parse(body);
  } catch {
    /* ignore */
  }
  const sessionId = extractSessionId(resp, body, data);
  const detectedClient =
    !sessionId && !data && looksLikeHtml(body)
      ? detectClientFromHtml(body)
      : null;
  return {
    ok: resp.ok,
    status: resp.status,
    sessionId,
    data,
    detectedClient,
  };
}

async function transmissionRequest(baseUrl, sessionRef, authHeader, body) {
  const doFetch = () => {
    const headers = { "Content-Type": "application/json" };
    if (sessionRef.id) headers["X-Transmission-Session-Id"] = sessionRef.id;
    if (authHeader) headers["Authorization"] = authHeader;
    return fetch(`${baseUrl}/transmission/rpc`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      credentials: "include",
    });
  };

  let resp = await doFetch();
  if (resp.status === 409) {
    const bodyText = await resp.text();
    const nextId = extractSessionId(resp, bodyText, null);
    if (nextId && nextId !== sessionRef.id) {
      sessionRef.id = nextId;
      resp = await doFetch();
    }
  }
  return resp;
}

async function connectTransmission(baseUrl, username, password) {
  const auth = transmissionAuthHeader(username, password);
  const { ok, status, sessionId, data, detectedClient } =
    await transmissionGetSessionId(baseUrl, auth);
  if (status === 401) return { ok: false, error: "auth_failed" };
  if (ok && data?.result === "success") {
    return { ok: true, version: data.arguments?.version, sessionId };
  }
  if (detectedClient) return wrongClientResult(detectedClient);
  if (!sessionId) {
    if (data) {
      const detected = detectClientFromJson(data);
      if (detected) return wrongClientResult(detected);
    }
    const probed = await probeAlternateClients(baseUrl, "transmission");
    if (probed) return wrongClientResult(probed);
    return { ok: false, error: "connection_failed" };
  }

  const sessionRef = { id: sessionId };
  const resp = await transmissionRequest(baseUrl, sessionRef, auth, {
    method: "session-get",
    arguments: {},
  });
  if (resp.status === 401) return { ok: false, error: "auth_failed" };
  if (!resp.ok) return { ok: false, error: "connection_failed" };
  const text = await resp.text();
  let respData;
  try {
    respData = JSON.parse(text);
  } catch {
    const detected = detectClientFromBody(
      text,
      resp.headers.get("content-type"),
    );
    if (detected) return wrongClientResult(detected);
    return { ok: false, error: "connection_failed" };
  }
  if (respData.result === "success") {
    return {
      ok: true,
      version: respData.arguments?.version,
      sessionId: sessionRef.id || respData.arguments?.["session-id"] || null,
    };
  }
  const detected = detectClientFromJson(respData);
  if (detected) return wrongClientResult(detected);
  return { ok: false, error: "connection_failed" };
}

export async function testTransmission(baseUrl, username, password) {
  const result = await connectTransmission(baseUrl, username, password);
  if (!result.ok) return result;
  return { ok: true, version: result.version };
}

export async function sendTransmission(baseUrl, username, password, magnetUrl) {
  const check = await connectTransmission(baseUrl, username, password);
  if (!check.ok) return check;
  const auth = transmissionAuthHeader(username, password);
  const sessionRef = { id: check.sessionId || null };

  const infohash = extractInfohash(magnetUrl);
  if (infohash) {
    const chk = await transmissionRequest(baseUrl, sessionRef, auth, {
      method: "torrent-get",
      arguments: { fields: ["hashString"], ids: [infohash] },
    });
    if (chk.ok) {
      const data = await chk.json();
      if (data.arguments?.torrents?.length > 0)
        return { ok: false, error: "already_exists" };
    }
  }

  const resp = await transmissionRequest(baseUrl, sessionRef, auth, {
    method: "torrent-add",
    arguments: { filename: magnetUrl },
  });
  if (resp.status === 401) return { ok: false, error: "auth_failed" };
  if (!resp.ok) return { ok: false, error: "request_failed" };
  const data = await resp.json();
  if (data.result === "success") return { ok: true };
  return { ok: false, error: "request_failed" };
}
