/**
 * @fileoverview Hybrid Engine for DarkModeJutsu (default engine).
 * Combines CSS Filter for instant dark flash prevention with Smart Inversion
 * for high-quality per-element color remapping. Also detects sites with
 * native dark mode support and defers to them when available.
 *
 * Phase 1 — Instant:  CSS filter to prevent white flash
 * Phase 2 — Enhance:  Batched Smart Inversion + IntersectionObserver virtual viewport processing
 * Phase 3 — Maintain: Frame-budgeted DOMObserver for dynamic content
 */

import { PERFORMANCE } from '../../shared/constants.js';
import { clearStyleCache, walkDOM } from '../utils/dom.js';
import { ErrorBoundary } from '../utils/error-boundary.js';
import { processElementBatch } from '../utils/batch-styler.js';
import { startViewportPipeline } from '../utils/viewport-batcher.js';
import { injectThemeStyle, removeThemeStyle } from '../themes/index.js';
import { injectPrintSafety, removePrintSafety } from '../handlers/print.js';
import * as mediaHandler from '../handlers/media.js';
import * as formsHandler from '../handlers/forms.js';
import * as iframesHandler from '../handlers/iframes.js';
import * as canvasHandler from '../handlers/canvas-webgl.js';
import * as pdfViewer from '../handlers/pdf-viewer.js';
import { removeShadowTheme } from '../handlers/shadow-dom.js';
import {
  injectAdoptedDarkSheet,
  removeAdoptedDarkSheet,
  enableAdoptedStyleSheetsProxy,
  disableAdoptedStyleSheetsProxy,
} from '../handlers/adopted-stylesheets.js';
import { DOMObserver } from '../observers/dom-observer.js';

/** @type {string} ID for the hybrid filter style element (Phase 1) */
const FILTER_STYLE_ID = 'dmj-hybrid-filter';

/** @type {string} Data attribute marking elements handled by this engine */
const HANDLED_ATTR = 'data-dmj-handled';

/** CSS content for the instant filter (Phase 1) */
const FILTER_CSS = `
html {
  filter: invert(1) hue-rotate(180deg) !important;
  background-color: #fff !important;
}
img, video, picture, canvas, svg image,
[style*="background-image"], iframe,
.gm-style, .mapboxgl-map, .leaflet-container {
  filter: invert(1) hue-rotate(180deg) !important;
}`;

/** @type {DOMObserver|null} Active DOM observer instance */
let observer = null;

/** @type {ViewportBatchProcessor|null} Active viewport batcher */
let viewportBatcher = null;

/** @type {boolean} Whether the engine is currently applied */
let applied = false;

/** @type {Object|null} The currently active theme */
let activeTheme = null;

/** @type {boolean} Whether the site has native dark mode support */
let hasNativeDarkMode = false;

/**
 * Applies the instant CSS filter (Phase 1).
 */
function applyInstantFilter() {
  let styleEl = document.getElementById(FILTER_STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = FILTER_STYLE_ID;
    (document.head || document.documentElement).appendChild(styleEl);
  }
  styleEl.textContent = FILTER_CSS;
  document.documentElement.style.colorScheme = 'dark';
}

/**
 * Removes the instant CSS filter.
 */
function removeInstantFilter() {
  const styleEl = document.getElementById(FILTER_STYLE_ID);
  if (styleEl) {
    styleEl.remove();
  }
}

/**
 * Scans document.styleSheets for rules containing `prefers-color-scheme: dark`.
 * @returns {boolean} True if the site has native dark mode support.
 */
function detectNativeDarkMode() {
  try {
    for (const sheet of document.styleSheets) {
      try {
        const rules = sheet.cssRules || sheet.rules;
        if (!rules) continue;
        for (const rule of rules) {
          if (rule.conditionText && rule.conditionText.includes('prefers-color-scheme: dark')) {
            return true;
          }
          // Also check @media rules that may be nested
          if (rule.type === CSSRule.MEDIA_RULE &&
              rule.media.mediaText.includes('prefers-color-scheme: dark')) {
            return true;
          }
        }
      } catch (_e) {
        // Cross-origin stylesheets will throw — skip them
      }
    }
  } catch (_e) {
    // Stylesheet access may fail entirely — assume no native dark mode
  }
  return false;
}

/**
 * Shared batch styling configuration for the Hybrid engine.
 * @param {ErrorBoundary} errorBoundary
 */
function batchOptions(errorBoundary) {
  return {
    handledAttr: HANDLED_ATTR,
    errorBoundary,
    important: false,
    useDepth: true,
    useSvgHandler: false
  };
}

/**
 * Runs Phase 2 — removes the instant filter and applies Smart Inversion
 * via read-then-write batches + virtual viewport processing.
 * @param {Object} theme - The active theme object.
 */
function enhance(theme) {
  if (!applied) return;

  const errorBoundary = new ErrorBoundary('Hybrid-Enhance');

  // Check for native dark mode support
  hasNativeDarkMode = detectNativeDarkMode();

  // Remove the instant filter
  removeInstantFilter();

  if (hasNativeDarkMode) {
    // Site has native dark mode — just set color-scheme and let the site handle it
    document.documentElement.style.colorScheme = 'dark';
    return;
  }

  // Apply Smart Inversion styles & constructable sheets
  injectThemeStyle(theme);
  formsHandler.applyGlobalFormStyles(theme);
  injectAdoptedDarkSheet(document, theme);
  enableAdoptedStyleSheetsProxy(theme);

  clearStyleCache();

  const batchBoundary = new ErrorBoundary('Hybrid-Viewport');
  viewportBatcher = startViewportPipeline({
    initBudgetMs: PERFORMANCE.INIT_BUDGET_MS,
    onImmediate: (immediate) => processElementBatch(immediate, theme, batchOptions(errorBoundary)),
    onDeferred: (batch) => processElementBatch(batch, theme, batchOptions(batchBoundary))
  });

  // Phase 3: Start DOMObserver for dynamic content
  startObserver(theme);
}

/**
 * Starts the DOMObserver for Phase 3 — ongoing monitoring.
 * @param {Object} theme - The active theme object.
 */
function startObserver(theme) {
  if (observer) {
    observer.stop();
  }

  const mutationBoundary = new ErrorBoundary('Hybrid-Observer');
  observer = new DOMObserver((elements) => {
    if (Array.isArray(elements) && elements.length > 0) {
      processElementBatch(elements, theme, batchOptions(mutationBoundary));
    }
  });
  observer.start();
}

/**
 * Applies the Hybrid engine to the page.
 *
 * Phase 1: Instant CSS filter to prevent white flash.
 * Phase 2: Batched Smart Inversion on visible elements (when DOM is ready).
 * Phase 3: DOMObserver for dynamic content (ongoing).
 *
 * @param {Object} theme - The theme object to apply.
 */
export function apply(theme) {
  try {
    activeTheme = theme;
    applied = true;

    injectPrintSafety();

    // Phase 1 — Instant: prevent white flash
    applyInstantFilter();

    // Phase 2 — Enhance: when DOM is ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => enhance(theme), { once: true });
    } else {
      // DOM is already ready — skip to Phase 2 immediately
      enhance(theme);
    }
  } catch (err) {
    console.error('[DarkModeJutsu] Hybrid engine apply failed:', err);
  }
}

/**
 * Removes the Hybrid engine from the page.
 * Cleans up all phases: filter styles, smart inversion, observer, viewport batcher, cache, handlers.
 */
export function remove() {
  try {
    if (observer) {
      observer.stop();
      observer = null;
    }

    if (viewportBatcher) {
      viewportBatcher.destroy();
      viewportBatcher = null;
    }

    clearStyleCache();

    // Remove CSS filter styles
    removeInstantFilter();

    // Remove theme styles
    removeThemeStyle();
    removeAdoptedDarkSheet(document);
    disableAdoptedStyleSheetsProxy();

    // Remove color-scheme
    document.documentElement.style.colorScheme = '';

    // Walk DOM and clean up all data-dmj attributes and inline styles
    walkDOM(document.documentElement, (element) => {
      if (element.getAttribute && element.getAttribute(HANDLED_ATTR) === 'true') {
        element.style.backgroundColor = '';
        element.style.color = '';
        element.style.borderColor = '';
        element.removeAttribute(HANDLED_ATTR);
      }
      if (element.shadowRoot) {
        removeShadowTheme(element.shadowRoot);
      }
    });

    // Restore all handlers
    mediaHandler.restore();
    formsHandler.restore();
    iframesHandler.restore();
    canvasHandler.restore();
    pdfViewer.restore();

    // Remove print safety
    removePrintSafety();

    applied = false;
    activeTheme = null;
    hasNativeDarkMode = false;
  } catch (err) {
    console.error('[DarkModeJutsu] Hybrid engine remove failed:', err);
  }
}

/**
 * Checks whether the Hybrid engine is currently applied.
 * @returns {boolean} True if the engine is active.
 */
export function isApplied() {
  return applied;
}
