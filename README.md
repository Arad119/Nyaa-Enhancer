<div id="top"></div>

<!-- PROJECT SHIELDS -->
<!--
*** I'm using markdown "reference style" links for readability.
*** Reference links are enclosed in brackets [ ] instead of parentheses ( ).
*** See the bottom of this document for the declaration of the reference variables
*** for contributors-url, forks-url, etc. This is an optional, concise syntax you may use.
*** https://www.markdownguide.org/basic-syntax/#reference-style-links
-->

[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![Chrome][chrome-shield]][chrome-shield-url]
[![Firefox][firefox-shield]][firefox-shield-url]
[![MIT License][license-shield]][license-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/Arad119/Nyaa-Enhancer">
    <img src="images/Logo.png" alt="Logo" width="80" height="80">
  </a>

<h3 align="center">Nyaa Enhancer</h3>

  <p align="center">
    A comprehensive browser extension that enhances Nyaa torrent sites with batch copy/download/send, on-page filtering, user and keyword monitoring, multi-client torrent integration with live status, keyboard shortcuts, settings backup and WebDAV cloud sync, metadata from external websites (AnimeTosho, ameNZB, nekoBT, Tsukihime, and SeaDex), and a Similar tab for related, recommended, and same-vibe anime.
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
        <li><a href="#features">Features</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#installation">Installation</a></li>
        <li><a href="#usage">Usage</a></li>
      </ul>
    </li>
    <li><a href="#acknowledgements">Acknowledgements</a></li>
    <li><a href="#license">License</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->

## About The Project

![Nyaa-Enhancer Screenshot][product-screenshot]

Nyaa Enhancer is a browser extension that turns Nyaa into a faster torrent workflow. It adds batch magnet copy, torrent download, and send-to-client actions for one or several torrent clients (with badges showing what's already in them), an on-page Filters panel (categories, keywords and regular expressions, resolution, codec, release group, duplicates and more), Quick Search, keyboard shortcuts, user and keyword monitoring with a sidebar of new uploads, settings Export/Import and Cloud Sync through your own WebDAV storage, optional metadata from AnimeTosho, ameNZB, nekoBT, Tsukihime, and SeaDex, and a Similar tab that finds related, recommended, and same-vibe anime. Most options live on a Settings page in the Nyaa navbar; the extension popup holds torrent-client connections, API keys, and the Cloud Sync login.

<p align="right">(<a href="#top">back to top</a>)</p>

### Built With

- [JSZip](https://cdnjs.com/libraries/jszip) - ZIP file creation for batch downloads
- [TMDB](https://developer.themoviedb.org/docs) - Optional Quick Search autocomplete and Similar recommendations
- [TheXEM](https://thexem.info) - Alternate titles for Quick Search
- [AnimeTosho](https://animetosho.net) - Torrent metadata, screenshots, FileInfo, and comments
- [ameNZB](https://amenzb.moe) - NZB release metadata
- [nekoBT](https://nekobt.to) - Release metadata
- [Tsukihime](https://tsukihime.org) - Release metadata and MediaInfo
- [SeaDex](https://releases.moe) - Best/alternate release highlighting
- [Tenrai](https://api.tenrai.org) - Quick Search autocomplete (default, no API key needed), Similar identification, MAL recommendations, and vibe data
- [AniList](https://docs.anilist.co) - Similar relations, recommendations, and details
- [AnimeAPI](https://github.com/nattadasu/animeApi) - Cross-site ID mapping for Similar and Quick Search aliases

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- FEATURES -->

### Features

![Nyaa-Enhancer Preview][product-preview]

**Torrent list toolbar:**

- Checkboxes next to each torrent, with Shift+click range selection
- Grouped **Copy** / **Download** / **Send** actions (selected and all visible)
- Invert and Clear selection, plus a live selection counter
- Per-row magnet copy and Send-to-client buttons
- Quick Search, Keyword Select, and Keyword Monitor buttons
- **Show more** under the table to load the next page in place (skips pages fully hidden by filters)
- Optional **Auto-load** bar above the table: one-click loading until N torrents are visible (max 1000), with rate-limit guardrails
- Once extra pages are loaded, clicking a column header (size, date, seeders, leechers, downloads, comments) sorts the loaded torrents in place instead of reloading page 1; Ctrl-click still opens Nyaa's own sort
- Toast notifications with progress tracking for batch operations

**History** (`/history`; enable in Settings → History):

- Off by default. When enabled, logs torrent page visits, magnet copies (Save), `.torrent` downloads, and sends to your client — including actions on torrent view pages
- Each entry stores the torrent info hash from the magnet link (`urn:btih:…`)
- Filter by action (all on by default; click to hide any combination)
- Date range: last 24 hours (default), week, month, 3/6 months, year, or a custom from/to calendar
- Search by name, torrent ID, or info hash
- Copy magnet, download the `.torrent`, or send to your client from any row
- Stored locally in a compact log with a user-set event cap, not synced
- Clear from the History page or Settings → History

**Filters panel (above the torrent table):**

- Hide dead torrents (0 seeders / leechers)
- Minimum seeders threshold (hide torrents below a seeder count)
- Category filter: tick several categories at once (ticking a main category includes all of its subcategories) and categories read from the site itself
- Keyword filtering with independent Block and Require lists (both can be on at once); wrap an entry in slashes for a regular expression, like `/S0[1-3]E\d+/`
- Live match counts: each keyword shows how many torrents on the page it matches, and the input tells you what a new entry matches or why a regular expression is invalid
- Resolution filter (2160p/4K, 1080p, 720p, 480p or lower, not stated) and codec filter (HEVC/x265, AV1, AVC/x264, not stated), read from the title
- Release group filter: hide listed groups or show only them (regular expressions work here too)
- Older versions and duplicates: when the same release is on the page more than once (re-uploads, v2, v3, REPACK…), hide the older ones or just mark them with a badge
- Named filter presets (save, apply, rename, replace, remove, reorder)
- File size filter with a min/max range slider and unit selectors
- Completed-downloads threshold (greater than, equal to, or less than)
- Upload date (last 24 hours, 7 days, 30 days, 90 days, 180 days, 365 days, or a custom from/to range)
- Hide torrents already in History (pick Visit / Download / Save / Send)
- Reset all to turn every filter off at once

**Quick Search:**

- Search by title, encoder, quality, format, source, and category
- Dual Audio, Season Pack, Last 30 Days, and optional file-size range
- Title autocomplete with alternate titles, using Tenrai by default (no API key needed) or TMDB (API key in the popup); if one provider fails or finds nothing, the other is tried
- Tenrai requests from Quick Search and Similar share one rate-limited queue across all tabs
- Optional “Remember selection” to restore the last search form
- Named search presets (save, apply, rename, replace, remove, reorder)

**Torrent view pages:**

- Magnet copy and Send-to-client on the view page
- Click the torrent title or info hash to copy them
- Tabbed panels: Description, AnimeTosho, Similar, ameNZB, nekoBT, and Tsukihime
- AnimeTosho screenshots (with a subtitle-track picker), FileInfo, downloads/attachments, and comments
- AnimeTosho links are looked up by Nyaa ID (with the info hash as a fallback), shared across tabs and remembered, so list pages show them right away without running into AnimeTosho's rate limit
- Improved file list with total and per-folder counts
- Optional comment hiding
- SeaDex best/alternate release highlighting
- Hover screenshot preview from the torrent description

**Similar Anime (view-page tab):**

- Identifies the anime via SeaDex, AnimeTosho series, Tenrai, then AniList - nothing is fetched until you open the tab
- **Related** (sequel, prequel, spin-off, movie), **Recommended** (MyAnimeList + AniList by default, or TMDB if enabled), and **Same vibe** (shared genres, tags, and studio)
- Adjustable same-vibe mix in Settings; changing it re-scores cached titles without extra API calls
- Click a card for synopsis, score, and links; Ctrl/Cmd-click still searches Nyaa (or opens Quick Search if enabled)
- Results are cached (ID mappings up to 30 days; recs and details 24 hours); clear from Settings if needed

**Torrent client integration:**

- Send torrents to **qBittorrent** (including 5.x), **Transmission**, or **Deluge**
- Up to 10 **client profiles** (for example a home NAS and a seedbox), each with its own address, login and send options; send to the default ones or tick which clients to use in the Send dialog
- Per-client send options: send here by default, save path (its placeholder shows the client's own download folder after a connection test), add paused, send the `.torrent` file instead of the magnet link, and for qBittorrent sequential download, first and last pieces first, and naming torrents with their Nyaa title
- qBittorrent categories and tags, Transmission labels (4.0+) and Deluge labels (Label plugin), set per client, with defaults or a prompt on each send
- The Send dialog can also rename the torrent in qBittorrent, set an add-paused or sequential choice, and pick or type a **save path** from a per-client history dropdown. The path you pick for a client is remembered for your next sends to it; leave the field empty (or pick the "default" entry) to use the client's own folder, shown as the placeholder
- When sending to several clients, the Send dialog has an **All clients** tab for settings shared by every client (each still uses its own default save path), a per-client summary of where each torrent will go, and a tab per client to change just that client's save path, name, paused or sequential choice, category, tags or labels for this send
- Optional **client status badges** on torrent rows and view pages ("Downloading 45%", "Seeding", "Paused"…); click a badge to pause, resume, open the client, or remove the torrent (files are kept)
- Batch Send Selected / Send All from the list toolbar
- Deluge's Web UI is connected to its daemon automatically, and logins are reused for a minute so batch sends are faster

**Keyboard shortcuts:**

- Move through the torrent list with **J** / **K**, tick with **X**, and copy (**C**), send (**S**) or download (**D**) the highlighted torrent, or the selected ones when nothing is highlighted
- Select all (**A**), invert (**I**), open the torrent (**O**, or **Shift+O** for a background tab), next/previous page (**N** / **P**), Quick Search (**Q**), focus the search box (**/**)
- **M** opens the Monitored sidebar, where the same keys act on its uploads; **Shift+M** monitors the current user or search
- Every key can be changed or switched off one by one in Settings → Keyboard Shortcuts

**Highlights:**

- Color torrent-list rows when the name contains a custom keyword or phrase, or a `/regular expression/`
- Per-keyword color picker in Settings, with a check for invalid regular expressions and a box to test any title against your keywords
- Optional toggle to keep SeaDex colors on top when both apply

**Monitoring:**

- Monitor uploaders from their user page, and keywords or whole searches from the list toolbar or Settings
- Keyword monitors can be limited to a site (Nyaa or Sukebei), category, filter (no remakes / trusted only) and uploader
- New uploads are listed one by one in the **Monitored** sidebar on the left edge, with copy, send, download and dismiss buttons, plus send all / open all / dismiss per monitor
- Monitors can rename, mute (1 hour to forever), reorder, apply your Filters panel rules (held-back torrents are listed with the reason), and automatically send new matches to a chosen client
- Checks run in the background while you browse, using Nyaa's RSS feeds, at an interval you choose (5 minutes to 3 hours, or only on **Check now**); all tabs share one schedule
- What each browser has seen stays on that device, so synced browsers never overwrite each other's new uploads or dismissals

**Settings and changelog:**

- Dedicated **Settings** page at `/settings` (also in the Nyaa navbar), with a search box to jump to any option and a sidebar grouped into General, Browsing, Monitoring & History, Torrent clients, Other sites and Your data (a **Section** menu on narrow screens)
- **History** page at `/history` (navbar link appears after you enable History in Settings)
- Settings, History and Changelog also work on mirrors that don't serve Nyaa's own 404 page
- Extension popup for torrent-client profiles and API keys
- **Privacy** section in Settings and a full [privacy policy](PRIVACY.md): no analytics, no accounts, no servers of ours
- Changelog page at `/changelog` with a dismissible What’s New popup
- Toggles sync across devices; API keys, credentials, and monitoring lists stay in local storage

**Backup, Cloud Sync, and Cache:**

- **Export / Import** all settings, filters and presets, highlights, monitored users and keywords, Quick Search and Send dialog choices, and torrent-client setup as a JSON file
- Optional **Include credentials** (off by default) for client passwords, API keys, and the WebDAV login, plus optional **Include history**
- Two-step import that shows what the file contains before applying it, and **Reset settings** with a confirmation dialog
- **Cloud Sync** keeps settings in sync across browsers through your own WebDAV storage (Nextcloud, Koofr, and others); changes upload a few seconds after you make them
- Choose how often other browsers check for changes (every page, 1–60 minutes, or manual only), with **Sync now** and replace-in-either-direction buttons
- Credentials and history are only synced when you turn them on
- **Clear All Cache** for Similar Anime, AnimeTosho links and Quick Search alternative-title caches, with their current size

**Supported Domains:**

- Supports multiple Nyaa mirror domains for maximum accessibility

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- GETTING STARTED -->

## Getting Started

To install the extension in your browser, follow these steps.

### Installation

**Chrome Web Store (pending update, currently at 1.16.0):**  
<a href="https://chromewebstore.google.com/detail/nyaa-enhancer/donibkpnifppkihgmnoocogmmbbocpdd" target="_blank">
<img src="https://developer.chrome.com/static/docs/webstore/branding/image/HRs9MPufa1J1h5glNhut.png" alt="Chrome Web Store" height="50px" >
</a>

**Firefox Add-Ons Store (up-to-date at 1.17.0):**  
<a href="https://addons.mozilla.org/en-US/firefox/addon/nyaa-enhancer/" target="_blank">
<img src="https://extensionworkshop.com/assets/img/documentation/publish/get-the-addon-178x60px.dad84b42.png" alt="Firefox Add-Ons Store" height="50px" >
</a>

**Edge Add-Ons Store (pending update, currently at 1.15.4):**  
<a href="https://microsoftedge.microsoft.com/addons/detail/nyaa-enhancer/cpkcppifogblfgbggdeljjnibjfcdakf" target="_blank">
<img src="https://developer.microsoft.com/store/badges/images/English_get-it-from-MS.png" alt="Edge Add-Ons Store" height="50px" >
</a>

**Download extension files locally (always up-to-date):**

Chrome/Any chromium based browser (Edge, Brave etc.):

1. Download the zipped files of the repo or clone the repository
2. Open Chrome/Edge and navigate to `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" and select the `src/chrome` directory

Firefox:

1. Download the zipped files of the repo or clone the repository
2. Open Firefox and navigate to `about:debugging#/runtime/this-firefox`
3. Click "Load Temporary Add-on"
4. Navigate to the `src/firefox` directory and select any file

### Usage

**List toolbar:**

1. Visit any supported Nyaa torrent site
2. Use the checkboxes to select torrents (Shift+click for range selection)
3. Use **Copy** / **All** to copy selected or all visible magnet links
4. Use **Download** / **All** to download selected or all visible `.torrent` files
5. Use **Send** / **All** to send selected or all visible torrents to your configured client
6. Use **Keywords** and enter a keyword (or a `/regular expression/`) to check matching torrents on the current page
7. Use Invert / Clear and the selection counter as needed
8. Use per-row magnet and Send buttons for a single torrent
9. Use **Auto-load** above the table to keep fetching until N torrents are visible, or **Show more** under the table to append the next page

![Nyaa-Enhancer Filters][product-filters]

**Filters:**

- Open the **Filters** panel above the table
- Hide dead torrents (0 seeders / leechers)
- Require a minimum seeder count
- Block keywords from a custom list (hide matching titles) and/or require keywords (show only titles that contain at least one); wrap an entry in slashes for a regular expression, and check the count beside each entry to see how many torrents it matches
- Pick resolutions and codecs to show, hide or allow only certain release groups, and hide (or just mark) older versions and duplicate uploads
- Turn on **Filter by category** and tick the categories to show; the current page's category is shown without changing your saved selection
- Save the current combination as a named preset; apply, rename, replace, remove, or reorder presets at the bottom of the panel
- Set a file-size range with the min/max slider
- Filter by completed downloads (greater than, equal to, or less than)
- Filter by upload date (Day, Week, Month, 3 Months, 6 Months, Year, or a custom from/to range)
- Hide torrents already in History by action (Visit, Download, Save, Send)
- Use **Reset all** to turn every filter off without clearing your keyword list or ranges

**History:**

- Enable History in **Settings → History** (off by default); the navbar link appears once it is on
- Open **History** in the navbar or visit `/history`
- Leave every action chip on, or turn off Visit / Download / Save / Send
- Pick Day (default) or a wider window; Custom opens from/to dates
- Search if you remember part of the title, torrent ID, or info hash
- Copy magnet, download, or send from a row without opening the torrent page
- Set an event cap or clear the log from Settings → History

![Nyaa-Enhancer QuickSearch][product-quicksearch]

**Quick Search:**

- Build a query from title, encoder, quality, format, source, category, Dual Audio, Season Pack, Last 30 Days, and optional file size
- Titles autocomplete as you type, with alternate titles included; Tenrai works out of the box, and TMDB can be chosen in Settings → **Quick Search** (needs a TMDB API key in the popup)
- Enable **Remember selection** to keep the last form state
- Save the current form as a named preset; apply, rename, replace, remove, or reorder presets at the bottom of the popup


**Send to torrent client:**

1. Open the extension popup → **Torrent Client** (or Settings → **Torrent Clients** → Add)
2. Choose qBittorrent, Transmission, or Deluge, give the profile a name, enter the WebUI URL, and optional credentials. Use **+ New** to add more clients
3. For qBittorrent, disable CSRF protection in the WebUI (Options → Web UI)
4. Click **Test Connection**, then **Save**. The first test asks the browser for permission to that host only, and that prompt can only be shown from the popup
5. Enable **Show Send to Client button** on the Settings page if the Send buttons are hidden
6. On the Settings page, set each client's send options (default client, save path, add paused and so on), qBittorrent categories/tags, Transmission and Deluge labels, and “Prompt on Send”
7. In the Send dialog, pick or type a save path from each client's history dropdown (Delete removes an entry); with several clients ticked, use the **All clients** tab for shared settings or a client's own tab to change only that client
8. Turn on **Show client status on torrents** under Settings → Torrent Clients to see which torrents are already in your clients

**Keyboard shortcuts:**

- On the torrent list press **J** / **K** to highlight a torrent, then **C**, **S**, **D** or **O** to copy, send, download or open it
- Press **M** to open the Monitored sidebar and work through new uploads with the same keys (**X** dismisses one)
- Change or switch off any key in Settings → **Keyboard Shortcuts**: click a key, press the new one, Backspace to clear, Escape to cancel

**Monitoring:**

- On a user page, click **Monitor** to track that uploader
- Search on Nyaa and click **Keyword Monitor** to monitor that search (with its category, filter and uploader), or add users and searches on the Settings page
- New uploads appear in the **Monitored** sidebar on the left edge of the screen; copy, send, download or dismiss them there
- In Settings → **Monitoring**, choose how often to check, press **Check now**, and use **Edit** on a monitor to rename, mute, apply your filters or send new matches to a client automatically

**Highlights:**

- Open Settings → **Highlights**, add a keyword, phrase or `/regular expression/`, and pick a color
- Paste a title into **Try it on a torrent title** to see whether the keyword you're typing matches it and which saved keyword highlights it
- Matching torrent names in list tables are tinted with that color
- Enable **Prioritize SeaDex highlights** if SeaDex colors should win when both apply

**View pages:**

- Copy magnet or Send to client from the view page
- Click the torrent title or info hash to copy them
- Optional tabs and links for AnimeTosho (screenshots, FileInfo, downloads, comments), ameNZB, nekoBT, and Tsukihime
- SeaDex highlighting and hover screenshot preview when enabled

**Similar Anime:**

- On an anime torrent view page, open the **Similar** tab (nothing is fetched until then)
- Browse **Related**, **Recommended**, and **Same vibe**; click a card for details, or Ctrl/Cmd-click to search
- Tune the same-vibe mix, TMDB recommendations, and Quick Search behavior in Settings → Similar Anime

**Backup and Cloud Sync:**

- Open Settings → **Backup & Reset** and press **Export settings** (turn on **Include credentials** or **Include history** if you want them in the file)
- To restore, press **Import settings**, choose the file, check what it contains, then press Import again to apply it
- For Cloud Sync, follow the **How to set it up** guide in Settings → **Cloud Sync**: paste your WebDAV folder address, enter the username and app password in the popup and press **Connect**, then **Test connection** and turn on **Enable cloud sync**
- Repeat in each browser; a browser that turns sync on takes the settings already in the cloud

![Nyaa-Enhancer Settings][product-settings]

**Settings page** (`/settings`, also in the Nyaa navbar):

- Use the search box at the top to filter settings by name or description

_Quick Search:_

- **Anime title provider**: Tenrai (no API key needed, default) or TMDB (needs an API key)

_Download:_

- **Use display name as filename**: use the torrent title instead of the original filename
- **Combine downloads as ZIP**: bundle multiple torrents into one ZIP

_Interface:_

- **Show button controls**: master toggle for the toolbar, checkboxes, and actions
- **Show Quick Search button**
- **Show Magnet Copy buttons**
- **Show Send to Client button** (requires a client configured in the popup)
- **Show Monitor buttons**
- **Show Back to Top button**

_Filters:_

- **Show filter notifications**: toast when torrents are hidden. Active filters themselves (dead torrents, minimum seeders, categories, blocked/required keywords, resolution, codec, release groups, older versions and duplicates, file size, completed downloads, upload date, and history) and presets are set in the on-page Filters panel
- **Auto-load more results**: turn on Auto-load above the torrent table and keep fetching until the visible-count target
- **Show more until N visible**: keep auto-loading until this many torrents remain visible (max 1000; 0 = one extra page at a time)

_History:_

- **Enable history**: log visits, magnet copies, downloads, and sends (including torrent view pages). Adds History to the navbar
- **Event cap**: drop oldest entries when the cap is reached (0 keeps nothing)
- **Clear history**: wipe the local log

_Torrent view page:_

- **Hide comments**
- **Improved file list**: total and per-folder file counts
- **Copy title on click**: click the torrent title to copy it
- **Copy info hash on click**: click the info hash to copy it

_Monitoring:_

- **Check for new uploads**: every 5, 10, 15 or 30 minutes, every hour or 3 hours, or only when you press **Check now**
- Add users (by name or user page link) and keyword searches with site, category, filter and uploader
- Per monitor: **Edit** (name, search, mute, apply Filters panel rules, send new matches to a client automatically), reorder, and **Unmonitor**

_Keyboard Shortcuts:_

- **Enable keyboard shortcuts**, then change, clear or switch off each shortcut on its own, with **Reset to defaults**

_AnimeTosho:_

- **Show AnimeTosho links**
- **Show AnimeTosho comments**, **Screenshots**, **FileInfo**, and **Downloads** sections
- **Recheck missing links**: torrents that weren't on AnimeTosho are looked up again after 15 minutes (off keeps them marked as missing until you clear the cache)
- **Clear AnimeTosho Cache**: forget which torrents are on AnimeTosho, with its current size

_ameNZB_ (API key in the popup):

- **Display ameNZB links** and **Display ameNZB section**

_nekoBT:_

- **Display nekoBT links** and **Display nekoBT section**
- **Full language names** for audio/subtitle labels

_Tsukihime:_

- **Display Tsukihime links** and **Display Tsukihime section**

_Similar Anime:_

- **Show Similar tab**: related, recommended, and same-vibe anime on view pages (nothing is fetched until you open the tab)
- **Use TMDB similar and recommendations**: replace MAL/AniList user recommendations with TMDB (needs a TMDB API key in the popup)
- **Auto-open extra results**: expand the “more” lists under each shelf
- **Show details on card click**: synopsis, score, and links in a modal (Ctrl/Cmd-click still searches)
- **Open Quick Search from Similar**: fill Quick Search with the title instead of searching Nyaa
- **Same vibe mix**: two knobs split 100% across genres, tags, and studio
- **Clear Similar Cache**: ID mappings last up to 30 days; recs and details last 24 hours

_Additional features:_

- **Display Best Release (Seadex)**
- **Screenshot preview** with hover delay and image-change interval
- **Add Changelog link to navbar** and **Show changelog popup**

_Highlights:_

- Add keywords, phrases or `/regular expressions/` with a color picker; matching torrent names in list tables are tinted with that color (the longest matching keyword wins)
- **Try it on a torrent title** to test your keywords
- **Prioritize SeaDex highlights**: when a torrent matches both SeaDex and a custom keyword, keep the SeaDex color

_Torrent Clients:_

- Add, edit, delete and **Test all** client profiles
- **Ask which client on Send**: with more than one client, tick which ones to send to (off sends to the default clients)
- **Show client status on torrents**, with how often the badges refresh (off, 15 seconds, 1 minute or 5 minutes)

_qBittorrent, Transmission and Deluge (shown when you've added that client):_

- Pick which client to change when you have more than one, and copy lists between them
- Send options per client: send here by default, save path (the placeholder shows the client's default folder once tested; changing it replaces the path last picked in the Send dialog), add paused, send the .torrent file, and for qBittorrent sequential download, first and last pieces first and Nyaa titles as names
- qBittorrent: default category and tags, manage/sync categories and tags
- Transmission (4.0+): default labels, manage/sync labels
- Deluge (Label plugin): default label, manage/sync labels
- **Prompt on Send** to pick them each time

_Cloud Sync:_

- **WebDAV folder address** with an address check and **Test connection**
- **Enable cloud sync**, **Include credentials**, and **Include history**
- **Check for changes from other browsers**: how often this browser looks for changes
- Status, **Sync now**, and buttons to replace the cloud copy with this browser or this browser with the cloud copy
- Step-by-step setup guide for Nextcloud, Synology NAS, Koofr, and other WebDAV services

_Cache:_

- **Clear all Cache**: removes Similar Anime, AnimeTosho link and Quick Search alternative-title caches (settings, history, and credentials are not touched)

_Backup & Reset:_

- **Export settings** and **Import settings** (JSON), with **Include credentials** and **Include history** toggles
- **Reset settings** to defaults, with a confirmation dialog

_Privacy:_

- What the extension stores, which sites it talks to, and a link to the full [privacy policy](PRIVACY.md)

![Extension Popup Preview][popup-preview]

**Extension popup:**

- **Torrent Client**: client profiles (+ New / Delete), profile name, client type, URL, credentials, Test Connection / Save
- **ameNZB API key** (from [amenzb.moe/profile](https://amenzb.moe/profile))
- **TMDB API key** for optional Quick Search autocomplete and Similar recommendations (from [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api))
- **Cloud Sync (WebDAV)**: username and app password, **Connect** (asks the browser for access to that server only), and Clear

**Supported Domains:**

- nyaa.si
- nya.iss.one
- nyaa.ink
- nyaa.land
- nyaa.digital
- ny.iss.one
- nyaa.media

Look for the green "On" badge in your browser toolbar to confirm the extension is active for the current site.

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- ACKNOWLEDGEMENTS -->

## Acknowledgements

Parts of this extension were inspired by or adapted from other community projects:

- [**Nyaa AnimeTosho Extender (ION Fork)**](https://github.com/IONI0/Nyaa-AnimeTosho-Extender-ION-Fork) by [IONI0](https://github.com/IONI0/) - AnimeTosho Screenshots, FileInfo, and Attachments on view pages (episode-specific data, batch file-list selection). Further improved and reimplemented for the extension.
- [**NyaaBlue**](https://releases.moe/nyaablue.user.js) by [ThaUnknown](https://releases.moe/) - SeaDex / best-release highlighting via the [releases.moe](https://releases.moe/) API ([MIT](https://opensource.org/licenses/MIT)).

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- LICENSE -->

## License

Distributed under the GPLv3 License. See `LICENSE.txt` for more information.

<p align="right">(<a href="#top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
<!-- https://www.markdownguide.org/basic-syntax/#reference-style-links -->

[contributors-shield]: https://img.shields.io/github/contributors/Arad119/Nyaa-Enhancer.svg?style=for-the-badge
[contributors-url]: https://github.com/Arad119/Nyaa-Enhancer/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/Arad119/Nyaa-Enhancer.svg?style=for-the-badge
[forks-url]: https://github.com/Arad119/Nyaa-Enhancer/network/members
[stars-shield]: https://img.shields.io/github/stars/Arad119/Nyaa-Enhancer.svg?style=for-the-badge
[stars-url]: https://github.com/Arad119/Nyaa-Enhancer/stargazers
[issues-shield]: https://img.shields.io/github/issues/Arad119/Nyaa-Enhancer.svg?style=for-the-badge
[issues-url]: https://github.com/Arad119/Nyaa-Enhancer/issues
[chrome-shield]: https://img.shields.io/chrome-web-store/users/donibkpnifppkihgmnoocogmmbbocpdd.svg?style=for-the-badge
[chrome-shield-url]: https://chromewebstore.google.com/detail/nyaa-enhancer/donibkpnifppkihgmnoocogmmbbocpdd
[firefox-shield]: https://img.shields.io/amo/dw/nyaa-enhancer.svg?style=for-the-badge
[firefox-shield-url]: https://addons.mozilla.org/en-US/firefox/addon/nyaa-enhancer/
[license-shield]: https://img.shields.io/github/license/Arad119/Nyaa-Enhancer.svg?style=for-the-badge
[license-url]: https://github.com/Arad119/Nyaa-Enhancer/blob/main/LICENSE.txt
[product-screenshot]: images/Program.png
[product-preview]: images/Screenshot.png
[product-settings]: images/Settings.png
[product-quicksearch]: images/QuickSearch.png
[product-filters]: images/Filters.png
[popup-preview]: images/Popup.gif
