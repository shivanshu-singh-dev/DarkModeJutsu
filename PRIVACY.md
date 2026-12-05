# Privacy Policy for DarkModeJutsu

**Effective Date:** December 2026

DarkModeJutsu is committed to user privacy. Page analysis, dark-mode rendering, and theme adjustments happen **locally inside your browser**. DarkModeJutsu does **not** collect, track, sell, or transmit your browsing history, webpage contents, or personal data.

---

## 1. Local Data Storage

DarkModeJutsu stores your preferences locally in `chrome.storage.local` (restricted to trusted extension contexts):
- Selected rendering engine, color theme, contrast/brightness adjustments, and accessibility settings
- Per-website dark mode overrides and custom CSS rules you create
- Custom theme palettes, Night Schedule times, and custom keyboard shortcut bindings
- Cached community site CSS rules (only if you opt in to synchronization)

None of your locally stored preferences or visited URLs are transmitted to external servers by DarkModeJutsu.

---

## 2. Optional Network Requests (Community Site Fixes)

DarkModeJutsu includes **zero** analytics, telemetry, tracking pixels, or advertising SDKs.

Community Site Fixes synchronization is **disabled by default (opt-in)** and requires you to grant the optional permission for `https://cdn.jsdelivr.net/*` in **Settings > General Defaults**:
- **Endpoint:** `https://cdn.jsdelivr.net/gh/darkreader/darkreader@v4.9.103/src/config/dynamic-theme-fixes.config`
- **Purpose:** Downloads static, community-maintained CSS rules for popular websites.
- **Network Metadata:** When you enable or trigger synchronization, the jsDelivr CDN receives standard HTTPS request metadata (your IP address, user-agent, and request timestamp). No browsing history, cookies, or extension settings are sent by DarkModeJutsu.
- **Safety:** Downloaded data is parsed strictly as static CSS rules, checked by our parser-based CSS sanitizer before storage and before injection, and size-capped via streaming download. No executable code is ever downloaded or run.
- **Control:** You can disable automatic synchronization or revoke host permission at any time in Chrome extension settings.

---

## 3. Extension Permissions Justification

- **`storage`**: Persists your local preferences, themes, overrides, and optional cached CSS rules.
- **`activeTab`**: Allows the popup and context menu to read the active tab's hostname and toggle dark mode when you interact with the extension.
- **`contextMenus`**: Adds DarkModeJutsu quick actions (toggle site, Reader Mode, switch engine) to your right-click menu.
- **`alarms`**: Drives local Night Schedule checks and optional 24-hour community CSS updates without keeping a background page permanently resident in memory.
- **Optional Host Permission (`https://cdn.jsdelivr.net/*`)**: Requested only if you opt in to downloading community CSS site fixes.
- **Content Script (`<all_urls>`)**: Required solely to apply dark mode styling at `document_start` before a page paints, preventing white flashes. Content scripts receive only the minimal configuration scoped to the current tab's hostname.

---

## 4. Data Deletion

Uninstalling DarkModeJutsu from Chrome immediately deletes all locally stored extension data. You can also delete individual site rules or custom CSS entries at any time via the Options page.

---

## 5. Security & Contact

For privacy inquiries, open an issue in the GitHub repository. For security vulnerabilities, please follow the private reporting instructions in [SECURITY.md](SECURITY.md).
