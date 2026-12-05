/**
 * @module shared/settings-schema
 * @description Strict schema validation, sanitization, and domain filtering helpers
 * for DarkModeJutsu configuration import/export and site rule search.
 */

import { ENGINES, THEMES, DEFAULTS, READER_FONTS } from './constants.js';
import { sanitizeCSS } from '../content/utils/css-sanitizer.js';
import { normalizeShortcutString } from './shortcuts.js';

const VALID_ENGINES = new Set(Object.values(ENGINES));
const VALID_THEMES = new Set(Object.values(THEMES));
const VALID_FONTS = new Set(Object.keys(READER_FONTS));
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|rgba?\([^)]{3,40}\))$/i;
const HOSTNAME_PATTERN = /^[a-z0-9][a-z0-9.-]{0,251}[a-z0-9]$/i;

function isPlainObject(val) {
  return !!val && typeof val === 'object' && !Array.isArray(val);
}

function clampNumber(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(Math.round(num), min), max);
}

/**
 * Validates whether a hostname string is structurally safe.
 * @param {string} host
 * @returns {boolean}
 */
export function isValidHostname(host) {
  if (typeof host !== 'string') return false;
  const normalized = host.trim().toLowerCase();
  if (!normalized || normalized.length > 253) return false;
  if (FORBIDDEN_KEYS.has(normalized)) return false;
  return HOSTNAME_PATTERN.test(normalized) || normalized === 'localhost';
}

/**
 * Validates exact hostnames (`example.com`), leading-wildcard domain patterns
 * (`*.example.com`, `*.abc.net.au`), and optional URL path suffixes
 * (`bbc.com/news`, `apple.com/shop/*`).
 *
 * @param {string} pattern
 * @returns {boolean}
 */
export function isValidDomainPattern(pattern) {
  if (typeof pattern !== 'string') return false;
  const normalized = pattern.trim().toLowerCase();
  if (!normalized || normalized.length > 512) return false;
  if (FORBIDDEN_KEYS.has(normalized)) return false;

  const slashIdx = normalized.indexOf('/');
  const hostPart = slashIdx === -1 ? normalized : normalized.slice(0, slashIdx);
  const pathPart = slashIdx === -1 ? '' : normalized.slice(slashIdx + 1);

  if (pathPart && (/[\s<>"'`\\]/.test(pathPart) || pathPart.includes('..'))) {
    return false;
  }

  if (hostPart.startsWith('*.')) {
    const rest = hostPart.slice(2);
    return rest.includes('.') && HOSTNAME_PATTERN.test(rest);
  }
  return hostPart.includes('.') && HOSTNAME_PATTERN.test(hostPart);
}

/**
 * Extracts normalized lowercase hostname and pathname from a full URL, `host/path`, or bare hostname.
 * @param {string} urlOrHost
 * @returns {{ hostname: string, pathname: string, hasPath: boolean }}
 */
export function extractHostAndPath(urlOrHost) {
  if (typeof urlOrHost !== 'string' || !urlOrHost.trim()) {
    return { hostname: '', pathname: '', hasPath: false };
  }
  const trimmed = urlOrHost.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      return {
        hostname: u.hostname.replace(/^www\./, '').toLowerCase(),
        pathname: u.pathname || '/',
        hasPath: true
      };
    } catch {
      return { hostname: '', pathname: '', hasPath: false };
    }
  }

  const slashIdx = trimmed.indexOf('/');
  if (slashIdx !== -1) {
    return {
      hostname: trimmed.slice(0, slashIdx).replace(/^www\./, '').toLowerCase(),
      pathname: '/' + trimmed.slice(slashIdx + 1),
      hasPath: true
    };
  }

  return {
    hostname: trimmed.replace(/^www\./, '').toLowerCase(),
    pathname: '',
    hasPath: false
  };
}

/**
 * Matches a concrete page URL or hostname against an exact domain, `*.domain` wildcard,
 * or domain+path pattern (`bbc.com/news`, `apple.com/shop/*`).
 *
 * @param {string} urlOrHostname
 * @param {string} pattern
 * @returns {boolean}
 */
export function matchesDomainPattern(urlOrHostname, pattern) {
  if (!urlOrHostname || !pattern) return false;
  const { hostname, pathname, hasPath } = extractHostAndPath(urlOrHostname);
  if (!hostname) return false;

  const cleanPattern = pattern.trim().toLowerCase().replace(/^www\./, '');
  const slashIdx = cleanPattern.indexOf('/');
  const patternHost = slashIdx === -1 ? cleanPattern : cleanPattern.slice(0, slashIdx);
  const patternPath = slashIdx === -1 ? '' : cleanPattern.slice(slashIdx + 1);

  if (!patternHost) return false;

  let hostMatched = false;
  if (patternHost.startsWith('*.')) {
    const base = patternHost.slice(2);
    hostMatched = hostname === base || hostname.endsWith('.' + base);
  } else {
    hostMatched = hostname === patternHost || hostname.endsWith('.' + patternHost);
  }
  if (!hostMatched) return false;

  if (!patternPath) return true;
  if (!hasPath) return false;

  const actualPath = pathname.toLowerCase();
  const normPatternPath = '/' + patternPath.replace(/^\/+/, '');

  if (normPatternPath.endsWith('*')) {
    const prefix = normPatternPath.slice(0, -1);
    return actualPath.startsWith(prefix);
  }
  if (normPatternPath.endsWith('/')) {
    const withoutTrailing = normPatternPath.slice(0, -1);
    return actualPath === withoutTrailing || actualPath.startsWith(normPatternPath);
  }
  return actualPath === normPatternPath || actualPath.startsWith(normPatternPath + '/');
}

/**
 * Finds the most specific matching CSS rule from a domain/path-keyed map.
 * Prefers path-specific matches over domain-wide matches, and longer patterns over shorter ones.
 *
 * @param {string} urlOrHostname
 * @param {Record<string, string>|null|undefined} fixesMap
 * @returns {string|null}
 */
export function findMatchingFix(urlOrHostname, fixesMap) {
  if (!urlOrHostname || !fixesMap || typeof fixesMap !== 'object') return null;

  let bestCss = null;
  let bestScore = -1;

  for (const [pattern, css] of Object.entries(fixesMap)) {
    if (typeof css !== 'string') continue;
    if (!matchesDomainPattern(urlOrHostname, pattern)) continue;

    const hasPath = pattern.includes('/');
    const score = (hasPath ? 10000 : 0) + pattern.length;
    if (score > bestScore) {
      bestScore = score;
      bestCss = css;
    }
  }

  return bestCss;
}

/**
 * Validates and sanitizes an imported JSON configuration object against the
 * DarkModeJutsu schema, guarding against prototype pollution and malformed fields.
 *
 * @param {unknown} rawInput
 * @returns {{ valid: boolean, sanitized: object | null, errors: string[], warnings: string[] }}
 */
export function validateAndSanitizeSettings(rawInput) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(rawInput)) {
    return {
      valid: false,
      sanitized: null,
      errors: ['Configuration root must be a plain JSON object.'],
      warnings
    };
  }

  // Require at least one recognized setting field so arbitrary unrelated JSON is rejected
  const knownRootKeys = [
    'enabled', 'engine', 'theme', 'dimImages', 'highContrast', 'contrast',
    'brightness', 'autoSyncCommunityFixes', 'siteOverrides', 'customThemes',
    'customCss', 'schedule', 'shortcuts', 'readerSettings'
  ];
  const hasAnyKnownKey = knownRootKeys.some((k) => Object.prototype.hasOwnProperty.call(rawInput, k));
  if (!hasAnyKnownKey) {
    return {
      valid: false,
      sanitized: null,
      errors: ['JSON file does not match the DarkModeJutsu settings schema.'],
      warnings
    };
  }

  const sanitized = {};

  if (Object.prototype.hasOwnProperty.call(rawInput, 'enabled')) {
    if (typeof rawInput.enabled === 'boolean') {
      sanitized.enabled = rawInput.enabled;
    } else {
      warnings.push('Invalid "enabled" value; using default.');
      sanitized.enabled = DEFAULTS.enabled;
    }
  }

  if (Object.prototype.hasOwnProperty.call(rawInput, 'engine')) {
    if (VALID_ENGINES.has(rawInput.engine)) {
      sanitized.engine = rawInput.engine;
    } else {
      errors.push(`Unsupported engine "${String(rawInput.engine)}".`);
    }
  }

  if (Object.prototype.hasOwnProperty.call(rawInput, 'theme')) {
    if (VALID_THEMES.has(rawInput.theme)) {
      sanitized.theme = rawInput.theme;
    } else {
      errors.push(`Unsupported theme "${String(rawInput.theme)}".`);
    }
  }

  if (Object.prototype.hasOwnProperty.call(rawInput, 'dimImages')) {
    sanitized.dimImages = typeof rawInput.dimImages === 'boolean' ? rawInput.dimImages : DEFAULTS.dimImages;
  }

  if (Object.prototype.hasOwnProperty.call(rawInput, 'highContrast')) {
    sanitized.highContrast = typeof rawInput.highContrast === 'boolean' ? rawInput.highContrast : DEFAULTS.highContrast;
  }

  if (Object.prototype.hasOwnProperty.call(rawInput, 'autoSyncCommunityFixes')) {
    sanitized.autoSyncCommunityFixes =
      typeof rawInput.autoSyncCommunityFixes === 'boolean'
        ? rawInput.autoSyncCommunityFixes
        : DEFAULTS.autoSyncCommunityFixes;
  }

  if (Object.prototype.hasOwnProperty.call(rawInput, 'contrast')) {
    sanitized.contrast = clampNumber(rawInput.contrast, 50, 150, DEFAULTS.contrast);
  }

  if (Object.prototype.hasOwnProperty.call(rawInput, 'brightness')) {
    sanitized.brightness = clampNumber(rawInput.brightness, 50, 150, DEFAULTS.brightness);
  }

  // Site overrides validation
  if (Object.prototype.hasOwnProperty.call(rawInput, 'siteOverrides')) {
    if (!isPlainObject(rawInput.siteOverrides)) {
      errors.push('"siteOverrides" must be a domain-keyed object.');
    } else {
      const cleanOverrides = {};
      for (const [rawHost, rule] of Object.entries(rawInput.siteOverrides)) {
        if (FORBIDDEN_KEYS.has(rawHost) || !isValidHostname(rawHost) || !isPlainObject(rule)) {
          warnings.push(`Skipped invalid site override entry "${rawHost}".`);
          continue;
        }
        const host = rawHost.trim().toLowerCase();
        const cleanRule = { enabled: rule.enabled !== false };
        if (rule.engine && VALID_ENGINES.has(rule.engine)) {
          cleanRule.engine = rule.engine;
        }
        if (rule.theme && VALID_THEMES.has(rule.theme)) {
          cleanRule.theme = rule.theme;
        }
        cleanOverrides[host] = cleanRule;
      }
      sanitized.siteOverrides = cleanOverrides;
    }
  }

  // Custom themes validation
  if (Object.prototype.hasOwnProperty.call(rawInput, 'customThemes')) {
    if (!isPlainObject(rawInput.customThemes)) {
      errors.push('"customThemes" must be an object.');
    } else {
      const cleanThemes = {};
      const colorFields = [
        'bg', 'surface', 'surfaceHover', 'text', 'textSecondary',
        'accent', 'border', 'scrollbarTrack', 'scrollbarThumb'
      ];
      for (const [key, themeObj] of Object.entries(rawInput.customThemes)) {
        if (FORBIDDEN_KEYS.has(key) || !isPlainObject(themeObj)) continue;
        const cleanTheme = {
          name: typeof themeObj.name === 'string' ? themeObj.name.slice(0, 48) : 'Custom Theme'
        };
        for (const field of colorFields) {
          if (typeof themeObj[field] === 'string' && COLOR_PATTERN.test(themeObj[field].trim())) {
            cleanTheme[field] = themeObj[field].trim();
          }
        }
        cleanThemes[key] = cleanTheme;
      }
      sanitized.customThemes = cleanThemes;
    }
  }

  // Custom CSS validation & sanitization
  if (Object.prototype.hasOwnProperty.call(rawInput, 'customCss')) {
    if (!isPlainObject(rawInput.customCss)) {
      errors.push('"customCss" must be a domain-keyed CSS string map.');
    } else {
      const cleanCss = {};
      for (const [rawHost, cssText] of Object.entries(rawInput.customCss)) {
        if (FORBIDDEN_KEYS.has(rawHost) || !isValidHostname(rawHost) || typeof cssText !== 'string') {
          warnings.push(`Skipped invalid customCss entry "${rawHost}".`);
          continue;
        }
        const safeCss = sanitizeCSS(cssText);
        if (safeCss !== cssText.trim()) {
          warnings.push(`Sanitized unsafe CSS directives in "${rawHost}".`);
        }
        cleanCss[rawHost.trim().toLowerCase()] = safeCss;
      }
      sanitized.customCss = cleanCss;
    }
  }

  // Schedule validation
  if (Object.prototype.hasOwnProperty.call(rawInput, 'schedule')) {
    if (isPlainObject(rawInput.schedule)) {
      const s = rawInput.schedule;
      sanitized.schedule = {
        enabled: typeof s.enabled === 'boolean' ? s.enabled : DEFAULTS.schedule.enabled,
        mode: s.mode === 'system' ? 'system' : 'time',
        startTime: typeof s.startTime === 'string' && TIME_PATTERN.test(s.startTime) ? s.startTime : DEFAULTS.schedule.startTime,
        endTime: typeof s.endTime === 'string' && TIME_PATTERN.test(s.endTime) ? s.endTime : DEFAULTS.schedule.endTime
      };
    } else {
      warnings.push('Invalid schedule object ignored.');
    }
  }

  // Shortcuts validation
  if (Object.prototype.hasOwnProperty.call(rawInput, 'shortcuts')) {
    if (isPlainObject(rawInput.shortcuts)) {
      const cleanShortcuts = { ...DEFAULTS.shortcuts };
      for (const actionKey of Object.keys(DEFAULTS.shortcuts)) {
        if (Object.prototype.hasOwnProperty.call(rawInput.shortcuts, actionKey)) {
          const val = rawInput.shortcuts[actionKey];
          if (val === '') {
            cleanShortcuts[actionKey] = '';
          } else if (typeof val === 'string') {
            const norm = normalizeShortcutString(val);
            if (norm) cleanShortcuts[actionKey] = norm;
            else warnings.push(`Skipped invalid shortcut for "${actionKey}".`);
          }
        }
      }
      sanitized.shortcuts = cleanShortcuts;
    }
  }

  // Reading Mode settings validation
  if (Object.prototype.hasOwnProperty.call(rawInput, 'readerSettings')) {
    if (isPlainObject(rawInput.readerSettings)) {
      const r = rawInput.readerSettings;
      sanitized.readerSettings = {
        fontFamily: VALID_FONTS.has(r.fontFamily) ? r.fontFamily : DEFAULTS.readerSettings.fontFamily,
        fontSize: clampNumber(r.fontSize, 14, 24, DEFAULTS.readerSettings.fontSize),
        maxWidth: clampNumber(r.maxWidth, 500, 1000, DEFAULTS.readerSettings.maxWidth)
      };
    }
  }

  return {
    valid: errors.length === 0,
    sanitized: errors.length === 0 ? sanitized : null,
    errors,
    warnings
  };
}

/**
 * Wraps current settings into an exportable JSON snapshot with schema metadata.
 * @param {object} settings
 * @returns {object}
 */
export function buildExportPayload(settings) {
  return {
    _exportVersion: 1,
    _exportedAt: new Date().toISOString(),
    ...settings
  };
}

/**
 * Filters a siteOverrides object cleanly by case-insensitive hostname substring.
 * @param {Record<string, object>} siteOverrides
 * @param {string} [query='']
 * @returns {Array<[string, object]>} Sorted [hostname, rule] pairs matching the query.
 */
export function filterSiteOverrides(siteOverrides, query = '') {
  if (!isPlainObject(siteOverrides)) return [];
  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const entries = Object.entries(siteOverrides);
  const filtered = q
    ? entries.filter(([host]) => host.toLowerCase().includes(q))
    : entries;
  return filtered.sort(([a], [b]) => a.localeCompare(b));
}
