import { describe, expect, it } from 'vitest';
import {
  canDealRow,
  canDrop,
  canPickUp,
  dealRow,
  dealSpider,
  dealsLeft,
  findMoves,
  isSpiderWon,
  moveRun,
  parseSavedSpider,
  undoTo,
  type SpiderCard,
  type SpiderState,
} from './spider';
import type { Suit } from './solitaire';

/** A seeded random, so deals are repeatable. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

let nextId = 0;
const card = (rank: number, suit: Suit = 'spades', up = true): SpiderCard => ({ id: nextId++, suit, rank, up });
/** A state with the given columns (padded to 10), the rest of the cards as filler so counts stay valid where needed. */
const state = (cols: SpiderCard[][], extra: Partial<SpiderState> = {}): SpiderState => {
  const tableau = cols.map((c) => c.slice());
  while (tableau.length < 10) tableau.push([]);
  return { suits: 1, tableau, stock: [], completed: [], score: 500, moves: 0, ...extra };
};

describe('dealing', () => {
  it('deals 54 cards (6 to the first four columns, 5 to the rest) with only the top card up, and 50 in the stock', () => {
    const game = dealSpider(1, seeded(1));
    expect(game.tableau.map((p) => p.length)).toEqual([6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
    for (const pile of game.tableau) {
      expect(pile.slice(0, -1).every((c) => !c.up)).toBe(true);
      expect(pile[pile.length - 1]!.up).toBe(true);
    }
    expect(game.stock).toHaveLength(50);
    expect(dealsLeft(game)).toBe(5);
    expect(game.score).toBe(500);
    const ids = [...game.tableau.flat(), ...game.stock].map((c) => c.id);
    expect(new Set(ids).size).toBe(104);
  });

  it('uses the suits for the difficulty, 8 full runs in all', () => {
    const suitsOf = (g: SpiderState) => [...g.tableau.flat(), ...g.stock].map((c) => c.suit);
    const count = (list: Suit[], s: Suit) => list.filter((x) => x === s).length;
    const one = suitsOf(dealSpider(1, seeded(2)));
    expect(count(one, 'spades')).toBe(104);
    const two = suitsOf(dealSpider(2, seeded(2)));
    expect([count(two, 'spades'), count(two, 'hearts')]).toEqual([52, 52]);
    const four = suitsOf(dealSpider(4, seeded(2)));
    expect((['spades', 'hearts', 'diamonds', 'clubs'] as Suit[]).map((s) => count(four, s))).toEqual([26, 26, 26, 26]);
  });
});

describe('moving', () => {
  it('moves a card onto one rank higher of any suit, but only same-suit runs move together', () => {
    const g = state([[card(9, 'hearts')], [card(8, 'spades'), card(7, 'spades')], [card(8, 'hearts'), card(7, 'spades')]], { suits: 2 });
    expect(canPickUp(g, 1, 0)).toBe(true); // 8♠ 7♠
    expect(canPickUp(g, 2, 0)).toBe(false); // 8♥ 7♠: mixed suits
    expect(canPickUp(g, 2, 1)).toBe(true); // just the 7♠
    expect(canDrop(g, g.tableau[1]![0]!, 0)).toBe(true); // 8♠ onto 9♥: any suit
    expect(canDrop(g, g.tableau[2]![1]!, 0)).toBe(false); // 7 onto 9: not one lower
    expect(canDrop(g, g.tableau[1]![0]!, 5)).toBe(true); // empty column takes anything
    const result = moveRun(g, { col: 1, index: 0, to: 0 })!;
    expect(result.state.tableau[0]!.map((c) => c.rank)).toEqual([9, 8, 7]);
    expect(result.state.tableau[1]).toEqual([]);
    expect(result.state.score).toBe(499);
    expect(result.state.moves).toBe(1);
    expect(moveRun(g, { col: 2, index: 0, to: 0 })).toBeNull();
    expect(moveRun(g, { col: 0, index: 0, to: 0 })).toBeNull();
  });

  it('turns up the card left behind', () => {
    const g = state([[card(3, 'spades', false), card(5)], [card(6)]]);
    const next = moveRun(g, { col: 0, index: 1, to: 1 })!.state;
    expect(next.tableau[0]![0]!.up).toBe(true);
    expect(g.tableau[0]![0]!.up).toBe(false); // the old state is untouched (for undo)
  });

  it('takes a finished King-to-Ace run of one suit off the table, +100, and turns up the card under it', () => {
    const run = Array.from({ length: 12 }, (_, i) => card(13 - i));
    const g = state([[card(4, 'spades', false), ...run], [card(1)]]);
    const { state: next, completed } = moveRun(g, { col: 1, index: 0, to: 0 })!;
    expect(completed).toHaveLength(1);
    expect(completed[0]!.cards.map((c) => c.rank)).toEqual([13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(next.completed).toEqual(['spades']);
    expect(next.tableau[0]!.map((c) => [c.rank, c.up])).toEqual([[4, true]]);
    expect(next.score).toBe(500 - 1 + 100);
  });

  it("doesn't complete a run of mixed suits", () => {
    const run = Array.from({ length: 12 }, (_, i) => card(13 - i, i === 5 ? 'hearts' : 'spades'));
    const g = state([run, [card(1)]], { suits: 2 });
    expect(moveRun(g, { col: 1, index: 0, to: 0 })!.completed).toHaveLength(0);
  });
});

describe('dealing a row', () => {
  it('puts one face-up card on every column, and is blocked while any column is empty', () => {
    const game = dealSpider(1, seeded(3));
    const result = dealRow(game)!;
    expect(result.state.tableau.every((p, i) => p.length === game.tableau[i]!.length + 1 && p[p.length - 1]!.up)).toBe(true);
    expect(result.state.stock).toHaveLength(40);
    expect(result.state.moves).toBe(1);
    expect(result.state.score).toBe(499);

    const empty = { ...game, tableau: game.tableau.map((p, i) => (i === 3 ? [] : p)) };
    expect(canDealRow(empty)).toBe(false);
    expect(dealRow(empty)).toBeNull();
    expect(canDealRow({ ...game, stock: [] })).toBe(false);
  });

  it('completes a run that a dealt card finishes', () => {
    const run = Array.from({ length: 12 }, (_, i) => card(13 - i));
    const cols = [run, ...Array.from({ length: 9 }, () => [card(9, 'spades')])];
    const stock = [card(5, 'spades', false), card(5, 'spades', false), card(5, 'spades', false), card(5, 'spades', false), card(5, 'spades', false), card(5, 'spades', false), card(5, 'spades', false), card(5, 'spades', false), card(5, 'spades', false), card(1, 'spades', false)];
    const result = dealRow(state(cols, { stock }))!;
    expect(result.completed).toHaveLength(1);
    expect(result.state.tableau[0]).toEqual([]);
  });
});

describe('undo and winning', () => {
  it('an undo brings the earlier position back, but still counts as a move', () => {
    const before = state([[card(9)], [card(8)]]);
    const after = moveRun(before, { col: 1, index: 0, to: 0 })!.state;
    const undone = undoTo(after, before);
    expect(undone.tableau).toEqual(before.tableau);
    expect(undone.score).toBe(498);
    expect(undone.moves).toBe(2);
  });

  it('is won with all 8 suits completed', () => {
    expect(isSpiderWon(state([], { completed: Array<Suit>(8).fill('spades') }))).toBe(true);
    expect(isSpiderWon(state([], { completed: Array<Suit>(7).fill('spades') }))).toBe(false);
  });
});

describe('Show a move', () => {
  it('suggests same-suit moves first, and skips moves that gain nothing', () => {
    const g = state([[card(9, 'hearts')], [card(9, 'spades')], [card(8, 'spades')], [card(10, 'hearts'), card(9, 'spades'), card(8, 'spades')]], { suits: 2 });
    const moves = findMoves(g);
    // 8♠ (col 3) onto 9♠ (col 2) comes first: same suit.
    expect(moves[0]).toEqual({ col: 2, index: 0, to: 1 });
    // Splitting the 9♠ 8♠ run in column 4 is never suggested, nor moving a whole column into an empty one.
    expect(moves.some((m) => m.col === 3 && m.index === 2)).toBe(false);
    expect(moves.some((m) => m.index === 0 && g.tableau[m.to]!.length === 0)).toBe(false);
  });

  it('has nothing to suggest when no card can move', () => {
    const g = state(Array.from({ length: 10 }, (_, i) => [card(((i % 5) * 2) + 1)])); // only odd ranks: nothing fits anywhere
    expect(findMoves(g)).toEqual([]);
  });
});

describe('saved games', () => {
  it('accepts a real game and round-trips it', () => {
    const game = dealSpider(4, seeded(9));
    expect(parseSavedSpider(JSON.parse(JSON.stringify(game)))).toEqual(game);
  });

  it('rejects anything that is not a playable position', () => {
    const game = dealSpider(2, seeded(9));
    const clone = () => JSON.parse(JSON.stringify(game)) as SpiderState;
    expect(parseSavedSpider(null)).toBeNull();
    expect(parseSavedSpider('<script>')).toBeNull();
    expect(parseSavedSpider({ ...clone(), suits: 3 })).toBeNull();
    expect(parseSavedSpider({ ...clone(), tableau: clone().tableau.slice(0, 9) })).toBeNull();
    const dup = clone();
    dup.tableau[0]![0]!.id = dup.tableau[1]![0]!.id; // a duplicated card
    expect(parseSavedSpider(dup)).toBeNull();
    const missing = clone();
    missing.stock.pop(); // a card gone
    expect(parseSavedSpider(missing)).toBeNull();
    const wrongSuit = clone();
    wrongSuit.tableau[0]![0]!.suit = 'clubs'; // not in a two-suit game
    expect(parseSavedSpider(wrongSuit)).toBeNull();
    const peeking = clone();
    peeking.stock[0]!.up = true;
    expect(parseSavedSpider(peeking)).toBeNull();
    expect(parseSavedSpider({ ...clone(), score: 'lots' })).toBeNull();
    const badRank = clone();
    badRank.tableau[0]![0]!.rank = 14;
    expect(parseSavedSpider(badRank)).toBeNull();
  });
});
