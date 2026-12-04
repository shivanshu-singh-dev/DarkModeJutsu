/**
 * @module shared/remote-fixes
 * @description Manages synchronization and storage of community-maintained dark mode site fixes.
 * All remote rules are rigorously sanitized before storage and injection.
 */

import { sanitizeCSS } from '../content/utils/css-sanitizer.js';
import { getSettings } from './storage.js';
import { isValidHostname } from './settings-schema.js';

const STORAGE_KEY = 'remoteSiteFixes';
const SYNC_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_REMOTE_FIXES_BYTES = 2 * 1024 * 1024; // 2 MB safety cap

// Community CDN endpoint (HTTPS only)
const COMMUNITY_FIXES_URL = 'https://cdn.jsdelivr.net/gh/darkreader/darkreader@master/src/config/dark-sites.config';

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
 * @param {string} hostname
 * @returns {Promise<string|null>}
 */
export async function getRemoteFix(hostname) {
  try {
    if (!hostname) return null;
    const cleanHost = hostname.replace(/^www\./, '').toLowerCase();
    const cache = await getRemoteFixesCache();
    const fixes = cache.fixes || {};

    for (const [domain, css] of Object.entries(fixes)) {
      if (cleanHost === domain || cleanHost.endsWith('.' + domain)) {
        return css;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Synchronizes community site fixes from the CDN endpoint.
 *
 * @param {object} [options]
 * @param {boolean} [options.force=false] - Force update even if within TTL.
 * @returns {Promise<{ success: boolean, count: number, lastSync: number, message?: string }>}
 */
export async function syncRemoteFixes({ force = false } = {}) {
  try {
    const settings = await getSettings();
    if (settings.autoSyncCommunityFixes === false && !force) {
      return { success: false, count: 0, lastSync: 0, message: 'Auto-sync is disabled in settings.' };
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

    // Attempt fetch from remote CDN with a 5-second timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(COMMUNITY_FIXES_URL, {
      signal: controller.signal,
      headers: { 'Accept': 'text/plain, application/json' }
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }

    const contentLength = Number(response.headers?.get?.('content-length') || 0);
    if (contentLength > MAX_REMOTE_FIXES_BYTES) {
      throw new Error('Remote fixes payload exceeds size limit');
    }

    const text = await response.text();
    if (text.length > MAX_REMOTE_FIXES_BYTES) {
      throw new Error('Remote fixes payload exceeds size limit');
    }
    const parsedFixes = parseCommunityConfig(text);

    // Sanitize every CSS rule & validate domain keys
    const sanitizedFixes = {};
    for (const [domain, rawCss] of Object.entries(parsedFixes)) {
      if (!isValidHostname(domain)) continue;
      sanitizedFixes[domain] = sanitizeCSS(rawCss);
    }

    const newCache = {
      lastSync: now,
      version: 1,
      fixes: sanitizedFixes
    };

    await chrome.storage.local.set({ [STORAGE_KEY]: newCache });

    return {
      success: true,
      count: Object.keys(sanitizedFixes).length,
      lastSync: now,
      message: `Successfully synchronized ${Object.keys(sanitizedFixes).length} community site fixes.`
    };
  } catch (err) {
    console.info('[DarkModeJutsu] Remote fixes sync skipped/unavailable, using bundled rules:', err.message);
    const existing = await getRemoteFixesCache();
    return {
      success: false,
      count: Object.keys(existing.fixes || {}).length,
      lastSync: existing.lastSync,
      message: `Offline/unavailable: ${err.message}`
    };
  }
}

/**
 * Parses block-formatted community dark-site configuration into a domain-to-CSS map.
 * @param {string} text
 * @returns {Object<string, string>}
 */
function parseCommunityConfig(text) {
  const fixes = {};
  if (!text) return fixes;

  // Split by double newlines or domain blocks
  const blocks = text.split(/={4,}/);

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (lines.length === 0) continue;

    const domains = [];
    let cssLines = [];
    let isCssSection = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;

      if (line.toUpperCase() === 'INVERT' || line.toUpperCase() === 'CSS') {
        isCssSection = true;
        continue;
      }

      if (!isCssSection) {
        // Collect domain names
        const hostParts = line.split(/\s+/);
        for (const hp of hostParts) {
          if (hp.includes('.')) domains.push(hp.toLowerCase());
        }
      } else {
        cssLines.push(rawLine);
      }
    }

    const cssContent = cssLines.join('\n').trim();
    if (cssContent && domains.length > 0) {
      for (const domain of domains) {
        fixes[domain] = cssContent;
      }
    }
  }

  return fixes;
}
