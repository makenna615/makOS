/** Window-level events between parts of makOS that are loaded separately. */

/** Opens the joke blue screen (App listens; the terminal's "rm -rf /" sends it). */
export const BLUE_SCREEN_EVENT = 'makos:blue-screen';

/** Asks the theme switch to change theme, with its usual transition (the desktop right-click menu sends it). */
export const THEME_REQUEST_EVENT = 'makos:set-theme';
