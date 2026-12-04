import {
  loadStoredPreferences,
  normalizeSavePathList,
  normalizeSendSavePathProfiles,
  savePreferences,
} from "../../../shared/prefs.js";
import {
  TORRENT_CLIENT_LABELS,
  getDefaultTorrentProfiles,
  getLabelLists,
  getQbtLists,
  getTorrentProfilePassword,
  getTorrentProfiles,
  initialLabelChoice,
  initialQbtChoice,
  normalizeClientLabelLists,
  normalizeQbtProfileLists,
  profileUsesLabels,
  withLabelLists,
  withQbtLists,
} from "../../../shared/torrent-profiles.js";
import { checkedChipValues, chipListHtml, wireChipList } from "../../core/chips.js";
import { trapFocus } from "../../core/focus-trap.js";
import { createProgressNotification, dismissProgressNotification, escapeHtml, getMagnetUrlFromRow, getSelectedVisibleTorrentRows, getTitleFromRow, getVisibleTorrentDataRows, setProgressNotificationStatus, showNotification } from "../../internal.js";
import { getViewPageHistoryItem, getViewPageTorrentTitle, historyItemFromRow, recordHistoryAction } from "../history/index.js";

export const SEND_TORRENT_CONCURRENCY = 3;
export const SEND_FATAL_ERRORS = new Set([
  "auth_failed",
  "auth_required",
  "permission_denied",
  "wrong_client",
  "connection_failed",
]);

// Fired on document after torrents reach a client, so row status badges can
// refresh. detail: { hashes: string[] }
export const TORRENTS_SENT_EVENT = "ne:torrents-sent";

const NO_CLIENT_MESSAGE =
  "No torrent client configured. Set it up in the extension popup.";

export function getSendTorrentErrorMessage(result) {
  switch (result?.error) {
    case "already_exists":
      return "Torrent already exists in your client.";
    case "wrong_client":
      return "Wrong torrent client selected for this URL. Fix it in the extension popup.";
    case "auth_failed":
      return "Authentication failed — check your credentials.";
    case "auth_required":
      return "Torrent client requires authentication.";
    case "permission_denied":
      return "Missing network permission. Use Test Connection in the extension popup.";
    case "invalid_torrent":
      return "The client rejected the .torrent file.";
    case "connection_failed":
      return "Couldn't reach the torrent client. Check the connection.";
    default:
      return "Failed to send torrent. Check the client connection.";
  }
}

// Whether to ask for qBittorrent category/tags: Prompt on Send is on and one
// of these qBittorrent profiles has categories or tags to pick from.
export function qbtNeedsSendPrompt(prefs, profiles = getTorrentProfiles(prefs)) {
  if (prefs.qbtPromptOnSend === false) return false;
  return profiles.some((profile) => {
    if (profile.client !== "qbittorrent") return false;
    const lists = getQbtLists(prefs, profile.id);
    return lists.categories.length > 0 || lists.tags.length > 0;
  });
}

// Whether a Transmission or Deluge profile's labels go in the Send dialog:
// its client's Prompt on Send is on and it has labels to pick from.
function labelsPromptFor(prefs, profile) {
  if (!profileUsesLabels(profile)) return false;
  if (prefs[`${profile.client}PromptOnSend`] === false) return false;
  return getLabelLists(prefs, profile).labels.length > 0;
}

export function labelsNeedSendPrompt(prefs, profiles = getTorrentProfiles(prefs)) {
  return profiles.some((profile) => labelsPromptFor(prefs, profile));
}

// ── Torrent descriptions ────────────────────────────────────────────────────
// A torrent to send: { magnetUrl, torrentUrl, title, historyItem }

export function torrentFromRow(row) {
  if (!row) return null;
  const magnetUrl = getMagnetUrlFromRow(row);
  if (!magnetUrl) return null;
  return {
    magnetUrl,
    torrentUrl: row.querySelector('a[href$=".torrent"]')?.href || "",
    title: getTitleFromRow(row) || "",
    historyItem: historyItemFromRow(row),
  };
}

export function torrentFromViewPage(magnetUrl) {
  const torrentLink = document.querySelector(
    '.container .panel-footer a[href$=".torrent"], .container a[href^="/download/"][href$=".torrent"]',
  );
  return {
    magnetUrl,
    torrentUrl: torrentLink?.href || "",
    title: getViewPageTorrentTitle() || "",
    historyItem: getViewPageHistoryItem(),
  };
}

export function torrentFromElement(element, magnetUrl) {
  const row = element?.closest?.("tr");
  const fromRow = row ? torrentFromRow(row) : null;
  if (fromRow && fromRow.magnetUrl === magnetUrl) return fromRow;
  return torrentFromViewPage(magnetUrl);
}

function infoHashOf(magnetUrl) {
  const match = String(magnetUrl || "").match(/xt=urn:btih:([a-z0-9]+)/i);
  return match ? match[1].toLowerCase() : "";
}

// ── Sending ─────────────────────────────────────────────────────────────────

export function buildSendMessage(torrent, profile, prefs, plan = {}) {
  const msg = {
    type: "sendTorrent",
    client: profile.client,
    url: profile.url,
    username: profile.client === "deluge" ? "" : profile.username,
    password: getTorrentProfilePassword(prefs, profile.id),
    magnetUrl: torrent.magnetUrl,
    torrentUrl: torrent.torrentUrl || "",
    sendTorrentFile: profile.sendTorrentFile,
    savePath: plan.savePath || profile.savePath,
    paused: typeof plan.paused === "boolean" ? plan.paused : profile.addPaused,
    labels: [],
  };
  if (profileUsesLabels(profile)) {
    const chosen = plan.labels?.[profile.id];
    msg.labels = Array.isArray(chosen) ? chosen : getLabelLists(prefs, profile).defaultLabels;
  }
  if (profile.client === "qbittorrent") {
    const choice = plan.qbt?.[profile.id] || qbtPlanForProfile(prefs, profile).qbt[profile.id];
    msg.category = choice.category || "";
    msg.tags = choice.tags || [];
    msg.sequential = typeof plan.sequential === "boolean" ? plan.sequential : profile.sequential;
    msg.firstLastPiece = profile.firstLastPiece;
    msg.rename =
      typeof plan.rename === "string"
        ? plan.rename
        : profile.useNyaaName
          ? torrent.title || ""
          : "";
  }
  return msg;
}

export async function sendTorrentToProfile(torrent, profile, prefs, plan) {
  try {
    const result = await browser.runtime.sendMessage(
      buildSendMessage(torrent, profile, prefs, plan),
    );
    return result || { ok: false, error: "request_failed" };
  } catch (err) {
    return { ok: false, error: "request_failed", message: err.message };
  }
}

export function setBatchSendButtonsBusy(busy) {
  document.querySelectorAll(".send-batch-button").forEach((btn) => {
    btn.disabled = busy;
  });
}

function profileTally(profile) {
  return { profile, sent: 0, alreadyExists: 0, failed: 0, fatal: null, warning: null };
}

function describeTally(tally, showName) {
  const prefix = showName ? `${tally.profile.name}: ` : "";
  if (tally.fatal) {
    const done = tally.sent ? ` (${tally.sent} sent first)` : "";
    return `${prefix}${getSendTorrentErrorMessage(tally.fatal)}${done}`;
  }
  const parts = [];
  if (tally.sent) parts.push(`${tally.sent} sent`);
  if (tally.alreadyExists) parts.push(`${tally.alreadyExists} already in client`);
  if (tally.failed) parts.push(`${tally.failed} failed`);
  if (tally.warning === "label_failed") parts.push("label not set (Label plugin off?)");
  return prefix + (parts.join(", ") || "nothing sent");
}

// Sends every torrent to every profile in the plan and reports one summary.
export async function sendTorrentsToProfiles(torrents, plan, prefs) {
  const profiles = plan.profiles;
  const jobs = [];
  for (const profile of profiles) {
    for (const torrent of torrents) jobs.push({ profile, torrent });
  }
  const total = jobs.length;
  const tallies = new Map(profiles.map((profile) => [profile.id, profileTally(profile)]));
  const single = total === 1;
  const progress = single ? null : createProgressNotification();
  if (progress) progress.textContent = `Sending: 0/${total}`;

  let processed = 0;
  let nextIndex = 0;
  const sentItems = new Map();
  const sentHashes = new Set();
  let lastResult = null;

  const worker = async () => {
    while (nextIndex < total) {
      const { profile, torrent } = jobs[nextIndex++];
      const tally = tallies.get(profile.id);
      if (tally.fatal) {
        processed++;
        continue;
      }
      const result = await sendTorrentToProfile(torrent, profile, prefs, plan);
      lastResult = result;
      processed++;
      if (result.ok) {
        tally.sent++;
        if (result.warning) tally.warning = result.warning;
        const hash = infoHashOf(torrent.magnetUrl);
        if (hash) sentHashes.add(hash);
        const item = torrent.historyItem;
        if (item?.id) sentItems.set(String(item.id), item);
      } else if (result.error === "already_exists") {
        tally.alreadyExists++;
      } else {
        tally.failed++;
        if (SEND_FATAL_ERRORS.has(result.error)) tally.fatal = result;
      }
      if (progress) progress.textContent = `Sending: ${processed}/${total}`;
    }
  };

  setBatchSendButtonsBusy(true);
  try {
    const workerCount = Math.min(SEND_TORRENT_CONCURRENCY, total);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } finally {
    setBatchSendButtonsBusy(false);
  }

  if (sentItems.size) recordHistoryAction("send", [...sentItems.values()]);
  if (sentHashes.size) {
    document.dispatchEvent(
      new CustomEvent(TORRENTS_SENT_EVENT, { detail: { hashes: [...sentHashes] } }),
    );
  }

  const list = [...tallies.values()];
  const sent = list.reduce((sum, t) => sum + t.sent, 0);
  const already = list.reduce((sum, t) => sum + t.alreadyExists, 0);
  const anyProblem = list.some((t) => t.fatal || t.failed || t.warning);

  if (single) {
    const tally = list[0];
    if (tally.sent) {
      showNotification(
        tally.warning === "label_failed"
          ? `Sent to ${tally.profile.name}, but the label wasn't set (is the Label plugin on?).`
          : profiles.length > 1 || getTorrentProfiles(prefs).length > 1
            ? `Torrent sent to ${tally.profile.name}!`
            : "Torrent sent to client!",
        true,
      );
    } else {
      showNotification(getSendTorrentErrorMessage(lastResult), false);
    }
    return { sent, alreadyExists: already };
  }

  const showNames = profiles.length > 1;
  if (!anyProblem && !already) {
    progress.textContent = showNames
      ? `Sent ${torrents.length} torrent${torrents.length === 1 ? "" : "s"} to ${profiles.length} clients!`
      : `Sent ${sent} torrent${sent === 1 ? "" : "s"} to client!`;
  } else if (!showNames && !anyProblem) {
    progress.textContent =
      sent === 0
        ? `All ${already} torrent${already === 1 ? " is" : "s are"} already in your client.`
        : `Sent ${sent} torrent${sent === 1 ? "" : "s"} (${already} already in client).`;
    if (sent === 0) setProgressNotificationStatus(progress, "warning");
  } else {
    setProgressNotificationStatus(progress, sent ? "warning" : "error");
    progress.textContent = list.map((t) => describeTally(t, showNames)).join(" · ");
  }
  dismissProgressNotification(progress, anyProblem ? 6000 : 4000);
  return { sent, alreadyExists: already };
}

// ── Choosing where to send ──────────────────────────────────────────────────
// A plan: { profiles, qbt: { [profileId]: { category, tags } }, rename,
// savePath }. rename and savePath are only set when the dialog changed them.

// Each qBittorrent profile's defaults, without asking.
export function qbtPlanForProfile(prefs, profile) {
  if (profile.client !== "qbittorrent") return { qbt: {} };
  const lists = getQbtLists(prefs, profile.id);
  return {
    qbt: { [profile.id]: { category: lists.defaultCategory, tags: lists.defaultTags } },
  };
}

function defaultQbtChoices(prefs, profiles) {
  const qbt = {};
  for (const profile of profiles) {
    if (profile.client !== "qbittorrent") continue;
    const lists = getQbtLists(prefs, profile.id);
    qbt[profile.id] = { category: lists.defaultCategory, tags: lists.defaultTags };
  }
  return qbt;
}

function defaultLabelChoices(prefs, profiles) {
  const labels = {};
  for (const profile of profiles) {
    if (profileUsesLabels(profile)) labels[profile.id] = getLabelLists(prefs, profile).defaultLabels;
  }
  return labels;
}

// Resolves which profiles to use, the qBittorrent category/tags/name and
// the Transmission/Deluge labels, asking in the Send dialog when there's a
// choice to make.
export function resolveSendPlan(prefs, torrents) {
  const profiles = getTorrentProfiles(prefs);
  const defaults = getDefaultTorrentProfiles(prefs);
  const askProfiles = profiles.length > 1 && prefs.torrentClientPromptProfiles !== false;
  const askQbt = qbtNeedsSendPrompt(prefs, defaults);
  const askLabels = labelsNeedSendPrompt(prefs, defaults);

  if (!askProfiles && !askQbt && !askLabels) {
    return Promise.resolve({
      profiles: defaults,
      qbt: defaultQbtChoices(prefs, defaults),
      labels: defaultLabelChoices(prefs, defaults),
      cancelled: false,
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    openSendOptionsModal(
      prefs,
      { profiles, askProfiles, torrents },
      (plan) => {
        if (settled) return;
        settled = true;
        // Remember the clients and each qBittorrent profile's choice (only
        // the ones shown, so an unseen default isn't saved as "last used").
        let lists = normalizeQbtProfileLists(prefs.qbtProfileLists);
        for (const [id, choice] of Object.entries(plan.askedQbt || {})) {
          lists = withQbtLists({ ...prefs, qbtProfileLists: lists }, id, {
            ...getQbtLists({ ...prefs, qbtProfileLists: lists }, id),
            lastCategory: choice.category || "",
            lastTags: choice.tags || [],
          });
        }
        // And each Transmission/Deluge profile's labels, when they were asked.
        let labelLists = normalizeClientLabelLists(prefs.clientLabelLists);
        for (const [id, chosen] of Object.entries(plan.askedLabels || {})) {
          const profile = profiles.find((p) => p.id === id);
          if (!profile) continue;
          const withLists = { ...prefs, clientLabelLists: labelLists };
          labelLists = withLabelLists(withLists, profile, {
            ...getLabelLists(withLists, profile),
            lastLabels: chosen,
          });
        }
        const savePathProfiles = updateProfileSavePaths(
          prefs.sendSavePathProfiles,
          plan.profiles,
          plan.savePath || "",
        );
        savePreferences({
          torrentClientLastProfiles: plan.profiles.map((p) => p.id),
          qbtProfileLists: lists,
          clientLabelLists: labelLists,
          sendSavePathProfiles: savePathProfiles,
        });
        resolve({ ...plan, cancelled: false });
      },
      () => {
        if (settled) return;
        settled = true;
        resolve({ cancelled: true });
      },
    );
  });
}

// Main entry for every Send button: resolves targets, then sends.
export async function sendTorrents(torrents, emptyMessage = "No torrents found!") {
  const list = torrents.filter((torrent) => torrent?.magnetUrl);
  if (!list.length) {
    showNotification(emptyMessage, false);
    return null;
  }
  const prefs = await loadStoredPreferences();
  if (!getTorrentProfiles(prefs).length) {
    showNotification(NO_CLIENT_MESSAGE, false);
    return null;
  }
  const plan = await resolveSendPlan(prefs, list);
  if (plan.cancelled || !plan.profiles?.length) return null;
  return sendTorrentsToProfiles(list, plan, prefs);
}

export function sendSelectedTorrents() {
  return sendTorrents(
    getSelectedVisibleTorrentRows().map(torrentFromRow),
    "No visible torrents selected!",
  );
}

export function sendAllVisibleTorrents() {
  return sendTorrents(getVisibleTorrentDataRows().map(torrentFromRow), "No torrents found!");
}

export function wireSendTorrentAction(element, magnetUrl) {
  element.addEventListener("click", async (e) => {
    e.preventDefault();
    const setBusy = (busy) => {
      if (element instanceof HTMLButtonElement) {
        element.disabled = busy;
      } else {
        element.style.pointerEvents = busy ? "none" : "";
        element.style.opacity = busy ? "0.5" : "";
      }
    };
    setBusy(true);
    try {
      await sendTorrents([torrentFromElement(element, magnetUrl)]);
    } finally {
      setBusy(false);
    }
  });
}

export function createSendListLink(magnetUrl) {
  const sendLink = document.createElement("a");
  sendLink.href = "#";
  sendLink.className = "link-action-send";
  sendLink.title = "Send to torrent client";
  sendLink.innerHTML = '<i class="fa fa-fw fa-cloud-upload"></i>';
  wireSendTorrentAction(sendLink, magnetUrl);
  return sendLink;
}

// Shared helper: creates a send button and wires up the click → client flow
export function createSendButton(magnetUrl, extraStyles = {}) {
  const sendButton = document.createElement("button");
  sendButton.className = "magnet-button send-torrent-button";
  sendButton.title = "Send to torrent client";
  sendButton.innerHTML = '<i class="fa fa-cloud-upload"></i> Send';
  sendButton.style.fontFamily = "Segoe UI, Tahoma, sans-serif";
  sendButton.style.fontWeight = "500";
  Object.assign(sendButton.style, extraStyles);
  wireSendTorrentAction(sendButton, magnetUrl);
  return sendButton;
}

// ── Send dialog (client profiles, qBittorrent category/tags, name) ──────────

export let qbtModalOnCancel = null;
let releaseSendDialogFocus = null;

export function invokeQbtModalCancel() {
  const cancelCb = qbtModalOnCancel;
  qbtModalOnCancel = null;
  if (typeof cancelCb === "function") cancelCb();
}

function updateProfileSavePaths(existing, chosenProfiles, usedPath) {
  const next = normalizeSendSavePathProfiles(existing);
  const cleaned = typeof usedPath === "string" ? usedPath.trim().slice(0, 512) : "";
  // When sending to multiple clients with no shared override, keep each
  // profile's own remembered path untouched.
  if (chosenProfiles.length > 1 && !cleaned) return next;
  for (const profile of chosenProfiles) {
    const prev = next[profile.id] || { last: "", history: [] };
    next[profile.id] = {
      last: cleaned,
      history: normalizeSavePathList(prev.history, cleaned),
    };
  }
  return normalizeSendSavePathProfiles(next);
}

function initialProfileSelection(prefs, profiles) {
  const last = Array.isArray(prefs.torrentClientLastProfiles)
    ? prefs.torrentClientLastProfiles
    : [];
  const ids = new Set(profiles.map((p) => p.id));
  const remembered = last.filter((id) => ids.has(id));
  if (remembered.length) return new Set(remembered);
  return new Set(getDefaultTorrentProfiles(prefs).map((p) => p.id));
}

function qbtFieldsHtml(prefs, profile, showName) {
  const lists = getQbtLists(prefs, profile.id);
  const choice = initialQbtChoice(lists);
  const id = escapeHtml(profile.id);
  return `
    <div class="ne-send-qbt-profile" data-qbt-profile="${id}">
      ${showName ? `<p class="ne-send-qbt-profile__name">${escapeHtml(profile.name)}</p>` : ""}
      <div class="qbt-modal-field">
        <label class="qbt-modal-label" for="neSendCat-${id}">qBittorrent category</label>
        <select id="neSendCat-${id}" class="qbt-modal-select" data-qbt-category>
          <option value="">(none)</option>
          ${lists.categories
            .map(
              (c) =>
                `<option value="${escapeHtml(c)}" ${c === choice.category ? "selected" : ""}>${escapeHtml(c)}</option>`,
            )
            .join("")}
        </select>
      </div>
      <div class="qbt-modal-field">
        <span class="qbt-modal-label">qBittorrent tags${lists.tags.length ? ` (${lists.tags.length})` : ""}</span>
        <div class="ne-chip-list" data-qbt-tags role="group" aria-label="qBittorrent tags">
          ${chipListHtml(lists.tags, choice.tags, "No tags yet. Add some on the Settings page.")}
        </div>
      </div>
    </div>
  `;
}

function labelFieldsHtml(prefs, profile, showName) {
  const lists = getLabelLists(prefs, profile);
  const chosen = initialLabelChoice(lists);
  const id = escapeHtml(profile.id);
  const clientName = TORRENT_CLIENT_LABELS[profile.client];
  const name = showName
    ? `<p class="ne-send-qbt-profile__name">${escapeHtml(profile.name)}</p>`
    : "";
  const single = profile.client === "deluge";
  return `
    <div class="ne-send-qbt-profile" data-label-profile="${id}">
      ${name}
      <div class="qbt-modal-field">
        <span class="qbt-modal-label">${clientName} ${single ? "label" : "labels"}${single ? ' <span class="qbt-modal-label-note">(one per torrent)</span>' : ""}</span>
        <div class="ne-chip-list" data-label-checks ${single ? "data-single" : ""} role="group" aria-label="${clientName} ${single ? "label" : "labels"}">
          ${chipListHtml(lists.labels, chosen)}
        </div>
      </div>
    </div>`;
}

export function openSendOptionsModal(prefs, options, onConfirm, onCancel) {
  // Remove any existing modal first (skip fade-out so a fresh one can open)
  invokeQbtModalCancel();
  closeQbtCategoryTagModal(true);
  qbtModalOnCancel = typeof onCancel === "function" ? onCancel : null;

  const { profiles, askProfiles, torrents = [] } = options;
  const selected = askProfiles
    ? initialProfileSelection(prefs, profiles)
    : new Set(getDefaultTorrentProfiles(prefs).map((p) => p.id));
  const qbtProfiles = profiles.filter((p) => {
    if (p.client !== "qbittorrent" || !(askProfiles || selected.has(p.id))) return false;
    const lists = getQbtLists(prefs, p.id);
    return lists.categories.length > 0 || lists.tags.length > 0;
  });
  const askQbt = prefs.qbtPromptOnSend !== false;
  const labelProfiles = profiles.filter(
    (p) => (askProfiles || selected.has(p.id)) && labelsPromptFor(prefs, p),
  );
  const single = torrents.length === 1;
  const singleTitle = single ? torrents[0].title || "" : "";

  const overlay = document.createElement("div");
  overlay.className = "qbt-modal-overlay";
  overlay.id = "qbtCategoryTagOverlay";

  const modal = document.createElement("div");
  modal.className = "qbt-modal";
  modal.id = "qbtCategoryTagModal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "neSendTitle");

  const title = single
    ? "Send torrent"
    : `Send ${torrents.length} torrent${torrents.length === 1 ? "" : "s"}`;

  modal.innerHTML = `
    <div class="qbt-modal-header">
      <h3 id="neSendTitle">${escapeHtml(title)}</h3>
      <button type="button" class="qbt-modal-close" id="qbtModalCloseBtn" aria-label="Close">&times;</button>
    </div>
    <div class="qbt-modal-body">
      ${
        askProfiles
          ? `<div class="qbt-modal-field">
        <span class="qbt-modal-label">Clients</span>
        <div class="qbt-modal-tags" id="neSendProfiles">
          ${profiles
            .map(
              (p) => `
            <label class="qbt-tag-item ne-send-profile">
              <input type="checkbox" value="${escapeHtml(p.id)}" ${selected.has(p.id) ? "checked" : ""} />
              <span>${escapeHtml(p.name)}</span>
              <span class="ne-send-profile__client">${escapeHtml(TORRENT_CLIENT_LABELS[p.client] || p.client)}</span>
            </label>`,
            )
            .join("")}
        </div>
      </div>`
          : ""
      }
      ${
        askQbt
          ? `<div class="ne-send-qbt" id="neSendQbtFields">
        ${qbtProfiles.map((p) => qbtFieldsHtml(prefs, p, true)).join("")}
      </div>`
          : ""
      }
      ${
        labelProfiles.length
          ? `<div class="ne-send-qbt" id="neSendLabelFields">
        ${labelProfiles.map((p) => labelFieldsHtml(prefs, p, true)).join("")}
      </div>`
          : ""
      }
      ${
        single
          ? `<div class="qbt-modal-field" id="neSendRenameField">
        <label class="qbt-modal-label" for="neSendRename">Name in qBittorrent</label>
        <input type="text" id="neSendRename" class="qbt-modal-input" placeholder="Keep the torrent's own name" />
        <button type="button" class="ne-send-use-title" id="neSendUseTitle">Use the Nyaa title</button>
      </div>`
          : ""
      }
      <div class="qbt-modal-field">
        <label class="qbt-modal-label" for="neSendSavePath">Save path <span class="qbt-modal-label-note">(optional)</span></label>
        <div class="ne-path-combobox" id="neSendSavePathCombo">
          <div class="ne-path-combobox__control">
            <input type="text" id="neSendSavePath" class="qbt-modal-input ne-path-combobox__input" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="neSendSavePathList" placeholder="Each client's own save path" autocomplete="off" spellcheck="false" />
            <button type="button" class="ne-path-combobox__toggle" id="neSendSavePathToggle" aria-label="Show previous save paths" title="Previous save paths"><i class="fa fa-chevron-down" aria-hidden="true"></i></button>
          </div>
          <ul class="ne-path-combobox__list" id="neSendSavePathList" role="listbox" aria-label="Previous save paths" hidden></ul>
        </div>
      </div>
      <div class="ne-send-overrides">
        <div class="qbt-modal-field">
          <label class="qbt-modal-label" for="neSendPaused">Add paused</label>
          <select id="neSendPaused" class="qbt-modal-select">
            <option value="">Each client's setting</option>
            <option value="yes">Yes, add paused</option>
            <option value="no">No, start right away</option>
          </select>
        </div>
        <div class="qbt-modal-field" id="neSendSequentialField">
          <label class="qbt-modal-label" for="neSendSequential">Sequential download <span class="qbt-modal-label-note">(qBittorrent)</span></label>
          <select id="neSendSequential" class="qbt-modal-select">
            <option value="">Each client's setting</option>
            <option value="yes">On</option>
            <option value="no">Off</option>
          </select>
        </div>
      </div>
      <div class="qbt-modal-hint">
        Your clients, categories, tags, labels and save path are remembered for next time.
      </div>
    </div>
    <div class="qbt-modal-footer">
      <button type="button" class="qbt-modal-btn qbt-modal-btn-cancel" id="qbtModalCancelBtn">Cancel</button>
      <button type="button" class="qbt-modal-btn qbt-modal-btn-confirm" id="qbtModalConfirmBtn">Send</button>
    </div>
  `;

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  releaseSendDialogFocus = trapFocus(modal);

  const closeBtn = modal.querySelector("#qbtModalCloseBtn");
  const cancelBtn = modal.querySelector("#qbtModalCancelBtn");
  const confirmBtn = modal.querySelector("#qbtModalConfirmBtn");
  const renameField = modal.querySelector("#neSendRenameField");
  const renameInput = modal.querySelector("#neSendRename");
  const savePathCombo = modal.querySelector("#neSendSavePathCombo");
  const savePathInput = modal.querySelector("#neSendSavePath");
  const savePathToggle = modal.querySelector("#neSendSavePathToggle");
  const savePathList = modal.querySelector("#neSendSavePathList");

  let savePathProfiles = normalizeSendSavePathProfiles(prefs.sendSavePathProfiles);
  let activeSavePathProfileId = "";
  let savePathHistory = [];

  let activePathIndex = -1;
  let visiblePaths = [];
  let currentPathFilter = "";
  let suppressNextFocusOpen = false;
  let clientLookupSeq = 0;
  const clientDirCache = new Map();

  const getProfileSaveEntry = (profileId) =>
    (profileId && savePathProfiles[profileId]) || { last: "", history: [] };

  const maybeFillFromClient = (profile, seq) => {
    if (
      !profile ||
      !profile.url ||
      (profile.client !== "transmission" && profile.client !== "qbittorrent")
    ) {
      return;
    }
    if (savePathInput.dataset.touched || savePathInput.value.trim()) return;
    const profileId = profile.id;

    if (clientDirCache.has(profileId)) {
      const cachedDir = clientDirCache.get(profileId);
      if (cachedDir && !savePathInput.dataset.touched && !savePathInput.value.trim()) {
        savePathInput.value = cachedDir;
        savePathHistory = normalizeSavePathList(savePathHistory, cachedDir);
        updateToggleState();
      }
      return;
    }

    browser.runtime
      .sendMessage({
        type: "testConnection",
        client: profile.client,
        url: profile.url,
        username: profile.username || "",
        password: getTorrentProfilePassword(prefs, profileId),
      })
      .then((result) => {
        const dir =
          result?.ok && typeof result.downloadDir === "string"
            ? result.downloadDir.trim()
            : "";
        if (result?.ok) clientDirCache.set(profileId, dir);
        if (
          !dir ||
          seq !== clientLookupSeq ||
          !modal.isConnected ||
          savePathInput.dataset.touched ||
          savePathInput.value.trim() ||
          activeSavePathProfileId !== profileId
        ) {
          return;
        }
        savePathInput.value = dir;
        savePathHistory = normalizeSavePathList(savePathHistory, dir);
        updateToggleState();
      })
      .catch(() => {});
  };

  const updateToggleState = () => {
    savePathToggle.disabled = savePathHistory.length === 0;
  };

  const closePathList = () => {
    savePathList.hidden = true;
    savePathInput.setAttribute("aria-expanded", "false");
    savePathInput.removeAttribute("aria-activedescendant");
    activePathIndex = -1;
    savePathCombo.classList.remove("is-open");
  };

  const setActivePathIndex = (index) => {
    const items = savePathList.querySelectorAll(".ne-path-combobox__option");
    items.forEach((el, i) => {
      const active = i === index;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-selected", active ? "true" : "false");
      if (active) {
        savePathInput.setAttribute("aria-activedescendant", el.id);
        el.scrollIntoView?.({ block: "nearest" });
      }
    });
    activePathIndex = index;
    if (index < 0) savePathInput.removeAttribute("aria-activedescendant");
  };

  const removeHistoryPath = (pathValue, restoreIndex = -1) => {
    savePathHistory = savePathHistory.filter((p) => p !== pathValue);
    if (activeSavePathProfileId) {
      const prev = getProfileSaveEntry(activeSavePathProfileId);
      const nextLast = prev.last === pathValue ? "" : prev.last;
      savePathProfiles = normalizeSendSavePathProfiles({
        ...savePathProfiles,
        [activeSavePathProfileId]: { last: nextLast, history: savePathHistory },
      });
      prefs.sendSavePathProfiles = savePathProfiles;
      savePreferences({ sendSavePathProfiles: savePathProfiles });
    }
    updateToggleState();
    renderPathList({ filter: currentPathFilter });
    if (restoreIndex >= 0 && !savePathList.hidden && visiblePaths.length) {
      setActivePathIndex(Math.min(restoreIndex, visiblePaths.length - 1));
    }
  };

  const renderPathList = ({ filter = "" } = {}) => {
    currentPathFilter = filter;
    const needle = filter.trim().toLowerCase();
    visiblePaths = needle
      ? savePathHistory.filter((p) => p.toLowerCase().includes(needle))
      : [...savePathHistory];

    if (!visiblePaths.length) {
      closePathList();
      return;
    }

    savePathList.textContent = "";
    visiblePaths.forEach((pathValue, idx) => {
      const li = document.createElement("li");
      li.className = "ne-path-combobox__option";
      li.id = `neSendSavePathOpt-${idx}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", "false");
      if (pathValue === savePathInput.value.trim()) {
        li.classList.add("is-current");
      }

      const textBtn = document.createElement("button");
      textBtn.type = "button";
      textBtn.className = "ne-path-combobox__text";
      textBtn.tabIndex = -1;
      textBtn.textContent = pathValue;
      textBtn.title = pathValue;
      textBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
      });
      textBtn.addEventListener("click", () => {
        savePathInput.value = pathValue;
        savePathInput.dataset.touched = "1";
        closePathList();
        suppressNextFocusOpen = true;
        savePathInput.focus();
        savePathInput.setSelectionRange?.(pathValue.length, pathValue.length);
      });

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "ne-path-combobox__remove";
      removeBtn.tabIndex = -1;
      removeBtn.title = "Remove from history (Delete)";
      removeBtn.setAttribute("aria-label", `Remove ${pathValue}`);
      removeBtn.textContent = "×";
      removeBtn.addEventListener("mousedown", (e) => {
        e.preventDefault();
      });
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeHistoryPath(pathValue);
      });

      li.append(textBtn, removeBtn);
      savePathList.append(li);
    });

    activePathIndex = -1;
    savePathList.hidden = false;
    savePathInput.setAttribute("aria-expanded", "true");
    savePathCombo.classList.add("is-open");
  };

  updateToggleState();

  savePathToggle.addEventListener("click", () => {
    if (!savePathList.hidden) {
      closePathList();
    } else {
      renderPathList({ filter: "" });
      savePathInput.focus();
    }
  });

  savePathInput.addEventListener("focus", () => {
    if (suppressNextFocusOpen) {
      suppressNextFocusOpen = false;
      return;
    }
    if (savePathHistory.length && savePathList.hidden) {
      renderPathList({ filter: "" });
    }
  });

  savePathInput.addEventListener("click", () => {
    if (savePathHistory.length && savePathList.hidden) {
      renderPathList({ filter: "" });
    }
  });

  savePathInput.addEventListener("input", () => {
    savePathInput.dataset.touched = "1";
    if (!savePathHistory.length) return;
    renderPathList({ filter: savePathInput.value });
  });

  savePathInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      if (!savePathHistory.length) return;
      e.preventDefault();
      if (savePathList.hidden) {
        renderPathList({ filter: "" });
        if (visiblePaths.length) setActivePathIndex(0);
      } else if (visiblePaths.length) {
        setActivePathIndex((activePathIndex + 1) % visiblePaths.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      if (!savePathHistory.length || savePathList.hidden || !visiblePaths.length) return;
      e.preventDefault();
      const next = activePathIndex <= 0 ? visiblePaths.length - 1 : activePathIndex - 1;
      setActivePathIndex(next);
      return;
    }
    if (e.key === "Enter" && !savePathList.hidden && activePathIndex >= 0) {
      e.preventDefault();
      e.stopPropagation();
      const chosenPath = visiblePaths[activePathIndex];
      if (chosenPath) {
        savePathInput.value = chosenPath;
        savePathInput.dataset.touched = "1";
        savePathInput.setSelectionRange?.(chosenPath.length, chosenPath.length);
      }
      closePathList();
      return;
    }
    if (e.key === "Delete" && !savePathList.hidden && activePathIndex >= 0) {
      e.preventDefault();
      e.stopPropagation();
      const targetPath = visiblePaths[activePathIndex];
      if (targetPath) removeHistoryPath(targetPath, activePathIndex);
      return;
    }
    if (e.key === "Escape" && !savePathList.hidden) {
      e.preventDefault();
      e.stopPropagation();
      closePathList();
    }
  });

  modal.addEventListener("mousedown", (e) => {
    if (!savePathList.hidden && !savePathCombo.contains(e.target)) {
      closePathList();
    }
  });

  const selectedProfiles = () => {
    if (!askProfiles) return profiles.filter((p) => selected.has(p.id));
    const ids = new Set(
      Array.from(modal.querySelectorAll("#neSendProfiles input:checked")).map(
        (cb) => cb.value,
      ),
    );
    return profiles.filter((p) => ids.has(p.id));
  };

  const syncFields = () => {
    const chosen = selectedProfiles();
    const chosenIds = new Set(chosen.map((p) => p.id));
    const qbtChosen = chosen.filter((p) => p.client === "qbittorrent");
    modal.querySelectorAll("[data-qbt-profile]").forEach((block) => {
      block.hidden = !chosenIds.has(block.dataset.qbtProfile);
    });
    modal.querySelectorAll("[data-label-profile]").forEach((block) => {
      block.hidden = !chosenIds.has(block.dataset.labelProfile);
    });
    // Names in the blocks only help when more than one block is showing.
    const blocksShown = modal.querySelectorAll(
      "[data-qbt-profile]:not([hidden]), [data-label-profile]:not([hidden])",
    ).length;
    modal.querySelectorAll(".ne-send-qbt-profile__name").forEach((name) => {
      name.hidden = blocksShown < 2;
    });
    if (renameField) renameField.hidden = !qbtChosen.length;
    modal.querySelector("#neSendSequentialField").hidden = !qbtChosen.length;
    if (renameInput && !renameInput.dataset.touched) {
      renameInput.value = qbtChosen.some((p) => p.useNyaaName) ? singleTitle : "";
    }
    const prevProfileId = activeSavePathProfileId;
    if (chosen.length === 1) {
      const singleProfile = chosen[0];
      activeSavePathProfileId = singleProfile.id;
      const profileEntry = getProfileSaveEntry(activeSavePathProfileId);
      const fallbackPath = profileEntry.last || singleProfile.savePath?.trim() || "";
      savePathHistory = normalizeSavePathList(profileEntry.history, fallbackPath);
      updateToggleState();
      if (prevProfileId !== activeSavePathProfileId && !savePathList.hidden) {
        renderPathList({ filter: "" });
      }
      if (!savePathInput.dataset.touched) {
        const seq = ++clientLookupSeq;
        savePathInput.value = fallbackPath;
        if (!fallbackPath) {
          maybeFillFromClient(singleProfile, seq);
        }
      }
    } else {
      // Multiple (or zero) clients selected: fall back to each client's own
      // configured save path unless the user explicitly types a shared path.
      activeSavePathProfileId = "";
      savePathHistory = [];
      closePathList();
      updateToggleState();
      if (!savePathInput.dataset.touched) {
        ++clientLookupSeq;
        savePathInput.value = "";
      }
    }
    confirmBtn.disabled = chosen.length === 0;
  };

  modal.querySelectorAll("[data-label-checks][data-single]").forEach((list) => {
    wireChipList(list, { single: true });
  });

  renameInput?.addEventListener("input", () => {
    renameInput.dataset.touched = "1";
  });
  modal.querySelector("#neSendUseTitle")?.addEventListener("click", () => {
    renameInput.value = singleTitle;
    renameInput.dataset.touched = "1";
    renameInput.focus();
  });
  modal
    .querySelectorAll("#neSendProfiles input")
    .forEach((cb) => cb.addEventListener("change", syncFields));
  syncFields();

  const close = (cancelled = true) => {
    if (cancelled) invokeQbtModalCancel();
    else qbtModalOnCancel = null;
    closeQbtCategoryTagModal();
  };

  closeBtn.addEventListener("click", () => close(true));
  cancelBtn.addEventListener("click", () => close(true));
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close(true);
  });

  confirmBtn.addEventListener("click", () => {
    const chosen = selectedProfiles();
    if (!chosen.length) return;
    const qbt = defaultQbtChoices(prefs, chosen);
    const askedQbt = {};
    modal.querySelectorAll("[data-qbt-profile]").forEach((block) => {
      const id = block.dataset.qbtProfile;
      if (!(id in qbt)) return;
      qbt[id] = {
        category: block.querySelector("[data-qbt-category]").value,
        tags: checkedChipValues(block.querySelector("[data-qbt-tags]")),
      };
      askedQbt[id] = qbt[id];
    });
    const labels = defaultLabelChoices(prefs, chosen);
    const askedLabels = {};
    modal.querySelectorAll("[data-label-profile]").forEach((block) => {
      const id = block.dataset.labelProfile;
      if (!(id in labels)) return;
      const picked = checkedChipValues(block.querySelector("[data-label-checks]"));
      labels[id] = picked;
      askedLabels[id] = picked;
    });
    const plan = { profiles: chosen, qbt, labels, askedQbt, askedLabels };
    if (renameInput && !renameField.hidden) plan.rename = renameInput.value.trim();
    const savePath = modal.querySelector("#neSendSavePath").value.trim();
    if (savePath) plan.savePath = savePath;
    // "yes"/"no" override every chosen client for this send only.
    const paused = modal.querySelector("#neSendPaused").value;
    if (paused) plan.paused = paused === "yes";
    const sequentialField = modal.querySelector("#neSendSequentialField");
    const sequential = modal.querySelector("#neSendSequential").value;
    if (sequential && !sequentialField.hidden) plan.sequential = sequential === "yes";
    close(false);
    onConfirm(plan);
  });

  document.addEventListener("keydown", qbtModalKeyHandler);
  confirmBtn.focus();
}

export function closeQbtCategoryTagModal(immediate = false) {
  const overlay = document.getElementById("qbtCategoryTagOverlay");
  document.removeEventListener("keydown", qbtModalKeyHandler);
  releaseSendDialogFocus?.();
  releaseSendDialogFocus = null;
  if (!overlay) return;

  if (immediate) {
    overlay.remove();
    return;
  }

  // Already animating out — don't restart
  if (overlay.classList.contains("hiding")) return;

  const modal = overlay.querySelector(".qbt-modal");
  overlay.classList.add("hiding");
  if (modal) modal.classList.add("hiding");

  // Wait for fade-out animation before removing (same pattern as Quick Search)
  const onOverlayFadeOut = (e) => {
    if (e.target !== overlay) return;
    overlay.removeEventListener("animationend", onOverlayFadeOut);
    overlay.remove();
  };
  overlay.addEventListener("animationend", onOverlayFadeOut);
}

export function qbtModalKeyHandler(e) {
  if (e.key === "Escape") {
    invokeQbtModalCancel();
    closeQbtCategoryTagModal();
  }
  if (e.key === "Enter") {
    // Enter on Cancel, Close, a checkbox or a select does that control's own
    // thing; only text fields and the dialog itself send.
    const target = e.target;
    if (
      target instanceof Element &&
      target.id !== "qbtModalConfirmBtn" &&
      target.matches("button, select, input[type='checkbox'], input[type='radio'], a[href]")
    ) {
      return;
    }
    const confirmBtn = document.getElementById("qbtModalConfirmBtn");
    if (confirmBtn && !confirmBtn.disabled) {
      e.preventDefault();
      confirmBtn.click();
    }
  }
}

export async function addSendButtonToViewPage() {
  if (!window.location.pathname.startsWith("/view/")) return;

  const prefs = await loadStoredPreferences();
  if (!prefs.showSendButtons) return;

  // Avoid adding duplicate button
  if (document.querySelector(".send-torrent-button")) return;

  const magnetLink = document.querySelector('a[href^="magnet:"]');
  if (!magnetLink) return;

  const sendButton = createSendButton(magnetLink.href, { marginLeft: "10px" });

  // Insert after the magnet Copy button if present, otherwise after the magnet link
  const magnetCopyButton = magnetLink.parentNode.querySelector(
    ".magnet-button:not(.send-torrent-button)",
  );
  const insertAfter = magnetCopyButton || magnetLink;
  insertAfter.parentNode.insertBefore(sendButton, insertAfter.nextSibling);
}
