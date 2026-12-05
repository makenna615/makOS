import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { REDUCED_MOTION_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { unlock } from '../achievements/achievements';
import { setNowPlaying } from '../music/nowPlaying';
import { Player } from '../music/player';
import { TRACKS, trackLength } from '../music/tracks';
import { VISUALIZATIONS, isVizId, startVisualizer, vizName, type VizId } from '../music/visualizers';
import { useThemeStore } from '../theme/theme';

// ---------- Saved options ----------
const PREFS_KEY = 'makos:maktunes';
interface Prefs {
  volume: number;
  viz: VizId;
}
function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
    const volume = typeof raw.volume === 'number' && Number.isFinite(raw.volume) ? Math.min(100, Math.max(0, Math.round(raw.volume))) : 70;
    return { volume, viz: isVizId(raw.viz) ? raw.viz : 'bars' };
  } catch {
    return { volume: 70, viz: 'bars' };
  }
}
function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* options just aren't remembered */
  }
}

const fmt = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const Svg = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    {children}
  </svg>
);

/**
 * makTunes: a retro media player with original music generated live in the browser and classic-style
 * visualizations. Keeps playing while minimized; closing the window stops the music.
 */
export function MakTunes() {
  const theme = useThemeStore((s) => s.theme);
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const [prefs, setPrefs] = useState(readPrefs);
  const [player] = useState(() => new Player(prefs.volume / 100));
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const canFullscreen = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  // The drawing loop reads the latest choices from here, so it never has to restart.
  const live = useRef({ viz: prefs.viz, theme, reducedMotion });
  useEffect(() => {
    live.current = { viz: prefs.viz, theme, reducedMotion };
  }, [prefs.viz, theme, reducedMotion]);

  useEffect(() => player.subscribe(rerender), [player]);
  // Closing the window stops the music and frees the audio device.
  useEffect(() => () => player.dispose(), [player]);

  // The clock under the seek bar.
  useEffect(() => {
    const id = window.setInterval(() => setElapsed(player.elapsed()), 250);
    return () => window.clearInterval(id);
  }, [player]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return startVisualizer(canvas, {
      getAnalyser: () => player.analyser,
      isPlaying: () => player.playing,
      getViz: () => live.current.viz,
      getTheme: () => live.current.theme,
      reducedMotion: () => live.current.reducedMotion,
    });
  }, [player]);

  // While music plays, the screensaver can show this visualization (see Screensaver).
  useEffect(() => {
    if (!player.playing) {
      setNowPlaying(null);
      return;
    }
    setNowPlaying({
      title: player.track.title,
      paint: (canvas) =>
        startVisualizer(canvas, {
          getAnalyser: () => player.analyser,
          isPlaying: () => player.playing,
          getViz: () => live.current.viz,
          getTheme: () => live.current.theme,
          reducedMotion: () => live.current.reducedMotion,
        }),
    });
  }, [player, player.playing, player.index]);
  useEffect(() => () => setNowPlaying(null), []);

  // Full-screen visualization: double-click the screen, press F, or use the button. Esc leaves.
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement !== null && document.fullscreenElement === screenRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = () => {
    const screen = screenRef.current;
    if (!screen || !canFullscreen) return;
    if (document.fullscreenElement === screen) void document.exitFullscreen().catch(() => {});
    else void screen.requestFullscreen().catch(() => {});
  };

  const track = player.track;
  const length = trackLength(track);

  const updatePrefs = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(next);
  };

  const play = (fn: () => boolean | void) => {
    const ok = fn();
    if (ok === false) setUnsupported(true);
    else setStarted(true);
    if (player.playing) unlock('dj');
    setElapsed(player.elapsed());
  };
  const togglePlay = () => play(() => player.toggle());
  /** Silent when muted or when the volume is all the way down; the speaker icon shows either the same way. */
  const silent = player.muted || prefs.volume === 0;
  const toggleMute = () => {
    if (!silent) player.setMuted(true);
    else if (prefs.volume > 0) player.setMuted(false);
    else {
      // Volume was dragged to zero: unmuting brings it back to a comfortable level.
      player.setVolume(0.5);
      updatePrefs({ volume: 50 });
    }
  };
  const choose = (i: number) => play(() => (player.select(i, true), player.playing));
  const stepViz = (d: number) => {
    const i = VISUALIZATIONS.findIndex((v) => v.id === prefs.viz);
    updatePrefs({ viz: VISUALIZATIONS[(i + d + VISUALIZATIONS.length) % VISUALIZATIONS.length]!.id });
  };

  // Shortcuts work whenever the makTunes window is active, even if focus is on its frame (after clicking the screen).
  const onShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    const root = rootRef.current;
    const container = root?.closest('.window, .mobile-sheet') ?? root;
    const target = document.activeElement;
    // In full screen only the visualization is visible, so the shortcuts apply wherever focus happens to be.
    const isFullscreen = screenRef.current !== null && document.fullscreenElement === screenRef.current;
    if (!root || !container || !(target instanceof HTMLElement)) return;
    if (!isFullscreen && !(container === target || container.contains(target))) return;
    if (target.closest('input, select') || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    if (event.key === ' ' && !target.closest('button')) {
      event.preventDefault();
      togglePlay();
    } else if (event.key === 'v' || event.key === 'V') {
      stepViz(1);
    } else if (event.key === 'f' || event.key === 'F') {
      toggleFullscreen();
    } else if (event.key === 'm' || event.key === 'M') {
      toggleMute();
    } else if (event.key === 'ArrowRight' && !target.closest('.mt-playlist')) {
      event.preventDefault();
      player.next();
    } else if (event.key === 'ArrowLeft' && !target.closest('.mt-playlist')) {
      event.preventDefault();
      player.previous();
    }
  });
  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => onShortcut(event);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const vizLabel = vizName(prefs.viz);

  return (
    <div className="app maktunes" ref={rootRef}>
      <div className="mt-body">
        <div className="mt-top">
          <p className="mt-now">
            {player.playing ? 'Now Playing: ' : started ? 'Paused: ' : 'Ready: '}
            <b>{track.title}</b> · makTunes Originals
          </p>
          <div className="mt-viz-pick">
            <button type="button" className="mt-small" aria-label="Previous visualization" onClick={() => stepViz(-1)}>
              ◀
            </button>
            <select aria-label="Visualization" value={prefs.viz} onChange={(e: ChangeEvent<HTMLSelectElement>) => isVizId(e.target.value) && updatePrefs({ viz: e.target.value })}>
              {VISUALIZATIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <button type="button" className="mt-small" aria-label="Next visualization" onClick={() => stepViz(1)}>
              ▶
            </button>
            {canFullscreen && (
              <button type="button" className="mt-small" aria-label="Full screen visualization" title="Full screen (F)" onClick={toggleFullscreen}>
                <Svg>
                  <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" stroke="currentColor" strokeWidth="1.8" fill="none" />
                </Svg>
              </button>
            )}
          </div>
        </div>

        {/* Double-clicking the picture toggles full screen; the button above does the same for keyboards and screen readers. */}
        <div className="mt-screen" ref={screenRef} onDoubleClick={toggleFullscreen}>
          <canvas ref={canvasRef} aria-hidden="true" />
          {fullscreen && (
            <p className="mt-fs-hint" aria-hidden="true">
              {track.title} · Esc to exit
            </p>
          )}
          {!started && !unsupported && <p className="mt-idle">Press ▶ to start the music</p>}
          {unsupported && <p className="mt-idle">Sorry, this browser can't play audio.</p>}
          <p className="mt-overlay" aria-hidden="true">
            <span>{track.title}</span>
            <span>{vizLabel}</span>
          </p>
        </div>

        <ul className="mt-playlist" aria-label="Playlist">
          {TRACKS.map((t, i) => (
            <li key={t.id}>
              <button type="button" aria-current={i === player.index ? 'true' : undefined} onClick={() => choose(i)}>
                <span className="mt-n" aria-hidden="true">
                  {i + 1}.
                </span>
                <span className="mt-t">{t.title}</span>
                <span className="mt-d">
                  <span className="visually-hidden">, </span>
                  {fmt(trackLength(t))}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-bar">
          <div className="mt-ctrls">
            <button type="button" className="mt-ctrl" aria-label="Previous track" onClick={() => player.previous()}>
              <Svg>
                <path d="M3 2h2v12H3zM14 2v12L6 8z" fill="currentColor" />
              </Svg>
            </button>
            <button type="button" className="mt-ctrl mt-play" aria-label={player.playing ? 'Pause' : 'Play'} onClick={togglePlay}>
              <Svg>
                {player.playing ? (
                  <>
                    <rect x="3" y="2" width="3.5" height="12" fill="currentColor" />
                    <rect x="9.5" y="2" width="3.5" height="12" fill="currentColor" />
                  </>
                ) : (
                  <path d="M4 2l10 6-10 6z" fill="currentColor" />
                )}
              </Svg>
            </button>
            <button type="button" className="mt-ctrl" aria-label="Stop" onClick={() => player.stop()}>
              <Svg>
                <rect x="3" y="3" width="10" height="10" fill="currentColor" />
              </Svg>
            </button>
            <button type="button" className="mt-ctrl" aria-label="Next track" onClick={() => player.next()}>
              <Svg>
                <path d="M11 2h2v12h-2zM2 2v12l8-6z" fill="currentColor" />
              </Svg>
            </button>
          </div>
          <button type="button" className="mt-ctrl" aria-label="Shuffle" aria-pressed={player.shuffle} onClick={() => player.setShuffle(!player.shuffle)}>
            <Svg>
              <path d="M1 4h3l6 8h3M1 12h3l2-2.7M10 4h3M11 2l2 2-2 2M11 10l2 2-2 2" stroke="currentColor" strokeWidth="1.5" fill="none" />
            </Svg>
          </button>
          <div className="mt-seek">
            <span aria-hidden="true">{fmt(elapsed)}</span>
            <input
              type="range"
              min={0}
              max={1000}
              value={Math.round((Math.min(elapsed, length) / length) * 1000)}
              aria-label="Position"
              aria-valuetext={`${fmt(elapsed)} of ${fmt(length)}`}
              onChange={(e) => {
                player.seek(Number(e.target.value) / 1000);
                setElapsed(player.elapsed());
              }}
            />
            <span aria-hidden="true">{fmt(length)}</span>
          </div>
          <div className="mt-vol">
            <button type="button" className="mt-mute" aria-label={silent ? 'Unmute' : 'Mute'} aria-pressed={silent} title={silent ? 'Unmute (M)' : 'Mute (M)'} onClick={toggleMute}>
              <Svg>
                <path d="M2 6h3l4-3v10L5 10H2z" fill="currentColor" />
                {silent ? (
                  <path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                ) : (
                  <path d="M11 5c1.5 1.5 1.5 4.5 0 6" stroke="currentColor" strokeWidth="1.4" fill="none" />
                )}
              </Svg>
            </button>
            <input
              aria-label="Volume"
              type="range"
              min={0}
              max={100}
              value={player.muted ? 0 : prefs.volume}
              onChange={(e) => {
                const volume = Number(e.target.value);
                player.setVolume(volume / 100);
                updatePrefs({ volume });
              }}
            />
          </div>
        </div>
      </div>
      <p className="visually-hidden" role="status">
        {player.playing ? `Now playing ${track.title}` : ''}
      </p>
    </div>
  );
}
