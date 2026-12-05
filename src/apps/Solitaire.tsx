import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { REDUCED_MOTION_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { CardBack, CardFace, DeckDialog, GameMenuList, GameMessage, MenuCheck, MenuItem, MenuRadio, MenuSeparator, moveFocus, usesSmallCards } from './cards';
import {
  autoPlayAll,
  autoToFoundation,
  cardName,
  canRecycle,
  deal,
  displayScore,
  drawFromStock,
  isRed,
  isWon,
  move,
  pickUp,
  winBonus,
  type Card,
  type DrawMode,
  type GameState,
  type Scoring,
  type Source,
  type Target,
} from '../games/solitaire';
import { CARD_BACKS, DEFAULT_BACK, cardBackImage, isCardBackId, type CardBackId } from '../games/solitaireBacks';
import { startCelebration } from '../games/solitaireCelebration';
import { noteCardResult, unlock } from '../achievements/achievements';
import { readStats, recordGame, resetStats } from '../games/stats';
import { StatsDialog, bestRow, standardTiles, statsHost, timeText } from './GameStats';

// ---------- Saved options ----------
const PREFS_KEY = 'makos:solitaire';
interface Prefs {
  draw: DrawMode;
  scoring: Scoring;
  timed: boolean;
  back: CardBackId;
}
const DEFAULT_PREFS: Prefs = { draw: 1, scoring: 'standard', timed: true, back: DEFAULT_BACK };
function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
    return {
      draw: raw.draw === 3 ? 3 : 1,
      scoring: raw.scoring === 'vegas' || raw.scoring === 'none' ? raw.scoring : 'standard',
      timed: raw.timed !== false,
      back: isCardBackId(raw.back) ? raw.back : DEFAULT_BACK,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}
function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* options just aren't remembered */
  }
}

// ---------- Layout ----------
const DOWN_STEP = 0.16; // offsets between stacked tableau cards, in card widths
const UP_STEP = 0.3;
const sameSource = (a: Source | null, b: Source) =>
  !!a && a.pile === b.pile && (a.pile !== 'tableau' || (b.pile === 'tableau' && a.col === b.col && a.index === b.index)) && (a.pile !== 'foundation' || (b.pile === 'foundation' && a.col === b.col));

function parseTarget(el: Element | null): Target | null {
  const drop = el?.closest<HTMLElement>('[data-drop]');
  if (!drop) return null;
  const [pile, col] = drop.dataset.drop!.split(':');
  const n = Number(col);
  if ((pile === 'tableau' || pile === 'foundation') && Number.isInteger(n)) return { pile, col: n };
  return null;
}

interface Drag {
  from: Source;
  cards: Card[];
  dx: number;
  dy: number;
  width: number;
  /** The theme card corner radius (the ghost lives outside the app, so it can't inherit it). */
  radius: string;
  /** Phones show simplified small cards; the ghost matches. */
  small: boolean;
}

type Phase = 'play' | 'celebrate' | 'ask' | 'done';

/** Klondike solitaire, in the spirit of the classic desktop game. */
export function Solitaire() {
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const [game, setGame] = useState<GameState>(() => deal(prefs.draw, prefs.scoring));
  const [history, setHistory] = useState<GameState[]>([]);
  const [selected, setSelected] = useState<Source | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [started, setStarted] = useState(false);
  const [bonus, setBonus] = useState(0);
  const [phase, setPhase] = useState<Phase>('play');
  const [menuOpen, setMenuOpen] = useState(false);
  const [deckOpen, setDeckOpen] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [drag, setDrag] = useState<Drag | null>(null);
  /** Game › Statistics…: where the box opens (the window), the tab shown, and a counter to redraw after Reset. */
  const [stats, setStats] = useState<{ host: HTMLElement; draw: DrawMode; version: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const suppressClick = useRef(false);

  const won = phase !== 'play';

  // Timer: runs from the first move until the game is won.
  useEffect(() => {
    if (!started || won) return;
    const timer = window.setInterval(() => setSeconds((s) => Math.min(32767, s + 1)), 1000);
    return () => window.clearInterval(timer);
  }, [started, won]);

  // Like Windows, a game counts once you've made a move; leaving it unfinished (a new deal) counts as a loss.
  const inProgress = started && phase === 'play';
  const newGame = useCallback((next: Prefs = prefs) => {
    if (inProgress) {
      recordGame(`solitaire:${game.draw}`, { won: false });
      noteCardResult(false);
    }
    setGame(deal(next.draw, next.scoring));
    setHistory([]);
    setSelected(null);
    setSeconds(0);
    setStarted(false);
    setBonus(0);
    setPhase('play');
    setAnnounce('New game dealt.');
  }, [prefs, inProgress, game.draw]);

  // ...and so does closing the window mid-game.
  const unfinished = useRef<DrawMode | null>(null);
  useEffect(() => {
    unfinished.current = inProgress ? game.draw : null;
  }, [inProgress, game.draw]);
  useEffect(() => {
    const pending = unfinished;
    return () => {
      if (pending.current) {
        recordGame(`solitaire:${pending.current}`, { won: false });
        noteCardResult(false);
      }
    };
  }, []);

  const win = useCallback(
    (state: GameState, extra: number, trick = false) => {
      if (phase === 'play') {
        // High scores come from Standard scoring; times from timed games.
        const score = state.scoring === 'standard' ? (displayScore(state, seconds, prefs.timed, bonus + extra) ?? undefined) : undefined;
        recordGame(`solitaire:${state.draw}`, { won: true, score, seconds: prefs.timed ? Math.max(1, seconds) : undefined });
        if (trick) unlock('old-trick');
        else {
          unlock('card-shark');
          if (state.draw === 3) unlock('high-roller');
          noteCardResult(true);
        }
      }
      setBonus((b) => b + extra);
      setPhase(reducedMotion ? 'ask' : 'celebrate');
      setAnnounce(`You won!${extra ? ` Bonus: ${extra}.` : ''}`);
    },
    [reducedMotion, phase, seconds, prefs.timed, bonus],
  );

  /** Applies a new state (if the move was allowed), with undo, the timer and win detection. */
  const commit = (next: GameState | null, message?: string) => {
    if (!next) return false;
    setHistory((h) => [...h.slice(-99), game]);
    setGame(next);
    setSelected(null);
    if (!started) setStarted(true);
    if (message) setAnnounce(message);
    if (isWon(next)) win(next, winBonus(next, seconds, prefs.timed));
    return true;
  };

  const undo = () => {
    if (won || !history.length) return;
    setGame(history[history.length - 1]!);
    setHistory((h) => h.slice(0, -1));
    setSelected(null);
    setAnnounce('Undid the last move.');
  };

  const tryMove = (from: Source, to: Target) => {
    const cards = pickUp(game, from);
    const next = move(game, from, to);
    if (!next) return false;
    const where = to.pile === 'foundation' ? 'a foundation' : `column ${to.col + 1}`;
    return commit(next, `Moved ${cardName(cards[0]!)}${cards.length > 1 ? ` and ${cards.length - 1} more` : ''} to ${where}.`);
  };

  const drawStock = () => {
    if (won) return;
    const next = drawFromStock(game);
    if (!next) {
      setAnnounce(game.stock.length || game.waste.length ? 'No more passes through the deck.' : 'The deck is empty.');
      return;
    }
    const drawn = next.waste[next.waste.length - 1];
    commit(next, game.stock.length ? `Turned over ${drawn ? cardName(drawn) : 'a card'}.` : 'Turned the pile back over.');
  };

  // Click / Enter on a card or slot: move the selected cards there, or select this card.
  const activate = (source: Source | null, target: Target | null) => {
    if (won) return;
    if (selected && target && tryMove(selected, target)) return;
    if (source && !sameSource(selected, source) && pickUp(game, source).length) {
      setSelected(source);
      const cards = pickUp(game, source);
      setAnnounce(`Selected ${cardName(cards[0]!)}${cards.length > 1 ? ` and ${cards.length - 1} more` : ''}. Choose where to move it.`);
      return;
    }
    setSelected(null);
  };

  const sendToFoundation = (source: Source) => {
    if (won) return;
    const card = pickUp(game, source)[0];
    const next = autoToFoundation(game, source);
    if (next && card) commit(next, `Moved ${cardName(card)} to a foundation.`);
  };

  // ---------- Drag and drop ----------
  const onCardPointerDown = (event: ReactPointerEvent<HTMLElement>, source: Source) => {
    if (event.button !== 0 || won) return;
    const cards = pickUp(game, source);
    if (!cards.length) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    const onMove = (e: PointerEvent) => {
      if (!dragging) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
        dragging = true;
        const radius = rootRef.current ? getComputedStyle(rootRef.current).getPropertyValue('--card-radius').trim() : '';
        setDrag({ from: source, cards, dx: startX - rect.left, dy: startY - rect.top, width: rect.width, radius: radius || '6px', small: usesSmallCards(stageRef.current) });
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
      const target = parseTarget(document.elementFromPoint(e.clientX, e.clientY));
      if (target) tryMove(source, target);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Place the drag ghost under the pointer as soon as it appears.
  useEffect(() => {
    if (!drag) return;
    const ghost = ghostRef.current;
    const source = rootRef.current?.querySelector<HTMLElement>('.pc.is-dragging');
    if (ghost && source) {
      const r = source.getBoundingClientRect();
      ghost.style.transform = `translate(${r.left}px, ${r.top}px)`;
    }
  }, [drag]);

  const clickGuard = (fn: () => void) => () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    fn();
  };

  // ---------- Celebration ----------
  useEffect(() => {
    if (phase !== 'celebrate') return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const stageRect = stage.getBoundingClientRect();
    const slots = [...stage.querySelectorAll<HTMLElement>('[data-drop^="foundation"]')];
    const first = slots[0]?.getBoundingClientRect();
    const cardW = first?.width ?? 71;
    const cardH = first?.height ?? 96;
    // A forced win (the easter egg) celebrates with a full set of foundations, like the original.
    const full = game.foundations.every((f) => f.length === 13)
      ? game.foundations
      : (['spades', 'hearts', 'diamonds', 'clubs'] as const).map((suit) => Array.from({ length: 13 }, (_, i) => ({ suit, rank: i + 1 })));
    const stop = startCelebration(
      canvas,
      {
        foundations: full,
        origins: slots.map((s) => {
          const r = s.getBoundingClientRect();
          return { x: r.left - stageRect.left, y: r.top - stageRect.top };
        }),
        cardW,
        cardH,
      },
      () => setPhase('ask'),
    );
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
    // Starts once per celebration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ---------- Keyboard ----------
  // ---------- Statistics (Game › Statistics…, F4) ----------
  const openStats = () => {
    setMenuOpen(false);
    setStats({ host: statsHost(rootRef.current), draw: game.draw, version: 0 });
  };
  const closeStats = () => {
    setStats(null);
    menuButtonRef.current?.focus();
  };

  // Game-wide shortcuts work whenever the Solitaire window is active, even if focus is on its title bar
  // (not just on a card), like the classic game.
  const onShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const root = rootRef.current;
    const container = root?.closest('.window, .mobile-sheet') ?? root;
    const active = document.activeElement;
    if (!root || !container || !active || !(container === active || container.contains(active))) return;
    if (deckOpen || stats) return; // the Deck… and Statistics boxes have their own keys
    // Easter egg (as in the classic game): timed game, Standard scoring, over 30 seconds in.
    if (event.altKey && event.shiftKey && event.code === 'Digit2') {
      event.preventDefault();
      if (prefs.timed && game.scoring === 'standard' && seconds > 30 && phase !== 'celebrate') {
        win(game, winBonus(game, seconds, true), true);
      }
    } else if (event.key === 'F2') {
      event.preventDefault();
      newGame();
    } else if (event.key === 'F4') {
      event.preventDefault();
      openStats();
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === 'z' || event.key === 'Z')) {
      event.preventDefault();
      undo();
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

  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault(); // right-click plays everything it can to the foundations, like the original
    if (won) return;
    const next = autoPlayAll(game);
    if (next !== game) commit(next, 'Played available cards to the foundations.');
  };

  // ---------- Options ----------
  const changePrefs = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(next);
    setMenuOpen(false);
    newGame(next);
    menuButtonRef.current?.focus();
  };

  /** Game › Deck…: changing the back keeps the current game going. */
  const closeDeck = (back?: CardBackId) => {
    setDeckOpen(false);
    if (back && back !== prefs.back) {
      const next = { ...prefs, back };
      setPrefs(next);
      savePrefs(next);
      setAnnounce(`Card back: ${CARD_BACKS.find((b) => b.id === back)?.name ?? back}.`);
    }
    menuButtonRef.current?.focus();
  };
  const backImage = cardBackImage(prefs.back);
  const backClass = backImage ? ' has-art' : '';

  // ---------- Render helpers ----------
  const score = displayScore(game, seconds, prefs.timed, bonus);
  const isSel = (source: Source) => sameSource(selected, source) || (selected?.pile === 'tableau' && source.pile === 'tableau' && selected.col === source.col && source.index > selected.index);
  const isDragged = (source: Source) =>
    !!drag && (sameSource(drag.from, source) || (drag.from.pile === 'tableau' && source.pile === 'tableau' && drag.from.col === source.col && source.index > drag.from.index));

  const cardButton = (card: Card, source: Source, label: string, target: Target | null, extra = '') => (
    <button
      type="button"
      data-nav=""
      className={`pc${isRed(card) ? ' is-red' : ''}${isSel(source) ? ' is-selected' : ''}${isDragged(source) ? ' is-dragging' : ''}${extra}`}
      aria-pressed={sameSource(selected, source)}
      onPointerDown={(e) => onCardPointerDown(e, source)}
      onClick={clickGuard(() => activate(source, target))}
      onDoubleClick={() => sendToFoundation(source)}
    >
      <span className="visually-hidden">{label}</span>
      <CardFace card={card} />
    </button>
  );

  const wasteShown = game.draw === 3 ? game.waste.slice(-3) : game.waste.slice(-1);

  return (
    // The keydown handler implements the game's shortcuts (F2, Ctrl+Z, arrows, the easter egg) for everything inside it.
    // tabIndex: after "No" at the end of a game, focus rests here so the shortcuts still work.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className="app solitaire"
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      style={backImage ? ({ '--back-img': backImage } as CSSProperties) : undefined}
    >
      <div className="sol-menubar">
        <button
          ref={menuButtonRef}
          type="button"
          className="sol-menu-button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          Game
        </button>
        {menuOpen && (
          <GameMenu
            prefs={prefs}
            canUndo={!won && history.length > 0}
            onDeal={() => {
              setMenuOpen(false);
              newGame();
              menuButtonRef.current?.focus();
            }}
            onUndo={() => {
              setMenuOpen(false);
              undo();
              menuButtonRef.current?.focus();
            }}
            onDeck={() => {
              setMenuOpen(false);
              setDeckOpen(true);
            }}
            onStats={openStats}
            onChange={changePrefs}
            onClose={() => {
              setMenuOpen(false);
              menuButtonRef.current?.focus();
            }}
          />
        )}
        <span className="sol-hint">
          <span className="sol-hint-mouse">Drag or click cards · double-click to send up · right-click to play all</span>
          <span className="sol-hint-touch">Tap a card, then where it goes · double-tap to send up</span>
        </span>
      </div>

      <div className="sol-stage" ref={stageRef} onContextMenu={onContextMenu}>
        <div className="sol-table">
          <div className="sol-row">
            {/* Stock */}
            <div className="sol-slot">
              {game.stock.length ? (
                <button type="button" data-nav="" className={`pc is-back${backClass}`} aria-label={`Deck, ${game.stock.length} cards. Turn over ${game.draw === 3 ? 'three cards' : 'a card'}.`} onClick={drawStock}>
                  <CardBack />
                </button>
              ) : (
                <button
                  type="button"
                  data-nav=""
                  className={`pc-empty is-stock${canRecycle(game) ? '' : ' is-done'}`}
                  aria-label={canRecycle(game) ? 'Turn the pile back over' : 'Deck empty'}
                  onClick={drawStock}
                >
                  <span aria-hidden="true">{canRecycle(game) ? '↻' : '✕'}</span>
                </button>
              )}
            </div>
            {/* Waste */}
            <div className={`sol-slot sol-waste is-draw${game.draw}`}>
              {wasteShown.map((card, i) => {
                const top = i === wasteShown.length - 1;
                const style = { '--fan': i } as CSSProperties;
                return top ? (
                  <span key={`${card.rank}${card.suit}`} className="sol-fan" style={style}>
                    {cardButton(card, { pile: 'waste' }, `${cardName(card)}, top of the pile`, null)}
                  </span>
                ) : (
                  <span key={`${card.rank}${card.suit}`} className={`pc sol-fan${isRed(card) ? ' is-red' : ''}`} style={style} aria-hidden="true">
                    <CardFace card={card} />
                  </span>
                );
              })}
            </div>
            <div className="sol-slot is-gap" aria-hidden="true" />
            {/* Foundations */}
            {game.foundations.map((pile, col) => {
              const top = pile[pile.length - 1];
              const target: Target = { pile: 'foundation', col };
              return (
                <div key={col} className="sol-slot" data-drop={`foundation:${col}`}>
                  {top ? (
                    cardButton(top, { pile: 'foundation', col }, `Foundation ${col + 1}: ${cardName(top)}`, target)
                  ) : (
                    <button type="button" data-nav="" className="pc-empty is-foundation" aria-label={`Foundation ${col + 1}, empty`} onClick={() => activate(null, target)}>
                      <span aria-hidden="true">A</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="sol-row is-tableau">
            {game.tableau.map((pile, col) => {
              const target: Target = { pile: 'tableau', col };
              let offset = 0;
              const tops = pile.map((card, i) => {
                const t = offset;
                offset += card.up ? UP_STEP : DOWN_STEP;
                return { card, i, t };
              });
              return (
                <div
                  key={col}
                  className="sol-col"
                  data-drop={`tableau:${col}`}
                  style={{ '--stack': offset - (pile.length ? (pile[pile.length - 1]!.up ? UP_STEP : DOWN_STEP) : 0) } as CSSProperties}
                >
                  {pile.length === 0 && (
                    <button type="button" data-nav="" className="pc-empty" aria-label={`Empty column ${col + 1}`} onClick={() => activate(null, target)}>
                      <span aria-hidden="true">K</span>
                    </button>
                  )}
                  {tops.map(({ card, i, t }) => (
                    <span key={`${card.rank}${card.suit}`} className="sol-stack" style={{ '--t': t } as CSSProperties}>
                      {card.up ? (
                        cardButton(
                          card,
                          { pile: 'tableau', col, index: i },
                          `${cardName(card)}, column ${col + 1}${i < pile.length - 1 ? `, with ${pile.length - 1 - i} card${pile.length - 1 - i > 1 ? 's' : ''} on top` : ''}`,
                          target,
                        )
                      ) : (
                        <span className={`pc is-back${backClass}`} aria-hidden="true">
                          <CardBack />
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              );
            })}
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
            {bonus ? `You won, with a bonus of ${bonus.toLocaleString()}! Deal again?` : 'You won! Deal again?'}
          </GameMessage>
        )}
        {deckOpen && <DeckDialog current={prefs.back} onClose={closeDeck} />}
        {stats &&
          (() => {
            const s = readStats(`solitaire:${stats.draw}`);
            return (
              <StatsDialog
                key={stats.version}
                host={stats.host}
                title="Solitaire Statistics"
                icon="cards"
                game="Solitaire"
                tabs={[
                  { id: '1', label: 'Draw One' },
                  { id: '3', label: 'Draw Three' },
                ]}
                tab={String(stats.draw)}
                onTab={(id) => setStats({ ...stats, draw: id === '3' ? 3 : 1 })}
                tiles={standardTiles(s)}
                rows={[{ label: 'Games won', value: s.won.toLocaleString() }, bestRow('High score', s.highScore), bestRow('Fastest win', s.fastest, timeText)]}
                onReset={() => {
                  resetStats('solitaire');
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
        {bonus > 0 && <span>Bonus: {bonus.toLocaleString()}</span>}
        {score !== null && <span>Score: {game.scoring === 'vegas' ? `$${score}` : score.toLocaleString()}</span>}
        {prefs.timed && <span>Time: {seconds}</span>}
      </p>

      {/* Rendered on the page itself, outside the window: the window is positioned with a CSS transform,
          which would otherwise shift and clip this pointer-following copy. */}
      {drag &&
        createPortal(
          <div
            className={`sol-ghost${drag.small ? ' is-small-cards' : ''}`}
            ref={ghostRef}
            style={
              {
                '--cw': `${drag.width}px`,
                '--ch': `${drag.width * 1.4}px`,
                '--card-radius': drag.radius,
              } as CSSProperties
            }
            aria-hidden="true"
          >
            {drag.cards.map((card, i) => (
              <span key={`${card.rank}${card.suit}`} className={`pc${isRed(card) ? ' is-red' : ''}`} style={{ '--t': i * UP_STEP } as CSSProperties}>
                <CardFace card={card} />
              </span>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

interface GameMenuProps {
  prefs: Prefs;
  canUndo: boolean;
  onDeal: () => void;
  onUndo: () => void;
  onDeck: () => void;
  onStats: () => void;
  onChange: (patch: Partial<Prefs>) => void;
  onClose: () => void;
}

/** The Game menu. */
function GameMenu({ prefs, canUndo, onDeal, onUndo, onDeck, onStats, onChange, onClose }: GameMenuProps) {
  return (
    <GameMenuList label="Game" onClose={onClose}>
      <MenuItem shortcut="F2" onClick={onDeal}>
        Deal
      </MenuItem>
      <MenuItem shortcut="Ctrl+Z" disabled={!canUndo} onClick={onUndo}>
        Undo
      </MenuItem>
      <MenuItem popup shortcut="F4" onClick={onStats}>
        Statistics…
      </MenuItem>
      <MenuItem popup onClick={onDeck}>
        Deck…
      </MenuItem>
      <MenuSeparator />
      <MenuRadio checked={prefs.draw === 1} onClick={() => onChange({ draw: 1 })}>
        Draw One
      </MenuRadio>
      <MenuRadio checked={prefs.draw === 3} onClick={() => onChange({ draw: 3 })}>
        Draw Three
      </MenuRadio>
      <MenuSeparator />
      <MenuRadio checked={prefs.scoring === 'standard'} onClick={() => onChange({ scoring: 'standard' })}>
        Standard scoring
      </MenuRadio>
      <MenuRadio checked={prefs.scoring === 'vegas'} onClick={() => onChange({ scoring: 'vegas' })}>
        Vegas scoring
      </MenuRadio>
      <MenuRadio checked={prefs.scoring === 'none'} onClick={() => onChange({ scoring: 'none' })}>
        No scoring
      </MenuRadio>
      <MenuSeparator />
      <MenuCheck checked={prefs.timed} onClick={() => onChange({ timed: !prefs.timed })}>
        Timed game
      </MenuCheck>
    </GameMenuList>
  );
}
