/**
 * @module handlers/print
 * @description Print media handler for DarkModeJutsu.
 * Injects a `@media print` rule that disables all dark-mode transforms so
 * printed pages use their original light styling.
 */

const PRINT_STYLE_ID = 'dmj-print-safety';

/**
 * Injects a `<style>` tag that reverts all DarkModeJutsu modifications when printing.
 *
 * Idempotent — only one print-safety style tag is ever present in the document.
 */
export function injectPrintSafety() {
  try {
    if (document.getElementById(PRINT_STYLE_ID)) return;

    const style = document.createElement('style');
    style.id = PRINT_STYLE_ID;
    style.textContent = `
@media print {
  html {
    filter: none !important;
  }
  [data-dmj-handled] {
    all: revert !important;
  }
}
    `.trim();

    (document.head || document.documentElement).appendChild(style);
  } catch {
    // never throw
  }
}

/**
 * Removes the print-safety style tag injected by {@link injectPrintSafety}.
 */
export function removePrintSafety() {
  try {
    const el = document.getElementById(PRINT_STYLE_ID);
    if (el) el.remove();
  } catch {
    // never throw
  }
}
