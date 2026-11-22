/**
 * @module handlers/site-fixes
 * @description Curated dark mode CSS rules for top websites.
 * Used by the CSS Injection Engine and Hybrid Engine for pixel-perfect site rendering.
 */

export const SITE_FIXES = {
  'google.com': `
    body, #viewport, #main, .g, .MjjYud, .tF2Cxc {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    .RNNXgb, .a4bIc, .SDkEP {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    .sbqs_c, .G43f7e {
      background-color: var(--dmj-surface) !important;
      color: var(--dmj-text) !important;
    }
    a:link, h3, .LC20lb {
      color: var(--dmj-accent) !important;
    }
    .VwiC3b, .yXK7lf {
      color: var(--dmj-text-secondary) !important;
    }
  `,
  'youtube.com': `
    html, body, ytd-app, #content, #page-manager {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    ytd-masthead, #masthead-container, #guide-content {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    #search-form, #container.ytd-searchbox {
      background-color: var(--dmj-bg) !important;
      border-color: var(--dmj-border) !important;
    }
    ytd-rich-grid-media, ytd-video-renderer {
      background-color: transparent !important;
    }
    #video-title {
      color: var(--dmj-text) !important;
    }
  `,
  'github.com': `
    body, .Header, .application-main, .color-bg-default {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    .Box, .timeline-comment, .color-bg-subtle, .color-bg-muted {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    .header-search-input {
      background-color: var(--dmj-bg) !important;
      border-color: var(--dmj-border) !important;
      color: var(--dmj-text) !important;
    }
    .btn {
      background-color: var(--dmj-surface-hover) !important;
      border-color: var(--dmj-border) !important;
      color: var(--dmj-text) !important;
    }
  `,
  'wikipedia.org': `
    body, #content, .mw-body, #mw-page-base, #mw-head-base {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
      border-color: var(--dmj-border) !important;
    }
    .vector-menu-tabs, .vector-menu-tabs-legacy, #mw-head {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    .infobox, .thumbinner, .catlinks, .navbox {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
      color: var(--dmj-text) !important;
    }
    a {
      color: var(--dmj-accent) !important;
    }
    a:visited {
      color: #9d7cd8 !important;
    }
  `,
  'reddit.com': `
    body, shreddit-app, #main-content {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    header, [slot="header"], reddit-sidebar-nav, shreddit-comment-tree {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    shreddit-post, article {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
  `,
  'stackoverflow.com': `
    body, #content, .container, .s-topbar {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    .s-topbar, #left-sidebar, .sidebar {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    .s-post-summary, .question-summary {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    .post-text pre, code {
      background-color: #121212 !important;
      color: #e0e0e0 !important;
    }
  `,
  'news.ycombinator.com': `
    body, #hnmain, .athing, td, table {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    #hnmain {
      border: 1px solid var(--dmj-border) !important;
    }
    .pagetop, .pagetop a, .hnname a {
      color: var(--dmj-text) !important;
    }
    .title, .title a {
      color: var(--dmj-text) !important;
    }
    .c00, .comment {
      color: var(--dmj-text) !important;
    }
    .subtext, .subtext a {
      color: var(--dmj-text-secondary) !important;
    }
    textarea {
      background-color: var(--dmj-surface) !important;
      color: var(--dmj-text) !important;
      border-color: var(--dmj-border) !important;
    }
  `,
  'duckduckgo.com': `
    body, html, .site-wrapper, .react-results--main {
      background-color: var(--dmj-bg) !important;
      color: var(--dmj-text) !important;
    }
    .header-wrap, .searchbox {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
    article, .nrn-react-div {
      background-color: var(--dmj-surface) !important;
      border-color: var(--dmj-border) !important;
    }
  `
};

/**
 * Returns curated dark mode CSS rules for a given hostname if available.
 * Checks remote community cache first, falling back to bundled fixes.
 * @param {string} hostname
 * @param {Object<string, string>} [remoteFixes] - Optional remote fixes map from storage.
 * @returns {string|null}
 */
export function getSiteFixCSS(hostname, remoteFixes = null) {
  if (!hostname) return null;
  const cleanHost = hostname.replace(/^www\./, '').toLowerCase();

  // 1. Check remote fixes cache first
  if (remoteFixes && typeof remoteFixes === 'object') {
    for (const [domain, css] of Object.entries(remoteFixes)) {
      if (cleanHost === domain || cleanHost.endsWith('.' + domain)) {
        return css;
      }
    }
  }

  // 2. Fall back to bundled fixes
  for (const [domain, css] of Object.entries(SITE_FIXES)) {
    if (cleanHost === domain || cleanHost.endsWith('.' + domain)) {
      return css;
    }
  }
  return null;
}
