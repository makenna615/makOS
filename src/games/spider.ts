import type { Suit } from './solitaire';

/**
 * Spider solitaire rules, following the classic Windows version. Pure functions over an immutable state, so every
 * move is easy to test and undo.
 *
 * - Two decks (104 cards). One suit: all spades. Two suits: spades and hearts. Four suits: all four.
 * - 10 columns: the first four get 6 cards, the rest 5, only the top card face up. The other 50 are the stock,
 *   dealt 10 at a time (one face up on every column), which isn't allowed while any column is empty.
 * - A card can go on any card one rank higher, whatever its suit. Several cards move together only if they're a
 *   run of one suit in order (e.g. 9♠ 8♠ 7♠). An empty column takes any card or run.
 * - A full run of one suit from King down to Ace is taken off to the completed pile. Win by completing all 8.
 * - Score: starts at 500, −1 for every move (dealing and undoing count as moves), +100 for each completed suit.
 */

export type SpiderSuits = 1 | 2 | 4;

export interface SpiderCard {
  /** Unique within a game (two decks have two of every card), for keys and animation. */
  id: number;
  suit: Suit;
  /** 1 (Ace) to 13 (King). */
  rank: number;
  up: boolean;
}

export interface SpiderState {
  suits: SpiderSuits;
  tableau: SpiderCard[][];
  stock: SpiderCard[];
  /** The suit of each completed run, in the order they were completed. */
  completed: Suit[];
  score: number;
  moves: number;
}

export interface SpiderMove {
  col: number;
  index: number;
  to: number;
}

export const COLUMNS = 10;
export const START_SCORE = 500;
const SUIT_SETS: Record<SpiderSuits, Suit[]> = {
  1: ['spades'],
  2: ['spades', 'hearts'],
  4: ['spades', 'hearts', 'diamonds', 'clubs'],
};

/** A shuffled, freshly dealt game. */
export function dealSpider(suits: SpiderSuits, random: () => number = Math.random): SpiderState {
  const set = SUIT_SETS[suits];
  const deck: SpiderCard[] = [];
  // 104 cards: 8 runs of Ace–King, shared evenly between the suits in play.
  for (let run = 0; run < 8; run++) {
    const suit = set[run % set.length]!;
    for (let rank = 1; rank <= 13; rank++) deck.push({ id: deck.length, suit, rank, up: false });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  const tableau: SpiderCard[][] = [];
  for (let col = 0; col < COLUMNS; col++) {
    const pile = deck.splice(0, col < 4 ? 6 : 5);
    pile[pile.length - 1] = { ...pile[pile.length - 1]!, up: true };
    tableau.push(pile);
  }
  return { suits, tableau, stock: deck, completed: [], score: START_SCORE, moves: 0 };
}

/** Whether the cards from `index` to the end of a column can be picked up: face up, one suit, in order. */
export function canPickUp(state: SpiderState, col: number, index: number): boolean {
  const pile = state.tableau[col];
  if (!pile || index < 0 || index >= pile.length) return false;
  for (let i = index; i < pile.length; i++) {
    const card = pile[i]!;
    if (!card.up) return false;
    if (i > index) {
      const above = pile[i - 1]!;
      if (card.suit !== above.suit || card.rank !== above.rank - 1) return false;
    }
  }
  return true;
}

/** Whether a run starting with `first` can go on column `to`: an empty column, or a card one rank higher. */
export function canDrop(state: SpiderState, first: SpiderCard, to: number): boolean {
  const pile = state.tableau[to];
  if (!pile) return false;
  const top = pile[pile.length - 1];
  return !top || (top.up && top.rank === first.rank + 1);
}

/** Turns up the top card of a column if it's face down. */
function turnUp(pile: SpiderCard[]) {
  const last = pile[pile.length - 1];
  if (last && !last.up) pile[pile.length - 1] = { ...last, up: true };
}

/** The 13 cards ending a column if they're a finished run (King down to Ace, one suit), else null. */
function finishedRun(pile: SpiderCard[]): SpiderCard[] | null {
  if (pile.length < 13) return null;
  const run = pile.slice(-13);
  const suit = run[0]!.suit;
  return run.every((c, i) => c.up && c.suit === suit && c.rank === 13 - i) ? run : null;
}

export interface Completion {
  col: number;
  cards: SpiderCard[];
}

/** Takes finished runs off the given columns. Returns what was completed (for the animation). */
function takeFinished(state: SpiderState, cols: number[]): Completion[] {
  const done: Completion[] = [];
  for (const col of cols) {
    const pile = state.tableau[col]!;
    const run = finishedRun(pile);
    if (!run) continue;
    pile.splice(-13);
    turnUp(pile);
    state.completed.push(run[0]!.suit);
    state.score += 100;
    done.push({ col, cards: run });
  }
  return done;
}

export interface SpiderResult {
  state: SpiderState;
  completed: Completion[];
}

const copy = (state: SpiderState): SpiderState => ({
  ...state,
  tableau: state.tableau.map((p) => p.slice()),
  stock: state.stock.slice(),
  completed: state.completed.slice(),
});

/** Moves the run starting at (col, index) onto column `to`, or returns null if that isn't allowed. */
export function moveRun(state: SpiderState, { col, index, to }: SpiderMove): SpiderResult | null {
  if (col === to || !canPickUp(state, col, index)) return null;
  const first = state.tableau[col]![index]!;
  if (!canDrop(state, first, to)) return null;
  const next = copy(state);
  const run = next.tableau[col]!.splice(index);
  turnUp(next.tableau[col]!);
  next.tableau[to]!.push(...run);
  next.score -= 1;
  next.moves += 1;
  return { state: next, completed: takeFinished(next, [to]) };
}

export function canDealRow(state: SpiderState): boolean {
  return state.stock.length > 0 && state.tableau.every((p) => p.length > 0);
}

/** Deals one face-up card onto every column, or returns null if that isn't allowed. */
export function dealRow(state: SpiderState): SpiderResult | null {
  if (!canDealRow(state)) return null;
  const next = copy(state);
  const row = next.stock.splice(-COLUMNS).reverse();
  row.forEach((card, col) => next.tableau[col]!.push({ ...card, up: true }));
  next.score -= 1;
  next.moves += 1;
  return { state: next, completed: takeFinished(next, next.tableau.map((_, col) => col)) };
}

/** Deals left in the stock (each deal is 10 cards). */
export const dealsLeft = (state: SpiderState) => Math.ceil(state.stock.length / COLUMNS);

export const isSpiderWon = (state: SpiderState) => state.completed.length === 8;

/**
 * The state after an undo, like Windows: the earlier position comes back, but the undo itself still counts as
 * a move (so the score keeps going down).
 */
export function undoTo(current: SpiderState, previous: SpiderState): SpiderState {
  return { ...previous, score: current.score - 1, moves: current.moves + 1 };
}

/**
 * Moves worth suggesting ("Show a move"), best first: onto a card of the same suit, then moves that turn up a
 * face-down card or empty a column, then the rest; moves into an empty column come last. Moves that gain
 * nothing are left out: taking a run off a card it already follows in suit, or moving a whole column into an
 * empty one.
 */
export function findMoves(state: SpiderState): SpiderMove[] {
  const scored: { move: SpiderMove; rank: number }[] = [];
  state.tableau.forEach((pile, col) => {
    // Only the longest movable run's start, and each shorter run within it, can be picked up.
    for (let index = pile.length - 1; index >= 0 && canPickUp(state, col, index); index--) {
      const first = pile[index]!;
      const below = pile[index - 1];
      const sitsInSuit = !!below && below.up && below.suit === first.suit && below.rank === first.rank + 1;
      if (sitsInSuit) continue; // splitting a same-suit run gains nothing
      const reveals = !!below && !below.up;
      const empties = index === 0;
      state.tableau.forEach((target, to) => {
        if (to === col || !canDrop(state, first, to)) return;
        const top = target[target.length - 1];
        if (!top) {
          if (empties) return; // a whole column into an empty one
          scored.push({ move: { col, index, to }, rank: 3 });
          return;
        }
        // On a card one higher already (any suit) and nothing to uncover: just shuffling sideways.
        const onSameRank = !!below && below.up && below.rank === first.rank + 1;
        const sameSuit = top.suit === first.suit;
        if (onSameRank && !sameSuit) return;
        scored.push({ move: { col, index, to }, rank: sameSuit ? 0 : reveals || empties ? 1 : 2 });
      });
    }
  });
  return scored.sort((a, b) => a.rank - b.rank).map((s) => s.move);
}

const SUITS_ALL: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const isCard = (c: unknown): c is SpiderCard => {
  if (!c || typeof c !== 'object') return false;
  const { id, suit, rank, up } = c as Record<string, unknown>;
  return Number.isInteger(id) && SUITS_ALL.includes(suit as Suit) && Number.isInteger(rank) && (rank as number) >= 1 && (rank as number) <= 13 && typeof up === 'boolean';
};

/**
 * Checks a saved game (from localStorage, so it could be anything) and returns it only if it's a real, playable
 * Spider position: the right shape, every card present exactly once, suits matching the difficulty.
 */
export function parseSavedSpider(raw: unknown): SpiderState | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (s.suits !== 1 && s.suits !== 2 && s.suits !== 4) return null;
  if (!Array.isArray(s.tableau) || s.tableau.length !== COLUMNS || !Array.isArray(s.stock) || !Array.isArray(s.completed)) return null;
  if (!Number.isFinite(s.score) || !Number.isInteger(s.moves) || (s.moves as number) < 0) return null;
  if (!s.tableau.every((p) => Array.isArray(p) && p.every(isCard)) || !s.stock.every(isCard)) return null;
  if (s.completed.length > 8 || !s.completed.every((x) => SUITS_ALL.includes(x as Suit))) return null;
  const tableau = s.tableau as SpiderCard[][];
  const stock = s.stock as SpiderCard[];
  const cards = [...tableau.flat(), ...stock];
  // Every card accounted for: on the table, in the stock, or in a completed run of 13.
  if (cards.length + s.completed.length * 13 !== 104 || stock.length % COLUMNS !== 0) return null;
  if (new Set(cards.map((c) => c.id)).size !== cards.length || cards.some((c) => c.id < 0 || c.id > 103)) return null;
  const allowed = SUIT_SETS[s.suits];
  if (!cards.every((c) => allowed.includes(c.suit)) || !(s.completed as Suit[]).every((x) => allowed.includes(x))) return null;
  if (stock.some((c) => c.up)) return null;
  // Every non-empty column shows its top card.
  if (tableau.some((p) => p.length > 0 && !p[p.length - 1]!.up)) return null;
  return {
    suits: s.suits,
    tableau: tableau.map((p) => p.map((c) => ({ id: c.id, suit: c.suit, rank: c.rank, up: c.up }))),
    stock: stock.map((c) => ({ id: c.id, suit: c.suit, rank: c.rank, up: false })),
    completed: (s.completed as Suit[]).slice(),
    score: s.score as number,
    moves: s.moves as number,
  };
}
