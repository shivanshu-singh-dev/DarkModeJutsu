/**
 * @module handlers/reader-mode
 * @description Clean dark Reading Mode for distraction-free reading of articles,
 * featuring interactive typography controls (font family, font size, column width)
 * and safe DOM extraction.
 */

import { DEFAULTS, READER_FONTS } from '../../shared/constants.js';

const READER_CONTAINER_ID = 'dmj-reader-mode-container';

let isActive = false;
let escapeListener = null;

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.round(num), min), max);
}

/**
 * Normalizes and clamps Reading Mode typography preferences.
 * @param {object} [prefs]
 * @returns {{ fontFamily: string, fontSize: number, maxWidth: number }}
 */
export function resolveReaderSettings(prefs) {
  const raw = prefs || {};
  return {
    fontFamily: Object.prototype.hasOwnProperty.call(READER_FONTS, raw.fontFamily)
      ? raw.fontFamily
      : DEFAULTS.readerSettings.fontFamily,
    fontSize: clamp(raw.fontSize, 14, 24, DEFAULTS.readerSettings.fontSize),
    maxWidth: clamp(raw.maxWidth, 500, 1000, DEFAULTS.readerSettings.maxWidth)
  };
}

/**
 * Generates scoped stylesheet for Reading Mode with live CSS variable controls.
 * @param {object} theme
 * @param {object} [prefs]
 * @returns {string}
 */
export function generateReaderCSS(theme, prefs) {
  const resolved = resolveReaderSettings(prefs);
  const fontStack = READER_FONTS[resolved.fontFamily] || READER_FONTS.sans;
  const bg = theme?.bg || '#0a0a0a';
  const surface = theme?.surface || '#1a1a1a';
  const text = theme?.text || '#e0e0e0';
  const accent = theme?.accent || '#6c9fff';
  const border = theme?.border || '#333333';

  return `
    #${READER_CONTAINER_ID} {
      --dmj-reader-font: ${fontStack};
      --dmj-reader-size: ${resolved.fontSize}px;
      --dmj-reader-width: ${resolved.maxWidth}px;
      position: fixed !important;
      top: 0 !important;
      left: 0 !important;
      width: 100vw !important;
      height: 100vh !important;
      overflow-y: auto !important;
      background-color: ${bg} !important;
      color: ${text} !important;
      z-index: 2147483647 !important;
      padding: 80px 20px 100px !important;
      box-sizing: border-box !important;
      font-family: var(--dmj-reader-font) !important;
      line-height: 1.75 !important;
    }
    #${READER_CONTAINER_ID} .dmj-reader-toolbar {
      position: fixed !important;
      top: 16px !important;
      left: 50% !important;
      transform: translateX(-50%) !important;
      z-index: 2147483647 !important;
      display: flex !important;
      align-items: center !important;
      gap: 12px !important;
      flex-wrap: wrap !important;
      background: ${surface} !important;
      color: ${text} !important;
      border: 1px solid ${border} !important;
      border-radius: 10px !important;
      padding: 8px 14px !important;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55) !important;
      font-family: ${READER_FONTS.sans} !important;
      font-size: 13px !important;
    }
    #${READER_CONTAINER_ID} .dmj-rt-group {
      display: inline-flex !important;
      align-items: center !important;
      gap: 4px !important;
      padding-right: 10px !important;
      border-right: 1px solid ${border} !important;
    }
    #${READER_CONTAINER_ID} .dmj-rt-group:last-of-type {
      border-right: none !important;
      padding-right: 0 !important;
    }
    #${READER_CONTAINER_ID} .dmj-rt-btn {
      background: ${bg} !important;
      color: ${text} !important;
      border: 1px solid ${border} !important;
      border-radius: 6px !important;
      padding: 4px 10px !important;
      cursor: pointer !important;
      font-size: 12px !important;
      font-weight: 600 !important;
      line-height: 1.4 !important;
    }
    #${READER_CONTAINER_ID} .dmj-rt-btn.active {
      border-color: ${accent} !important;
      color: ${accent} !important;
    }
    #${READER_CONTAINER_ID} .dmj-rt-value {
      min-width: 44px !important;
      text-align: center !important;
      font-variant-numeric: tabular-nums !important;
      font-size: 12px !important;
      color: ${text} !important;
    }
    #${READER_CONTAINER_ID} .dmj-rt-slider {
      width: 84px !important;
      accent-color: ${accent} !important;
      cursor: pointer !important;
    }
    #${READER_CONTAINER_ID} .dmj-reader-close {
      background: ${surface} !important;
      color: ${text} !important;
      border: 1px solid ${border} !important;
      border-radius: 6px !important;
      padding: 5px 12px !important;
      cursor: pointer !important;
      font-weight: 600 !important;
      font-size: 12px !important;
    }
    #${READER_CONTAINER_ID} .dmj-reader-close:hover {
      border-color: ${accent} !important;
    }
    #${READER_CONTAINER_ID} .dmj-reader-inner {
      max-width: var(--dmj-reader-width) !important;
      margin: 0 auto !important;
    }
    #${READER_CONTAINER_ID} h1 {
      font-size: calc(var(--dmj-reader-size) * 1.9) !important;
      line-height: 1.28 !important;
      margin-bottom: 24px !important;
      color: ${accent} !important;
    }
    #${READER_CONTAINER_ID} h2,
    #${READER_CONTAINER_ID} h3,
    #${READER_CONTAINER_ID} h4 {
      color: ${text} !important;
      margin-top: 28px !important;
      margin-bottom: 12px !important;
      line-height: 1.35 !important;
    }
    #${READER_CONTAINER_ID} p,
    #${READER_CONTAINER_ID} li,
    #${READER_CONTAINER_ID} blockquote {
      font-size: var(--dmj-reader-size) !important;
      margin-bottom: 18px !important;
      color: ${text} !important;
    }
    #${READER_CONTAINER_ID} a {
      color: ${accent} !important;
    }
    #${READER_CONTAINER_ID} blockquote {
      border-left: 3px solid ${accent} !important;
      padding-left: 16px !important;
      margin-left: 0 !important;
      opacity: 0.9 !important;
    }
    #${READER_CONTAINER_ID} img {
      max-width: 100% !important;
      height: auto !important;
      border-radius: 8px !important;
      margin: 20px 0 !important;
    }
    #${READER_CONTAINER_ID} pre,
    #${READER_CONTAINER_ID} code {
      font-family: ${READER_FONTS.mono} !important;
      background: ${surface} !important;
      border: 1px solid ${border} !important;
      border-radius: 6px !important;
    }
    #${READER_CONTAINER_ID} pre {
      padding: 16px !important;
      overflow-x: auto !important;
      font-size: calc(var(--dmj-reader-size) * 0.85) !important;
    }
  `;
}

const READER_ALLOWED_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'BLOCKQUOTE', 'UL', 'OL', 'LI', 'IMG', 'PRE', 'CODE',
  'EM', 'STRONG', 'B', 'I', 'U', 'S', 'A', 'BR',
  'SPAN', 'DIV', 'FIGURE', 'FIGCAPTION',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'HR'
]);

const READER_ALLOWED_ATTRS = new Set([
  'href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'width', 'height'
]);

const UNSAFE_READER_URI = /^\s*(?:javascript|vbscript|file|chrome|chrome-extension|data\s*:)/i;
const SAFE_IMG_DATA_URI = /^\s*data:image\/(?:png|jpe?g|gif|webp|avif)\s*(?:;|,)/i;

/**
 * Sanitizes a single element's attributes against an explicit allowlist.
 * @param {Element} el
 */
function sanitizeElementAttributes(el) {
  if (!el || !el.attributes) return;
  const tag = el.tagName ? el.tagName.toUpperCase() : '';

  for (let j = el.attributes.length - 1; j >= 0; j--) {
    const attrName = el.attributes[j].name;
    const lowerName = attrName.toLowerCase();

    if (!READER_ALLOWED_ATTRS.has(lowerName)) {
      el.removeAttribute(attrName);
      continue;
    }

    if (lowerName === 'href') {
      const val = el.getAttribute(attrName) || '';
      if (UNSAFE_READER_URI.test(val)) {
        el.removeAttribute(attrName);
      }
    } else if (lowerName === 'src') {
      const val = el.getAttribute(attrName) || '';
      if (UNSAFE_READER_URI.test(val) && !SAFE_IMG_DATA_URI.test(val)) {
        el.removeAttribute(attrName);
      }
    }
  }

  if (tag === 'A' && typeof el.setAttribute === 'function') {
    el.setAttribute('rel', 'noopener noreferrer');
  }
}

/**
 * Allowlist-based sanitizer that validates both the root cloned element itself
 * and every descendant node, stripping disallowed tags, event handlers, and unsafe URIs.
 *
 * @param {Element} root
 * @returns {Element|null} Sanitized root element, or `null` if root tag is disallowed.
 */
export function sanitizeReaderElement(root) {
  if (!root || !root.tagName) return null;

  const rootTag = root.tagName.toUpperCase();
  if (!READER_ALLOWED_TAGS.has(rootTag)) {
    if (typeof root.remove === 'function') root.remove();
    return null;
  }

  // Sanitize the root element itself first (critical for root-level attributes like <img onerror=...>)
  sanitizeElementAttributes(root);

  if (typeof root.querySelectorAll === 'function') {
    const descendants = Array.from(root.querySelectorAll('*'));
    for (let i = 0; i < descendants.length; i++) {
      const el = descendants[i];
      const tag = el.tagName ? el.tagName.toUpperCase() : '';
      if (!READER_ALLOWED_TAGS.has(tag)) {
        if (typeof el.remove === 'function') el.remove();
        continue;
      }
      sanitizeElementAttributes(el);
    }
  }

  return root;
}

/**
 * Toggles reading mode on or off.
 * @param {object} theme
 * @param {object} [readerSettings]
 * @param {(nextSettings: object) => void} [onSettingsChange]
 * @returns {boolean} New state (true if active).
 */
export function toggle(theme, readerSettings, onSettingsChange) {
  if (isActive) {
    disable();
    return false;
  }
  enable(theme, readerSettings, onSettingsChange);
  return true;
}

/**
 * Updates live Reading Mode CSS variables when typography settings change from storage or toolbar.
 * @param {object} readerSettings
 */
export function updateTypography(readerSettings) {
  try {
    const container = document.getElementById(READER_CONTAINER_ID);
    if (!container) return;
    const resolved = resolveReaderSettings(readerSettings);
    container.style.setProperty('--dmj-reader-font', READER_FONTS[resolved.fontFamily]);
    container.style.setProperty('--dmj-reader-size', `${resolved.fontSize}px`);
    container.style.setProperty('--dmj-reader-width', `${resolved.maxWidth}px`);
  } catch {
    // swallow
  }
}

/**
 * Enables reading mode with interactive typography toolbar controls.
 * @param {object} theme
 * @param {object} [readerSettings]
 * @param {(nextSettings: object) => void} [onSettingsChange]
 */
export function enable(theme, readerSettings, onSettingsChange) {
  try {
    if (isActive) return;

    const currentPrefs = resolveReaderSettings(readerSettings);

    const candidate =
      document.querySelector('article') ||
      document.querySelector('[role="main"]') ||
      document.querySelector('main') ||
      document.querySelector('.post-content') ||
      document.querySelector('.article-body') ||
      document.body;

    const titleEl = document.querySelector('h1') || document.querySelector('title');
    const titleText = titleEl ? titleEl.textContent.trim() : document.title;

    const contentClone = document.createElement('div');
    contentClone.className = 'dmj-reader-body';

    const items = candidate.querySelectorAll('p, h2, h3, h4, blockquote, ul, ol, img, pre');
    if (items.length > 0) {
      items.forEach((item) => {
        const cloned = sanitizeReaderElement(item.cloneNode(true));
        if (cloned) contentClone.appendChild(cloned);
      });
    } else {
      const p = document.createElement('p');
      p.textContent = candidate.textContent?.trim() || '';
      contentClone.appendChild(p);
    }

    const container = document.createElement('div');
    container.id = READER_CONTAINER_ID;

    const styleEl = document.createElement('style');
    styleEl.textContent = generateReaderCSS(theme, currentPrefs);
    container.appendChild(styleEl);

    // Floating typography toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'dmj-reader-toolbar';

    // 1. Font family group
    const fontGroup = document.createElement('div');
    fontGroup.className = 'dmj-rt-group';
    const fontBtns = [];
    for (const [key, label] of [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']]) {
      const btn = document.createElement('button');
      btn.className = `dmj-rt-btn${currentPrefs.fontFamily === key ? ' active' : ''}`;
      btn.textContent = label;
      btn.title = `Use ${label} font`;
      btn.addEventListener('click', () => {
        currentPrefs.fontFamily = key;
        fontBtns.forEach((b) => b.classList.toggle('active', b === btn));
        updateTypography(currentPrefs);
        if (typeof onSettingsChange === 'function') onSettingsChange({ ...currentPrefs });
      });
      fontBtns.push(btn);
      fontGroup.appendChild(btn);
    }

    // 2. Font size group (14px - 24px)
    const sizeGroup = document.createElement('div');
    sizeGroup.className = 'dmj-rt-group';
    const btnDecSize = document.createElement('button');
    btnDecSize.className = 'dmj-rt-btn';
    btnDecSize.textContent = 'A-';
    btnDecSize.title = 'Decrease font size';
    const sizeLabel = document.createElement('span');
    sizeLabel.className = 'dmj-rt-value';
    sizeLabel.textContent = `${currentPrefs.fontSize}px`;
    const btnIncSize = document.createElement('button');
    btnIncSize.className = 'dmj-rt-btn';
    btnIncSize.textContent = 'A+';
    btnIncSize.title = 'Increase font size';

    const updateSize = (delta) => {
      currentPrefs.fontSize = clamp(currentPrefs.fontSize + delta, 14, 24, currentPrefs.fontSize);
      sizeLabel.textContent = `${currentPrefs.fontSize}px`;
      updateTypography(currentPrefs);
      if (typeof onSettingsChange === 'function') onSettingsChange({ ...currentPrefs });
    };
    btnDecSize.addEventListener('click', () => updateSize(-1));
    btnIncSize.addEventListener('click', () => updateSize(1));
    sizeGroup.append(btnDecSize, sizeLabel, btnIncSize);

    // 3. Column width slider (500px - 1000px)
    const widthGroup = document.createElement('div');
    widthGroup.className = 'dmj-rt-group';
    const widthTitle = document.createElement('span');
    widthTitle.className = 'dmj-rt-value';
    widthTitle.textContent = `${currentPrefs.maxWidth}px`;
    const widthSlider = document.createElement('input');
    widthSlider.type = 'range';
    widthSlider.min = '500';
    widthSlider.max = '1000';
    widthSlider.step = '20';
    widthSlider.value = String(currentPrefs.maxWidth);
    widthSlider.className = 'dmj-rt-slider';
    widthSlider.title = 'Adjust reading column width';
    widthSlider.addEventListener('input', () => {
      currentPrefs.maxWidth = clamp(widthSlider.value, 500, 1000, currentPrefs.maxWidth);
      widthTitle.textContent = `${currentPrefs.maxWidth}px`;
      updateTypography(currentPrefs);
    });
    widthSlider.addEventListener('change', () => {
      if (typeof onSettingsChange === 'function') onSettingsChange({ ...currentPrefs });
    });
    widthGroup.append(widthSlider, widthTitle);

    // 4. Close button
    const closeBtn = document.createElement('button');
    closeBtn.className = 'dmj-reader-close';
    closeBtn.id = 'dmj-close-reader';
    closeBtn.textContent = '✕ Exit Reader';
    closeBtn.addEventListener('click', disable);

    toolbar.append(fontGroup, sizeGroup, widthGroup, closeBtn);

    const inner = document.createElement('div');
    inner.className = 'dmj-reader-inner';

    const h1 = document.createElement('h1');
    h1.textContent = titleText;

    const contentArea = document.createElement('div');
    contentArea.className = 'dmj-content-area';
    contentArea.appendChild(contentClone);

    inner.append(h1, contentArea);
    container.append(toolbar, inner);
    document.body.appendChild(container);

    escapeListener = (e) => {
      if (e.key === 'Escape') disable();
    };
    window.addEventListener('keydown', escapeListener, false);

    isActive = true;
  } catch (err) {
    console.warn('[DarkModeJutsu] Failed to enable reader mode:', err);
  }
}

/**
 * Disables reading mode.
 */
export function disable() {
  try {
    const container = document.getElementById(READER_CONTAINER_ID);
    if (container) {
      container.remove();
    }
    if (escapeListener) {
      window.removeEventListener('keydown', escapeListener, false);
      escapeListener = null;
    }
    isActive = false;
  } catch {
    // swallow
  }
}

/**
 * Returns whether reader mode is currently active.
 * @returns {boolean}
 */
export function isReaderModeActive() {
  return isActive;
}
