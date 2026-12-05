/**
 * @module utils/css-sanitizer
 * @description Parser/tokenizer-based CSS security gateway to prevent CSS injection,
 * XSS, and external network data exfiltration (including url(), image-set(),
 * comment-splitting, and hex-escape obfuscation).
 */

const SAFE_RASTER_DATA_URI = /^data:image\/(?:png|jpe?g|gif|webp|avif)\s*(?:;|,)/i;
const DANGEROUS_AT_RULES = new Set(['import', 'charset', 'namespace']);
const DANGEROUS_PROPERTIES = new Set(['behavior', '-moz-binding']);
const URL_FUNCTIONS = new Set(['url', 'image-set', '-webkit-image-set', 'src']);
const DANGEROUS_PROTOCOLS = /(?:javascript|vbscript)\s*:/i;
const MAX_CSS_NESTING_DEPTH = 32;

/**
 * Removes control characters and decodes CSS backslash escape sequences
 * (e.g. `\6a avascript:` or `\@import`) so obfuscated tokens cannot evade parsing.
 *
 * @param {string} raw
 * @returns {string}
 */
export function normalizeCSSInput(raw) {
  if (!raw || typeof raw !== 'string') return '';

  // Remove control chars (preserve tab \x09, LF \x0A, CR \x0D)
  const cleaned = raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/<\/style/gi, '/* [stripped unsafe tag] */');

  // Decode CSS hex escapes (\1 to 6 hex digits + optional single whitespace),
  // CSS newline continuations (\[newline]), and single-char escapes (\x)
  return cleaned.replace(
    /\\([0-9a-fA-F]{1,6})\s?|\\(?:\r?\n|\r|\f)|\\([^\r\n\f0-9a-fA-F])/g,
    (_m, hex, ch) => {
      if (hex) {
        const code = parseInt(hex, 16);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
        return String.fromCodePoint(code);
      }
      return ch || '';
    }
  );
}

/**
 * Strips CSS comments (`/* ... *\/`) while preserving string literals (`"..."`, `'...'`).
 *
 * @param {string} css
 * @returns {string}
 */
function stripCommentsPreservingStrings(css) {
  let out = '';
  let i = 0;
  const len = css.length;

  while (i < len) {
    const ch = css[i];

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      out += ch;
      i++;
      while (i < len) {
        out += css[i];
        if (css[i] === '\\' && i + 1 < len) {
          i++;
          out += css[i];
        } else if (css[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Comment
    if (ch === '/' && css[i + 1] === '*') {
      i += 2;
      while (i < len && !(css[i] === '*' && css[i + 1] === '/')) {
        i++;
      }
      i += 2;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Reads a balanced parenthesized argument list starting right after `(`.
 * Returns `{ content, endIndex }` where `endIndex` is right after the matching `)`.
 *
 * @param {string} css
 * @param {number} startAfterOpenParen
 * @returns {{ content: string, endIndex: number }}
 */
function readBalancedParens(css, startAfterOpenParen) {
  let depth = 1;
  let i = startAfterOpenParen;
  const len = css.length;

  while (i < len && depth > 0) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < len) {
        if (css[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (css[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    i++;
  }

  const content = depth === 0
    ? css.slice(startAfterOpenParen, i - 1)
    : css.slice(startAfterOpenParen, i);

  return { content, endIndex: i };
}

/**
 * Checks whether a CSS URL string is strictly a safe inline raster image data URI.
 * Rejects all remote URLs, protocol-relative URLs, scriptable data URIs (SVG/HTML),
 * and pseudo-protocols.
 *
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function isAllowedCssUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!trimmed) return false;
  if (DANGEROUS_PROTOCOLS.test(trimmed)) return false;
  return SAFE_RASTER_DATA_URI.test(trimmed);
}

/**
 * Inspects the argument list inside `image-set(...)` or `-webkit-image-set(...)`
 * and validates every `url(...)` call and every bare quoted string URL.
 *
 * @param {string} innerArgs
 * @returns {boolean} True if all image candidates are safe; false if any is unsafe.
 */
function validateImageSetArgs(innerArgs) {
  let i = 0;
  const len = innerArgs.length;

  while (i < len) {
    const ch = innerArgs[i];

    // Bare quoted string URL candidate: e.g. image-set("https://evil.example/x" 1x)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = '';
      i++;
      while (i < len) {
        if (innerArgs[i] === '\\' && i + 1 < len) {
          str += innerArgs[i + 1];
          i += 2;
          continue;
        }
        if (innerArgs[i] === quote) {
          i++;
          break;
        }
        str += innerArgs[i];
        i++;
      }
      if (!isAllowedCssUrl(str)) return false;
      continue;
    }

    // Nested url(...) inside image-set(...)
    const rest = innerArgs.slice(i);
    const urlMatch = rest.match(/^url\s*\(/i);
    if (urlMatch) {
      const { content, endIndex } = readBalancedParens(innerArgs, i + urlMatch[0].length);
      if (!isAllowedCssUrl(content)) return false;
      i = endIndex;
      continue;
    }

    i++;
  }

  return true;
}

/**
 * Walks normalized, comment-free CSS and either validates safety or strips unsafe constructs.
 *
 * @param {string} normalizedCss
 * @returns {{ safe: boolean, sanitized: string }}
 */
function parseAndFilterCSS(normalizedCss, depth = 0) {
  if (depth > MAX_CSS_NESTING_DEPTH) {
    return { safe: false, sanitized: '/* [stripped unsafe rule] */' };
  }

  let safe = true;
  let out = '';
  let i = 0;
  const len = normalizedCss.length;

  while (i < len) {
    const ch = normalizedCss[i];

    // Preserve string literals and inspect for dangerous pseudo-protocols
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let lit = ch;
      i++;
      while (i < len) {
        lit += normalizedCss[i];
        if (normalizedCss[i] === '\\' && i + 1 < len) {
          i++;
          lit += normalizedCss[i];
        } else if (normalizedCss[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      if (DANGEROUS_PROTOCOLS.test(lit)) {
        safe = false;
        out += '""';
      } else {
        out += lit;
      }
      continue;
    }

    // At-rules (@import, @charset, @namespace)
    if (ch === '@') {
      const atMatch = normalizedCss.slice(i + 1).match(/^([a-zA-Z_-][a-zA-Z0-9_-]*)/);
      const atName = atMatch ? atMatch[1].toLowerCase() : '';
      if (DANGEROUS_AT_RULES.has(atName)) {
        safe = false;
        // Skip until semicolon or newline/end
        while (i < len && normalizedCss[i] !== ';' && normalizedCss[i] !== '}') {
          i++;
        }
        if (normalizedCss[i] === ';') i++;
        out += '/* [stripped unsafe rule] */';
        continue;
      }
      out += ch;
      i++;
      continue;
    }

    // Identifier / function / property checks
    if (/[a-zA-Z_-]/.test(ch)) {
      const identMatch = normalizedCss.slice(i).match(/^([a-zA-Z_-][a-zA-Z0-9_-]*)/);
      if (identMatch) {
        const ident = identMatch[1];
        const lowerIdent = ident.toLowerCase();
        const afterIdentIdx = i + ident.length;

        // Check for function invocation: `name(`
        const wsAfter = normalizedCss.slice(afterIdentIdx).match(/^\s*\(/);
        if (wsAfter) {
          const openParenEnd = afterIdentIdx + wsAfter[0].length;
          const { content, endIndex } = readBalancedParens(normalizedCss, openParenEnd);

          if (lowerIdent === 'expression') {
            safe = false;
            out += '/* [stripped unsafe rule] */';
            i = endIndex;
            continue;
          }

          if (URL_FUNCTIONS.has(lowerIdent)) {
            const isUrlSafe = lowerIdent === 'url' || lowerIdent === 'src'
              ? isAllowedCssUrl(content)
              : validateImageSetArgs(content);

            if (!isUrlSafe) {
              safe = false;
              out += '/* [stripped unsafe rule] */';
              i = endIndex;
              continue;
            }
          }

          // Recursively validate and sanitize nested functions (e.g. var(--x, url(...)), cross-fade(...), calc(...))
          const inner = parseAndFilterCSS(content, depth + 1);
          if (!inner.safe) {
            safe = false;
            out += '/* [stripped unsafe rule] */';
            i = endIndex;
            continue;
          }

          out += normalizedCss.slice(i, openParenEnd) + inner.sanitized + (endIndex <= len && normalizedCss[endIndex - 1] === ')' ? ')' : '');
          i = endIndex;
          continue;
        }

        // Check for dangerous legacy properties (`behavior: ...;`, `-moz-binding: ...;`)
        if (DANGEROUS_PROPERTIES.has(lowerIdent)) {
          const colonMatch = normalizedCss.slice(afterIdentIdx).match(/^\s*:/);
          if (colonMatch) {
            safe = false;
            while (i < len && normalizedCss[i] !== ';' && normalizedCss[i] !== '}') {
              i++;
            }
            if (normalizedCss[i] === ';') i++;
            out += '/* [stripped unsafe rule] */';
            continue;
          }
        }

        // Check for unquoted `javascript:` / `vbscript:`
        if ((lowerIdent === 'javascript' || lowerIdent === 'vbscript') && /^\s*:/.test(normalizedCss.slice(afterIdentIdx))) {
          safe = false;
          while (i < len && normalizedCss[i] !== ';' && normalizedCss[i] !== '}') {
            i++;
          }
          out += '/* [stripped unsafe rule] */';
          continue;
        }

        out += ident;
        i = afterIdentIdx;
        continue;
      }
    }

    out += ch;
    i++;
  }

  return { safe, sanitized: out.trim() };
}

/**
 * Sanitizes a CSS text string using escape normalization, comment stripping,
 * and token-level inspection.
 *
 * @param {string} cssText - Raw CSS text to sanitize.
 * @returns {string} Clean, safe CSS string.
 */
export function sanitizeCSS(cssText) {
  if (!cssText || typeof cssText !== 'string') return '';
  const decoded = normalizeCSSInput(cssText);
  const noComments = stripCommentsPreservingStrings(decoded);
  return parseAndFilterCSS(noComments).sanitized;
}

/**
 * Validates whether a CSS string contains any dangerous or network-capable constructs.
 * Stateless and deterministic across repeated calls.
 *
 * @param {string} cssText
 * @returns {boolean} True if safe, false if dangerous patterns or external URLs are detected.
 */
export function isSafeCSS(cssText) {
  if (!cssText || typeof cssText !== 'string') return true;
  const decoded = normalizeCSSInput(cssText);
  const noComments = stripCommentsPreservingStrings(decoded);
  return parseAndFilterCSS(noComments).safe;
}
