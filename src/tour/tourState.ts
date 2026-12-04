/**
 * Guided tour state, shared by the app shell (which offers and shows the tour), the Start menu and search (which
 * replay it) and the first-visit hints (which wait until it's finished so nothing pops up on top of it).
 * Kept tiny: the tour itself loads only when it's offered or started.
 */
export type TourPhase = 'idle' | 'offer' | 'running';

let phase: TourPhase = 'idle';
const listeners = new Set<() => void>();

function set(next: TourPhase) {
  if (next === phase) return;
  phase = next;
  for (const fn of listeners) fn();
}

export const getTourPhase = () => phase;
export const isTourActive = () => phase !== 'idle';
export const subscribeTour = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export const offerTour = () => set('offer');
export const startTour = () => set('running');
export const endTour = () => set('idle');

const OFFERED_KEY = 'makos:tour-offered';
/** Set once someone has seen the theme-switch hint, i.e. they've visited before this feature existed. */
const RETURNING_KEY = 'makos:theme-hint-seen';

/** Offer the tour once, to first-time visitors only. */
export function shouldOfferTour() {
  try {
    return localStorage.getItem(OFFERED_KEY) !== '1' && localStorage.getItem(RETURNING_KEY) !== '1';
  } catch {
    return false; // can't remember it was offered, so don't risk offering it on every visit
  }
}
export function markTourOffered() {
  try {
    localStorage.setItem(OFFERED_KEY, '1');
  } catch {
    /* ignore */
  }
}

/**
 * Runs `fn` after `delay` ms, but if the tour is open then, waits until it closes (plus a short pause).
 * Returns a cancel function. Used by the first-visit hints.
 */
export function afterTour(fn: () => void, delay: number) {
  let timer = window.setTimeout(check, delay);
  let unsubscribe: (() => void) | null = null;
  function check() {
    if (!isTourActive()) return fn();
    unsubscribe = subscribeTour(() => {
      if (isTourActive()) return;
      unsubscribe?.();
      unsubscribe = null;
      timer = window.setTimeout(fn, 2500);
    });
  }
  return () => {
    window.clearTimeout(timer);
    unsubscribe?.();
  };
}
