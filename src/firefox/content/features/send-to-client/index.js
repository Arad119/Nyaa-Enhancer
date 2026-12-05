import { loadStoredPreferences, savePreferences } from "../../../shared/prefs.js";
import {
  rememberedSavePaths,
  savePathFieldHtml,
  updateProfileSavePaths,
  wireSavePathField,
} from "./save-path-field.js";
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
import { marqueeHtml, marqueeText, wireMarquee } from "../../core/marquee.js";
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
  const own = plan.perProfile?.[profile.id] || {};
  const pick = (...values) => values.find((v) => typeof v === "boolean");
  const msg = {
    type: "sendTorrent",
    client: profile.client,
    url: profile.url,
    username: profile.client === "deluge" ? "" : profile.username,
    password: getTorrentProfilePassword(prefs, profile.id),
    magnetUrl: torrent.magnetUrl,
    torrentUrl: torrent.torrentUrl || "",
    sendTorrentFile: profile.sendTorrentFile,
    // A client's own choice in the Send dialog wins over "All clients",
    // then its remembered path, then its settings. An own path of "" means
    // the client's default.
    savePath:
      typeof own.savePath === "string"
        ? own.savePath || profile.savePath
        : plan.savePath || plan.savePaths?.[profile.id] || profile.savePath,
    paused: pick(own.paused, plan.paused, profile.addPaused),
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
    msg.sequential = pick(own.sequential, plan.sequential, profile.sequential);
    msg.firstLastPiece = profile.firstLastPiece;
    msg.rename =
      typeof own.rename === "string"
        ? own.rename
        : typeof plan.rename === "string"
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
// A plan: { profiles, qbt: { [profileId]: { category, tags } }, labels,
// rename, savePath, paused, sequential, perProfile, savePaths }.
// rename/savePath/paused/sequential are "All clients" choices from the
// dialog; perProfile: { [profileId]: { rename, savePath, paused, sequential } }
// holds a single client's own choices, which win; savePaths holds each
// client's remembered Send dialog path.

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
      savePaths: rememberedSavePaths(prefs, defaults),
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
          plan.rememberPaths || {},
        );
        savePreferences({
          torrentClientLastProfiles: plan.profiles.map((p) => p.id),
          qbtProfileLists: lists,
          clientLabelLists: labelLists,
          sendSavePathProfiles: savePathProfiles,
        });
        const savePaths = rememberedSavePaths(
          { sendSavePathProfiles: savePathProfiles },
          plan.profiles,
        );
        resolve({ ...plan, savePaths, cancelled: false });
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

function initialProfileSelection(prefs, profiles) {
  const last = Array.isArray(prefs.torrentClientLastProfiles)
    ? prefs.torrentClientLastProfiles
    : [];
  const ids = new Set(profiles.map((p) => p.id));
  const remembered = last.filter((id) => ids.has(id));
  if (remembered.length) return new Set(remembered);
  return new Set(getDefaultTorrentProfiles(prefs).map((p) => p.id));
}

function qbtFieldsHtml(prefs, profile) {
  const lists = getQbtLists(prefs, profile.id);
  const choice = initialQbtChoice(lists);
  const id = escapeHtml(profile.id);
  return `
    <div class="ne-send-qbt-profile" data-qbt-profile="${id}">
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

function labelFieldsHtml(prefs, profile) {
  const lists = getLabelLists(prefs, profile);
  const chosen = initialLabelChoice(lists);
  const id = escapeHtml(profile.id);
  const clientName = TORRENT_CLIENT_LABELS[profile.client];
  const single = profile.client === "deluge";
  return `
    <div class="ne-send-qbt-profile" data-label-profile="${id}">
      <div class="qbt-modal-field">
        <span class="qbt-modal-label">${clientName} ${single ? "label" : "labels"}${single ? ' <span class="qbt-modal-label-note">(one per torrent)</span>' : ""}</span>
        <div class="ne-chip-list" data-label-checks ${single ? "data-single" : ""} role="group" aria-label="${clientName} ${single ? "label" : "labels"}">
          ${chipListHtml(lists.labels, chosen)}
        </div>
      </div>
    </div>`;
}

// shared: the "All clients" field, which only qBittorrent clients use.
function renameFieldHtml(key, { shared = false } = {}) {
  const label = shared
    ? 'Torrent name <span class="qbt-modal-label-note">(qBittorrent)</span>'
    : "Name in qBittorrent";
  return `
      <div class="qbt-modal-field" data-rename-field>
        <label class="qbt-modal-label" for="neSendRename-${key}">${label}</label>
        <input type="text" id="neSendRename-${key}" class="qbt-modal-input" data-rename autocomplete="off" />
        <button type="button" class="ne-send-use-title" data-use-title>Use the Nyaa title</button>
      </div>`;
}

function choiceSelectHtml(id, label, attr, options, note = "") {
  return `
        <div class="qbt-modal-field" data-field="${attr}">
          <label class="qbt-modal-label" for="${id}">${label}${note ? ` <span class="qbt-modal-label-note">${note}</span>` : ""}</label>
          <select id="${id}" class="qbt-modal-select" data-${attr}>
            ${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join("")}
          </select>
        </div>`;
}

const PAUSED_CHOICES = [
  ["", "Each client's setting"],
  ["yes", "Yes, add paused"],
  ["no", "No, start right away"],
];
const SEQUENTIAL_CHOICES = [
  ["", "Each client's setting"],
  ["yes", "On"],
  ["no", "Off"],
];

// One client's settings for this send. Shown on its own when it's the only
// client chosen, or as its tab when several are.
function clientPanelHtml(prefs, profile, { askQbt, single }) {
  const id = escapeHtml(profile.id);
  const isQbt = profile.client === "qbittorrent";
  const qbtLists = isQbt ? getQbtLists(prefs, profile.id) : null;
  const showQbt = isQbt && askQbt && (qbtLists.categories.length > 0 || qbtLists.tags.length > 0);
  return `
    <section class="ne-send-panel" id="neSendPanel-${id}" data-panel="${id}" role="tabpanel" aria-labelledby="neSendTab-${id}" hidden>
      <div class="ne-send-panel__head" data-panel-head>
        <p class="ne-send-panel__title">Only for ${escapeHtml(profile.name)}${clientTypeHtml(profile)}</p>
        <button type="button" class="ne-send-panel__reset" data-panel-reset hidden><i class="fa fa-undo" aria-hidden="true"></i> Same as all clients</button>
      </div>
      ${showQbt ? qbtFieldsHtml(prefs, profile) : ""}
      ${labelsPromptFor(prefs, profile) ? labelFieldsHtml(prefs, profile) : ""}
      ${isQbt && single ? renameFieldHtml(id) : ""}
      ${savePathFieldHtml(profile.id)}
      <div class="ne-send-overrides">
        ${choiceSelectHtml(`neSendPaused-${id}`, "Add paused", "paused", PAUSED_CHOICES)}
        ${isQbt ? choiceSelectHtml(`neSendSequential-${id}`, "Sequential download", "sequential", SEQUENTIAL_CHOICES) : ""}
      </div>
    </section>`;
}

// Settings that apply to every chosen client, plus what each one will do.
function allClientsPanelHtml({ single }) {
  return `
    <section class="ne-send-panel" id="neSendPanel-all" data-panel="all" role="tabpanel" aria-labelledby="neSendTab-all" hidden>
      ${single ? renameFieldHtml("all", { shared: true }) : ""}
      <div class="qbt-modal-field">
        <label class="qbt-modal-label" for="neSendSavePathAll">Save path <span class="qbt-modal-label-note">(optional, for this send only)</span></label>
        <input type="text" id="neSendSavePathAll" class="qbt-modal-input" placeholder="Each client's own save path" autocomplete="off" spellcheck="false" />
      </div>
      <div class="ne-send-overrides">
        ${choiceSelectHtml("neSendPausedAll", "Add paused", "paused", PAUSED_CHOICES)}
        ${choiceSelectHtml("neSendSequentialAll", "Sequential download", "sequential", SEQUENTIAL_CHOICES, "(qBittorrent)")}
      </div>
      <div class="qbt-modal-field">
        <span class="qbt-modal-label" id="neSendSummaryLabel">Per client <span class="qbt-modal-label-note">(pick one to change only its settings)</span></span>
        <ul class="ne-send-summary" aria-labelledby="neSendSummaryLabel"></ul>
      </div>
    </section>`;
}

const onOff = (on) => (on ? "on" : "off");

// The client type next to a profile's name, unless the name already is it
// ("qBittorrent qBittorrent").
function clientTypeLabel(profile) {
  const type = TORRENT_CLIENT_LABELS[profile.client] || profile.client;
  return profile.name.trim().toLowerCase() === type.toLowerCase() ? "" : type;
}

function clientTypeHtml(profile) {
  const type = clientTypeLabel(profile);
  return type ? ` <span class="ne-send-profile__client">${escapeHtml(type)}</span>` : "";
}
const pausedText = (paused) => (paused ? "paused" : "starts now");

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

// Shows or hides `el` with its CSS .is-entering / .is-leaving animation.
// Toggling again mid-animation reverses cleanly; `animate: false` (or
// reduced motion) switches instantly. `onHidden` runs once it's gone.
function toggleAnimated(el, show, { animate = true, onHidden } = {}) {
  const leaving = el.classList.contains("is-leaving");
  if (show) {
    if (!el.hidden && !leaving) return;
    el.classList.remove("is-leaving");
    el.hidden = false;
    if (!animate || prefersReducedMotion()) return;
    el.classList.remove("is-entering");
    void el.offsetWidth; // restart the animation
    el.classList.add("is-entering");
    const entered = (e) => {
      if (e.target !== el) return;
      el.removeEventListener("animationend", entered);
      el.classList.remove("is-entering");
    };
    el.addEventListener("animationend", entered);
    return;
  }
  if (el.hidden || leaving) return;
  el.classList.remove("is-entering");
  if (!animate || prefersReducedMotion()) {
    el.hidden = true;
    onHidden?.();
    return;
  }
  el.classList.add("is-leaving");
  // animationend never comes if the element isn't rendered (say, inside a
  // hidden panel), so finish on a timer too.
  const timer = setTimeout(() => done({ target: el }), 400);
  const done = (e) => {
    if (e.target !== el) return;
    clearTimeout(timer);
    el.removeEventListener("animationend", done);
    // Shown again before the animation finished: stay.
    if (!el.classList.contains("is-leaving")) return;
    el.classList.remove("is-leaving");
    el.hidden = true;
    onHidden?.();
  };
  el.addEventListener("animationend", done);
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
  // Every client that can be chosen gets a panel.
  const panelProfiles = askProfiles ? profiles : profiles.filter((p) => selected.has(p.id));
  const askQbt = prefs.qbtPromptOnSend !== false;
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
              <span>${escapeHtml(p.name)}</span>${clientTypeHtml(p)}
            </label>`,
            )
            .join("")}
        </div>
      </div>`
          : ""
      }
      <div class="ne-send-scope" id="neSendScope" role="tablist" aria-label="Send settings for" hidden>
        <button type="button" class="ne-send-scope__tab" id="neSendTab-all" data-tab="all" role="tab" aria-controls="neSendPanel-all" aria-selected="true">
          <i class="fa fa-th-large" aria-hidden="true"></i><span class="ne-send-scope__name">All clients</span>
        </button>
        ${panelProfiles
          .map(
            (p) => `
        <button type="button" class="ne-send-scope__tab ne-marquee-host" id="neSendTab-${escapeHtml(p.id)}" data-tab="${escapeHtml(p.id)}" role="tab" aria-controls="neSendPanel-${escapeHtml(p.id)}" aria-selected="false" tabindex="-1" title="${escapeHtml(p.name)} (${escapeHtml(TORRENT_CLIENT_LABELS[p.client] || p.client)})">
          ${marqueeHtml(escapeHtml(p.name), "ne-send-scope__name")}<span class="ne-send-scope__dot" title="Has its own settings for this send" hidden></span>
        </button>`,
          )
          .join("")}
      </div>
      <p class="ne-send-empty" id="neSendEmpty" hidden>Pick at least one client to send to.</p>
      ${allClientsPanelHtml({ single })}
      ${panelProfiles.map((p) => clientPanelHtml(prefs, p, { askQbt, single })).join("")}
      <div class="qbt-modal-hint">
        Your clients, categories, tags, labels and save paths are remembered for next time.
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
  const marquee = wireMarquee(modal);

  const closeBtn = modal.querySelector("#qbtModalCloseBtn");
  const cancelBtn = modal.querySelector("#qbtModalCancelBtn");
  const confirmBtn = modal.querySelector("#qbtModalConfirmBtn");
  const scope = modal.querySelector("#neSendScope");
  const emptyNote = modal.querySelector("#neSendEmpty");
  const allPanel = modal.querySelector("#neSendPanel-all");
  const summaryList = allPanel.querySelector(".ne-send-summary");
  const shared = {
    path: allPanel.querySelector("#neSendSavePathAll"),
    paused: allPanel.querySelector("[data-paused]"),
    sequential: allPanel.querySelector("[data-sequential]"),
    rename: allPanel.querySelector("[data-rename]"),
  };

  let chosen = [];
  let activeTab = "all";
  let wasMulti = false;
  let initialized = false;
  const summaryRows = new Map(); // profile id -> <li>, kept while animating out
  let refreshQueued = false;
  if (shared.rename) shared.rename.placeholder = "Each client's setting";

  const isMulti = () => chosen.length > 1;
  const sharedPath = () => (isMulti() ? shared.path.value.trim() : "");
  const sharedChoice = (select) => (isMulti() ? select.value : "");
  const sharedRenameTouched = () => isMulti() && shared.rename?.dataset.touched === "1";

  const scheduleRefresh = () => {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(() => {
      refreshQueued = false;
      if (modal.isConnected) refreshAll();
    });
  };

  const panels = new Map();
  for (const profile of panelProfiles) {
    const el = modal.querySelector(`[data-panel="${CSS.escape(profile.id)}"]`);
    panels.set(profile.id, {
      profile,
      el,
      path: wireSavePathField(el, prefs, profile, { onChange: scheduleRefresh }),
      paused: el.querySelector("[data-paused]"),
      sequential: el.querySelector("[data-sequential]"),
      rename: el.querySelector("[data-rename]"),
    });
  }

  // Whether a client has settings of its own for this send (only meaningful
  // next to "All clients").
  const isCustomized = (panel) =>
    isMulti() &&
    (panel.path.touched() ||
      !!panel.paused.value ||
      !!panel.sequential?.value ||
      panel.rename?.dataset.touched === "1");

  const effectivePaused = (panel) => {
    if (panel.paused.value) return panel.paused.value === "yes";
    const all = sharedChoice(shared.paused);
    return all ? all === "yes" : panel.profile.addPaused;
  };

  const effectiveSequential = (panel) => {
    if (panel.sequential?.value) return panel.sequential.value === "yes";
    const all = sharedChoice(shared.sequential);
    return all ? all === "yes" : panel.profile.sequential;
  };

  // Redraws what an untouched client field inherits, and the "same as" text.
  const refreshPanel = (panel) => {
    const multi = isMulti();
    const { profile } = panel;
    panel.path.refresh({ sharedPath: sharedPath() });

    const allPaused = sharedChoice(shared.paused);
    const inheritedPaused = allPaused ? allPaused === "yes" : profile.addPaused;
    panel.paused.options[0].textContent = multi
      ? `Same as all (${pausedText(inheritedPaused)})`
      : `Client's setting (${pausedText(profile.addPaused)})`;
    if (panel.sequential) {
      const allSeq = sharedChoice(shared.sequential);
      const inheritedSeq = allSeq ? allSeq === "yes" : profile.sequential;
      panel.sequential.options[0].textContent = multi
        ? `Same as all (${onOff(inheritedSeq)})`
        : `Client's setting (${onOff(profile.sequential)})`;
    }

    if (panel.rename) {
      const own = profile.useNyaaName ? singleTitle : "";
      if (panel.rename.dataset.touched !== "1") {
        // Alone, the field holds the client's own choice; next to "All
        // clients" it stays empty and says what it inherits.
        panel.rename.value = multi ? "" : own;
      }
      if (!multi) {
        panel.rename.placeholder = "Keep the torrent's own name";
      } else if (sharedRenameTouched()) {
        const name = shared.rename.value.trim();
        panel.rename.placeholder = `All clients: ${name || "keep the torrent's own name"}`;
      } else {
        panel.rename.placeholder = own
          ? `Client's setting: ${own}`
          : "Client's setting: keep the torrent's own name";
      }
    }

    const customized = isCustomized(panel);
    panel.el.querySelector("[data-panel-reset]").hidden = !customized;
    const dot = scope.querySelector(`[data-tab="${CSS.escape(profile.id)}"] .ne-send-scope__dot`);
    if (dot) dot.hidden = !customized;
  };

  const summaryParts = (panel) => {
    const parts = [];
    const { path, isDefault } = panel.path.effective(sharedPath());
    if (path) parts.push({ text: path, path: true, suffix: isDefault ? " (default)" : "" });
    else parts.push({ text: "Client's default folder", muted: true });

    const qbtBlock = panel.el.querySelector("[data-qbt-profile]");
    if (qbtBlock) {
      const category = qbtBlock.querySelector("[data-qbt-category]").value;
      const tags = checkedChipValues(qbtBlock.querySelector("[data-qbt-tags]"));
      if (category) parts.push({ text: `category ${category}` });
      if (tags.length) parts.push({ text: tags.length > 2 ? `${tags.length} tags` : `tags ${tags.join(", ")}` });
    }
    const labelBlock = panel.el.querySelector("[data-label-profile]");
    if (labelBlock) {
      const picked = checkedChipValues(labelBlock.querySelector("[data-label-checks]"));
      if (picked.length) parts.push({ text: `${picked.length === 1 ? "label" : "labels"} ${picked.join(", ")}` });
    }
    if (effectivePaused(panel)) parts.push({ text: "paused" });
    if (panel.sequential && effectiveSequential(panel)) parts.push({ text: "sequential" });
    return parts;
  };

  const fillSummaryRow = (row, profile) => {
    const panel = panels.get(profile.id);
    row.textContent = "";
    const main = document.createElement("span");
    main.className = "ne-send-summary__main";
    const name = document.createElement("span");
    name.className = "ne-send-summary__name";
    marqueeText(name, profile.name);
    main.append(name);
    const type = clientTypeLabel(profile);
    if (type) {
      const client = document.createElement("span");
      client.className = "ne-send-profile__client";
      client.textContent = type;
      main.append(client);
    }
    if (isCustomized(panel)) {
      const badge = document.createElement("span");
      badge.className = "ne-send-summary__badge";
      badge.textContent = "Own settings";
      main.append(badge);
    }

    const detail = document.createElement("span");
    detail.className = "ne-send-summary__detail ne-marquee";
    const detailText = document.createElement("span");
    detailText.className = "ne-marquee__inner";
    detail.append(detailText);
    summaryParts(panel).forEach((part, i) => {
      if (i) detailText.append(document.createTextNode(" · "));
      const span = document.createElement("span");
      span.textContent = part.text;
      if (part.muted) span.className = "is-muted";
      if (part.path) span.className = "ne-send-summary__path";
      detailText.append(span);
      if (part.suffix) {
        const suffix = document.createElement("span");
        suffix.className = "is-muted";
        suffix.textContent = part.suffix;
        detailText.append(suffix);
      }
    });

    const chevron = document.createElement("i");
    chevron.className = "fa fa-chevron-right ne-send-summary__chevron";
    chevron.setAttribute("aria-hidden", "true");
    row.append(main, detail, chevron);
    row.title = `${profile.name}
${detailText.textContent}`;
    // Rebuilt while hovered (say, a default folder just arrived): keep sliding.
    marquee.refresh(row);
  };

  // One row per ticked client, updated in place; rows for clients being
  // ticked or unticked slide in and out when `animate` is set.
  const renderSummary = ({ animate = false } = {}) => {
    const chosenIds = new Set(chosen.map((p) => p.id));
    for (const [id, li] of summaryRows) {
      if (chosenIds.has(id)) continue;
      toggleAnimated(li, false, {
        animate,
        onHidden: () => {
          li.remove();
          if (summaryRows.get(id) === li) summaryRows.delete(id);
        },
      });
    }
    // Profiles keep their settings order, so a new row goes before the next
    // ticked client's row that's already there.
    chosen.forEach((profile, index) => {
      let li = summaryRows.get(profile.id);
      if (!li) {
        li = document.createElement("li");
        li.className = "ne-send-summary__item";
        li.hidden = true;
        const wrap = document.createElement("div");
        wrap.className = "ne-send-summary__clip";
        const row = document.createElement("button");
        row.type = "button";
        row.className = "ne-send-summary__row ne-marquee-host";
        row.dataset.open = profile.id;
        row.setAttribute("aria-label", `Change settings for ${profile.name} only`);
        wrap.append(row);
        li.append(wrap);
        const next = chosen.slice(index + 1).map((p) => summaryRows.get(p.id)).find(Boolean);
        summaryList.insertBefore(li, next || null);
        summaryRows.set(profile.id, li);
      }
      fillSummaryRow(li.querySelector(".ne-send-summary__row"), profile);
      toggleAnimated(li, true, { animate });
    });
  };

  const showTab = (tab, { focus = false } = {}) => {
    activeTab = tab;
    const multi = isMulti();
    allPanel.hidden = !(multi && tab === "all");
    for (const [id, panel] of panels) {
      panel.el.hidden = !chosen.some((p) => p.id === id) || (multi ? tab !== id : false);
    }
    // With one client the strip is folding away (or gone): leave its tabs
    // exactly as they were rather than flashing the remaining client as
    // selected. They're brought up to date when the strip comes back.
    if (!multi) return;
    scope.querySelectorAll("[role='tab']").forEach((btn) => {
      const on = btn.dataset.tab === tab;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
      if (on && focus) btn.focus();
    });
  };

  function refreshAll({ animate = false } = {}) {
    for (const profile of chosen) refreshPanel(panels.get(profile.id));
    renderSummary({ animate });
  }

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
    chosen = selectedProfiles();
    const multi = isMulti();
    const chosenIds = new Set(chosen.map((p) => p.id));
    const anyQbt = chosen.some((p) => p.client === "qbittorrent");

    // Animate only what changes in place: tabs and rows while the tab strip
    // stays up, and the strip itself when going between one and several.
    const animateInside = initialized && wasMulti && multi;
    toggleAnimated(scope, multi, { animate: initialized });
    if (multi) {
      scope.querySelectorAll("[data-tab]").forEach((btn) => {
        if (btn.dataset.tab === "all") return;
        toggleAnimated(btn, chosenIds.has(btn.dataset.tab), { animate: animateInside });
      });
    }
    // The note gives way at once to the client that was just ticked.
    const noneChosen = chosen.length === 0;
    toggleAnimated(emptyNote, noneChosen, { animate: initialized && noneChosen });
    modal.querySelectorAll("[data-panel-head]").forEach((head) => {
      head.hidden = !multi;
    });
    allPanel.querySelector("[data-field='sequential']").hidden = !anyQbt;
    const sharedRenameField = allPanel.querySelector("[data-rename-field]");
    if (sharedRenameField) sharedRenameField.hidden = !anyQbt;

    // Going from one client to several lands on the overview; otherwise stay
    // on the open tab while it's still chosen.
    let tab = activeTab;
    if (chosen.length === 1) tab = chosen[0].id;
    else if (multi && (!wasMulti || (tab !== "all" && !chosenIds.has(tab)))) tab = "all";
    wasMulti = multi;
    // Rows only animate while the "All clients" list is on screen.
    refreshAll({ animate: animateInside && !allPanel.hidden });
    showTab(tab);
    confirmBtn.disabled = chosen.length === 0;
    initialized = true;
  };

  // Tabs: click, and arrow keys between the visible ones.
  scope.addEventListener("click", (e) => {
    const btn = e.target.closest("[role='tab']");
    if (btn) showTab(btn.dataset.tab);
  });
  scope.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const tabs = [...scope.querySelectorAll("[role='tab']:not([hidden]):not(.is-leaving)")];
    const index = tabs.findIndex((t) => t.dataset.tab === activeTab);
    let next = index;
    if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = tabs.length - 1;
    e.preventDefault();
    showTab(tabs[next].dataset.tab, { focus: true });
  });

  summaryList.addEventListener("click", (e) => {
    const row = e.target.closest("[data-open]");
    if (row) showTab(row.dataset.open, { focus: true });
  });

  modal.querySelectorAll("[data-panel-reset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const panel = panels.get(btn.closest("[data-panel]").dataset.panel);
      panel.paused.value = "";
      if (panel.sequential) panel.sequential.value = "";
      if (panel.rename) delete panel.rename.dataset.touched;
      panel.path.reset();
      refreshPanel(panel);
    });
  });

  modal.querySelectorAll("[data-rename]").forEach((input) => {
    input.addEventListener("input", () => {
      input.dataset.touched = "1";
    });
  });
  modal.querySelectorAll("[data-use-title]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = btn.closest("[data-rename-field]").querySelector("[data-rename]");
      input.value = singleTitle;
      input.dataset.touched = "1";
      input.focus();
      scheduleRefresh();
    });
  });

  modal.querySelectorAll("[data-label-checks][data-single]").forEach((list) => {
    wireChipList(list, { single: true });
  });

  // Anything typed or picked can change what's inherited or summarized.
  modal.addEventListener("input", scheduleRefresh);
  modal.addEventListener("change", (e) => {
    if (e.target.closest("#neSendProfiles")) syncFields();
    else scheduleRefresh();
  });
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
    chosen = selectedProfiles();
    if (!chosen.length) return;
    const multi = isMulti();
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
    const plan = {
      profiles: chosen,
      qbt,
      labels,
      askedQbt,
      askedLabels,
      perProfile: {},
      rememberPaths: {},
    };
    // "All clients" values apply to every chosen client without its own.
    if (multi) {
      if (sharedPath()) plan.savePath = sharedPath();
      if (shared.paused.value) plan.paused = shared.paused.value === "yes";
      if (shared.sequential.value) plan.sequential = shared.sequential.value === "yes";
      if (sharedRenameTouched()) plan.rename = shared.rename.value.trim();
    }
    for (const profile of chosen) {
      const panel = panels.get(profile.id);
      const own = {};
      if (panel.path.touched()) {
        own.savePath = panel.path.value();
        plan.rememberPaths[profile.id] = own.savePath;
      }
      if (panel.paused.value) own.paused = panel.paused.value === "yes";
      if (panel.sequential?.value) own.sequential = panel.sequential.value === "yes";
      if (panel.rename && (!multi || panel.rename.dataset.touched === "1")) {
        own.rename = panel.rename.value.trim();
      }
      if (Object.keys(own).length) plan.perProfile[profile.id] = own;
    }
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
