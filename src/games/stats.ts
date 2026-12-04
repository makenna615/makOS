/**
 * Game statistics (Solitaire, Spider, Bug Sweeper), kept in the browser like the classic Windows games' Statistics
 * boxes. One record per game and variant (Draw One / Draw Three, each Spider difficulty, each Bug Sweeper level).
 *
 * Streaks follow Windows: the current streak counts wins (positive) or losses (negative) in a row.
 */

const KEY = 'makos:game-stats';
const MAX_BEST_TIMES = 5;

export interface Best {
  value: number;
  /** The day it was set, YYYY-MM-DD (local), or '' if unknown (carried over from before dates were kept). */
  date: string;
}

export interface GameStats {
  played: number;
  won: number;
  /** Wins (positive) or losses (negative) in a row. */
  streak: number;
  /** Longest winning streak. */
  bestStreak: number;
  highScore: Best | null;
  /** Fastest win, in seconds. */
  fastest: Best | null;
  fewestMoves: Best | null;
  /** The five fastest wins, fastest first (Bug Sweeper). */
  bestTimes: Best[];
}

export type StatsId = `solitaire:${1 | 3}` | `spider:${1 | 2 | 4}` | `bug-sweeper:${'junior' | 'mid' | 'senior'}`;

export const EMPTY_STATS: GameStats = { played: 0, won: 0, streak: 0, bestStreak: 0, highScore: null, fastest: null, fewestMoves: null, bestTimes: [] };

export interface GameResult {
  won: boolean;
  score?: number;
  seconds?: number;
  moves?: number;
}

/** Today's date as YYYY-MM-DD, in local time. */
export function today(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1e9;
const parseBest = (v: unknown): Best | null => {
  if (!v || typeof v !== 'object') return null;
  const { value, date } = v as Record<string, unknown>;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e9) return null;
  return { value, date: typeof date === 'string' && /^(\d{4}-\d{2}-\d{2})?$/.test(date) ? date : '' };
};

/** Checks one stored record (it comes from localStorage, so it could be anything). */
export function parseStats(raw: unknown): GameStats {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_STATS, bestTimes: [] };
  const r = raw as Record<string, unknown>;
  const played = isCount(r.played) ? r.played : 0;
  const won = isCount(r.won) && r.won <= played ? r.won : 0;
  const streak = typeof r.streak === 'number' && Number.isInteger(r.streak) && Math.abs(r.streak) <= played ? r.streak : 0;
  const bestTimes = Array.isArray(r.bestTimes)
    ? r.bestTimes
        .map(parseBest)
        .filter((b): b is Best => !!b && b.value > 0)
        .sort((a, b) => a.value - b.value)
        .slice(0, MAX_BEST_TIMES)
    : [];
  return {
    played,
    won,
    streak,
    bestStreak: isCount(r.bestStreak) && r.bestStreak <= won ? r.bestStreak : Math.max(0, streak),
    highScore: parseBest(r.highScore),
    fastest: parseBest(r.fastest),
    fewestMoves: parseBest(r.fewestMoves),
    bestTimes,
  };
}

function readAll(): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
function writeAll(all: Record<string, unknown>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* statistics just aren't kept */
  }
}

export function readStats(id: StatsId): GameStats {
  return parseStats(readAll()[id]);
}

export function writeStats(id: StatsId, stats: GameStats) {
  const all = readAll();
  all[id] = stats;
  writeAll(all);
}

/** The record after one more game (pure, for testing). */
export function addResult(stats: GameStats, result: GameResult, date: string): GameStats {
  const next: GameStats = { ...stats, bestTimes: stats.bestTimes.slice(), played: stats.played + 1 };
  if (!result.won) {
    next.streak = Math.min(0, stats.streak) - 1;
    return next;
  }
  next.won = stats.won + 1;
  next.streak = Math.max(0, stats.streak) + 1;
  next.bestStreak = Math.max(stats.bestStreak, next.streak);
  if (result.score !== undefined && (!stats.highScore || result.score > stats.highScore.value)) next.highScore = { value: result.score, date };
  if (result.seconds !== undefined && result.seconds > 0) {
    if (!stats.fastest || result.seconds < stats.fastest.value) next.fastest = { value: result.seconds, date };
    next.bestTimes = [...next.bestTimes, { value: result.seconds, date }].sort((a, b) => a.value - b.value).slice(0, MAX_BEST_TIMES);
  }
  if (result.moves !== undefined && (!stats.fewestMoves || result.moves < stats.fewestMoves.value)) next.fewestMoves = { value: result.moves, date };
  return next;
}

/** Records a finished (or abandoned) game. */
export function recordGame(id: StatsId, result: GameResult): GameStats {
  const next = addResult(readStats(id), result, today());
  writeStats(id, next);
  return next;
}

/** Clears every variant of a game (e.g. "spider" clears all three difficulties). */
export function resetStats(game: 'solitaire' | 'spider' | 'bug-sweeper') {
  const all = readAll();
  for (const key of Object.keys(all)) if (key.startsWith(`${game}:`)) delete all[key];
  writeAll(all);
}

// ---------- Display ----------
export const winPercent = (s: Pick<GameStats, 'played' | 'won'>) => (s.played ? Math.round((s.won / s.played) * 100) : 0);

export function streakText(streak: number) {
  if (streak > 0) return `${streak} ${streak === 1 ? 'win' : 'wins'}`;
  if (streak < 0) return `${-streak} ${streak === -1 ? 'loss' : 'losses'}`;
  return '0';
}

export function timeText(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
export function dateText(date: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? dateFormat.format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : '';
}
