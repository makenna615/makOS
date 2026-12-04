import { beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_STATS, addResult, dateText, parseStats, readStats, recordGame, resetStats, streakText, timeText, winPercent, writeStats } from './stats';

describe('game statistics', () => {
  beforeEach(() => localStorage.removeItem('makos:game-stats'));

  it('counts wins and losses, with Windows-style streaks (wins up, losses down)', () => {
    let s = EMPTY_STATS;
    s = addResult(s, { won: true }, '2026-12-01');
    s = addResult(s, { won: true }, '2026-12-01');
    expect([s.played, s.won, s.streak, s.bestStreak]).toEqual([2, 2, 2, 2]);
    s = addResult(s, { won: false }, '2026-12-02');
    s = addResult(s, { won: false }, '2026-12-02');
    expect([s.played, s.won, s.streak, s.bestStreak]).toEqual([4, 2, -2, 2]);
    s = addResult(s, { won: true }, '2026-12-03');
    expect([s.streak, s.bestStreak]).toEqual([1, 2]);
    expect(winPercent(s)).toBe(60);
    expect([streakText(2), streakText(1), streakText(-1), streakText(-3), streakText(0)]).toEqual(['2 wins', '1 win', '1 loss', '3 losses', '0']);
  });

  it('keeps the high score, fewest moves, fastest win and the five best times, with dates', () => {
    let s = EMPTY_STATS;
    for (const [seconds, date] of [[90, '2026-12-01'], [42, '2026-12-02'], [120, '2026-12-03'], [61, '2026-12-04'], [75, '2026-12-05'], [50, '2026-12-06']] as const) {
      s = addResult(s, { won: true, seconds, score: seconds * 10, moves: seconds + 100 }, date);
    }
    expect(s.bestTimes.map((b) => b.value)).toEqual([42, 50, 61, 75, 90]); // fastest five, the 120 dropped
    expect(s.fastest).toEqual({ value: 42, date: '2026-12-02' });
    expect(s.highScore).toEqual({ value: 1200, date: '2026-12-03' });
    expect(s.fewestMoves).toEqual({ value: 142, date: '2026-12-02' });
    // A loss changes none of the bests.
    expect(addResult(s, { won: false }, '2026-12-07').highScore).toEqual(s.highScore);
  });

  it('records per game and variant, and resets one game without touching the others', () => {
    recordGame('spider:1', { won: true, score: 900, moves: 200 });
    recordGame('spider:4', { won: false });
    recordGame('solitaire:1', { won: true });
    expect(readStats('spider:1')).toMatchObject({ played: 1, won: 1 });
    expect(readStats('spider:4')).toMatchObject({ played: 1, won: 0, streak: -1 });
    resetStats('spider');
    expect(readStats('spider:1').played).toBe(0);
    expect(readStats('spider:4').played).toBe(0);
    expect(readStats('solitaire:1').played).toBe(1);
  });

  it('ignores damaged or tampered data', () => {
    localStorage.setItem('makos:game-stats', 'not json');
    expect(readStats('solitaire:3')).toEqual(EMPTY_STATS);
    localStorage.setItem('makos:game-stats', '[1,2]');
    expect(readStats('solitaire:3')).toEqual(EMPTY_STATS);
    const parsed = parseStats({ played: 'lots', won: 5, streak: 99, bestStreak: -1, highScore: { value: '<b>', date: 'x' }, bestTimes: [{ value: 3, date: '<script>' }, 'junk', { value: -2 }] });
    expect(parsed.played).toBe(0);
    expect(parsed.won).toBe(0); // can't have won more than played
    expect(parsed.streak).toBe(0);
    expect(parsed.highScore).toBeNull();
    expect(parsed.bestTimes).toEqual([{ value: 3, date: '' }]);
    writeStats('bug-sweeper:mid', { ...EMPTY_STATS, played: 2, won: 1 });
    expect(readStats('bug-sweeper:mid')).toMatchObject({ played: 2, won: 1 });
  });

  it('formats times and dates for display', () => {
    expect([timeText(42), timeText(61), timeText(600)]).toEqual(['42s', '1:01', '10:00']);
    expect(dateText('2026-12-01')).toMatch(/2026/);
    expect(dateText('')).toBe('');
  });
});
