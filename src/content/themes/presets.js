/**
 * @fileoverview Theme preset definitions for DarkModeJutsu.
 * Each theme provides a complete color palette for dark mode rendering.
 */

/**
 * Map of theme keys to theme configuration objects.
 * @type {Object<string, {name: string, bg: string, surface: string, surfaceHover: string, text: string, textSecondary: string, accent: string, border: string, scrollbarTrack: string, scrollbarThumb: string}>}
 */
export const THEME_PRESETS = {
  midnight: {
    name: 'Midnight',
    bg: '#0a0a0a',
    surface: '#1a1a1a',
    surfaceHover: '#252525',
    text: '#e0e0e0',
    textSecondary: '#a0a0a0',
    accent: '#6c9fff',
    border: '#333333',
    scrollbarTrack: '#0a0a0a',
    scrollbarThumb: '#444444'
  },
  charcoal: {
    name: 'Charcoal',
    bg: '#1e1e1e',
    surface: '#2d2d2d',
    surfaceHover: '#383838',
    text: '#d4d4d4',
    textSecondary: '#999999',
    accent: '#4fc3f7',
    border: '#444444',
    scrollbarTrack: '#1e1e1e',
    scrollbarThumb: '#555555'
  },
  'warm-night': {
    name: 'Warm Night',
    bg: '#1a1512',
    surface: '#2a2218',
    surfaceHover: '#352c20',
    text: '#d4c5a9',
    textSecondary: '#a89878',
    accent: '#ffb74d',
    border: '#3d3225',
    scrollbarTrack: '#1a1512',
    scrollbarThumb: '#4d3f2f'
  },
  nord: {
    name: 'Nord',
    bg: '#2e3440',
    surface: '#3b4252',
    surfaceHover: '#434c5e',
    text: '#eceff4',
    textSecondary: '#d8dee9',
    accent: '#88c0d0',
    border: '#4c566a',
    scrollbarTrack: '#2e3440',
    scrollbarThumb: '#4c566a'
  },
  dracula: {
    name: 'Dracula',
    bg: '#282a36',
    surface: '#44475a',
    surfaceHover: '#6272a4',
    text: '#f8f8f2',
    textSecondary: '#bd93f9',
    accent: '#bd93f9',
    border: '#6272a4',
    scrollbarTrack: '#282a36',
    scrollbarThumb: '#6272a4'
  },
  solarized: {
    name: 'Solarized',
    bg: '#002b36',
    surface: '#073642',
    surfaceHover: '#0e4354',
    text: '#839496',
    textSecondary: '#93a1a1',
    accent: '#268bd2',
    border: '#586e75',
    scrollbarTrack: '#002b36',
    scrollbarThumb: '#586e75'
  },
  forest: {
    name: 'Forest',
    bg: '#0d1f0d',
    surface: '#1a2e1a',
    surfaceHover: '#254025',
    text: '#c8dcc8',
    textSecondary: '#9cb59c',
    accent: '#66bb6a',
    border: '#2d4a2d',
    scrollbarTrack: '#0d1f0d',
    scrollbarThumb: '#3a5f3a'
  },
  custom: {
    name: 'Custom',
    bg: '#121212',
    surface: '#1e1e1e',
    surfaceHover: '#2c2c2c',
    text: '#f0f0f0',
    textSecondary: '#a0a0a0',
    accent: '#bb86fc',
    border: '#333333',
    scrollbarTrack: '#121212',
    scrollbarThumb: '#444444'
  }
};
