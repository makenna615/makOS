import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { KeyboardEvent } from 'react';
import { LINKS } from '../data/apps';
import { lastUpdated } from '../data/buildInfo';

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

/** The current time, ticking on the minute. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: number | undefined;
    // Line the ticks up with the start of each minute so the clock never lags.
    const timeout = window.setTimeout(() => {
      setNow(new Date());
      interval = window.setInterval(() => setNow(new Date()), 60_000);
    }, 60_000 - (Date.now() % 60_000));
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, []);
  return now;
}

/**
 * The tray clock. Clicking it opens a flyout with the date, a month calendar, an "Open to work" note,
 * quick links and when makOS was last updated (styled per theme: an XP "Date and Time" box, macOS-style
 * widget cards, or a sci-fi HUD panel).
 */
export function Clock({ placement = 'up' }: { placement?: 'up' | 'down' }) {
  const now = useNow();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!wrapRef.current?.contains(target) && !document.getElementById(id)?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, id]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    }
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape closes the flyout from anywhere inside it
    <span className="clock-wrap" ref={wrapRef} onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        className="clock"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${timeFormat.format(now)}, ${dateFormat.format(now)}. Open calendar`}
        title={dateFormat.format(now)}
        onClick={() => setOpen((o) => !o)}
      >
        <time dateTime={now.toISOString()}>{timeFormat.format(now)}</time>
      </button>
      {/* Rendered at the top of the page so nothing (the phone home screen, windows) can stack above it. React
          still treats it as part of this component, so Escape inside it reaches the handler above. */}
      {open && createPortal(<ClockFlyout id={id} now={now} placement={placement} />, document.body)}
    </span>
  );
}

function ClockFlyout({ id, now, placement }: { id: string; now: Date; placement: 'up' | 'down' }) {
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const first = month.getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  const isThisMonth = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();
  const weekdays = Array.from({ length: 7 }, (_, i) => weekdayFormat.format(new Date(2026, 1, i + 1)).slice(0, 2)); // Feb 1 2026 is a Sunday
  const shift = (d: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + d, 1));

  return (
    <div className={`clock-flyout is-${placement}`} id={id} role="dialog" aria-label="Date and time" ref={ref} tabIndex={-1}>
      <p className="clock-flyout-head">Date and Time</p>
      <div className="cf-card cf-now">
        <p className="cf-time">{timeFormat.format(now)}</p>
        <p className="cf-date">{dateFormat.format(now)}</p>
      </div>
      <div className="cf-card cf-cal">
        <div className="cf-month">
          <button type="button" className="cf-nav" aria-label="Previous month" onClick={() => shift(-1)}>
            ‹
          </button>
          <span aria-live="polite">{monthFormat.format(month)}</span>
          <button type="button" className="cf-nav" aria-label="Next month" onClick={() => shift(1)}>
            ›
          </button>
        </div>
        <table>
          <thead>
            <tr>
              {weekdays.map((d) => (
                <th key={d} scope="col" abbr={d}>
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, w) => (
              <tr key={w}>
                {week.map((day, i) => {
                  const today = isThisMonth && day === now.getDate();
                  return (
                    <td key={i} className={today ? 'is-today' : undefined} aria-current={today ? 'date' : undefined}>
                      {day && (
                        <>
                          <span aria-hidden="true">{day}</span>
                          <span className="visually-hidden">{dayLabel.format(new Date(month.getFullYear(), month.getMonth(), day))}</span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cf-card cf-work">
        <span className="cf-dot" aria-hidden="true" />
        <p>
          <strong>Open to work</strong>
          Open to full-time software roles. Available for interviews, Central Time.
        </p>
      </div>
      <div className="cf-actions">
        <a className="btn btn-primary" href={`mailto:${LINKS.email}?subject=${encodeURIComponent('Interview with Makenna')}`}>
          Email me
        </a>
        <a className="btn" href={LINKS.resumePdf} target="_blank" rel="noreferrer">
          Resume
        </a>
      </div>
      <p className="cf-updated">makOS last updated {lastUpdated()}</p>
    </div>
  );
}
