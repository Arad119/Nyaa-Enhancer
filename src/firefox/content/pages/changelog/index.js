import { getPreferences, loadStoredPreferences, savePreferences } from "../../../shared/prefs.js";
import { delay } from "../../internal.js";

export async function showChangelog() {
  // Get current version from manifest
  const manifest = browser.runtime.getManifest();
  const currentVersion = manifest.version;

  // Get stored version and dismissed states
  const { lastVersion, changelogDismissed, tempDismissed } =
    await getPreferences([
      "lastVersion",
      "changelogDismissed",
      "tempDismissed",
    ]);

  // Reset tempDismissed if version is different
  if (currentVersion !== lastVersion) {
    await savePreferences({ tempDismissed: false });
  }

  // Show if:
  // 1. Version is different and not permanently dismissed OR
  // 2. Same version but not temporarily or permanently dismissed
  if (
    (currentVersion !== lastVersion && !changelogDismissed) ||
    (currentVersion === lastVersion && !tempDismissed && !changelogDismissed)
  ) {
    const container = document.createElement("div");
    container.className = "changelog-container";
    container.innerHTML = `
      <div class="changelog-header">
        <span class="changelog-title">What's New</span>
        <span class="changelog-version">v${currentVersion}</span>
      </div>
      <div class="changelog-content">
        • Auto-load now pauses between retries when Nyaa has problems, instead of requesting the same page over and over<br>
        • Client status badges no longer disappear when your torrent client briefly stops responding<br>
        • Screenshot previews, Tsukihime MediaInfo and Quick Search anime lookups now try again after a failed request
        <div class="changelog-more">Plus more. <a href="/changelog">See the full changelog</a> for everything that's new.</div>
      </div>
      <div class="changelog-actions">
        <button class="changelog-button okay">Okay</button>
        <button class="changelog-button dont-show">Don't show again</button>
      </div>
      <div class="changelog-footer">
        <a href="/changelog" style="color: #337ab7; text-decoration: underline; font-size: 14px;">View changelog page</a>
      </div>
    `;

    document.body.appendChild(container);

    // Handle "Don't show again" button - permanent dismissal
    container
      .querySelector(".changelog-button.dont-show")
      .addEventListener("click", async () => {
        await savePreferences({
          lastVersion: currentVersion,
          changelogDismissed: true,
        });
        container.classList.add("hiding");
        setTimeout(() => container.remove(), 300);
      });

    // Handle "Okay" button - temporary dismissal until next version
    container
      .querySelector(".changelog-button.okay")
      .addEventListener("click", async () => {
        await savePreferences({
          lastVersion: currentVersion,
          tempDismissed: true,
        });
        container.classList.add("hiding");
        setTimeout(() => container.remove(), 300);
      });

    // Store new version
    await savePreferences({ lastVersion: currentVersion });
  }
}

export async function handleChangelogPage() {
  if (window.location.pathname !== "/changelog") return;
  if (document.querySelector(".changelog-page")) return;

  const mainContainer = document.querySelector(".container > h1")?.parentElement;
  if (!mainContainer) return;

  document.title = "Changelog :: Nyaa";
  mainContainer.innerHTML = "";

  const changelogContent = document.createElement("div");
  changelogContent.className = "changelog-page";
  changelogContent.innerHTML = `
    <header class="changelog-page__header">
      <h1>Changelog</h1>
      <p class="changelog-page__subtitle">
        What's new in each release. This is an open source project — view the source and contribute on
        <a href="https://github.com/Arad119/Nyaa-Enhancer" target="_blank" rel="noopener noreferrer">
          <i class="fa fa-github" aria-hidden="true"></i> GitHub
        </a>.
      </p>
    </header>
    <div class="version-entry">
      <h2>
        Version 1.18.2
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.18.2" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Auto-load now pauses between retries when Nyaa has problems, instead of requesting the same page over and over</li>
        <li>Client status badges no longer disappear when your torrent client briefly stops responding</li>
        <li>Screenshot previews, Tsukihime MediaInfo and Quick Search anime lookups now try again after a failed request</li>
        <li>Fixed SeaDex highlights not showing on full list pages, and switched to SeaDex's new address (seadex.moe)</li>
        <li>Fixed AnimeTosho links going missing on long lists. They now load at a pace AnimeTosho allows, so very long lists take a little longer to fill in</li>
        <li>Fixed ZIP downloads losing a torrent when two had the same name</li>
        <li>Batch downloads now wait and retry when Nyaa is rate limiting, instead of failing the remaining files</li>
        <li>Fixed History losing visits when several torrents are opened at once</li>
        <li>nekoBT, Tsukihime and ameNZB now show "Couldn't reach..." when they can't be reached, instead of "Not found". ameNZB also shows its own errors, such as a wrong API key</li>
        <li>A wrong torrent client password is no longer retried over and over, which could get you temporarily banned by qBittorrent</li>
        <li>Requests to other sites now time out after 25 seconds instead of loading forever</li>
        <li>AnimeTosho comments are now cleaned of scripts and other unsafe code before they're shown</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.18.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.18.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Fixed issue where monitors for an uploader without a keyword were lost when importing a backup or syncing</li>
        <li>Fixed issue where a new keyword monitor could disappear if another monitor had been edited from that same search</li>
        <li>Fixed issue where synced browsers with a monitored user kept uploading settings to each other over and over (update all your synced browsers)</li>
        <li>Fixed issue where single History entries you removed came back after a cloud sync (update all your synced browsers)</li>
        <li>Fixed issue where torrents loaded with Show more or Auto-load skipped the "Older versions and duplicates" filter and didn't get client status badges</li>
        <li>Fixed issue where the Settings links in the popup opened a missing page when no Nyaa tab was open</li>
        <li>Fixed issue where the popup treated other sites as Nyaa when their address contained a Nyaa domain, like a Google search for it</li>
        <li>Fixed issue where the "On" badge could show on tabs that aren't on Nyaa</li>
        <li>Fixed issue where sending torrents, AnimeTosho links and cloud sync could fail on older versions of Chrome and other Chromium browsers</li>
        <li>Fixed issue where keyboard shortcuts still worked behind the anime details popup and the screenshot viewer</li>
        <li>Corrected the History page, which said nothing is synced even when Cloud Sync includes your history</li>
        <li>Quick Search on each site now lists their own categories</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.18.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.18.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a save path history to the Send dialog: pick or type a path from a dropdown of the paths you've used with each client, and remove old ones with the × button or the Delete key</li>
        <li>The Send dialog now remembers the save path you last picked for each client and uses it for your next sends; leave it empty or pick the "default" entry to use the client's own folder</li>
        <li>The Save path field now shows the client's own download folder (from qBittorrent, Transmission or Deluge) as its placeholder, in the Send dialog and in Settings after a connection test</li>
        <li>Rebuilt the Send dialog for sending to several clients: an All clients tab for settings shared by every client, a summary of where each torrent will go, and a tab for each client to change just that client's save path, name, add paused or sequential choice, category, tags or labels for this send</li>
        <li>Changing a client's Save path in Settings now replaces the path last picked for it in the Send dialog</li>
        <li>Long client names and save paths in the Send dialog now slide into view on hover instead of being cut off</li>
        <li>AnimeTosho links are now found by Nyaa ID, which is much faster, with the info hash as a fallback for torrents AnimeTosho has from another source</li>
        <li>AnimeTosho links are now remembered and shared between tabs, so list pages show them right away instead of looking up every torrent again</li>
        <li>Added a "Recheck missing links" setting and a Clear AnimeTosho Cache button under Settings → AnimeTosho, and Clear All Cache now also clears AnimeTosho links</li>
        <li>AnimeTosho tabs on torrent pages load faster, since the AnimeTosho page is downloaded once for the link, comments, screenshots and FileInfo</li>
        <li>AnimeTosho now shows "Couldn't reach AnimeTosho" when it can't be reached, instead of "Not found on AnimeTosho"</li>
        <li>Fixed issue where AnimeTosho links went missing on busy pages because AnimeTosho rate-limited the lookups</li>
        <li>Fixed issue where FileInfo didn't load for single-file releases on AnimeTosho's current page layout</li>
        <li>Fixed issue where client status badges and "Older version" badges could be cut off by long torrent titles, and multiple badges now show in order</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.17.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.17.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added torrent client profiles: add up to 10 clients (for example a home NAS and a seedbox), each with its own address, login and send options, and pick which ones to send to in the Send dialog or send to your default clients</li>
        <li>Added send options per client: save path, add paused, send the .torrent file instead of the magnet link, and for qBittorrent sequential download, first and last pieces first, and naming torrents with their Nyaa title</li>
        <li>Added Transmission and Deluge labels, with default labels, syncing from the client and an optional prompt on Send (Transmission 4.0+, Deluge needs its Label plugin)</li>
        <li>The Send dialog can now rename a torrent in qBittorrent and set a save path, add paused or sequential download for that send only</li>
        <li>Added client status badges that mark torrents already in one of your clients, like "Downloading 45%" or "Seeding"; click a badge to pause, resume, open the client or remove the torrent (your files are kept). Turn it on under Settings → Torrent Clients</li>
        <li>Rebuilt Monitoring: the Monitored sidebar now lists each new upload with copy, send, download and dismiss buttons, plus send all, open all and dismiss for each monitor</li>
        <li>Keyword monitors can now be limited to one site, a category, a filter (no remakes / trusted only) and an uploader, and Keyword Monitor on a results page starts from that search</li>
        <li>Monitors can now be renamed, muted, reordered, follow your Filters panel rules (torrents held back are listed with the reason), and send new matches to a client automatically</li>
        <li>Monitors are now checked in the background while you browse, using Nyaa's RSS feeds, at an interval you choose (5 minutes to 3 hours, or only with Check now), and all open tabs share one schedule</li>
        <li>What each browser has seen in your monitors now stays on that device, so synced browsers no longer overwrite each other's new uploads or dismissals</li>
        <li>Added keyboard shortcuts for the torrent list, torrent pages and the Monitored sidebar (J/K to move, X to select, C/S/D to copy, send or download, and more), with every key changeable or switchable on its own in Settings → Keyboard Shortcuts</li>
        <li>Added resolution, codec and release group filters to the Filters panel</li>
        <li>Added an "Older versions and duplicates" filter that hides or marks re-uploads and older v2/v3 releases when a newer one is on the page</li>
        <li>Block and Require keywords, Highlights and Keyword Select now support regular expressions (wrap them in slashes, like <code>/S0[1-3]E\d+/</code>)</li>
        <li>Filter keywords now show how many torrents on the page they match, and the input warns you about invalid regular expressions as you type</li>
        <li>Added a "Try it on a torrent title" box in Settings → Highlights to test your keywords</li>
        <li>Filter presets now also save the new resolution, codec, release group and duplicate filters</li>
        <li>Clicking a column header after Show more or Auto-load now sorts the loaded torrents in place instead of reloading page 1 (Ctrl-click still opens Nyaa's own sort)</li>
        <li>Reorganized the Settings sidebar into groups, with a Section menu on smaller screens</li>
        <li>Added a Privacy section in Settings and a privacy policy</li>
        <li>Added support for the nyaa.media mirror</li>
        <li>Sending a batch of torrents is now faster, since the extension stays logged in to your client for a minute instead of logging in for every torrent</li>
        <li>Added support for qBittorrent 5</li>
        <li>Fixed issue where Settings, History and Changelog pages wouldn't load on some mirrors</li>
        <li>Fixed issue where Deluge couldn't receive torrents until its Web UI was manually connected to the daemon</li>
        <li>Fixed issue where a Transmission URL ending in a slash couldn't connect</li>
        <li>Fixed issue where Transmission logins with non-English characters failed</li>
        <li>Fixed issue where Transmission Web Control wasn't detected as Transmission</li>
        <li>Fixed issue where magnet links copied or sent from History were missing Nyaa's trackers</li>
        <li>Connection errors from torrent clients now explain that the client couldn't be reached, instead of showing a raw browser error</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.16.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.16.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added Cloud Sync: keep your settings in sync across browsers using your own WebDAV storage (Nextcloud, Koofr and others), with a step-by-step setup guide in Settings and the login in the extension popup</li>
        <li>Added settings Export and Import, which save all your settings, filters and presets, highlights, monitored users and keywords, Quick Search and Send dialog choices, and torrent client setup</li>
        <li>Added a Reset settings option with a confirmation dialog</li>
        <li>Added a Cache section in Settings to clear all of the extension's caches at once</li>
        <li>Added a category filter that lets you pick several categories at once and categories read from the site so they're always up to date</li>
        <li>Quick Search now uses Tenrai by default, so it works without a TMDB API key, with TMDB available as a fallback</li>
        <li>Added a Back to Top button on the torrent list, user pages and Settings, with a ring that fills as you scroll down; it scrolls faster on longer pages and stops if you scroll yourself (can be turned off under Settings → Interface)</li>
        <li>Fixed issue where the Settings sidebar could highlight the wrong section after clicking a category</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.15.5
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.15.5" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Moved AnimeTosho to its new animetosho.net domain, as animetosho.org has shut down and animetosho.xyz changed to the new domain</li>
        <li>Removed the "Use new AnimeTosho domain" setting, since only the new domain is used now</li>
        <li>Added a subtitle picker to AnimeTosho screenshots that starts on AnimeTosho's default track and keeps your choice when switching episodes in a batch</li>
        <li>The full-size screenshot viewer now uses the selected subtitle track, and its Open button opens the full-quality original</li>
        <li>Screenshots now load as lighter JPGs instead of full-size PNGs, so the Screenshots tab loads much faster and downloads much less</li>
        <li>Fixed issue where some screenshots could stay blank when AnimeTosho was busy; they now retry automatically</li>
        <li>Screenshots now show a loading placeholder and load faster</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.15.4
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.15.4" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a Navbar section in Settings to show or hide built-in header links and search dropdowns</li>
        <li>Fixed the header search wrapping onto a second row on smaller screens</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.15.3
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.15.3" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a Settings toggle to hide the Filters panel, and a dedicated Auto-load section with a hide toggle and configurable page fetch delay</li>
        <li>Auto-load now fetches one page at a time until the visible-count target, instead of bursting then pausing</li>
        <li>Added a Cancel button on ZIP and torrent download progress toasts</li>
        <li>Fixed issue where Settings and Filters panel toggles could look saved even when the write failed; they now properly work and show a toast incase of failure</li>
        <li>Fixed issue where opening the RSS page caused an extension error</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.15.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.15.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a History page (off by default; enable in Settings) that logs visits, magnet copies, downloads, and sends</li>
        <li>Added independent Block and Require keyword lists, named filter and Quick Search presets, and Auto-load</li>
        <li>Added an upload date filter in the Filters panel, including a custom from/to date range</li>
        <li>Added hide-from-history chips and a Reset all button in the Filters panel</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.14.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.14.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added Similar Anime tab on torrent view pages: related, recommended, and same-vibe titles</li>
        <li>Added a minimum seeders filter in the Filters panel</li>
        <li>Added click-to-copy for the torrent title and info hash on view pages</li>
        <li>Added a search box on the Settings page to jump to any option</li>
        <li>Added a header checkbox to select or deselect all visible torrents</li>
        <li>Show a toast if settings fail to save</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.13.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.13.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added custom keyword highlighting: color torrent-list rows from Settings → Highlights, with an option to keep SeaDex colors on top</li>
        <li>Fixed issue where Firefox version had missing permissions to access the TMDB API and TheXEM</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.13.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.13.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a dedicated Settings page on Nyaa (/settings, also in the navbar). Most toggles, monitoring, and qBittorrent category/tag management live there; the extension popup now only holds torrent client connection details and API keys (ameNZB, TMDB)</li>
        <li>Added an on-page Filters panel above the torrent table for dead torrents, keyword hiding, file size, and completed downloads</li>
        <li>Replaced the preset file-size dropdown with a min/max range slider (and matching units)</li>
        <li>Added a Show more button under torrent lists to load the next page in place, skipping pages that are fully hidden by filters</li>
        <li>Added Send Selected and Send All toolbar buttons to batch-send torrents to the configured client</li>
        <li>Redesigned the list toolbar into grouped Copy / Download / Send actions, with tighter layout on smaller screens</li>
        <li>Reworked Quick Search: cleaner UI, optional file-size range, TMDB title autocomplete with TheXEM aliases (requires a TMDB API key in the popup), and a “Remember selection” option</li>
        <li>API keys, credentials, keywords, and monitoring lists now persist in local storage so they are not synced to browser account for security reasons</li>
        <li>Fixed AnimeTosho screenshots still using the old domain when the new domain toggle was on, and placeholder styling for categories without AT links</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.12.2
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.12.2" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added qBittorrent category and tag support when sending torrents, configure defaults in settings or pick per torrent via the "Prompt on Send" popup</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.12.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.12.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Fixed bug where the "Filter completed downloads" option did not apply on user profile pages</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.12.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.12.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added tabbed panels on torrent view pages - Description plus optional ameNZB, nekoBT, Tsukihime, and AnimeTosho tabs</li>
        <li>Added "Improved File List" toggle to show total and per-folder file counts on view pages (Enabled by default)</li>
        <li>Added "Completed downloads" as a filter option</li>
        <li>Improved AnimeTosho list and view links - resolved by using info hash for English-translated, Non-English-translated, and Raw anime</li>
        <li>Added "Show Screenshots Section", "Show FileInfo Section", and "Show Attachments Section" toggles from AnimeTosho data</li>
        <li>Added "Display ameNZB Section" toggle for release details in the description tabs - requires an ameNZB API key (Disabled by default)</li>
        <li>Added "Display nekoBT Section" toggle for release metadata in the description tabs, plus "Full Language Names" for audio/subtitle labels (Disabled by default)</li>
        <li>Added a Tsukihime settings section with "Display Tsukihime Links" and "Display Tsukihime Section" toggles for view-page links and tabbed metadata, synopsis, genres, files, and per-file MediaInfo (Disabled by default)</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.11.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.11.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a dedicated "Torrent Client" tab with support for qBittorrent, Transmission, and Deluge - required to use the "Send" button</li>
        <li>Added a "Send" button to torrent view pages and the main torrent list, sending the torrent directly to your configured client - needs a Torrent Client to be configured first in the extension settings</li>
        <li>Added a "Display Best Release (Seadex)" toggle in Additional Features to highlight best and alternate releases on torrent list and view pages according to SeaDex (Disabled by default)</li>
        <li>Added "Screenshot Preview" toggle to the Additional Features section - hovering over a torrent link for the set delay opens a floating image popup that cycles through screenshots from the torrent's description (Disabled by default)</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.10.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.10.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a dedicated AnimeTosho settings section with a "New AnimeTosho Domain" toggle to switch links between animetosho.org and animetosho.xyz (Enabled by default due to old one being deprecated)</li>
        <li>Added "Show AnimeTosho Comments" toggle to display AnimeTosho comments on supported English-translated anime view pages</li>
        <li>Added a ameNZB settings section with API key management (API Key required for it to work)</li>
        <li>Added "Display ameNZB Links" toggle to show ameNZB release links on supported view pages</li>
        <li>Added a nekoBT settings section with a "Display nekoBT Links" toggle to show nekoBT links on supported view pages</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.9.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.9.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added "Last 30 Days" date filter to Quick Search to show only recent uploads</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.9.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.9.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a Keyword Monitoring system to track new uploads that has specific keywords</li>
        <li>Added a Show Monitor Buttons setting to control visibility of monitor buttons</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.8.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.8.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Fixed sidebar layout to maintain consistent height during state changes</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.8.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.8.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added a User Monitoring system to track new uploads from your favorite contributors</li>
        <li>Monitor button on user pages lets you track when they upload new torrents</li>
        <li>Notification sidebar with updates appears on the left edge of the screen</li>
        <li>Enhanced Monitored Users tab in the extension popup for easy management</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.7.2
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.7.2" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Fixed bug where forward slash (/) in filenames would create unwanted subfolders in ZIP downloads</li>
        <li>Fixed potential download issues if some torrent names would have Windows-incompatible characters (like :, *, ?, ", etc.)</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.7.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.7.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Fixed bug where the selection counter wasn't updating when using the "Invert Selection" button</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.7.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.7.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added clear explanation of what the keyword filter does</li>
        <li>Added a Keyword Select button to quickly select all torrents with a specific keyword</li>
        <li>Added changelog page to easily see what's new in each version</li>
        <li>Fixed bug where filter-related notifications did not respect the Show Notifications setting</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>
        Version 1.6.2
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.6.2" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Fixed bug where disabling "Show Button Controls" didn't properly remove checkbox columns</li>
        <li>Fixed bug where re-enabling "Show Button Controls" caused duplicate AT and Magnet columns</li>
      </ul>
    </div>
      <div class="version-entry">
      <h2>
        Version 1.6.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.6.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added organized categories in settings menu for easier navigation</li>
        <li>Added new filtering options:</li>
        <ul>
          <li>Hide dead torrents (0 Seeders & 0 Leechers)</li>
          <li>Filter torrents by keywords</li>
          <li>Filter torrents by file size</li>
        </ul>
        <li>Added new view page features:</li>
        <ul>
          <li>Copy Magnet button on torrent pages</li>
          <li>Option to hide comments</li>
        </ul>
        <li>Removed support for nyaa.eu domain due to compatibility issues</li>
        <li>Renamed Quick Filter to Quick Search</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>Version 1.5.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.5.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added Quick Filter feature to easily search for specific anime, encoders, quality, format, and source</li>
        <li>Added Invert Selection button</li>
        <li>Added ability to select everything in between two checkboxes (Shift+Click)</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>Version 1.4.2
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.4.2" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Removed unnecessary downloads permission to improve security and privacy</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>Version 1.4.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.4.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added rate limiting (500ms delay) between torrent downloads when using ZIP option to prevent HTTP 429 errors (Too Many Requests sent in a given amount of time)</li>
        <li>Fixed bug where torrent files would incorrectly use comment count as filename</li>
        <li>Fixed bug where not all torrent files would get downloaded when using ZIP option</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>Version 1.4.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.4.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added Animetosho links column for supported torrents (English-translated anime)</li>
        <li>Added Animetosho link to view page for supported torrents</li>
        <li>Added magnet copy buttons column with one-click copying</li>
        <li>Added toggles for all features in extension popup</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>Version 1.3.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.3.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added badge indicator for supported sites</li>
        <li>Moved toggles to the extension popup</li>
        <li>Added changelog notification</li>
        <li>Added changelog toggle in popup settings</li>
        <li>Adjusted styling</li>
      </ul>
    </div>
    <div class="version-entry">
      <h2>Version 1.2.1
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.2.1" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Added Torrent File Downloads:</li>
        <ul>
          <li>Download selected .torrent files directly</li>
          <li>Batch download all torrents on the page</li>
          <li>Combine multiple downloads into a single ZIP file</li>
          <li>Track download progress with visual notifications</li>
        </ul>
        <li>Added Customization Options:</li>
        <ul>
          <li>Choose between original or display names for downloaded torrent files</li>
          <li>Toggle between individual or ZIP downloads</li>
        </ul>
      </ul>
    </div>
    <div class="version-entry">
      <h2>Version 1.0.0
        <a href="https://github.com/Arad119/Nyaa-Enhancer/releases/tag/v1.0.0" target="_blank" class="version-link">
          <i class="fa fa-github"></i> View Release
        </a>
      </h2>
      <ul>
        <li>Adds checkboxes next to each torrent entry</li>
        <li>"Copy Selected" button to copy only checked magnet links.</li>
        <li>"Copy All" button to copy all magnet links on the page</li>
        <li>"Clear Selection" button to uncheck all boxes</li>
        <li>Selection counter showing number of selected items</li>
        <li>Toast notifications for user feedback</li>
        <li>Support for multiple Nyaa mirror domains</li>
      </ul>
    </div>
  `;

  mainContainer.appendChild(changelogContent);
}

export async function addChangelogNavItem() {
  const prefs = await loadStoredPreferences();
  if (!prefs.showChangelogNav) return;

  const navList = document.querySelector(".nav.navbar-nav");
  if (!navList) return;

  const existing = Array.from(navList.querySelectorAll("li")).find(
    (li) => li.textContent.trim() === "Changelog",
  );
  if (existing) return;

  const rssItem = Array.from(navList.querySelectorAll("li")).find(
    (li) => li.textContent.trim() === "RSS",
  );

  if (rssItem) {
    const changelogItem = document.createElement("li");
    const changelogLink = document.createElement("a");
    changelogLink.href = "/changelog";
    changelogLink.textContent = "Changelog";
    changelogItem.appendChild(changelogLink);

    rssItem.insertAdjacentElement("afterend", changelogItem);
  }
}
