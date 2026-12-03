import {
  buildNyaaMagnetUrl,
  getTorrentDownloadUrl,
  getTorrentViewUrl,
} from "../../../shared/urls.js";
import { showNotification } from "../../core/notifications.js";
import { sendTorrents } from "../send-to-client/index.js";
import { recordHistoryAction } from "./index.js";

export async function resolveHistoryMagnetUrl(event) {
  const fromHash = buildNyaaMagnetUrl(event.hash, event.title);
  if (fromHash) return fromHash;

  try {
    const response = await fetch(getTorrentViewUrl(event.id), {
      credentials: "include",
    });
    if (!response.ok) return "";
    const html = await response.text();
    const match = html.match(/href="(magnet:[^"]+)"/i);
    return match ? match[1].replace(/&amp;/g, "&") : "";
  } catch (error) {
    console.error("Nyaa Enhancer: failed to resolve magnet from history", error);
    return "";
  }
}

export async function copyHistoryMagnet(event) {
  const magnetUrl = await resolveHistoryMagnetUrl(event);
  if (!magnetUrl) {
    showNotification("Couldn't find a magnet link for this torrent.", false);
    return;
  }
  try {
    await navigator.clipboard.writeText(magnetUrl);
    recordHistoryAction("save", event);
    showNotification("Magnet link copied to clipboard!", true);
  } catch (error) {
    console.error("Failed to copy magnet:", error);
    showNotification("Failed to copy magnet link", false);
  }
}

export async function downloadHistoryTorrent(event) {
  const url = getTorrentDownloadUrl(event.id);
  try {
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const filename = `${String(event.title || event.id)
      .replace(/[<>:"/\\|?*]+/g, " ")
      .trim()
      .slice(0, 80) || event.id}.torrent`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(link.href);
    recordHistoryAction("download", event);
    showNotification("Torrent file downloaded.", true);
  } catch (error) {
    console.error("Failed to download torrent from history:", error);
    showNotification("Failed to download torrent file.", false);
  }
}

export async function sendHistoryTorrent(event) {
  const magnetUrl = await resolveHistoryMagnetUrl(event);
  if (!magnetUrl) {
    showNotification("Couldn't find a magnet link for this torrent.", false);
    return;
  }

  // History doesn't record whether an item is from Nyaa or Sukebei, and the
  // two number their torrents separately, so a .torrent URL built from this
  // page's site could be a different torrent. The magnet is always right.
  await sendTorrents([
    {
      magnetUrl,
      torrentUrl: "",
      title: event.title || "",
      historyItem: event,
    },
  ]);
}
