/**
 * @fileoverview Smart Inversion Engine for DarkModeJutsu.
 * Analyzes each element's computed styles and intelligently remaps colors
 * to produce a high-quality dark mode transformation.
 */

import { ELEMENT_TYPES, PERFORMANCE } from '../../shared/constants.js';
import { isLight } from '../utils/color.js';
import { getVisibleElements, getComputedColors, walkDOM } from '../utils/dom.js';
import { classifyElement, shouldSkipElement } from '../utils/classifier.js';
import { PerformanceBudget, scheduleIdle } from '../utils/performance.js';
import { ErrorBoundary } from '../utils/error-boundary.js';
import { injectThemeStyle, removeThemeStyle } from '../themes/index.js';
import { injectPrintSafety, removePrintSafety } from '../handlers/print.js';
import * as mediaHandler from '../handlers/media.js';
import * as formsHandler from '../handlers/forms.js';
import * as iframesHandler from '../handlers/iframes.js';
import * as canvasHandler from '../handlers/canvas-webgl.js';
import * as pdfViewer from '../handlers/pdf-viewer.js';
import { injectShadowTheme, removeShadowTheme } from '../handlers/shadow-dom.js';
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

/** @type {boolean} Whether the engine is currently applied */
let applied = false;

/** @type {Object|null} The currently active theme */
let activeTheme = null;

/**
 * Processes a single DOM element — classifies it, delegates to the appropriate
 * handler, or remaps its colors inline.
 * @param {Element} element - The DOM element to process.
 * @param {Object} theme - The active theme object.
 * @param {ErrorBoundary} errorBoundary - Error boundary for safe execution.
 */
function processElement(element, theme, errorBoundary) {
  errorBoundary.run(() => {
    if (element.hasAttribute(HANDLED_ATTR)) return;

    const classification = classifyElement(element);

    if (shouldSkipElement(element)) return;

    switch (classification) {
      case ELEMENT_TYPES.MEDIA:
        if (mediaHandler.shouldHandle(element)) {
          mediaHandler.handle(element, theme);
        }
        break;

      case ELEMENT_TYPES.FORM:
        if (formsHandler.shouldHandle(element)) {
          formsHandler.handle(element, theme);
        }
        break;

      case ELEMENT_TYPES.IFRAME_SAME:
      case ELEMENT_TYPES.IFRAME_CROSS:
        if (iframesHandler.shouldHandle(element)) {
          iframesHandler.handle(element, theme);
        }
        break;

      case ELEMENT_TYPES.CANVAS:
        if (canvasHandler.shouldHandle(element)) {
          canvasHandler.handle(element, theme);
        }
        break;

      case ELEMENT_TYPES.SHADOW_OPEN:
        if (element.shadowRoot) {
          injectShadowTheme(element.shadowRoot, theme);
          walkDOM(element.shadowRoot, (child) => processElement(child, theme, errorBoundary));
        }
        break;

      case ELEMENT_TYPES.PDF:
        pdfViewer.handle(element, theme);
        break;

      case ELEMENT_TYPES.STANDARD:
      case ELEMENT_TYPES.SVG:
        remapElementColors(element, theme);
        break;

      default:
        remapElementColors(element, theme);
        break;
    }
  });
}

/**
 * Remaps an element's background, text, and border colors to match the theme.
 * @param {Element} element - The DOM element to remap.
 * @param {Object} theme - The active theme object.
 */
function remapElementColors(element, theme) {
  try {
    const colors = getComputedColors(element);
    if (!colors) return;

    const { backgroundColor, color, borderColor } = colors;

    // Alternate between bg and surface for visual depth
    const depth = getElementDepth(element);
    const bgTarget = depth % 2 === 0 ? theme.bg : theme.surface;

    if (backgroundColor && isLight(backgroundColor)) {
      element.style.backgroundColor = bgTarget;
    }

    if (color && isLight(color)) {
      element.style.color = theme.text;
    }

    if (borderColor && isLight(borderColor)) {
      element.style.borderColor = theme.border;
    }

    element.setAttribute(HANDLED_ATTR, 'true');
  } catch (err) {
    // Silently skip elements that can't be processed
  }
}

/**
 * Calculates a rough nesting depth for an element (used for bg/surface alternation).
 * @param {Element} element - The DOM element.
 * @returns {number} The nesting depth.
 */
function getElementDepth(element) {
  let depth = 0;
  let current = element.parentElement;
  while (current && depth < 10) {
    if (current.hasAttribute(HANDLED_ATTR)) {
      depth++;
    }
    current = current.parentElement;
  }
  return depth;
}

/**
 * Applies the Smart Inversion engine to the page.
 * Processes visible elements first for perceived performance, then schedules
 * the rest via idle callbacks. Starts a DOMObserver for dynamic content.
 * @param {Object} theme - The theme object to apply.
 */
export function apply(theme) {
  try {
    activeTheme = theme;
    applied = true;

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
    const budget = new PerformanceBudget(PERFORMANCE.INIT_BUDGET_MS);

    // Phase 1: Process visible elements first (priority)
    const visibleElements = getVisibleElements();
    const deferred = [];

    for (const element of visibleElements) {
      if (!budget.hasRemaining()) {
        deferred.push(element);
        continue;
      }
      processElement(element, theme, errorBoundary);
    }

    // Phase 2: Schedule deferred elements for idle processing
    if (deferred.length > 0) {
      scheduleIdle(() => {
        const idleBoundary = new ErrorBoundary('SmartInversion-Idle');
        for (const element of deferred) {
          processElement(element, theme, idleBoundary);
        }
      });
    }

    // Phase 3: Start DOMObserver for dynamic content
    observer = new DOMObserver((elements) => {
      const mutationBoundary = new ErrorBoundary('SmartInversion-Observer');
      const list = Array.isArray(elements) ? elements : [];
      for (const node of list) {
        if (node && node.nodeType === Node.ELEMENT_NODE) {
          processElement(node, theme, mutationBoundary);
          const children = node.querySelectorAll ? node.querySelectorAll('*') : [];
          for (const child of children) {
            processElement(child, theme, mutationBoundary);
          }
        }
      }
    });
    observer.start();
  } catch (err) {
    console.error('[DarkModeJutsu] Smart Inversion engine apply failed:', err);
  }
}

/**
 * Removes the Smart Inversion engine from the page.
 * Stops the observer, cleans up inline styles, and restores all handlers.
 */
export function remove() {
  try {
    // Stop the observer
    if (observer) {
      observer.stop();
      observer = null;
    }

    // Remove theme styles
    removeThemeStyle();
    removeAdoptedDarkSheet(document);
    disableAdoptedStyleSheetsProxy();

    // Walk DOM and remove all inline dark styles from handled elements
    walkDOM(document.documentElement, (element) => {
      if (element.hasAttribute(HANDLED_ATTR)) {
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
