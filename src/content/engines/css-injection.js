/**
 * @fileoverview CSS Injection Engine for DarkModeJutsu (Engine 3).
 * Injects curated per-site dark mode rules when available, or a high-specificity
 * structural dark stylesheet that recolors the page.
 */

import { injectThemeStyle, removeThemeStyle } from '../themes/index.js';
import { injectPrintSafety, removePrintSafety } from '../handlers/print.js';
import { getSiteFixCSS } from '../handlers/site-fixes.js';
import { sanitizeCSS } from '../utils/css-sanitizer.js';
import { injectAdoptedDarkSheet, removeAdoptedDarkSheet } from '../handlers/adopted-stylesheets.js';
import * as formsHandler from '../handlers/forms.js';
import * as mediaHandler from '../handlers/media.js';

const INJECTION_STYLE_ID = 'dmj-css-injection-engine';

/**
 * Generates a comprehensive fallback dark stylesheet for un-curated sites.
 * @param {object} theme
 * @returns {string}
 */
function generateGenericDarkCSS(theme) {
  return `
    html, body {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    header, nav, footer, aside, main, article, section,
    .header, .footer, .sidebar, .navbar, .menu,
    .card, .panel, .modal, .dropdown-menu, .box {
      background-color: var(--dmj-surface) !important;
      color: var(--dmj-text) !important;
      border-color: var(--dmj-border) !important;
    }
    h1, h2, h3, h4, h5, h6 {
      color: var(--dmj-text) !important;
    }
    p, span, li, dt, dd {
      color: var(--dmj-text) !important;
    }
    a {
      color: var(--dmj-accent) !important;
    }
    table, thead, tbody, tfoot, tr, th, td {
      background-color: var(--dmj-surface) !important;
      color: var(--dmj-text) !important;
      border-color: var(--dmj-border) !important;
    }
    pre, code, kbd, samp {
      background-color: #121212 !important;
      color: #e0e0e0 !important;
      border-color: var(--dmj-border) !important;
    }
    hr {
      border-color: var(--dmj-border) !important;
    }
    /* Reverse media */
    img, video, canvas, iframe,
    .gm-style, .mapboxgl-map, .leaflet-container {
      /* Keep original rendering */
    }
  `;
}

/**
 * Applies the CSS Injection engine to the page.
 * @param {object} theme - Active theme.
 * @param {object} [options] - Optional engine options (e.g. remoteFixes cache).
 */
export function apply(theme, options = {}) {
  try {
    injectThemeStyle(theme);
    injectPrintSafety();
    formsHandler.applyGlobalFormStyles(theme);
    injectAdoptedDarkSheet(document, theme);

    const pageTarget = typeof location !== 'undefined' && location.href ? location.href : location.hostname;
    const curatedCSS = options.remoteFixCss || getSiteFixCSS(pageTarget, options.remoteFixes);
    const rawCss = curatedCSS ? curatedCSS : generateGenericDarkCSS(theme);
    const cssToInject = sanitizeCSS(rawCss);

    let styleEl = document.getElementById(INJECTION_STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = INJECTION_STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = cssToInject;
    document.documentElement.style.colorScheme = 'dark';
  } catch (err) {
    console.error('[DarkModeJutsu] CSS Injection engine apply failed:', err);
  }
}

/**
 * Removes the CSS Injection engine from the page.
 */
export function remove() {
  try {
    const styleEl = document.getElementById(INJECTION_STYLE_ID);
    if (styleEl) {
      styleEl.remove();
    }
    removeThemeStyle();
    removeAdoptedDarkSheet(document);
    formsHandler.restore();
    removePrintSafety();
    document.documentElement.style.colorScheme = '';
  } catch (err) {
    console.error('[DarkModeJutsu] CSS Injection engine remove failed:', err);
  }
}

/**
 * Checks whether the CSS Injection engine is active.
 * @returns {boolean}
 */
export function isApplied() {
  return !!document.getElementById(INJECTION_STYLE_ID);
}
