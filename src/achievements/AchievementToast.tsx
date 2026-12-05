import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icons';
import { dismissToast, getAchievements, getToastQueue, subscribeAchievements } from './achievements';
import { achievementById } from './list';

/** How long each pop-up stays (it waits while the pointer or keyboard focus is on it). */
const SHOW_MS = 5000;

/**
 * "Achievement unlocked" pop-ups, one at a time. Styled per theme: an XP-style pop-up above the tray, a macOS
 * notification at the top right, or a HUD toast. Held back while something else needs attention (the tour).
 */
export function AchievementToast({ paused, onOpen }: { paused: boolean; onOpen: () => void }) {
  const queue = useSyncExternalStore(subscribeAchievements, getToastQueue, getToastQueue);
  const { popups } = useSyncExternalStore(subscribeAchievements, getAchievements, getAchievements);
  const [holding, setHolding] = useState(false);
  const current = popups && !paused ? queue[0] : undefined;

  useEffect(() => {
    if (!current || holding) return;
    const timer = window.setTimeout(dismissToast, SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [current, holding]);

  if (!current) return null;
  const a = achievementById(current);
  return createPortal(
    <div
      key={current}
      className="ach-toast"
      role="status"
      onPointerEnter={() => setHolding(true)}
      onPointerLeave={() => setHolding(false)}
      onFocus={() => setHolding(true)}
      onBlur={() => setHolding(false)}
    >
      <button
        type="button"
        className="ach-toast-main"
        aria-describedby="ach-toast-desc"
        onClick={() => {
          dismissToast();
          setHolding(false);
          onOpen();
        }}
      >
        <Icon name="trophy" size={36} />
        <span>
          <span className="ach-toast-kicker">Achievement unlocked</span>
          <span className="ach-toast-name">{a.name}</span>
          <span className="ach-toast-desc" id="ach-toast-desc">
            {a.desc}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="ach-toast-x"
        aria-label="Dismiss"
        onClick={() => {
          dismissToast();
          setHolding(false);
        }}
      >
        <span aria-hidden="true">✕</span>
      </button>
    </div>,
    document.body,
  );
}
