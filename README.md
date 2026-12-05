# DarkModeJutsu

Advanced Manifest V3 Chrome extension providing multiple dark mode rendering engines, customizable theme palettes, and resilience across modern web elements.

---

## Features

### Rendering Engines
- **CSS Filter**: Low-overhead inversion with hue rotation and automated media cancellation.
- **Smart Inversion**: Luminance-aware WCAG color remapping with surface depth alternation for visual hierarchy.
- **CSS Injection**: Curated site fixes for high-traffic domains (Google, YouTube, GitHub, Wikipedia, Reddit, StackOverflow, Hacker News, DuckDuckGo) combined with structural dark fallbacks.
- **Element-Level**: Direct inline style enforcement with batch mutation tracking and Shadow DOM traversal.
- **Hybrid (Default)**: Progressive enhancement pipeline that injects at `document_start` to minimize white flash, runs automated DOM enhancement, and defers to native `prefers-color-scheme` support.

### Theme Palettes
- **Midnight**: `#0a0a0a` deep black (optimized for OLED/AMOLED displays).
- **Charcoal**: `#1e1e1e` balanced neutral dark gray.
- **Warm Night**: `#1a1512` sepia-toned palette designed for reduced eye strain.
- **Nord**: `#2e3440` arctic cold-spectrum theme.
- **Dracula**: `#282a36` high-contrast violet palette.
- **Solarized**: `#002b36` balanced cyan-teal scheme.
- **Forest**: `#0d1f0d` subdued emerald theme.
- **High-Contrast Mode (WCAG AAA)**: Accessibility contrast boost ensuring at least a 7:1 contrast ratio for text and accents across all palettes, with crisp keyboard focus outlines and underlined links.
- **Custom Theme Studio**: Interactive HSL/hex color designer with real-time preview.

### Tools and Automation
- **Community Site Fixes**: Daily background synchronization of curated rules for top websites with strict CSS sanitization.
- **Reading Mode & Typography Studio**: Extracts main readable text into a distraction-free overlay with live font switcher (Sans-Serif, Serif, Monospace), font size adjuster (14px–24px), and column width controls (500px–1000px).
- **Night Schedule**: Automated activation during evening and night hours using local alarms.
- **Searchable Per-Site Rules & Custom CSS Editor**: Filter per-domain overrides in real time, toggle or delete rules inline, and write domain-specific CSS customizations.
- **Context Menus**: Quick access to toggle dark mode, switch engines, or open Reader Mode directly from the right-click menu.
- **Customizable Keyboard Shortcuts**: View and deep-link to Chrome global extension hotkeys (`chrome://extensions/shortcuts`), or bind custom in-page shortcuts via an interactive key recorder for site toggling, Reader Mode, theme cycling, and engine switching.
- **Schema-Validated Configuration Portability**: Export and import settings, rules, custom CSS, and themes as JSON protected by strict schema validation and prototype-pollution guards.

### Web Element Safeguards
- **PDF Viewer Darkening & Canvas Shader**: Specialized high-contrast balanced recoloring shader for Chromium embedded PDFs and web-based canvas viewers (PDF.js) while preserving toolbar controls, navigation UI, and print fidelity.
- **Modern Web Components & Constructable Stylesheets**: Deep Shadow DOM traversal and companion constructable stylesheet adoption (`document.adoptedStyleSheets` and `shadowRoot.adoptedStyleSheets`) with prototype setter interception for frameworks like Lit, Fast, and React 19.
- **Canvas and WebGL**: Automatically detects and preserves 2D and 3D contexts to prevent graphical distortion.
- **Embedded Maps**: Excludes interactive map tiles (Google Maps, Mapbox, Leaflet).
- **Code Editors**: Respects syntax-highlighted containers (Monaco, CodeMirror, Ace).
- **Form Controls**: Sets dark color scheme to activate native dark controls, date pickers, and scrollbars.
- **Print Optimization**: Automatically strips all inversion filters when printing (`@media print`).
- **Performance & Layout Thrash Prevention**: Capped 500-entry O(1) LRU style cache (`StyleCache`) by class/tag signature, read-then-write DOM style batching, `IntersectionObserver` virtual viewport prioritization, and 16ms frame-budgeted mutation batching for large 10,000+ node web applications.

### Security Architecture
- **Minimal Permissions & Opt-In Sync**: Manifest V3 declares only `storage`, `activeTab`, `contextMenus`, and `alarms`, with `https://cdn.jsdelivr.net/*` requested solely via `optional_host_permissions` if you opt in to community site fix synchronization.
- **Parser-Based CSS Sanitizer**: Normalizes CSS escapes, strips comments, and parses `url()`, `image-set()`, `-webkit-image-set()`, `@import`, `@charset`, `expression()`, and `javascript:`/`vbscript:` protocols before storage and before stylesheet injection.
- **Content-Script Isolation & Action Authorization**: `chrome.storage.local` is restricted to `TRUSTED_CONTEXTS`; content scripts receive only domain-scoped configuration for their active tab, reject synthetic (`isTrusted: false`) keyboard events, and service-worker handlers enforce action-level sender origin checks.

---

## Installation and Development

### Prerequisites
- Node.js 18+ and npm
- Google Chrome (or any Chromium-based browser)

### Build Instructions
1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the extension:
   ```bash
   npm run build
   ```
   Production assets are generated in the `dist` directory.

### Loading the Extension in Chrome
1. Navigate to `chrome://extensions/` in Chrome.
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked** and select the `dist` directory.
4. Open `tests/test-playground.html` in Chrome to test the extension across forms, media, canvases, shadow DOM, modals, and print preview.

---

## Testing

### Core Unit Test Suite
```bash
npm test
```
Runs 282 assertions validating color math, WCAG luminance and AAA contrast calculations, element classification, engine registration, theme presets, Reading Mode typography and root DOM sanitization, recursive CSS sanitization (`url()`, `image-set()`, nested `var()`/`cross-fade()` fallbacks, escapes, comments), action-level message authorization, synthetic keyboard event rejection, Dark Reader rule parsing with wildcard/path matching, constructable stylesheet adoption, PDF viewer canvas shader recoloring, keyboard shortcut parsing, LRU style caching, read-then-write batching, virtual viewport batching, settings schema validation, error boundaries, and performance budgets.

### Manifest and Bundle Verification
```bash
.\.venv\Scripts\pytest.exe tests/test_extension.py
```
Validates Manifest V3 specifications, permissions, Chrome Web Store compliance, icon assets, service workers, and UI HTML entry points.

---

## Architecture Summary

```text
src/
├── background/       Service worker, alarms, context menus, and state broadcasting
├── content/
│   ├── engines/      CSS Filter, Smart Inversion, CSS Injection, Element-Level, Hybrid
│   ├── handlers/     Media, Forms, Iframes, Canvas/WebGL, SVG, Shadow DOM, PDF, Print, Reader Mode
│   ├── observers/    Frame-budgeted MutationObserver wrapper
│   ├── themes/       8 built-in palettes + WCAG AAA High-Contrast synthesis
│   └── utils/        Color math, classifier, LRU style cache, read-write batcher, CSS sanitizer
├── options/          Full-page settings studio, site rules search, shortcut key recorder, JSON backup
├── popup/            Quick toggle, engine/theme switcher, contrast/brightness, accessibility toggles
└── shared/           Constants, storage wrappers, messaging guards, shortcuts, schema validation
```

---

## Privacy, Security, and License

- **Privacy**: Local-first rendering with optional opt-in CDN rule sync. See [PRIVACY.md](PRIVACY.md) for full details.
- **Security**: Private vulnerability reporting instructions and supported versions are documented in [SECURITY.md](SECURITY.md).
- **Third-Party Notices**: Upstream attributions are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **License**: Released under the [MIT License](LICENSE).
