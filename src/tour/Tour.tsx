import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '../components/Icons';
import type { AppId } from '../data/apps';
import { windowElementId } from '../store/actions';
import { unlock } from '../achievements/achievements';
import { endTour, getTourPhase, markTourOffered, startTour, subscribeTour } from './tourState';

interface Step {
  /** The app this step opens and spotlights (none: a centred card). */
  app?: AppId;
  title: string;
  body: string;
  /** Scroll this heading into view inside the window. */
  scrollTo?: string;
  extras?: boolean;
}

export const TOUR_STEPS: Step[] = [
  { app: 'about', title: "Hi, I'm Makenna", body: "Start here: who I am, what I build, and the kind of role I'm looking for." },
  {
    app: 'perfumes',
    title: 'Featured project: Memories into Perfumes',
    body: 'An AI app that turns a memory into a custom perfume formula. The tabs inside cover the features, the tech stack and the links.',
  },
  {
    app: 'resume',
    title: 'Skills and experience',
    body: 'My resume, right on the desktop. Here are the languages and tools I use most; the PDF is one click away.',
    scrollTo: 'resume-skills',
  },
  { app: 'contact', title: 'Get in touch', body: "Email, LinkedIn and GitHub. I'm open to full-time software engineer roles and happy to talk." },
  { title: 'Hidden extras', body: "When you have a minute, there's more to find:", extras: true },
  { title: "You're all set", body: 'The desktop is yours. You can replay this tour anytime from Start ▸ Take the tour, or by searching "tour".' },
];

const EXTRAS: { icon: Parameters<typeof Icon>[0]['name']; label: string; text: string }[] = [
  { icon: 'terminal', label: 'Terminal', text: 'Ask about me from the command line' },
  { icon: 'games', label: 'Games', text: 'Solitaire, Spider, Bug Sweeper and Stackdle' },
  { icon: 'music', label: 'makTunes', text: 'Original music made in code' },
  { icon: 'logo', label: 'Three themes', text: 'Retro, Modern and Future, at the top' },
];

interface TourProps {
  /** Opens an app (a window on desktop, a sheet on a phone). */
  onOpenApp: (id: AppId) => void;
  isMobile: boolean;
}

/**
 * The guided tour: an offer on a first visit (take the tour or explore freely), then a few steps that open and
 * spotlight the main windows, with Back / Next / Exit throughout (Escape exits too). Styled per theme: XP balloon
 * tips, macOS popovers, or holographic HUD panels.
 */
export function Tour({ onOpenApp, isMobile }: TourProps) {
  const phase = useSyncExternalStore(subscribeTour, getTourPhase, getTourPhase);
  if (phase === 'offer') return <Offer />;
  if (phase === 'running') return <Steps onOpenApp={onOpenApp} isMobile={isMobile} />;
  return null;
}

function Offer() {
  const startRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    markTourOffered();
    startRef.current?.focus();
    // About Me opens at the same moment and moves focus to itself a frame later; take it back if so, so keyboard
    // users land on the offer.
    const timer = window.setTimeout(() => {
      const start = startRef.current;
      if (start && !start.closest('.tour-offer')?.contains(document.activeElement)) start.focus();
    }, 150);
    return () => window.clearTimeout(timer);
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      endTour();
    }
  };
  return (
    <div className="tour-backdrop">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape dismisses the dialog */}
      <div className="tour-offer" role="dialog" aria-modal="true" aria-labelledby="tour-offer-title" aria-describedby="tour-offer-text" onKeyDown={onKeyDown}>
        <p className="tour-offer-bar" aria-hidden="true">
          Welcome
        </p>
        <div className="tour-offer-body">
          <span className="tour-offer-icon" aria-hidden="true">
            <Icon name="logo" size={56} />
          </span>
          <h2 id="tour-offer-title">Welcome to makOS</h2>
          <p id="tour-offer-text">I&apos;m Makenna, a software engineer. Want a quick tour of my work, or would you rather explore on your own?</p>
          <div className="tour-actions">
            <button type="button" className="btn btn-primary" ref={startRef} onClick={startTour}>
              Take the tour
            </button>
            <button type="button" className="btn" onClick={endTour}>
              Explore on my own
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
const sameRect = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1);

function Steps({ onOpenApp, isMobile }: TourProps) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const step = TOUR_STEPS[index]!;
  const last = index === TOUR_STEPS.length - 1;

  // Open this step's app, and scroll to the right part of it.
  useEffect(() => {
    if (!step.app) return;
    onOpenApp(step.app);
    if (!step.scrollTo) return;
    // Scroll only the window's own content (scrollIntoView would also nudge the whole desktop).
    const timer = window.setTimeout(() => {
      const target = document.getElementById(step.scrollTo!);
      const box = target?.closest<HTMLElement>('.window-body, .mobile-sheet-body');
      if (!target || !box) return;
      const top = box.scrollTop + target.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
      box.scrollTo({ top, behavior: 'smooth' });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [step, onOpenApp]);

  // Follow the spotlighted window (it animates in, and can be moved or resized).
  useEffect(() => {
    if (!step.app) return;
    let frame = 0;
    let current: Rect | null = null;
    const track = () => {
      const el = isMobile ? document.querySelector('.mobile-sheet') : document.getElementById(windowElementId(step.app!));
      const r = el && !el.closest('[hidden]') ? el.getBoundingClientRect() : null;
      const next = r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
      if (!sameRect(next, current)) {
        current = next;
        setRect(next);
      }
      frame = requestAnimationFrame(track);
    };
    frame = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame);
  }, [step, isMobile]);

  const spot = step.app && !isMobile ? rect : null;

  // Put the tip beside the window (right, else left), or over its lower part when there's no room. Positioned
  // directly on the element, since it depends on the tip's own measured size.
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!bubble) return;
    if (!spot) {
      bubble.style.left = '';
      bubble.style.top = '';
      bubble.dataset.side = isMobile ? 'sheet' : 'center';
      return;
    }
    const bw = bubble.offsetWidth;
    const bh = bubble.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 16;
    const top = Math.min(Math.max(12, spot.top + 24), vh - bh - 52);
    let left: number;
    let side: string;
    if (spot.left + spot.width + gap + bw <= vw - 8) {
      left = spot.left + spot.width + gap;
      side = 'right';
    } else if (spot.left - gap - bw >= 8) {
      left = spot.left - gap - bw;
      side = 'left';
    } else {
      left = Math.max(8, Math.min(vw - bw - 8, spot.left + spot.width / 2 - bw / 2));
      side = 'inside';
    }
    bubble.style.left = `${left}px`;
    bubble.style.top = `${side === 'inside' ? Math.max(12, vh - bh - 56) : top}px`;
    bubble.dataset.side = side;
  }, [spot, index, isMobile]);

  // Opening a window moves focus to it, so bring focus back to the tip once that has happened.
  useEffect(() => {
    const timer = window.setTimeout(() => nextRef.current?.focus(), 120);
    return () => window.clearTimeout(timer);
  }, [index]);

  // Escape exits the tour wherever focus is (and doesn't also close the spotlighted window).
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      endTour();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);

  const go = (d: number) => setIndex((i) => Math.min(TOUR_STEPS.length - 1, Math.max(0, i + d)));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      endTour();
    }
  };

  const pad = 6;
  return (
    <>
      {/* The dim layer has a window-shaped hole cut out of it (an even-odd polygon), and the spotlight draws the
          outline around that hole. */}
      <div
        className="tour-dim"
        aria-hidden="true"
        style={
          spot
            ? {
                clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${spot.left - pad}px ${spot.top - pad}px, ${spot.left + spot.width + pad}px ${spot.top - pad}px, ${spot.left + spot.width + pad}px ${spot.top + spot.height + pad}px, ${spot.left - pad}px ${spot.top + spot.height + pad}px, ${spot.left - pad}px ${spot.top - pad}px)`,
              }
            : undefined
        }
      />
      {spot && (
        <div className="tour-spot" aria-hidden="true" style={{ left: spot.left - pad, top: spot.top - pad, width: spot.width + pad * 2, height: spot.height + pad * 2 }} />
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape exits the tour */}
      <div
        ref={bubbleRef}
        className="tour-tip"
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-tip-title"
        aria-describedby="tour-tip-text"
        onKeyDown={onKeyDown}
      >
        <ol className="tour-dots" aria-hidden="true">
          {TOUR_STEPS.map((s, i) => (
            <li key={s.title} className={i === index ? 'is-on' : undefined} />
          ))}
        </ol>
        <h2 id="tour-tip-title">{step.title}</h2>
        <p id="tour-tip-text">{step.body}</p>
        {step.extras && (
          <ul className="tour-extras">
            {EXTRAS.map((e) => (
              <li key={e.label}>
                <Icon name={e.icon} size={28} />
                <span>
                  <strong>{e.label}</strong>
                  {e.text}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="tour-foot">
          <span className="tour-count">
            {index + 1} of {TOUR_STEPS.length}
          </span>
          {!last && (
            <button type="button" className="tour-exit" onClick={endTour}>
              Exit tour
            </button>
          )}
          {index > 0 && (
            <button type="button" className="btn" onClick={() => go(-1)}>
              Back
            </button>
          )}
          <button type="button" className="btn btn-primary" ref={nextRef} onClick={
              last
                ? () => {
                    endTour();
                    unlock('guided');
                  }
                : () => go(1)
            }>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </>
  );
}
