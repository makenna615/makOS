/**
 * A tiny link between makTunes and the screensaver: while music is playing, makTunes registers a way to draw its
 * visualization onto any canvas, and the screensaver uses it. This file is small on purpose: it is part of the
 * main download, while makTunes itself only loads when opened.
 */
export interface NowPlaying {
  title: string;
  /** Starts drawing the current visualization on this canvas; returns a function that stops it. */
  paint: (canvas: HTMLCanvasElement) => () => void;
}

let current: NowPlaying | null = null;
const listeners = new Set<() => void>();

export function setNowPlaying(value: NowPlaying | null) {
  if (value === current) return;
  current = value;
  for (const fn of listeners) fn();
}

export const getNowPlaying = () => current;

export function subscribeNowPlaying(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
