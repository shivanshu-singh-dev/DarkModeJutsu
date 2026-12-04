/**
 * @module utils/css-sanitizer
 * @description Hardened CSS security gateway to prevent CSS injection, XSS, and data exfiltration.
 * Strips comments, null bytes, CSS escape obfuscation, @import, scriptable URLs,
 * legacy script expressions, and external network tracking URLs.
 */

const UNSAFE_PATTERNS = [
  /@import\b[^;]*(;|$)/gi,                                        // External stylesheet import
  /@charset\b[^;]*(;|$)/gi,                                       // Charset smuggling
  /expression\s*\([^)]*\)/gi,                                     // Legacy CSS expressions
  /javascript\s*:/gi,                                             // JavaScript pseudo-protocol
  /vbscript\s*:/gi,                                               // VBScript pseudo-protocol
  /-moz-binding\s*:[^;]+;?/gi,                                    // Mozilla XML binding
  /behavior\s*:[^;]+;?/gi,                                        // IE behaviors / HTC
  /url\s*\(\s*['"]?\s*(?!data:image\/(?:png|jpe?g|gif|webp|avif)[;,])[^)'"]+['"]?\s*\)/gi // External/non-raster url()
];

// Detects backslash hex escapes commonly used to evade keyword filters (e.g. \6a avascript)
const CSS_ESCAPE_IN_DANGEROUS_CONTEXT = /\\[0-9a-fA-F]{1,6}\s?/g;

/**
 * Strips CSS comments and control characters prior to pattern inspection so
 * split tokens like `exp/* *\/ression()` cannot evade detection.
 *
 * @param {string} raw
 * @returns {string}
 */
function preprocessCSS(raw) {
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Sanitizes a CSS text string.
 *
 * @param {string} cssText - Raw CSS text to sanitize.
 * @returns {string} Clean, safe CSS string.
 */
export function sanitizeCSS(cssText) {
  if (!cssText || typeof cssText !== 'string') return '';

  let sanitized = preprocessCSS(cssText);

  // Neutralize CSS hex escape sequences that could decode to @import / javascript: / expression
  sanitized = sanitized.replace(CSS_ESCAPE_IN_DANGEROUS_CONTEXT, '');

  for (const pattern of UNSAFE_PATTERNS) {
    pattern.lastIndex = 0;
    sanitized = sanitized.replace(pattern, '/* [stripped unsafe rule] */');
  }

  return sanitized.trim();
}

/**
 * Validates whether a CSS string contains any dangerous constructs.
 * Stateless across repeated calls (always resets regex state).
 *
 * @param {string} cssText
 * @returns {boolean} True if safe, false if dangerous patterns are detected.
 */
export function isSafeCSS(cssText) {
  if (!cssText || typeof cssText !== 'string') return true;

  const normalized = preprocessCSS(cssText);

  CSS_ESCAPE_IN_DANGEROUS_CONTEXT.lastIndex = 0;
  if (CSS_ESCAPE_IN_DANGEROUS_CONTEXT.test(normalized)) {
    CSS_ESCAPE_IN_DANGEROUS_CONTEXT.lastIndex = 0;
    return false;
  }

  for (const pattern of UNSAFE_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(normalized)) {
      pattern.lastIndex = 0;
      return false;
    }
  }

  return true;
}
