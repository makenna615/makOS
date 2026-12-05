import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  MAX_NOTE_TEXT,
  NOTE_COLORS,
  NOTE_H,
  NOTE_W,
  getNotes,
  raiseNote,
  removeNote,
  subscribeNotes,
  takeFocusRequest,
  updateNote,
  type Note,
} from './stickyNotesStore';

const BAR_H = 24;
const KEY_STEP = 16;

interface Size {
  w: number;
  h: number;
}
/** Keeps a note on the desktop: fully across, and at least its top strip down. */
function clamp(x: number, y: number, { w, h }: Size) {
  return { x: Math.round(Math.max(0, Math.min(w - NOTE_W, x))), y: Math.round(Math.max(0, Math.min(h - BAR_H, y))) };
}

/** The desktop's sticky notes (made with New ▸ Sticky note in the right-click menu). Under the windows, over the icons. */
export function StickyNotes() {
  const notes = useSyncExternalStore(subscribeNotes, getNotes, getNotes);
  const layerRef = useRef<HTMLDivElement>(null);
  // The desktop's size, so notes stay on it when the browser is resized.
  const [size, setSize] = useState<Size>(() => ({ w: window.innerWidth, h: window.innerHeight - 40 }));
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setSize({ w: layer.clientWidth, h: layer.clientHeight }));
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="sticky-layer" ref={layerRef}>
      {notes.map((note, i) => (
        <StickyNote key={note.id} note={note} index={i} size={size} />
      ))}
    </div>
  );
}

function StickyNote({ note, index, size }: { note: Note; index: number; size: Size }) {
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  // A brand-new note is ready to type in.
  useEffect(() => {
    if (takeFocusRequest(note.id)) textRef.current?.focus();
  }, [note.id]);
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  const pos = drag ?? clamp(note.x, note.y, size);

  const onBarPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button:not(.sn-grip)')) return;
    event.preventDefault();
    const startX = event.clientX - pos.x;
    const startY = event.clientY - pos.y;
    let last = pos;
    const onMove = (e: PointerEvent) => {
      last = clamp(e.clientX - startX, e.clientY - startY, size);
      setDrag(last);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDrag(null);
      updateNote(note.id, last);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // The grip moves the note with the arrow keys (Shift for bigger steps).
  const onGripKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? KEY_STEP * 4 : KEY_STEP;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!d) return;
    event.preventDefault();
    updateNote(note.id, clamp(note.x + d[0]!, note.y + d[1]!, size));
  };

  const remove = () => {
    if (note.text.trim() && !confirming) {
      setConfirming(true);
      return;
    }
    removeNote(note.id);
  };

  return (
    <section
      className={`sn sn-${note.color}${drag ? ' is-dragging' : ''}`}
      style={{ left: pos.x, top: pos.y, width: NOTE_W, height: NOTE_H }}
      aria-label={`Sticky note ${index + 1}`}
      onPointerDownCapture={() => raiseNote(note.id)}
      onFocusCapture={() => raiseNote(note.id)}
    >
      {/* The strip is the drag handle for the mouse; keyboard users move the note with the grip button inside it. */}
      <div className="sn-bar" onPointerDown={onBarPointerDown}>
        <button type="button" className="sn-grip" aria-label="Move note (arrow keys)" onKeyDown={onGripKey}>
          <span aria-hidden="true">⋮⋮</span>
        </button>
        <span className="sn-dots" role="group" aria-label="Note color">
          {NOTE_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`sn-dot sn-${c.id}`}
              aria-label={c.label}
              aria-pressed={note.color === c.id}
              onClick={() => updateNote(note.id, { color: c.id })}
            />
          ))}
        </span>
        <button type="button" className="sn-x" aria-label="Delete note" onClick={remove}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      {confirming ? (
        <div className="sn-confirm" role="group" aria-label="Delete this note?">
          <p>Delete this note?</p>
          <div>
            <button type="button" className="btn" onClick={() => removeNote(note.id)}>
              Delete
            </button>
            <button
              ref={keepRef}
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setConfirming(false);
                requestAnimationFrame(() => textRef.current?.focus());
              }}
            >
              Keep
            </button>
          </div>
        </div>
      ) : (
        <textarea
          ref={textRef}
          className="sn-text"
          aria-label={`Sticky note ${index + 1} text`}
          placeholder="Type a note…"
          maxLength={MAX_NOTE_TEXT}
          value={note.text}
          spellCheck
          onChange={(e) => updateNote(note.id, { text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              e.currentTarget.blur();
            }
          }}
        />
      )}
    </section>
  );
}
