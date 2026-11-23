/**
 * @fileoverview Element-Level Engine for DarkModeJutsu (Engine 4).
 * Walks the entire DOM and applies inline dark styles with !important to every visible element.
 * Processes dynamic additions via DOMObserver and pierces open Shadow DOM.
 */

import { ELEMENT_TYPES, PERFORMANCE } from '../../shared/constants.js';
import { isLight } from '../utils/color.js';
import { getComputedColors, walkDOM } from '../utils/dom.js';
import { classifyElement, shouldSkipElement } from '../utils/classifier.js';
import { ErrorBoundary } from '../utils/error-boundary.js';
import { PerformanceBudget } from '../utils/performance.js';
import { injectThemeStyle, removeThemeStyle } from '../themes/index.js';
import { injectPrintSafety, removePrintSafety } from '../handlers/print.js';
import * as mediaHandler from '../handlers/media.js';
import * as formsHandler from '../handlers/forms.js';
import * as iframesHandler from '../handlers/iframes.js';
import * as canvasHandler from '../handlers/canvas-webgl.js';
import * as svgHandler from '../handlers/svg.js';
import * as pdfViewer from '../handlers/pdf-viewer.js';
import { injectShadowTheme, removeShadowTheme } from '../handlers/shadow-dom.js';
import {
  injectAdoptedDarkSheet,
  removeAdoptedDarkSheet,
  enableAdoptedStyleSheetsProxy,
  disableAdoptedStyleSheetsProxy,
} from '../handlers/adopted-stylesheets.js';
import { DOMObserver } from '../observers/dom-observer.js';

const HANDLED_ATTR = 'data-dmj-element-level';

let observer = null;
let applied = false;
let activeTheme = null;

/**
 * Styles an individual element at the inline level.
 * @param {Element} element
 * @param {object} theme
 * @param {ErrorBoundary} errorBoundary
 */
function styleElement(element, theme, errorBoundary) {
  errorBoundary.run(() => {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return;
    if (element.hasAttribute(HANDLED_ATTR)) return;

    const classification = classifyElement(element);
    if (shouldSkipElement(element, classification)) return;

    switch (classification) {
      case ELEMENT_TYPES.MEDIA:
        mediaHandler.handle(element, theme);
        break;
      case ELEMENT_TYPES.FORM:
        formsHandler.handle(element, theme);
        break;
      case ELEMENT_TYPES.IFRAME_SAME:
      case ELEMENT_TYPES.IFRAME_CROSS:
        iframesHandler.handle(element, theme, classification);
        break;
      case ELEMENT_TYPES.CANVAS:
        canvasHandler.handle(element);
        break;
      case ELEMENT_TYPES.SVG:
        svgHandler.handle(element, theme);
        break;
      case ELEMENT_TYPES.PDF:
        pdfViewer.handle(element, theme);
        break;
      case ELEMENT_TYPES.SHADOW_OPEN:
        if (element.shadowRoot) {
          injectShadowTheme(element.shadowRoot, theme);
          walkDOM(element.shadowRoot, (child) => styleElement(child, theme, errorBoundary));
        }
        break;
      default: {
        const colors = getComputedColors(element);
        if (colors) {
          if (colors.bg && isLight(colors.bg)) {
            element.style.setProperty('background-color', theme.surface, 'important');
          }
          if (colors.text && isLight(colors.text)) {
            element.style.setProperty('color', theme.text, 'important');
          }
          if (colors.border && isLight(colors.border)) {
            element.style.setProperty('border-color', theme.border, 'important');
          }
        }
        break;
      }
    }

    element.setAttribute(HANDLED_ATTR, 'true');
  });
}

/**
 * Applies the Element-Level engine.
 * @param {object} theme
 */
export function apply(theme) {
  try {
    activeTheme = theme;
    applied = true;

    injectThemeStyle(theme);
    injectPrintSafety();
    formsHandler.applyGlobalFormStyles(theme);
    injectAdoptedDarkSheet(document, theme);
    enableAdoptedStyleSheetsProxy(theme);

    const errorBoundary = new ErrorBoundary('ElementLevel');
    const budget = new PerformanceBudget(PERFORMANCE.INIT_BUDGET_MS);

    // Initial pass over document
    walkDOM(document.documentElement, (el) => {
      styleElement(el, theme, errorBoundary);
    });

    // Observer for new additions
    observer = new DOMObserver((elements) => {
      const obsBoundary = new ErrorBoundary('ElementLevel-Observer');
      const list = Array.isArray(elements) ? elements : [];
      for (const node of list) {
        if (node && node.nodeType === Node.ELEMENT_NODE) {
          styleElement(node, theme, obsBoundary);
          const children = node.querySelectorAll ? node.querySelectorAll('*') : [];
          for (const child of children) {
            styleElement(child, theme, obsBoundary);
          }
        }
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

    removeThemeStyle();
    removePrintSafety();
    removeAdoptedDarkSheet(document);
    disableAdoptedStyleSheetsProxy();

    // Clean up inline styles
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
