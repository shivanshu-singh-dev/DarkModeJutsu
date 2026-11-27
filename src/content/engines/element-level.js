/**
 * @fileoverview Element-Level Engine for DarkModeJutsu (Engine 4).
 * Applies inline dark styles with `!important` priority using read-then-write
 * batching, LRU cached style lookups, and IntersectionObserver virtual viewport
 * processing for responsive handling of massive DOM trees.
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
import * as svgHandler from '../handlers/svg.js';
import * as pdfViewer from '../handlers/pdf-viewer.js';
import { removeShadowTheme } from '../handlers/shadow-dom.js';
import {
  injectAdoptedDarkSheet,
  removeAdoptedDarkSheet,
  enableAdoptedStyleSheetsProxy,
  disableAdoptedStyleSheetsProxy,
} from '../handlers/adopted-stylesheets.js';
import { DOMObserver } from '../observers/dom-observer.js';

const HANDLED_ATTR = 'data-dmj-element-level';

let observer = null;
let viewportBatcher = null;
let applied = false;
let activeTheme = null;

function batchOptions(errorBoundary) {
  return {
    handledAttr: HANDLED_ATTR,
    errorBoundary,
    important: true,
    useDepth: false,
    useSvgHandler: true
  };
}

/**
 * Applies the Element-Level engine.
 * @param {object} theme
 */
export function apply(theme) {
  try {
    activeTheme = theme;
    applied = true;

    clearStyleCache();

    injectThemeStyle(theme);
    injectPrintSafety();
    formsHandler.applyGlobalFormStyles(theme);
    injectAdoptedDarkSheet(document, theme);
    enableAdoptedStyleSheetsProxy(theme);

    const errorBoundary = new ErrorBoundary('ElementLevel');
    const batchBoundary = new ErrorBoundary('ElementLevel-Viewport');

    // Viewport-first partitioning to prevent jank on massive DOM trees
    viewportBatcher = startViewportPipeline({
      initBudgetMs: PERFORMANCE.INIT_BUDGET_MS,
      onImmediate: (immediate) => processElementBatch(immediate, theme, batchOptions(errorBoundary)),
      onDeferred: (batch) => processElementBatch(batch, theme, batchOptions(batchBoundary))
    });

    // Frame-budgeted observer for dynamic additions
    const obsBoundary = new ErrorBoundary('ElementLevel-Observer');
    observer = new DOMObserver((elements) => {
      if (Array.isArray(elements) && elements.length > 0) {
        processElementBatch(elements, theme, batchOptions(obsBoundary));
      }
    });
    observer.start();

    document.documentElement.style.colorScheme = 'dark';
  } catch (err) {
    console.error('[DarkModeJutsu] Element-Level engine apply failed:', err);
  }
}

/**
 * Removes the Element-Level engine.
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

    removeThemeStyle();
    removePrintSafety();
    removeAdoptedDarkSheet(document);
    disableAdoptedStyleSheetsProxy();

    // Clean up inline styles and shadow DOM injections
    walkDOM(document.documentElement, (element) => {
      if (element.hasAttribute(HANDLED_ATTR)) {
        element.style.removeProperty('background-color');
        element.style.removeProperty('color');
        element.style.removeProperty('border-color');
        element.removeAttribute(HANDLED_ATTR);
      }
      if (element.shadowRoot) {
        removeShadowTheme(element.shadowRoot);
      }
    });

    mediaHandler.restore();
    formsHandler.restore();
    iframesHandler.restore();
    canvasHandler.restore();
    svgHandler.restore();
    pdfViewer.restore();

    document.documentElement.style.colorScheme = '';
    applied = false;
    activeTheme = null;
  } catch (err) {
    console.error('[DarkModeJutsu] Element-Level engine remove failed:', err);
  }
}

/**
 * Checks whether the Element-Level engine is applied.
 * @returns {boolean}
 */
export function isApplied() {
  return applied;
}
