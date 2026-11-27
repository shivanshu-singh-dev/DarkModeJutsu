/**
 * @fileoverview Smart Inversion Engine for DarkModeJutsu.
 * Analyzes each element's computed styles (with LRU caching & read-then-write batching)
 * and intelligently remaps colors to produce a high-quality dark mode transformation.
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

/** @type {string} Data attribute marking elements handled by this engine */
const HANDLED_ATTR = 'data-dmj-handled';

/** @type {DOMObserver|null} Active DOM observer instance */
let observer = null;

/** @type {ViewportBatchProcessor|null} Active viewport batcher */
let viewportBatcher = null;

/** @type {boolean} Whether the engine is currently applied */
let applied = false;

/** @type {Object|null} The currently active theme */
let activeTheme = null;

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
 * Applies the Smart Inversion engine to the page.
 * Processes visible elements in a read-then-write batch first for perceived performance,
 * delegates off-screen elements to IntersectionObserver + idle slices, and monitors
 * dynamic updates via DOMObserver.
 * @param {Object} theme - The theme object to apply.
 */
export function apply(theme) {
  try {
    activeTheme = theme;
    applied = true;

    clearStyleCache();

    // Inject theme CSS custom properties
    injectThemeStyle(theme);

    // Inject print safety
    injectPrintSafety();

    // Apply global form styles
    formsHandler.applyGlobalFormStyles(theme);

    // Inject constructable stylesheets & enable proxy
    injectAdoptedDarkSheet(document, theme);
    enableAdoptedStyleSheetsProxy(theme);

    const errorBoundary = new ErrorBoundary('SmartInversion');
    const batchBoundary = new ErrorBoundary('SmartInversion-Viewport');

    // Phase 1 & 2: Single-pass viewport partitioning + read-write batch + virtual viewport
    viewportBatcher = startViewportPipeline({
      initBudgetMs: PERFORMANCE.INIT_BUDGET_MS,
      onImmediate: (immediate) => processElementBatch(immediate, theme, batchOptions(errorBoundary)),
      onDeferred: (batch) => processElementBatch(batch, theme, batchOptions(batchBoundary))
    });

    // Phase 3: Frame-budgeted DOMObserver for dynamic additions
    const mutationBoundary = new ErrorBoundary('SmartInversion-Observer');
    observer = new DOMObserver((elements) => {
      if (Array.isArray(elements) && elements.length > 0) {
        processElementBatch(elements, theme, batchOptions(mutationBoundary));
      }
    });
    observer.start();
  } catch (err) {
    console.error('[DarkModeJutsu] Smart Inversion engine apply failed:', err);
  }
}

/**
 * Removes the Smart Inversion engine from the page.
 * Stops the observer and viewport batcher, clears style cache, cleans up inline styles,
 * and restores all handlers.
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

    // Remove theme styles
    removeThemeStyle();
    removeAdoptedDarkSheet(document);
    disableAdoptedStyleSheetsProxy();

    // Walk DOM and remove all inline dark styles from handled elements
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
  } catch (err) {
    console.error('[DarkModeJutsu] Smart Inversion engine remove failed:', err);
  }
}

/**
 * Checks whether the Smart Inversion engine is currently applied.
 * @returns {boolean} True if the engine is active.
 */
export function isApplied() {
  return applied;
}
