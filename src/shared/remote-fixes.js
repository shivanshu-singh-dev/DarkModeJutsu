/**
 * @module shared/remote-fixes
 * @description Manages synchronization, streaming validation, and local caching
 * of community-maintained dark mode site fixes.
 * Requires explicit optional host permission (`https://cdn.jsdelivr.net/*`).
 * All remote rules are parsed strictly as static CSS and sanitized before storage.
 */

import { sanitizeCSS } from '../content/utils/css-sanitizer.js';
import { getSettings } from './storage.js';
import { isValidDomainPattern, matchesDomainPattern } from './settings-schema.js';

const STORAGE_KEY = 'remoteSiteFixes';
const SYNC_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const FETCH_TIMEOUT_MS = 8000;
const MAX_REMOTE_FIXES_BYTES = 2 * 1024 * 1024; // 2 MB strict streaming cap
const MAX_CSS_PER_DOMAIN = 32 * 1024; // 32 KB per domain
const MAX_DOMAINS_PER_BLOCK = 50;
const MAX_TOTAL_DOMAINS = 5000;

export const CDN_ORIGIN_PATTERN = 'https://cdn.jsdelivr.net/*';
// Pinned immutable release tag on jsDelivr CDN (not a moving branch)
export const COMMUNITY_FIXES_URL =
  'https://cdn.jsdelivr.net/gh/darkreader/darkreader@v4.9.103/src/config/dynamic-theme-fixes.config';

const DIRECTIVE_SET = new Set([
  'CSS',
  'INVERT',
  'IGNORE INLINE STYLE',
  'IGNORE IMAGE ANALYSIS',
  'NO COMMON',
  'COMMON'
]);

/**
 * Checks whether the user has granted optional host permission for the CDN origin.
 * @returns {Promise<boolean>}
 */
export async function hasCdnHostPermission() {
  try {
    if (typeof chrome !== 'undefined' && chrome.permissions?.contains) {
      return await chrome.permissions.contains({ origins: [CDN_ORIGIN_PATTERN] });
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Requests optional host permission for the CDN origin (must be called from a user gesture).
 * @returns {Promise<boolean>}
 */
export async function requestCdnHostPermission() {
  try {
    if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
      return await chrome.permissions.request({ origins: [CDN_ORIGIN_PATTERN] });
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Retrieves the cached remote fixes dictionary from chrome.storage.local.
 * @returns {Promise<{ lastSync: number, fixes: Object<string, string> }>}
 */
export async function getRemoteFixesCache() {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    return data[STORAGE_KEY] || { lastSync: 0, fixes: {} };
  } catch (err) {
    console.warn('[DarkModeJutsu] Failed to read remote fixes cache:', err);
    return { lastSync: 0, fixes: {} };
  }
}

/**
 * Returns a sanitized remote site fix CSS for a given hostname if cached.
 * Supports exact domains and `*.domain` wildcard patterns.
 *
 * @param {string} hostname
 * @returns {Promise<string|null>}
 */
export async function getRemoteFix(hostname) {
  try {
    if (!hostname) return null;
    const cache = await getRemoteFixesCache();
    const fixes = cache.fixes || {};

    for (const [domain, css] of Object.entries(fixes)) {
      if (typeof css === 'string' && matchesDomainPattern(hostname, domain)) {
        return css;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Reads a Fetch Response via ReadableStream, enforcing a strict byte-count limit
 * while downloading so oversized payloads are aborted before buffering in memory.
 *
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Promise<string>}
 */
async function readResponseStreamWithLimit(response, maxBytes) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    const byteLen = new TextEncoder().encode(text).byteLength;
    if (byteLen > maxBytes) {
      throw new Error('Remote fixes payload exceeds byte limit');
    }
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let totalBytes = 0;
  let result = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel('Payload exceeds maximum byte limit');
          throw new Error('Remote fixes payload exceeds byte limit');
        }
        result += decoder.decode(value, { stream: true });
      }
    }
    result += decoder.decode();
    return result;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // swallow
    }
  }
}

/**
 * Synchronizes community site fixes from the pinned CDN endpoint.
 * Never overwrites a valid existing cache if the update fails or yields empty/malformed rules.
 *
 * @param {object} [options]
 * @param {boolean} [options.force=false] - Force update even if within TTL.
 * @returns {Promise<{ success: boolean, count: number, lastSync: number, message?: string }>}
 */
export async function syncRemoteFixes({ force = false } = {}) {
  try {
    const settings = await getSettings();
    if (settings.autoSyncCommunityFixes !== true && !force) {
      return { success: false, count: 0, lastSync: 0, message: 'Auto-sync is disabled in settings.' };
    }

    const granted = await hasCdnHostPermission();
    if (!granted) {
      return {
        success: false,
        count: 0,
        lastSync: 0,
        message: 'Host permission for cdn.jsdelivr.net not granted.'
      };
    }

    const cache = await getRemoteFixesCache();
    const now = Date.now();

    if (!force && cache.lastSync && (now - cache.lastSync < SYNC_TTL_MS)) {
      return {
        success: true,
        count: Object.keys(cache.fixes || {}).length,
        lastSync: cache.lastSync,
        message: 'Cache is up to date.'
      };
    }

    if (!COMMUNITY_FIXES_URL.startsWith('https://')) {
      throw new Error('Insecure remote fixes URL rejected');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let text = '';
    try {
      const response = await fetch(COMMUNITY_FIXES_URL, {
        signal: controller.signal,
        headers: { Accept: 'text/plain, application/octet-stream' }
      });

      if (!response.ok) {
        throw new Error(`HTTP error ${response.status}`);
      }

      const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
      if (contentType && (contentType.includes('text/html') || contentType.includes('application/javascript'))) {
        throw new Error(`Unexpected response content-type: ${contentType}`);
      }

      const contentLength = Number(response.headers?.get?.('content-length') || 0);
      if (contentLength > MAX_REMOTE_FIXES_BYTES) {
        throw new Error('Remote fixes payload exceeds size limit');
      }

      // Timeout remains active until the entire body stream completes
      text = await readResponseStreamWithLimit(response, MAX_REMOTE_FIXES_BYTES);
    } finally {
      clearTimeout(timeoutId);
    }

    const parsedFixes = parseCommunityConfig(text);

    // Sanitize every CSS rule, enforce per-domain CSS length, and validate domain patterns
    const sanitizedFixes = {};
    let count = 0;
    for (const [domain, rawCss] of Object.entries(parsedFixes)) {
      if (count >= MAX_TOTAL_DOMAINS) break;
      if (!isValidDomainPattern(domain)) continue;
      const safeCss = sanitizeCSS(rawCss).slice(0, MAX_CSS_PER_DOMAIN);
      if (!safeCss) continue;
      sanitizedFixes[domain] = safeCss;
      count++;
    }

    if (count === 0) {
      throw new Error('Parsed remote configuration yielded zero valid site rules');
    }

    const newCache = {
      lastSync: now,
      version: 1,
      fixes: sanitizedFixes
    };

    await chrome.storage.local.set({ [STORAGE_KEY]: newCache });

    return {
      success: true,
      count,
      lastSync: now,
      message: `Successfully synchronized ${count} community site fixes.`
    };
  } catch (err) {
    console.info('[DarkModeJutsu] Remote fixes sync skipped/unavailable, keeping existing cache:', err.message);
    const existing = await getRemoteFixesCache();
    return {
      success: false,
      count: Object.keys(existing.fixes || {}).length,
      lastSync: existing.lastSync,
      message: `Sync failed (existing cache preserved): ${err.message}`
    };
  }
}

/**
 * Parses Dark Reader's `dynamic-theme-fixes.config` format into a domain-pattern -> CSS map.
 * Handles `====` block separators, wildcard domains (`*.example.com`), `INVERT` selector blocks,
 * `CSS` blocks, and ignores unrelated directives (`IGNORE INLINE STYLE`, `IGNORE IMAGE ANALYSIS`, etc.).
 *
 * @param {string} text
 * @returns {Object<string, string>}
 */
export function parseCommunityConfig(text) {
  const fixes = {};
  if (!text || typeof text !== 'string') return fixes;

  const blocks = text.split(/={4,}/);

  for (const block of blocks) {
    const lines = block.trim().split(/\r?\n/);
    if (lines.length === 0) continue;

    const domains = [];
    const invertSelectors = [];
    const cssLines = [];
    let currentSection = 'DOMAINS';

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const upper = trimmed.toUpperCase();
      if (DIRECTIVE_SET.has(upper)) {
        currentSection = upper;
        continue;
      }

      if (currentSection === 'DOMAINS') {
        const parts = trimmed.split(/[\s,]+/);
        for (const part of parts) {
          if (!part) continue;
          // Strip optional path pattern (e.g. `example.com/docs/*` -> `example.com`)
          const domainPart = part.split('/')[0].toLowerCase();
          if (domainPart.includes('.') && isValidDomainPattern(domainPart) && domains.length < MAX_DOMAINS_PER_BLOCK) {
            domains.push(domainPart);
          }
        }
      } else if (currentSection === 'INVERT') {
        invertSelectors.push(trimmed);
      } else if (currentSection === 'CSS') {
        cssLines.push(rawLine);
      }
    }

    if (domains.length === 0) continue;

    const combinedParts = [];
    if (invertSelectors.length > 0) {
      combinedParts.push(`${invertSelectors.join(', ')} { filter: invert(100%) hue-rotate(180deg) !important; }`);
    }
    const rawCss = cssLines.join('\n').trim();
    if (rawCss) {
      combinedParts.push(rawCss);
    }

    const cssContent = combinedParts.join('\n').trim();
    if (cssContent) {
      for (const domain of domains) {
        fixes[domain] = cssContent;
      }
    }
  }

  return fixes;
}
