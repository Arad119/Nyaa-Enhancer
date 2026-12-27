import { isNyaaSite } from "../shared/domains.js";

// Set per tab: the text belongs to the tab it was set for, whichever tab is
// in front. `url` is undefined for sites the extension has no access to.
export async function updateBadge(tabId, url) {
  const text = isNyaaSite(url) ? "On" : "";
  try {
    if (text) await chrome.action.setBadgeBackgroundColor({ tabId, color: "#4CAF50" });
    await chrome.action.setBadgeText({ tabId, text });
  } catch {
    // The tab closed in the meantime.
  }
}

export function updatePopupState() {
  chrome.action.enable();
  chrome.action.setPopup({ popup: "popup/popup.html" });
}

export function initBadgeListeners() {
  chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    updatePopupState();
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab) updateBadge(tabId, tab.url);
  });

  // Leaving Nyaa for a site without access reports only the status, not the
  // address, so both are watched.
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (!changeInfo.url && !changeInfo.status) return;
    updateBadge(tabId, tab.url);
    updatePopupState();
  });
}
