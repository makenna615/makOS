import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { useWindowStore } from '../store/windows';
import { DEFAULT_THEME, useThemeStore } from '../theme/theme';
import { endTour } from '../tour/tourState';
import { forgetAchievements } from '../achievements/achievements';
import { forgetNotes } from '../components/stickyNotesStore';

// jsdom has no canvas. Returning null makes the animated wallpaper fall back to its still background.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

// jsdom has no matchMedia; default to a desktop-sized, motion-friendly environment.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// No real network in unit tests: the weather widget falls back to just "Fargo, ND".
// Tests that need weather data stub fetch themselves.
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('Network is disabled in unit tests'))));
  // Most tests are about other features, so act as a visitor who has already been offered the guided tour.
  // The tour's own tests clear this.
  localStorage.setItem('makos:tour-offered', '1');
  // ...and one who has turned off achievement pop-ups, so they don't cover what a test is checking.
  // The achievements tests turn them back on.
  localStorage.setItem('makos:achievements', JSON.stringify({ popups: false }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  useWindowStore.setState({ windows: {}, order: [], viewport: { width: 1280, height: 760 } });
  sessionStorage.clear();
  localStorage.clear();
  forgetAchievements();
  forgetNotes();
  useThemeStore.setState({ theme: DEFAULT_THEME });
  endTour();
});
