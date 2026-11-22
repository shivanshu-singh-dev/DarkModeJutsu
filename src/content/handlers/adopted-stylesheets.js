/**
 * @module handlers/adopted-stylesheets
 * @description Intercepts and enhances constructable stylesheets (document.adoptedStyleSheets and
 * ShadowRoot.prototype.adoptedStyleSheets) used by modern Web Components, Lit, Fast, and React 19.
 */

// Tracks roots that have already received an adopted dark stylesheet
const trackedRoots = new WeakSet();
// Maps roots to their injected dark CSSStyleSheet instances for clean removal
const injectedSheetsMap = new WeakMap();

let originalDocSetter = null;
let originalShadowSetter = null;
let isProxyActive = false;
let currentTheme = null;

/**
 * Checks if constructable stylesheets are supported in the current environment.
 * @returns {boolean}
 */
export function isAdoptedStyleSheetsSupported() {
  try {
    return (
      typeof CSSStyleSheet !== 'undefined' &&
      typeof Document !== 'undefined' &&
      'adoptedStyleSheets' in Document.prototype &&
      typeof ShadowRoot !== 'undefined' &&
      'adoptedStyleSheets' in ShadowRoot.prototype &&
      typeof CSSStyleSheet.prototype.replaceSync === 'function'
    );
  } catch {
    return false;
  }
}

/**
 * Generates dark mode rules tailored for constructable stylesheets.
 * @param {object} theme
 * @param {boolean} [isDocument=false]
 * @returns {string}
 */
export function generateAdoptedThemeCSS(theme, isDocument = false) {
  if (!theme) return '';

  if (isDocument) {
    return `
      :root {
        --dmj-bg: ${theme.bg} !important;
        --dmj-surface: ${theme.surface} !important;
        --dmj-text: ${theme.text} !important;
        --dmj-accent: ${theme.accent} !important;
        --dmj-border: ${theme.border} !important;
        color-scheme: dark !important;
      }
    `;
  }

  return `
    :host {
      --dmj-bg: ${theme.bg} !important;
      --dmj-surface: ${theme.surface} !important;
      --dmj-text: ${theme.text} !important;
      --dmj-accent: ${theme.accent} !important;
      --dmj-border: ${theme.border} !important;
      color-scheme: dark !important;
      background-color: var(--dmj-bg, ${theme.bg}) !important;
      color: var(--dmj-text, ${theme.text}) !important;
    }
    :host([theme*="light"]), :host(.light), :host(:not([theme*="dark"])) {
      background-color: var(--dmj-surface, ${theme.surface}) !important;
      color: var(--dmj-text, ${theme.text}) !important;
    }
    *, *::before, *::after {
      border-color: var(--dmj-border, ${theme.border}) !important;
    }
  `;
}

/**
 * Creates or retrieves the existing dark stylesheet for a given root.
 * @param {Document|ShadowRoot} root
 * @param {object} theme
 * @param {boolean} isDocument
 * @returns {CSSStyleSheet|null}
 */
function getOrCreateDarkSheet(root, theme, isDocument) {
  try {
    const existing = injectedSheetsMap.get(root);
    const css = generateAdoptedThemeCSS(theme, isDocument);

    if (existing) {
      try {
        existing.replaceSync(css);
        return existing;
      } catch {
        // Fall through to recreate if existing sheet is invalid
      }
    }

    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    injectedSheetsMap.set(root, sheet);
    return sheet;
  } catch {
    return null;
  }
}

/**
 * Injects a dark companion CSSStyleSheet into a Document or ShadowRoot's adoptedStyleSheets.
 * Idempotent: will not duplicate dark sheets if already present.
 *
 * @param {Document|ShadowRoot} root - Target document or shadow root.
 * @param {object} theme - Active theme.
 * @returns {boolean} True if successfully injected or updated.
 */
export function injectAdoptedDarkSheet(root, theme) {
  if (!root || !root.adoptedStyleSheets) return false;

  try {
    const isDoc = (typeof Document !== 'undefined' && root instanceof Document) ||
      (typeof Node !== 'undefined' && root.nodeType === Node.DOCUMENT_NODE);

    const darkSheet = getOrCreateDarkSheet(root, theme, isDoc);
    if (!darkSheet) return false;

    // Check if the dark sheet is already in adoptedStyleSheets
    const currentSheets = Array.from(root.adoptedStyleSheets || []);
    if (!currentSheets.includes(darkSheet)) {
      root.adoptedStyleSheets = [...currentSheets, darkSheet];
    }

    trackedRoots.add(root);
    return true;
  } catch (err) {
    console.debug('[DarkModeJutsu] Could not adopt stylesheet into root:', err);
    return false;
  }
}

/**
 * Removes the dark companion CSSStyleSheet from a Document or ShadowRoot.
 *
 * @param {Document|ShadowRoot} root - Target document or shadow root.
 * @returns {boolean} True if removed.
 */
export function removeAdoptedDarkSheet(root) {
  if (!root || !root.adoptedStyleSheets) return false;

  try {
    const darkSheet = injectedSheetsMap.get(root);
    if (darkSheet) {
      const currentSheets = Array.from(root.adoptedStyleSheets || []);
      root.adoptedStyleSheets = currentSheets.filter((s) => s !== darkSheet);
      injectedSheetsMap.delete(root);
      trackedRoots.delete(root);
      return true;
    }
  } catch {
    // swallow
  }
  return false;
}

/**
 * Traverses an element's shadow tree and injects adopted stylesheets if open.
 *
 * @param {Element} element
 * @param {object} theme
 */
export function handleElementShadowAdopted(element, theme) {
  if (!element) return;

  try {
    if (element.shadowRoot) {
      injectAdoptedDarkSheet(element.shadowRoot, theme);
    }
  } catch {
    // swallow
  }
}

/**
 * Enables proxy interception on Document.prototype and ShadowRoot.prototype
 * adoptedStyleSheets setter to prevent reactive frameworks from blowing away dark styles.
 *
 * @param {object} theme
 */
export function enableAdoptedStyleSheetsProxy(theme) {
  currentTheme = theme;
  if (!isAdoptedStyleSheetsSupported() || isProxyActive) return;

  try {
    // 1. Intercept Document.prototype.adoptedStyleSheets setter
    const docDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets');
    if (docDesc && docDesc.set) {
      originalDocSetter = docDesc.set;
      Object.defineProperty(Document.prototype, 'adoptedStyleSheets', {
        configurable: true,
        enumerable: docDesc.enumerable,
        get: docDesc.get,
        set(sheets) {
          try {
            if (currentTheme) {
              const darkSheet = getOrCreateDarkSheet(this, currentTheme, true);
              const list = Array.isArray(sheets) ? sheets.filter((s) => s !== darkSheet) : [];
              if (darkSheet) list.push(darkSheet);
              return originalDocSetter.call(this, list);
            }
          } catch {
            // fallback to original setter on error
          }
          return originalDocSetter.call(this, sheets);
        },
      });
    }

    // 2. Intercept ShadowRoot.prototype.adoptedStyleSheets setter
    const shadowDesc = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets');
    if (shadowDesc && shadowDesc.set) {
      originalShadowSetter = shadowDesc.set;
      Object.defineProperty(ShadowRoot.prototype, 'adoptedStyleSheets', {
        configurable: true,
        enumerable: shadowDesc.enumerable,
        get: shadowDesc.get,
        set(sheets) {
          try {
            if (currentTheme) {
              const darkSheet = getOrCreateDarkSheet(this, currentTheme, false);
              const list = Array.isArray(sheets) ? sheets.filter((s) => s !== darkSheet) : [];
              if (darkSheet) list.push(darkSheet);
              return originalShadowSetter.call(this, list);
            }
          } catch {
            // fallback to original setter on error
          }
          return originalShadowSetter.call(this, sheets);
        },
      });
    }

    isProxyActive = true;
  } catch (err) {
    console.debug('[DarkModeJutsu] Could not initialize adoptedStyleSheets proxy:', err);
  }
}

/**
 * Disables the adoptedStyleSheets proxy and restores original prototype setters.
 */
export function disableAdoptedStyleSheetsProxy() {
  if (!isProxyActive) return;

  try {
    if (originalDocSetter && typeof Document !== 'undefined') {
      const docDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets');
      Object.defineProperty(Document.prototype, 'adoptedStyleSheets', {
        configurable: true,
        enumerable: docDesc ? docDesc.enumerable : true,
        get: docDesc ? docDesc.get : undefined,
        set: originalDocSetter,
      });
      originalDocSetter = null;
    }

    if (originalShadowSetter && typeof ShadowRoot !== 'undefined') {
      const shadowDesc = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets');
      Object.defineProperty(ShadowRoot.prototype, 'adoptedStyleSheets', {
        configurable: true,
        enumerable: shadowDesc ? shadowDesc.enumerable : true,
        get: shadowDesc ? shadowDesc.get : undefined,
        set: originalShadowSetter,
      });
      originalShadowSetter = null;
    }
  } catch (err) {
    console.debug('[DarkModeJutsu] Could not restore adoptedStyleSheets setters:', err);
  } finally {
    isProxyActive = false;
    currentTheme = null;
  }
}
