/**
 * @module color
 * @description Color math utilities for DarkModeJutsu.
 * Provides parsing, conversion, luminance, contrast, and dark-mode remapping.
 */

/** @type {CanvasRenderingContext2D|null} */
let _ctx = null;

/**
 * Returns a shared 1×1 canvas 2d context used for resolving named CSS colors.
 * @returns {CanvasRenderingContext2D}
 */
function getCanvasCtx() {
  if (!_ctx) {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    _ctx = c.getContext('2d');
  }
  return _ctx;
}

/** Default RGBA returned on invalid input. */
const DEFAULT_RGBA = { r: 0, g: 0, b: 0, a: 1 };

/**
 * Parses any CSS color string into an `{r, g, b, a}` object.
 * Supports hex (#RGB, #RRGGBB, #RRGGBBAA), rgb(), rgba(), hsl(), hsla(),
 * and named colors (resolved via a hidden canvas context).
 *
 * @param {string|null|undefined} cssColorString - The CSS color to parse.
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
export function parseColor(cssColorString) {
  try {
    if (!cssColorString || typeof cssColorString !== 'string') return { ...DEFAULT_RGBA };

    const s = cssColorString.trim().toLowerCase();
    if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    if (s === 'currentcolor' || s === 'inherit' || s === 'initial' || s === 'unset') {
      return { ...DEFAULT_RGBA };
    }

    // Hex
    if (s.startsWith('#')) return parseHex(s);

    // rgb / rgba
    const rgbMatch = s.match(/^rgba?\(\s*([^)]+)\)$/);
    if (rgbMatch) return parseRgbArgs(rgbMatch[1]);

    // hsl / hsla
    const hslMatch = s.match(/^hsla?\(\s*([^)]+)\)$/);
    if (hslMatch) return parseHslArgs(hslMatch[1]);

    // Named color — resolve via canvas
    return resolveNamedColor(s);
  } catch {
    return { ...DEFAULT_RGBA };
  }
}

/**
 * @param {string} hex
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
function parseHex(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (h.length === 4) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];

  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;

  if ([r, g, b].some(Number.isNaN)) return { ...DEFAULT_RGBA };
  return { r, g, b, a: Number.isNaN(a) ? 1 : Math.round(a * 100) / 100 };
}

/**
 * @param {string} args - e.g. "255, 128, 0" or "255 128 0 / 0.5"
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
function parseRgbArgs(args) {
  // Modern space-separated syntax: rgb(255 128 0 / 0.5)
  const slashParts = args.split('/');
  const alpha = slashParts.length > 1 ? parseFloat(slashParts[1].trim()) : undefined;

  const values = slashParts[0]
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((v) => (v.endsWith('%') ? (parseFloat(v) / 100) * 255 : parseFloat(v)));

  const [r = 0, g = 0, b = 0, aFromArgs] = values;
  const a = alpha !== undefined ? alpha : aFromArgs !== undefined ? aFromArgs : 1;

  return {
    r: clamp(Math.round(r), 0, 255),
    g: clamp(Math.round(g), 0, 255),
    b: clamp(Math.round(b), 0, 255),
    a: clamp(a, 0, 1),
  };
}

/**
 * @param {string} args - e.g. "210, 50%, 60%" or "210 50% 60% / 0.5"
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
function parseHslArgs(args) {
  const slashParts = args.split('/');
  const alpha = slashParts.length > 1 ? parseFloat(slashParts[1].trim()) : undefined;

  const tokens = slashParts[0].split(/[\s,]+/).filter(Boolean);
  const h = parseFloat(tokens[0]) || 0;
  const s = parseFloat(tokens[1]) || 0;
  const l = parseFloat(tokens[2]) || 0;

  const { r, g, b } = hslToRgb(h, s, l);
  const aFromArgs = tokens[3] !== undefined ? parseFloat(tokens[3]) : undefined;
  const a = alpha !== undefined ? alpha : aFromArgs !== undefined ? aFromArgs : 1;

  return { r, g, b, a: clamp(a, 0, 1) };
}

/**
 * Resolves a named CSS color via a hidden 1×1 canvas.
 * @param {string} name
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
function resolveNamedColor(name) {
  try {
    const ctx = getCanvasCtx();
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = name;
    // If fillStyle didn't change, the name was invalid
    if (ctx.fillStyle === '#000000' && name !== 'black') {
      // Double-check: try with a different base
      ctx.fillStyle = '#fff';
      ctx.fillStyle = name;
      if (ctx.fillStyle === '#ffffff' && name !== 'white') {
        return { ...DEFAULT_RGBA };
      }
    }
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return { r, g, b, a: Math.round((a / 255) * 100) / 100 };
  } catch {
    return { ...DEFAULT_RGBA };
  }
}

/**
 * Converts RGB (0-255) to HSL (h: 0-360, s: 0-100, l: 0-100).
 *
 * @param {number} r - Red channel (0-255).
 * @param {number} g - Green channel (0-255).
 * @param {number} b - Blue channel (0-255).
 * @returns {{ h: number, s: number, l: number }}
 */
export function rgbToHsl(r, g, b) {
  try {
    r = clamp(r ?? 0, 0, 255) / 255;
    g = clamp(g ?? 0, 0, 255) / 255;
    b = clamp(b ?? 0, 0, 255) / 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;

    if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };

    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

    let h = 0;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;

    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      l: Math.round(l * 100),
    };
  } catch {
    return { h: 0, s: 0, l: 0 };
  }
}

/**
 * Converts HSL (h: 0-360, s: 0-100, l: 0-100) to RGB (all 0-255).
 *
 * @param {number} h - Hue (0-360).
 * @param {number} s - Saturation (0-100).
 * @param {number} l - Lightness (0-100).
 * @returns {{ r: number, g: number, b: number }}
 */
export function hslToRgb(h, s, l) {
  try {
    h = ((h ?? 0) % 360 + 360) % 360;
    s = clamp(s ?? 0, 0, 100) / 100;
    l = clamp(l ?? 0, 0, 100) / 100;

    if (s === 0) {
      const v = Math.round(l * 255);
      return { r: v, g: v, b: v };
    }

    const hueToRgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hNorm = h / 360;

    return {
      r: Math.round(hueToRgb(p, q, hNorm + 1 / 3) * 255),
      g: Math.round(hueToRgb(p, q, hNorm) * 255),
      b: Math.round(hueToRgb(p, q, hNorm - 1 / 3) * 255),
    };
  } catch {
    return { r: 0, g: 0, b: 0 };
  }
}

/**
 * Computes relative luminance per WCAG 2.0.
 *
 * @param {number} r - Red channel (0-255).
 * @param {number} g - Green channel (0-255).
 * @param {number} b - Blue channel (0-255).
 * @returns {number} Relative luminance (0-1).
 */
export function getLuminance(r, g, b) {
  try {
    const linearize = (c) => {
      c = clamp(c ?? 0, 0, 255) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
  } catch {
    return 0;
  }
}

/**
 * Computes the contrast ratio between two luminance values (1-21).
 *
 * @param {number} lum1 - First luminance value (0-1).
 * @param {number} lum2 - Second luminance value (0-1).
 * @returns {number} Contrast ratio (1-21).
 */
export function getContrastRatio(lum1, lum2) {
  try {
    const l1 = Math.max(lum1 ?? 0, lum2 ?? 0);
    const l2 = Math.min(lum1 ?? 0, lum2 ?? 0);
    return (l1 + 0.05) / (l2 + 0.05);
  } catch {
    return 1;
  }
}

/**
 * Returns `true` if the given CSS color is dark (luminance < 0.2).
 *
 * @param {string|null|undefined} cssColor
 * @returns {boolean}
 */
export function isDark(cssColor) {
  try {
    const { r, g, b } = parseColor(cssColor);
    return getLuminance(r, g, b) < 0.2;
  } catch {
    return false;
  }
}

/**
 * Returns `true` if the given CSS color is light (luminance > 0.5).
 *
 * @param {string|null|undefined} cssColor
 * @returns {boolean}
 */
export function isLight(cssColor) {
  try {
    const { r, g, b } = parseColor(cssColor);
    return getLuminance(r, g, b) > 0.5;
  } catch {
    return false;
  }
}

/**
 * Returns `true` if the given CSS color is completely transparent (alpha === 0).
 * Fast-paths common browser computed values without regex parsing.
 *
 * @param {string|null|undefined} cssColor
 * @returns {boolean}
 */
export function isTransparent(cssColor) {
  try {
    if (!cssColor || typeof cssColor !== 'string') return true;
    const s = cssColor.trim().toLowerCase();
    if (!s || s === 'transparent' || s === 'rgba(0, 0, 0, 0)' || s === 'rgba(0,0,0,0)') {
      return true;
    }
    return parseColor(s).a === 0;
  } catch {
    return true;
  }
}

/**
 * Darkens a CSS color by reducing its lightness.
 *
 * @param {string|null|undefined} cssColor - Source CSS color string.
 * @param {number} amount - Amount to reduce lightness (0-100).
 * @returns {string} Resulting CSS color string.
 */
export function darkenColor(cssColor, amount) {
  try {
    const { r, g, b, a } = parseColor(cssColor);
    const hsl = rgbToHsl(r, g, b);
    hsl.l = clamp(hsl.l - (amount ?? 0), 0, 100);
    const rgb = hslToRgb(hsl.h, hsl.s, hsl.l);
    return formatRgba(rgb.r, rgb.g, rgb.b, a);
  } catch {
    return 'rgb(0, 0, 0)';
  }
}

/**
 * Lightens a CSS color by increasing its lightness.
 *
 * @param {string|null|undefined} cssColor - Source CSS color string.
 * @param {number} amount - Amount to increase lightness (0-100).
 * @returns {string} Resulting CSS color string.
 */
export function lightenColor(cssColor, amount) {
  try {
    const { r, g, b, a } = parseColor(cssColor);
    const hsl = rgbToHsl(r, g, b);
    hsl.l = clamp(hsl.l + (amount ?? 0), 0, 100);
    const rgb = hslToRgb(hsl.h, hsl.s, hsl.l);
    return formatRgba(rgb.r, rgb.g, rgb.b, a);
  } catch {
    return 'rgb(255, 255, 255)';
  }
}

/**
 * Inverts a CSS color.
 *
 * @param {string|null|undefined} cssColor - Source CSS color string.
 * @returns {string} Inverted CSS color string.
 */
export function invertColor(cssColor) {
  try {
    const { r, g, b, a } = parseColor(cssColor);
    return formatRgba(255 - r, 255 - g, 255 - b, a);
  } catch {
    return 'rgb(255, 255, 255)';
  }
}

/**
 * Remaps a color for dark mode based on a theme object.
 *
 * Strategy:
 *  - Light background-like colors → theme.bg or theme.surface
 *  - Dark text-like colors → theme.text
 *  - Everything else → preserve hue, adjust lightness to dark range
 *
 * @param {string|null|undefined} cssColor - Source CSS color string.
 * @param {{ bg: string, surface: string, text: string, accent: string }} theme
 * @returns {string} Remapped CSS color string.
 */
export function remapToDark(cssColor, theme) {
  try {
    if (!cssColor || !theme) return cssColor ?? 'rgb(0, 0, 0)';

    const { r, g, b, a } = parseColor(cssColor);
    const lum = getLuminance(r, g, b);
    const hsl = rgbToHsl(r, g, b);

    // Very light, low-saturation → background
    if (lum > 0.85 && hsl.s < 15) {
      return theme.bg;
    }

    // Light, low-saturation → surface
    if (lum > 0.6 && hsl.s < 20) {
      return theme.surface;
    }

    // Very dark, low-saturation → text
    if (lum < 0.1 && hsl.s < 15) {
      return theme.text;
    }

    // Chromatic color: preserve hue, invert lightness range, keep some saturation
    const newL = clamp(100 - hsl.l, 15, 85);
    const newS = Math.min(hsl.s, 80);
    const rgb = hslToRgb(hsl.h, newS, newL);
    return formatRgba(rgb.r, rgb.g, rgb.b, a);
  } catch {
    return cssColor ?? 'rgb(0, 0, 0)';
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * @param {number} v
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

/**
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {number} a
 * @returns {string}
 */
function formatRgba(r, g, b, a) {
  if (a !== undefined && a < 1) {
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return `rgb(${r}, ${g}, ${b})`;
}
