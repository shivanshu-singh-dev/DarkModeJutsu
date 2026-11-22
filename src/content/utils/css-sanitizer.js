/**
 * @module utils/css-sanitizer
 * @description Sanitizes CSS rules to prevent malicious injection, XSS, and data exfiltration.
 * Strips dangerous constructs like @import, javascript: URLs, expression(), and external tracking behaviors.
 */

/**
 * Patterns of potentially malicious or unsafe CSS constructs.
 */
const UNSAFE_PATTERNS = [
  /@import\s+[^;]+;?/gi,                           // External stylesheet import
  /expression\s*\([^)]*\)/gi,                       // Legacy CSS expressions
  /javascript\s*:/gi,                               // JavaScript pseudo-protocol
  /vbscript\s*:/gi,                                 // VBScript pseudo-protocol
  /-moz-binding\s*:[^;]+;?/gi,                      // Mozilla XML binding
  /behavior\s*:[^;]+;?/gi,                          // IE behaviors / HTC
  /url\s*\(\s*['"]?(?!data:image\/)(https?:|\/\/)[^)'"]+['"]?\s*\)/gi // External url() calls (tracking pixels)
];

/**
 * Sanitizes a CSS text string.
 *
 * @param {string} cssText - Raw CSS text to sanitize.
 * @returns {string} Clean, safe CSS string.
 */
export function sanitizeCSS(cssText) {
  if (!cssText || typeof cssText !== 'string') return '';

  let sanitized = cssText;

  for (const pattern of UNSAFE_PATTERNS) {
    sanitized = sanitized.replace(pattern, '/* [stripped unsafe rule] */');
  }

  // Remove potential null bytes or non-printable control characters (except newline/tab)
  sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  return sanitized.trim();
}

/**
 * Validates whether a CSS string contains any dangerous constructs.
 *
 * @param {string} cssText
 * @returns {boolean} True if safe, false if dangerous patterns are detected.
 */
export function isSafeCSS(cssText) {
  if (!cssText || typeof cssText !== 'string') return true;

  for (const pattern of UNSAFE_PATTERNS) {
    if (pattern.test(cssText)) {
      return false;
    }
  }

  return true;
}
