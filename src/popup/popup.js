/**
 * DarkModeJutsu — Popup Logic
 *
 * Drives the popup UI: loads settings from the background service worker,
 * wires up every control, and sends state changes back.
 *
 * @module popup/popup
 */

import { MESSAGES } from '../shared/constants.js';

/* ================================================================== */
/*  DOM references                                                     */
/* ================================================================== */

const $masterToggle    = /** @type {HTMLInputElement} */ (document.getElementById('masterToggle'));
const $mainContent     = /** @type {HTMLDivElement}   */ (document.getElementById('mainContent'));
const $engineOptions   = /** @type {HTMLDivElement}   */ (document.getElementById('engineOptions'));
const $themeOptions    = /** @type {HTMLDivElement}   */ (document.getElementById('themeOptions'));
const $siteHostname    = /** @type {HTMLSpanElement}  */ (document.getElementById('siteHostname'));
const $siteEnabled     = /** @type {HTMLInputElement} */ (document.getElementById('siteEnabled'));
const $contrastSlider  = /** @type {HTMLInputElement} */ (document.getElementById('contrastSlider'));
const $contrastValue   = /** @type {HTMLSpanElement}  */ (document.getElementById('contrastValue'));
const $brightnessSlider = /** @type {HTMLInputElement} */ (document.getElementById('brightnessSlider'));
const $brightnessValue  = /** @type {HTMLSpanElement}  */ (document.getElementById('brightnessValue'));
const $dimImages       = /** @type {HTMLInputElement} */ (document.getElementById('dimImages'));
const $highContrast    = /** @type {HTMLInputElement|null} */ (document.getElementById('highContrast'));
const $btnReaderMode   = /** @type {HTMLButtonElement|null} */ (document.getElementById('btnReaderMode'));
const $btnOpenOptions  = /** @type {HTMLButtonElement|null} */ (document.getElementById('btnOpenOptions'));
const $btnShortcutHint = /** @type {HTMLButtonElement|null} */ (document.getElementById('btnShortcutHint'));

/* ================================================================== */
/*  State                                                              */
/* ================================================================== */

/** Hostname of the currently active tab (e.g. "example.com"). */
let currentHostname = '';

/* ================================================================== */
/*  Messaging helpers                                                  */
/* ================================================================== */

/**
 * Send a message to the background service worker and return the response.
 *
 * @param {string} type          - Message type constant.
 * @param {object} [data={}]     - Payload.
 * @returns {Promise<any>}
 */
async function sendMessage(type, data = {}) {
  try {
    return await chrome.runtime.sendMessage({ type, data });
  } catch (err) {
    console.warn('[DarkModeJutsu popup] sendMessage failed:', err);
    return null;
  }
}

/* ================================================================== */
/*  UI updater                                                         */
/* ================================================================== */

/**
 * Apply a settings object to every control in the popup.
 *
 * @param {object} settings - Full settings from background.
 */
function updateUI(settings) {
  if (!settings) return;

  // Master toggle
  $masterToggle.checked = settings.enabled;
  $mainContent.classList.toggle('disabled', !settings.enabled);

  // Engine radio
  const engineRadio = /** @type {HTMLInputElement|null} */ (
    $engineOptions.querySelector(`input[value="${settings.engine}"]`)
  );
  if (engineRadio) engineRadio.checked = true;

  // Theme swatch
  $themeOptions.querySelectorAll('.theme-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === settings.theme);
  });

  // Sliders
  if (settings.contrast != null) {
    $contrastSlider.value = String(settings.contrast);
    $contrastValue.textContent = `${settings.contrast}%`;
  }
  if (settings.brightness != null) {
    $brightnessSlider.value = String(settings.brightness);
    $brightnessValue.textContent = `${settings.brightness}%`;
  }

  // Dim images & High-Contrast AAA
  if (settings.dimImages != null) {
    $dimImages.checked = settings.dimImages;
  }
  if ($highContrast && settings.highContrast != null) {
    $highContrast.checked = settings.highContrast;
  }

  // Per-site override
  if (settings.siteOverrides && currentHostname) {
    const override = settings.siteOverrides[currentHostname];
    if (override && override.enabled !== undefined) {
      $siteEnabled.checked = override.enabled;
    } else {
      $siteEnabled.checked = true; // default: enabled
    }
  }
}

/* ================================================================== */
/*  Init                                                               */
/* ================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Get current tab hostname
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url) {
      const url = new URL(tab.url);
      currentHostname = url.hostname;
      $siteHostname.textContent = currentHostname;
    }
  } catch {
    $siteHostname.textContent = '—';
  }

  // 2. Load state from background
  const settings = await sendMessage(MESSAGES.GET_STATE);
  updateUI(settings);

  // 3. Load active toggle-dark-mode command shortcut
  if ($btnShortcutHint && chrome.commands?.getAll) {
    try {
      const commands = await chrome.commands.getAll();
      const toggleCmd = commands.find((c) => c.name === 'toggle-dark-mode');
      $btnShortcutHint.textContent = toggleCmd?.shortcut ? `${toggleCmd.shortcut} (Configure)` : 'Configure Shortcuts';
    } catch {
      // keep default
    }
  }
});

/* ================================================================== */
/*  Event listeners                                                    */
/* ================================================================== */

/* ---- Master toggle ----------------------------------------------- */

$masterToggle.addEventListener('change', async () => {
  $mainContent.classList.toggle('disabled', !$masterToggle.checked);
  const settings = await sendMessage(MESSAGES.TOGGLE);
  // Sync back in case background changed something else
  if (settings) updateUI(settings);
});

/* ---- Engine selector --------------------------------------------- */

$engineOptions.addEventListener('change', async (e) => {
  const target = /** @type {HTMLInputElement} */ (e.target);
  if (target.name !== 'engine') return;
  await sendMessage(MESSAGES.SET_ENGINE, { engine: target.value });
});

/* ---- Theme selector ---------------------------------------------- */

$themeOptions.addEventListener('click', async (e) => {
  const swatch = /** @type {HTMLElement} */ (e.target).closest('.theme-swatch');
  if (!swatch) return;

  // Update active class immediately for snappy feel
  $themeOptions.querySelectorAll('.theme-swatch').forEach((btn) => btn.classList.remove('active'));
  swatch.classList.add('active');

  await sendMessage(MESSAGES.SET_THEME, { theme: swatch.dataset.theme });
});

/* ---- Site enabled toggle ----------------------------------------- */

$siteEnabled.addEventListener('change', async () => {
  if (!currentHostname) return;
  await sendMessage(MESSAGES.SET_SITE_OVERRIDE, {
    hostname: currentHostname,
    override: { enabled: $siteEnabled.checked },
  });
});

/* ---- Contrast slider --------------------------------------------- */

let contrastDebounceTimer = null;
$contrastSlider.addEventListener('input', () => {
  $contrastValue.textContent = `${$contrastSlider.value}%`;
  clearTimeout(contrastDebounceTimer);
  contrastDebounceTimer = setTimeout(async () => {
    await sendMessage(MESSAGES.SET_STATE, { contrast: Number($contrastSlider.value) });
  }, 100);
});

$contrastSlider.addEventListener('change', async () => {
  clearTimeout(contrastDebounceTimer);
  await sendMessage(MESSAGES.SET_STATE, { contrast: Number($contrastSlider.value) });
});

/* ---- Brightness slider ------------------------------------------- */

let brightnessDebounceTimer = null;
$brightnessSlider.addEventListener('input', () => {
  $brightnessValue.textContent = `${$brightnessSlider.value}%`;
  clearTimeout(brightnessDebounceTimer);
  brightnessDebounceTimer = setTimeout(async () => {
    await sendMessage(MESSAGES.SET_STATE, { brightness: Number($brightnessSlider.value) });
  }, 100);
});

$brightnessSlider.addEventListener('change', async () => {
  clearTimeout(brightnessDebounceTimer);
  await sendMessage(MESSAGES.SET_STATE, { brightness: Number($brightnessSlider.value) });
});

/* ---- Dim images checkbox ----------------------------------------- */

$dimImages.addEventListener('change', async () => {
  await sendMessage(MESSAGES.SET_STATE, { dimImages: $dimImages.checked });
});

if ($highContrast) {
  $highContrast.addEventListener('change', async () => {
    await sendMessage(MESSAGES.SET_STATE, { highContrast: $highContrast.checked });
  });
}

/* ---- Quick Actions ----------------------------------------------- */

if ($btnReaderMode) {
  $btnReaderMode.addEventListener('click', async () => {
    const res = await sendMessage(MESSAGES.TOGGLE_READER_MODE);
    if (res?.readerMode) {
      $btnReaderMode.classList.add('active');
    } else {
      $btnReaderMode.classList.remove('active');
    }
  });
}

if ($btnOpenOptions) {
  $btnOpenOptions.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}

if ($btnShortcutHint) {
  $btnShortcutHint.addEventListener('click', () => {
    const url = chrome.runtime.getURL('options/options.html#shortcuts');
    chrome.tabs.create({ url });
  });
}
