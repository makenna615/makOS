import { memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { RANK_LABEL, SUIT_SYMBOL, type Card } from '../games/solitaire';
import { CARD_BACKS, cardBackImage, type CardBackId } from '../games/solitaireBacks';

/** Shared by the card games (Solitaire and Spider): card faces and backs, the Deck… box, the Game menu and dialogs. */

/** Whether the table shows small cards (the 470px container query in solitaire.css), for copies drawn outside it. */
export const SMALL_CARDS_WIDTH = 470;
export const usesSmallCards = (stage: HTMLElement | null) => !!stage && stage.clientWidth <= SMALL_CARDS_WIDTH;

// ---------- Card faces ----------
/** Pip positions (x, y as % of the card) for 2–10, classic layout. Pips below the middle are drawn upside down. */
const L = 28;
const C = 50;
const R = 72;
const PIPS: Record<number, [number, number][]> = {
  2: [[C, 18], [C, 82]],
  3: [[C, 18], [C, 50], [C, 82]],
  4: [[L, 18], [R, 18], [L, 82], [R, 82]],
  5: [[L, 18], [R, 18], [C, 50], [L, 82], [R, 82]],
  6: [[L, 18], [R, 18], [L, 50], [R, 50], [L, 82], [R, 82]],
  7: [[L, 18], [R, 18], [C, 34], [L, 50], [R, 50], [L, 82], [R, 82]],
  8: [[L, 18], [R, 18], [C, 34], [L, 50], [R, 50], [C, 66], [L, 82], [R, 82]],
  9: [[L, 18], [R, 18], [L, 39], [R, 39], [C, 50], [L, 61], [R, 61], [L, 82], [R, 82]],
  10: [[L, 18], [R, 18], [C, 29], [L, 39], [R, 39], [L, 61], [R, 61], [C, 71], [L, 82], [R, 82]],
};

/**
 * A card's printed face. Memoized on suit and rank (a 7♠ always looks the same), so moving or selecting cards
 * doesn't redraw every face on the table.
 */
export const CardFace = memo(CardFaceArt, (a, b) => a.card.suit === b.card.suit && a.card.rank === b.card.rank);

function CardFaceArt({ card }: { card: Pick<Card, 'suit' | 'rank'> }) {
  const suit = SUIT_SYMBOL[card.suit];
  const label = RANK_LABEL[card.rank];
  // The printed symbols are hidden from screen readers; the card's button carries its full name instead.
  return (
    <span className="pc-face" aria-hidden="true">
      <span className="pc-corner">
        {label}
        <br />
        {suit}
      </span>
      <span className="pc-corner is-bottom">
        {label}
        <br />
        {suit}
      </span>
      {card.rank === 1 && <span className="pc-ace">{suit}</span>}
      {card.rank > 10 && (
        <span className="pc-court">
          <span className="pc-court-rank">{label}</span>
          <span className="pc-court-suit">{suit}</span>
        </span>
      )}
      {card.rank > 1 && card.rank <= 10 && (
        <span className="pc-pips">
          {PIPS[card.rank]!.map(([x, y], i) => (
            <span key={i} className={`pc-pip${y > 50 ? ' is-flipped' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}>
              {suit}
            </span>
          ))}
        </span>
      )}
      {/* Small cards (phones) swap the pips for one big suit. */}
      <span className="pc-big">{card.rank > 10 ? label : suit}</span>
    </span>
  );
}

/**
 * The makOS logo on a card back, as one shared image (public/card-logo.svg) rather than a drawing inside every card:
 * a table can show 60 backs at once. Hidden by CSS when a picture back is chosen (Game › Deck…).
 */
export const CardBack = memo(function CardBack() {
  return <span className="pc-back-art" />;
});

// ---------- Keyboard ----------
/** Arrow keys move focus to the nearest card or slot (anything with data-nav) in that direction. */
export function moveFocus(root: HTMLElement | null, from: HTMLElement, key: string) {
  const all = [...(root?.querySelectorAll<HTMLElement>('[data-nav]') ?? [])];
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + Math.min(a.height / 2, 20);
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of all) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    const dx = b.left + b.width / 2 - ax;
    const dy = b.top + Math.min(b.height / 2, 20) - ay;
    const forward = key === 'ArrowRight' ? dx : key === 'ArrowLeft' ? -dx : key === 'ArrowDown' ? dy : -dy;
    const side = key === 'ArrowRight' || key === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx);
    if (forward <= 2) continue;
    const score = forward + side * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  best?.focus();
}

// ---------- Game menu ----------
/** A game's drop-down menu (WAI-ARIA menu pattern): arrow keys move, Enter picks, Escape closes. */
export function GameMenuList({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!ref.current?.contains(t) && !t.closest('.sol-menu-button')) onClose();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [onClose]);

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => {
      event.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    if (event.key === 'ArrowDown') go(i + 1);
    else if (event.key === 'ArrowUp') go(i - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(items.length - 1);
    else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return (
    <ul className="sol-menu" role="menu" aria-label={label} ref={ref} onKeyDown={onKeyDown}>
      {children}
    </ul>
  );
}

export function MenuItem({ children, shortcut, disabled, popup, onClick }: { children: ReactNode; shortcut?: string; disabled?: boolean; popup?: boolean; onClick: () => void }) {
  return (
    <li role="none">
      <button type="button" role="menuitem" tabIndex={-1} aria-disabled={disabled || undefined} aria-haspopup={popup ? 'dialog' : undefined} onClick={() => !disabled && onClick()}>
        <span className="sol-check" aria-hidden="true" />
        {children}
        {shortcut && (
          <>
            {' '}
            <kbd>{shortcut}</kbd>
          </>
        )}
      </button>
    </li>
  );
}

export function MenuRadio({ children, checked, onClick }: { children: ReactNode; checked: boolean; onClick: () => void }) {
  return (
    <li role="none">
      <button type="button" role="menuitemradio" aria-checked={checked} tabIndex={-1} onClick={onClick}>
        <span className="sol-check" aria-hidden="true">
          {checked ? '●' : ''}
        </span>
        {children}
      </button>
    </li>
  );
}

export function MenuCheck({ children, checked, onClick }: { children: ReactNode; checked: boolean; onClick: () => void }) {
  return (
    <li role="none">
      <button type="button" role="menuitemcheckbox" aria-checked={checked} tabIndex={-1} onClick={onClick}>
        <span className="sol-check" aria-hidden="true">
          {checked ? '✓' : ''}
        </span>
        {children}
      </button>
    </li>
  );
}

export const MenuSeparator = () => <li role="separator" className="sol-sep" />;

// ---------- Dialogs ----------
/** A small game message box (alertdialog) with one or two buttons; the first is focused. */
export function GameMessage({
  title,
  children,
  yes,
  no,
  onYes,
  onNo,
}: {
  title: string;
  children: ReactNode;
  yes: string;
  no?: string;
  onYes: () => void;
  onNo?: () => void;
}) {
  const yesRef = useRef<HTMLButtonElement>(null);
  useEffect(() => yesRef.current?.focus(), []);
  return (
    <div className="sol-dialog" role="alertdialog" aria-labelledby="sol-dialog-title" aria-describedby="sol-dialog-body">
      <p id="sol-dialog-title" className="sol-dialog-title">
        {title}
      </p>
      <p id="sol-dialog-body">{children}</p>
      <div className="sol-dialog-actions">
        <button ref={yesRef} type="button" className="btn btn-primary" onClick={onYes}>
          {yes}
        </button>
        {no && onNo && (
          <button type="button" className="btn" onClick={onNo}>
            {no}
          </button>
        )}
      </div>
    </div>
  );
}

/** Game › Deck…: pick a card back (a radio group of pictures), like the classic "Select Card Back" box. */
export function DeckDialog({ current, onClose }: { current: CardBackId; onClose: (back?: CardBackId) => void }) {
  const [choice, setChoice] = useState<CardBackId>(current);
  const ref = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    gridRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, []);

  const pick = (id: CardBackId, focus: boolean) => {
    setChoice(id);
    if (focus) gridRef.current?.querySelector<HTMLElement>(`[data-back="${id}"]`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // close the dialog, not the window
      onClose();
      return;
    }
    if (event.key === 'Tab') {
      // Keep focus inside the dialog while it's open.
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('[tabindex="0"], button:not([tabindex])') ?? [])];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length];
      if (next) {
        event.preventDefault();
        next.focus();
      }
      return;
    }
    const onTile = (event.target as HTMLElement).dataset.back !== undefined;
    if (!onTile) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      onClose(choice);
      return;
    }
    const cols = gridRef.current ? getComputedStyle(gridRef.current).gridTemplateColumns.split(' ').length : 4;
    const step = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols } as Record<string, number>)[event.key];
    if (step) {
      event.preventDefault();
      event.stopPropagation();
      const i = CARD_BACKS.findIndex((b) => b.id === choice);
      pick(CARD_BACKS[(i + step + CARD_BACKS.length) % CARD_BACKS.length]!.id, true);
    }
  };

  return (
    <div className="sol-modal">
      {/* The dialog handles its own keys: arrows move between backs, Enter = OK, Escape = Cancel, Tab stays inside. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div className="sol-dialog sol-deck" role="dialog" aria-modal="true" aria-labelledby="sol-deck-title" ref={ref} onKeyDown={onKeyDown}>
        <p id="sol-deck-title" className="sol-dialog-title">
          Select Card Back
        </p>
        <div className="sol-deck-grid" role="radiogroup" aria-labelledby="sol-deck-title" ref={gridRef}>
          {CARD_BACKS.map((b) => {
            const image = cardBackImage(b.id);
            const checked = b.id === choice;
            return (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                data-back={b.id}
                className="sol-deck-tile"
                onClick={() => pick(b.id, false)}
                onDoubleClick={() => onClose(b.id)}
              >
                <span className={`pc is-back${image ? ' has-art' : ''}`} style={image ? ({ '--back-img': image } as CSSProperties) : undefined} aria-hidden="true">
                  <CardBack />
                </span>
                <span className="sol-deck-name">{b.name}</span>
              </button>
            );
          })}
        </div>
        <div className="sol-dialog-actions">
          <button type="button" className="btn btn-primary" onClick={() => onClose(choice)}>
            OK
          </button>
          <button type="button" className="btn" onClick={() => onClose()}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
