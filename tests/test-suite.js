/**
 * @fileoverview Automated Test Suite for DarkModeJutsu core utilities and logic.
 * Runs in Node.js to verify color math, element classification, theme generation,
 * error boundary isolation, and performance budgeting.
 */

import { parseColor, rgbToHsl, hslToRgb, getLuminance, getContrastRatio, isDark, isLight, isTransparent, darkenColor, lightenColor } from '../src/content/utils/color.js';
import { classifyElement, shouldSkipElement } from '../src/content/utils/classifier.js';
import { StyleCache, DEFAULT_STYLE_CACHE_SIZE, getElementClassSignature } from '../src/content/utils/style-cache.js';
import { getComputedColors, clearStyleCache } from '../src/content/utils/dom.js';
import { ViewportBatchProcessor } from '../src/content/utils/viewport-batcher.js';
import { processElementBatch } from '../src/content/utils/batch-styler.js';
import { THEME_PRESETS } from '../src/content/themes/presets.js';
import { getTheme, getThemeCSS, getScrollbarCSS, WCAG_AAA_RATIO } from '../src/content/themes/index.js';
import { resolveReaderSettings, generateReaderCSS, sanitizeReaderElement } from '../src/content/handlers/reader-mode.js';
import { getSiteFixCSS } from '../src/content/handlers/site-fixes.js';
import { sanitizeCSS, isSafeCSS } from '../src/content/utils/css-sanitizer.js';
import {
  generateAdoptedThemeCSS,
  isAdoptedStyleSheetsSupported,
  injectAdoptedDarkSheet,
  removeAdoptedDarkSheet,
  handleElementShadowAdopted,
} from '../src/content/handlers/adopted-stylesheets.js';
import {
  isPDFUrl,
  isPDFElement,
  isPDFCanvas,
  generatePDFDarkCSS,
  PDF_SHADER_FILTER,
  handle as handlePDFElement,
  restore as restorePDFElement,
} from '../src/content/handlers/pdf-viewer.js';
import { ErrorBoundary } from '../src/content/utils/error-boundary.js';
import { PerformanceBudget } from '../src/content/utils/performance.js';
import { ENGINES, THEMES, ELEMENT_TYPES, DEFAULTS, READER_FONTS, MESSAGES } from '../src/shared/constants.js';
import {
  validateAndSanitizeSettings,
  buildExportPayload,
  filterSiteOverrides,
  isValidHostname,
  isValidDomainPattern,
  matchesDomainPattern
} from '../src/shared/settings-schema.js';
import { parseCommunityConfig, syncRemoteFixes } from '../src/shared/remote-fixes.js';
import {
  SHORTCUT_ACTIONS,
  CHROME_SHORTCUTS_URL,
  parseKeyboardEvent,
  normalizeShortcutString,
  formatShortcutParts,
  isEditableTarget,
  matchesShortcut,
  findDuplicateShortcut
} from '../src/shared/shortcuts.js';
import { isAuthorizedSender, authorizeServiceWorkerAction } from '../src/shared/messaging.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

function testSection(title, fn) {
  console.log(`\n=== [TEST] ${title} ===`);
  try {
    fn();
  } catch (err) {
    failed++;
    console.error(`  ✗ Crashed: ${err.message}\n${err.stack}`);
  }
}

// ── 1. Color Math Tests ────────────────────────────────────────────────────────
testSection('Color Math & WCAG Luminance', () => {
  // Hex parsing
  const white = parseColor('#ffffff');
  assert(white.r === 255 && white.g === 255 && white.b === 255 && white.a === 1, 'Parse #ffffff');

  const black = parseColor('#000000');
  assert(black.r === 0 && black.g === 0 && black.b === 0 && black.a === 1, 'Parse #000000');

  const shortHex = parseColor('#fff');
  assert(shortHex.r === 255 && shortHex.g === 255 && shortHex.b === 255, 'Parse short hex #fff');

  // RGB / RGBA parsing
  const rgb = parseColor('rgb(100, 150, 200)');
  assert(rgb.r === 100 && rgb.g === 150 && rgb.b === 200 && rgb.a === 1, 'Parse rgb()');

  const rgba = parseColor('rgba(50, 60, 70, 0.5)');
  assert(rgba.r === 50 && rgba.g === 60 && rgba.b === 70 && rgba.a === 0.5, 'Parse rgba()');

  // Luminance
  const whiteLum = getLuminance(255, 255, 255);
  const blackLum = getLuminance(0, 0, 0);
  assert(Math.abs(whiteLum - 1.0) < 0.01, `White luminance ~ 1.0 (got ${whiteLum})`);
  assert(Math.abs(blackLum - 0.0) < 0.01, `Black luminance ~ 0.0 (got ${blackLum})`);

  // isDark / isLight
  assert(isDark('#0a0a0a'), '#0a0a0a is dark');
  assert(isLight('#ffffff'), '#ffffff is light');
  assert(!isLight('#1e1e1e'), '#1e1e1e is not light');

  // HSL <-> RGB conversions
  const hsl = rgbToHsl(255, 0, 0);
  assert(hsl.h === 0 && hsl.s === 100 && hsl.l === 50, 'RGB to HSL (Pure Red)');

  const backRgb = hslToRgb(0, 100, 50);
  assert(backRgb.r === 255 && backRgb.g === 0 && backRgb.b === 0, 'HSL to RGB (Pure Red)');

  // Lighten / Darken
  const darkened = darkenColor('rgb(200, 200, 200)', 20);
  assert(darkened.startsWith('rgb'), `darkenColor produced valid rgb string: ${darkened}`);

  const lightened = lightenColor('rgb(50, 50, 50)', 20);
  assert(lightened.startsWith('rgb'), `lightenColor produced valid rgb string: ${lightened}`);
});

// ── 2. Element Classifier Tests ────────────────────────────────────────────────
testSection('Element Classifier & Skip Lists', () => {
  // Mock Elements
  const mockMedia = { tagName: 'IMG' };
  assert(classifyElement(mockMedia) === ELEMENT_TYPES.MEDIA, 'IMG classified as MEDIA');

  const mockVideo = { tagName: 'VIDEO' };
  assert(classifyElement(mockVideo) === ELEMENT_TYPES.MEDIA, 'VIDEO classified as MEDIA');

  const mockCanvas = { tagName: 'CANVAS' };
  assert(classifyElement(mockCanvas) === ELEMENT_TYPES.CANVAS, 'CANVAS classified as CANVAS');
  assert(shouldSkipElement(mockCanvas), 'CANVAS is in skip-list');

  const mockInput = { tagName: 'INPUT' };
  assert(classifyElement(mockInput) === ELEMENT_TYPES.FORM, 'INPUT classified as FORM');

  const mockSelect = { tagName: 'SELECT' };
  assert(classifyElement(mockSelect) === ELEMENT_TYPES.FORM, 'SELECT classified as FORM');

  const mockDiv = { tagName: 'DIV' };
  assert(classifyElement(mockDiv) === ELEMENT_TYPES.STANDARD, 'DIV classified as STANDARD');
  assert(!shouldSkipElement(mockDiv), 'DIV is not skipped');

  const mockMap = { tagName: 'DIV', className: 'mapboxgl-map', closest: () => true };
  assert(shouldSkipElement(mockMap, ELEMENT_TYPES.MAP), 'Map container is skipped');

  const mockCodeEditor = { tagName: 'DIV', className: 'cm-editor', matches: () => true };
  assert(shouldSkipElement(mockCodeEditor, ELEMENT_TYPES.CODE_EDITOR), 'Code editor is skipped');

  const mockCustomClosed = { tagName: 'MY-CUSTOM-WIDGET' };
  assert(classifyElement(mockCustomClosed) === ELEMENT_TYPES.SHADOW_CLOSED, 'Custom element with no open shadowRoot classified as SHADOW_CLOSED');
});

// ── 3. Themes & Presets Tests ──────────────────────────────────────────────────
testSection('Theme Presets & CSS Generation', () => {
  const expectedThemes = ['midnight', 'charcoal', 'warm-night', 'nord', 'dracula', 'solarized', 'forest', 'custom'];
  for (const t of expectedThemes) {
    const preset = THEME_PRESETS[t];
    assert(!!preset, `Preset ${t} exists`);
    assert(preset.bg && preset.text && preset.surface && preset.accent, `Preset ${t} has required color tokens`);
  }

  // All 5 engines registered
  assert(ENGINES.CSS_FILTER === 'css-filter', 'Engine CSS_FILTER defined');
  assert(ENGINES.SMART_INVERSION === 'smart-inversion', 'Engine SMART_INVERSION defined');
  assert(ENGINES.CSS_INJECTION === 'css-injection', 'Engine CSS_INJECTION defined');
  assert(ENGINES.ELEMENT_LEVEL === 'element-level', 'Engine ELEMENT_LEVEL defined');
  assert(ENGINES.HYBRID === 'hybrid', 'Engine HYBRID defined');

  // Custom theme lookup
  const customOverride = {
    custom: { name: 'My Own Dark', bg: '#050505', surface: '#111111', text: '#ffffff', accent: '#ff0055' }
  };
  const resolvedCustom = getTheme('custom', customOverride);
  assert(resolvedCustom.bg === '#050505', 'Custom theme override was resolved properly');

  const midnight = getTheme('midnight');
  const cssVars = getThemeCSS(midnight);
  assert(cssVars.includes('--dmj-bg: #0a0a0a'), 'Theme CSS contains --dmj-bg');
  assert(cssVars.includes('--dmj-accent: #6c9fff'), 'Theme CSS contains --dmj-accent');
  assert(cssVars.includes('color-scheme: dark'), 'Theme CSS contains color-scheme: dark');

  const scrollbars = getScrollbarCSS(midnight);
  assert(scrollbars.includes('::-webkit-scrollbar'), 'Scrollbar CSS contains ::-webkit-scrollbar');
  assert(scrollbars.includes(midnight.scrollbarTrack), 'Scrollbar CSS contains track color');

  // Fallback test
  const unknown = getTheme('non-existent-theme-xyz');
  assert(unknown.name === 'Midnight', 'Unknown theme falls back to Midnight');
});

// ── 3b. Curated Site Fixes Tests ──────────────────────────────────────────────
testSection('Curated Site Fixes Rules & Remote Cache Priority', () => {
  const googleFix = getSiteFixCSS('www.google.com');
  assert(googleFix && googleFix.includes('--dmj-bg'), 'Google.com curated rules found');

  const githubFix = getSiteFixCSS('github.com');
  assert(githubFix && githubFix.includes('--dmj-surface'), 'Github.com curated rules found');

  const wikipediaFix = getSiteFixCSS('en.wikipedia.org');
  assert(wikipediaFix && wikipediaFix.includes('--dmj-border'), 'Wikipedia.org curated rules found');

  const hnFix = getSiteFixCSS('news.ycombinator.com');
  assert(hnFix && hnFix.includes('#hnmain'), 'Hacker News curated rules found');

  const unknownFix = getSiteFixCSS('unknown-non-curated-site-12345.org');
  assert(unknownFix === null, 'Non-curated site returns null fallback cleanly');

  // Remote cache takes priority
  const mockRemoteCache = {
    'custom-remote.com': 'body { background: #000 !important; }',
    'github.com': 'body { background: #111111 !important; /* remote override */ }'
  };
  const remoteHit = getSiteFixCSS('custom-remote.com', mockRemoteCache);
  assert(remoteHit && remoteHit.includes('#000'), 'Remote fix overrides when present in cache');

  const remoteGithubHit = getSiteFixCSS('github.com', mockRemoteCache);
  assert(remoteGithubHit && remoteGithubHit.includes('/* remote override */'), 'Remote fix supersedes bundled rule for github.com');
});

// ── 3c. CSS Sanitizer Tests (Security Gateway) ────────────────────────────────
testSection('CSS Sanitizer & Security Gateway', () => {
  // Safe CSS
  const safeCSS = 'body { background: #121212; color: #fff; } a { color: #bd93f9; }';
  assert(isSafeCSS(safeCSS) === true, 'Safe CSS recognized as safe');
  assert(sanitizeCSS(safeCSS) === safeCSS, 'Safe CSS untouched by sanitizer');

  // Malicious @import
  const importAttack = '@import url("https://malicious-tracker.com/leak.css"); body { background: #000; }';
  assert(isSafeCSS(importAttack) === false, 'Detects @import as unsafe');
  const sanitizedImport = sanitizeCSS(importAttack);
  assert(!sanitizedImport.includes('@import'), '@import rule cleanly stripped');
  assert(sanitizedImport.includes('body { background: #000; }'), 'Preserves safe rules around stripped @import');

  // Expression attack
  const expressionAttack = 'div { width: expression(alert("XSS")); }';
  assert(isSafeCSS(expressionAttack) === false, 'Detects expression() as unsafe');
  const sanitizedExpression = sanitizeCSS(expressionAttack);
  assert(!sanitizedExpression.includes('expression'), 'expression() cleanly stripped');

  // JavaScript pseudo-protocol
  const jsAttack = 'div { background-image: url("javascript:alert(1)"); }';
  assert(isSafeCSS(jsAttack) === false, 'Detects javascript: URL as unsafe');
  const sanitizedJs = sanitizeCSS(jsAttack);
  assert(!sanitizedJs.includes('javascript:'), 'javascript: cleanly stripped');

  // Null byte injection
  const nullByte = 'body\x00 { background: #000; }';
  const sanitizedNull = sanitizeCSS(nullByte);
  assert(!sanitizedNull.includes('\x00'), 'Null bytes safely removed');
});

// ── 4. ErrorBoundary & Kill-Switch Tests ───────────────────────────────────────
testSection('ErrorBoundary Isolation & Kill Switch', () => {
  let killSwitched = false;
  const boundary = new ErrorBoundary('TestBoundary', {
    maxErrors: 3,
    windowMs: 1000,
    onKillSwitch: () => {
      killSwitched = true;
    }
  });

  // Safe run - no throw
  const res = boundary.run(() => 42);
  assert(res === 42, 'run() returns value when no error occurs');

  // Error swallowed
  const errorRes = boundary.run(() => {
    throw new Error('Simulated failure');
  });
  assert(errorRes === undefined, 'run() safely catches error and returns undefined');
  assert(boundary.getErrors().length === 1, 'Error was recorded in boundary history');

  // Element blacklisting
  const mockEl = { id: 'broken-element' };
  boundary.wrapElement(mockEl, () => {
    throw new Error('Element failure');
  });
  assert(boundary.isBlacklisted(mockEl), 'Element was added to blacklist');

  // Triggering 3rd error -> kill switch
  boundary.run(() => {
    throw new Error('Third error');
  });
  assert(boundary.shouldKillSwitch(), 'Boundary flagged shouldKillSwitch as true');
  assert(killSwitched, 'onKillSwitch callback was triggered');
});

// ── 5. Performance Budget Tests ────────────────────────────────────────────────
testSection('PerformanceBudget & Timing', () => {
  const budget = new PerformanceBudget(100);
  assert(budget.check() === true, 'Budget starts within limit');
  assert(budget.hasRemaining() === true, 'hasRemaining() returns true');
  assert(budget.elapsed() >= 0, `Elapsed time is non-negative (${budget.elapsed()}ms)`);
});

// ── 6. Constructable Stylesheets (adoptedStyleSheets) ───────────────────────────
testSection('Constructable Stylesheets (adoptedStyleSheets & Web Components)', () => {
  const midnight = THEME_PRESETS[THEMES.MIDNIGHT];

  // CSS generation
  const hostCSS = generateAdoptedThemeCSS(midnight, false);
  assert(hostCSS.includes(':host'), 'Host CSS includes :host selector');
  assert(hostCSS.includes(midnight.bg), 'Host CSS contains theme background');
  assert(hostCSS.includes('color-scheme: dark'), 'Host CSS sets color-scheme: dark');

  const docCSS = generateAdoptedThemeCSS(midnight, true);
  assert(docCSS.includes(':root'), 'Document CSS includes :root selector');
  assert(docCSS.includes(midnight.accent), 'Document CSS contains theme accent');

  // Verify safe environment check in Node.js
  const supported = isAdoptedStyleSheetsSupported();
  assert(typeof supported === 'boolean', 'isAdoptedStyleSheetsSupported returns boolean');

  // Setup Mock CSSStyleSheet and Mock Root
  class MockCSSStyleSheet {
    constructor() {
      this.css = '';
    }
    replaceSync(str) {
      this.css = str;
    }
  }

  // Temporarily define global CSSStyleSheet for testing mock injection
  const prevCSSStyleSheet = globalThis.CSSStyleSheet;
  globalThis.CSSStyleSheet = MockCSSStyleSheet;

  try {
    const existingCompSheet = new MockCSSStyleSheet();
    existingCompSheet.replaceSync(':host { color: red; }');

    const mockShadowRoot = {
      adoptedStyleSheets: [existingCompSheet],
    };

    // 1. Invalidation / injection
    const injected = injectAdoptedDarkSheet(mockShadowRoot, midnight);
    assert(injected === true, 'Successfully injected dark sheet into shadow root');
    assert(mockShadowRoot.adoptedStyleSheets.length === 2, 'Adopted sheets grew from 1 to 2');
    assert(mockShadowRoot.adoptedStyleSheets[0] === existingCompSheet, 'Original component sheet preserved');

    // 2. Idempotency test: injecting again should NOT append duplicate
    const injectedAgain = injectAdoptedDarkSheet(mockShadowRoot, midnight);
    assert(injectedAgain === true, 'Re-injecting returns true');
    assert(mockShadowRoot.adoptedStyleSheets.length === 2, 'Idempotent: did not create duplicate sheets');

    // 3. handleElementShadowAdopted helper
    const mockElement = {
      shadowRoot: {
        adoptedStyleSheets: [],
      },
    };
    handleElementShadowAdopted(mockElement, midnight);
    assert(mockElement.shadowRoot.adoptedStyleSheets.length === 1, 'handleElementShadowAdopted injected sheet');

    // 4. Clean removal
    const removed = removeAdoptedDarkSheet(mockShadowRoot);
    assert(removed === true, 'removeAdoptedDarkSheet returned true');
    assert(mockShadowRoot.adoptedStyleSheets.length === 1, 'Sheet cleanly removed, 1 sheet remaining');
    assert(mockShadowRoot.adoptedStyleSheets[0] === existingCompSheet, 'Original component sheet still untouched');

    // Double remove is safe
    const removedAgain = removeAdoptedDarkSheet(mockShadowRoot);
    assert(removedAgain === false, 'Subsequent remove returned false safely');
  } finally {
    globalThis.CSSStyleSheet = prevCSSStyleSheet;
  }
});

// ── 7. PDF Viewer Darkening & Canvas Recoloring Shader ─────────────────────────
testSection('PDF Viewer Darkening & Canvas Recoloring Shader', () => {
  const midnight = THEME_PRESETS[THEMES.MIDNIGHT];

  // 1. URL detection
  assert(isPDFUrl('https://example.com/docs/manual.pdf') === true, 'Detects .pdf extension');
  assert(isPDFUrl('https://example.com/view?file=paper.pdf') === true, 'Detects file=*.pdf query param');
  assert(isPDFUrl('https://example.com/viewer.html?pdf=guide.pdf') === true, 'Detects pdf=*.pdf query param');
  assert(isPDFUrl('https://example.com/page.html') === false, 'Normal HTML page returns false');

  // 2. Element detection
  const mockEmbed = { tagName: 'EMBED', type: 'application/pdf', hasAttribute: () => false };
  assert(isPDFElement(mockEmbed) === true, 'EMBED with application/pdf is recognized as PDF element');

  const mockObject = { tagName: 'OBJECT', type: 'application/pdf', hasAttribute: () => false };
  assert(isPDFElement(mockObject) === true, 'OBJECT with application/pdf is recognized as PDF element');

  const mockPdfViewerTag = { tagName: 'PDF-VIEWER', hasAttribute: () => false };
  assert(isPDFElement(mockPdfViewerTag) === true, 'PDF-VIEWER tag recognized as PDF element');

  const mockPdfCanvas = {
    tagName: 'CANVAS',
    hasAttribute: (attr) => attr === 'data-page-number',
    classList: { contains: () => false },
  };
  assert(isPDFCanvas(mockPdfCanvas) === true, 'Canvas with data-page-number recognized as PDF canvas');
  assert(isPDFElement(mockPdfCanvas) === true, 'PDF canvas is also recognized as PDF element');

  const mockRegularCanvas = {
    tagName: 'CANVAS',
    hasAttribute: () => false,
    classList: { contains: () => false },
  };
  assert(isPDFCanvas(mockRegularCanvas) === false, 'Regular canvas is not flagged as PDF canvas');

  // 3. Classifier integration
  assert(classifyElement(mockEmbed) === ELEMENT_TYPES.PDF, 'classifyElement maps PDF embed to ELEMENT_TYPES.PDF');
  assert(classifyElement(mockPdfCanvas) === ELEMENT_TYPES.PDF, 'classifyElement maps PDF canvas to ELEMENT_TYPES.PDF');
  assert(shouldSkipElement(mockPdfCanvas, ELEMENT_TYPES.PDF) === false, 'PDF canvas is not skipped by classifier');

  // 4. CSS shader generation
  const pdfCSS = generatePDFDarkCSS(midnight);
  assert(pdfCSS.includes(PDF_SHADER_FILTER), 'PDF CSS includes balanced shader filter');
  assert(pdfCSS.includes('#toolbar'), 'PDF CSS preserves toolbar controls');
  assert(pdfCSS.includes('filter: none !important'), 'PDF CSS explicitly protects toolbars with filter: none');
  assert(pdfCSS.includes('@media print'), 'PDF CSS includes print safety media query');
  assert(pdfCSS.includes(midnight.bg), 'PDF CSS uses active theme background color');

  // 5. Element handling and restoration
  const styleObj = {
    setProperty: (prop, val) => { styleObj[prop] = val; },
    removeProperty: (prop) => { delete styleObj[prop]; },
  };
  const mockElement = {
    tagName: 'CANVAS',
    attributes: {},
    hasAttribute: (name) => name in mockElement.attributes,
    setAttribute: (name, val) => { mockElement.attributes[name] = val; },
    removeAttribute: (name) => { delete mockElement.attributes[name]; },
    style: styleObj,
  };

  handlePDFElement(mockElement, midnight);
  assert(mockElement.attributes['data-dmj-pdf'] === 'canvas', 'handlePDFElement sets data-dmj-pdf attribute');
  assert(mockElement.style['filter'] === PDF_SHADER_FILTER, 'handlePDFElement applies balanced shader filter');

  restorePDFElement(mockElement);
  assert(!('data-dmj-pdf' in mockElement.attributes), 'restorePDFElement cleans up attribute');
  assert(!('filter' in mockElement.style), 'restorePDFElement removes filter property');
});

// ── 8. Custom Keyboard Shortcuts & Key Recorder ───────────────────────────────
testSection('Custom Keyboard Shortcuts & Key Recorder', () => {
  assert(CHROME_SHORTCUTS_URL === 'chrome://extensions/shortcuts', 'Chrome shortcuts URL matches expected deep link');
  assert(SHORTCUT_ACTIONS.length >= 4, 'At least 4 customizable shortcut actions defined');
  assert(DEFAULTS.shortcuts.toggleReaderMode === 'Alt+Shift+R', 'Default Reader Mode shortcut defined');

  // Parse valid combination (including macOS Alt/Option unicode key fallback via event.code)
  const altShiftR = parseKeyboardEvent({
    key: '®',
    code: 'KeyR',
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false
  });
  assert(altShiftR.isValid === true && altShiftR.combo === 'Alt+Shift+R', 'Resolves Alt+Shift+KeyR cleanly across layouts');

  const ctrlK = parseKeyboardEvent({
    key: 'k',
    code: 'KeyK',
    ctrlKey: true,
    altKey: false,
    shiftKey: false,
    metaKey: false
  });
  assert(ctrlK.isValid === true && ctrlK.combo === 'Ctrl+K', 'Canonicalizes Ctrl+k to Ctrl+K');

  // Modifier-only press
  const onlyShift = parseKeyboardEvent({ key: 'Shift', code: 'ShiftLeft', shiftKey: true });
  assert(onlyShift.isModifierOnly === true && onlyShift.isValid === false, 'Flags modifier-only press as incomplete');

  // Disallowed / missing primary modifier
  const bareA = parseKeyboardEvent({ key: 'a', code: 'KeyA', shiftKey: true });
  assert(bareA.isValid === false && !bareA.cancelled, 'Rejects shortcut without Ctrl, Alt, or Cmd');

  // Escape cancels recording
  const esc = parseKeyboardEvent({ key: 'Escape', code: 'Escape' });
  assert(esc.cancelled === true && esc.isValid === false, 'Escape cancels key recording');

  // String normalization & display parts
  assert(normalizeShortcutString('alt + shift + t') === 'Alt+Shift+T', 'Normalizes spacing and casing');
  assert(normalizeShortcutString('option+cmd+d') === 'Cmd+Alt+D', 'Canonicalizes modifier order and Option/Cmd aliases');
  const parts = formatShortcutParts('Ctrl+Alt+Shift+S');
  assert(parts.length === 4 && parts[0] === 'Ctrl' && parts[3] === 'S', 'Splits shortcut into 4 keycap parts');

  // Editable target protection
  assert(isEditableTarget({ tagName: 'INPUT' }) === true, 'Detects INPUT as editable');
  assert(isEditableTarget({ tagName: 'TEXTAREA' }) === true, 'Detects TEXTAREA as editable');
  assert(isEditableTarget({ tagName: 'DIV', isContentEditable: true }) === true, 'Detects contentEditable as editable');
  assert(isEditableTarget({ tagName: 'DIV', isContentEditable: false }) === false, 'Allows normal DIV targets');

  // Event matching
  const nonEditableEvent = {
    key: 'r',
    code: 'KeyR',
    altKey: true,
    shiftKey: true,
    target: { tagName: 'BODY', isContentEditable: false }
  };
  assert(matchesShortcut(nonEditableEvent, 'Alt+Shift+R') === true, 'Matches matching shortcut outside inputs');

  const inputEvent = { ...nonEditableEvent, target: { tagName: 'INPUT' } };
  assert(matchesShortcut(inputEvent, 'Alt+Shift+R') === false, 'Ignores shortcut inside INPUT fields');

  // Duplicate detection
  const map = { toggleSite: 'Alt+Shift+S', toggleReaderMode: 'Alt+Shift+R' };
  assert(findDuplicateShortcut(map, 'cycleTheme', 'alt+shift+r') === 'toggleReaderMode', 'Detects conflict with another action');
  assert(findDuplicateShortcut(map, 'toggleReaderMode', 'Alt+Shift+R') === null, 'Allows re-saving same shortcut on same action');
});

// ── 9. Memory & Layout Thrash Micro-Optimizations ─────────────────────────────
testSection('Memory & Layout Thrash Micro-Optimizations (LRU Cache & Viewport Batcher)', () => {
  // 1. Transparency helper
  assert(isTransparent('transparent') === true, 'Detects transparent keyword');
  assert(isTransparent('rgba(0, 0, 0, 0)') === true, 'Detects zero-alpha rgba');
  assert(isTransparent('#ffffff') === false, 'Detects opaque hex as non-transparent');
  assert(isTransparent('rgba(15, 23, 42, 0.7)') === false, 'Detects translucent rgba as non-transparent');

  // 2. Class signature extraction (HTML string + SVGAnimatedString)
  assert(getElementClassSignature({ className: '  grid-cell   row-a ' }) === 'grid-cell.row-a', 'Normalizes HTML class string');
  assert(getElementClassSignature({ className: { baseVal: 'icon svg-small' } }) === 'icon.svg-small', 'Handles SVGAnimatedString baseVal');

  // 3. Key generation & safety bypasses
  const cache = new StyleCache(3);
  const gridParent = { tagName: 'DIV', className: 'excel-row' };
  const cellA = { tagName: 'div', className: 'grid-cell even', parentElement: gridParent };
  const cellB = { tagName: 'div', className: 'grid-cell even', parentElement: gridParent };
  const cellInline = { tagName: 'div', className: 'grid-cell', getAttribute: (a) => (a === 'style' ? 'color: red' : '') };
  const cellWithId = { tagName: 'div', className: 'grid-cell', id: 'specialCell' };

  assert(cache.buildKey(cellA) === 'DIV.excel-row>DIV.grid-cell.even', 'Builds structural parent>child class key');
  assert(cache.buildKey(cellA) === cache.buildKey(cellB), 'Identical grid cells produce identical cache keys');
  assert(cache.buildKey(cellInline) === null, 'Bypasses cache for elements with inline style attribute');
  assert(cache.buildKey(cellWithId) === null, 'Bypasses cache for elements with explicit ID');

  // 4. True LRU eviction behavior
  cache.set('k1', { bg: '#111', text: '#fff', border: '#222' });
  cache.set('k2', { bg: '#111', text: '#fff', border: '#222' });
  cache.set('k3', { bg: '#111', text: '#fff', border: '#222' });
  cache.get('k1'); // Touch k1 so k2 becomes least-recently-used
  cache.set('k4', { bg: '#111', text: '#fff', border: '#222' });

  assert(cache.size === 3, 'Respects maxSize capacity of 3');
  assert(cache.has('k1') === true, 'Promoted key k1 survived eviction');
  assert(cache.has('k2') === false, 'Least-recently-used key k2 was evicted');
  assert(cache.has('k4') === true, 'Newly inserted key k4 retained');

  // 5. Default 500-entry cap check
  assert(DEFAULT_STYLE_CACHE_SIZE === 500, 'Default style cache cap is 500 entries');
  const fullCache = new StyleCache();
  for (let i = 0; i < 600; i++) {
    fullCache.set(`DIV.cell-${i}`, { bg: '#fff', text: '#000', border: '#eee' });
  }
  const fullStats = fullCache.getStats();
  assert(fullStats.size === 500 && fullStats.evictions === 100, '500-entry cache caps size cleanly with 100 evictions');

  // 6. 10,000-cell computed style lookup simulation with mocked window.getComputedStyle
  const prevWindow = globalThis.window;
  let styleLookups = 0;
  globalThis.window = {
    getComputedStyle: (el) => {
      styleLookups++;
      return {
        backgroundColor: el.className.includes('odd') ? 'rgb(248, 250, 252)' : 'rgb(255, 255, 255)',
        color: 'rgb(15, 23, 42)',
        borderColor: 'rgb(226, 232, 240)'
      };
    }
  };

  try {
    const gridCache = new StyleCache(500);
    for (let i = 0; i < 10000; i++) {
      const mockCell = {
        tagName: 'DIV',
        className: `grid-cell type-${i % 5}`,
        parentElement: gridParent
      };
      getComputedColors(mockCell, gridCache);
    }
    const gridStats = gridCache.getStats();
    assert(styleLookups === 5, `10,000 grid cells triggered only ${styleLookups} getComputedStyle() calls`);
    assert(gridStats.hitRate >= 0.999, `Cache hit rate achieved ${(gridStats.hitRate * 100).toFixed(2)}%`);

    // 7. Read -> Write batching + light bg + dark text remapping
    clearStyleCache();
    const events = [];
    const makeMockDomElement = (idTag, cls, bgColor, textColor) => {
      const attrs = new Set();
      return {
        nodeType: 1,
        tagName: idTag,
        className: cls,
        attributes: {},
        style: {
          set backgroundColor(v) { events.push(`write:${cls}`); attrs.bg = v; },
          get backgroundColor() { return attrs.bg; },
          set color(v) { attrs.text = v; },
          get color() { return attrs.text; },
          set borderColor(v) { attrs.border = v; },
          get borderColor() { return attrs.border; },
          _rawBg: bgColor,
          _rawText: textColor
        },
        hasAttribute: (name) => attrs.has(name),
        setAttribute: (name) => attrs.add(name),
        getAttribute: () => ''
      };
    };

    // Temporarily intercept window.getComputedStyle to record read sequence order
    globalThis.window = {
      getComputedStyle: (el) => {
        events.push(`read:${el.className}`);
        return {
          backgroundColor: el.style._rawBg,
          color: el.style._rawText,
          borderColor: 'rgb(226, 232, 240)'
        };
      }
    };

    const batchItems = [
      makeMockDomElement('DIV', 'batch-card-a', 'rgb(255, 255, 255)', 'rgb(15, 23, 42)'),
      makeMockDomElement('DIV', 'batch-card-b', 'rgb(248, 250, 252)', 'rgb(15, 23, 42)'),
      makeMockDomElement('BUTTON', 'btn-dark', 'rgb(79, 70, 229)', 'rgb(255, 255, 255)')
    ];
    const midnight = THEME_PRESETS[THEMES.MIDNIGHT];
    processElementBatch(batchItems, midnight, {
      handledAttr: 'data-dmj-handled',
      errorBoundary: new ErrorBoundary('TestBatch'),
      important: false
    });

    const firstWriteIdx = events.findIndex((e) => e.startsWith('write:'));
    const lastReadIdx = events.reduce((acc, e, idx) => (e.startsWith('read:') ? idx : acc), -1);
    assert(lastReadIdx < firstWriteIdx, 'Strictly executes all reads before any inline style writes (zero layout thrash)');
    assert(batchItems[0].style.backgroundColor === midnight.bg, 'Remaps light card background to theme background');
    assert(batchItems[0].style.color === midnight.text, 'Remaps dark text on light card to legible theme text');
    assert(batchItems[2].hasAttribute('data-dmj-handled') === false, 'Does not overwrite handled flag on specialized BUTTON element');

    // 8. ViewportBatchProcessor IntersectionObserver prioritization & cleanup
    const prevIO = globalThis.IntersectionObserver;
    const prevRAF = globalThis.requestAnimationFrame;
    const prevCAF = globalThis.cancelAnimationFrame;

    let ioCallback = null;
    const observed = new Set();
    let disconnected = false;

    globalThis.IntersectionObserver = class MockIO {
      constructor(cb) { ioCallback = cb; }
      observe(el) { observed.add(el); }
      unobserve(el) { observed.delete(el); }
      disconnect() { observed.clear(); disconnected = true; }
    };
    globalThis.requestAnimationFrame = (cb) => { cb(); return 1; };
    globalThis.cancelAnimationFrame = () => {};

    try {
      const processed = [];
      const batcher = new ViewportBatchProcessor((batch) => processed.push(...batch), { frameBudgetMs: 16 });
      const el1 = { nodeType: 1, tagName: 'DIV' };
      const el2 = { nodeType: 1, tagName: 'DIV' };
      batcher.observe([el1, el2]);

      assert(observed.size === 2, 'IntersectionObserver registered deferred elements');
      ioCallback([{ target: el1, isIntersecting: true }, { target: el2, isIntersecting: false }]);

      assert(processed.length === 1 && processed[0] === el1, 'Viewport batcher prioritized intersecting element immediately');
      assert(!observed.has(el1) && observed.has(el2), 'Viewport batcher unobserves processed elements');

      batcher.destroy();
      assert(disconnected === true && batcher.pendingCount === 0, 'destroy() disconnects observer and releases pending refs');
    } finally {
      globalThis.IntersectionObserver = prevIO;
      globalThis.requestAnimationFrame = prevRAF;
      globalThis.cancelAnimationFrame = prevCAF;
    }
  } finally {
    clearStyleCache();
    globalThis.window = prevWindow;
  }
});

// ── 10. High-Contrast AAA, Reader Typography, Search & Schema Validation ───────
testSection('High-Contrast AAA, Reader Typography, Site Search & Schema Validation', () => {
  // 1. WCAG AAA High-Contrast Mode (7:1+ contrast across all presets & custom themes)
  assert(WCAG_AAA_RATIO === 7.0, 'WCAG AAA contrast threshold set to 7.0');
  const luminanceOf = (c) => {
    const { r, g, b } = parseColor(c);
    return getLuminance(r, g, b);
  };

  for (const key of Object.keys(THEME_PRESETS)) {
    const hcTheme = getTheme(key, null, true);
    const textOnBg = getContrastRatio(luminanceOf(hcTheme.text), luminanceOf(hcTheme.bg));
    const textOnSurface = getContrastRatio(luminanceOf(hcTheme.text), luminanceOf(hcTheme.surface));
    const accentOnSurface = getContrastRatio(luminanceOf(hcTheme.accent), luminanceOf(hcTheme.surface));
    assert(hcTheme.isHighContrast === true, `High-contrast flag set on ${key}`);
    assert(textOnBg >= 7.0 && textOnSurface >= 7.0, `Preset ${key} AAA text contrast >= 7:1 (bg=${textOnBg.toFixed(1)}, surface=${textOnSurface.toFixed(1)})`);
    assert(accentOnSurface >= 7.0, `Preset ${key} AAA accent contrast >= 7:1 (${accentOnSurface.toFixed(1)})`);
  }

  const lowContrastCustom = {
    custom: {
      name: 'Low',
      bg: '#2b2b2b',
      surface: '#3a3a3a',
      text: '#777777',
      textSecondary: '#666666',
      accent: '#4a5568',
      border: '#444444'
    }
  };
  const boostedCustom = getTheme('custom', lowContrastCustom, true);
  const boostedRatio = getContrastRatio(luminanceOf(boostedCustom.text), luminanceOf(boostedCustom.surface));
  assert(boostedRatio >= 7.0, `Low-contrast custom theme boosted to >= 7:1 (${boostedRatio.toFixed(1)})`);

  const hcCSS = getThemeCSS(boostedCustom);
  assert(hcCSS.includes(':focus-visible') && hcCSS.includes('text-decoration: underline'), 'High-contrast CSS injects focus outlines and link underlines');

  // 2. Reading Mode Typography Controls
  const clampedLow = resolveReaderSettings({ fontFamily: 'comic', fontSize: 6, maxWidth: 100 });
  assert(clampedLow.fontFamily === 'sans', 'Invalid font family falls back to sans');
  assert(clampedLow.fontSize === 14, 'Font size clamped at minimum 14px');
  assert(clampedLow.maxWidth === 500, 'Column width clamped at minimum 500px');

  const clampedHigh = resolveReaderSettings({ fontFamily: 'mono', fontSize: 48, maxWidth: 2500 });
  assert(clampedHigh.fontFamily === 'mono', 'Accepts Developer Monospace font');
  assert(clampedHigh.fontSize === 24, 'Font size clamped at maximum 24px');
  assert(clampedHigh.maxWidth === 1000, 'Column width clamped at maximum 1000px');

  const readerCSS = generateReaderCSS(THEME_PRESETS.nord, { fontFamily: 'serif', fontSize: 20, maxWidth: 820 });
  assert(readerCSS.includes(READER_FONTS.serif), 'Reader CSS injects Classic Serif font stack');
  assert(readerCSS.includes('--dmj-reader-size: 20px'), 'Reader CSS sets font size variable');
  assert(readerCSS.includes('--dmj-reader-width: 820px'), 'Reader CSS sets column width variable');
  assert(readerCSS.includes('.dmj-reader-toolbar'), 'Reader CSS styles floating typography toolbar');

  // 3. Site Rules Real-Time Search Filter
  const mockOverrides = {
    'docs.google.com': { engine: ENGINES.HYBRID, enabled: true },
    'github.com': { engine: ENGINES.CSS_INJECTION, enabled: true },
    'gist.github.com': { engine: ENGINES.CSS_INJECTION, enabled: false },
    'wikipedia.org': { engine: ENGINES.SMART_INVERSION, enabled: true }
  };
  const allFiltered = filterSiteOverrides(mockOverrides, '');
  assert(allFiltered.length === 4 && allFiltered[0][0] === 'docs.google.com', 'Returns sorted all entries when query empty');
  const ghMatches = filterSiteOverrides(mockOverrides, '  GITHUB ');
  assert(ghMatches.length === 2 && ghMatches[0][0] === 'gist.github.com' && ghMatches[1][0] === 'github.com', 'Filters domains case-insensitively with sorting');

  // 4. Strict Export/Import Schema Validation
  assert(isValidHostname('sub.example.com') === true, 'Accepts valid subdomain');
  assert(isValidHostname('__proto__') === false && isValidHostname('bad host!') === false, 'Rejects dangerous/malformed hostnames');

  assert(validateAndSanitizeSettings(null).valid === false, 'Rejects null JSON import');
  assert(validateAndSanitizeSettings([]).valid === false, 'Rejects array JSON import');
  assert(validateAndSanitizeSettings({ hello: 'world' }).valid === false, 'Rejects unrelated JSON object');
  assert(validateAndSanitizeSettings({ engine: 'not-an-engine' }).valid === false, 'Rejects unknown engine enum');

  const dirtyImport = JSON.parse(`{
    "enabled": true,
    "engine": "hybrid",
    "theme": "dracula",
    "highContrast": true,
    "contrast": 999,
    "brightness": 10,
    "siteOverrides": {
      "github.com": { "engine": "css-injection", "theme": "nord", "enabled": true },
      "bad domain!!": { "enabled": true },
      "__proto__": { "admin": true }
    },
    "customCss": {
      "example.com": "body { color: #fff; } @import url('https://evil.com/x.css');"
    },
    "readerSettings": { "fontFamily": "serif", "fontSize": 32, "maxWidth": 400 },
    "__proto__": { "polluted": true }
  }`);

  const validated = validateAndSanitizeSettings(dirtyImport);
  assert(validated.valid === true, 'Validates & sanitizes mixed import payload');
  assert(validated.sanitized.contrast === 150 && validated.sanitized.brightness === 50, 'Clamps out-of-range contrast & brightness');
  assert(validated.sanitized.highContrast === true, 'Preserves valid highContrast boolean');
  assert(!Object.prototype.hasOwnProperty.call(validated.sanitized.siteOverrides, 'bad domain!!'), 'Drops invalid hostname overrides');
  assert(!Object.prototype.hasOwnProperty.call(validated.sanitized.siteOverrides, '__proto__'), 'Strips __proto__ key from overrides');
  assert(validated.sanitized.customCss['example.com'].includes('color: #fff') && !validated.sanitized.customCss['example.com'].includes('@import'), 'Sanitizes unsafe CSS on import');
  assert(validated.warnings.length >= 2, 'Emits warnings for dropped/sanitized fields');
  assert(validated.sanitized.readerSettings.fontSize === 24 && validated.sanitized.readerSettings.maxWidth === 500, 'Clamps imported reader typography');

  const exported = buildExportPayload(DEFAULTS);
  const roundTrip = validateAndSanitizeSettings(exported);
  assert(exported._exportVersion === 1 && roundTrip.valid === true, 'Export snapshot round-trips cleanly through schema validator');
});

// ── 11. Security Audit & Hardening Regressions ────────────────────────────────
testSection('Security Audit & Hardening Regressions', () => {
  // 1. Comment-split bypasses
  const commentExpr = 'div { width: exp/*bypass*/ression(alert(1)); }';
  assert(isSafeCSS(commentExpr) === false, 'Detects comment-split expression()');
  assert(isSafeCSS(commentExpr) === false, 'Repeated isSafeCSS() call remains deterministic (no RegExp lastIndex leak)');
  assert(!sanitizeCSS(commentExpr).includes('expression'), 'Sanitizes comment-split expression()');

  const commentImport = '@im/*hide*/port "https://evil.com/steal.css"; body { color: #fff; }';
  assert(isSafeCSS(commentImport) === false, 'Detects comment-split @import');
  const cleanedCommentImport = sanitizeCSS(commentImport);
  assert(!cleanedCommentImport.includes('@import') && cleanedCommentImport.includes('color: #fff'), 'Strips comment-split @import while preserving safe CSS');

  // 2. Hex escape obfuscation
  const hexEscape = 'a { background: \\6a avascript:alert(1); }';
  assert(isSafeCSS(hexEscape) === false, 'Detects CSS hex escape obfuscation');
  assert(!sanitizeCSS(hexEscape).includes('javascript'), 'Neutralizes hex-escaped javascript: URI');

  // 3. Non-raster data URIs vs safe raster data URIs
  assert(isSafeCSS('div { background: url(data:image/svg+xml,<svg onload=alert(1)>); }') === false, 'Blocks data:image/svg+xml in url()');
  assert(isSafeCSS('div { background: url(data:text/html,<script>1</script>); }') === false, 'Blocks data:text/html in url()');
  assert(isSafeCSS('div { background: url(data:image/png;base64,iVBORw0KGgo=); }') === true, 'Allows safe raster data:image/png in url()');

  // 4. Message sender authorization
  const extId = 'abcdefghijklmnopqrstuvwxyzabcdef';
  assert(isAuthorizedSender(null, extId) === false, 'Rejects null sender');
  assert(isAuthorizedSender({ id: 'evil-extension-id' }, extId) === false, 'Rejects foreign extension sender ID');
  assert(isAuthorizedSender({ id: extId, tab: { id: 1 } }, extId, false) === true, 'Allows own content script sender for general messages');
  assert(isAuthorizedSender({ id: extId, tab: { id: 1 } }, extId, true) === false, 'Blocks content script sender from privileged extension-only messages');
  assert(
    isAuthorizedSender({ id: extId, url: `chrome-extension://${extId}/options/options.html` }, extId, true) === true,
    'Allows verified extension page sender for privileged messages'
  );
  assert(
    isAuthorizedSender({ id: extId }, extId, true) === false,
    'Rejects privileged sender with missing sender.url'
  );

  // 5. image-set() & CSS escape bypasses
  assert(isSafeCSS('body { background-image: image-set("https://evil.example/track.png" 1x); }') === false, 'Rejects image-set() bare quoted external URL');
  assert(isSafeCSS('body { background-image: image-set(url("https://evil.example/track.png") 1x); }') === false, 'Rejects image-set(url(...)) external URL');
  assert(isSafeCSS('body { background-image: -webkit-image-set("https://evil.example/track.png" 2x); }') === false, 'Rejects -webkit-image-set() external URL');
  assert(
    !sanitizeCSS('body { background-image: image-set("https://evil.example/x.png" 1x); color: #fff; }').includes('evil.example'),
    'Strips unsafe image-set() while preserving safe CSS'
  );
  assert(
    isSafeCSS('body { background-image: image-set("data:image/png;base64,iVBORw0KGgo=" 1x); }') === true,
    'Allows safe raster data URI inside image-set()'
  );
  assert(isSafeCSS('\\40 import "https://evil.example/x.css";') === false, 'Rejects hex-escaped @import');
  assert(isSafeCSS('div { width: exp\\72 ession(alert(1)); }') === false, 'Rejects hex-escaped expression()');

  // 6. Synthetic keyboard event rejection
  const syntheticShortcutEvent = {
    key: 'r',
    code: 'KeyR',
    altKey: true,
    shiftKey: true,
    isTrusted: false,
    target: { tagName: 'BODY', isContentEditable: false }
  };
  assert(matchesShortcut(syntheticShortcutEvent, 'Alt+Shift+R') === false, 'Rejects untrusted synthetic KeyboardEvent');

  // 7. Action-level service-worker authorization
  const tabSender = { id: extId, tab: { id: 42, url: 'https://example.com/page' } };
  const uiSender = { id: extId, url: `chrome-extension://${extId}/popup/popup.html` };

  assert(authorizeServiceWorkerAction(MESSAGES.GET_STATE, tabSender, {}, extId).authorized === false, 'Blocks GET_STATE from content script tab');
  assert(authorizeServiceWorkerAction(MESSAGES.SET_STATE, tabSender, {}, extId).authorized === false, 'Blocks SET_STATE from content script tab');
  assert(authorizeServiceWorkerAction(MESSAGES.TOGGLE, tabSender, {}, extId).authorized === false, 'Blocks TOGGLE from content script tab');
  assert(authorizeServiceWorkerAction(MESSAGES.SAVE_CUSTOM_THEME, tabSender, {}, extId).authorized === false, 'Blocks SAVE_CUSTOM_THEME from content script tab');
  assert(authorizeServiceWorkerAction(MESSAGES.SYNC_SITE_FIXES, tabSender, {}, extId).authorized === false, 'Blocks SYNC_SITE_FIXES from content script tab');
  assert(authorizeServiceWorkerAction(MESSAGES.GET_TAB_CONFIG, tabSender, {}, extId).authorized === true, 'Allows GET_TAB_CONFIG from content script tab');
  assert(
    authorizeServiceWorkerAction(MESSAGES.SET_SITE_OVERRIDE, tabSender, { hostname: 'bank.com', override: { enabled: false } }, extId).authorized === false,
    'Blocks content script from overriding a different domain'
  );
  assert(
    authorizeServiceWorkerAction(MESSAGES.SET_SITE_OVERRIDE, tabSender, { hostname: 'example.com', override: { enabled: false } }, extId).authorized === true,
    'Allows content script to toggle override for its own tab domain'
  );
  assert(authorizeServiceWorkerAction(MESSAGES.SET_STATE, uiSender, {}, extId).authorized === true, 'Allows SET_STATE from verified extension UI');

  // 8. Reader Mode root-node & attribute allowlist sanitization
  const makeMockNode = (tagName, attrs = {}, children = []) => {
    const attrMap = { ...attrs };
    let removed = false;
    const mockEl = {
      tagName,
      attributes: Object.keys(attrMap).map((name) => ({ name })),
      getAttribute: (n) => attrMap[n],
      setAttribute: (n, v) => {
        attrMap[n] = v;
        mockEl.attributes = Object.keys(attrMap).map((name) => ({ name }));
      },
      removeAttribute: (n) => {
        delete attrMap[n];
        mockEl.attributes = Object.keys(attrMap).map((name) => ({ name }));
      },
      remove: () => { removed = true; },
      _isRemoved: () => removed,
      _attrs: attrMap,
      querySelectorAll: () => children
    };
    return mockEl;
  };
  const node = makeMockNode('IMG', { src: 'photo.png', onerror: 'alert(1)', srcset: 'evil.png 2x', alt: 'Photo' });
  const sanitizedImg = sanitizeReaderElement(node);
  assert(
    sanitizedImg !== null && !('onerror' in sanitizedImg._attrs) && !('srcset' in sanitizedImg._attrs) && sanitizedImg._attrs.src === 'photo.png',
    'Sanitizes root element attributes (strips onerror & srcset, keeps safe src)'
  );
  const badLink = makeMockNode('A', { href: 'javascript:alert(1)', onclick: 'steal()' });
  sanitizeReaderElement(badLink);
  assert(!('href' in badLink._attrs) && !('onclick' in badLink._attrs), 'Strips javascript: href and onclick on root <a>');
  assert(badLink._attrs.rel === 'noopener noreferrer', 'Adds rel="noopener noreferrer" to Reader Mode links');
  const dataDownloadLink = makeMockNode('A', { href: 'data:text/html,<script>alert(1)</script>' });
  sanitizeReaderElement(dataDownloadLink);
  assert(!('href' in dataDownloadLink._attrs), 'Strips data: URI from <a href>');
  const scriptNode = makeMockNode('SCRIPT', {});
  assert(sanitizeReaderElement(scriptNode) === null && scriptNode._isRemoved(), 'Rejects disallowed root <script> element');

  // 9. Dark Reader config parsing, wildcard matching & cache preservation
  assert(isValidDomainPattern('*.abc.net.au') === true, 'Accepts wildcard domain pattern *.abc.net.au');
  assert(matchesDomainPattern('news.abc.net.au', '*.abc.net.au') === true, 'Matches subdomain against wildcard pattern');
  assert(matchesDomainPattern('evil-abc.net.au', '*.abc.net.au') === false, 'Does not false-match suffix-only domain');

  const sampleDarkReaderConfig = `
*.abc.net.au
example.com/docs/*

INVERT
.logo-light

CSS
body {
  background: #111 !important;
}

IGNORE INLINE STYLE
.ignore-me

================================

broken-only-domain.org
`;
  const parsedConfig = parseCommunityConfig(sampleDarkReaderConfig);
  assert(Boolean(parsedConfig['*.abc.net.au']) && parsedConfig['*.abc.net.au'].includes('.logo-light'), 'Parses wildcard domain and INVERT selector block');
  assert(Boolean(parsedConfig['example.com/docs/*']) && parsedConfig['example.com/docs/*'].includes('background: #111'), 'Preserves URL path in parsed community config');
  assert(!('broken-only-domain.org' in parsedConfig), 'Skips blocks with no CSS/INVERT rules');
  assert(
    getSiteFixCSS('news.abc.net.au', parsedConfig)?.includes('.logo-light') === true,
    'getSiteFixCSS resolves wildcard remote fix for subdomain'
  );

  // 10. Nested CSS function URL bypass regressions
  const nestedVarUrl = '.dmj-audit { background-image: var(--dmj-unused-audit-token, url("https://attacker.example/pixel.png")); }';
  assert(isSafeCSS(nestedVarUrl) === false, 'Rejects url() nested inside var() fallback');
  assert(!sanitizeCSS(nestedVarUrl).includes('attacker.example') && !sanitizeCSS(nestedVarUrl).includes('url('), 'Strips nested url() inside var() fallback');

  const deepNestedImageSet = '.x { background: var(--a, var(--b, image-set("https://evil.example/track.png" 1x))); }';
  assert(isSafeCSS(deepNestedImageSet) === false, 'Rejects deeply nested image-set() inside var()');
  assert(!sanitizeCSS(deepNestedImageSet).includes('evil.example'), 'Strips deeply nested image-set() inside var()');

  const crossFadeUrl = '.x { background: cross-fade(url("https://evil.example/a.png"), url("https://evil.example/b.png"), 50%); }';
  assert(isSafeCSS(crossFadeUrl) === false, 'Rejects url() nested inside cross-fade()');
  assert(!sanitizeCSS(crossFadeUrl).includes('evil.example'), 'Strips url() inside cross-fade()');

  assert(isSafeCSS('.ok { color: var(--dmj-text, #ffffff); background: rgb(var(--r, 10), 20, 30); }') === true, 'Allows safe nested var() color fallbacks');
  assert(
    isSafeCSS('.ok { background-image: var(--dmj-bg-img, url("data:image/png;base64,iVBORw0KGgo=")); }') === true,
    'Allows safe raster data URI nested inside var()'
  );

  // 11. Path-specific community rule matching & specificity
  const pathConfig = parseCommunityConfig(`
bbc.com/news
CSS
body { background: #101010; }
================================
apple.com/shop/*
CSS
.shop { color: #eee; }
================================
apple.com/leadership/
CSS
.leader { color: #ddd; }
`);
  assert(getSiteFixCSS('https://www.bbc.com/news', pathConfig)?.includes('#101010') === true, 'Matches exact path rule bbc.com/news');
  assert(getSiteFixCSS('https://www.bbc.com/news/uk-123', pathConfig)?.includes('#101010') === true, 'Matches subpath under bbc.com/news');
  assert(getSiteFixCSS('https://www.bbc.com/sport', pathConfig) === null, 'Does NOT apply bbc.com/news rule to /sport');
  assert(getSiteFixCSS('https://www.bbc.com/newsletter', pathConfig) === null, 'Does NOT apply bbc.com/news rule to /newsletter');
  assert(getSiteFixCSS('https://www.apple.com/shop/buy-mac', pathConfig)?.includes('.shop') === true, 'Matches wildcard path rule apple.com/shop/*');
  assert(getSiteFixCSS('https://www.apple.com/iphone', pathConfig) === null, 'Does NOT apply apple.com/shop/* to /iphone');
  assert(getSiteFixCSS('https://www.apple.com/leadership/tim-cook', pathConfig)?.includes('.leader') === true, 'Matches trailing-slash path rule apple.com/leadership/');

  const mixedSpecificity = {
    'bbc.com': 'body { background: #000; }',
    'bbc.com/news': 'body { background: #222; }'
  };
  assert(getSiteFixCSS('https://www.bbc.com/news/world', mixedSpecificity)?.includes('#222') === true, 'Prefers path-specific rule over domain-wide rule');
  assert(getSiteFixCSS('https://www.bbc.com/sport', mixedSpecificity)?.includes('#000') === true, 'Falls back to domain-wide rule for unrelated paths');

  // 12. CSS newline continuation & </style> tag stripping
  const lineContUrl = 'div { background-image: url("https://evil\\\n.example/x.png"); }';
  assert(isSafeCSS(lineContUrl) === false, 'Rejects URL split with CSS backslash newline continuation');
  assert(!sanitizeCSS('div { color: #fff; }</style><script>alert(1)</script>').toLowerCase().includes('</style'), 'Strips </style closing tag sequence');
});

// ── Async Remote Sync Cache Preservation Test ─────────────────────────────────
(async () => {
  const prevChrome = globalThis.chrome;
  const prevFetch = globalThis.fetch;

  const storedCache = {
    lastSync: 1000,
    version: 1,
    fixes: { 'example.com': 'body { background: #111; }' }
  };

  globalThis.chrome = {
    permissions: { contains: async () => true },
    storage: {
      local: {
        get: async (key) => (key === 'remoteSiteFixes' ? { remoteSiteFixes: storedCache } : { settings: { autoSyncCommunityFixes: true } }),
        set: async (obj) => {
          if (obj.remoteSiteFixes) storedCache.fixes = obj.remoteSiteFixes.fixes;
        }
      }
    }
  };
  globalThis.fetch = async () => ({
    ok: true,
    headers: { get: () => 'text/plain' },
    body: null,
    text: async () => 'empty-invalid-config-without-css'
  });

  try {
    const res = await syncRemoteFixes({ force: true });
    assert(res.success === false, 'Rejects malformed/empty remote configuration update');
    assert(storedCache.fixes['example.com'] === 'body { background: #111; }', 'Preserves existing valid cache when remote update fails validation');
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.fetch = prevFetch;
  }

  console.log('\n========================================');
  console.log(`Results: ${passed} Passed, ${failed} Failed`);
  console.log('========================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('🎉 All core unit tests passed cleanly!\n');
  }
})();
