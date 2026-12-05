import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { REDUCED_MOTION_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { cardName, isRed, type Suit } from '../games/solitaire';
import { DEFAULT_BACK, cardBackImage, isCardBackId, type CardBackId } from '../games/solitaireBacks';
import {
  canDealRow,
  canPickUp,
  dealRow,
  dealSpider,
  dealsLeft,
  findMoves,
  isSpiderWon,
  moveRun,
  parseSavedSpider,
  undoTo,
  type Completion,
  type SpiderCard,
  type SpiderMove,
  type SpiderResult,
  type SpiderState,
  type SpiderSuits,
} from '../games/spider';
import { startFireworks } from '../games/fireworks';
import { noteCardResult, unlock } from '../achievements/achievements';
import { readStats, recordGame, resetStats } from '../games/stats';
import { StatsDialog, bestRow, standardTiles, statsHost } from './GameStats';
import { CardBack, CardFace, DeckDialog, GameMenuList, GameMessage, MenuItem, MenuRadio, MenuSeparator, moveFocus, usesSmallCards } from './cards';

// ---------- Saved options and game ----------
const PREFS_KEY = 'makos:spider';
const GAME_KEY = 'makos:spider-game';
interface Prefs {
  suits: SpiderSuits;
  back: CardBackId;
}
function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
    // The card back starts out as Solitaire's, so both games share a deck until one is changed.
    const solitaire = JSON.parse(localStorage.getItem('makos:solitaire') ?? '{}') as Record<string, unknown>;
    return {
      suits: raw.suits === 2 || raw.suits === 4 ? raw.suits : 1,
      back: isCardBackId(raw.back) ? raw.back : isCardBackId(solitaire.back) ? solitaire.back : DEFAULT_BACK,
    };
  } catch {
    return { suits: 1, back: DEFAULT_BACK };
  }
}
function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* options just aren't remembered */
  }
}
/** A game left unfinished last time, if there is a valid one. */
function readSavedGame(): SpiderState | null {
  try {
    const game = parseSavedSpider(JSON.parse(localStorage.getItem(GAME_KEY) ?? 'null'));
    return game && !isSpiderWon(game) ? game : null;
  } catch {
    return null;
  }
}
function saveGame(game: SpiderState | null) {
  try {
    if (game) localStorage.setItem(GAME_KEY, JSON.stringify(game));
    else localStorage.removeItem(GAME_KEY);
  } catch {
    /* the game just won't be resumed */
  }
}

// ---------- Layout ----------
const DOWN_STEP = 0.16; // offsets between stacked cards, in card widths
const UP_STEP = 0.3;
/** Each overlapped face-up card shows at least this much, so it's a comfortable tap target. */
const MIN_STRIP_PX = 25;
/** Face-down cards can close up to this much when a long column needs to fit. */
const MIN_DOWN_PX = 4;

/**
 * Card spacing for one column, in card widths. Long columns close up to fit above the bottom row, like the
 * original: face-down cards first, then face-up ones, but never below a comfortable tap target (beyond that the
 * table scrolls).
 */
function columnSteps(pile: SpiderCard[], upStep: number, cw: number, room: number) {
  const covered = pile.slice(0, -1);
  const downs = covered.filter((c) => !c.up).length;
  const ups = covered.length - downs;
  let down = DOWN_STEP;
  let up = upStep;
  if (!cw || room <= 0 || (downs * down + ups * up) * cw <= room) return { down, up };
  if (downs) down = Math.max(MIN_DOWN_PX / cw, Math.min(DOWN_STEP, (room / cw - ups * up) / downs));
  if (ups && (downs * down + ups * up) * cw > room) up = Math.max(MIN_STRIP_PX / cw, (room / cw - downs * down) / ups);
  return { down, up };
}
const SUIT_LABEL: Record<SpiderSuits, string> = { 1: 'One suit', 2: 'Two suits', 4: 'Four suits' };

interface Selection {
  col: number;
  index: number;
}
interface Drag extends Selection {
  cards: SpiderCard[];
  /** Spacing between the dragged cards, in card widths (as on the table). */
  step: number;
  width: number;
  radius: string;
  /** Phones show simplified small cards; the dragged copy matches. */
  small: boolean;
}
/** A card flying somewhere (dealt from the deck, or a finished run going to the completed pile). */
interface Flight {
  card: SpiderCard;
  from: DOMRect;
  /** The theme's card corner radius (the copy lives outside the app, so it can't inherit it). */
  radius: string;
  /** Phones show simplified small cards; the flying copy matches. */
  small: boolean;
}
type Phase = 'play' | 'celebrate' | 'ask' | 'done';

/** The order the opening hand is dealt in: across the columns, row by row, like dealing round a table. */
const openingOrder = (game: SpiderState) => {
  const ids: number[] = [];
  const most = Math.max(...game.tableau.map((p) => p.length));
  for (let row = 0; row < most; row++) for (const pile of game.tableau) if (pile[row]) ids.push(pile[row]!.id);
  return ids;
};

const runText = (cards: SpiderCard[]) => `${cardName(cards[0]!)}${cards.length > 1 ? ` and ${cards.length - 1} more` : ''}`;

interface TableauCardProps {
  card: SpiderCard;
  col: number;
  index: number;
  /** Cards on top of this one (for its spoken name). */
  above: number;
  t: number;
  selected: boolean;
  pressed: boolean;
  dragging: boolean;
  hint: boolean;
  backClass: string;
}

/**
 * One card on the table. Memoized, and clicks and drags are handled once for the whole table (by data-col /
 * data-index), so a move or a selection only redraws the cards that changed.
 */
const TableauCard = memo(function TableauCard({ card, col, index, above, t, selected, pressed, dragging, hint, backClass }: TableauCardProps) {
  return (
    <span className="sol-stack" style={{ '--t': t } as CSSProperties}>
      {card.up ? (
        <button
          type="button"
          data-nav=""
          data-card={card.id}
          data-col={col}
          data-index={index}
          className={`pc${isRed(card) ? ' is-red' : ''}${selected ? ' is-selected' : ''}${dragging ? ' is-dragging' : ''}${hint ? ' is-hint' : ''}`}
          aria-pressed={pressed}
        >
          <span className="visually-hidden">{`${cardName(card)}, column ${col + 1}${above ? `, with ${above} card${above > 1 ? 's' : ''} on top` : ''}`}</span>
          <CardFace card={card} />
        </button>
      ) : (
        <span data-card={card.id} className={`pc is-back${backClass}`} aria-hidden="true">
          <CardBack />
        </span>
      )}
    </span>
  );
});

/** Spider solitaire, in the spirit of the classic desktop game. */
export function Spider() {
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const [resumed] = useState(readSavedGame);
  const [game, setGame] = useState<SpiderState>(() => resumed ?? dealSpider(prefs.suits));
  const [history, setHistory] = useState<SpiderState[]>([]);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [phase, setPhase] = useState<Phase>('play');
  const [menuOpen, setMenuOpen] = useState(false);
  const [deckOpen, setDeckOpen] = useState(false);
  const [noDeal, setNoDeal] = useState(false);
  const [announce, setAnnounce] = useState(resumed ? 'Welcome back: your last game is where you left it.' : '');
  /** The current "Show a move" suggestion (n counts presses, to cycle through them); showing turns the highlight off after a moment. */
  const [hint, setHint] = useState<{ move: SpiderMove | null; n: number; showing: boolean } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [fit, setFit] = useState({ avail: 0, cw: 0 });
  /** Game › Statistics…: where the box opens (the window), the tab shown, and a counter to redraw after Reset. */
  const [stats, setStats] = useState<{ host: HTMLElement; suits: SpiderSuits; version: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const stockRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const flightsRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const suppressClick = useRef(false);
  /** Cards to slide in from the deck after the next render (a new game or a dealt row). */
  const dealFrom = useRef<{ ids: number[]; from: DOMRect; stagger: number } | null>(null);
  /** How many completed runs are still flying to the pile (those top cards stay hidden until they land). */
  const [landing, setLanding] = useState(0);

  const won = phase !== 'play';
  const animate = !reducedMotion;

  // Keep the game in progress, so closing the window doesn't lose it. A won game is cleared.
  useEffect(() => {
    saveGame(isSpiderWon(game) ? null : game);
  }, [game]);

  // ---------- Fitting long columns in the window ----------
  useEffect(() => {
    const stage = stageRef.current;
    const table = tableRef.current;
    if (!stage || !table || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const col = table.querySelector<HTMLElement>('.sol-col');
      const pad = parseFloat(getComputedStyle(table).paddingTop) || 8;
      const avail = stage.clientHeight - (bottomRef.current?.offsetHeight ?? 0) - pad * 3;
      setFit((f) => (f.avail === avail && f.cw === (col?.offsetWidth ?? 0) ? f : { avail, cw: col?.offsetWidth ?? 0 }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    measure();
    return () => observer.disconnect();
  }, []);

  // ---------- Animations ----------
  const stockRect = () => (stockRef.current ?? bottomRef.current)?.getBoundingClientRect() ?? null;

  // A new game opening in a fresh window is dealt out of the deck too (a resumed one just appears).
  useLayoutEffect(() => {
    const from = stockRef.current?.getBoundingClientRect();
    if (!resumed && from) dealFrom.current = { ids: openingOrder(game), from, stagger: 7 };
    // Once, when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Slide newly dealt cards in from the deck.
  useLayoutEffect(() => {
    const pending = dealFrom.current;
    dealFrom.current = null;
    if (!pending || !animate) return;
    pending.ids.forEach((id, i) => {
      const el = rootRef.current?.querySelector<HTMLElement>(`[data-card="${id}"]`);
      if (!el || typeof el.animate !== 'function') return;
      const to = el.getBoundingClientRect();
      el.animate([{ transform: `translate(${pending.from.left - to.left}px, ${pending.from.top - to.top}px)` }, { transform: 'none' }], {
        duration: 200,
        delay: i * pending.stagger,
        easing: 'ease-out',
        fill: 'backwards',
      });
    });
  });

  // Finished runs fly down to the completed pile, one card after another (Ace first).
  useLayoutEffect(() => {
    if (!flights.length) return;
    const layer = flightsRef.current;
    const pile = doneRef.current?.querySelector<HTMLElement>('.is-landing') ?? doneRef.current;
    if (!layer || !pile) return;
    const to = pile.getBoundingClientRect();
    const els = [...layer.querySelectorAll<HTMLElement>('.pc')];
    let remaining = els.length;
    const finish = () => {
      remaining -= 1;
      if (remaining > 0) return;
      setFlights([]);
      setLanding(0);
    };
    // In case an animation never reports back (e.g. the tab was hidden), land the cards anyway.
    const safety = window.setTimeout(() => {
      remaining = 1;
      finish();
    }, 3000);
    els.forEach((el, i) => {
      const f = flights[i]!;
      const anim = el.animate([{ transform: 'none' }, { transform: `translate(${to.left - f.from.left}px, ${to.top - f.from.top}px)` }], {
        duration: 260,
        delay: (els.length - 1 - i) * 25,
        easing: 'ease-in-out',
        fill: 'forwards',
      });
      anim.onfinish = finish;
      anim.oncancel = finish;
    });
    return () => window.clearTimeout(safety);
  }, [flights]);

  // ---------- Game flow ----------
  // Like Windows, a game counts once you've made a move. The game in progress is saved, so closing the window
  // doesn't count; dealing a new game over it counts as a loss.
  const inProgress = game.moves > 0 && phase === 'play';
  const newGame = useCallback(
    // A new deal keeps the current game's difficulty (the one checked in the Game menu).
    (suits: SpiderSuits = game.suits) => {
      if (inProgress) {
        recordGame(`spider:${game.suits}`, { won: false });
        noteCardResult(false);
      }
      const next = dealSpider(suits);
      const from = (stockRef.current ?? bottomRef.current)?.getBoundingClientRect();
      if (from) dealFrom.current = { ids: openingOrder(next), from, stagger: 7 };
      setGame(next);
      setHistory([]);
      setSelected(null);
      setHint(null);
      setFlights([]);
      setLanding(0);
      setPhase('play');
      setNoDeal(false);
      setAnnounce(`New game dealt: ${SUIT_LABEL[suits].toLowerCase()}.`);
    },
    [inProgress, game.suits],
  );

  /** Applies a move or deal, with undo, completed runs and the win. */
  const commit = (result: SpiderResult | null, message: string) => {
    if (!result) return false;
    const { state: next, completed } = result;
    if (completed.length) {
      // Like Windows, a completed suit can't be taken back.
      setHistory([]);
      if (animate) flyHome(completed);
    } else {
      setHistory((h) => [...h.slice(-199), game]);
    }
    setGame(next);
    setSelected(null);
    setHint(null);
    const done = completed.length ? ` Completed a run of ${completed[0]!.cards[0]!.suit}! +100.` : '';
    setAnnounce(`${message}${done}`);
    if (isSpiderWon(next)) {
      recordGame(`spider:${next.suits}`, { won: true, score: next.score, moves: next.moves });
      unlock('arachnophile');
      if (next.suits === 4) unlock('eight-legs');
      noteCardResult(true);
      setPhase(animate ? 'celebrate' : 'ask');
      setAnnounce(`You won, with a score of ${next.score.toLocaleString()} in ${next.moves} moves!`);
    }
    return true;
  };

  /** Starts the completed-run animation: each card from where it is now (or the deck, if it was just dealt). */
  const flyHome = (completed: Completion[]) => {
    if (typeof Element.prototype.animate !== 'function') return;
    const fallback = stockRect();
    const radius = (rootRef.current ? getComputedStyle(rootRef.current).getPropertyValue('--card-radius').trim() : '') || '6px';
    const small = usesSmallCards(stageRef.current);
    const list: Flight[] = [];
    for (const run of completed) {
      for (const card of run.cards) {
        const el = rootRef.current?.querySelector<HTMLElement>(`[data-card="${card.id}"]`);
        const from = el?.getBoundingClientRect() ?? fallback;
        if (from) list.push({ card, from, radius, small });
      }
    }
    setLanding(completed.length);
    setFlights(list);
  };

  const tryMove = (from: Selection, to: number) => {
    const cards = game.tableau[from.col]!.slice(from.index);
    return commit(moveRun(game, { ...from, to }), `Moved ${runText(cards)} to column ${to + 1}.`);
  };

  const deal = () => {
    if (won) return;
    if (!game.stock.length) {
      setAnnounce('There are no more cards to deal.');
      return;
    }
    if (!canDealRow(game)) {
      setNoDeal(true); // like Windows: a message box, since every column needs a card first
      return;
    }
    const from = stockRect();
    const result = dealRow(game);
    if (from && result) dealFrom.current = { ids: game.stock.slice(-10).reverse().map((c) => c.id), from, stagger: 30 };
    commit(result, `Dealt a new row. ${dealsLeft(result?.state ?? game)} left.`);
  };

  const undo = () => {
    if (won || !history.length) return;
    setGame(undoTo(game, history[history.length - 1]!));
    setHistory((h) => h.slice(0, -1));
    setSelected(null);
    setHint(null);
    setAnnounce('Undid the last move.');
  };

  /** "Show a move": highlights the next suggestion each time; with none left, points at the deck. */
  const showMove = () => {
    if (won) return;
    const moves = findMoves(game);
    const n = hint ? hint.n + 1 : 0;
    if (!moves.length) {
      setHint({ move: null, n, showing: true });
      setAnnounce(canDealRow(game) ? 'No moves left. Try dealing a new row from the deck.' : game.stock.length ? 'No moves left. Fill the empty columns, then deal a new row.' : 'There are no more moves.');
      return;
    }
    const move = moves[n % moves.length]!;
    setHint({ move, n, showing: true });
    const pile = game.tableau[move.col]!;
    const top = game.tableau[move.to]![game.tableau[move.to]!.length - 1];
    setAnnounce(
      `Try moving ${runText(pile.slice(move.index))} in column ${move.col + 1} ${top ? `onto the ${cardName(top)} in column ${move.to + 1}` : `to empty column ${move.to + 1}`}.`,
    );
  };

  // The highlight fades after a moment, like the original's flash.
  useEffect(() => {
    if (!hint?.showing) return;
    const timer = window.setTimeout(() => setHint((h) => (h === hint ? { ...h, showing: false } : h)), 1800);
    return () => window.clearTimeout(timer);
  }, [hint]);

  // ---------- Clicking ----------
  const activate = (col: number, index: number | null) => {
    if (won) return;
    if (selected && selected.col !== col && tryMove(selected, col)) return;
    if (index === null) {
      setSelected(null);
      return;
    }
    if (selected && selected.col === col && selected.index === index) {
      setSelected(null);
      return;
    }
    if (!canPickUp(game, col, index)) {
      setSelected(null);
      setAnnounce('Only cards of one suit, in order, can be moved together.');
      return;
    }
    setSelected({ col, index });
    setAnnounce(`Selected ${runText(game.tableau[col]!.slice(index))}. Choose where to move it.`);
  };

  // ---------- Drag and drop ----------
  const onCardPointerDown = (event: ReactPointerEvent<HTMLElement>, cardEl: HTMLElement, col: number, index: number) => {
    if (event.button !== 0 || won || !canPickUp(game, col, index)) return;
    const cards = game.tableau[col]!.slice(index);
    const rect = cardEl.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    const onMove = (e: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
        dragging = true;
        const radius = rootRef.current ? getComputedStyle(rootRef.current).getPropertyValue('--card-radius').trim() : '';
        setDrag({ col, index, cards, step: upStep, width: rect.width, radius: radius || '6px', small: usesSmallCards(stageRef.current) });
      }
      const ghost = ghostRef.current;
      if (ghost) ghost.style.transform = `translate(${e.clientX - (startX - rect.left)}px, ${e.clientY - (startY - rect.top)}px)`;
    };
    const onUp = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!dragging) return;
      suppressClick.current = true;
      setDrag(null);
      const drop = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drop]');
      const to = drop ? Number(drop.dataset.drop) : NaN;
      if (Number.isInteger(to)) tryMove({ col, index }, to);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Place the drag ghost over the picked-up cards as soon as it appears.
  useEffect(() => {
    if (!drag) return;
    const ghost = ghostRef.current;
    const source = rootRef.current?.querySelector<HTMLElement>('.pc.is-dragging');
    if (ghost && source) {
      const r = source.getBoundingClientRect();
      ghost.style.transform = `translate(${r.left}px, ${r.top}px)`;
    }
  }, [drag]);

  /** The card (or empty column) a table event happened on, from its data-col / data-index. */
  const tableTarget = (target: EventTarget) => {
    const el = (target as HTMLElement).closest<HTMLElement>('[data-col]');
    if (!el) return null;
    const col = Number(el.dataset.col);
    const index = el.dataset.index === undefined ? null : Number(el.dataset.index);
    return Number.isInteger(col) ? { col, index: index !== null && Number.isInteger(index) ? index : null } : null;
  };
  const onTableClick = (event: MouseEvent) => {
    const hit = tableTarget(event.target);
    if (!hit || consumeDragClick()) return;
    activate(hit.col, hit.index);
  };
  const onTablePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const hit = tableTarget(event.target);
    if (!hit || hit.index === null) return;
    const card = (event.target as HTMLElement).closest<HTMLElement>('button.pc');
    if (card) onCardPointerDown(event, card, hit.col, hit.index);
  };

  /** A drag ends with a click on the card it started from; that click shouldn't also select it. */
  const consumeDragClick = () => {
    const was = suppressClick.current;
    suppressClick.current = false;
    return was;
  };

  // ---------- Celebration ----------
  useEffect(() => {
    if (phase !== 'celebrate') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stop = startFireworks(canvas, () => setPhase('ask'));
    const end = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      setPhase('ask');
    };
    window.addEventListener('keydown', end, { capture: true });
    canvas.addEventListener('pointerdown', end);
    return () => {
      stop();
      window.removeEventListener('keydown', end, { capture: true });
      canvas.removeEventListener('pointerdown', end);
    };
  }, [phase]);

  // ---------- Statistics (Game › Statistics…, F4) ----------
  const openStats = () => {
    setMenuOpen(false);
    setStats({ host: statsHost(rootRef.current), suits: game.suits, version: 0 });
  };
  const closeStats = () => {
    setStats(null);
    menuButtonRef.current?.focus();
  };

  // ---------- Keyboard ----------
  // Shortcuts work whenever the Spider window is active, like the classic game: F2 new game, Ctrl+Z undo,
  // D deal a row, M show a move.
  const onShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const root = rootRef.current;
    const container = root?.closest('.window, .mobile-sheet') ?? root;
    const active = document.activeElement;
    if (!root || !container || !active || !(container === active || container.contains(active))) return;
    if (deckOpen || noDeal || menuOpen || stats || event.altKey) return;
    const ctrl = event.ctrlKey || event.metaKey;
    if (event.key === 'F2') {
      event.preventDefault();
      newGame();
    } else if (event.key === 'F4') {
      event.preventDefault();
      openStats();
    } else if (ctrl && (event.key === 'z' || event.key === 'Z')) {
      event.preventDefault();
      undo();
    } else if (!ctrl && (event.key === 'd' || event.key === 'D')) {
      event.preventDefault();
      deal();
    } else if (!ctrl && (event.key === 'm' || event.key === 'M')) {
      event.preventDefault();
      showMove();
    }
  });
  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => onShortcut(event);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && selected) {
      event.stopPropagation(); // clear the selection rather than closing the window
      setSelected(null);
      return;
    }
    if (event.key.startsWith('Arrow') && !event.altKey && (event.target as HTMLElement).dataset.nav !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      moveFocus(rootRef.current, event.target as HTMLElement, event.key);
    }
  };

  // ---------- Options ----------
  const closeMenu = () => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  };
  const changeSuits = (suits: SpiderSuits) => {
    const next = { ...prefs, suits };
    setPrefs(next);
    savePrefs(next);
    closeMenu();
    newGame(suits);
  };
  const closeDeck = (back?: CardBackId) => {
    setDeckOpen(false);
    if (back && back !== prefs.back) {
      const next = { ...prefs, back };
      setPrefs(next);
      savePrefs(next);
    }
    menuButtonRef.current?.focus();
  };
  const backImage = cardBackImage(prefs.back);
  const backClass = backImage ? ' has-art' : '';

  // ---------- Render ----------
  const hinted = hint?.showing ? hint.move : null;
  const upStep = fit.cw ? Math.max(UP_STEP, MIN_STRIP_PX / fit.cw) : UP_STEP;
  const left = dealsLeft(game);
  const shownDone = game.completed.length - landing;

  return (
    // The keydown handler implements the game's shortcuts (arrows, Escape) for everything inside it.
    // tabIndex: after "No" at the end of a game, focus rests here so the shortcuts still work.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="app solitaire spider" ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown} style={backImage ? ({ '--back-img': backImage } as CSSProperties) : undefined}>
      <div className="sol-menubar">
        <button ref={menuButtonRef} type="button" className="sol-menu-button" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
          Game
        </button>
        {menuOpen && (
          <GameMenuList label="Game" onClose={closeMenu}>
            <MenuItem shortcut="F2" onClick={() => {
              closeMenu();
              newGame();
            }}>
              Deal
            </MenuItem>
            <MenuItem shortcut="D" disabled={won || !game.stock.length} onClick={() => {
              closeMenu();
              deal();
            }}>
              Deal next row
            </MenuItem>
            <MenuItem shortcut="Ctrl+Z" disabled={won || !history.length} onClick={() => {
              closeMenu();
              undo();
            }}>
              Undo
            </MenuItem>
            <MenuItem shortcut="M" disabled={won} onClick={() => {
              closeMenu();
              showMove();
            }}>
              Show a move
            </MenuItem>
            <MenuItem popup shortcut="F4" onClick={openStats}>
              Statistics…
            </MenuItem>
            <MenuItem popup onClick={() => {
              setMenuOpen(false);
              setDeckOpen(true);
            }}>
              Deck…
            </MenuItem>
            <MenuSeparator />
            <MenuRadio checked={game.suits === 1} onClick={() => changeSuits(1)}>
              One suit (easy)
            </MenuRadio>
            <MenuRadio checked={game.suits === 2} onClick={() => changeSuits(2)}>
              Two suits (medium)
            </MenuRadio>
            <MenuRadio checked={game.suits === 4} onClick={() => changeSuits(4)}>
              Four suits (difficult)
            </MenuRadio>
          </GameMenuList>
        )}
        <span className="sol-hint">
          <span className="sol-hint-mouse">Drag or click cards · same-suit runs move together · click the deck to deal a row</span>
          <span className="sol-hint-touch">Tap a card, then where it goes · tap the deck to deal</span>
        </span>
      </div>

      <div className="sol-stage" ref={stageRef}>
        <div className="sol-table" ref={tableRef}>
          {/* Clicks and drags on cards are handled here, for all of them at once; each card is a real button, so
              keyboard users press it with Enter or Space and the click reaches this handler too. */}
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div className="sol-row is-tableau spider-tableau" onClick={onTableClick} onPointerDown={onTablePointerDown}>
            {game.tableau.map((pile, col) => {
              const steps = columnSteps(pile, upStep, fit.cw, fit.avail - fit.cw * 1.4);
              let offset = 0;
              const items = pile.map((card, i) => {
                const t = offset;
                if (i < pile.length - 1) offset += card.up ? steps.up : steps.down;
                return { card, i, t };
              });
              const isHintTarget = hinted?.to === col;
              return (
                <div key={col} className="sol-col" data-drop={col} style={{ '--stack': offset } as CSSProperties}>
                  {pile.length === 0 && (
                    <button
                      type="button"
                      data-nav=""
                      data-col={col}
                      className={`pc-empty${isHintTarget ? ' is-hint' : ''}`}
                      aria-label={`Empty column ${col + 1}`}
                    >
                      <span aria-hidden="true" />
                    </button>
                  )}
                  {items.map(({ card, i, t }) => {
                    const inRun = (sel: Selection | null) => !!sel && sel.col === col && i >= sel.index;
                    return (
                      <TableauCard
                        key={card.id}
                        card={card}
                        col={col}
                        index={i}
                        above={pile.length - 1 - i}
                        t={t}
                        selected={inRun(selected)}
                        pressed={!!selected && selected.col === col && selected.index === i}
                        dragging={inRun(drag)}
                        hint={(!!hinted && hinted.col === col && i >= hinted.index) || (isHintTarget && i === pile.length - 1)}
                        backClass={backClass}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>

          <div className="spider-bottom" ref={bottomRef}>
            <div className="spider-done" ref={doneRef} role="img" aria-label={`Completed suits: ${game.completed.length} of 8`}>
              {game.completed.map((suit: Suit, i) => (
                <span
                  key={i}
                  className={`pc${isRed({ suit }) ? ' is-red' : ''}${i >= shownDone ? ' is-landing' : ''}`}
                  style={{ '--i': i } as CSSProperties}
                  aria-hidden="true"
                >
                  <CardFace card={{ suit, rank: 13 }} />
                </span>
              ))}
            </div>
            {game.stock.length > 0 ? (
              <button
                ref={stockRef}
                type="button"
                data-nav=""
                className={`spider-stock${hint?.showing && !hint.move && canDealRow(game) ? ' is-hint' : ''}`}
                style={{ '--n': left } as CSSProperties}
                aria-label={`Deal a new row. ${left} ${left === 1 ? 'deal' : 'deals'} left.`}
                onClick={deal}
              >
                {Array.from({ length: left }, (_, i) => (
                  <span key={i} className={`pc is-back${backClass}`} style={{ '--i': i } as CSSProperties} aria-hidden="true">
                    <CardBack />
                  </span>
                ))}
              </button>
            ) : (
              <span className="spider-stock" aria-hidden="true" />
            )}
          </div>
        </div>

        {phase === 'celebrate' && <canvas ref={canvasRef} className="sol-celebration" aria-hidden="true" />}
        {phase === 'ask' && (
          <GameMessage
            title="Game over"
            yes="Yes"
            no="No"
            onYes={() => newGame()}
            onNo={() => {
              setPhase('done');
              rootRef.current?.focus();
            }}
          >
            {`You won! Score: ${game.score.toLocaleString()} in ${game.moves} moves. Deal again?`}
          </GameMessage>
        )}
        {noDeal && (
          <GameMessage
            title="Spider"
            yes="OK"
            onYes={() => {
              setNoDeal(false);
              stockRef.current?.focus();
            }}
          >
            You can&apos;t deal a new row while there are any empty columns.
          </GameMessage>
        )}
        {deckOpen && <DeckDialog current={prefs.back} onClose={closeDeck} />}
        {stats &&
          (() => {
            const s = readStats(`spider:${stats.suits}`);
            return (
              <StatsDialog
                key={stats.version}
                host={stats.host}
                title="Spider Statistics"
                icon="spider"
                game="Spider"
                tabs={[
                  { id: '1', label: 'One suit' },
                  { id: '2', label: 'Two suits' },
                  { id: '4', label: 'Four suits' },
                ]}
                tab={String(stats.suits)}
                onTab={(id) => setStats({ ...stats, suits: id === '4' ? 4 : id === '2' ? 2 : 1 })}
                tiles={standardTiles(s)}
                rows={[{ label: 'Games won', value: s.won.toLocaleString() }, bestRow('High score', s.highScore), bestRow('Fewest moves', s.fewestMoves)]}
                onReset={() => {
                  resetStats('spider');
                  setStats({ ...stats, version: stats.version + 1 });
                }}
                onClose={closeStats}
              />
            );
          })()}
      </div>

      <p className="sol-status">
        <span className="sol-status-text" role="status">
          {announce}
        </span>
        <span>Score: {game.score.toLocaleString()}</span>
        <span>Moves: {game.moves}</span>
      </p>

      {/* Rendered on the page itself, outside the window: the window is positioned with a CSS transform, which would
          otherwise shift and clip these pointer-following and flying copies. */}
      {drag &&
        createPortal(
          <div
            className={`sol-ghost${drag.small ? ' is-small-cards' : ''}`}
            ref={ghostRef}
            style={{ '--cw': `${drag.width}px`, '--ch': `${drag.width * 1.4}px`, '--card-radius': drag.radius } as CSSProperties}
            aria-hidden="true"
          >
            {drag.cards.map((card, i) => (
              <span key={card.id} className={`pc${isRed(card) ? ' is-red' : ''}`} style={{ '--t': i * drag.step } as CSSProperties}>
                <CardFace card={card} />
              </span>
            ))}
          </div>,
          document.body,
        )}
      {flights.length > 0 &&
        createPortal(
          <div className={`spider-flights${flights[0]?.small ? ' is-small-cards' : ''}`} ref={flightsRef} aria-hidden="true">
            {flights.map(({ card, from, radius }) => (
              <span
                key={card.id}
                className={`pc${isRed(card) ? ' is-red' : ''}`}
                style={{ left: from.left, top: from.top, '--cw': `${from.width}px`, '--ch': `${from.width * 1.4}px`, '--card-radius': radius } as CSSProperties}
              >
                <CardFace card={card} />
              </span>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
