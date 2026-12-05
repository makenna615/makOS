/** Today as YYYY-MM-DD in local time (its own copy, so the game statistics code stays out of the main download). */
function today() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * makOS achievements: small goals for exploring the portfolio and playing the games, with a pop-up when one is
 * unlocked and an Achievements window listing them all. Everything is kept in the visitor's browser.
 */

/** Every achievement (names and descriptions are in list.ts, loaded only with the pop-up and the window). */
export const ACHIEVEMENT_IDS = [
  'hello-world',
  'portfolio-review',
  'full-stack',
  'background-check',
  'theme-park',
  'sudo-whoami',
  'guided',
  'power-user',
  'under-the-hood',
  'interior-decorator',
  'dj',
  'card-shark',
  'high-roller',
  'arachnophile',
  'eight-legs',
  'zero-bugs',
  'senior-engineer',
  'speedrun',
  'word-nerd',
  'genius',
  'on-a-roll',
  'blue-screen',
  'old-trick',
  'still-there',
  'turn-it-off',
  'collector',
] as const;
export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];
const IDS = new Set<string>(ACHIEVEMENT_IDS);

/** The two project windows, and the tabs each one has (for Portfolio Review and Full Stack). */
const PROJECT_IDS = ['fourth-down', 'perfumes'];
const PROJECT_TABS = ['overview', 'features', 'screenshots', 'engineering', 'links'];
const THEME_IDS = ['retro', 'modern', 'future'];

interface Saved {
  /** When each achievement was unlocked (YYYY-MM-DD). */
  unlocked: Partial<Record<AchievementId, string>>;
  /** Progress toward the multi-step ones. */
  themes: string[];
  projects: string[];
  /** "project:tab" pairs seen. */
  tabs: string[];
  /** Card games (Solitaire, Spider) won in a row. */
  cardStreak: number;
  /** Whether unlocks show a pop-up. */
  popups: boolean;
}

const KEY = 'makos:achievements';
const empty = (): Saved => ({ unlocked: {}, themes: [], projects: [], tabs: [], cardStreak: 0, popups: true });

/** Checks what was stored (it comes from localStorage, so it could be anything). */
export function parseSaved(raw: unknown): Saved {
  const out = empty();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  if (r.unlocked && typeof r.unlocked === 'object') {
    for (const [id, date] of Object.entries(r.unlocked as Record<string, unknown>)) {
      if (IDS.has(id) && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) out.unlocked[id as AchievementId] = date;
    }
  }
  const strings = (v: unknown, allowed: (s: string) => boolean) => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && allowed(s)))] : []);
  out.themes = strings(r.themes, (s) => THEME_IDS.includes(s));
  out.projects = strings(r.projects, (s) => PROJECT_IDS.includes(s));
  out.tabs = strings(r.tabs, (s) => PROJECT_IDS.some((p) => PROJECT_TABS.some((t) => s === `${p}:${t}`)));
  out.cardStreak = typeof r.cardStreak === 'number' && Number.isInteger(r.cardStreak) && r.cardStreak >= 0 && r.cardStreak < 1e6 ? r.cardStreak : 0;
  out.popups = r.popups !== false;
  return out;
}

// ---------- The store (useSyncExternalStore) ----------
let state: Saved | null = null;
/** Unlocks waiting to be shown as pop-ups (not saved: they're only for this visit). */
let queue: AchievementId[] = [];
const listeners = new Set<() => void>();

function load(): Saved {
  if (!state) {
    try {
      state = parseSaved(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    } catch {
      state = empty();
    }
  }
  return state;
}
/**
 * The latest saved copy, read fresh before every change, so makOS open in two tabs never overwrites progress the
 * other tab made. (Falls back to the in-memory copy if storage can't be read.)
 */
function latest(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    state = raw === null ? { ...empty(), popups: state?.popups ?? true } : parseSaved(JSON.parse(raw));
  } catch {
    state ??= empty();
  }
  return state;
}

// Another tab changed them: show the new state here too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    state = null;
    listeners.forEach((l) => l());
  });
}

function save(next: Saved) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* achievements just aren't remembered */
  }
  listeners.forEach((l) => l());
}

export const getAchievements = () => load();
export const getToastQueue = () => queue;
export function subscribeAchievements(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Unlocks an achievement (once). Unlocking all the others also unlocks Collector. */
export function unlock(id: AchievementId) {
  const s = latest();
  if (s.unlocked[id]) return;
  const unlocked = { ...s.unlocked, [id]: today() };
  const others = ACHIEVEMENT_IDS.filter((a) => a !== 'collector');
  if (!unlocked.collector && others.every((a) => unlocked[a])) {
    unlocked.collector = today();
    queue = [...queue, id, 'collector'];
  } else {
    queue = [...queue, id];
  }
  save({ ...s, unlocked });
}

/** The pop-up has been shown (or closed): move on to the next one. */
export function dismissToast() {
  queue = queue.slice(1);
  listeners.forEach((l) => l());
}

export function setPopups(on: boolean) {
  if (!on) queue = [];
  save({ ...latest(), popups: on });
}

/** Clears every achievement and all progress (keeps the pop-up setting). */
export function resetAchievements() {
  queue = [];
  save({ ...empty(), popups: latest().popups });
}

/** For tests: forget the in-memory copy (the stored one is cleared separately). */
export function forgetAchievements() {
  state = null;
  queue = [];
}

// ---------- Progress toward multi-step achievements ----------
export function noteTheme(theme: string) {
  const s = latest();
  if (!THEME_IDS.includes(theme) || s.themes.includes(theme)) return;
  const themes = [...s.themes, theme];
  save({ ...s, themes });
  if (THEME_IDS.every((t) => themes.includes(t))) unlock('theme-park');
}

export function noteProject(id: string) {
  const s = latest();
  if (!PROJECT_IDS.includes(id) || s.projects.includes(id)) return;
  const projects = [...s.projects, id];
  save({ ...s, projects });
  if (PROJECT_IDS.every((p) => projects.includes(p))) unlock('portfolio-review');
}

export function noteProjectTab(project: string, tab: string) {
  const s = latest();
  const key = `${project}:${tab}`;
  if (!PROJECT_IDS.includes(project) || !PROJECT_TABS.includes(tab) || s.tabs.includes(key)) return;
  const tabs = [...s.tabs, key];
  save({ ...s, tabs });
  if (PROJECT_TABS.every((t) => tabs.includes(`${project}:${t}`))) unlock('full-stack');
}

/** A finished (or abandoned) Solitaire or Spider game, for On a Roll. */
export function noteCardResult(won: boolean) {
  const s = latest();
  const cardStreak = won ? s.cardStreak + 1 : 0;
  if (cardStreak !== s.cardStreak) save({ ...s, cardStreak });
  if (cardStreak >= 3) unlock('on-a-roll');
}
