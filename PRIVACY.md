# Privacy Policy for DarkModeJutsu

**Effective Date:** December 2026

DarkModeJutsu is committed to user privacy. This extension operates **100% client-side** inside your browser and does **not** collect, transmit, sell, or monetize any personal data, browsing history, or website activity.

---

## 1. Data Stored Locally

DarkModeJutsu uses `chrome.storage.local` solely to remember your preferences on your device:
- Selected rendering engine, color theme, contrast/brightness adjustments, and accessibility settings
- Per-website dark mode overrides and custom CSS rules you create
- Custom theme palettes, Night Schedule times, and custom keyboard shortcut bindings
- Cached community site CSS fixes (when enabled)

None of this locally stored configuration is transmitted to external servers by DarkModeJutsu.

---

## 2. Network Requests

DarkModeJutsu makes **zero** analytics, telemetry, tracking, or advertising network requests.

The only optional outbound network request made by the extension is **Community Site Fixes synchronization**:
- **Endpoint:** `https://cdn.jsdelivr.net/gh/darkreader/darkreader@master/src/config/dark-sites.config`
- **Purpose:** Fetches an open-source, community-maintained list of static CSS rules for popular websites.
- **Data Sent:** A standard HTTPS `GET` request containing no user identifiers, cookies, URLs visited, or extension settings.
- **Safety:** Downloaded rules are parsed strictly as static CSS text and passed through an automated CSS sanitizer (`css-sanitizer`) before local caching. No executable code is ever downloaded or run.
- **User Control:** You can disable automatic synchronization at any time in **Settings > General Defaults > Community Site Fixes**.

---

## 3. Extension Permissions Justification

- **`storage`**: Saves your preferences, custom themes, per-site overrides, and cached site CSS fixes locally.
- **`activeTab`**: Allows the popup and context menu to read the active tab's hostname and apply or toggle dark mode when you interact with the extension.
- **`contextMenus`**: Adds DarkModeJutsu quick actions (toggle site, Reader Mode, switch engine) to your right-click menu.
- **`alarms`**: Schedules automatic Night Schedule checks and optional 24-hour community CSS fix updates without keeping a background page permanently resident in memory.
- **Host access (`<all_urls>`)**: Required by the content script to apply dark mode styling at `document_start` before a page paints, preventing white flashes across websites you visit. No page content or URLs leave your browser.

---

## 4. Data Deletion

Uninstalling DarkModeJutsu from Chrome immediately removes all locally stored extension data. You can also clear individual site overrides or custom CSS rules at any time via the extension's Options page.

---

## 5. Contact

For questions, security reports, or privacy inquiries, please open an issue in the project's GitHub repository.
