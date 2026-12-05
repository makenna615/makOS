/** Sticky notes on the desktop (New ▸ Sticky note in the desktop's right-click menu), kept in the browser. */

export type NoteColor = 'yellow' | 'blue' | 'green' | 'pink';
export const NOTE_COLORS: { id: NoteColor; label: string }[] = [
  { id: 'yellow', label: 'Yellow' },
  { id: 'blue', label: 'Blue' },
  { id: 'green', label: 'Green' },
  { id: 'pink', label: 'Pink' },
];

export interface Note {
  id: string;
  /** Position on the desktop, in CSS pixels. */
  x: number;
  y: number;
  color: NoteColor;
  text: string;
}

export const MAX_NOTES = 12;
export const MAX_NOTE_TEXT = 2000;
export const NOTE_W = 210;
export const NOTE_H = 190;
const KEY = 'makos:sticky-notes';

/** Checks what was stored (it comes from localStorage, so it could be anything). */
export function parseNotes(raw: unknown): Note[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const notes: Note[] = [];
  for (const n of raw) {
    if (!n || typeof n !== 'object') continue;
    const { id, x, y, color, text } = n as Record<string, unknown>;
    if (typeof id !== 'string' || !/^n[a-z0-9]{1,24}$/.test(id) || seen.has(id)) continue;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (!NOTE_COLORS.some((c) => c.id === color) || typeof text !== 'string') continue;
    seen.add(id);
    notes.push({ id, x: Math.max(0, Math.min(10000, x)), y: Math.max(0, Math.min(10000, y)), color: color as NoteColor, text: text.slice(0, MAX_NOTE_TEXT) });
    if (notes.length === MAX_NOTES) break;
  }
  return notes;
}

let notes: Note[] | null = null;
const listeners = new Set<() => void>();
let nextId = 0;
/** A just-created note, so it can take keyboard focus when it appears. */
let focusId: string | null = null;

function load(): Note[] {
  if (!notes) {
    try {
      notes = parseNotes(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    } catch {
      notes = [];
    }
  }
  return notes;
}
/** The latest saved notes, read fresh before every change, so two open tabs don't overwrite each other's notes. */
function latest(): Note[] {
  try {
    notes = parseNotes(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    notes ??= [];
  }
  return notes;
}

// Another tab changed them: show the new notes here too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    notes = null;
    listeners.forEach((l) => l());
  });
}

function save(next: Note[]) {
  notes = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* the notes just aren't remembered */
  }
  listeners.forEach((l) => l());
}

export const getNotes = () => load();
export function subscribeNotes(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Adds a note at a desktop position. Returns its id, or null when there are already MAX_NOTES. */
export function addNote(x: number, y: number): string | null {
  const list = latest();
  if (list.length >= MAX_NOTES) return null;
  nextId += 1;
  const id = `n${Date.now().toString(36)}${nextId.toString(36)}`;
  focusId = id;
  save([...list, { id, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), color: 'yellow', text: '' }]);
  return id;
}

export function updateNote(id: string, patch: Partial<Pick<Note, 'x' | 'y' | 'color' | 'text'>>) {
  save(latest().map((n) => (n.id === id ? { ...n, ...patch, text: (patch.text ?? n.text).slice(0, MAX_NOTE_TEXT) } : n)));
}

export function removeNote(id: string) {
  save(latest().filter((n) => n.id !== id));
}

/** Puts a note on top of the others (the last one is drawn on top). */
export function raiseNote(id: string) {
  const list = latest();
  if (list[list.length - 1]?.id === id) return;
  const note = list.find((n) => n.id === id);
  if (note) save([...list.filter((n) => n.id !== id), note]);
}

/** Whether a note was just created (and should take focus); asking clears it. */
export function takeFocusRequest(id: string) {
  if (focusId !== id) return false;
  focusId = null;
  return true;
}

/** For tests: forget the in-memory copy (the stored one is cleared separately). */
export function forgetNotes() {
  notes = null;
  focusId = null;
}
