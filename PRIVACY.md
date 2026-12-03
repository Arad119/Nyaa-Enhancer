# Privacy Policy

**Nyaa Enhancer** · Last updated: December 3, 2026

Nyaa Enhancer is a browser extension for Chrome, Edge and Firefox that adds features to Nyaa and its mirror sites. This policy explains what the extension does with information. In short, **it does not collect, store, sell or share any personal data**. The developer has no servers, no analytics and no way to see anything you do with the extension.

## What we collect

Nothing. Nyaa Enhancer has no analytics, telemetry, crash reporting, advertising, tracking or user accounts. No data about you or your browsing is ever sent to the developer or to anyone working with the developer.

## What is stored on your device

The extension saves the following in your browser's own extension storage so it can work. It never leaves your browser unless you send it somewhere yourself, as described below:

- Your settings, filters and filter presets, highlights, keyboard shortcuts and Quick Search choices.
- Monitored users and keywords, and what was last seen for each one.
- History of torrents you copied, downloaded or sent, if you turn History on.
- Torrent client profiles (address, username and password) and qBittorrent categories and tags.
- Optional API keys you enter (ameNZB, TMDB) and an optional WebDAV address and login for Cloud Sync.
- Caches of lookups (for example anime matches and alternative titles) so the same sites aren't asked twice.

On/off style settings use your browser's built-in extension sync (`storage.sync`) if you have browser sync turned on. That sync is run by your browser vendor (Google, Microsoft or Mozilla) under their own privacy policy. Logins, API keys, lists, monitors and history are kept in local storage on that device only.

You can remove all of this at any time from **Settings → Your data** (Backup & Reset and Cache), or by removing the extension.

## Websites the extension contacts

To provide its features, the extension makes requests directly from your browser to:

- **The Nyaa site you are using** (nyaa.si, sukebei.nyaa.si or a supported mirror), to load pages, RSS feeds and torrent files.
- **Metadata services, only when you use the feature that needs them:** AnimeTosho, ameNZB, nekoBT, Tsukihime, releases.moe (SeaDex), The Movie Database (TMDB), Tenrai, AniList, TheXEM and animeapi.my.id. These receive only what a lookup needs, such as an anime title, torrent hash or ID, plus whatever your browser sends with any normal web request (such as your IP address). Each service handles that under its own privacy policy.

Images such as cover art may be loaded from these services' image servers when shown.

## Servers you choose

Some features connect to servers that **you** set up and enter yourself:

- **Torrent clients** (qBittorrent, Transmission, Deluge): torrents you choose to send, and status checks for torrents shown on the page, go only to the client addresses you add.
- **WebDAV Cloud Sync** (for example Nextcloud or Koofr): your settings are uploaded to and downloaded from the WebDAV address you enter. Logins and history are only included if you turn those options on.

The developer has no access to any of these servers or to what is sent to them.

## Backups

**Export settings** creates a JSON file on your device. Passwords, API keys and the WebDAV login are left out unless you turn on "Include credentials". What you do with that file is up to you.

## Permissions

- **storage**: save your settings and data in your browser, as described above.
- **clipboardWrite**: copy magnet links when you ask it to.
- **activeTab**: work with the Nyaa tab you're on from the extension popup.
- **Site access** to Nyaa sites and the metadata services listed above, so the extension can run on those pages and look things up.
- **Optional site access** to other addresses, requested only when you add a torrent client or WebDAV server, so the extension can reach the address you entered.

## Changes

If this policy changes, the updated version will be published in this file with a new "Last updated" date. The full history of changes is visible in this repository's commit history.

## Contact

Questions about this policy can be asked by opening an issue at [github.com/Arad119/Nyaa-Enhancer/issues](https://github.com/Arad119/Nyaa-Enhancer/issues).
