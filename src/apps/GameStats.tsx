import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { KeyboardEvent, ReactNode } from 'react';
import { Icon } from '../components/Icons';
import { dateText, streakText, timeText, winPercent, type Best, type GameStats } from '../games/stats';

export interface StatsTile {
  label: string;
  value: string;
}
export interface StatsRow {
  label: string;
  value: string;
  note?: string;
}

interface StatsDialogProps {
  /** Where the box opens: the game's window (or phone sheet), so it covers the whole window. */
  host: HTMLElement;
  title: string;
  icon: Parameters<typeof Icon>[0]['name'];
  /** Variants (Draw One / Draw Three, difficulties, levels), shown as tabs. */
  tabs?: { id: string; label: string }[];
  tab?: string;
  onTab?: (id: string) => void;
  tiles: StatsTile[];
  rows?: StatsRow[];
  children?: ReactNode;
  /** The game's name in the reset question ("Reset all Spider statistics?"). */
  game: string;
  onReset: () => void;
  onClose: () => void;
}

/**
 * A game's Statistics box, like the classic Windows games': played, win %, streaks and bests, with tabs for each
 * variant and a Reset button (after a confirmation). Styled per theme: an XP dialog, a macOS sheet, a HUD panel.
 */
export function StatsDialog({ host, title, icon, tabs, tab, onTab, tiles, rows, children, game, onReset, onClose }: StatsDialogProps) {
  const [confirming, setConfirming] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // close the box, not the window
      if (confirming) setConfirming(false);
      else onClose();
      return;
    }
    // The game's own shortcuts (F2, arrows…) wait while the box is open.
    event.stopPropagation();
    if (event.key === 'Tab') {
      // Keep focus inside the box.
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('button:not([tabindex="-1"])') ?? [])];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length];
      if (next) {
        event.preventDefault();
        next.focus();
      }
      return;
    }
    if (tabs && onTab && (event.target as HTMLElement).getAttribute('role') === 'tab') {
      const i = tabs.findIndex((t) => t.id === tab);
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      const to = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : step ? (i + step + tabs.length) % tabs.length : -1;
      if (to >= 0) {
        event.preventDefault();
        onTab(tabs[to]!.id);
        ref.current?.querySelector<HTMLElement>(`[data-tab="${tabs[to]!.id}"]`)?.focus();
      }
    }
  };

  const panel = (
    <>
      <div className="st-tiles">
        {tiles.map((t) => (
          <div key={t.label} className="st-tile">
            <strong>{t.value}</strong>
            <span>{t.label}</span>
          </div>
        ))}
      </div>
      {rows && rows.length > 0 && (
        <dl className="st-rows">
          {rows.map((r) => (
            <div key={r.label}>
              <dt>{r.label}</dt>
              <dd>
                {r.value}
                {r.note && <small>{r.note}</small>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </>
  );

  return createPortal(
    <div className="st-overlay">
      {/* The box handles its own keys: Escape closes it, Tab stays inside, arrows switch tabs. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div className="st-dialog" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} ref={ref} onKeyDown={onKeyDown}>
        <div className="st-head">
          <Icon name={icon} size={20} />
          <h2 id={`${id}-title`}>{title}</h2>
          <button type="button" className="st-x" aria-label="Close statistics" onClick={onClose}>
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="st-body">
          {tabs ? (
            <>
              <div className="st-tabs" role="tablist" aria-label="Variant">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`${id}-tab-${t.id}`}
                    data-tab={t.id}
                    aria-selected={t.id === tab}
                    aria-controls={`${id}-panel`}
                    tabIndex={t.id === tab ? 0 : -1}
                    onClick={() => onTab?.(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
                {panel}
              </div>
            </>
          ) : (
            panel
          )}
          {confirming ? (
            <div className="st-confirm" role="group" aria-labelledby={`${id}-confirm`}>
              <p id={`${id}-confirm`}>Reset all {game} statistics? This can&apos;t be undone.</p>
              <div className="st-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    onReset();
                    setConfirming(false);
                    closeRef.current?.focus();
                  }}
                >
                  Reset
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="st-actions">
              <button type="button" className="btn" onClick={() => setConfirming(true)}>
                Reset
              </button>
              <button ref={closeRef} type="button" className="btn btn-primary" onClick={onClose}>
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    host,
  );
}

/** The window (or phone sheet) a game is in, for StatsDialog's host. */
export const statsHost = (root: HTMLElement | null) => (root?.closest<HTMLElement>('.window, .mobile-sheet') ?? root ?? document.body);

/** The four headline tiles every game shows. */
export function standardTiles(s: GameStats): StatsTile[] {
  return [
    { label: 'Played', value: String(s.played) },
    { label: 'Win %', value: `${winPercent(s)}%` },
    { label: 'Current streak', value: streakText(s.streak) },
    { label: 'Best streak', value: String(s.bestStreak) },
  ];
}

/** A "best" row: the value and the day it was set, or a dash if there isn't one yet. */
export function bestRow(label: string, best: Best | null, format: (n: number) => string = (n) => n.toLocaleString()): StatsRow {
  return best ? { label, value: format(best.value), note: dateText(best.date) || undefined } : { label, value: '–' };
}

export { timeText };
