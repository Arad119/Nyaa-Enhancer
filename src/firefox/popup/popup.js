import { resolveNyaaSettingsTarget } from "../shared/domains.js";
import { getPreferences, loadStoredPreferences, savePreferences } from "../shared/prefs.js";
import {
  TORRENT_CLIENT_LABELS,
  TORRENT_PROFILES_MAX,
  createTorrentProfileId,
  defaultTorrentProfileName,
  isAutoTorrentProfileName,
  normalizeClientLabelLists,
  normalizeQbtProfileLists,
  normalizeTorrentPasswords,
  normalizeTorrentProfile,
  normalizeTorrentProfiles,
} from "../shared/torrent-profiles.js";
import {
  cloudSyncErrorMessage,
  validateWebdavUrl,
  webdavPermissionPattern,
} from "../shared/webdav.js";

async function applySettingsPageLinks() {
  const links = document.querySelectorAll(".ne-settings-page-link");
  if (!links.length) return;

  const target = await resolveNyaaSettingsTarget();
  links.forEach((link) => {
    link.href = link.dataset.section ? `${target.url}#${link.dataset.section}` : target.url;
  });
}

function isModifiedClick(event) {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

async function openNyaaSettingsPage(event) {
  if (event.defaultPrevented || event.button !== 0 || isModifiedClick(event)) {
    return;
  }

  event.preventDefault();
  const section = event.currentTarget?.dataset?.section;
  const target = await resolveNyaaSettingsTarget();
  const url = section ? `${target.url}#${section}` : target.url;
  if (target.sameTab && target.tabId) {
    await browser.tabs.update(target.tabId, { url });
  } else {
    await browser.tabs.create({ url });
  }
  window.close();
}

document.addEventListener("DOMContentLoaded", function () {
  // Handle main tab switching
  document.querySelectorAll(".nav-button").forEach((button) => {
    button.addEventListener("click", () => {
      // Remove active class from all buttons and content
      document
        .querySelectorAll(".nav-button")
        .forEach((b) => b.classList.remove("active"));
      document
        .querySelectorAll(".tab-content")
        .forEach((c) => c.classList.remove("active"));

      // Add active class to clicked button and corresponding content
      button.classList.add("active");
      document.getElementById(button.dataset.tab).classList.add("active");
    });
  });

  // Accordion functionality
  const accordionHeaders = document.querySelectorAll(".accordion-header");

  accordionHeaders.forEach((header) => {
    header.addEventListener("click", () => {
      const content = header.nextElementSibling;
      const icon = header.querySelector(".accordion-icon");

      // Toggle accordion state
      if (content.style.maxHeight) {
        content.style.maxHeight = null;
        icon.textContent = "+";
      } else {
        content.style.maxHeight = content.scrollHeight + "px";
        icon.textContent = "-";
      }
    });
  });
});

function wireSettingsPageLinks() {
  document.querySelectorAll(".ne-settings-page-link").forEach((link) => {
    link.addEventListener("click", openNyaaSettingsPage);
  });
  applySettingsPageLinks();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", wireSettingsPageLinks);
} else {
  wireSettingsPageLinks();
}

// Initialize popup state from storage
getPreferences(
  {
    ameNZBApiKey: "",
    tmdbApiKey: "",
  },
  (items) => {
    const ameNZBApiKeyInput = document.getElementById("ameNZBApiKey");
    ameNZBApiKeyInput.value = items.ameNZBApiKey || "";

    const tmdbApiKeyInput = document.getElementById("tmdbApiKey");
    if (tmdbApiKeyInput) {
      tmdbApiKeyInput.value = items.tmdbApiKey || "";
    }
  },
);

function notifyContentScriptSetting(setting, value) {
  browser.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    if (!tabs[0]?.id) return;
    browser.tabs.sendMessage(tabs[0].id, {
      type: "settingChanged",
      setting,
      value,
    });
  });
}

const EYE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_SLASH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

// ameNZB eye button — toggle password visibility
document.getElementById("ameNZBApiKeyToggle").addEventListener("click", () => {
  const input = document.getElementById("ameNZBApiKey");
  const btn = document.getElementById("ameNZBApiKeyToggle");
  if (input.type === "password") {
    input.type = "text";
    btn.innerHTML = EYE_SLASH_SVG;
  } else {
    input.type = "password";
    btn.innerHTML = EYE_SVG;
  }
});

// ameNZB Test button — validate the API key
document
  .getElementById("ameNZBApiKeyTest")
  .addEventListener("click", async () => {
    const key = document.getElementById("ameNZBApiKey").value.trim();
    const statusEl = document.getElementById("ameNZBTestStatus");
    const testBtn = document.getElementById("ameNZBApiKeyTest");

    if (!key) {
      statusEl.textContent = "Enter an API key first.";
      statusEl.style.color = "#999";
      return;
    }

    testBtn.disabled = true;
    statusEl.textContent = "Testing…";
    statusEl.style.color = "#999";

    const result = await new Promise((resolve) => {
      browser.runtime.sendMessage(
        {
          type: "fetchUrl",
          url: `https://amenzb.moe/api?t=search&apikey=${encodeURIComponent(key)}`,
        },
        resolve,
      );
    });

    testBtn.disabled = false;

    if (!result?.ok) {
      statusEl.textContent = "✗ Request failed.";
      statusEl.style.color = "#ff4444";
      return;
    }

    try {
      const parser = new DOMParser();
      const xml = parser.parseFromString(result.text, "text/xml");
      // Check for Newznab error element
      const errorEl = xml.querySelector("error");
      if (errorEl) {
        const code = errorEl.getAttribute("code");
        const desc = errorEl.getAttribute("description") || "Unknown error";
        statusEl.textContent = `✗ ${desc}`;
        statusEl.style.color = "#ff4444";
        return;
      }
      // A valid response has a <channel> with Newznab response element
      const channel = xml.querySelector("channel");
      if (channel) {
        // Only count against the quota when the key was accepted
        const todayUTC = new Date().toISOString().slice(0, 10);
        getPreferences(
          { ameNZBRequestCount: 0, ameNZBRequestDate: "" },
          (items) => {
            const count =
              items.ameNZBRequestDate === todayUTC
                ? items.ameNZBRequestCount + 1
                : 1;
            savePreferences({
              ameNZBRequestCount: count,
              ameNZBRequestDate: todayUTC,
            });
          },
        );
        statusEl.textContent = "✓ API key is valid.";
        statusEl.style.color = "#4caf50";
      } else {
        statusEl.textContent = "✗ Unexpected response.";
        statusEl.style.color = "#ff4444";
      }
    } catch {
      statusEl.textContent = "✗ Could not parse response.";
      statusEl.style.color = "#ff4444";
    }
  });

// ameNZB Clear button — wipe the API key from input and storage
document.getElementById("ameNZBApiKeyClear").addEventListener("click", () => {
  const input = document.getElementById("ameNZBApiKey");
  input.value = "";
  input.type = "password";
  document.getElementById("ameNZBApiKeyToggle").innerHTML = EYE_SVG;
  document.getElementById("ameNZBTestStatus").textContent = "";

  savePreferences({
    ameNZBApiKey: "",
    showAmeNZBLinks: false,
    showAmeNZBSection: false,
  });
  browser.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    browser.tabs.sendMessage(tabs[0].id, {
      type: "settingChanged",
      setting: "showAmeNZBLinks",
      value: false,
    });
    browser.tabs.sendMessage(tabs[0].id, {
      type: "settingChanged",
      setting: "showAmeNZBSection",
      value: false,
    });
  });
});

// TMDB API key visibility toggle
document.getElementById("tmdbApiKeyToggle").addEventListener("click", () => {
  const input = document.getElementById("tmdbApiKey");
  const btn = document.getElementById("tmdbApiKeyToggle");
  if (input.type === "password") {
    input.type = "text";
    btn.innerHTML = EYE_SLASH_SVG;
  } else {
    input.type = "password";
    btn.innerHTML = EYE_SVG;
  }
});

// TMDB Test button — validate the API key
document.getElementById("tmdbApiKeyTest").addEventListener("click", async () => {
  const key = document.getElementById("tmdbApiKey").value.trim();
  const statusEl = document.getElementById("tmdbTestStatus");
  const testBtn = document.getElementById("tmdbApiKeyTest");

  if (!key) {
    statusEl.textContent = "Enter an API key first.";
    statusEl.style.color = "#999";
    return;
  }

  testBtn.disabled = true;
  statusEl.textContent = "Testing…";
  statusEl.style.color = "#999";

  const result = await new Promise((resolve) => {
    browser.runtime.sendMessage(
      {
        type: "fetchUrl",
        url: `https://api.themoviedb.org/3/configuration?api_key=${encodeURIComponent(key)}`,
      },
      resolve,
    );
  });

  testBtn.disabled = false;

  if (!result?.ok) {
    statusEl.textContent = "✗ Request failed.";
    statusEl.style.color = "#ff4444";
    return;
  }

  try {
    const json = JSON.parse(result.text);
    if (json.success === false || json.status_code) {
      statusEl.textContent = `✗ ${json.status_message || "Invalid API key."}`;
      statusEl.style.color = "#ff4444";
      return;
    }
    if (json.images || json.change_keys) {
      statusEl.textContent = "✓ API key is valid.";
      statusEl.style.color = "#4caf50";
    } else {
      statusEl.textContent = "✗ Unexpected response.";
      statusEl.style.color = "#ff4444";
    }
  } catch {
    statusEl.textContent = "✗ Could not parse response.";
    statusEl.style.color = "#ff4444";
  }
});

// TMDB Clear button
document.getElementById("tmdbApiKeyClear").addEventListener("click", () => {
  const input = document.getElementById("tmdbApiKey");
  input.value = "";
  input.type = "password";
  document.getElementById("tmdbApiKeyToggle").innerHTML = EYE_SVG;
  document.getElementById("tmdbTestStatus").textContent = "";

  savePreferences({ tmdbApiKey: "" });
  browser.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]?.id) {
      browser.tabs.sendMessage(tabs[0].id, {
        type: "settingChanged",
        setting: "tmdbApiKey",
        value: "",
      });
    }
  });
});

// TMDB API key input — persist key
document.getElementById("tmdbApiKey").addEventListener("input", (e) => {
  const key = e.target.value.trim();
  savePreferences({ tmdbApiKey: key });
  browser.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0]?.id) {
      browser.tabs.sendMessage(tabs[0].id, {
        type: "settingChanged",
        setting: "tmdbApiKey",
        value: key,
      });
    }
  });
});

// ameNZB API key input — persist key and reset toggles when cleared
document.getElementById("ameNZBApiKey").addEventListener("input", (e) => {
  const key = e.target.value.trim();
  if (!key) {
    savePreferences({
      ameNZBApiKey: "",
      showAmeNZBLinks: false,
      showAmeNZBSection: false,
    });
    browser.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      browser.tabs.sendMessage(tabs[0].id, {
        type: "settingChanged",
        setting: "showAmeNZBLinks",
        value: false,
      });
      browser.tabs.sendMessage(tabs[0].id, {
        type: "settingChanged",
        setting: "showAmeNZBSection",
        value: false,
      });
    });
  } else {
    savePreferences({ ameNZBApiKey: key });
    browser.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      browser.tabs.sendMessage(tabs[0].id, {
        type: "settingChanged",
        setting: "ameNZBApiKey",
        value: key,
      });
    });
  }
});

// ── Torrent Client Tab ──────────────────────────────────────────────────────

const CLIENT_LABELS = TORRENT_CLIENT_LABELS;

const tcState = {
  profiles: [],
  passwords: {},
  currentId: "",
};

function tcEl(id) {
  return document.getElementById(id);
}

function currentProfile() {
  return tcState.profiles.find((p) => p.id === tcState.currentId) || null;
}

// Show/hide fields that only apply to some clients
function applyClientUI(client) {
  const usernameWrapper = tcEl("tcUsernameWrapper");
  const csrfDisclaimer = tcEl("tcQbtCsrfDisclaimer");
  if (csrfDisclaimer) {
    csrfDisclaimer.style.display = client === "qbittorrent" ? "block" : "none";
  }
  if (client === "deluge") {
    usernameWrapper.style.display = "none";
    // Remove top margin gap since username is gone
    usernameWrapper.nextElementSibling.style.marginTop = "0";
  } else {
    usernameWrapper.style.display = "";
    usernameWrapper.nextElementSibling.style.marginTop = "6px";
  }
  const settingsLink = tcEl("tcSettingsLink");
  if (settingsLink) {
    settingsLink.dataset.section = client === "qbittorrent" ? "ne-settings-qbt" : `ne-settings-${client}`;
    tcEl("tcSettingsWhat").textContent = client === "qbittorrent" ? "categories and tags" : "labels";
    applySettingsPageLinks();
  }
}

function renderProfileSelect() {
  const select = tcEl("tcProfileSelect");
  select.innerHTML = "";
  tcState.profiles.forEach((profile) => {
    const option = document.createElement("option");
    option.value = profile.id;
    const label = CLIENT_LABELS[profile.client] || profile.client;
    option.textContent = `${profile.name || label}${profile.isDefault ? " ★" : ""} (${label})`;
    select.appendChild(option);
  });
  select.value = tcState.currentId;
}

function loadProfileIntoForm(profile) {
  tcEl("tcProfileName").value = profile.name || "";
  tcEl("tcClientSelect").value = profile.client;
  tcEl("tcIp").value = profile.url || "";
  tcEl("tcUsername").value = profile.username || "";
  tcEl("tcPassword").value = tcState.passwords[profile.id] || "";
  tcEl("tcStatus").textContent = "";
  applyClientUI(profile.client);
}

// Copies the form into the current profile (in memory only). The form only
// holds the connection; send options are edited on the Settings page and
// kept as they are here.
function readFormIntoProfile() {
  const index = tcState.profiles.findIndex((p) => p.id === tcState.currentId);
  if (index === -1) return;
  const client = tcEl("tcClientSelect").value;
  const profile = normalizeTorrentProfile(
    {
      ...tcState.profiles[index],
      name: tcEl("tcProfileName").value,
      client,
      url: tcEl("tcIp").value,
      username: client === "deluge" ? "" : tcEl("tcUsername").value,
    },
    index,
  );
  tcState.profiles[index] = profile;
  tcState.passwords[profile.id] = tcEl("tcPassword").value;
}

function persistProfiles() {
  const saved = tcState.profiles.filter((p) => p.url);
  const ids = new Set(saved.map((p) => p.id));
  const passwords = Object.fromEntries(
    Object.entries(tcState.passwords).filter(([id, pw]) => ids.has(id) && pw),
  );
  return savePreferences({
    torrentClientProfiles: saved,
    torrentClientPasswords: passwords,
  });
}

// Persist every profile (one without a URL is kept only while editing)
function saveTorrentClientSettings() {
  readFormIntoProfile();
  renderProfileSelect();
  return persistProfiles();
}

function newProfile() {
  const index = tcState.profiles.length;
  return normalizeTorrentProfile(
    {
      id: createTorrentProfileId(),
      name: defaultTorrentProfileName("qbittorrent", tcState.profiles),
      client: "qbittorrent",
      isDefault: index === 0,
    },
    index,
  );
}

function switchProfile(id) {
  tcState.currentId = id;
  const profile = currentProfile();
  if (profile) loadProfileIntoForm(profile);
  renderProfileSelect();
}

loadStoredPreferences().then((prefs) => {
  tcState.profiles = normalizeTorrentProfiles(prefs.torrentClientProfiles);
  tcState.passwords = normalizeTorrentPasswords(prefs.torrentClientPasswords);
  if (!tcState.profiles.length) tcState.profiles.push(newProfile());
  switchProfile(tcState.profiles[0].id);
});

tcEl("tcProfileSelect").addEventListener("change", (e) => {
  // Read before saving: saving re-renders the list on the old profile.
  const nextId = e.target.value;
  saveTorrentClientSettings();
  switchProfile(nextId);
});

tcEl("tcProfileAdd").addEventListener("click", () => {
  if (tcState.profiles.length >= TORRENT_PROFILES_MAX) {
    tcEl("tcStatus").textContent = `You can have up to ${TORRENT_PROFILES_MAX} clients.`;
    tcEl("tcStatus").style.color = "#999";
    return;
  }
  saveTorrentClientSettings();
  const profile = newProfile();
  tcState.profiles.push(profile);
  switchProfile(profile.id);
  tcEl("tcProfileName").focus();
});

tcEl("tcProfileDelete").addEventListener("click", () => {
  const profile = currentProfile();
  if (!profile) return;
  const label = profile.name || CLIENT_LABELS[profile.client];
  if (profile.url && !window.confirm(`Delete the client profile "${label}"?`)) return;
  tcState.profiles = tcState.profiles.filter((p) => p.id !== profile.id);
  delete tcState.passwords[profile.id];
  if (!tcState.profiles.length) tcState.profiles.push(newProfile());
  // Saved without reading the form, which still shows the deleted profile.
  persistProfiles();
  forgetProfileLists(profile.id);
  switchProfile(tcState.profiles[0].id);
});

// The deleted profile's remembered categories, tags and labels go with it.
async function forgetProfileLists(id) {
  const prefs = await loadStoredPreferences();
  const qbtProfileLists = normalizeQbtProfileLists(prefs.qbtProfileLists);
  const clientLabelLists = normalizeClientLabelLists(prefs.clientLabelLists);
  if (!(id in qbtProfileLists) && !(id in clientLabelLists)) return;
  delete qbtProfileLists[id];
  delete clientLabelLists[id];
  await savePreferences({ qbtProfileLists, clientLabelLists });
}

// Client dropdown change — adjust the fields that depend on it
tcEl("tcClientSelect").addEventListener("change", (e) => {
  applyClientUI(e.target.value);
  // A name that was filled in for the old client follows the new one.
  const nameInput = tcEl("tcProfileName");
  if (isAutoTorrentProfileName(nameInput.value)) {
    nameInput.value = defaultTorrentProfileName(e.target.value, tcState.profiles, tcState.currentId);
  }
  tcEl("tcStatus").textContent = "";
});

// Password show/hide toggle
tcEl("tcPasswordToggle").addEventListener("click", () => {
  const input = tcEl("tcPassword");
  const btn = tcEl("tcPasswordToggle");
  if (input.type === "password") {
    input.type = "text";
    btn.innerHTML = EYE_SLASH_SVG;
  } else {
    input.type = "password";
    btn.innerHTML = EYE_SVG;
  }
});

// Save button
tcEl("tcSaveBtn").addEventListener("click", () => {
  const statusEl = tcEl("tcStatus");
  if (!tcEl("tcIp").value.trim()) {
    statusEl.textContent = "Enter a Torrent Client URL first.";
    statusEl.style.color = "#999";
    return;
  }
  saveTorrentClientSettings();
  statusEl.textContent = "✓ Saved";
  statusEl.style.color = "#4caf50";
  setTimeout(() => {
    statusEl.textContent = "";
  }, 2000);
});

// Firefox cannot include a port in match patterns (unlike Chrome's `${origin}/*`).
// Hostname-only patterns still cover every port on that host (e.g. :8114).
function torrentOriginsForUrl(url) {
  const u = new URL(url.trim());
  return [`${u.protocol}//${u.hostname}/*`];
}

function showTorrentTestResult(result, client, statusEl) {
  if (!result) {
    statusEl.textContent = "✗ No response from background";
    statusEl.style.color = "#ff4444";
    return;
  }
  if (result.ok) {
    const label = CLIENT_LABELS[client] || client;
    statusEl.textContent = result.version
      ? `✓ Connected! (${label} ${result.version})`
      : `✓ Connected! (${label})`;
    statusEl.style.color = "#4caf50";
    saveTorrentClientSettings();
    return;
  }
  switch (result.error) {
    case "auth_failed":
      statusEl.textContent = "✗ Authentication failed - wrong credentials";
      break;
    case "auth_required":
      statusEl.textContent = "✗ Server requires authentication";
      break;
    case "permission_denied":
      statusEl.textContent =
        "✗ Missing network permission. Click Test Connection and allow access.";
      break;
    case "wrong_client": {
      const detected =
        CLIENT_LABELS[result.detectedClient] || result.detectedClient;
      const selected = CLIENT_LABELS[client] || client;
      statusEl.textContent = `✗ This URL is ${detected}, not ${selected}. Change the client dropdown.`;
      break;
    }
    default:
      statusEl.textContent = result.message
        ? `✗ Connection failed: ${result.message}`
        : "✗ Connection failed. Check the URL";
  }
  statusEl.style.color = "#ff4444";
}

function runTorrentConnectionTest(
  client,
  url,
  username,
  password,
  statusEl,
  testBtn,
) {
  testBtn.disabled = true;
  statusEl.textContent = "Testing...";
  statusEl.style.color = "#999";
  browser.runtime
    .sendMessage({ type: "testConnection", client, url, username, password })
    .catch((err) => ({ ok: false, error: "connection_failed", message: err?.message }))
    .then((result) => {
      testBtn.disabled = false;
      showTorrentTestResult(result, client, statusEl);
    });
}

// Test Connection button — permissions.request must run in the same click turn as the
// user gesture (no await before it), or Firefox will not show the prompt.
document.getElementById("tcTestBtn").addEventListener("click", () => {
  const client = document.getElementById("tcClientSelect").value;
  const url = document.getElementById("tcIp").value.trim();
  const username = document.getElementById("tcUsername").value.trim();
  const password = document.getElementById("tcPassword").value;
  const statusEl = document.getElementById("tcStatus");
  const testBtn = document.getElementById("tcTestBtn");

  if (!url) {
    statusEl.textContent = "Enter a Torrent Client URL first.";
    statusEl.style.color = "#999";
    return;
  }

  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    statusEl.textContent = "✗ URL must start with http:// or https://";
    statusEl.style.color = "#ff4444";
    return;
  }

  try {
    new URL(url);
  } catch {
    statusEl.textContent = "✗ Invalid URL";
    statusEl.style.color = "#ff4444";
    return;
  }

  // Save settings before requesting permissions — Firefox closes the popup during
  // the permission prompt, so values must be persisted to survive the round-trip.
  saveTorrentClientSettings();

  const origins = torrentOriginsForUrl(url);
  statusEl.textContent = `Requesting access for ${new URL(url).origin}... Close the popup (if it doesnt automatically close) and accept the permission request.`;
  statusEl.style.color = "#999";

  browser.permissions.request({ origins }).then((granted) => {
    if (!granted) {
      statusEl.textContent = "✗ Host permission denied";
      statusEl.style.color = "#ff4444";
      return;
    }
    runTorrentConnectionTest(
      client,
      url,
      username,
      password,
      statusEl,
      testBtn,
    );
  });
});

// ── End Torrent Client Tab ───────────────────────────────────────────────────

// ── Cloud Sync (WebDAV) ─────────────────────────────────────────────────────

// The folder address is set on the Settings page; kept here so Connect can
// request the host permission without awaiting anything first.
let cloudSyncUrl = "";

function setWebdavStatus(text, color = "#999") {
  const statusEl = document.getElementById("webdavStatus");
  statusEl.textContent = text;
  statusEl.style.color = color;
}

function renderCloudSyncAddress() {
  const el = document.getElementById("cloudSyncAddress");
  const result = validateWebdavUrl(cloudSyncUrl);
  if (result.ok) {
    el.textContent = result.url;
    el.title = result.url;
    el.classList.remove("is-missing");
  } else {
    el.textContent = result.empty
      ? "Not set yet — add it on the Settings page"
      : "Invalid — fix it on the Settings page";
    el.title = "";
    el.classList.add("is-missing");
  }
}

function saveWebdavLogin() {
  return savePreferences({
    webdavUsername: document.getElementById("webdavUsername").value.trim(),
    webdavPassword: document.getElementById("webdavPassword").value,
  });
}

function formatCloudTime(ms) {
  return ms ? new Date(ms).toLocaleString() : "";
}

getPreferences({ cloudSyncUrl: "", webdavUsername: "", webdavPassword: "" }, (items) => {
  cloudSyncUrl = items.cloudSyncUrl || "";
  document.getElementById("webdavUsername").value = items.webdavUsername || "";
  document.getElementById("webdavPassword").value = items.webdavPassword || "";
  renderCloudSyncAddress();
});

browser.storage.onChanged.addListener((changes) => {
  if (changes.cloudSyncUrl) {
    cloudSyncUrl = changes.cloudSyncUrl.newValue || "";
    renderCloudSyncAddress();
  }
});

// Saved when a field loses focus (not on every keystroke: each save makes
// the background re-check the connection).
["webdavUsername", "webdavPassword"].forEach((id) => {
  document.getElementById(id).addEventListener("change", saveWebdavLogin);
});

document.getElementById("webdavPasswordToggle").addEventListener("click", () => {
  const input = document.getElementById("webdavPassword");
  const btn = document.getElementById("webdavPasswordToggle");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  btn.innerHTML = show ? EYE_SLASH_SVG : EYE_SVG;
});

function showCloudSyncTestResult(result) {
  if (!result) {
    setWebdavStatus("✗ No response from the extension.", "#ff4444");
    return;
  }
  if (!result.ok) {
    setWebdavStatus(`✗ ${result.message || cloudSyncErrorMessage(result.code)}`, "#ff4444");
    return;
  }
  const found = result.remote?.updatedAt
    ? ` Found a cloud copy from ${formatCloudTime(result.remote.updatedAt)}.`
    : "";
  setWebdavStatus(
    `✓ Connected.${found} Turn on Cloud Sync on the Settings page if it isn't on yet.`,
    "#4caf50",
  );
}

// permissions.request must run in the same click turn as the user gesture
// (no await before it), or the browser will not show the prompt.
document.getElementById("webdavConnect").addEventListener("click", () => {
  const username = document.getElementById("webdavUsername").value.trim();
  const password = document.getElementById("webdavPassword").value;
  const address = validateWebdavUrl(cloudSyncUrl);

  if (!address.ok) {
    setWebdavStatus(
      address.empty
        ? "Add your WebDAV folder address on the Settings page first (Cloud Sync)."
        : `✗ ${address.message}`,
      address.empty ? "#999" : "#ff4444",
    );
    return;
  }
  if (!username || !password) {
    setWebdavStatus("Enter your WebDAV username and password first.");
    return;
  }

  // Saved first: the browser may close the popup while the permission prompt shows.
  saveWebdavLogin();
  setWebdavStatus(
    `Requesting access to ${new URL(address.url).hostname}… If the popup closes, accept the prompt and press Connect again.`,
  );

  browser.permissions
    .request({ origins: [webdavPermissionPattern(address.url)] })
    .then((granted) => {
      if (!granted) {
        setWebdavStatus("✗ Permission to reach the server was denied.", "#ff4444");
        return;
      }
      const button = document.getElementById("webdavConnect");
      button.disabled = true;
      setWebdavStatus("Checking the connection…");
      browser.runtime
        .sendMessage({ type: "cloudSyncTest", url: address.url, username, password })
        .then(showCloudSyncTestResult, () => showCloudSyncTestResult(null))
        .finally(() => {
          button.disabled = false;
        });
    })
    .catch((err) => {
      setWebdavStatus(`✗ ${err?.message || "Couldn't request permission."}`, "#ff4444");
    });
});

document.getElementById("webdavClear").addEventListener("click", () => {
  document.getElementById("webdavUsername").value = "";
  const password = document.getElementById("webdavPassword");
  password.value = "";
  password.type = "password";
  document.getElementById("webdavPasswordToggle").innerHTML = EYE_SVG;
  savePreferences({ webdavUsername: "", webdavPassword: "" });
  setWebdavStatus("Login removed from this device.");
});

// ── End Cloud Sync ──────────────────────────────────────────────────────────

// Get version from manifest.json and update the version number in popup
fetch(browser.runtime.getURL("manifest.json"))
  .then((response) => response.json())
  .then((manifest) => {
    document.querySelector(".version-number").textContent = manifest.version;
  });

