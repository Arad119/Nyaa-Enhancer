import {
  PREFS_EXPORT_FORMAT,
  PREFS_EXPORT_VERSION,
  exportPreferences,
  getPreferences,
  importPreferences,
  loadStoredPreferences,
  normalizeSendSavePathProfiles,
  resetPreferences,
  savePreferences,
} from "../../../shared/prefs.js";
import {
  isExtensionPage,
  sendMessageToNyaaTabs,
} from "../../../shared/domains.js";
import { getCurrentNyaaSite, setNyaaOriginFallback } from "../../../shared/urls.js";
import {
  TORRENT_CLIENTS,
  TORRENT_CLIENT_LABELS,
  TORRENT_PROFILES_MAX,
  TORRENT_PROFILE_NAME_MAX,
  createTorrentProfileId,
  defaultTorrentProfileName,
  getDefaultTorrentProfiles,
  cleanClientLabel,
  getLabelLists,
  getQbtLists,
  getTorrentProfilePassword,
  getTorrentProfiles,
  hasLabelProfile,
  hasQbtProfile,
  isAutoTorrentProfileName,
  normalizeClientLabelLists,
  normalizeQbtProfileLists,
  normalizeTorrentPasswords,
  normalizeTorrentProfile,
  normalizeTorrentProfiles,
  withLabelLists,
  withQbtLists,
} from "../../../shared/torrent-profiles.js";
import {
  CLIENT_STATUS_REFRESH_OPTIONS,
  normalizeClientStatusRefresh,
} from "../../features/client-status/index.js";
import { showNotification } from "../../core/notifications.js";
import { NE_DEFAULT_HIGHLIGHT_COLOR, checkMonitoredUsers, escapeHtml, getHighlightRules, handleSettingChange, normalizeHighlightColor } from "../../internal.js";
import {
  MONITOR_CHECK_OPTIONS,
  MONITOR_SITES,
  MONITOR_SITE_LABELS,
  addKeywordMonitor,
  addUserMonitor,
  getMonitorPageUrl,
  isMonitorMuted,
  keywordScopeFieldsHtml,
  loadMonitorData,
  monitorDisplayName,
  monitorScopeLabel,
  moveMonitor,
  mutedLabel,
  normalizeMonitorCheckMinutes,
  openMonitorEditor,
  openMonitorModal,
  readKeywordScopeFields,
  removeMonitor,
  runMonitorChecks,
  stateOf,
  wireKeywordScopeFields,
} from "../../features/monitoring/index.js";
import {
  KEYBOARD_ACTIONS,
  comboFromEvent,
  formatCombo,
  getDisabledShortcuts,
  getShortcutBindings,
} from "../../features/keyboard-shortcuts/index.js";
import { keywordMatchesTitle, regexKeywordError } from "../../core/release.js";
import { trapFocus } from "../../core/focus-trap.js";
import { renderChipList } from "../../core/chips.js";
import { findMatchingHighlightRule } from "../../features/highlights/index.js";
import { NAVBAR_VISIBILITY_TOGGLES } from "../../features/navbar/index.js";
import { clearSimilarCaches, formatSimilarCacheBytes, getBytesInUse, getSimilarCacheUsage, isSimilarCacheKey } from "../../features/similar/cache.js";
import { XEM_ALL_NAMES_STORAGE_KEYS, clearXemNameCache } from "../../features/quick-search/index.js";
import { ANIMETOSHO_LOOKUP_CACHE_KEY, clearAnimetoshoLookupCache, isAnimetoshoCacheKey } from "../../features/animetosho/cache.js";
import {
  CLOUD_SYNC_CHECK_OPTIONS,
  CLOUD_SYNC_STATE_KEY,
  cloudSyncErrorMessage,
  normalizeCloudSyncCheckMinutes,
  validateWebdavUrl,
} from "../../../shared/webdav.js";
import {
  HISTORY_MAX_EVENTS_MAX,
  HISTORY_MAX_EVENTS_MIN,
  clearHistory,
  importHistoryState,
  loadHistoryState,
  neNormalizeHistoryMaxEvents,
} from "../../features/history/store.js";

// ── Settings Page ───────────────────────────────────────────────────────────

// Sections are grouped in the sidebar (and in the page, which follows the
// same order) so the list stays scannable as it grows.
export const NE_SETTINGS_NAV_GROUPS = [
  {
    id: "general",
    icon: "fa-cog",
    accent: "#5c7cfa",
    label: "General",
    items: [
      { id: "ne-settings-interface", label: "Interface", icon: "fa-sliders" },
      { id: "ne-settings-navbar", label: "Navbar", icon: "fa-bars" },
      { id: "ne-settings-shortcuts", label: "Keyboard Shortcuts", icon: "fa-keyboard-o" },
      { id: "ne-settings-download", label: "Download", icon: "fa-download" },
      { id: "ne-settings-features", label: "Additional Features", icon: "fa-star" },
    ],
  },
  {
    id: "browsing",
    icon: "fa-compass",
    accent: "#15aabf",
    label: "Browsing",
    items: [
      { id: "ne-settings-filters", label: "Filters", icon: "fa-filter" },
      { id: "ne-settings-highlights", label: "Highlights", icon: "fa-paint-brush" },
      { id: "ne-settings-quicksearch", label: "Quick Search", icon: "fa-search" },
      { id: "ne-settings-autoload", label: "Auto-load", icon: "fa-bolt" },
      { id: "ne-settings-view", label: "View Page", icon: "fa-file-text-o" },
      { id: "ne-settings-similar", label: "Similar Anime", icon: "fa-random" },
    ],
  },
  {
    id: "tracking",
    icon: "fa-eye",
    accent: "#f08c00",
    label: "Monitoring & History",
    items: [
      { id: "ne-settings-monitoring", label: "Monitoring", icon: "fa-bell" },
      { id: "ne-settings-history", label: "History", icon: "fa-history" },
    ],
  },
  {
    id: "clients",
    icon: "fa-cloud-download",
    accent: "#40c057",
    label: "Torrent clients",
    items: [
      { id: "ne-settings-clients", label: "Torrent Clients", icon: "fa-cloud-upload" },
      { id: "ne-settings-qbt", label: "qBittorrent", icon: "fa-tags" },
      { id: "ne-settings-transmission", label: "Transmission", icon: "fa-tags" },
      { id: "ne-settings-deluge", label: "Deluge", icon: "fa-tags" },
    ],
  },
  {
    id: "sites",
    icon: "fa-globe",
    accent: "#be4bdb",
    label: "Other sites",
    items: [
      { id: "ne-settings-animetosho", label: "AnimeTosho", icon: "fa-external-link" },
      { id: "ne-settings-amenzb", label: "ameNZB", icon: "fa-external-link" },
      { id: "ne-settings-nekobt", label: "nekoBT", icon: "fa-external-link" },
      { id: "ne-settings-tsukihime", label: "Tsukihime", icon: "fa-external-link" },
    ],
  },
  {
    id: "data",
    icon: "fa-archive",
    accent: "#fa5252",
    label: "Your data",
    items: [
      { id: "ne-settings-cloud", label: "Cloud Sync", icon: "fa-cloud" },
      { id: "ne-settings-backup", label: "Backup & Reset", icon: "fa-database" },
      { id: "ne-settings-cache", label: "Cache", icon: "fa-hdd-o" },
      { id: "ne-settings-privacy", label: "Privacy", icon: "fa-shield" },
    ],
  },
];

export const NE_SETTINGS_NAV_SECTIONS = NE_SETTINGS_NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, group: group.id })),
);

export function neSettingsCreateToggleRow(settingKey, label, hint = "", dependsOn = null) {
  const row = document.createElement("div");
  row.className = "ne-settings-row";
  if (dependsOn) row.dataset.dependsOn = dependsOn;
  row.innerHTML = `
    <div class="ne-settings-row__info">
      <span class="ne-settings-row__label">${label}</span>
      ${hint ? `<span class="ne-settings-row__hint">${hint}</span>` : ""}
    </div>
    <button type="button" class="ne-settings-toggle is-off" data-setting="${settingKey}" role="switch" aria-checked="false">
      <span class="ne-settings-toggle__thumb"></span>
    </button>
  `;
  return row;
}

export function neSettingsNormalizeShowMoreUntilVisible(value) {
  const parsed = parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 150;
  return Math.min(1000, parsed);
}

export const NE_SETTINGS_AUTOLOAD_DELAY_DEFAULT_SEC = 2.5;
export const NE_SETTINGS_AUTOLOAD_DELAY_MIN_SEC = 0.1;
export const NE_SETTINGS_AUTOLOAD_DELAY_MAX_SEC = 60;

export function neSettingsNormalizeShowMoreAutoDelaySeconds(value) {
  const parsed = parseFloat(value);
  if (!Number.isFinite(parsed)) return NE_SETTINGS_AUTOLOAD_DELAY_DEFAULT_SEC;
  const clamped = Math.min(
    NE_SETTINGS_AUTOLOAD_DELAY_MAX_SEC,
    Math.max(NE_SETTINGS_AUTOLOAD_DELAY_MIN_SEC, parsed),
  );
  return Math.round(clamped * 10) / 10;
}

export function neSettingsShowMoreAutoDelaySecondsToMs(seconds) {
  return Math.round(neSettingsNormalizeShowMoreAutoDelaySeconds(seconds) * 1000);
}

export function neSettingsShowMoreAutoDelayMsToSeconds(ms) {
  const parsed = Number(ms);
  if (!Number.isFinite(parsed)) return NE_SETTINGS_AUTOLOAD_DELAY_DEFAULT_SEC;
  return neSettingsNormalizeShowMoreAutoDelaySeconds(parsed / 1000);
}

export async function neSettingsSave(settingKey, value) {
  try {
    if (settingKey === "changelogDismissed") {
      await savePreferences({
        changelogDismissed: !value,
        tempDismissed: !value,
      });
    } else {
      await savePreferences({ [settingKey]: value });
    }
  } catch {
    return false;
  }
  try {
    if (!isExtensionPage()) {
      await handleSettingChange(settingKey, value);
    }
    await sendMessageToNyaaTabs({
      type: "settingChanged",
      setting: settingKey,
      value,
    });
  } catch (error) {
    console.error("[Nyaa Enhancer] Failed to broadcast setting change.", error);
  }
  return true;
}

export function neSettingsSyncToggleVisual(toggle, checked) {
  if (!toggle) return;
  const isOn = !!checked;
  toggle.setAttribute("aria-checked", String(isOn));
  toggle.classList.toggle("is-on", isOn);
  toggle.classList.toggle("is-off", !isOn);
}

export function neSettingsSetToggleState(settingKey, checked) {
  const toggle = document.querySelector(
    `.ne-settings-page [data-setting="${settingKey}"]`,
  );
  neSettingsSyncToggleVisual(toggle, checked);
}

export function neSettingsUpdateDependentRows(buttonsEnabled) {
  document
    .querySelectorAll(".ne-settings-page [data-depends-on='showButtons']")
    .forEach((row) => {
      row.classList.toggle("is-disabled", !buttonsEnabled);
    });
}

export function neSettingsUpdateAutoLoadSection(enabled) {
  const on = enabled !== false;
  document
    .querySelectorAll(".ne-settings-page [data-depends-on='showAutoLoad']")
    .forEach((el) => {
      el.classList.toggle("is-disabled", !on);
      el.querySelectorAll("button, input").forEach((control) => {
        if (control.classList.contains("ne-settings-toggle") && control.dataset.setting === "showAutoLoad") {
          return;
        }
        control.disabled = !on;
      });
    });
}

export function neSettingsUpdateScreenshotInputs(enabled) {
  const hover = document.getElementById("ne-sp-hover-delay");
  const slide = document.getElementById("ne-sp-slide-delay");
  const disclaimer = document.getElementById("ne-sp-disclaimer");
  if (hover) hover.disabled = !enabled;
  if (slide) slide.disabled = !enabled;
  if (disclaimer) disclaimer.classList.toggle("is-visible", !!enabled);
}

export function neSettingsUpdateAmeNZBState(hasApiKey) {
  document
    .querySelectorAll(".ne-settings-page [data-depends-on='ameNZBApiKey']")
    .forEach((row) => {
      row.classList.toggle("is-disabled", !hasApiKey);
      const toggle = row.querySelector(".ne-settings-toggle");
      if (toggle) toggle.disabled = !hasApiKey;
    });
}

export function neSettingsUpdateAmeNZBQuota(prefs) {
  const el = document.getElementById("ne-amenzb-request-count");
  if (!el) return;
  const todayUTC = new Date().toISOString().slice(0, 10);
  const todayCount =
    prefs.ameNZBRequestDate === todayUTC ? prefs.ameNZBRequestCount : 0;
  el.textContent = `${todayCount.toLocaleString()} / 10,000`;
}

export function neSettingsWireToggles() {
  document.querySelectorAll(".ne-settings-page .ne-settings-toggle[data-setting]").forEach((toggle) => {
    toggle.addEventListener("click", async () => {
      if (toggle.disabled) return;
      const settingKey = toggle.dataset.setting;
      const newState = toggle.getAttribute("aria-checked") !== "true";
      toggle.disabled = true;
      const saved = await neSettingsSave(settingKey, newState);
      toggle.disabled = false;
      if (!saved) return;

      neSettingsSyncToggleVisual(toggle, newState);

      if (settingKey === "showButtons") {
        neSettingsUpdateDependentRows(newState);
      }
      if (settingKey === "showAutoLoad") {
        neSettingsUpdateAutoLoadSection(newState);
      }
      if (settingKey === "screenshotPreviewEnabled") {
        neSettingsUpdateScreenshotInputs(newState);
      }
      if (settingKey === "showSimilarSection") {
        neSettingsUpdateSimilarVibeInputs(newState);
      }
      if (settingKey === "similarUseTmdbRecs") {
        neSettingsUpdateSimilarTmdbDisclaimer(newState);
      }
      if (settingKey === "keyboardShortcutsEnabled") {
        neSettingsUpdateShortcutsSection(newState);
      }
    });
  });
}

function neSettingsNormalizeSearch(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const NE_SETTINGS_SEARCH_SELECTORS = [
  ".ne-settings-section__title",
  ".ne-settings-row__label",
  ".ne-settings-subsection__title",
  ".ne-settings-field > label",
  ".ne-settings-monitor-tab",
].join(", ");

function neSettingsSearchableText(section) {
  const parts = [];
  const navLabel =
    NE_SETTINGS_NAV_SECTIONS.find((item) => item.id === section.id)?.label || "";
  if (navLabel) parts.push(navLabel);
  section.querySelectorAll(NE_SETTINGS_SEARCH_SELECTORS).forEach((el) => {
    const text = el.textContent || "";
    if (text) parts.push(text);
  });
  return parts.join(" ");
}

export function neSettingsApplySearch(rawQuery) {
  const page = document.querySelector(".ne-settings-page");
  if (!page) return;

  const query = neSettingsNormalizeSearch(rawQuery);
  const clearBtn = document.getElementById("ne-settings-search-clear");
  const status = document.getElementById("ne-settings-search-status");
  const empty = document.getElementById("ne-settings-search-empty");
  if (clearBtn) clearBtn.hidden = !query;

  const sections = [...page.querySelectorAll(".ne-settings-section")];
  let visibleCount = 0;

  sections.forEach((section) => {
    section.classList.remove("ne-settings-search-hidden");
    if (section.hidden) return;
    if (!query) {
      visibleCount += 1;
      return;
    }

    const matches = neSettingsNormalizeSearch(
      neSettingsSearchableText(section),
    ).includes(query);
    section.classList.toggle("ne-settings-search-hidden", !matches);
    if (matches) visibleCount += 1;
  });

  neSettingsSyncNavVisibility();

  page.classList.toggle(
    "ne-settings-search-no-results",
    !!query && visibleCount === 0,
  );

  if (empty) {
    empty.hidden = !query || visibleCount > 0;
    if (!empty.hidden) {
      empty.textContent = `No settings match “${String(rawQuery || "").trim()}”.`;
    }
  }

  if (status) {
    if (!query || visibleCount === 0) {
      status.textContent = "";
      return;
    }
    status.textContent = `${visibleCount} section${visibleCount === 1 ? "" : "s"}`;
  }
}

// Hides sidebar links, jump-menu options and group headings for sections
// that are hidden (no qBittorrent client) or filtered out by the search.
export function neSettingsSyncNavVisibility() {
  const page = document.querySelector(".ne-settings-page");
  if (!page) return;
  const isShown = (id) => {
    const section = document.getElementById(id);
    return (
      !!section &&
      !section.hidden &&
      !section.classList.contains("ne-settings-search-hidden")
    );
  };
  page.querySelectorAll(".ne-settings-nav__link").forEach((link) => {
    link.classList.toggle("ne-settings-search-hidden", !isShown(link.dataset.target));
  });
  page.querySelectorAll("#ne-settings-jump option").forEach((option) => {
    option.hidden = !isShown(option.value);
    option.disabled = option.hidden;
  });
  NE_SETTINGS_NAV_GROUPS.forEach((group) => {
    const anyShown = group.items.some((item) => isShown(item.id));
    page
      .querySelectorAll(`[data-group="${group.id}"].ne-settings-nav__group, .ne-settings-group-heading[data-group="${group.id}"]`)
      .forEach((el) => el.classList.toggle("ne-settings-search-hidden", !anyShown));
    page
      .querySelectorAll(`#ne-settings-jump optgroup[label="${group.label}"]`)
      .forEach((el) => {
        el.hidden = !anyShown;
      });
  });
}

// The intro's "What's in the popup?" note: shows on hover or keyboard focus
// (CSS), and a click or tap pins it open until Escape or a click elsewhere.
export function neSettingsWireInfo() {
  const wrap = document.querySelector(".ne-settings-info");
  const btn = wrap?.querySelector(".ne-settings-info__btn");
  if (!wrap || !btn) return;
  const setOpen = (open) => {
    wrap.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", () => {
    const open = !wrap.classList.contains("is-open");
    setOpen(open);
    // Closing with a click hides it even while still hovered.
    wrap.classList.toggle("is-dismissed", !open);
  });
  document.addEventListener("click", (event) => {
    if (wrap.classList.contains("is-open") && !wrap.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!wrap.classList.contains("is-open") && !wrap.contains(document.activeElement)) return;
    setOpen(false);
    wrap.classList.add("is-dismissed");
  });
  // Escape also hides the hover/focus copy until the pointer or focus leaves.
  const undismiss = () => wrap.classList.remove("is-dismissed");
  wrap.addEventListener("mouseleave", undismiss);
  wrap.addEventListener("focusout", undismiss);
}

export function neSettingsWireSearch() {
  const input = document.getElementById("ne-settings-search");
  const clearBtn = document.getElementById("ne-settings-search-clear");
  if (!input) return;

  // While searching, every sidebar group with a match stays open.
  const apply = () => {
    neSettingsApplySearch(input.value);
    document
      .querySelector(".ne-settings-page")
      ?.classList.toggle("ne-settings-is-searching", !!input.value.trim());
  };
  input.addEventListener("input", apply);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (input.value) {
      event.preventDefault();
      input.value = "";
      apply();
      return;
    }
    input.blur();
  });
  clearBtn?.addEventListener("click", () => {
    input.value = "";
    input.focus();
    apply();
  });
}

// The highlighted nav link follows the section under a reading line near the
// top of the window. After a nav click it stays on the clicked section until
// the user scrolls themselves (sections near the bottom can't always reach
// the top, and the smooth scroll passes other sections on the way).
const NE_SETTINGS_NAV_READING_LINE = 0.25;
const NE_SETTINGS_NAV_SCROLL_SETTLE_MS = 150;

export function neSettingsWireNav() {
  const navLinks = [...document.querySelectorAll(".ne-settings-nav__link")];
  if (!navLinks.length) return;

  let clickedTarget = "";
  let autoScrolling = false;
  let settleTimer = 0;
  let frame = 0;

  const nav = document.querySelector(".ne-settings-nav");
  const jump = document.getElementById("ne-settings-jump");

  // Groups fold open like an accordion: the one holding the section you're
  // on opens and the others close, so the sidebar fits without scrolling.
  // Headers can still open or close any group by hand.
  const groups = [...document.querySelectorAll(".ne-settings-nav__group")];
  const setGroupOpen = (group, open) => {
    group.classList.toggle("is-open", open);
    group.querySelector(".ne-settings-nav__heading")?.setAttribute("aria-expanded", String(open));
  };
  groups.forEach((group) => {
    group.querySelector(".ne-settings-nav__heading")?.addEventListener("click", () => {
      setGroupOpen(group, !group.classList.contains("is-open"));
    });
  });
  let activeGroup = null;

  const setActive = (id) => {
    const group = navLinks
      .find((link) => link.dataset.target === id)
      ?.closest(".ne-settings-nav__group");
    if (group && group !== activeGroup) {
      activeGroup = group;
      groups.forEach((g) => {
        g.classList.toggle("has-active", g === group);
        setGroupOpen(g, g === group);
      });
    }
    navLinks.forEach((link) => {
      const active = link.dataset.target === id;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
      // Keeps the active link in view inside the sidebar's own scroll area,
      // without moving the page.
      if (active && nav && nav.scrollHeight > nav.clientHeight) {
        const top =
          link.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
        if (top < nav.scrollTop + 8) nav.scrollTop = Math.max(0, top - 40);
        else if (top + link.offsetHeight > nav.scrollTop + nav.clientHeight - 8) {
          nav.scrollTop = top + link.offsetHeight - nav.clientHeight + 40;
        }
      }
    });
    if (jump && jump.value !== id) jump.value = id;
  };

  const goTo = (id) => {
    const section = document.getElementById(id);
    if (!section) return;
    clickedTarget = id;
    autoScrolling = true;
    setActive(clickedTarget);
    // If the page doesn't need to move, no scroll events arrive at all.
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      autoScrolling = false;
    }, NE_SETTINGS_NAV_SCROLL_SETTLE_MS * 3);
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  jump?.addEventListener("change", () => goTo(jump.value));

  const visibleSections = () =>
    NE_SETTINGS_NAV_SECTIONS.map((item) => document.getElementById(item.id)).filter(
      (section) =>
        section &&
        !section.hidden &&
        !section.classList.contains("ne-settings-search-hidden") &&
        section.getClientRects().length > 0,
    );

  const updateFromScroll = () => {
    frame = 0;
    if (clickedTarget) return;
    const sections = visibleSections();
    if (!sections.length) return;
    const line = window.innerHeight * NE_SETTINGS_NAV_READING_LINE;
    let current = sections[0];
    for (const section of sections) {
      if (section.getBoundingClientRect().top > line) break;
      current = section;
    }
    setActive(current.id);
  };

  // Ends the "clicked" state once the click's own smooth scroll has stopped
  // and the user scrolls again.
  const onScroll = () => {
    if (autoScrolling) {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        autoScrolling = false;
      }, NE_SETTINGS_NAV_SCROLL_SETTLE_MS);
      return;
    }
    clickedTarget = "";
    if (!frame) frame = requestAnimationFrame(updateFromScroll);
  };

  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      goTo(link.dataset.target);
    });
  });

  // Scrolling by hand during the click's smooth scroll takes over at once.
  const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
  const userTookOver = () => {
    autoScrolling = false;
    clearTimeout(settleTimer);
  };
  window.addEventListener("wheel", userTookOver, { passive: true });
  window.addEventListener("touchmove", userTookOver, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (SCROLL_KEYS.has(event.key) && !event.target.closest?.("input, textarea, select")) {
      userTookOver();
    }
  });

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", () => {
    if (!frame) frame = requestAnimationFrame(updateFromScroll);
  });
  updateFromScroll();
}

export async function neSettingsLoadValues() {
  const prefs = await loadStoredPreferences();

  const boolSettings = {
    useDisplayName: prefs.useDisplayName,
    useZip: prefs.useZip,
    showButtons: prefs.showButtons,
    showQuickFilter: prefs.showQuickFilter,
    showMagnetButtons: prefs.showMagnetButtons,
    showSendButtons: prefs.showSendButtons,
    showMonitorButtons: prefs.showMonitorButtons,
    showScrollToTop: prefs.showScrollToTop !== false,
    showFilterNotifications: prefs.showFilterNotifications,
    showFiltersPanel: prefs.showFiltersPanel !== false,
    showAutoLoad: prefs.showAutoLoad !== false,
    showMoreAutoEnabled: !!prefs.showMoreAutoEnabled,
    hideComments: prefs.hideComments,
    improvedFileList: prefs.improvedFileList,
    copyTorrentTitle: prefs.copyTorrentTitle,
    copyTorrentInfoHash: prefs.copyTorrentInfoHash,
    showATLinks: prefs.showATLinks,
    showATComments: prefs.showATComments,
    showATScreenshotsSection: prefs.showATScreenshotsSection,
    showATFileInfoSection: prefs.showATFileInfoSection,
    showATAttachmentsSection: prefs.showATAttachmentsSection,
    atRecheckMissing: prefs.atRecheckMissing !== false,
    showNekoBTLinks: prefs.showNekoBTLinks,
    showNekoBTSection: prefs.showNekoBTSection,
    showNekoBTFullLangNames: prefs.showNekoBTFullLangNames,
    showTsukihimeLinks: prefs.showTsukihimeLinks,
    showTsukihimeSection: prefs.showTsukihimeSection,
    showSimilarSection: prefs.showSimilarSection !== false,
    similarUseTmdbRecs: !!prefs.similarUseTmdbRecs,
    similarOpenAccordions: !!prefs.similarOpenAccordions,
    similarCardDetailsEnabled: prefs.similarCardDetailsEnabled !== false,
    similarOpenQuickSearch: !!prefs.similarOpenQuickSearch,
    showAmeNZBLinks: prefs.showAmeNZBLinks,
    showAmeNZBSection: prefs.showAmeNZBSection,
    screenshotPreviewEnabled: prefs.screenshotPreviewEnabled,
    showSeaDex: prefs.showSeaDex,
    prioritizeSeaDexHighlights: prefs.prioritizeSeaDexHighlights !== false,
    showChangelogNav: prefs.showChangelogNav,
    showNavbarUpload: prefs.showNavbarUpload !== false,
    showNavbarInfo: prefs.showNavbarInfo !== false,
    showNavbarRss: prefs.showNavbarRss !== false,
    showNavbarTwitter: prefs.showNavbarTwitter !== false,
    showNavbarFap: prefs.showNavbarFap !== false,
    showNavbarFilter: prefs.showNavbarFilter !== false,
    showNavbarCategory: prefs.showNavbarCategory !== false,
    showNavbarAccount: prefs.showNavbarAccount !== false,
    historyEnabled: !!prefs.historyEnabled,
    qbtPromptOnSend: prefs.qbtPromptOnSend !== false,
    torrentClientPromptProfiles: prefs.torrentClientPromptProfiles !== false,
    showClientStatus: !!prefs.showClientStatus,
    keyboardShortcutsEnabled: prefs.keyboardShortcutsEnabled !== false,
    cloudSyncEnabled: !!prefs.cloudSyncEnabled,
    cloudSyncIncludeCredentials: !!prefs.cloudSyncIncludeCredentials,
    cloudSyncIncludeHistory: !!prefs.cloudSyncIncludeHistory,
  };

  Object.entries(boolSettings).forEach(([key, value]) => {
    neSettingsSetToggleState(key, value);
  });

  neSettingsSetToggleState("changelogDismissed", !prefs.changelogDismissed);

  neSettingsUpdateDependentRows(prefs.showButtons);
  neSettingsUpdateAutoLoadSection(prefs.showAutoLoad !== false);
  neSettingsUpdateScreenshotInputs(prefs.screenshotPreviewEnabled);
  neSettingsUpdateAmeNZBState(!!prefs.ameNZBApiKey);
  neSettingsUpdateAmeNZBQuota(prefs);

  const hoverInput = document.getElementById("ne-sp-hover-delay");
  const slideInput = document.getElementById("ne-sp-slide-delay");
  if (hoverInput) hoverInput.value = prefs.screenshotPreviewHoverDelay;
  if (slideInput) slideInput.value = prefs.screenshotPreviewSlideDelay;
  const historyMaxInput = document.getElementById("ne-history-max-events");
  if (historyMaxInput) {
    historyMaxInput.value = String(
      neNormalizeHistoryMaxEvents(prefs.historyMaxEvents),
    );
  }
  const animeProvider = document.getElementById("ne-quicksearch-provider");
  if (animeProvider) {
    animeProvider.value =
      prefs.quickSearchAnimeProvider === "tmdb" ? "tmdb" : "tenrai";
  }
  const showMoreUntil = document.getElementById("ne-show-more-until-visible");
  if (showMoreUntil) {
    showMoreUntil.value = String(
      neSettingsNormalizeShowMoreUntilVisible(prefs.showMoreUntilVisible),
    );
  }
  const showMoreDelay = document.getElementById("ne-show-more-auto-delay");
  if (showMoreDelay) {
    showMoreDelay.value = String(
      neSettingsShowMoreAutoDelayMsToSeconds(prefs.showMoreAutoDelayMs),
    );
  }
  neSettingsSetVibeMix(
    prefs.similarVibeGenreWeight,
    prefs.similarVibeTagWeight,
    prefs.similarVibeStudioWeight,
  );
  neSettingsUpdateSimilarVibeInputs(prefs.showSimilarSection !== false);
  neSettingsUpdateSimilarTmdbDisclaimer(!!prefs.similarUseTmdbRecs);

  const qbtSection = document.getElementById("ne-settings-qbt");
  if (qbtSection) {
    qbtSection.hidden = !hasQbtProfile(prefs);
  }

  if (hasQbtProfile(prefs)) {
    neSettingsLoadQbtCategoryTagSettings(prefs);
  }
  for (const client of NE_LABEL_CLIENTS) {
    const section = document.getElementById(`ne-settings-${client}`);
    const has = hasLabelProfile(prefs, client);
    if (section) section.hidden = !has;
    if (has) neSettingsLoadLabelSection(prefs, client);
  }
  neSettingsDisplayClientProfiles(prefs);
  neSettingsRenderShortcuts(prefs);
  const statusRefresh = document.getElementById("ne-client-status-refresh");
  if (statusRefresh) {
    statusRefresh.value = String(normalizeClientStatusRefresh(prefs.clientStatusRefreshSeconds));
  }

  const monitorInterval = document.getElementById("ne-monitor-interval");
  if (monitorInterval) {
    monitorInterval.value = String(normalizeMonitorCheckMinutes(prefs.monitorCheckMinutes));
  }

  neSettingsDisplayHighlightKeywords(prefs.highlightKeywords || []);
  await neSettingsLoadMonitoringLists();

  const searchInput = document.getElementById("ne-settings-search");
  if (searchInput?.value) neSettingsApplySearch(searchInput.value);
  else neSettingsSyncNavVisibility();
}

export function neSettingsFormatTimeAgo(date) {
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.round(diffMs / 60000);
  if (diffMins < 60) {
    return `${diffMins} min${diffMins !== 1 ? "s" : ""} ago`;
  }
  const hours = Math.round(diffMins / 60);
  return `${hours} hour${hours !== 1 ? "s" : ""} ago`;
}

function neSettingsMonitorMeta(entry, kind, st) {
  const meta = [];
  const scope = monitorScopeLabel(entry, kind);
  if (scope) meta.push(`<span>${escapeHtml(scope)}</span>`);
  const muted = mutedLabel(entry);
  if (muted) meta.push(`<span class="ne-settings-monitor-item__muted"><i class="fa fa-bell-slash" aria-hidden="true"></i> ${escapeHtml(muted)}</span>`);
  if (entry.autoSendProfile) meta.push('<span><i class="fa fa-cloud-upload" aria-hidden="true"></i> Sends automatically</span>');
  if (st.pending.length) meta.push(`<span class="ne-settings-monitor-item__new">${st.pending.length} new</span>`);
  if (st.hidden.count) meta.push(`<span>${st.hidden.count} held back by filters</span>`);
  if (st.lastError) {
    meta.push('<span class="ne-settings-monitor-item__error">Last check failed</span>');
  }
  meta.push(
    `<span>${
      st.lastChecked
        ? `Checked ${neSettingsFormatTimeAgo(new Date(st.lastChecked))}`
        : "Not checked yet"
    }</span>`,
  );
  return meta.join("");
}

function neSettingsMonitorItem(entry, kind, st, { index, count }) {
  const item = document.createElement("div");
  item.className = "ne-settings-monitor-item";
  item.innerHTML = `
    <div class="ne-settings-monitor-item__info">
      <a class="ne-settings-monitor-item__title" target="_blank" rel="noopener"></a>
      <div class="ne-settings-monitor-item__meta">${neSettingsMonitorMeta(entry, kind, st)}</div>
    </div>
    <div class="ne-settings-monitor-item__actions">
      <button type="button" class="ne-settings-icon-btn" data-move="-1" title="Move up" aria-label="Move up" ${index === 0 ? "disabled" : ""}><i class="fa fa-chevron-up" aria-hidden="true"></i></button>
      <button type="button" class="ne-settings-icon-btn" data-move="1" title="Move down" aria-label="Move down" ${index === count - 1 ? "disabled" : ""}><i class="fa fa-chevron-down" aria-hidden="true"></i></button>
      <button type="button" class="ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small" data-edit>Edit</button>
      <button type="button" class="ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small" data-remove>Unmonitor</button>
    </div>
  `;
  const link = item.querySelector(".ne-settings-monitor-item__title");
  link.href = getMonitorPageUrl(entry, kind);
  link.textContent = monitorDisplayName(entry, kind);
  item.classList.toggle("is-muted", isMonitorMuted(entry));
  item.querySelectorAll("[data-move]").forEach((button) => {
    button.addEventListener("click", async () => {
      await moveMonitor(kind, entry.id, Number(button.dataset.move));
      await neSettingsLoadMonitoringLists();
    });
  });
  item.querySelector("[data-edit]").addEventListener("click", () => {
    openMonitorEditor(kind, entry.id, {
      onSaved: async () => {
        await neSettingsLoadMonitoringLists();
        neSettingsNotifyMonitoringChanged();
      },
    });
  });
  item.querySelector("[data-remove]").addEventListener("click", async () => {
    await removeMonitor(kind, entry.id);
    await neSettingsLoadMonitoringLists();
    neSettingsNotifyMonitoringChanged();
  });
  return item;
}

function neSettingsDisplayMonitorList(listId, entries, kind, state, emptyHtml) {
  const listEl = document.getElementById(listId);
  if (!listEl) return;
  listEl.innerHTML = "";
  if (!entries.length) {
    listEl.innerHTML = emptyHtml;
    return;
  }
  entries.forEach((entry, index) => {
    listEl.appendChild(
      neSettingsMonitorItem(entry, kind, stateOf(state, entry.id), {
        index,
        count: entries.length,
      }),
    );
  });
}

export function neSettingsDisplayMonitoredUsers(monitoredUsers, state = {}) {
  neSettingsDisplayMonitorList(
    "ne-monitored-users-list",
    monitoredUsers || [],
    "user",
    state,
    '<p class="ne-settings-monitor-empty">You are not monitoring any users yet. Add one above, or visit a user page and click the Monitor button.</p>',
  );
}

export function neSettingsDisplayMonitoredKeywords(monitoredKeywords, state = {}) {
  neSettingsDisplayMonitorList(
    "ne-monitored-keywords-list",
    monitoredKeywords || [],
    "keyword",
    state,
    '<p class="ne-settings-monitor-empty">You are not monitoring any keywords yet. Add one above or use the Keyword Monitor button on the torrent list.</p>',
  );
}

export async function neSettingsLoadMonitoringLists() {
  const data = await loadMonitorData();
  neSettingsDisplayMonitoredUsers(data.users, data.state);
  neSettingsDisplayMonitoredKeywords(data.keywords, data.state);
}

export function neSettingsNotifyMonitoringChanged() {
  if (!isExtensionPage()) {
    checkMonitoredUsers();
  }
  sendMessageToNyaaTabs({ type: "refreshMonitoring" });
}

export function neSettingsUnmonitorAllUsers() {
  savePreferences({ monitoredUsers: [] }, () => {
    neSettingsLoadMonitoringLists();
    neSettingsNotifyMonitoringChanged();
  });
}

export async function neSettingsAddMonitoredUser() {
  const input = document.getElementById("ne-monitor-user-input");
  const site = document.getElementById("ne-monitor-user-site")?.value;
  const username = input?.value.trim().replace(/^.*\/user\//, "").replace(/[/?#].*$/, "");
  if (!username) return;
  if (!/^[\w.-]{1,64}$/.test(username)) {
    neSettingsShowFadingStatus(
      document.getElementById("ne-monitor-user-status"),
      "That doesn't look like a Nyaa username.",
    );
    return;
  }
  const added = await addUserMonitor(username, site);
  input.value = "";
  if (!added) {
    neSettingsShowFadingStatus(
      document.getElementById("ne-monitor-user-status"),
      "Already monitored.",
    );
    return;
  }
  await neSettingsLoadMonitoringLists();
  neSettingsNotifyMonitoringChanged();
}

export async function neSettingsAddMonitoredKeyword() {
  const input = document.getElementById("ne-monitor-keyword-input");
  const keyword = input?.value.trim();
  const scope = readKeywordScopeFields(document, "ne-mk");
  if (!keyword && !scope.uploader) return;

  const added = await addKeywordMonitor(
    { keyword, ...scope },
    { applyFilters: scope.applyFilters },
  );
  input.value = "";
  if (!added) {
    neSettingsShowFadingStatus(
      document.getElementById("ne-monitor-keyword-status"),
      "That search is already monitored.",
    );
    return;
  }
  await neSettingsLoadMonitoringLists();
  neSettingsNotifyMonitoringChanged();
}

export function neSettingsRemoveAllMonitoredKeywords() {
  savePreferences({ monitoredKeywords: [] }, () => {
    neSettingsLoadMonitoringLists();
    neSettingsNotifyMonitoringChanged();
  });
}

export function neSettingsWireMonitoringSection() {
  document.querySelectorAll(".ne-settings-monitor-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const panelId = tab.dataset.monitorTab;
      document.querySelectorAll(".ne-settings-monitor-tab").forEach((t) => {
        t.classList.toggle("is-active", t === tab);
        t.setAttribute("aria-selected", String(t === tab));
      });
      document.getElementById("ne-monitor-users-panel").hidden =
        panelId !== "users";
      document.getElementById("ne-monitor-keywords-panel").hidden =
        panelId !== "keywords";
    });
  });

  wireKeywordScopeFields(document, "ne-mk");
  document
    .getElementById("ne-unmonitor-all-users")
    ?.addEventListener("click", neSettingsUnmonitorAllUsers);
  document
    .getElementById("ne-unmonitor-all-keywords")
    ?.addEventListener("click", neSettingsRemoveAllMonitoredKeywords);
  document
    .getElementById("ne-add-monitor-keyword")
    ?.addEventListener("click", neSettingsAddMonitoredKeyword);
  document
    .getElementById("ne-monitor-keyword-input")
    ?.addEventListener("keypress", (e) => {
      if (e.key === "Enter") neSettingsAddMonitoredKeyword();
    });
  document
    .getElementById("ne-add-monitor-user")
    ?.addEventListener("click", neSettingsAddMonitoredUser);
  document
    .getElementById("ne-monitor-user-input")
    ?.addEventListener("keypress", (e) => {
      if (e.key === "Enter") neSettingsAddMonitoredUser();
    });
  const interval = document.getElementById("ne-monitor-interval");
  interval?.addEventListener("change", async () => {
    const value = normalizeMonitorCheckMinutes(interval.value);
    await neSettingsSave("monitorCheckMinutes", value);
  });
  document.getElementById("ne-monitor-check-now")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const status = document.getElementById("ne-monitor-check-status");
    button.disabled = true;
    status.textContent = "Checking…";
    try {
      await runMonitorChecks({ force: true });
      neSettingsShowFadingStatus(status, "✓ Checked.");
    } finally {
      button.disabled = false;
    }
  });
}

export function neSettingsDisplayHighlightKeywords(highlightKeywords) {
  const listEl = document.getElementById("ne-hl-keywords-list");
  if (!listEl) return;

  listEl.innerHTML = "";
  const rules = getHighlightRules({ highlightKeywords });
  if (!rules.length) {
    const empty = document.createElement("p");
    empty.className = "ne-settings-monitor-empty";
    empty.textContent =
      "No highlight keywords yet. Add a phrase and color above to tint matching torrent rows.";
    listEl.appendChild(empty);
    return;
  }

  rules.forEach((rule) => {
    const item = document.createElement("div");
    item.className = "ne-settings-hl-item";
    item.style.setProperty("--ne-hl-swatch", rule.color);

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.className = "ne-settings-hl-color";
    colorInput.value = rule.color;
    colorInput.title = "Change highlight color";
    colorInput.setAttribute("aria-label", `Color for ${rule.keyword}`);
    colorInput.addEventListener("change", () => {
      neSettingsUpdateHighlightColor(rule.keyword, colorInput.value);
    });

    const info = document.createElement("div");
    info.className = "ne-settings-hl-item__info";
    const title = document.createElement("span");
    title.className = "ne-settings-hl-item__keyword";
    title.textContent = rule.keyword;
    const hex = document.createElement("span");
    hex.className = "ne-settings-hl-item__hex";
    hex.textContent = rule.color;
    info.append(title, hex);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className =
      "ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () =>
      neSettingsRemoveHighlightKeyword(rule.keyword),
    );

    item.append(colorInput, info, removeBtn);
    listEl.appendChild(item);
  });
}

export async function neSettingsAddHighlightKeyword() {
  const input = document.getElementById("ne-hl-keyword-input");
  const colorInput = document.getElementById("ne-hl-keyword-color");
  const keyword = input?.value.trim();
  if (!keyword) return;

  const regexError = regexKeywordError(keyword);
  if (regexError) {
    window.alert(`That regular expression isn't valid: ${regexError}`);
    return;
  }

  const color =
    normalizeHighlightColor(colorInput?.value) || NE_DEFAULT_HIGHLIGHT_COLOR;
  const prefs = await loadStoredPreferences();
  const highlightKeywords = [...(prefs.highlightKeywords || [])];
  if (
    highlightKeywords.some(
      (item) => item.keyword?.toLowerCase() === keyword.toLowerCase(),
    )
  ) {
    input.value = "";
    return;
  }

  highlightKeywords.push({ keyword, color });
  const saved = await neSettingsSave("highlightKeywords", highlightKeywords);
  if (!saved) return;
  neSettingsDisplayHighlightKeywords(highlightKeywords);
  input.value = "";
}

export async function neSettingsUpdateHighlightColor(keywordToUpdate, colorValue) {
  const color = normalizeHighlightColor(colorValue);
  if (!color) return;

  const prefs = await loadStoredPreferences();
  const highlightKeywords = (prefs.highlightKeywords || []).map((item) =>
    item.keyword === keywordToUpdate ? { ...item, color } : item,
  );
  const saved = await neSettingsSave("highlightKeywords", highlightKeywords);
  if (!saved) {
    const prefsAfter = await loadStoredPreferences();
    neSettingsDisplayHighlightKeywords(prefsAfter.highlightKeywords || []);
    return;
  }
  neSettingsDisplayHighlightKeywords(highlightKeywords);
}

export async function neSettingsRemoveHighlightKeyword(keywordToRemove) {
  const prefs = await loadStoredPreferences();
  const highlightKeywords = (prefs.highlightKeywords || []).filter(
    (item) => item.keyword !== keywordToRemove,
  );
  const saved = await neSettingsSave("highlightKeywords", highlightKeywords);
  if (!saved) return;
  neSettingsDisplayHighlightKeywords(highlightKeywords);
}

export async function neSettingsRemoveAllHighlightKeywords() {
  const saved = await neSettingsSave("highlightKeywords", []);
  if (!saved) return;
  neSettingsDisplayHighlightKeywords([]);
}

// Checks the keyword being typed (and the saved ones) against a sample title.
async function neSettingsUpdateHighlightTester() {
  const input = document.getElementById("ne-hl-keyword-input");
  const hint = document.getElementById("ne-hl-keyword-hint");
  const title = document.getElementById("ne-hl-test-title")?.value.trim() || "";
  const result = document.getElementById("ne-hl-test-result");
  const typed = input?.value.trim() || "";
  const error = typed ? regexKeywordError(typed) : "";
  if (hint) {
    hint.textContent = error ? `Invalid regular expression: ${error}` : "";
    hint.classList.toggle("is-error", !!error);
  }
  if (!result) return;
  if (!title) {
    result.textContent = "";
    result.classList.remove("is-error", "is-ok");
    return;
  }
  const prefs = await loadStoredPreferences();
  const parts = [];
  if (typed && !error) {
    parts.push(
      keywordMatchesTitle(typed, title)
        ? `“${typed}” matches this title.`
        : `“${typed}” doesn't match this title.`,
    );
  }
  const rule = findMatchingHighlightRule(title, getHighlightRules(prefs));
  parts.push(rule ? `Saved keywords: highlighted by “${rule.keyword}”.` : "Saved keywords: no highlight.");
  result.textContent = parts.join(" ");
  result.classList.toggle("is-ok", !!rule || (typed && !error && keywordMatchesTitle(typed, title)));
}

export function neSettingsWireHighlightsSection() {
  document
    .getElementById("ne-hl-keyword-input")
    ?.addEventListener("input", neSettingsUpdateHighlightTester);
  document
    .getElementById("ne-hl-test-title")
    ?.addEventListener("input", neSettingsUpdateHighlightTester);
  document
    .getElementById("ne-add-hl-keyword")
    ?.addEventListener("click", neSettingsAddHighlightKeyword);
  document
    .getElementById("ne-hl-keyword-input")
    ?.addEventListener("keypress", (e) => {
      if (e.key === "Enter") neSettingsAddHighlightKeyword();
    });
  document
    .getElementById("ne-remove-all-hl-keywords")
    ?.addEventListener("click", neSettingsRemoveAllHighlightKeywords);
}

// ── qBittorrent categories and tags, per qBittorrent profile ────────────────

let neQbtProfileId = "";

function neSettingsQbtProfiles(prefs) {
  return getTorrentProfiles(prefs).filter((profile) => profile.client === "qbittorrent");
}

function neSettingsFillProfileSelect(select, profiles, selectedId) {
  if (!select) return;
  select.innerHTML = "";
  profiles.forEach((profile) => {
    const option = document.createElement("option");
    option.value = profile.id;
    option.textContent = profile.name;
    option.selected = profile.id === selectedId;
    select.appendChild(option);
  });
}

export function neSettingsLoadQbtCategoryTagSettings(prefs) {
  const profiles = neSettingsQbtProfiles(prefs);
  const current = profiles.find((p) => p.id === neQbtProfileId) || profiles[0];
  neQbtProfileId = current?.id || "";

  neSettingsRenderClientTabs("ne-qbt-client-tabs", profiles, neQbtProfileId, async (id) => {
    neQbtProfileId = id;
    neSettingsSetQbtSyncStatus(null, "");
    neSettingsLoadQbtCategoryTagSettings(await loadStoredPreferences());
  });
  const copyRow = document.getElementById("ne-qbt-copy-row");
  if (copyRow) copyRow.hidden = profiles.length < 2;
  neSettingsFillProfileSelect(
    document.getElementById("ne-qbt-copy-from"),
    profiles.filter((p) => p.id !== neQbtProfileId),
    "",
  );
  const syncLabel = document.getElementById("ne-qbt-sync-label");
  if (syncLabel) {
    syncLabel.textContent = current ? `Sync from ${current.name}` : "Sync from qBittorrent";
  }

  neSettingsLoadClientOptions("ne-qbt", current);
  neSettingsSetToggleState("qbtPromptOnSend", prefs.qbtPromptOnSend !== false);
  const lists = getQbtLists(prefs, neQbtProfileId);
  neSettingsDisplayQbtCategories(lists.categories, lists.defaultCategory);
  neSettingsDisplayQbtTags(lists.tags);
  neSettingsDisplayDefaultTags(lists.tags, lists.defaultTags);
}

// Applies `update(lists)` to the selected profile's lists and saves them.
async function neSettingsUpdateQbtLists(update) {
  if (!neQbtProfileId) return null;
  const prefs = await loadStoredPreferences();
  const lists = update(getQbtLists(prefs, neQbtProfileId));
  await savePreferences({ qbtProfileLists: withQbtLists(prefs, neQbtProfileId, lists) });
  neSettingsLoadQbtCategoryTagSettings({
    ...prefs,
    qbtProfileLists: withQbtLists(prefs, neQbtProfileId, lists),
  });
  return lists;
}

function neSettingsQbtListItem(text, onRemove) {
  const item = document.createElement("div");
  item.className = "ne-settings-qbt-item";
  const label = document.createElement("span");
  label.textContent = text;
  const rmBtn = document.createElement("button");
  rmBtn.type = "button";
  rmBtn.className = "ne-settings-qbt-remove";
  rmBtn.textContent = "Remove";
  rmBtn.setAttribute("aria-label", `Remove ${text}`);
  rmBtn.addEventListener("click", onRemove);
  item.append(label, rmBtn);
  return item;
}

export function neSettingsDisplayQbtCategories(categories, selectedDefault) {
  const listEl = document.getElementById("ne-qbt-categories-list");
  const selectEl = document.getElementById("ne-qbt-default-category");
  if (!listEl || !selectEl) return;

  listEl.innerHTML = "";
  if (!categories.length) {
    listEl.innerHTML = '<span class="ne-settings-empty">No categories defined.</span>';
  } else {
    categories.forEach((cat) => {
      listEl.appendChild(neSettingsQbtListItem(cat, () => neSettingsRemoveQbtCategory(cat)));
    });
  }

  selectEl.innerHTML = '<option value="">(none)</option>';
  categories.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    if (cat === selectedDefault) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

export function neSettingsDisplayQbtTags(tags) {
  const listEl = document.getElementById("ne-qbt-tags-list");
  if (!listEl) return;

  listEl.innerHTML = "";
  if (!tags.length) {
    listEl.innerHTML = '<span class="ne-settings-empty">No tags defined.</span>';
    return;
  }
  tags.forEach((tag) => {
    listEl.appendChild(neSettingsQbtListItem(tag, () => neSettingsRemoveQbtTag(tag)));
  });
}

export function neSettingsDisplayDefaultTags(tags, defaultTags) {
  renderChipList(document.getElementById("ne-qbt-default-tags"), tags, defaultTags, {
    emptyText: "No tags yet. Add some below, or sync them from qBittorrent.",
    onChange: () => neSettingsSaveQbtDefaults(),
  });
}

export function neSettingsSaveQbtDefaults() {
  const defaultCatSelect = document.getElementById("ne-qbt-default-category");
  const defaultTags = [];
  document
    .querySelectorAll("#ne-qbt-default-tags input[type='checkbox']:checked")
    .forEach((cb) => defaultTags.push(cb.value));
  return neSettingsUpdateQbtLists((lists) => ({
    ...lists,
    defaultCategory: defaultCatSelect ? defaultCatSelect.value : "",
    defaultTags,
  }));
}

export async function neSettingsAddQbtCategory() {
  const input = document.getElementById("ne-qbt-new-category");
  const name = input?.value.trim();
  if (!name) return;
  input.value = "";
  await neSettingsUpdateQbtLists((lists) =>
    lists.categories.includes(name)
      ? lists
      : { ...lists, categories: [...lists.categories, name] },
  );
}

export function neSettingsRemoveQbtCategory(cat) {
  return neSettingsUpdateQbtLists((lists) => ({
    ...lists,
    categories: lists.categories.filter((c) => c !== cat),
    defaultCategory: lists.defaultCategory === cat ? "" : lists.defaultCategory,
    lastCategory: lists.lastCategory === cat ? "" : lists.lastCategory,
  }));
}

export async function neSettingsAddQbtTag() {
  const input = document.getElementById("ne-qbt-new-tag");
  const name = input?.value.trim();
  if (!name) return;
  input.value = "";
  await neSettingsUpdateQbtLists((lists) =>
    lists.tags.includes(name) ? lists : { ...lists, tags: [...lists.tags, name] },
  );
}

export function neSettingsRemoveQbtTag(tag) {
  return neSettingsUpdateQbtLists((lists) => ({
    ...lists,
    tags: lists.tags.filter((t) => t !== tag),
    defaultTags: lists.defaultTags.filter((t) => t !== tag),
    lastTags: Array.isArray(lists.lastTags) ? lists.lastTags.filter((t) => t !== tag) : lists.lastTags,
  }));
}

export function neSettingsSetQbtSyncStatus(color, text) {
  const statusEl = document.getElementById("ne-qbt-sync-status");
  if (!statusEl) return;
  statusEl.textContent = text || "";
  statusEl.style.color = color || (text?.startsWith("✓") ? "#4caf50" : "#888");
}

function neSettingsClientErrorText(result) {
  switch (result?.error) {
    case "auth_failed":
      return "Authentication failed — check the credentials in the extension popup";
    case "auth_required":
      return "The client requires authentication";
    case "permission_denied":
      return "No access yet — press Test Connection for it in the extension popup";
    case "wrong_client": {
      const detected = TORRENT_CLIENT_LABELS[result.detectedClient] || "another client";
      return `This address is ${detected}`;
    }
    default:
      return result?.message ? result.message : "Couldn't connect";
  }
}

// Reads the selected qBittorrent profile's categories and tags and merges
// them into its lists.
export async function neSettingsSyncQbtCategoriesAndTags() {
  const syncBtn = document.getElementById("ne-qbt-sync-btn");
  const syncIcon = document.getElementById("ne-qbt-sync-icon");
  const prefs = await loadStoredPreferences();
  const profile = neSettingsQbtProfiles(prefs).find((p) => p.id === neQbtProfileId);
  if (!profile) {
    neSettingsSetQbtSyncStatus(null, "⚠ Add a qBittorrent client in the extension popup first.");
    return;
  }

  syncBtn.disabled = true;
  if (syncIcon) syncIcon.classList.add("is-spinning");
  neSettingsSetQbtSyncStatus(null, "Syncing...");
  try {
    const result = await browser.runtime.sendMessage({
      type: "qbtFetchCategoriesAndTags",
      url: profile.url,
      username: profile.username,
      password: getTorrentProfilePassword(prefs, profile.id),
    });
    if (!result?.ok) {
      neSettingsSetQbtSyncStatus("#e53935", `✗ ${neSettingsClientErrorText(result)}`);
      return;
    }
    const sortText = (list) =>
      [...new Set(list)].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    await neSettingsUpdateQbtLists((lists) => {
      const categories = sortText([...lists.categories, ...(result.categories || [])]);
      const tags = sortText([...lists.tags, ...(result.tags || [])]);
      return {
        ...lists,
        categories,
        tags,
        defaultCategory: categories.includes(lists.defaultCategory) ? lists.defaultCategory : "",
        defaultTags: lists.defaultTags.filter((t) => tags.includes(t)),
      };
    });
    neSettingsSetQbtSyncStatus("#4caf50", `✓ Synced from ${profile.name}.`);
  } catch (err) {
    neSettingsSetQbtSyncStatus("#e53935", `✗ Sync error: ${err.message}`);
  } finally {
    syncBtn.disabled = false;
    if (syncIcon) syncIcon.classList.remove("is-spinning");
  }
}

async function neSettingsCopyQbtLists() {
  const fromId = document.getElementById("ne-qbt-copy-from")?.value;
  if (!fromId || !neQbtProfileId) return;
  const prefs = await loadStoredPreferences();
  const from = getQbtLists(prefs, fromId);
  const fromName = neSettingsQbtProfiles(prefs).find((p) => p.id === fromId)?.name || "";
  await neSettingsUpdateQbtLists((lists) => ({
    ...lists,
    categories: [...from.categories],
    tags: [...from.tags],
    defaultCategory: from.defaultCategory,
    defaultTags: [...from.defaultTags],
  }));
  neSettingsSetQbtSyncStatus("#4caf50", `✓ Copied the lists from ${fromName}.`);
}

// One button per client of a type, to pick whose lists the section shows.
// Shown with a single client too, so it's clear whose lists they are.
function neSettingsRenderClientTabs(containerId, profiles, selectedId, onSelect) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const refocus = container.dataset.refocus === "1";
  delete container.dataset.refocus;
  container.innerHTML = "";
  profiles.forEach((profile) => {
    const selected = profile.id === selectedId;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ne-settings-client-tab";
    btn.setAttribute("aria-pressed", String(selected));
    btn.title = profile.url;
    const icon = document.createElement("i");
    icon.className = `fa ${selected ? "fa-check-circle" : "fa-circle-thin"}`;
    icon.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "ne-settings-client-tab__name";
    name.textContent = profile.name;
    btn.append(icon, name);
    if (profile.isDefault) {
      const badge = document.createElement("span");
      badge.className = "ne-settings-client-tab__badge";
      badge.textContent = "Default";
      btn.appendChild(badge);
    }
    btn.addEventListener("click", () => {
      if (selected) return;
      container.dataset.refocus = "1";
      onSelect(profile.id);
    });
    container.appendChild(btn);
    if (selected && refocus) btn.focus();
  });
}

// ── Send options, per profile ───────────────────────────────────────────────
// Set here rather than in the popup or the Add client dialog, which only hold
// the connection.

const NE_CLIENT_OPTIONS = [
  {
    key: "isDefault",
    label: "Send here by default",
    hint: "Used when Send doesn't ask which client, and ticked first when it does.",
  },
  { key: "addPaused", label: "Add paused", hint: "Torrents are added stopped, for you to start in the client." },
  {
    key: "sendTorrentFile",
    label: "Send the .torrent file",
    hint: "Instead of the magnet link, so the client doesn't have to look up the torrent first.",
  },
  {
    key: "sequential",
    label: "Download in sequential order",
    hint: "Handy for watching while it downloads.",
    only: "qbittorrent",
  },
  {
    key: "firstLastPiece",
    label: "Download first and last pieces first",
    hint: "Lets video players read the file sooner.",
    only: "qbittorrent",
  },
  {
    key: "useNyaaName",
    label: "Name torrents with their Nyaa title",
    hint: "Renames the torrent in qBittorrent to the title shown on Nyaa.",
    only: "qbittorrent",
  },
];

function neSettingsClientOptionsHtml(px, client) {
  const rows = NE_CLIENT_OPTIONS.filter((option) => !option.only || option.only === client)
    .map(
      (option) => `
              <div class="ne-settings-row">
                <div class="ne-settings-row__info">
                  <span class="ne-settings-row__label">${option.label}</span>
                  <span class="ne-settings-row__hint">${option.hint}</span>
                </div>
                <button type="button" class="ne-settings-toggle is-off" data-client-opt="${option.key}" role="switch" aria-checked="false" aria-label="${escapeHtml(option.label)}">
                  <span class="ne-settings-toggle__thumb"></span>
                </button>
              </div>`,
    )
    .join("");
  return `
          <div class="ne-settings-subsection ne-client-options" id="${px}-options">
            <p class="ne-settings-subsection__title">Send options</p>
            <div class="ne-settings-rows">${rows}
            </div>
            <div class="ne-settings-field ne-client-options__path">
              <label for="${px}-opt-save-path">Save path</label>
              <input type="text" id="${px}-opt-save-path" placeholder="Empty uses the client's own default" autocomplete="off" spellcheck="false" />
              <span class="ne-settings-status" id="${px}-opt-status" role="status"></span>
            </div>
          </div>`;
}

function neSettingsLoadClientOptions(px, profile) {
  const box = document.getElementById(`${px}-options`);
  if (!box) return;
  box.hidden = !profile;
  if (!profile) return;
  if (box.dataset.profile !== profile.id) {
    const status = document.getElementById(`${px}-opt-status`);
    if (status) status.textContent = "";
  }
  box.dataset.profile = profile.id;
  box.querySelectorAll("[data-client-opt]").forEach((toggle) => {
    neSettingsSyncToggleVisual(toggle, profile[toggle.dataset.clientOpt] === true);
  });
  const path = document.getElementById(`${px}-opt-save-path`);
  if (path && document.activeElement !== path) path.value = profile.savePath || "";
  if (path) path.placeholder = neSettingsSavePathPlaceholder(profile.id);
}

// The client's own download folder, as the last connection test reported it.
const neClientDefaultDirs = new Map();

function neSettingsSavePathPlaceholder(profileId) {
  const dir = neClientDefaultDirs.get(profileId);
  return dir ? `Empty uses the client's default (${dir})` : "Empty uses the client's own default";
}

function neSettingsRememberClientDir(profileId, result) {
  if (!result?.ok) return;
  const dir = typeof result.downloadDir === "string" ? result.downloadDir.trim() : "";
  if (dir) neClientDefaultDirs.set(profileId, dir);
  else neClientDefaultDirs.delete(profileId);
  document.querySelectorAll(".ne-client-options").forEach((box) => {
    if (box.dataset.profile !== profileId) return;
    const input = box.querySelector("input[id$='-opt-save-path']");
    if (input) input.placeholder = neSettingsSavePathPlaceholder(profileId);
  });
}

async function neSettingsForgetSendSavePath(profileId) {
  const prefs = await loadStoredPreferences();
  const paths = normalizeSendSavePathProfiles(prefs.sendSavePathProfiles);
  const entry = paths[profileId];
  if (!entry?.last) return;
  await savePreferences({
    sendSavePathProfiles: normalizeSendSavePathProfiles({
      ...paths,
      [profileId]: { ...entry, last: "" },
    }),
  });
}

async function neSettingsUpdateClientProfile(profileId, patch) {
  const prefs = await loadStoredPreferences();
  const list = normalizeTorrentProfiles(prefs.torrentClientProfiles);
  const index = list.findIndex((p) => p.id === profileId);
  if (index === -1) return false;
  list[index] = normalizeTorrentProfile({ ...list[index], ...patch }, index);
  return neSettingsSave("torrentClientProfiles", list);
}

function neSettingsWireClientOptions(px) {
  const box = document.getElementById(`${px}-options`);
  if (!box) return;
  box.addEventListener("click", async (event) => {
    const toggle = event.target.closest("[data-client-opt]");
    if (!toggle || toggle.disabled || !box.dataset.profile) return;
    const next = toggle.getAttribute("aria-checked") !== "true";
    toggle.disabled = true;
    neSettingsSyncToggleVisual(toggle, next);
    const saved = await neSettingsUpdateClientProfile(box.dataset.profile, {
      [toggle.dataset.clientOpt]: next,
    });
    if (!saved) neSettingsSyncToggleVisual(toggle, !next);
    toggle.disabled = false;
  });
  const path = document.getElementById(`${px}-opt-save-path`);
  const status = document.getElementById(`${px}-opt-status`);
  path?.addEventListener("change", async () => {
    if (!box.dataset.profile) return;
    const profileId = box.dataset.profile;
    const saved = await neSettingsUpdateClientProfile(profileId, { savePath: path.value });
    // A new Save path should win over the path last picked in the Send dialog.
    if (saved) await neSettingsForgetSendSavePath(profileId);
    if (status) neSettingsShowFadingStatus(status, saved ? "✓ Saved" : "✗ Couldn't save", 2500);
  });
  path?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") path.blur();
  });
}

// ── Transmission and Deluge labels, per profile ─────────────────────────────

const NE_LABEL_CLIENTS = ["transmission", "deluge"];
const NE_LABEL_PREFIX = { transmission: "ne-tr", deluge: "ne-dl" };
const neLabelProfileIds = { transmission: "", deluge: "" };

function neSettingsLabelEl(client, suffix) {
  return document.getElementById(`${NE_LABEL_PREFIX[client]}-${suffix}`);
}

function neSettingsLabelProfiles(prefs, client) {
  return getTorrentProfiles(prefs).filter((profile) => profile.client === client);
}

function neSettingsSetLabelStatus(client, color, text) {
  const statusEl = neSettingsLabelEl(client, "status");
  if (!statusEl) return;
  statusEl.textContent = text || "";
  statusEl.style.color = color || (text?.startsWith("✓") ? "#4caf50" : "#888");
}

export function neSettingsLoadLabelSection(prefs, client) {
  const profiles = neSettingsLabelProfiles(prefs, client);
  const current = profiles.find((p) => p.id === neLabelProfileIds[client]) || profiles[0];
  neLabelProfileIds[client] = current?.id || "";
  const clientName = TORRENT_CLIENT_LABELS[client];

  neSettingsRenderClientTabs(
    `${NE_LABEL_PREFIX[client]}-client-tabs`,
    profiles,
    neLabelProfileIds[client],
    async (id) => {
      neLabelProfileIds[client] = id;
      neSettingsSetLabelStatus(client, null, "");
      neSettingsLoadLabelSection(await loadStoredPreferences(), client);
    },
  );
  const copyRow = neSettingsLabelEl(client, "copy-row");
  if (copyRow) copyRow.hidden = profiles.length < 2;
  neSettingsFillProfileSelect(
    neSettingsLabelEl(client, "copy-from"),
    profiles.filter((p) => p.id !== neLabelProfileIds[client]),
    "",
  );
  const syncLabel = neSettingsLabelEl(client, "sync-label");
  if (syncLabel) syncLabel.textContent = `Sync from ${current?.name || clientName}`;

  neSettingsLoadClientOptions(NE_LABEL_PREFIX[client], current);
  neSettingsSetToggleState(`${client}PromptOnSend`, prefs[`${client}PromptOnSend`] !== false);
  const lists = current ? getLabelLists(prefs, current) : { labels: [], defaultLabels: [] };

  const listEl = neSettingsLabelEl(client, "labels-list");
  if (listEl) {
    listEl.innerHTML = "";
    if (!lists.labels.length) {
      listEl.innerHTML = '<span class="ne-settings-empty">No labels defined.</span>';
    } else {
      lists.labels.forEach((label) => {
        listEl.appendChild(
          neSettingsQbtListItem(label, () => neSettingsRemoveClientLabel(client, label)),
        );
      });
    }
  }

  renderChipList(neSettingsLabelEl(client, "default"), lists.labels, lists.defaultLabels, {
    single: client === "deluge",
    emptyText: "No labels yet. Add some below, or sync them from the client.",
    onChange: (defaultLabels) =>
      neSettingsUpdateLabelLists(client, (current) => ({ ...current, defaultLabels })),
  });
}

// Applies `update(lists)` to the selected profile's labels and saves them.
async function neSettingsUpdateLabelLists(client, update) {
  const prefs = await loadStoredPreferences();
  const profile = neSettingsLabelProfiles(prefs, client).find(
    (p) => p.id === neLabelProfileIds[client],
  );
  if (!profile) return null;
  const lists = update(getLabelLists(prefs, profile));
  const clientLabelLists = withLabelLists(prefs, profile, lists);
  await savePreferences({ clientLabelLists });
  neSettingsLoadLabelSection({ ...prefs, clientLabelLists }, client);
  return lists;
}

async function neSettingsAddClientLabel(client) {
  const input = neSettingsLabelEl(client, "new-label");
  const clean = cleanClientLabel(client, input?.value);
  if (!clean.ok) {
    if (clean.error) neSettingsSetLabelStatus(client, "#e53935", `✗ ${clean.error}`);
    return;
  }
  input.value = "";
  neSettingsSetLabelStatus(client, null, "");
  await neSettingsUpdateLabelLists(client, (lists) =>
    lists.labels.includes(clean.label)
      ? lists
      : { ...lists, labels: [...lists.labels, clean.label] },
  );
}

function neSettingsRemoveClientLabel(client, label) {
  return neSettingsUpdateLabelLists(client, (lists) => ({
    ...lists,
    labels: lists.labels.filter((l) => l !== label),
    defaultLabels: lists.defaultLabels.filter((l) => l !== label),
    lastLabels: Array.isArray(lists.lastLabels)
      ? lists.lastLabels.filter((l) => l !== label)
      : lists.lastLabels,
  }));
}

// Reads the labels already used on the selected client and merges them in.
async function neSettingsSyncClientLabels(client) {
  const syncBtn = neSettingsLabelEl(client, "sync-btn");
  const syncIcon = neSettingsLabelEl(client, "sync-icon");
  const prefs = await loadStoredPreferences();
  const profile = neSettingsLabelProfiles(prefs, client).find(
    (p) => p.id === neLabelProfileIds[client],
  );
  if (!profile) {
    neSettingsSetLabelStatus(
      client,
      null,
      `⚠ Add a ${TORRENT_CLIENT_LABELS[client]} client in the extension popup first.`,
    );
    return;
  }
  syncBtn.disabled = true;
  syncIcon?.classList.add("is-spinning");
  neSettingsSetLabelStatus(client, null, "Syncing...");
  try {
    const result = await browser.runtime.sendMessage({
      type: "clientFetchLabels",
      client,
      url: profile.url,
      username: client === "deluge" ? "" : profile.username,
      password: getTorrentProfilePassword(prefs, profile.id),
    });
    if (!result?.ok) {
      neSettingsSetLabelStatus(client, "#e53935", `✗ ${neSettingsClientErrorText(result)}`);
      return;
    }
    const found = (result.labels || [])
      .map((label) => cleanClientLabel(client, label))
      .filter((clean) => clean.ok)
      .map((clean) => clean.label);
    await neSettingsUpdateLabelLists(client, (lists) => ({
      ...lists,
      labels: [...new Set([...lists.labels, ...found])].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" }),
      ),
    }));
    neSettingsSetLabelStatus(
      client,
      "#4caf50",
      found.length
        ? `✓ Synced from ${profile.name}.`
        : `✓ ${profile.name} has no labels on its torrents yet.`,
    );
  } catch (err) {
    neSettingsSetLabelStatus(client, "#e53935", `✗ Sync error: ${err.message}`);
  } finally {
    syncBtn.disabled = false;
    syncIcon?.classList.remove("is-spinning");
  }
}

async function neSettingsCopyClientLabels(client) {
  const fromId = neSettingsLabelEl(client, "copy-from")?.value;
  if (!fromId) return;
  const prefs = await loadStoredPreferences();
  const from = neSettingsLabelProfiles(prefs, client).find((p) => p.id === fromId);
  if (!from) return;
  const source = getLabelLists(prefs, from);
  await neSettingsUpdateLabelLists(client, (lists) => ({
    ...lists,
    labels: [...source.labels],
    defaultLabels: [...source.defaultLabels],
  }));
  neSettingsSetLabelStatus(client, "#4caf50", `✓ Copied the labels from ${from.name}.`);
}

function neSettingsWireLabelSection(client) {
  neSettingsLabelEl(client, "add-label")?.addEventListener("click", () =>
    neSettingsAddClientLabel(client),
  );
  neSettingsLabelEl(client, "new-label")?.addEventListener("keypress", (e) => {
    if (e.key === "Enter") neSettingsAddClientLabel(client);
  });
  neSettingsLabelEl(client, "sync-btn")?.addEventListener("click", () =>
    neSettingsSyncClientLabels(client),
  );
  neSettingsLabelEl(client, "copy-btn")?.addEventListener("click", () =>
    neSettingsCopyClientLabels(client),
  );
}

function neSettingsLabelSectionHtml(client) {
  const px = NE_LABEL_PREFIX[client];
  const deluge = client === "deluge";
  const name = TORRENT_CLIENT_LABELS[client];
  const desc = deluge
    ? "Send options and a label for each Deluge client. Pick a client to change its own settings; the label can also be picked per torrent in the Send dialog. Labels come from Deluge's Label plugin (turn it on under Preferences → Plugins in Deluge). Deluge puts one label on each torrent and keeps labels lowercase, and a label that doesn't exist on the client yet is created when you send."
    : "Send options and labels for each Transmission client. Pick a client to change its own settings; labels can also be picked per torrent in the Send dialog. Labels need Transmission 4 or newer.";
  return `
        <section id="ne-settings-${client}" class="ne-settings-section" hidden>
          <h3 class="ne-settings-section__title"><i class="fa fa-tags" aria-hidden="true"></i> ${name}</h3>
          <p class="ne-settings-section__desc">${escapeHtml(desc)}</p>
          <div class="ne-settings-rows" id="ne-settings-${client}-rows"></div>
          ${neSettingsClientPickerHtml(px, name, "labels")}
          ${neSettingsClientOptionsHtml(px, client)}
          <div class="ne-settings-subsection">
            <p class="ne-settings-subsection__title">${deluge ? "Default Label" : "Default Labels"}</p>
            ${deluge ? '<p class="ne-settings-row__hint ne-chip-hint">Deluge puts one label on a torrent, so ticking a label unticks the others.</p>' : ""}
            <div class="ne-chip-list" id="${px}-default" role="group" aria-label="${deluge ? "Default label" : "Default labels"}"></div>
          </div>
          <div class="ne-settings-qbt-manage">
            <p class="ne-settings-subsection__title">Labels</p>
            <div class="ne-settings-qbt-add-row">
              <input type="text" id="${px}-new-label" placeholder="New label name" maxlength="64" aria-label="New label name" />
              <button type="button" id="${px}-add-label" class="ne-settings-btn ne-settings-btn--primary ne-settings-btn--small">Add</button>
            </div>
            <div class="ne-settings-qbt-list" id="${px}-labels-list">
              <span class="ne-settings-empty">No labels defined.</span>
            </div>
          </div>
          <div class="ne-settings-qbt-actions">
            <button type="button" id="${px}-sync-btn" class="ne-settings-btn ne-settings-btn--primary">
              <span id="${px}-sync-icon" class="ne-settings-sync-icon">↻</span> <span id="${px}-sync-label">Sync from ${name}</span>
            </button>
            <span id="${px}-status" class="ne-settings-status" role="status"></span>
          </div>
        </section>`;
}

// The client buttons and, with two or more clients, the copy row.
function neSettingsClientPickerHtml(px, name, what) {
  return `
          <div class="ne-settings-client-picker">
            <span class="ne-settings-client-picker__label" id="${px}-client-label">${name} client</span>
            <div class="ne-settings-client-tabs" id="${px}-client-tabs" role="group" aria-labelledby="${px}-client-label"></div>
            <div class="ne-settings-field ne-settings-client-copy" id="${px}-copy-row" hidden>
              <label for="${px}-copy-from">Copy the ${what} from</label>
              <div class="ne-settings-field__with-action">
                <select id="${px}-copy-from"></select>
                <button type="button" class="ne-settings-btn ne-settings-btn--outline ne-settings-btn--small" id="${px}-copy-btn">Copy</button>
              </div>
            </div>
          </div>`;
}

export function neSettingsWireQbtSection() {
  document
    .getElementById("ne-qbt-add-category")
    ?.addEventListener("click", neSettingsAddQbtCategory);
  document
    .getElementById("ne-qbt-add-tag")
    ?.addEventListener("click", neSettingsAddQbtTag);
  document
    .getElementById("ne-qbt-new-category")
    ?.addEventListener("keypress", (e) => {
      if (e.key === "Enter") neSettingsAddQbtCategory();
    });
  document.getElementById("ne-qbt-new-tag")?.addEventListener("keypress", (e) => {
    if (e.key === "Enter") neSettingsAddQbtTag();
  });
  document
    .getElementById("ne-qbt-default-category")
    ?.addEventListener("change", neSettingsSaveQbtDefaults);
  document
    .getElementById("ne-qbt-sync-btn")
    ?.addEventListener("click", neSettingsSyncQbtCategoriesAndTags);
  document.getElementById("ne-qbt-copy-btn")?.addEventListener("click", neSettingsCopyQbtLists);
}

// ── Torrent client profiles (summary and Test all; edited in the popup) ─────

// profileId -> { ok, text }, kept while the page is open so re-renders
// after storage changes don't wipe the results.
const neClientTestResults = new Map();

export function neSettingsDisplayClientProfiles(prefs) {
  const listEl = document.getElementById("ne-client-profiles-list");
  if (!listEl) return;
  listEl.innerHTML = "";
  const profiles = getTorrentProfiles(prefs);
  const testAll = document.getElementById("ne-clients-test-all");
  if (testAll) testAll.hidden = !profiles.length;
  if (!profiles.length) {
    listEl.innerHTML =
      '<p class="ne-settings-monitor-empty">No torrent clients yet. Click the extension icon in your browser toolbar and open the Torrent Client tab to add one.</p>';
    return;
  }
  const defaults = new Set(getDefaultTorrentProfiles(prefs).map((p) => p.id));
  profiles.forEach((profile) => {
    let host = profile.url;
    try {
      host = new URL(profile.url).host;
    } catch {
      /* keep the raw URL */
    }
    const options = [
      profile.savePath && `Save to ${profile.savePath}`,
      profile.labels && `Labels: ${profile.labels}`,
      profile.addPaused && "Adds paused",
      profile.sendTorrentFile && "Sends .torrent files",
      profile.client === "qbittorrent" && profile.sequential && "Sequential",
      profile.client === "qbittorrent" && profile.firstLastPiece && "First/last pieces first",
      profile.client === "qbittorrent" && profile.useNyaaName && "Uses Nyaa titles",
    ].filter(Boolean);
    const item = document.createElement("div");
    item.className = "ne-settings-monitor-item";
    item.innerHTML = `
      <div class="ne-settings-monitor-item__info">
        <span class="ne-settings-monitor-item__title ne-settings-client-name"></span>
        <div class="ne-settings-monitor-item__meta">
          <span>${escapeHtml(TORRENT_CLIENT_LABELS[profile.client])} · ${escapeHtml(host)}</span>
          ${defaults.has(profile.id) ? '<span class="ne-settings-monitor-item__new">Default</span>' : ""}
          ${options.map((text) => `<span>${escapeHtml(text)}</span>`).join("")}
        </div>
      </div>
      <span class="ne-settings-client-test" role="status"></span>
      <div class="ne-settings-monitor-item__actions">
        <button type="button" class="ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small" data-edit>Edit</button>
        <button type="button" class="ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small" data-delete>Delete</button>
      </div>
    `;
    item.querySelector("[data-edit]").addEventListener("click", () => neSettingsEditClientProfile(profile.id));
    item.querySelector("[data-delete]").addEventListener("click", () => neSettingsDeleteClientProfile(profile.id));
    item.querySelector(".ne-settings-client-name").textContent = profile.name;
    const status = item.querySelector(".ne-settings-client-test");
    status.dataset.profile = profile.id;
    const result = neClientTestResults.get(profile.id);
    if (result) {
      status.textContent = result.text;
      status.classList.add(result.ok ? "is-ok" : result.pending ? "is-pending" : "is-error");
    }
    listEl.appendChild(item);
  });
}

async function neSettingsTestAllClients(button) {
  const prefs = await loadStoredPreferences();
  const profiles = getTorrentProfiles(prefs);
  button.disabled = true;
  profiles.forEach((p) => neClientTestResults.set(p.id, { pending: true, text: "Testing…" }));
  neSettingsDisplayClientProfiles(prefs);
  await Promise.all(
    profiles.map(async (profile) => {
      let result;
      try {
        result = await browser.runtime.sendMessage({
          type: "testConnection",
          client: profile.client,
          url: profile.url,
          username: profile.client === "deluge" ? "" : profile.username,
          password: getTorrentProfilePassword(prefs, profile.id),
        });
      } catch (err) {
        result = { ok: false, message: err.message };
      }
      neSettingsRememberClientDir(profile.id, result);
      neClientTestResults.set(
        profile.id,
        result?.ok
          ? { ok: true, text: `✓ Connected${result.version ? ` (${result.version})` : ""}` }
          : { ok: false, text: `✗ ${neSettingsClientErrorText(result)}` },
      );
      neSettingsDisplayClientProfiles(await loadStoredPreferences());
    }),
  );
  button.disabled = false;
}

export function neSettingsWireClientsSection() {
  const button = document.getElementById("ne-clients-test-all");
  button?.addEventListener("click", () => neSettingsTestAllClients(button));
  document
    .getElementById("ne-clients-add")
    ?.addEventListener("click", () => neSettingsEditClientProfile());
  const refresh = document.getElementById("ne-client-status-refresh");
  refresh?.addEventListener("change", () => {
    neSettingsSave("clientStatusRefreshSeconds", normalizeClientStatusRefresh(refresh.value));
  });
}

// ── Editing client profiles on the Settings page ────────────────────────────
// The popup is still where a new address gets its one-time access prompt
// (the browser only shows it from an extension page); everything else can be
// changed here.

function neSettingsProfileFieldsHtml(profile, hasPassword) {
  return `
    <div class="ne-monitor-form__grid">
      <label class="ne-monitor-form__field">
        <span>Name</span>
        <input type="text" id="ne-cp-name" value="${escapeHtml(profile.name)}" maxlength="${TORRENT_PROFILE_NAME_MAX}" placeholder="e.g. Home NAS" autocomplete="off" />
      </label>
      <label class="ne-monitor-form__field">
        <span>Client</span>
        <select id="ne-cp-client">
          ${TORRENT_CLIENTS.map((id) => `<option value="${id}" ${id === profile.client ? "selected" : ""}>${TORRENT_CLIENT_LABELS[id]}</option>`).join("")}
        </select>
      </label>
      <label class="ne-monitor-form__field ne-monitor-form__field--wide">
        <span>Web UI address</span>
        <input type="text" id="ne-cp-url" value="${escapeHtml(profile.url)}" placeholder="http://192.168.1.100:8080" autocomplete="off" spellcheck="false" />
      </label>
      <label class="ne-monitor-form__field" data-cp-only="qbittorrent transmission">
        <span>Username <em>(optional)</em></span>
        <input type="text" id="ne-cp-username" value="${escapeHtml(profile.username)}" autocomplete="off" spellcheck="false" />
      </label>
      <label class="ne-monitor-form__field">
        <span>Password <em>(optional)</em></span>
        <input type="password" id="ne-cp-password" placeholder="${hasPassword ? "Unchanged (type to replace)" : "No password"}" autocomplete="new-password" />
      </label>
    </div>
    <p class="ne-monitor-form__hint" id="ne-cp-hint"></p>
    <p class="ne-monitor-form__hint">Send options (default client, save path, add paused and so on), categories, tags and labels are set in the client's own section once it's added.</p>
  `;
}

function neSettingsSyncProfileFields(modal) {
  const client = modal.querySelector("#ne-cp-client").value;
  modal.querySelectorAll("[data-cp-only]").forEach((el) => {
    el.hidden = !el.dataset.cpOnly.split(" ").includes(client);
  });
  modal.querySelector("#ne-cp-hint").textContent =
    client === "qbittorrent"
      ? "qBittorrent needs “Enable Cross-Site Request Forgery (CSRF) protection” turned off under Options → Web UI."
      : "";
}

function neSettingsReadProfileFields(modal, profile) {
  const value = (id) => modal.querySelector(id).value;
  const client = value("#ne-cp-client");
  return normalizeTorrentProfile({
    ...profile,
    name: value("#ne-cp-name"),
    client,
    url: value("#ne-cp-url"),
    username: client === "deluge" ? "" : value("#ne-cp-username"),
  });
}

async function neSettingsTestProfile(profile, prefs) {
  neClientTestResults.set(profile.id, { pending: true, text: "Testing…" });
  neSettingsDisplayClientProfiles(prefs);
  let result;
  try {
    result = await browser.runtime.sendMessage({
      type: "testConnection",
      client: profile.client,
      url: profile.url,
      username: profile.client === "deluge" ? "" : profile.username,
      password: getTorrentProfilePassword(prefs, profile.id),
    });
  } catch (err) {
    result = { ok: false, message: err.message };
  }
  neSettingsRememberClientDir(profile.id, result);
  neClientTestResults.set(
    profile.id,
    result?.ok
      ? { ok: true, text: `✓ Connected${result.version ? ` (${result.version})` : ""}` }
      : { ok: false, text: `✗ ${neSettingsClientErrorText(result)}` },
  );
  neSettingsDisplayClientProfiles(await loadStoredPreferences());
}

export async function neSettingsEditClientProfile(profileId = null) {
  const prefs = await loadStoredPreferences();
  const all = normalizeTorrentProfiles(prefs.torrentClientProfiles);
  const existing = all.find((p) => p.id === profileId);
  if (!existing && all.length >= TORRENT_PROFILES_MAX) {
    window.alert(`You can have up to ${TORRENT_PROFILES_MAX} clients.`);
    return;
  }
  const profile =
    existing ||
    normalizeTorrentProfile(
      {
        id: createTorrentProfileId(),
        name: defaultTorrentProfileName("qbittorrent", all),
        client: "qbittorrent",
        isDefault: !all.length,
      },
      all.length,
    );
  const passwords = normalizeTorrentPasswords(prefs.torrentClientPasswords);

  openMonitorModal({
    title: existing ? `Edit ${existing.name}` : "Add a torrent client",
    confirmLabel: existing ? "Save" : "Add client",
    bodyHtml: neSettingsProfileFieldsHtml(profile, !!passwords[profile.id]),
    onOpen: (modal) => {
      modal.classList.add("ne-client-editor");
      neSettingsSyncProfileFields(modal);
      modal.querySelector("#ne-cp-client").addEventListener("change", (event) => {
        neSettingsSyncProfileFields(modal);
        // A name that was filled in for the old client follows the new one.
        const nameInput = modal.querySelector("#ne-cp-name");
        if (isAutoTorrentProfileName(nameInput.value)) {
          nameInput.value = defaultTorrentProfileName(event.target.value, all, profile.id);
        }
      });
    },
    onConfirm: async (modal) => {
      const next = neSettingsReadProfileFields(modal, profile);
      if (!/^https?:\/\/[^/\s]+/i.test(next.url)) {
        showNotification("Enter the Web UI address, starting with http:// or https://", false);
        return false;
      }
      const typed = modal.querySelector("#ne-cp-password").value;
      const latest = await loadStoredPreferences();
      const list = normalizeTorrentProfiles(latest.torrentClientProfiles);
      const index = list.findIndex((p) => p.id === next.id);
      if (index === -1) list.push(next);
      else list[index] = next;
      const nextPasswords = normalizeTorrentPasswords(latest.torrentClientPasswords);
      if (typed) nextPasswords[next.id] = typed;
      await savePreferences({ torrentClientProfiles: list, torrentClientPasswords: nextPasswords });
      const saved = await loadStoredPreferences();
      neSettingsLoadValues();
      // Tests right away, so a missing access permission shows up here.
      neSettingsTestProfile(next, saved);
      return true;
    },
  });
}

async function neSettingsDeleteClientProfile(profileId) {
  const prefs = await loadStoredPreferences();
  const profile = normalizeTorrentProfiles(prefs.torrentClientProfiles).find((p) => p.id === profileId);
  if (!profile) return;
  const confirmed = await neSettingsConfirmModal({
    title: `Delete ${profile.name}?`,
    paragraphs: ["The client stays as it is; this only removes it from Nyaa Enhancer."],
    notes: ["Monitors that send to this client automatically stop doing so."],
    confirmLabel: "Delete client",
    danger: true,
  });
  if (!confirmed) return;
  const latest = await loadStoredPreferences();
  const passwords = normalizeTorrentPasswords(latest.torrentClientPasswords);
  delete passwords[profileId];
  const lists = normalizeQbtProfileLists(latest.qbtProfileLists);
  delete lists[profileId];
  const labelLists = normalizeClientLabelLists(latest.clientLabelLists);
  delete labelLists[profileId];
  const savePaths = Object.fromEntries(
    Object.entries(normalizeSendSavePathProfiles(latest.sendSavePathProfiles)).filter(
      ([id]) => id !== profileId,
    ),
  );
  neClientTestResults.delete(profileId);
  neClientDefaultDirs.delete(profileId);
  await savePreferences({
    torrentClientProfiles: normalizeTorrentProfiles(latest.torrentClientProfiles).filter(
      (p) => p.id !== profileId,
    ),
    torrentClientPasswords: passwords,
    qbtProfileLists: lists,
    clientLabelLists: labelLists,
    sendSavePathProfiles: savePaths,
  });
  neSettingsLoadValues();
}

// ── Keyboard shortcuts ─────────────────────────────────────────────────────

let neShortcutRecording = null;

export function neSettingsUpdateShortcutsSection(enabled) {
  const section = document.getElementById("ne-shortcuts-options");
  if (!section) return;
  section.classList.toggle("is-disabled", !enabled);
  section.querySelectorAll("button").forEach((button) => {
    button.disabled = !enabled;
  });
}

export function neSettingsRenderShortcuts(prefs) {
  const list = document.getElementById("ne-shortcut-list");
  if (!list || neShortcutRecording) return;
  const bindings = getShortcutBindings(prefs);
  const off = getDisabledShortcuts(prefs);
  list.innerHTML = "";
  KEYBOARD_ACTIONS.forEach((action) => {
    const row = document.createElement("div");
    row.className = "ne-shortcut-row";
    row.classList.toggle("is-off", off.has(action.id));
    row.innerHTML = `
      <div class="ne-settings-row__info">
        <span class="ne-settings-row__label"></span>
        <span class="ne-settings-row__hint"></span>
      </div>
      <button type="button" class="ne-shortcut-key" data-action="${action.id}"></button>
      <button type="button" class="ne-settings-toggle ne-shortcut-toggle" role="switch" aria-checked="false">
        <span class="ne-settings-toggle__thumb"></span>
      </button>
    `;
    const toggle = row.querySelector(".ne-shortcut-toggle");
    neSettingsSyncToggleVisual(toggle, !off.has(action.id));
    toggle.setAttribute("aria-label", `Use the “${action.label}” shortcut`);
    toggle.addEventListener("click", () => neSettingsToggleShortcut(action.id, toggle));
    row.querySelector(".ne-settings-row__label").textContent = action.label;
    row.querySelector(".ne-settings-row__hint").textContent = action.hint;
    const key = row.querySelector(".ne-shortcut-key");
    key.textContent = formatCombo(bindings[action.id]);
    key.classList.toggle("is-unset", !bindings[action.id]);
    key.title =
      bindings[action.id] === action.defaultKey
        ? "Default key. Click to change."
        : `Default: ${formatCombo(action.defaultKey)}. Click to change.`;
    key.addEventListener("click", () => neSettingsRecordShortcut(action.id, key));
    list.appendChild(row);
  });
  neSettingsUpdateShortcutsSection(prefs.keyboardShortcutsEnabled !== false);
}

async function neSettingsToggleShortcut(actionId, toggle) {
  if (toggle.disabled) return;
  const prefs = await loadStoredPreferences();
  const off = getDisabledShortcuts(prefs);
  const turningOn = off.has(actionId);
  if (turningOn) off.delete(actionId);
  else off.add(actionId);
  toggle.disabled = true;
  const saved = await neSettingsSave("keyboardShortcutsOff", [...off]);
  toggle.disabled = false;
  if (!saved) return;
  neSettingsSyncToggleVisual(toggle, turningOn);
  toggle.closest(".ne-shortcut-row")?.classList.toggle("is-off", !turningOn);
}

function neSettingsStopRecording() {
  if (!neShortcutRecording) return;
  document.removeEventListener("keydown", neShortcutRecording.onKey, true);
  document.removeEventListener("mousedown", neShortcutRecording.onOutside, true);
  delete document.body.dataset.neRecordingShortcut;
  neShortcutRecording = null;
}

async function neSettingsSaveShortcut(actionId, combo) {
  const prefs = await loadStoredPreferences();
  const bindings = getShortcutBindings(prefs);
  const status = document.getElementById("ne-shortcuts-status");
  let note = "";
  if (combo) {
    for (const action of KEYBOARD_ACTIONS) {
      if (action.id !== actionId && bindings[action.id] === combo) {
        bindings[action.id] = "";
        note = `${formatCombo(combo)} was used by “${action.label}”, which is now off.`;
      }
    }
  }
  bindings[actionId] = combo;
  await neSettingsSave("keyboardShortcuts", bindings);
  neSettingsRenderShortcuts({ ...prefs, keyboardShortcuts: bindings });
  if (note) neSettingsShowFadingStatus(status, note, 7000);
}

function neSettingsRecordShortcut(actionId, button) {
  neSettingsStopRecording();
  const previous = button.textContent;
  button.textContent = "Press a key…";
  button.classList.add("is-recording");
  document.body.dataset.neRecordingShortcut = "1";

  const finish = (combo) => {
    neSettingsStopRecording();
    button.classList.remove("is-recording");
    if (combo === undefined) {
      button.textContent = previous;
      return;
    }
    neSettingsSaveShortcut(actionId, combo);
  };
  const onKey = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") return finish(undefined);
    if (event.key === "Backspace" || event.key === "Delete") return finish("");
    const combo = comboFromEvent(event);
    if (combo) finish(combo);
  };
  const onOutside = (event) => {
    if (event.target !== button) finish(undefined);
  };
  neShortcutRecording = { onKey, onOutside };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onOutside, true);
}

export function neSettingsWireShortcutsSection() {
  document.getElementById("ne-shortcuts-reset")?.addEventListener("click", async () => {
    neSettingsStopRecording();
    await neSettingsSave("keyboardShortcuts", {});
    await neSettingsSave("keyboardShortcutsOff", []);
    const prefs = await loadStoredPreferences();
    neSettingsRenderShortcuts(prefs);
    neSettingsShowFadingStatus(
      document.getElementById("ne-shortcuts-status"),
      "✓ Shortcuts reset to their defaults and all switched on.",
    );
  });
}

const VIBE_MIX_DEFAULTS = { genre: 34, tags: 33, studio: 33 };
const vibeMixState = { ...VIBE_MIX_DEFAULTS, dragging: false };

function clampVibePct(value, fallback = 0) {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
}

function normalizeVibeMix(genre, tags, studio) {
  let g = clampVibePct(genre, VIBE_MIX_DEFAULTS.genre);
  let t = clampVibePct(tags, VIBE_MIX_DEFAULTS.tags);
  let s = clampVibePct(studio, VIBE_MIX_DEFAULTS.studio);
  const sum = g + t + s;
  if (sum <= 0) return { ...VIBE_MIX_DEFAULTS };
  if (sum === 100) return { genre: g, tags: t, studio: s };
  g = Math.round((g * 100) / sum);
  t = Math.round((t * 100) / sum);
  s = 100 - g - t;
  if (s < 0) {
    t = Math.max(0, t + s);
    s = 100 - g - t;
  }
  return { genre: g, tags: t, studio: s };
}

function vibeKnobPositions(mix = vibeMixState) {
  return { a: mix.genre, b: mix.genre + mix.tags };
}

function vibeMixFromKnobs(a, b) {
  const left = clampVibePct(Math.min(a, b));
  const right = clampVibePct(Math.max(a, b));
  return {
    genre: left,
    tags: right - left,
    studio: 100 - right,
  };
}

function vibeMixFromWeight(which, value) {
  const next = clampVibePct(value);
  const rest = 100 - next;
  const keys = ["genre", "tags", "studio"].filter((key) => key !== which);
  const restSum = keys.reduce((sum, key) => sum + vibeMixState[key], 0);
  const mix = { genre: 0, tags: 0, studio: 0, [which]: next };
  if (restSum <= 0) {
    mix[keys[0]] = rest;
    mix[keys[1]] = 0;
    return mix;
  }
  mix[keys[0]] = Math.round((vibeMixState[keys[0]] * rest) / restSum);
  mix[keys[1]] = rest - mix[keys[0]];
  return mix;
}

function renderVibeMix() {
  const root = document.getElementById("ne-vibe-mix");
  if (!root) return;
  const { genre, tags, studio } = vibeMixState;
  const { a, b } = vibeKnobPositions();
  root.style.setProperty("--vibe-a", `${a}%`);
  root.style.setProperty("--vibe-b", `${b}%`);

  const genreNum = document.getElementById("ne-similar-vibe-genre-num");
  const tagsNum = document.getElementById("ne-similar-vibe-tags-num");
  const studioNum = document.getElementById("ne-similar-vibe-studio-num");
  if (genreNum) genreNum.value = genre;
  if (tagsNum) tagsNum.value = tags;
  if (studioNum) studioNum.value = studio;

  const knobA = root.querySelector('[data-knob="a"]');
  const knobB = root.querySelector('[data-knob="b"]');
  if (knobA) {
    knobA.setAttribute("aria-valuenow", String(a));
    knobA.setAttribute("aria-valuetext", `Genres ${genre} percent, tags ${tags} percent`);
    knobA.style.left = `${a}%`;
    knobA.style.zIndex = a === b && a > 50 ? "4" : "3";
  }
  if (knobB) {
    knobB.setAttribute("aria-valuenow", String(b));
    knobB.setAttribute("aria-valuetext", `Tags ${tags} percent, studio ${studio} percent`);
    knobB.style.left = `${b}%`;
    knobB.style.zIndex = a === b && a <= 50 ? "4" : "2";
  }
}

let vibeMixSaveTimer = 0;
let vibeMixSaved = { ...VIBE_MIX_DEFAULTS };

async function commitVibeMix() {
  const mix = {
    genre: vibeMixState.genre,
    tags: vibeMixState.tags,
    studio: vibeMixState.studio,
  };
  if (
    mix.genre === vibeMixSaved.genre &&
    mix.tags === vibeMixSaved.tags &&
    mix.studio === vibeMixSaved.studio
  ) {
    return;
  }
  const previous = { ...vibeMixSaved };
  vibeMixSaved = { ...mix };
  try {
    await savePreferences({
      similarVibeGenreWeight: mix.genre,
      similarVibeTagWeight: mix.tags,
      similarVibeStudioWeight: mix.studio,
    });
    await handleSettingChange("similarVibeGenreWeight", mix.genre);
  } catch {
    vibeMixSaved = previous;
    applyVibeMix(previous, { save: false });
  }
}

function scheduleVibeMixSave() {
  clearTimeout(vibeMixSaveTimer);
  vibeMixSaveTimer = setTimeout(() => commitVibeMix(), 160);
}

function applyVibeMix(mix, { save = false, immediate = false } = {}) {
  const next = normalizeVibeMix(mix.genre, mix.tags, mix.studio);
  vibeMixState.genre = next.genre;
  vibeMixState.tags = next.tags;
  vibeMixState.studio = next.studio;
  renderVibeMix();
  if (!save) return;
  if (immediate) {
    clearTimeout(vibeMixSaveTimer);
    commitVibeMix();
    return;
  }
  scheduleVibeMixSave();
}

function vibePctFromPointer(clientX) {
  const slider = document.getElementById("ne-vibe-mix-slider");
  if (!slider) return 0;
  const rect = slider.getBoundingClientRect();
  if (!rect.width) return 0;
  return clampVibePct(((clientX - rect.left) / rect.width) * 100);
}

function moveVibeKnob(which, pct) {
  let { a, b } = vibeKnobPositions();
  if (which === "a") {
    a = pct;
    if (a > b) b = a;
  } else {
    b = pct;
    if (b < a) a = b;
  }
  applyVibeMix(vibeMixFromKnobs(a, b), { save: true });
}

function nearestVibeKnob(pct) {
  const { a, b } = vibeKnobPositions();
  return Math.abs(pct - a) <= Math.abs(pct - b) ? "a" : "b";
}

function setVibeMixActiveKnob(which) {
  const root = document.getElementById("ne-vibe-mix");
  if (!root) return;
  root.querySelectorAll(".ne-vibe-mix__knob").forEach((knob) => {
    knob.classList.toggle("is-active", knob.dataset.knob === which);
  });
  root.querySelectorAll(".ne-vibe-mix__item").forEach((item) => {
    const key = item.dataset.vibe;
    const on =
      which === "a" ? key === "genre" || key === "tags" : key === "tags" || key === "studio";
    item.classList.toggle("is-active", !!which && on);
  });
}

export function neSettingsSetVibeMix(genre, tags, studio) {
  if (vibeMixState.dragging) return;
  const mix = normalizeVibeMix(genre, tags, studio);
  vibeMixState.genre = mix.genre;
  vibeMixState.tags = mix.tags;
  vibeMixState.studio = mix.studio;
  vibeMixSaved = { ...mix };
  renderVibeMix();
}

export function neSettingsUpdateSimilarVibeInputs(enabled) {
  const box = document.getElementById("ne-similar-vibe-weights");
  if (box) {
    box.classList.toggle("is-disabled", !enabled);
    box.querySelectorAll("input, button").forEach((el) => {
      el.disabled = !enabled;
    });
  }
  document
    .querySelectorAll(".ne-settings-page [data-depends-on='showSimilarSection']")
    .forEach((row) => {
      row.classList.toggle("is-disabled", !enabled);
      const toggle = row.querySelector(".ne-settings-toggle");
      if (toggle) toggle.disabled = !enabled;
    });
  const cache = document.getElementById("ne-similar-cache");
  if (cache) {
    cache.classList.toggle("is-disabled", !enabled);
    cache.querySelectorAll("button").forEach((el) => {
      el.disabled = !enabled;
    });
  }
}

export function neSettingsUpdateSimilarTmdbDisclaimer(enabled) {
  const el = document.getElementById("ne-similar-tmdb-disclaimer");
  if (el) el.classList.toggle("is-visible", !!enabled);
}

export function neSettingsWireVibeWeights() {
  const root = document.getElementById("ne-vibe-mix");
  const slider = document.getElementById("ne-vibe-mix-slider");
  if (!root || !slider) return;

  renderVibeMix();

  const startDrag = (which, event) => {
    if (root.closest(".is-disabled")) return;
    vibeMixState.dragging = true;
    setVibeMixActiveKnob(which);
    slider.setPointerCapture?.(event.pointerId);
    moveVibeKnob(which, vibePctFromPointer(event.clientX));
  };

  const stopDrag = () => {
    if (!vibeMixState.dragging) return;
    vibeMixState.dragging = false;
    setVibeMixActiveKnob(null);
    clearTimeout(vibeMixSaveTimer);
    commitVibeMix();
  };

  slider.addEventListener("pointerdown", (event) => {
    if (event.button != null && event.button !== 0) return;
    const which = event.target.closest(".ne-vibe-mix__knob")?.dataset.knob
      || nearestVibeKnob(vibePctFromPointer(event.clientX));
    startDrag(which, event);
  });

  slider.addEventListener("pointermove", (event) => {
    if (!vibeMixState.dragging) return;
    const which = root.querySelector(".ne-vibe-mix__knob.is-active")?.dataset.knob;
    if (!which) return;
    moveVibeKnob(which, vibePctFromPointer(event.clientX));
  });

  slider.addEventListener("pointerup", stopDrag);
  slider.addEventListener("pointercancel", stopDrag);
  slider.addEventListener("lostpointercapture", stopDrag);

  root.querySelectorAll(".ne-vibe-mix__knob").forEach((knob) => {
    knob.addEventListener("keydown", (event) => {
      const step = event.shiftKey ? 5 : 1;
      let delta = 0;
      if (event.key === "ArrowLeft" || event.key === "Down") delta = -step;
      else if (event.key === "ArrowRight" || event.key === "Up") delta = step;
      else if (event.key === "Home") {
        event.preventDefault();
        moveVibeKnob(knob.dataset.knob, knob.dataset.knob === "a" ? 0 : vibeKnobPositions().a);
        commitVibeMix();
        return;
      } else if (event.key === "End") {
        event.preventDefault();
        moveVibeKnob(knob.dataset.knob, knob.dataset.knob === "b" ? 100 : vibeKnobPositions().b);
        commitVibeMix();
        return;
      } else return;
      event.preventDefault();
      const { a, b } = vibeKnobPositions();
      moveVibeKnob(knob.dataset.knob, (knob.dataset.knob === "a" ? a : b) + delta);
      commitVibeMix();
    });
  });

  [
    ["genre", "ne-similar-vibe-genre-num"],
    ["tags", "ne-similar-vibe-tags-num"],
    ["studio", "ne-similar-vibe-studio-num"],
  ].forEach(([which, id]) => {
    const input = document.getElementById(id);
    if (!input) return;
    const commit = () => {
      applyVibeMix(vibeMixFromWeight(which, input.value), { save: true, immediate: true });
    };
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
  });

  document.getElementById("ne-similar-reset-mix")?.addEventListener("click", () => {
    applyVibeMix(VIBE_MIX_DEFAULTS, { save: true, immediate: true });
  });
}

export function neSettingsWireSimilarCache() {
  const button = document.getElementById("ne-similar-clear-cache");
  const status = document.getElementById("ne-similar-clear-cache-status");
  const usageEl = document.getElementById("ne-similar-cache-usage");
  if (!button) return;

  const renderUsage = async () => {
    if (!usageEl) return;
    try {
      const usage = await getSimilarCacheUsage();
      const total = usageEl.querySelector("[data-cache-total]");
      const parts = usageEl.querySelector("[data-cache-parts]");
      if (total) total.textContent = formatSimilarCacheBytes(usage.total);
      if (parts) {
        parts.textContent = [
          `Identify ${formatSimilarCacheBytes(usage.identify)}`,
          `Recs ${formatSimilarCacheBytes(usage.recs)}`,
          `AnimeAPI ${formatSimilarCacheBytes(usage.animeapi)}`,
          `Details ${formatSimilarCacheBytes(usage.details)}`,
        ].join(" · ");
      }
      usageEl.hidden = false;
    } catch {
      usageEl.hidden = true;
    }
  };

  renderUsage();
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (!Object.keys(changes || {}).some(isSimilarCacheKey)) return;
    if (!document.getElementById("ne-similar-cache-usage")) return;
    renderUsage();
  });

  button.addEventListener("click", async () => {
    button.disabled = true;
    if (status) status.textContent = "Clearing…";
    try {
      await clearSimilarCaches();
      await renderUsage();
      if (status) {
        status.textContent =
          "Cleared Similar caches. Open Similar again to fetch fresh results.";
      }
    } catch {
      if (status) status.textContent = "Couldn't clear the cache.";
    } finally {
      button.disabled = false;
    }
  });
}

export function neSettingsWireScreenshotInputs() {
  const attach = (inputId, settingKey, defaultValue, minValue) => {
    const input = document.getElementById(inputId);
    if (!input) return;
    const commit = async () => {
      const previous = input.value;
      let value = parseFloat(input.value);
      if (!isFinite(value) || value < minValue) {
        value = defaultValue;
        input.value = value;
      }
      const saved = await neSettingsSave(settingKey, value);
      if (!saved) input.value = previous;
    };
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
  };
  attach("ne-sp-hover-delay", "screenshotPreviewHoverDelay", 2, 0);
  attach("ne-sp-slide-delay", "screenshotPreviewSlideDelay", 2, 0.1);
}

export function neSettingsWireShowMoreSection() {
  const untilInput = document.getElementById("ne-show-more-until-visible");
  const commitUntil = async () => {
    if (!untilInput) return;
    const previous = untilInput.value;
    const value = neSettingsNormalizeShowMoreUntilVisible(untilInput.value);
    untilInput.value = String(value);
    const saved = await neSettingsSave("showMoreUntilVisible", value);
    if (!saved) untilInput.value = previous;
  };
  untilInput?.addEventListener("change", commitUntil);
  untilInput?.addEventListener("blur", commitUntil);

  const delayInput = document.getElementById("ne-show-more-auto-delay");
  const commitDelay = async () => {
    if (!delayInput) return;
    const previous = delayInput.value;
    const seconds = neSettingsNormalizeShowMoreAutoDelaySeconds(delayInput.value);
    delayInput.value = String(seconds);
    const saved = await neSettingsSave(
      "showMoreAutoDelayMs",
      neSettingsShowMoreAutoDelaySecondsToMs(seconds),
    );
    if (!saved) delayInput.value = previous;
  };
  delayInput?.addEventListener("change", commitDelay);
  delayInput?.addEventListener("blur", commitDelay);

  document
    .getElementById("ne-show-more-auto-delay-reset")
    ?.addEventListener("click", async () => {
      if (!delayInput || delayInput.disabled) return;
      const previous = delayInput.value;
      delayInput.value = String(NE_SETTINGS_AUTOLOAD_DELAY_DEFAULT_SEC);
      const saved = await neSettingsSave(
        "showMoreAutoDelayMs",
        neSettingsShowMoreAutoDelaySecondsToMs(
          NE_SETTINGS_AUTOLOAD_DELAY_DEFAULT_SEC,
        ),
      );
      if (!saved) delayInput.value = previous;
    });
}

export function neSettingsWireQuickSearchSection() {
  const select = document.getElementById("ne-quicksearch-provider");
  select?.addEventListener("change", async () => {
    const value = select.value === "tmdb" ? "tmdb" : "tenrai";
    const saved = await neSettingsSave("quickSearchAnimeProvider", value);
    if (!saved) {
      const prefs = await loadStoredPreferences();
      select.value = prefs.quickSearchAnimeProvider === "tmdb" ? "tmdb" : "tenrai";
    }
  });
}

export function neSettingsWireHistorySection() {
  const input = document.getElementById("ne-history-max-events");
  const commitCap = async () => {
    if (!input) return;
    const previous = input.value;
    const value = neNormalizeHistoryMaxEvents(input.value);
    input.value = String(value);
    const saved = await neSettingsSave("historyMaxEvents", value);
    if (!saved) input.value = previous;
  };
  input?.addEventListener("change", commitCap);
  input?.addEventListener("blur", commitCap);

  const button = document.getElementById("ne-history-clear-settings");
  const status = document.getElementById("ne-history-clear-settings-status");
  button?.addEventListener("click", async () => {
    button.disabled = true;
    if (status) status.textContent = "Clearing…";
    try {
      await clearHistory();
      if (status) status.textContent = "History cleared.";
    } catch {
      if (status) status.textContent = "Couldn't clear history.";
    } finally {
      button.disabled = false;
    }
  });
}

// ── Cloud Sync ──────────────────────────────────────────────────────────────

const NE_CLOUD_WATCHED_KEYS = new Set([
  CLOUD_SYNC_STATE_KEY,
  "cloudSyncEnabled",
  "cloudSyncUrl",
  "cloudSyncIncludeCredentials",
  "cloudSyncIncludeHistory",
  "webdavUsername",
  "webdavPassword",
  "cloudSyncCheckMinutes",
]);

function neCloudTimeAgo(ms) {
  if (!ms) return "Never";
  const diff = Date.now() - ms;
  if (diff < 45_000) return "Just now";
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `${mins} min${mins === 1 ? "" : "s"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return new Date(ms).toLocaleString();
}

function neCloudSetCheck(el, kind, text) {
  if (!el) return;
  el.className = `ne-cloud-check ne-cloud-check--${kind}`;
  el.textContent = text || "";
  el.hidden = !text;
}

function neCloudRenderUrlCheck(value) {
  const el = document.getElementById("ne-cloud-url-check");
  const result = validateWebdavUrl(value);
  if (result.empty) neCloudSetCheck(el, "info", "");
  else if (!result.ok) neCloudSetCheck(el, "error", result.message);
  else if (result.warnings.length) neCloudSetCheck(el, "warn", result.warnings.join(" "));
  else neCloudSetCheck(el, "ok", "The address looks valid. Press Test connection to check it with your login.");
  return result;
}

async function neCloudSend(message) {
  try {
    const result = await browser.runtime.sendMessage(message);
    if (result) return result;
  } catch {
    /* handled below */
  }
  return {
    ok: false,
    code: "unknown",
    message: "The extension didn't answer. Reload this page and try again.",
  };
}

function neCloudStatusRow(list, label, value, kind = "") {
  const term = document.createElement("dt");
  term.textContent = label;
  const detail = document.createElement("dd");
  detail.textContent = value;
  if (kind) detail.className = `ne-cloud-status__value--${kind}`;
  list.append(term, detail);
}

async function neCloudRenderStatus(given) {
  const status = given || (await neCloudSend({ type: "cloudSyncStatus" }));
  const account = document.getElementById("ne-cloud-account");
  const list = document.getElementById("ne-cloud-status");
  if (!account || !list || status.ok === false) return;

  if (!status.hasCredentials) {
    neCloudSetCheck(
      account,
      "warn",
      "No WebDAV login in this browser yet. Add it in the extension popup → Settings → Cloud Sync (WebDAV).",
    );
  } else if (status.url && !status.hasPermission) {
    neCloudSetCheck(
      account,
      "warn",
      `Logged in as ${status.username}, but your browser hasn't allowed access to this server yet. Press Connect in the extension popup.`,
    );
  } else {
    neCloudSetCheck(account, "info", `Login: ${status.username} (change it in the extension popup).`);
  }

  list.replaceChildren();
  let state = "Off";
  let kind = "muted";
  if (status.enabled) {
    if (status.lastError?.code === "auth_failed") {
      state = "Paused: the server rejected the login";
      kind = "error";
    } else if (status.pausedUntil > Date.now()) {
      const until = new Date(status.pausedUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      state = `Paused until about ${until} (server refusing requests)`;
      kind = "error";
    } else if (status.lastError) {
      state = "On, but the last sync failed";
      kind = "error";
    } else if (status.pending) {
      state = `On, ${status.pending} change${status.pending === 1 ? "" : "s"} waiting to upload`;
      kind = "warn";
    } else if (status.lastSyncAt) {
      state = "On, up to date";
      kind = "ok";
    } else {
      state = "On, waiting for the first sync";
      kind = "warn";
    }
  }
  neCloudStatusRow(list, "Sync", state, kind);
  if (status.enabled) {
    const option = CLOUD_SYNC_CHECK_OPTIONS.find((item) => item.value === status.checkMinutes);
    neCloudStatusRow(
      list,
      "Checks",
      option ? option.label.replace(" (default)", "") : "Every 5 minutes",
    );
  }
  if (status.lastError) {
    neCloudStatusRow(
      list,
      "Problem",
      `${status.lastError.message} (${neCloudTimeAgo(status.lastError.at).toLowerCase()})`,
      "error",
    );
  }
  neCloudStatusRow(list, "Last synced", neCloudTimeAgo(status.lastSyncAt));
  neCloudStatusRow(
    list,
    "Cloud copy",
    status.lastRemoteUpdatedAt
      ? `Updated ${neCloudTimeAgo(status.lastRemoteUpdatedAt).toLowerCase()}${status.lastRemoteDevice ? ` by ${status.lastRemoteDevice}` : ""}`
      : "Not found yet",
  );
  neCloudStatusRow(list, "This browser", status.deviceName || "Unknown");

  ["ne-cloud-sync-now", "ne-cloud-upload", "ne-cloud-download"].forEach((id) => {
    const button = document.getElementById(id);
    if (button && !button.dataset.busy) button.disabled = !status.enabled;
  });
}

function neCloudDescribeTest(result) {
  if (!result.ok) return ["error", result.message || cloudSyncErrorMessage(result.code)];
  if (!result.remote) {
    return ["ok", "Connected. There's no cloud copy yet, so this browser's settings will be uploaded when you turn sync on."];
  }
  if (!result.remote.valid) {
    return ["warn", "Connected, but the settings.json in the nyaa-enhancer folder isn't a valid Nyaa Enhancer file."];
  }
  const from = result.remote.device ? ` by ${result.remote.device}` : "";
  return [
    "ok",
    `Connected. Found a cloud copy updated ${neCloudTimeAgo(result.remote.updatedAt).toLowerCase()}${from}. Turning sync on in this browser will use it.`,
  ];
}

async function neCloudRunAction(button, message, busyText, doneText) {
  const status = document.getElementById("ne-cloud-action-status");
  button.disabled = true;
  button.dataset.busy = "1";
  if (status) status.textContent = busyText;
  const result = await neCloudSend(message);
  delete button.dataset.busy;
  button.disabled = false;
  if (result.ok) neSettingsShowFadingStatus(status, doneText);
  else if (status) status.textContent = result.message || cloudSyncErrorMessage(result.code);
  await neCloudRenderStatus();
}

export function neSettingsWireCloudSyncSection() {
  const input = document.getElementById("ne-cloud-url");
  if (!input) return;

  const interval = document.getElementById("ne-cloud-check-interval");
  loadStoredPreferences().then((prefs) => {
    if (document.activeElement !== input) input.value = prefs.cloudSyncUrl || "";
    neCloudRenderUrlCheck(input.value);
    if (interval) {
      interval.value = String(normalizeCloudSyncCheckMinutes(prefs.cloudSyncCheckMinutes));
    }
  });
  interval?.addEventListener("change", () => {
    neSettingsSave("cloudSyncCheckMinutes", normalizeCloudSyncCheckMinutes(interval.value));
  });

  input.addEventListener("input", () => {
    neCloudRenderUrlCheck(input.value);
    neCloudSetCheck(document.getElementById("ne-cloud-test-result"), "info", "");
  });
  input.addEventListener("change", async () => {
    const result = neCloudRenderUrlCheck(input.value);
    if (!result.ok && !result.empty) return;
    const value = result.ok ? result.url : "";
    input.value = value;
    await neSettingsSave("cloudSyncUrl", value);
  });

  const testButton = document.getElementById("ne-cloud-test");
  testButton?.addEventListener("click", async () => {
    const resultEl = document.getElementById("ne-cloud-test-result");
    const address = neCloudRenderUrlCheck(input.value);
    if (!address.ok) {
      neCloudSetCheck(resultEl, "error", address.empty ? "Enter your WebDAV folder address first." : address.message);
      return;
    }
    testButton.disabled = true;
    neCloudSetCheck(resultEl, "info", "Checking the connection…");
    if (input.value !== address.url) input.value = address.url;
    const prefs = await loadStoredPreferences();
    if (prefs.cloudSyncUrl !== address.url) await neSettingsSave("cloudSyncUrl", address.url);
    const result = await neCloudSend({ type: "cloudSyncTest", url: address.url });
    testButton.disabled = false;
    const [kind, text] = neCloudDescribeTest(result);
    neCloudSetCheck(resultEl, kind, text);
    await neCloudRenderStatus();
  });

  const syncNow = document.getElementById("ne-cloud-sync-now");
  syncNow?.addEventListener("click", () =>
    neCloudRunAction(syncNow, { type: "cloudSyncNow" }, "Syncing…", "Synced."),
  );

  const upload = document.getElementById("ne-cloud-upload");
  upload?.addEventListener("click", async () => {
    const confirmed = await neSettingsConfirmModal({
      title: "Replace the cloud copy?",
      paragraphs: ["The cloud copy is overwritten with this browser's settings. Your other browsers take them on their next sync."],
      notes: ["Use this if the cloud copy is broken or you want this browser to be the one everything follows."],
      confirmLabel: "Replace cloud copy",
      danger: true,
    });
    if (confirmed) {
      neCloudRunAction(upload, { type: "cloudSyncUpload" }, "Uploading…", "Cloud copy replaced.");
    }
  });

  const download = document.getElementById("ne-cloud-download");
  download?.addEventListener("click", async () => {
    const confirmed = await neSettingsConfirmModal({
      title: "Replace this browser's settings?",
      paragraphs: ["This browser's settings are overwritten with the cloud copy, including changes that haven't been uploaded yet."],
      notes: ["This can't be undone. Export your settings first if you want a backup."],
      confirmLabel: "Replace this browser",
      danger: true,
    });
    if (confirmed) {
      neCloudRunAction(download, { type: "cloudSyncDownload" }, "Downloading…", "Settings replaced with the cloud copy.");
    }
  });

  let renderTimer = 0;
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" && area !== "sync") return;
    if (!document.getElementById("ne-cloud-status")) return;
    if (changes.cloudSyncCheckMinutes && interval) {
      interval.value = String(normalizeCloudSyncCheckMinutes(changes.cloudSyncCheckMinutes.newValue));
    }
    if (changes.cloudSyncUrl && document.activeElement !== input) {
      input.value = changes.cloudSyncUrl.newValue || "";
      neCloudRenderUrlCheck(input.value);
    }
    if (!Object.keys(changes).some((key) => NE_CLOUD_WATCHED_KEYS.has(key))) return;
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => neCloudRenderStatus(), 150);
  });

  // Keep the "x minutes ago" times fresh while the page is open.
  setInterval(() => {
    if (document.getElementById("ne-cloud-status") && !document.hidden) neCloudRenderStatus();
  }, 30_000);

  // Opening Settings also checks the cloud for changes from other browsers.
  neCloudSend({ type: "cloudSyncWake" }).then((status) => neCloudRenderStatus(status));
}

function neSettingsIsCacheKey(key) {
  return (
    isSimilarCacheKey(key) ||
    isAnimetoshoCacheKey(key) ||
    XEM_ALL_NAMES_STORAGE_KEYS.includes(key)
  );
}

export function neSettingsWireAnimetoshoCache() {
  const button = document.getElementById("ne-animetosho-clear-cache");
  const status = document.getElementById("ne-animetosho-clear-cache-status");
  const sizeEl = document.querySelector("[data-animetosho-cache-size]");
  if (!button) return;

  const canMeasure = typeof browser.storage?.local?.getBytesInUse === "function";
  const renderUsage = async () => {
    if (!canMeasure || !sizeEl) return;
    const bytes = await getBytesInUse(ANIMETOSHO_LOOKUP_CACHE_KEY);
    sizeEl.textContent = formatSimilarCacheBytes(bytes);
    sizeEl.hidden = false;
  };

  renderUsage().catch(() => {});
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (!Object.keys(changes || {}).some(isAnimetoshoCacheKey)) return;
    if (!document.getElementById("ne-animetosho-cache")) return;
    renderUsage().catch(() => {});
  });

  button.addEventListener("click", async () => {
    button.disabled = true;
    if (status) status.textContent = "Clearing…";
    try {
      await clearAnimetoshoLookupCache();
      await renderUsage().catch(() => {});
      if (status) {
        status.textContent =
          "Cleared AnimeTosho cache. Reload open Nyaa pages to look links up again.";
      }
    } catch (error) {
      console.error("[Nyaa Enhancer] Failed to clear AnimeTosho cache.", error);
      if (status) status.textContent = "Couldn't clear the cache.";
    } finally {
      button.disabled = false;
    }
  });
}

export function neSettingsWireCacheSection() {
  const button = document.getElementById("ne-cache-clear-all");
  const status = document.getElementById("ne-cache-clear-all-status");
  if (!button) return;

  const canMeasure = typeof browser.storage?.local?.getBytesInUse === "function";
  const renderUsage = async () => {
    if (!canMeasure) return;
    const [similar, animetosho, xem] = await Promise.all([
      getSimilarCacheUsage().then((usage) => usage.total),
      getBytesInUse(ANIMETOSHO_LOOKUP_CACHE_KEY),
      getBytesInUse(XEM_ALL_NAMES_STORAGE_KEYS),
    ]);
    const sizes = { similar, animetosho, xem, total: similar + animetosho + xem };
    document
      .querySelectorAll("#ne-settings-cache [data-cache-size]")
      .forEach((el) => {
        const bytes = formatSimilarCacheBytes(sizes[el.dataset.cacheSize]);
        el.textContent = el.dataset.cacheSize === "total" ? `${bytes} in total` : bytes;
        el.hidden = false;
      });
  };

  renderUsage().catch(() => {});
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (!Object.keys(changes || {}).some(neSettingsIsCacheKey)) return;
    if (!document.getElementById("ne-settings-cache")) return;
    renderUsage().catch(() => {});
  });

  button.addEventListener("click", async () => {
    button.disabled = true;
    if (status) status.textContent = "Clearing…";
    try {
      await Promise.all([
        clearSimilarCaches(),
        clearAnimetoshoLookupCache(),
        clearXemNameCache(),
      ]);
      await renderUsage().catch(() => {});
      if (status) status.textContent = "All cache cleared.";
    } catch (error) {
      console.error("[Nyaa Enhancer] Failed to clear cache.", error);
      if (status) status.textContent = "Couldn't clear the cache.";
    } finally {
      button.disabled = false;
    }
  });
}

const NE_BACKUP_MAX_FILE_BYTES = 20 * 1024 * 1024;

function neSettingsBackupReloadSoon() {
  setTimeout(() => window.location.reload(), 1200);
}

async function neSettingsExportBackup() {
  const includeCredentials = document.getElementById("ne-backup-export-credentials")?.getAttribute("aria-checked") === "true";
  const includeHistory = document.getElementById("ne-backup-export-history")?.getAttribute("aria-checked") === "true";
  const backup = {
    format: PREFS_EXPORT_FORMAT,
    version: PREFS_EXPORT_VERSION,
    extensionVersion: browser.runtime.getManifest().version,
    exportedAt: new Date().toISOString(),
    includesCredentials: includeCredentials,
    settings: await exportPreferences({ includeCredentials, includeCloudSetup: true }),
  };
  if (includeHistory) backup.history = await loadHistoryState();

  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `nyaa-enhancer-settings-${backup.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return backup;
}

function neSettingsParseBackup(text) {
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error("The file isn't valid JSON.");
  }
  if (backup?.format !== PREFS_EXPORT_FORMAT || !backup.settings) {
    throw new Error("This isn't a Nyaa Enhancer settings file.");
  }
  if (!Number.isInteger(backup.version) || backup.version > PREFS_EXPORT_VERSION) {
    throw new Error("This file was made by a newer version of Nyaa Enhancer. Update the extension and try again.");
  }
  return backup;
}

function neSettingsBackupToggleOn(id) {
  return document.getElementById(id)?.getAttribute("aria-checked") === "true";
}

// What importing the picked file will do with the current import toggles.
function neSettingsDescribeBackupImport(backup) {
  const includeCredentials = neSettingsBackupToggleOn("ne-backup-import-credentials");
  const includeHistory = neSettingsBackupToggleOn("ne-backup-import-history");
  const exported = Date.parse(backup.exportedAt);
  const lines = [
    `Exported ${Number.isFinite(exported) ? new Date(exported).toLocaleString() : "at an unknown time"}${backup.extensionVersion ? ` from version ${backup.extensionVersion}` : ""}.`,
    "Settings in the file replace your current ones.",
  ];
  if (backup.includesCredentials) {
    lines.push(
      includeCredentials
        ? "Passwords and API keys in the file replace your current ones."
        : "Passwords and API keys in the file are skipped (Import credentials is off).",
    );
  }
  if (backup.history) {
    const count = Array.isArray(backup.history.e) ? backup.history.e.length : 0;
    lines.push(
      includeHistory
        ? `Your History log is replaced with ${count.toLocaleString()} entries from the file.`
        : "History in the file is skipped (Import history is off).",
    );
  }
  return lines;
}

async function neSettingsReadBackupFile(file) {
  if (file.size > NE_BACKUP_MAX_FILE_BYTES) {
    throw new Error("The file is too large to be a settings export.");
  }
  return neSettingsParseBackup(await file.text());
}

async function neSettingsApplyBackup(backup, status) {
  const includeCredentials = neSettingsBackupToggleOn("ne-backup-import-credentials");
  const includeHistory = neSettingsBackupToggleOn("ne-backup-import-history");

  if (status) status.textContent = "Importing…";
  const { applied, skipped } = await importPreferences(backup.settings, {
    includeCredentials,
    includeCloudSetup: true,
  });
  if (skipped.length) {
    console.warn("[Nyaa Enhancer] Skipped unknown or invalid settings during import:", skipped);
  }

  let historyNote = "";
  if (backup.history && includeHistory) {
    const prefs = await loadStoredPreferences();
    const kept = await importHistoryState(backup.history, prefs.historyMaxEvents);
    historyNote = ` and ${kept.toLocaleString()} history entries`;
  }

  if (status) {
    status.textContent = `Imported ${applied} settings${historyNote}${skipped.length ? ` (skipped ${skipped.length})` : ""}. Reloading…`;
  }
  neSettingsBackupReloadSoon();
}

// Nyaa's Bootstrap styles show input[type="file"] even when it is [hidden],
// so the picker only exists while a file is being chosen.
function neSettingsPickJsonFile() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.style.setProperty("display", "none", "important");
    const finish = (file) => {
      input.remove();
      resolve(file || null);
    };
    input.addEventListener("change", () => finish(input.files?.[0]), { once: true });
    input.addEventListener("cancel", () => finish(null), { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

const NE_STATUS_FADE_MS = 600;
const neSettingsStatusFadeTimers = new WeakMap();

// Shows a status message that fades out after delayMs, unless something else
// has replaced it by then.
function neSettingsShowFadingStatus(el, text, delayMs = 5_000) {
  if (!el) return;
  clearTimeout(neSettingsStatusFadeTimers.get(el));
  el.classList.remove("is-fading");
  el.textContent = text;
  neSettingsStatusFadeTimers.set(
    el,
    setTimeout(() => {
      if (el.textContent !== text) return;
      el.classList.add("is-fading");
      neSettingsStatusFadeTimers.set(
        el,
        setTimeout(() => {
          if (el.textContent === text) el.textContent = "";
          el.classList.remove("is-fading");
        }, NE_STATUS_FADE_MS),
      );
    }, delayMs),
  );
}

function neSettingsSetButtonContent(button, iconClass, label) {
  const icon = document.createElement("i");
  icon.className = `fa ${iconClass}`;
  icon.setAttribute("aria-hidden", "true");
  button.replaceChildren(icon, ` ${label}`);
}

function neSettingsCloseConfirmModal(overlay) {
  if (!overlay || overlay.classList.contains("hiding")) return;
  overlay.classList.add("hiding");
  overlay.querySelector(".qbt-modal")?.classList.add("hiding");
  overlay.addEventListener("animationend", (event) => {
    if (event.target === overlay) overlay.remove();
  });
  // Fallback for when animations are disabled and animationend never fires.
  setTimeout(() => overlay.remove(), 500);
}

// Themed replacement for window.confirm, built on the extension's dialog
// styles. Resolves true only when the confirm button is pressed.
export function neSettingsConfirmModal({
  title,
  paragraphs = [],
  items = [],
  notes = [],
  confirmLabel = "Confirm",
  danger = false,
}) {
  document.getElementById("neSettingsConfirmOverlay")?.remove();
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "qbt-modal-overlay";
    overlay.id = "neSettingsConfirmOverlay";

    const modal = document.createElement("div");
    modal.className = "qbt-modal ne-settings-modal";
    modal.setAttribute("role", "alertdialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "neSettingsConfirmTitle");

    const header = document.createElement("div");
    header.className = "qbt-modal-header";
    const heading = document.createElement("h3");
    heading.id = "neSettingsConfirmTitle";
    heading.textContent = title;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "qbt-modal-close";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "×";
    header.append(heading, closeBtn);

    const body = document.createElement("div");
    body.className = "qbt-modal-body";
    paragraphs.forEach((text) => {
      const p = document.createElement("p");
      p.className = "ne-settings-modal__text";
      p.textContent = text;
      body.appendChild(p);
    });
    if (items.length) {
      const list = document.createElement("ul");
      list.className = "ne-settings-modal__list";
      items.forEach((text) => {
        const li = document.createElement("li");
        li.textContent = text;
        list.appendChild(li);
      });
      body.appendChild(list);
    }
    notes.forEach((text) => {
      const p = document.createElement("p");
      p.className = "ne-settings-modal__note";
      p.textContent = text;
      body.appendChild(p);
    });

    const footer = document.createElement("div");
    footer.className = "qbt-modal-footer";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "qbt-modal-btn qbt-modal-btn-cancel";
    cancelBtn.textContent = "Cancel";
    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = `qbt-modal-btn qbt-modal-btn-confirm${danger ? " ne-settings-modal__btn--danger" : ""}`;
    confirmBtn.textContent = confirmLabel;
    footer.append(cancelBtn, confirmBtn);

    modal.append(header, body, footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    const releaseFocus = trapFocus(modal);

    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      }
    };
    const finish = (confirmed) => {
      document.removeEventListener("keydown", onKey, true);
      releaseFocus();
      neSettingsCloseConfirmModal(overlay);
      resolve(confirmed);
    };
    closeBtn.addEventListener("click", () => finish(false));
    cancelBtn.addEventListener("click", () => finish(false));
    confirmBtn.addEventListener("click", () => finish(true));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(false);
    });
    document.addEventListener("keydown", onKey, true);
    cancelBtn.focus();
  });
}

export function neSettingsWireBackupSection() {
  const importBtn = document.getElementById("ne-backup-import");
  const importCancelBtn = document.getElementById("ne-backup-import-cancel");
  const importStatus = document.getElementById("ne-backup-import-status");
  const pendingEl = document.getElementById("ne-backup-import-pending");
  let pending = null;

  const renderPending = () => {
    if (!importBtn) return;
    if (!pending) {
      if (pendingEl) pendingEl.hidden = true;
      if (importCancelBtn) importCancelBtn.hidden = true;
      importBtn.classList.replace("ne-settings-btn--primary", "ne-settings-btn--secondary");
      neSettingsSetButtonContent(importBtn, "fa-upload", "Import settings…");
      return;
    }
    const name = pending.file.name.length > 40
      ? `${pending.file.name.slice(0, 37)}…`
      : pending.file.name;
    if (pendingEl) {
      const title = pendingEl.querySelector("[data-pending-file]");
      const list = pendingEl.querySelector("[data-pending-lines]");
      if (title) title.textContent = pending.file.name;
      list?.replaceChildren(
        ...neSettingsDescribeBackupImport(pending.backup).map((line) => {
          const li = document.createElement("li");
          li.textContent = line;
          return li;
        }),
      );
      pendingEl.hidden = false;
    }
    if (importCancelBtn) importCancelBtn.hidden = false;
    importBtn.classList.replace("ne-settings-btn--secondary", "ne-settings-btn--primary");
    neSettingsSetButtonContent(importBtn, "fa-check", `Import “${name}”`);
  };

  // Per-action options, not saved preferences.
  document
    .querySelectorAll("#ne-settings-backup .ne-settings-toggle")
    .forEach((toggle) => {
      toggle.addEventListener("click", () => {
        neSettingsSyncToggleVisual(
          toggle,
          toggle.getAttribute("aria-checked") !== "true",
        );
        if (pending && toggle.id.startsWith("ne-backup-import-")) renderPending();
      });
    });

  const exportBtn = document.getElementById("ne-backup-export");
  const exportStatus = document.getElementById("ne-backup-export-status");
  exportBtn?.addEventListener("click", async () => {
    exportBtn.disabled = true;
    try {
      const backup = await neSettingsExportBackup();
      if (exportStatus) {
        exportStatus.textContent = backup.includesCredentials
          ? "Exported, including credentials. Keep this file private."
          : "Exported.";
      }
    } catch (error) {
      console.error("[Nyaa Enhancer] Settings export failed.", error);
      if (exportStatus) exportStatus.textContent = "Couldn't export settings.";
    } finally {
      exportBtn.disabled = false;
    }
  });

  // The first press picks a file and shows what it contains; the next press
  // imports it straight away.
  importBtn?.addEventListener("click", async () => {
    if (importBtn.disabled) return;
    importBtn.disabled = true;
    try {
      if (!pending) {
        const file = await neSettingsPickJsonFile();
        if (!file) return;
        if (importStatus) importStatus.textContent = "";
        pending = { file, backup: await neSettingsReadBackupFile(file) };
        renderPending();
        return;
      }
      if (importCancelBtn) importCancelBtn.disabled = true;
      await neSettingsApplyBackup(pending.backup, importStatus);
    } catch (error) {
      console.error("[Nyaa Enhancer] Settings import failed.", error);
      if (importStatus) importStatus.textContent = error?.message || "Couldn't import settings.";
      if (importCancelBtn) importCancelBtn.disabled = false;
    } finally {
      importBtn.disabled = false;
    }
  });

  importCancelBtn?.addEventListener("click", () => {
    pending = null;
    renderPending();
    neSettingsShowFadingStatus(importStatus, "Import cancelled.");
  });

  const resetBtn = document.getElementById("ne-backup-reset");
  const resetStatus = document.getElementById("ne-backup-reset-status");
  resetBtn?.addEventListener("click", async () => {
    const clearCredentials = neSettingsBackupToggleOn("ne-backup-reset-credentials");
    const { cloudSyncEnabled } = await loadStoredPreferences();
    const confirmed = await neSettingsConfirmModal({
      title: "Reset all settings?",
      paragraphs: [
        "Every Nyaa Enhancer setting goes back to its default, and this is cleared:",
      ],
      items: [
        "Filters and filter presets",
        "Highlights",
        "Monitored users and keywords",
        "qBittorrent categories and tags",
        ...(clearCredentials
          ? ["Torrent client connection, passwords, API keys, and the Cloud Sync (WebDAV) login"]
          : []),
      ],
      notes: [
        clearCredentials
          ? "History and caches are kept."
          : "Your torrent client connection, passwords, API keys, history, and caches are kept.",
        ...(cloudSyncEnabled
          ? ["Cloud sync is on, so your other synced browsers are reset too. Your Cloud Sync setup itself is kept."]
          : []),
        "This can't be undone. Export your settings first if you want a backup.",
      ],
      confirmLabel: "Reset settings",
      danger: true,
    });
    if (!confirmed) {
      neSettingsShowFadingStatus(resetStatus, "Reset cancelled.");
      return;
    }
    resetBtn.disabled = true;
    if (resetStatus) resetStatus.textContent = "Resetting…";
    try {
      await resetPreferences({ clearCredentials });
      if (resetStatus) resetStatus.textContent = "Settings reset. Reloading…";
      neSettingsBackupReloadSoon();
    } catch (error) {
      console.error("[Nyaa Enhancer] Settings reset failed.", error);
      if (resetStatus) resetStatus.textContent = "Couldn't reset settings.";
      resetBtn.disabled = false;
    }
  });
}

export function neSettingsBuildPageHTML() {
  const navLinks = NE_SETTINGS_NAV_GROUPS.map(
    (group) => `
      <div class="ne-settings-nav__group" data-group="${group.id}" style="--ne-nav-accent: ${group.accent}">
        <button type="button" class="ne-settings-nav__heading" aria-expanded="false" aria-controls="ne-settings-nav-items-${group.id}">
          <span class="ne-settings-nav__tile" aria-hidden="true"><i class="fa ${group.icon} fa-fw"></i></span>
          <span class="ne-settings-nav__heading-label" id="ne-settings-nav-${group.id}">${group.label}</span>
          <i class="fa fa-chevron-down ne-settings-nav__chevron" aria-hidden="true"></i>
        </button>
        <div class="ne-settings-nav__items" id="ne-settings-nav-items-${group.id}">
          <div class="ne-settings-nav__items-inner">
            ${group.items
              .map(
                (s) =>
                  `<button type="button" class="ne-settings-nav__link" data-target="${s.id}" aria-describedby="ne-settings-nav-${group.id}"><i class="fa ${s.icon} fa-fw" aria-hidden="true"></i><span>${s.label}</span></button>`,
              )
              .join("")}
          </div>
        </div>
      </div>`,
  ).join("");
  const jumpOptions = NE_SETTINGS_NAV_GROUPS.map(
    (group) =>
      `<optgroup label="${group.label}">${group.items
        .map((s) => `<option value="${s.id}">${s.label}</option>`)
        .join("")}</optgroup>`,
  ).join("");

  const page = document.createElement("div");
  page.className = "ne-settings-page";
  page.innerHTML = `
    <header class="ne-settings-page__header">
      <h1>Settings</h1>
      <p class="ne-settings-page__subtitle">
        Configure how Nyaa Enhancer behaves on this site.
        <span class="ne-settings-info">
          <button type="button" class="ne-settings-info__btn" aria-expanded="false"
            aria-controls="ne-settings-info-pop" aria-describedby="ne-settings-info-pop">
            <i class="fa fa-info-circle" aria-hidden="true"></i> What's in the popup?
          </button>
          <span class="ne-settings-info__pop" id="ne-settings-info-pop" role="tooltip">
            Torrent clients can be added and edited here, under Torrent Clients. A few
            things live in the <strong>extension popup</strong> (click the extension icon
            in your browser toolbar): the ameNZB and TMDB API keys, your WebDAV login for
            Cloud Sync, and the one-time Test Connection that lets your browser reach a
            new torrent client.
          </span>
        </span>
      </p>
      <div class="ne-settings-search">
        <div class="ne-settings-search__field">
          <span class="ne-settings-search__icon" aria-hidden="true"><i class="fa fa-search"></i></span>
          <input
            type="search"
            id="ne-settings-search"
            placeholder="Search settings"
            autocomplete="off"
            spellcheck="false"
            enterkeyhint="search"
            aria-label="Search settings"
            aria-describedby="ne-settings-search-status"
          />
          <button type="button" class="ne-settings-search__clear" id="ne-settings-search-clear" hidden aria-label="Clear search">
            <i class="fa fa-times" aria-hidden="true"></i>
          </button>
        </div>
        <p class="ne-settings-search__status" id="ne-settings-search-status" role="status"></p>
      </div>
    </header>
    <div class="ne-settings-jump">
      <label class="ne-settings-jump__label" for="ne-settings-jump"><i class="fa fa-list-ul" aria-hidden="true"></i> Section</label>
      <select id="ne-settings-jump">${jumpOptions}</select>
    </div>
    <div class="ne-settings-layout">
      <nav class="ne-settings-nav" aria-label="Settings sections">${navLinks}</nav>
      <div class="ne-settings-main">
        <p class="ne-settings-search-empty" id="ne-settings-search-empty" hidden>No settings match your search.</p>
        <section id="ne-settings-download" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-download" aria-hidden="true"></i> Download</h3>
          <p class="ne-settings-section__desc">Options for batch torrent file downloads from the torrent list.</p>
          <div class="ne-settings-rows" id="ne-settings-download-rows"></div>
        </section>
        <section id="ne-settings-interface" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-sliders" aria-hidden="true"></i> Interface</h3>
          <p class="ne-settings-section__desc">Control which buttons and controls appear on Nyaa pages.</p>
          <div class="ne-settings-rows" id="ne-settings-interface-rows"></div>
        </section>
        <section id="ne-settings-navbar" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-bars" aria-hidden="true"></i> Navbar</h3>
          <p class="ne-settings-section__desc">Show or hide built-in Nyaa header links and search controls.</p>
          <div class="ne-settings-rows" id="ne-settings-navbar-rows"></div>
        </section>
        <section id="ne-settings-filters" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-filter" aria-hidden="true"></i> Filters</h3>
          <p class="ne-settings-section__desc">Filter options for the torrent list. Active filters (dead torrents, minimum seeders, blocked/required keywords, file size, completed downloads, upload date, and history) and saved presets are configured in the Filters panel above the torrent table.</p>
          <div class="ne-settings-rows" id="ne-settings-filters-rows"></div>
        </section>
        <section id="ne-settings-quicksearch" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-search" aria-hidden="true"></i> Quick Search</h3>
          <p class="ne-settings-section__desc">Options for the Quick Search popup on the torrent list.</p>
          <div class="ne-settings-field">
            <label for="ne-quicksearch-provider">Anime title provider</label>
            <select id="ne-quicksearch-provider">
              <option value="tenrai">Tenrai (no API key needed)</option>
              <option value="tmdb">TMDB (needs an API key)</option>
            </select>
          </div>
          <p class="ne-settings-row__hint">Suggests titles and loads aliases as you type in the Anime Name field. If the chosen provider fails or finds nothing, the other one is tried. TMDB is only used when a TMDB API key is set in the extension popup.</p>
          <p class="ne-settings-notice">Tenrai allows 120 requests per minute and 4 per second. All Tenrai requests from Quick Search and Similar Anime share one queue across every tab and stay below that limit.</p>
        </section>
        <section id="ne-settings-autoload" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-bolt" aria-hidden="true"></i> Auto-load</h3>
          <p class="ne-settings-section__desc">Load extra torrent pages in place until a visible-count target is reached. The Auto-load bar sits above the torrent table.</p>
          <div class="ne-settings-rows" id="ne-settings-autoload-rows"></div>
          <div class="ne-settings-subsection" id="ne-autoload-options" data-depends-on="showAutoLoad">
            <div class="ne-settings-input-grid">
              <div class="ne-settings-field">
                <label for="ne-show-more-until-visible">Show more until N visible</label>
                <input type="number" id="ne-show-more-until-visible" min="0" max="1000" step="1" />
              </div>
              <div class="ne-settings-field">
                <label for="ne-show-more-auto-delay">Delay between pages (seconds)</label>
                <div class="ne-settings-field__with-action">
                  <input type="number" id="ne-show-more-auto-delay" min="${NE_SETTINGS_AUTOLOAD_DELAY_MIN_SEC}" max="${NE_SETTINGS_AUTOLOAD_DELAY_MAX_SEC}" step="0.1" inputmode="decimal" />
                  <button type="button" class="ne-settings-btn ne-settings-btn--outline ne-settings-btn--small" id="ne-show-more-auto-delay-reset">Reset</button>
                </div>
              </div>
            </div>
            <p class="ne-settings-row__hint">Used when Auto-load is on above the torrent table. Keeps loading pages one at a time until this many torrents remain visible (max 1000). 0 loads one extra page at a time. Default delay is ${NE_SETTINGS_AUTOLOAD_DELAY_DEFAULT_SEC} seconds.</p>
            <p class="ne-settings-disclaimer is-visible" id="ne-autoload-delay-disclaimer">
              Short delays send page requests to Nyaa much more often. Values near ${NE_SETTINGS_AUTOLOAD_DELAY_MIN_SEC} seconds can get you rate limited or temporarily blocked. You are responsible for the delay you choose; use a low number at your own risk.
            </p>
          </div>
        </section>
        <section id="ne-settings-history" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-history" aria-hidden="true"></i> History</h3>
          <p class="ne-settings-section__desc">Local log of torrent pages you visit, magnets you copy, files you download, and torrents you send. Off by default.</p>
          <div class="ne-settings-rows" id="ne-settings-history-rows"></div>
          <div class="ne-settings-subsection" id="ne-history-options">
            <div class="ne-settings-input-grid">
              <div class="ne-settings-field">
                <label for="ne-history-max-events">Event cap</label>
                <input type="number" id="ne-history-max-events" min="${HISTORY_MAX_EVENTS_MIN}" max="${HISTORY_MAX_EVENTS_MAX}" step="50" />
              </div>
            </div>
            <p class="ne-settings-row__hint">Oldest entries are dropped when the cap is reached. Set 0 to keep nothing. Open the <a href="/history">History page</a> to browse the log.</p>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-history-clear-settings" class="ne-settings-btn ne-settings-btn--secondary">
                <i class="fa fa-trash" aria-hidden="true"></i>
                Clear history
              </button>
              <span id="ne-history-clear-settings-status" class="ne-settings-status" role="status"></span>
            </div>
          </div>
          <p class="ne-settings-notice">When History is off, nothing is logged. When it is on, entries are kept in this browser's local storage. History only leaves this browser if you turn on Include history under Cloud Sync, and then only to your own WebDAV server.</p>
        </section>
        <section id="ne-settings-view" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-file-text-o" aria-hidden="true"></i> Torrent View Page</h3>
          <p class="ne-settings-section__desc">Customize individual torrent view pages.</p>
          <div class="ne-settings-rows" id="ne-settings-view-rows"></div>
        </section>
        <section id="ne-settings-monitoring" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-bell" aria-hidden="true"></i> Monitoring</h3>
          <p class="ne-settings-section__desc">Track new uploads from favorite uploaders or torrents matching specific keywords. Notifications appear in the sidebar on the left edge of the screen.</p>
          <div class="ne-settings-input-grid">
            <div class="ne-settings-field">
              <label for="ne-monitor-interval">Check for new uploads</label>
              <select id="ne-monitor-interval">
                ${MONITOR_CHECK_OPTIONS.map((option) => `<option value="${option.value}">${option.label}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="ne-similar-cache-actions">
            <button type="button" id="ne-monitor-check-now" class="ne-settings-btn ne-settings-btn--secondary">
              <i class="fa fa-refresh" aria-hidden="true"></i>
              Check now
            </button>
            <span id="ne-monitor-check-status" class="ne-settings-status" role="status"></span>
          </div>
          <p class="ne-settings-row__hint">Checks happen while you browse Nyaa, at most this often across all your tabs, using Nyaa's RSS feeds one at a time. New monitors are checked right away. Nyaa monitors are always checked on Nyaa and Sukebei monitors on Sukebei, whichever site you're browsing.</p>
          <div class="ne-settings-monitor-tabs" role="tablist">
            <button type="button" class="ne-settings-monitor-tab is-active" data-monitor-tab="users" role="tab" aria-selected="true">User Monitoring</button>
            <button type="button" class="ne-settings-monitor-tab" data-monitor-tab="keywords" role="tab" aria-selected="false">Keyword Monitoring</button>
          </div>
          <div id="ne-monitor-users-panel" role="tabpanel">
            <details class="ne-settings-howto">
              <summary>How to monitor a user</summary>
              <ol>
                <li>Visit any user's page on Nyaa (e.g. <code>/user/username</code>) and click the <strong>Monitor</strong> button next to their name, or add the username below</li>
                <li>New uploads appear in the Monitored sidebar on the left edge, with buttons to copy the magnet, send it to your client, or download the .torrent</li>
              </ol>
            </details>
            <div class="ne-settings-keyword-add ne-monitor-form">
              <input type="text" id="ne-monitor-user-input" placeholder="Username or user page link" autocomplete="off" spellcheck="false" />
              <select id="ne-monitor-user-site" aria-label="Site">
                ${MONITOR_SITES.map((id) => `<option value="${id}" ${id === getCurrentNyaaSite() ? "selected" : ""}>${MONITOR_SITE_LABELS[id]}</option>`).join("")}
              </select>
              <button type="button" id="ne-add-monitor-user" class="ne-settings-btn ne-settings-btn--primary ne-settings-btn--small">Add Monitor</button>
            </div>
            <p class="ne-settings-status" id="ne-monitor-user-status" role="status"></p>
            <div class="ne-settings-monitor-header">
              <h3>Currently Monitored Users</h3>
              <button type="button" id="ne-unmonitor-all-users" class="ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small">Unmonitor All</button>
            </div>
            <div id="ne-monitored-users-list" class="ne-settings-monitor-list"></div>
          </div>
          <div id="ne-monitor-keywords-panel" role="tabpanel" hidden>
            <details class="ne-settings-howto">
              <summary>How to monitor keywords</summary>
              <ol>
                <li>Search on Nyaa and click the <strong>Keyword Monitor</strong> button in the toolbar (it starts from your current search), or add a search below</li>
                <li>Pick the site, a category, a filter (No remakes / Trusted only) and optionally an uploader</li>
                <li>Turn on <strong>Apply filters</strong> to only be told about torrents that pass your Filters panel rules, such as blocked keywords, resolution or file size</li>
              </ol>
            </details>
            <div class="ne-settings-keyword-add">
              <input type="text" id="ne-monitor-keyword-input" placeholder="Keyword or search to monitor" />
              <button type="button" id="ne-add-monitor-keyword" class="ne-settings-btn ne-settings-btn--primary ne-settings-btn--small">Add Monitor</button>
            </div>
            <div class="ne-monitor-form ne-settings-monitor-scope">
              ${keywordScopeFieldsHtml("ne-mk", { site: getCurrentNyaaSite() }, { showSite: false })}
            </div>
            <p class="ne-settings-status" id="ne-monitor-keyword-status" role="status"></p>
            <div class="ne-settings-monitor-header">
              <h3>Currently Monitored Keywords</h3>
              <button type="button" id="ne-unmonitor-all-keywords" class="ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small">Unmonitor All</button>
            </div>
            <div id="ne-monitored-keywords-list" class="ne-settings-monitor-list"></div>
          </div>
        </section>
        <section id="ne-settings-animetosho" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-external-link" aria-hidden="true"></i> AnimeTosho</h3>
          <p class="ne-settings-section__desc">AnimeTosho links and metadata on supported anime torrents.</p>
          <div class="ne-settings-rows" id="ne-settings-animetosho-rows"></div>
          <div class="ne-settings-subsection" id="ne-animetosho-cache">
            <p class="ne-settings-subsection__title">Cached links</p>
            <p class="ne-settings-row__hint">Which torrents are on AnimeTosho is remembered so pages show links right away. Found links are kept; “not on AnimeTosho” is checked again after 15 minutes while Recheck missing links is on. Clear this if a link looks wrong or missing.</p>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-animetosho-clear-cache" class="ne-settings-btn ne-settings-btn--secondary">
                <i class="fa fa-trash" aria-hidden="true"></i>
                Clear AnimeTosho Cache
              </button>
              <span class="ne-settings-status" data-animetosho-cache-size hidden></span>
              <span id="ne-animetosho-clear-cache-status" class="ne-settings-status" role="status"></span>
            </div>
          </div>
        </section>
        <section id="ne-settings-amenzb" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-external-link" aria-hidden="true"></i> ameNZB</h3>
          <p class="ne-settings-section__desc">ameNZB release links and metadata on supported torrents. Requires an API key configured in the extension popup.</p>
          <div class="ne-settings-rows" id="ne-settings-amenzb-rows"></div>
          <div class="ne-settings-row ne-settings-row--quota">
            <div class="ne-settings-row__info">
              <span class="ne-settings-row__label">API Requests Today</span>
            </div>
            <span id="ne-amenzb-request-count" class="ne-settings-quota">0 / 10,000</span>
          </div>
          <p class="ne-settings-notice ne-settings-notice--warning">
            ⚠ API calls must come from your pinned IP address (set on ameNZB in Account Settings → IP Security). Requests from other IPs are rejected.
          </p>
        </section>
        <section id="ne-settings-nekobt" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-external-link" aria-hidden="true"></i> nekoBT</h3>
          <p class="ne-settings-section__desc">nekoBT release links and metadata sections.</p>
          <div class="ne-settings-rows" id="ne-settings-nekobt-rows"></div>
          <p class="ne-settings-notice">Rate limits are enforced but not publicly disclosed. If exceeded, requests will silently fail until the limit resets.</p>
        </section>
        <section id="ne-settings-tsukihime" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-external-link" aria-hidden="true"></i> Tsukihime</h3>
          <p class="ne-settings-section__desc">Tsukihime release links and metadata sections.</p>
          <div class="ne-settings-rows" id="ne-settings-tsukihime-rows"></div>
          <p class="ne-settings-notice">Tsukihime API rate limits are currently unknown. Excessive use may trigger rate limiting.</p>
        </section>
        <section id="ne-settings-similar" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-random" aria-hidden="true"></i> Similar Anime</h3>
          <p class="ne-settings-section__desc">Show related, recommended, and same-vibe anime in a Similar tab on torrent view pages.</p>
          <div class="ne-settings-rows" id="ne-settings-similar-rows"></div>
          <p class="ne-settings-disclaimer" id="ne-similar-tmdb-disclaimer">
            TMDB similar and recommended titles need a TMDB API key. Add a free key in the extension popup under TMDB.
            Without a key this option does nothing.
            Create one at
            <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">themoviedb.org/settings/api</a>.
          </p>
          <div class="ne-settings-subsection" id="ne-similar-vibe-weights">
            <p class="ne-settings-subsection__title">Same vibe mix</p>
            <p class="ne-settings-row__hint">Two knobs split 100% across genres, tags, and studio. Drag a knob or type a percent.</p>
            <div class="ne-vibe-mix" id="ne-vibe-mix">
              <div class="ne-vibe-mix__slider" id="ne-vibe-mix-slider">
                <div class="ne-vibe-mix__track" aria-hidden="true"></div>
                <button type="button" class="ne-vibe-mix__knob" data-knob="a" role="slider" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="100" aria-label="Genres and tags split"></button>
                <button type="button" class="ne-vibe-mix__knob" data-knob="b" role="slider" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="100" aria-label="Tags and studio split"></button>
              </div>
              <div class="ne-vibe-mix__legend">
                <label class="ne-vibe-mix__item" data-vibe="genre" for="ne-similar-vibe-genre-num">
                  <span class="ne-vibe-mix__swatch" aria-hidden="true"></span>
                  <span class="ne-vibe-mix__name">Genres</span>
                  <input type="number" id="ne-similar-vibe-genre-num" min="0" max="100" step="1" aria-label="Shared genres percent" />
                  <span class="ne-vibe-mix__suffix">%</span>
                </label>
                <label class="ne-vibe-mix__item" data-vibe="tags" for="ne-similar-vibe-tags-num">
                  <span class="ne-vibe-mix__swatch" aria-hidden="true"></span>
                  <span class="ne-vibe-mix__name">Tags</span>
                  <input type="number" id="ne-similar-vibe-tags-num" min="0" max="100" step="1" aria-label="Shared tags percent" />
                  <span class="ne-vibe-mix__suffix">%</span>
                </label>
                <label class="ne-vibe-mix__item" data-vibe="studio" for="ne-similar-vibe-studio-num">
                  <span class="ne-vibe-mix__swatch" aria-hidden="true"></span>
                  <span class="ne-vibe-mix__name">Studio</span>
                  <input type="number" id="ne-similar-vibe-studio-num" min="0" max="100" step="1" aria-label="Shared studio percent" />
                  <span class="ne-vibe-mix__suffix">%</span>
                </label>
              </div>
              <div class="ne-vibe-mix__actions">
                <button type="button" id="ne-similar-reset-mix" class="ne-settings-btn ne-settings-btn--outline ne-settings-btn--small">Reset mix</button>
              </div>
            </div>
          </div>
          <div class="ne-settings-subsection" id="ne-similar-cache">
            <p class="ne-settings-subsection__title">Cached results</p>
            <p class="ne-settings-row__hint">Matches, recommendations, ID mappings, and card details are stored so reopening a tab or details modal doesn’t hit the APIs again. ID mappings last up to 30 days; recs and details last 24 hours. You normally don’t need to clear this.</p>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-similar-clear-cache" class="ne-settings-btn ne-settings-btn--secondary">
                <i class="fa fa-trash" aria-hidden="true"></i>
                Clear Similar Cache
              </button>
              <div class="ne-similar-cache-usage" id="ne-similar-cache-usage" aria-live="polite">
                <span class="ne-similar-cache-usage__total" data-cache-total>0 B</span>
                <span class="ne-similar-cache-usage__parts" data-cache-parts>Identify 0 B · Recs 0 B · AnimeAPI 0 B · Details 0 B</span>
              </div>
              <span id="ne-similar-clear-cache-status" class="ne-settings-status" role="status"></span>
            </div>
          </div>
          <p class="ne-settings-notice">
            Requests run only when you open the Similar tab. Recommended merges MyAnimeList and AniList votes by default.
            Identification uses SeaDex when the info hash is listed, then AnimeTosho series, Tenrai, and AniList.
            Changing the mix re-scores cached titles without extra API calls.
          </p>
        </section>
        <section id="ne-settings-features" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-star" aria-hidden="true"></i> Additional Features</h3>
          <p class="ne-settings-section__desc">Extra enhancements for browsing and discovering torrents.</p>
          <div class="ne-settings-rows" id="ne-settings-features-rows"></div>
          <div class="ne-settings-subsection" id="ne-sp-options">
            <div class="ne-settings-rows" id="ne-settings-screenshot-rows"></div>
            <p class="ne-settings-disclaimer" id="ne-sp-disclaimer">
              Each hovered link sends a request to Nyaa to fetch its images.
              Setting the hover delay to 0 sends a request for every link your mouse passes over.
              Excessive requests may result in rate limiting. Use at your own risk.
            </p>
            <div class="ne-settings-input-grid">
              <div class="ne-settings-field">
                <label for="ne-sp-hover-delay">Hover delay (seconds)</label>
                <input type="number" id="ne-sp-hover-delay" min="0" step="0.5" disabled />
              </div>
              <div class="ne-settings-field">
                <label for="ne-sp-slide-delay">Image change interval (seconds)</label>
                <input type="number" id="ne-sp-slide-delay" min="0.1" step="0.5" disabled />
              </div>
            </div>
          </div>
        </section>
        <section id="ne-settings-highlights" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-paint-brush" aria-hidden="true"></i> Highlights</h3>
          <p class="ne-settings-section__desc">Color torrent list rows when the name contains a keyword you choose. Phrases like <code>SubsPlease</code> are matched as-is, ignoring case. Wrap a keyword in slashes for a regular expression, like <code>/\\bS0[1-3]E\\d+\\b/</code>. If several keywords match the same torrent, the longest one is used.</p>
          <div class="ne-settings-rows" id="ne-settings-highlights-rows"></div>
          <div class="ne-settings-hl-add">
            <input type="text" id="ne-hl-keyword-input" placeholder="Keyword or phrase (e.g. SubsPlease)" />
            <input type="color" id="ne-hl-keyword-color" value="#8e44ad" title="Highlight color" aria-label="Highlight color" />
            <button type="button" id="ne-add-hl-keyword" class="ne-settings-btn ne-settings-btn--primary ne-settings-btn--small">Add</button>
          </div>
          <p class="ne-settings-match-hint" id="ne-hl-keyword-hint" aria-live="polite"></p>
          <div class="ne-settings-field ne-settings-hl-test">
            <label for="ne-hl-test-title">Try it on a torrent title</label>
            <input type="text" id="ne-hl-test-title" placeholder="Paste a title, e.g. [SubsPlease] Frieren - 05 (1080p).mkv" autocomplete="off" spellcheck="false" />
          </div>
          <p class="ne-settings-match-hint" id="ne-hl-test-result" aria-live="polite"></p>
          <div class="ne-settings-monitor-header">
            <h3>Keyword colors</h3>
            <button type="button" id="ne-remove-all-hl-keywords" class="ne-settings-btn ne-settings-btn--ghost ne-settings-btn--small">Remove All</button>
          </div>
          <div id="ne-hl-keywords-list" class="ne-settings-hl-list"></div>
        </section>
        <section id="ne-settings-clients" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-cloud-upload" aria-hidden="true"></i> Torrent Clients</h3>
          <p class="ne-settings-section__desc">Add several clients, like a home NAS and a seedbox, each with its own save path, labels and options. You can edit them here or in the extension popup (Torrent Client tab).</p>
          <div class="ne-settings-monitor-list" id="ne-client-profiles-list"></div>
          <div class="ne-similar-cache-actions">
            <button type="button" id="ne-clients-add" class="ne-settings-btn ne-settings-btn--primary">
              <i class="fa fa-plus" aria-hidden="true"></i>
              Add client
            </button>
            <button type="button" id="ne-clients-test-all" class="ne-settings-btn ne-settings-btn--secondary" hidden>
              <i class="fa fa-plug" aria-hidden="true"></i>
              Test all
            </button>
          </div>
          <p class="ne-settings-row__hint">The first time you use a new address, your browser has to allow access to it. Open the extension popup, pick the client and press <strong>Test Connection</strong> once; the browser only shows that prompt from the popup.</p>
          <div class="ne-settings-rows" id="ne-settings-clients-rows"></div>
          <div class="ne-settings-input-grid ne-settings-client-refresh">
            <div class="ne-settings-field">
              <label for="ne-client-status-refresh">Refresh client status</label>
              <select id="ne-client-status-refresh">
                ${CLIENT_STATUS_REFRESH_OPTIONS.map((option) => `<option value="${option.value}">${option.label}</option>`).join("")}
              </select>
            </div>
          </div>
          <p class="ne-settings-row__hint">How often the status badges ask your clients while a Nyaa page is open. Open tabs share one answer, and polling pauses when nothing on the page is in a client. Click a badge and choose Refresh status to update right away.</p>
        </section>
        <section id="ne-settings-qbt" class="ne-settings-section" hidden>
          <h3 class="ne-settings-section__title"><i class="fa fa-tags" aria-hidden="true"></i> qBittorrent</h3>
          <p class="ne-settings-section__desc">Send options, categories and tags for each qBittorrent client. Pick a client to change its own settings; the category and tags can also be picked per torrent in the Send dialog.</p>
          <div class="ne-settings-rows" id="ne-settings-qbt-rows"></div>
          ${neSettingsClientPickerHtml("ne-qbt", "qBittorrent", "lists")}
          ${neSettingsClientOptionsHtml("ne-qbt", "qbittorrent")}
          <div class="ne-settings-subsection">
            <p class="ne-settings-subsection__title">Default Category</p>
            <div class="ne-settings-field">
              <select id="ne-qbt-default-category"><option value="">(none)</option></select>
            </div>
          </div>
          <div class="ne-settings-subsection">
            <p class="ne-settings-subsection__title">Default Tags</p>
            <div class="ne-chip-list" id="ne-qbt-default-tags" role="group" aria-label="Default tags"></div>
          </div>
          <div class="ne-settings-qbt-grid">
            <div class="ne-settings-qbt-manage">
              <p class="ne-settings-subsection__title">Categories</p>
              <div class="ne-settings-qbt-add-row">
                <input type="text" id="ne-qbt-new-category" placeholder="New category name" />
                <button type="button" id="ne-qbt-add-category" class="ne-settings-btn ne-settings-btn--primary ne-settings-btn--small">Add</button>
              </div>
              <div class="ne-settings-qbt-list" id="ne-qbt-categories-list">
                <span class="ne-settings-empty">No categories defined.</span>
              </div>
            </div>
            <div class="ne-settings-qbt-manage">
              <p class="ne-settings-subsection__title">Tags</p>
              <div class="ne-settings-qbt-add-row">
                <input type="text" id="ne-qbt-new-tag" placeholder="New tag name" />
                <button type="button" id="ne-qbt-add-tag" class="ne-settings-btn ne-settings-btn--primary ne-settings-btn--small">Add</button>
              </div>
              <div class="ne-settings-qbt-list" id="ne-qbt-tags-list">
                <span class="ne-settings-empty">No tags defined.</span>
              </div>
            </div>
          </div>
          <div class="ne-settings-qbt-actions">
            <button type="button" id="ne-qbt-sync-btn" class="ne-settings-btn ne-settings-btn--primary">
              <span id="ne-qbt-sync-icon" class="ne-settings-sync-icon">↻</span> <span id="ne-qbt-sync-label">Sync from qBittorrent</span>
            </button>
            <span id="ne-qbt-sync-status" class="ne-settings-status"></span>
          </div>
        </section>
${NE_LABEL_CLIENTS.map(neSettingsLabelSectionHtml).join("")}
        <section id="ne-settings-shortcuts" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-keyboard-o" aria-hidden="true"></i> Keyboard Shortcuts</h3>
          <p class="ne-settings-section__desc">Keys for the torrent list and torrent pages. On the list they act on the highlighted torrent, or on your selected torrents when nothing is highlighted. Shortcuts are ignored while you type in a text field.</p>
          <div class="ne-settings-rows" id="ne-settings-shortcuts-rows"></div>
          <div class="ne-settings-subsection" id="ne-shortcuts-options" data-depends-on="keyboardShortcutsEnabled">
            <div class="ne-shortcut-list" id="ne-shortcut-list"></div>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-shortcuts-reset" class="ne-settings-btn ne-settings-btn--outline ne-settings-btn--small">Reset to defaults</button>
              <span id="ne-shortcuts-status" class="ne-settings-status" role="status"></span>
            </div>
            <p class="ne-settings-row__hint">Click a key to change it, then press the new key (modifiers like Shift, Ctrl and Alt work too). Press Backspace to clear the key, or Escape to cancel. Reset to defaults also switches every shortcut back on.</p>
          </div>
        </section>
        <section id="ne-settings-cloud" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-cloud" aria-hidden="true"></i> Cloud Sync</h3>
          <p class="ne-settings-section__desc">Keep your settings in your own WebDAV storage (Nextcloud, a Synology NAS, Koofr and others), so every browser you turn this on in stays in sync. Changes are uploaded a few seconds after you make them, and your other browsers pick them up while you use Nyaa there (you choose how often below), and right away when you open this Settings page.</p>
          <details class="ne-settings-howto" id="ne-cloud-guide">
            <summary>How to set it up</summary>
            <ol>
              <li><strong>Find your WebDAV folder address.</strong> Every service shows it somewhere different (see the examples below). It's the full address of a folder, not just the website.</li>
              <li><strong>Create an app password</strong> if your service has them (Nextcloud: Personal settings → Security → Devices &amp; sessions → Create new app password). It's safer than your real password and works when two-factor login is on.</li>
              <li><strong>Paste the address below</strong> and click away from the field. The check under it tells you if the address looks right.</li>
              <li><strong>Open the extension popup</strong> (the Nyaa Enhancer icon in your toolbar) → Settings tab → <strong>Cloud Sync (WebDAV)</strong>. Enter your username and the app password, then press <strong>Connect</strong> and allow access when your browser asks.</li>
              <li><strong>Come back here, press Test connection</strong>, and once it says it's connected, <strong>turn on Enable cloud sync</strong>.</li>
              <li>Repeat steps 3–5 in each other browser. When you turn sync on in a browser, it takes the settings already in the cloud. If the cloud is still empty, that browser's settings are uploaded instead.</li>
            </ol>
            <p class="ne-cloud-guide__title">Where to find the address</p>
            <ul class="ne-cloud-guide__list">
              <li><strong>Nextcloud:</strong> open Files → <em>Files settings</em> (bottom left) and copy the WebDAV address. It looks like <code>https://cloud.example.com/remote.php/dav/files/USERNAME</code>.</li>
              <li><strong>Synology NAS:</strong> install and turn on <em>WebDAV Server</em> in Package Center, then use <code>https://YOUR-NAS:5006/home</code> (or another shared folder).</li>
              <li><strong>Koofr:</strong> <code>https://app.koofr.net/dav/Koofr</code>. Koofr has no usernames: use your Koofr account email as the username, and an app password (Preferences → Password) as the WebDAV password.</li>
              <li><strong>Other services:</strong> look for "WebDAV" in your account or app settings. Any folder address that accepts WebDAV works.</li>
            </ul>
            <p class="ne-cloud-guide__note">Nyaa Enhancer creates a <code>nyaa-enhancer</code> folder there with one file, <code>settings.json</code>. It's the same format as Export below, so you can also import it by hand.</p>
          </details>
          <div class="ne-settings-rows" id="ne-settings-cloud-rows"></div>
          <div class="ne-settings-subsection">
            <div class="ne-settings-field">
              <label for="ne-cloud-url">WebDAV folder address</label>
              <div class="ne-settings-field__with-action">
                <input type="url" id="ne-cloud-url" placeholder="https://cloud.example.com/remote.php/dav/files/USERNAME" autocomplete="off" spellcheck="false" />
                <button type="button" class="ne-settings-btn ne-settings-btn--outline ne-settings-btn--small" id="ne-cloud-test">Test connection</button>
              </div>
            </div>
            <p class="ne-cloud-check" id="ne-cloud-url-check" hidden></p>
            <p class="ne-cloud-check" id="ne-cloud-test-result" role="status" hidden></p>
            <div class="ne-cloud-account" id="ne-cloud-account"></div>
          </div>
          <div class="ne-settings-rows" id="ne-settings-cloud-options"></div>
          <div class="ne-settings-subsection">
            <div class="ne-settings-field">
              <label for="ne-cloud-check-interval">Check for changes from other browsers</label>
              <select id="ne-cloud-check-interval">
                ${CLOUD_SYNC_CHECK_OPTIONS.map((option) => `<option value="${option.value}">${option.label}</option>`).join("")}
              </select>
            </div>
            <p class="ne-settings-row__hint ne-cloud-interval-hint">Checks only happen while you're using Nyaa in this browser, and a check that finds nothing new is a tiny request. Your own changes are always uploaded a few seconds after you make them. This choice is just for this browser.</p>
          </div>
          <div class="ne-settings-subsection">
            <p class="ne-settings-subsection__title">Status</p>
            <dl class="ne-cloud-status" id="ne-cloud-status"></dl>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-cloud-sync-now" class="ne-settings-btn ne-settings-btn--primary">
                <i class="fa fa-refresh" aria-hidden="true"></i>
                Sync now
              </button>
              <button type="button" id="ne-cloud-upload" class="ne-settings-btn ne-settings-btn--outline ne-settings-btn--small">Replace cloud copy with this browser</button>
              <button type="button" id="ne-cloud-download" class="ne-settings-btn ne-settings-btn--outline ne-settings-btn--small">Replace this browser with cloud copy</button>
              <span id="ne-cloud-action-status" class="ne-settings-status" role="status"></span>
            </div>
          </div>
          <p class="ne-settings-notice">Your data only goes to the server you enter here. These Cloud Sync settings stay in this browser. The WebDAV login is only uploaded with Include credentials on, and it never replaces another browser's own login. Use https:// addresses so your password and settings are encrypted on the way.</p>
        </section>
        <section id="ne-settings-cache" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-hdd-o" aria-hidden="true"></i> Cache</h3>
          <p class="ne-settings-section__desc">Results stored on this device so the extension doesn't ask the same APIs again. Clearing is safe: anything removed is fetched again the next time it's needed.</p>
          <div class="ne-settings-rows">
            <div class="ne-settings-row">
              <div class="ne-settings-row__info">
                <span class="ne-settings-row__label">Similar Anime</span>
                <span class="ne-settings-row__hint">Matches, recommendations, ID mappings, and card details.</span>
              </div>
              <span class="ne-settings-quota" data-cache-size="similar" hidden></span>
            </div>
            <div class="ne-settings-row">
              <div class="ne-settings-row__info">
                <span class="ne-settings-row__label">AnimeTosho links</span>
                <span class="ne-settings-row__hint">Which torrents are on AnimeTosho and their pages. “Not on AnimeTosho” is checked again after 15 minutes unless Recheck missing links is off.</span>
              </div>
              <span class="ne-settings-quota" data-cache-size="animetosho" hidden></span>
            </div>
            <div class="ne-settings-row">
              <div class="ne-settings-row__info">
                <span class="ne-settings-row__label">Quick Search alternative titles</span>
                <span class="ne-settings-row__hint">TheXEM name lists used to find other titles for a show. Refreshed weekly.</span>
              </div>
              <span class="ne-settings-quota" data-cache-size="xem" hidden></span>
            </div>
          </div>
          <div class="ne-similar-cache-actions">
            <button type="button" id="ne-cache-clear-all" class="ne-settings-btn ne-settings-btn--secondary">
              <i class="fa fa-trash" aria-hidden="true"></i>
              Clear All Cache
            </button>
            <span class="ne-settings-status" data-cache-size="total" hidden></span>
            <span id="ne-cache-clear-all-status" class="ne-settings-status" role="status"></span>
          </div>
          <p class="ne-settings-notice">Settings, history, and credentials are not touched. Pages that are already open keep their in-memory results until you reload them.</p>
        </section>
        <section id="ne-settings-privacy" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-shield" aria-hidden="true"></i> Privacy</h3>
          <p class="ne-settings-section__desc">Nyaa Enhancer doesn't collect, track, sell or share anything about you. There are no analytics, no accounts and no servers of ours, so nothing you do is ever sent to the developer.</p>
          <div class="ne-settings-rows">
            <div class="ne-settings-row">
              <div class="ne-settings-row__info">
                <span class="ne-settings-row__label">Stored only in your browser</span>
                <span class="ne-settings-row__hint">Settings, filters, monitors, history and caches live in this browser's extension storage. On/off settings use your browser's own sync if you have it turned on; logins, API keys, lists and history stay on this device.</span>
              </div>
            </div>
            <div class="ne-settings-row">
              <div class="ne-settings-row__info">
                <span class="ne-settings-row__label">Sites it talks to</span>
                <span class="ne-settings-row__hint">The Nyaa site you're on and, only for the features you use, AnimeTosho, ameNZB, nekoBT, Tsukihime, releases.moe (SeaDex), TMDB, Tenrai, AniList, TheXEM and animeapi.my.id. They get only what a lookup needs, such as a title or ID.</span>
              </div>
            </div>
            <div class="ne-settings-row">
              <div class="ne-settings-row__info">
                <span class="ne-settings-row__label">Your own servers</span>
                <span class="ne-settings-row__hint">Torrent clients and WebDAV Cloud Sync connect only to addresses you add. Logins are left out of backups and Cloud Sync unless you choose to include them.</span>
              </div>
            </div>
          </div>
          <p class="ne-settings-section__desc ne-settings-privacy-link">
            <a href="https://github.com/Arad119/Nyaa-Enhancer/blob/main/PRIVACY.md" target="_blank" rel="noopener noreferrer">Read the full privacy policy</a>
            on GitHub.
          </p>
        </section>
        <section id="ne-settings-backup" class="ne-settings-section">
          <h3 class="ne-settings-section__title"><i class="fa fa-database" aria-hidden="true"></i> Backup &amp; Reset</h3>
          <p class="ne-settings-section__desc">Move your settings to another browser or device with a JSON file, or go back to the defaults.</p>
          <div class="ne-settings-subsection">
            <p class="ne-settings-subsection__title">Export settings</p>
            <p class="ne-settings-row__hint">Saves all your settings, filters and presets, highlights, monitored users and keywords, Quick Search and Send dialog choices, torrent client address and username, qBittorrent categories and tags, and your Cloud Sync address and options. Caches are not included.</p>
            <div class="ne-settings-rows">
              <div class="ne-settings-row">
                <div class="ne-settings-row__info">
                  <span class="ne-settings-row__label">Include credentials</span>
                  <span class="ne-settings-row__hint">qBittorrent, Transmission, and Deluge passwords, the ameNZB and TMDB API keys, and your Cloud Sync (WebDAV) login. They are saved in plain text, so keep the file private.</span>
                </div>
                <button type="button" class="ne-settings-toggle is-off" id="ne-backup-export-credentials" role="switch" aria-checked="false" aria-label="Include credentials">
                  <span class="ne-settings-toggle__thumb"></span>
                </button>
              </div>
              <div class="ne-settings-row">
                <div class="ne-settings-row__info">
                  <span class="ne-settings-row__label">Include history</span>
                  <span class="ne-settings-row__hint">Adds your local History log to the file.</span>
                </div>
                <button type="button" class="ne-settings-toggle is-off" id="ne-backup-export-history" role="switch" aria-checked="false" aria-label="Include history">
                  <span class="ne-settings-toggle__thumb"></span>
                </button>
              </div>
            </div>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-backup-export" class="ne-settings-btn ne-settings-btn--primary">
                <i class="fa fa-download" aria-hidden="true"></i>
                Export settings
              </button>
              <span id="ne-backup-export-status" class="ne-settings-status" role="status"></span>
            </div>
          </div>
          <div class="ne-settings-subsection">
            <p class="ne-settings-subsection__title">Import settings</p>
            <p class="ne-settings-row__hint">Settings in the file replace your current ones. Anything the file doesn't contain stays as it is. Choose a file first to see what it contains, then press Import again to apply it.</p>
            <div class="ne-settings-rows">
              <div class="ne-settings-row">
                <div class="ne-settings-row__info">
                  <span class="ne-settings-row__label">Import credentials</span>
                  <span class="ne-settings-row__hint">Use passwords and API keys from the file if it has them. When off, your current credentials are kept.</span>
                </div>
                <button type="button" class="ne-settings-toggle is-off" id="ne-backup-import-credentials" role="switch" aria-checked="false" aria-label="Import credentials">
                  <span class="ne-settings-toggle__thumb"></span>
                </button>
              </div>
              <div class="ne-settings-row">
                <div class="ne-settings-row__info">
                  <span class="ne-settings-row__label">Import history</span>
                  <span class="ne-settings-row__hint">Replace your current History log with the one in the file, if it has one.</span>
                </div>
                <button type="button" class="ne-settings-toggle is-off" id="ne-backup-import-history" role="switch" aria-checked="false" aria-label="Import history">
                  <span class="ne-settings-toggle__thumb"></span>
                </button>
              </div>
            </div>
            <div class="ne-settings-backup-pending" id="ne-backup-import-pending" hidden>
              <p class="ne-settings-backup-pending__file"><i class="fa fa-file-text-o" aria-hidden="true"></i> <span data-pending-file></span></p>
              <ul class="ne-settings-backup-pending__lines" data-pending-lines></ul>
              <p class="ne-settings-backup-pending__warning"><i class="fa fa-exclamation-triangle" aria-hidden="true"></i> Pressing Import applies this file right away. You won't be asked to confirm again.</p>
            </div>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-backup-import" class="ne-settings-btn ne-settings-btn--secondary">
                <i class="fa fa-upload" aria-hidden="true"></i>
                Import settings…
              </button>
              <button type="button" id="ne-backup-import-cancel" class="ne-settings-btn ne-settings-btn--ghost" hidden>Cancel</button>
              <span id="ne-backup-import-status" class="ne-settings-status" role="status"></span>
            </div>
          </div>
          <div class="ne-settings-subsection">
            <p class="ne-settings-subsection__title">Reset settings</p>
            <p class="ne-settings-row__hint">Restores every setting to its default and clears filters and presets, highlights, monitored users and keywords, and qBittorrent categories and tags. History and caches are kept.</p>
            <div class="ne-settings-rows">
              <div class="ne-settings-row">
                <div class="ne-settings-row__info">
                  <span class="ne-settings-row__label">Also clear torrent client and API keys</span>
                  <span class="ne-settings-row__hint">Removes the torrent client connection, usernames, passwords, the ameNZB and TMDB API keys, and the Cloud Sync (WebDAV) login.</span>
                </div>
                <button type="button" class="ne-settings-toggle is-off" id="ne-backup-reset-credentials" role="switch" aria-checked="false" aria-label="Also clear torrent client and API keys">
                  <span class="ne-settings-toggle__thumb"></span>
                </button>
              </div>
            </div>
            <div class="ne-similar-cache-actions">
              <button type="button" id="ne-backup-reset" class="ne-settings-btn ne-settings-btn--danger">
                <i class="fa fa-undo" aria-hidden="true"></i>
                Reset settings
              </button>
              <span id="ne-backup-reset-status" class="ne-settings-status" role="status"></span>
            </div>
          </div>
          <p class="ne-settings-notice">Export files are plain JSON and never leave your device unless you share them. Other open Nyaa tabs pick up imported or reset settings after a reload.</p>
        </section>
      </div>
    </div>
  `;

  const downloadRows = page.querySelector("#ne-settings-download-rows");
  downloadRows.append(
    neSettingsCreateToggleRow("useDisplayName", "Use display name as filename", "Use the torrent display name instead of the original filename when downloading.", "showButtons"),
    neSettingsCreateToggleRow("useZip", "Combine downloads as ZIP", "Bundle multiple selected torrents into a single ZIP file.", "showButtons"),
  );

  const interfaceRows = page.querySelector("#ne-settings-interface-rows");
  interfaceRows.append(
    neSettingsCreateToggleRow("showButtons", "Show button controls", "Master toggle for the enhancer toolbar, checkboxes, and action buttons."),
    neSettingsCreateToggleRow("showQuickFilter", "Show Quick Search button", "", "showButtons"),
    neSettingsCreateToggleRow("showMagnetButtons", "Show Magnet Copy buttons", "", "showButtons"),
    neSettingsCreateToggleRow("showSendButtons", "Show Send to Client button", "Requires a torrent client configured in the extension popup.", "showButtons"),
    neSettingsCreateToggleRow("showMonitorButtons", "Show Monitor buttons", "", "showButtons"),
    neSettingsCreateToggleRow("showScrollToTop", "Show Back to Top button", "A round button in the bottom-right corner on the torrent list, user pages, and this page. Its ring fills as you scroll down; scrolling by hand stops it."),
  );

  page.querySelector("#ne-settings-navbar-rows").append(
    ...NAVBAR_VISIBILITY_TOGGLES.map((item) =>
      neSettingsCreateToggleRow(item.key, item.label, item.hint || ""),
    ),
  );

  page.querySelector("#ne-settings-filters-rows").append(
    neSettingsCreateToggleRow(
      "showFiltersPanel",
      "Show Filters panel",
      "Show the Filters panel above the torrent table.",
    ),
    neSettingsCreateToggleRow("showFilterNotifications", "Show filter notifications", "Display a toast when torrents are hidden by active filters."),
  );

  page.querySelector("#ne-settings-autoload-rows").append(
    neSettingsCreateToggleRow(
      "showAutoLoad",
      "Show Auto-load",
      "Show the Auto-load bar above the torrent table.",
    ),
    neSettingsCreateToggleRow(
      "showMoreAutoEnabled",
      "Auto-load more results",
      "Turn on Auto-load when you open a torrent list. You can also switch it from the bar on the page.",
      "showAutoLoad",
    ),
  );

  page.querySelector("#ne-settings-history-rows").append(
    neSettingsCreateToggleRow(
      "historyEnabled",
      "Enable history",
      "Log torrent visits, magnet copies, downloads, and sends. Adds a History link to the navbar and records info hashes for the hide-from-history filter.",
    ),
  );

  page.querySelector("#ne-settings-view-rows").append(
    neSettingsCreateToggleRow("hideComments", "Hide comments", "Hide the comments section on torrent view pages."),
    neSettingsCreateToggleRow("improvedFileList", "Improved file list", "Show total and per-folder file counts on view pages."),
    neSettingsCreateToggleRow("copyTorrentTitle", "Copy title on click", "Click the torrent title on view pages to copy it to the clipboard."),
    neSettingsCreateToggleRow("copyTorrentInfoHash", "Copy info hash on click", "Click the info hash on view pages to copy it to the clipboard."),
  );

  page.querySelector("#ne-settings-animetosho-rows").append(
    neSettingsCreateToggleRow("showATLinks", "Show AnimeTosho links"),
    neSettingsCreateToggleRow("showATComments", "Show AnimeTosho comments"),
    neSettingsCreateToggleRow("showATScreenshotsSection", "Show Screenshots section"),
    neSettingsCreateToggleRow("showATFileInfoSection", "Show FileInfo section"),
    neSettingsCreateToggleRow("showATAttachmentsSection", "Show Downloads section"),
    neSettingsCreateToggleRow(
      "atRecheckMissing",
      "Recheck missing links",
      "Torrents that weren’t on AnimeTosho are looked up again after 15 minutes, the next time a page shows them. Turn off to keep them marked as missing until you clear the cache.",
    ),
  );

  page.querySelector("#ne-settings-amenzb-rows").append(
    neSettingsCreateToggleRow(
      "showAmeNZBLinks",
      "Display ameNZB links",
      "Show ameNZB release links on supported view pages.",
      "ameNZBApiKey",
    ),
    neSettingsCreateToggleRow(
      "showAmeNZBSection",
      "Display ameNZB section",
      "Show release details in the description tabs on supported view pages.",
      "ameNZBApiKey",
    ),
  );

  page.querySelector("#ne-settings-nekobt-rows").append(
    neSettingsCreateToggleRow("showNekoBTLinks", "Display nekoBT links"),
    neSettingsCreateToggleRow("showNekoBTSection", "Display nekoBT section"),
    neSettingsCreateToggleRow("showNekoBTFullLangNames", "Full language names", "Show full language names instead of abbreviations."),
  );

  page.querySelector("#ne-settings-tsukihime-rows").append(
    neSettingsCreateToggleRow("showTsukihimeLinks", "Display Tsukihime links"),
    neSettingsCreateToggleRow("showTsukihimeSection", "Display Tsukihime section"),
  );

  page.querySelector("#ne-settings-similar-rows").append(
    neSettingsCreateToggleRow(
      "showSimilarSection",
      "Show Similar tab",
      "Adds a Similar tab on anime torrent view pages. Nothing is fetched until you open it.",
    ),
    neSettingsCreateToggleRow(
      "similarUseTmdbRecs",
      "Use TMDB similar and recommendations",
      "Replace MAL/AniList user recommendations with TMDB's similar and recommended titles. Related and same vibe stay as they are.",
      "showSimilarSection",
    ),
    neSettingsCreateToggleRow(
      "similarOpenAccordions",
      "Auto-open extra results",
      "Expand the “more” lists under Related, Recommended, and Same vibe instead of keeping them collapsed.",
      "showSimilarSection",
    ),
    neSettingsCreateToggleRow(
      "similarCardDetailsEnabled",
      "Show details on card click",
      "Open a details modal with synopsis, score, and links when you click a Similar card. The matched show at the top always opens details. Ctrl/Cmd-click still searches Nyaa.",
      "showSimilarSection",
    ),
    neSettingsCreateToggleRow(
      "similarOpenQuickSearch",
      "Open Quick Search from Similar",
      "Search from Similar cards or the details modal opens Quick Search with the title filled in, instead of a Nyaa search.",
      "showSimilarSection",
    ),
  );

  const featuresRows = page.querySelector("#ne-settings-features-rows");
  featuresRows.append(
    neSettingsCreateToggleRow("showSeaDex", "Display Best Release (Seadex)", "Highlight best and alternate releases according to SeaDex."),
    neSettingsCreateToggleRow("showChangelogNav", "Add Changelog link to navbar"),
    neSettingsCreateToggleRow("changelogDismissed", "Show changelog popup", "Display the What's New popup when a new version is released."),
  );

  page.querySelector("#ne-settings-highlights-rows").append(
    neSettingsCreateToggleRow(
      "prioritizeSeaDexHighlights",
      "Prioritize SeaDex highlights",
      "When a torrent matches both SeaDex and a custom keyword, keep the SeaDex color instead of the keyword color.",
    ),
  );

  page.querySelector("#ne-settings-screenshot-rows").append(
    neSettingsCreateToggleRow(
      "screenshotPreviewEnabled",
      "Screenshot preview",
      "Hover over a torrent link to preview screenshot images.",
    ),
  );

  page.querySelector("#ne-settings-cloud-rows").append(
    neSettingsCreateToggleRow(
      "cloudSyncEnabled",
      "Enable cloud sync",
      "Uploads your settings after every change and keeps this browser up to date with your other devices.",
    ),
  );

  page.querySelector("#ne-settings-cloud-options").append(
    neSettingsCreateToggleRow(
      "cloudSyncIncludeCredentials",
      "Include credentials",
      "Also sync the qBittorrent, Transmission and Deluge passwords, the ameNZB and TMDB API keys, and the WebDAV login. They are stored in plain text in the cloud file. Each browser keeps using its own WebDAV login. This choice applies to all your synced browsers.",
    ),
    neSettingsCreateToggleRow(
      "cloudSyncIncludeHistory",
      "Include history",
      "Also sync your History log. Entries from all browsers are merged, and clearing history in one clears it everywhere. This choice applies to all your synced browsers.",
    ),
  );

  page.querySelector("#ne-settings-qbt-rows").append(
    neSettingsCreateToggleRow("qbtPromptOnSend", "Prompt on Send", "Show a dialog to pick category and tags each time you Send a torrent."),
  );
  page.querySelector("#ne-settings-transmission-rows").append(
    neSettingsCreateToggleRow("transmissionPromptOnSend", "Prompt on Send", "Show a dialog to pick labels each time you Send a torrent."),
  );
  page.querySelector("#ne-settings-deluge-rows").append(
    neSettingsCreateToggleRow("delugePromptOnSend", "Prompt on Send", "Show a dialog to pick a label each time you Send a torrent."),
  );

  page.querySelector("#ne-settings-clients-rows").append(
    neSettingsCreateToggleRow(
      "torrentClientPromptProfiles",
      "Ask which client on Send",
      "With more than one client, the Send dialog lets you tick which ones to send to. Turn off to always send to the clients marked as default in the popup.",
    ),
    neSettingsCreateToggleRow(
      "showClientStatus",
      "Show client status on torrents",
      "Mark torrents that are already in one of your clients, like “Downloading 45%” or “Seeding”. Click a badge to pause, resume or remove the torrent.",
    ),
  );

  page.querySelector("#ne-settings-shortcuts-rows").append(
    neSettingsCreateToggleRow(
      "keyboardShortcutsEnabled",
      "Enable keyboard shortcuts",
      "Turns every shortcut on or off at once. Below, switch off the ones you don't use; they keep their key for when you switch them back on.",
    ),
  );

  // Put the sections in sidebar order, each group under its own heading.
  const main = page.querySelector(".ne-settings-main");
  NE_SETTINGS_NAV_GROUPS.forEach((group) => {
    const heading = document.createElement("h2");
    heading.className = "ne-settings-group-heading";
    heading.dataset.group = group.id;
    heading.textContent = group.label;
    main.appendChild(heading);
    group.items.forEach((item) => {
      const section = page.querySelector(`#${item.id}`);
      if (section) {
        section.dataset.group = group.id;
        main.appendChild(section);
      }
    });
  });

  return page;
}

export async function handleSettingsPage() {
  if (window.location.pathname !== "/settings") return;
  if (document.querySelector(".ne-settings-page")) return;

  const mainContainer = document.querySelector(".container > h1")?.parentElement;
  if (!mainContainer) return;

  document.title = "Settings :: Nyaa";
  mainContainer.innerHTML = "";

  const settingsPage = neSettingsBuildPageHTML();
  mainContainer.appendChild(settingsPage);

  neSettingsWireToggles();
  neSettingsWireNav();
  neSettingsWireSearch();
  neSettingsWireInfo();
  neSettingsWireMonitoringSection();
  neSettingsWireShortcutsSection();
  neSettingsWireClientsSection();
  neSettingsWireHighlightsSection();
  neSettingsWireQbtSection();
  NE_LABEL_CLIENTS.forEach(neSettingsWireLabelSection);
  ["ne-qbt", ...NE_LABEL_CLIENTS.map((client) => NE_LABEL_PREFIX[client])].forEach(neSettingsWireClientOptions);
  neSettingsWireScreenshotInputs();
  neSettingsWireHistorySection();
  neSettingsWireShowMoreSection();
  neSettingsWireQuickSearchSection();
  neSettingsWireCloudSyncSection();
  neSettingsWireCacheSection();
  neSettingsWireAnimetoshoCache();
  neSettingsWireBackupSection();
  await neSettingsLoadValues();
  neSettingsWireVibeWeights();
  neSettingsWireSimilarCache();

  // Links such as /settings#ne-settings-quicksearch open a specific section.
  const linkedSection = window.location.hash
    ? document.getElementById(decodeURIComponent(window.location.hash.slice(1)))
    : null;
  if (linkedSection?.classList.contains("ne-settings-section")) {
    linkedSection.scrollIntoView({ block: "start" });
  }

  browser.storage.onChanged.addListener((changes, area) => {
    if ((area !== "sync" && area !== "local") || window.location.pathname !== "/settings") return;
    // Sync bookkeeping changes often; only the Cloud Sync status needs it.
    if (Object.keys(changes).every((key) => key === CLOUD_SYNC_STATE_KEY)) return;
    if (
      changes.ameNZBRequestCount ||
      changes.ameNZBRequestDate ||
      changes.ameNZBApiKey
    ) {
      loadStoredPreferences().then((prefs) => {
        neSettingsUpdateAmeNZBQuota(prefs);
        if (changes.ameNZBApiKey) {
          neSettingsUpdateAmeNZBState(!!prefs.ameNZBApiKey);
        }
      });
    }
    neSettingsLoadValues();
    if (changes.monitoredUsers || changes.monitoredKeywords || changes.monitorState) {
      neSettingsLoadMonitoringLists();
    }
  });
}

export function addSettingsNavItem() {
  const navList = document.querySelector(".nav.navbar-nav");
  if (!navList) return;

  const existing = Array.from(navList.querySelectorAll("li")).find(
    (li) => li.textContent.trim() === "Settings",
  );
  if (existing) return;

  const settingsItem = document.createElement("li");
  const settingsLink = document.createElement("a");
  settingsLink.href = "/settings";
  settingsLink.textContent = "Settings";
  settingsItem.appendChild(settingsLink);

  const changelogItem = Array.from(navList.querySelectorAll("li")).find(
    (li) => li.textContent.trim() === "Changelog",
  );

  if (changelogItem) {
    changelogItem.insertAdjacentElement("afterend", settingsItem);
  } else {
    const rssItem = Array.from(navList.querySelectorAll("li")).find(
      (li) => li.textContent.trim() === "RSS",
    );
    if (rssItem) {
      rssItem.insertAdjacentElement("afterend", settingsItem);
    } else {
      navList.appendChild(settingsItem);
    }
  }
}
