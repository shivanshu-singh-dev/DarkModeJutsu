/**
 * @module handlers/pdf-viewer
 * @description Specialized PDF viewer darkening handler for DarkModeJutsu.
 * Recolors Chrome's built-in PDF viewer, embedded PDFs, and web-based canvas PDF viewers (e.g. PDF.js)
 * using a high-contrast balanced shader filter while preserving toolbar controls and print output.
 */

import { THEMES } from '../../shared/constants.js';

export const PDF_STYLE_ID = 'dmj-pdf-dark-mode';
export const PDF_HANDLED_ATTR = 'data-dmj-pdf';

/** Balanced shader filter formula designed for high-contrast legible PDF reading without color distortion. */
export const PDF_SHADER_FILTER = 'invert(0.9) hue-rotate(180deg) contrast(1.15) brightness(0.92)';

/**
 * Checks if a given URL is a PDF resource.
 * @param {string} [url]
 * @returns {boolean}
 */
export function isPDFUrl(url = (typeof location !== 'undefined' ? location.href : '')) {
  try {
    if (!url) return false;
    const base = typeof location !== 'undefined' && location.origin ? location.origin : 'https://localhost';
    const parsed = new URL(url, base);
    const pathname = parsed.pathname.toLowerCase();
    return Boolean(
      pathname.endsWith('.pdf') ||
      pathname.endsWith('.pdf/') ||
      parsed.searchParams.get('file')?.toLowerCase().endsWith('.pdf') ||
      parsed.searchParams.get('pdf')?.toLowerCase().endsWith('.pdf')
    );
  } catch {
    return false;
  }
}

/**
 * Checks if the current document is a PDF document or hosted PDF viewer.
 * @returns {boolean}
 */
export function isPDFDocument() {
  try {
    if (typeof location !== 'undefined' && isPDFUrl(location.href)) return true;
    if (typeof document !== 'undefined') {
      if (document.contentType === 'application/pdf') return true;
      if (document.querySelector('embed[type="application/pdf"], object[type="application/pdf"], pdf-viewer, .pdfViewer')) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Checks if a canvas element belongs to a PDF viewer (such as PDF.js).
 * @param {Element} element
 * @returns {boolean}
 */
export function isPDFCanvas(element) {
  if (!element || !element.tagName || element.tagName.toUpperCase() !== 'CANVAS') {
    return false;
  }

  try {
    if (element.hasAttribute('data-page-number')) return true;
    if (element.classList && (element.classList.contains('pdf-canvas') || element.classList.contains('page-canvas'))) {
      return true;
    }
    if (element.closest && element.closest('.pdfViewer, .page, #viewerContainer, viewer-pdf-toolbar')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Checks if an element is a PDF container, embed, or PDF-specific element.
 * @param {Element} element
 * @returns {boolean}
 */
export function isPDFElement(element) {
  if (!element || !element.tagName) return false;

  try {
    const tag = element.tagName.toUpperCase();
    if (tag === 'EMBED' && (element.type === 'application/pdf' || element.src?.toLowerCase().includes('.pdf'))) {
      return true;
    }
    if (tag === 'OBJECT' && (element.type === 'application/pdf' || element.data?.toLowerCase().includes('.pdf'))) {
      return true;
    }
    if (tag === 'PDF-VIEWER') return true;
    if (isPDFCanvas(element)) return true;
    if (element.classList && element.classList.contains('pdfViewer')) return true;
    if (element.id === 'viewerContainer' || element.id === 'pdfViewer') return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Generates the scoped dark mode CSS rules for PDF viewing.
 * @param {object} theme
 * @returns {string}
 */
export function generatePDFDarkCSS(theme) {
  const bg = theme?.bg || '#121212';
  const surface = theme?.surface || '#1e1e1e';
  const text = theme?.text || '#e0e0e0';
  const border = theme?.border || '#333333';
  const accent = theme?.accent || '#6366f1';

  return `
    /* PDF Viewer Container & Stage */
    html[data-dmj-pdf-doc="true"],
    body[data-dmj-pdf-doc="true"],
    #viewerContainer,
    .pdfViewer,
    #viewer {
      background-color: ${bg} !important;
      color: ${text} !important;
    }

    /* Embedded PDF Plugins & Native Viewer Embed */
    embed[type="application/pdf"],
    object[type="application/pdf"],
    pdf-viewer {
      filter: ${PDF_SHADER_FILTER} !important;
      background-color: ${bg} !important;
    }

    /* Web PDF Pages & Render Canvases (PDF.js, web canvas viewers) */
    .pdfViewer canvas,
    .page canvas,
    canvas[data-page-number],
    canvas.pdf-canvas,
    [data-dmj-pdf="canvas"] {
      filter: ${PDF_SHADER_FILTER} !important;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5) !important;
      border-radius: 2px !important;
    }

    /* Page container framing */
    .page,
    .pdf-page,
    .page-container {
      background-color: ${surface} !important;
      border-color: ${border} !important;
    }

    /* PDF.js Text Selection Layer */
    .textLayer span::selection {
      background: ${accent} !important;
      color: #ffffff !important;
    }

    /* Preserved Toolbar & Navigation Controls (Never Invert!) */
    #toolbar,
    #toolbarContainer,
    #toolbarViewer,
    .toolbar,
    .pdf-toolbar,
    viewer-toolbar,
    viewer-pdf-toolbar,
    #sidebarContainer,
    #thumbnailView,
    #outlineView,
    .findbar,
    .secondaryToolbar {
      filter: none !important;
      background-color: ${surface} !important;
      color: ${text} !important;
      border-color: ${border} !important;
    }

    /* Toolbar buttons, inputs, selects */
    #toolbar button,
    #toolbar input,
    #toolbar select,
    .toolbar button,
    .toolbar input,
    .toolbar select {
      filter: none !important;
      background-color: ${bg} !important;
      color: ${text} !important;
      border: 1px solid ${border} !important;
    }

    /* Print Safety: Automatically strip all PDF filters during printing */
    @media print {
      embed[type="application/pdf"],
      object[type="application/pdf"],
      pdf-viewer,
      .pdfViewer,
      .pdfViewer canvas,
      .page canvas,
      canvas[data-page-number],
      canvas.pdf-canvas,
      [data-dmj-pdf] {
        filter: none !important;
        background: transparent !important;
      }
    }
  `;
}

/**
 * Applies PDF viewer dark mode styling to the document.
 * @param {object} theme
 */
export function apply(theme) {
  try {
    let styleEl = document.getElementById(PDF_STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = PDF_STYLE_ID;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    styleEl.textContent = generatePDFDarkCSS(theme);

    if (isPDFDocument()) {
      document.documentElement.setAttribute('data-dmj-pdf-doc', 'true');
      document.body?.setAttribute('data-dmj-pdf-doc', 'true');
    }
  } catch {
    // swallow
  }
}

/**
 * Removes PDF viewer dark mode styling from the document.
 */
export function remove() {
  try {
    const styleEl = document.getElementById(PDF_STYLE_ID);
    if (styleEl) {
      styleEl.remove();
    }
    document.documentElement.removeAttribute('data-dmj-pdf-doc');
    document.body?.removeAttribute('data-dmj-pdf-doc');
    restore();
  } catch {
    // swallow
  }
}

/**
 * Applies the PDF shader directly to an individual PDF element.
 * @param {Element} element
 * @param {object} [theme]
 */
export function handle(element, theme) {
  try {
    if (!element || element.hasAttribute(PDF_HANDLED_ATTR)) return;

    if (element.tagName === 'CANVAS') {
      element.setAttribute(PDF_HANDLED_ATTR, 'canvas');
      element.style.setProperty('filter', PDF_SHADER_FILTER, 'important');
    } else if (element.tagName === 'EMBED' || element.tagName === 'OBJECT') {
      element.setAttribute(PDF_HANDLED_ATTR, 'embed');
      element.style.setProperty('filter', PDF_SHADER_FILTER, 'important');
    } else {
      element.setAttribute(PDF_HANDLED_ATTR, 'container');
      if (theme) {
        element.style.setProperty('background-color', theme.bg, 'important');
        element.style.setProperty('color', theme.text, 'important');
      }
    }
  } catch {
    // swallow
  }
}

/**
 * Restores individual elements handled by this module.
 * @param {Element} [element]
 */
export function restore(element) {
  try {
    if (element) {
      element.removeAttribute(PDF_HANDLED_ATTR);
      element.style.removeProperty('filter');
      element.style.removeProperty('background-color');
      element.style.removeProperty('color');
      return;
    }
    const handled = document.querySelectorAll(`[${PDF_HANDLED_ATTR}]`);
    for (const el of handled) {
      el.removeAttribute(PDF_HANDLED_ATTR);
      el.style.removeProperty('filter');
      el.style.removeProperty('background-color');
      el.style.removeProperty('color');
    }
  } catch {
    // swallow
  }
}
