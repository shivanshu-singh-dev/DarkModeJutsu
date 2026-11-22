/**
 * @module handlers/svg
 * @description Handles SVG elements, distinguishing between UI icons and illustrations.
 * UI icons are recolored to match text/accent colors, while illustrations are preserved or dimmed.
 */

const HANDLED_ATTR = 'data-dmj-svg';

/**
 * Checks if an SVG element is an icon (small size, typically < 64px).
 * @param {SVGElement} svg
 * @returns {boolean}
 */
export function isIcon(svg) {
  try {
    const rect = svg.getBoundingClientRect();
    const width = rect.width || parseFloat(svg.getAttribute('width')) || 0;
    const height = rect.height || parseFloat(svg.getAttribute('height')) || 0;

    // Small dimensions or icon-like classes indicate an icon
    if ((width > 0 && width <= 64) && (height > 0 && height <= 64)) return true;

    const classNames = (svg.getAttribute('class') || '').toLowerCase();
    if (classNames.includes('icon') || classNames.includes('fa-') || classNames.includes('feather')) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Handles dark mode styling for SVG elements.
 * @param {SVGElement} svg
 * @param {object} theme
 */
export function handle(svg, theme) {
  try {
    if (!svg || svg.hasAttribute(HANDLED_ATTR)) return;

    if (isIcon(svg)) {
      // For icons, ensure stroke and fill contrast well
      const computedFill = window.getComputedStyle(svg).fill;
      const computedStroke = window.getComputedStyle(svg).stroke;

      if (computedFill !== 'none') {
        svg.style.setProperty('fill', 'currentColor', 'important');
      }
      if (computedStroke !== 'none') {
        svg.style.setProperty('stroke', 'currentColor', 'important');
      }
      svg.setAttribute(HANDLED_ATTR, 'icon');
    } else {
      // For illustrations, mark as preserved
      svg.setAttribute(HANDLED_ATTR, 'illustration');
    }
  } catch {
    // never throw
  }
}

/**
 * Restores original SVG styling.
 * @param {SVGElement} [svg]
 */
export function restore(svg) {
  try {
    if (svg) {
      svg.style.removeProperty('fill');
      svg.style.removeProperty('stroke');
      svg.removeAttribute(HANDLED_ATTR);
      return;
    }

    const handled = document.querySelectorAll(`[${HANDLED_ATTR}]`);
    for (const el of handled) {
      el.style.removeProperty('fill');
      el.style.removeProperty('stroke');
      el.removeAttribute(HANDLED_ATTR);
    }
  } catch {
    // never throw
  }
}
