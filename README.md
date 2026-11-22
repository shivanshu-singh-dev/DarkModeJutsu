# 🥷 DarkModeJutsu

> Advanced Manifest V3 Chrome extension providing multiple dark mode engines, rich theme palettes, and resilience against all modern web elements.

---

## ✨ Features

- **5 Rendering Engines**:
  - 🔄 **CSS Filter** — Instantaneous inversion with hue-rotation and automatic media double-inversion.
  - 🧠 **Smart Inversion** — Luminance-aware WCAG color remapping with depth alternation for visual hierarchy.
  - 💉 **CSS Injection** — Curated site fixes for top domains (Google, YouTube, GitHub, Wikipedia, Reddit, StackOverflow, Hacker News, DuckDuckGo) + high-specificity fallback.
  - 🧩 **Element-Level** — Direct inline styling with `MutationObserver` batching and Shadow DOM piercing.
  - 🔀 **Hybrid Engine (Default)** — Zero-white-flash startup, progressive enhancement upon DOM readiness, and native `prefers-color-scheme` deferral.

- **8 Themes**:
  - ⬛ **Midnight** (`#0a0a0a`) — True AMOLED deep black
  - 🔲 **Charcoal** (`#1e1e1e`) — Classic developer dark gray
  - 🟫 **Warm Night** (`#1a1512`) — Eye-soothing sepia night mode
  - 🔵 **Nord** (`#2e3440`) — Arctic Nordic palette
  - 🟣 **Dracula** (`#282a36`) — High-contrast violet dev theme
  - 🟦 **Solarized** (`#002b36`) — Iconic Ethan Schoonover palette
  - 🌲 **Forest** (`#0d1f0d`) — Nature-inspired emerald theme
  - 🎨 **Custom Theme Studio** — Full HSL/hex color picker with real-time card preview

- **Power Tools & Automation**:
  - 📖 **Reading Mode** — Distraction-free article reader with dark typography, stripped of ads and sidebars.
  - ⏰ **Night Schedule** — Automated sunset/sunrise or custom time window activation via Chrome alarms.
  - 💻 **Custom CSS Editor** — Write per-site CSS overrides stored directly in extension storage.
  - 🖱️ **Context Menus** — Right-click anywhere to toggle dark mode, switch engines, or activate Reader Mode.
  - 💾 **Export / Import** — Backup and transfer site configurations and custom themes as JSON.

- **30+ Web Element Safeguards**:
  - **Canvas & WebGL**: Automatically detected and preserved to avoid corrupting 2D/3D graphics.
  - **Embedded Maps**: Protects Google Maps, Mapbox, Leaflet widgets.
  - **Code Editors**: Skips or adapts Monaco, CodeMirror, and Ace editors.
  - **Shadow DOM**: Pierces open `shadowRoot`s; safely isolates closed roots.
  - **Form Controls & Pickers**: Sets `color-scheme: dark` to activate browser-native dark date/color pickers, inputs, and scrollbars.
  - **Print Safety**: Automatically strips all dark mode filters on `@media print`.

---

## 🚀 How to Install & Test in Google Chrome

1. **Build the extension**:
   ```bash
   npm run build
   ```
2. **Open Chrome Extensions Page**:
   - Navigate to `chrome://extensions/` in your browser.
   - Turn on **Developer mode** (toggle in the top-right corner).
3. **Load Unpacked**:
   - Click **Load unpacked**.
   - Select the `dist` directory (`s:\DarkModeJutsu\dist`).
4. **Test with the Playground**:
   - Open `tests/test-playground.html` in Chrome to test the extension across forms, media, canvases, shadow DOM, modals, and print preview!
5. **Open Settings & Theme Studio**:
   - Right-click the extension icon and click **Options**, or click `⚙️ Settings` in the popup.

---

## 🧪 Automated Testing

### JavaScript Core Unit Tests
```bash
node tests/test-suite.js
```
Runs 67 assertions covering color math, WCAG luminance, element classifications, all 5 engines, all 8 theme presets, curated site fix loaders, error boundary isolation, and performance budgeting.

### Python Manifest & Bundle Validation
```bash
.\.venv\Scripts\pytest.exe tests/test_extension.py
```
Validates Manifest V3 compliance, required permissions, icon resolutions, background service workers, and UI assets.
