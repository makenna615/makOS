import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { APPS, LINKS } from '../data/apps';
import { getNowPlaying, subscribeNowPlaying } from '../music/nowPlaying';
import { taskbarButtonId } from '../store/actions';
import { getFocusedId, useWindowStore } from '../store/windows';
import { Clock } from './Clock';
import { Icon } from './Icons';
import { StartMenu } from './StartMenu';
import { TrayBalloon } from './TrayBalloon';
import { WeatherWidget } from './Weather';

interface TaskbarProps {
  onRestart: () => void;
  onSearch: () => void;
  onShutDown: () => void;
}

export function Taskbar({ onRestart, onSearch, onShutDown }: TaskbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const windows = useWindowStore((s) => s.windows);
  const focusedId = useWindowStore(getFocusedId);
  const toggleFromTaskbar = useWindowStore((s) => s.toggleFromTaskbar);
  const musicPlaying = useSyncExternalStore(subscribeNowPlaying, () => getNowPlaying() !== null, () => false);

  const closeMenu = useCallback((returnFocus: boolean) => {
    setMenuOpen(false);
    if (returnFocus) startRef.current?.focus();
  }, []);

  // Taskbar buttons keep the order windows were opened in, like a real OS.
  const taskbarIds = Object.keys(windows) as (keyof typeof windows)[];

  return (
    <nav className="taskbar" aria-label="Taskbar">
      <button
        ref={startRef}
        type="button"
        id="taskbar-start"
        className="start-button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? 'start-menu' : undefined}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <Icon name="logo" size={22} />
        <span>makOS</span>
      </button>
      {menuOpen && <StartMenu onClose={closeMenu} onRestart={onRestart} onShutDown={onShutDown} />}
      <button type="button" className="taskbar-search" title="Search (Ctrl+K)" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}>
        <Icon name="search" size={18} />
        <span className="taskbar-search-label">Search</span>
      </button>

      <ul className="taskbar-windows" aria-label="Open windows">
        {taskbarIds.map((id) => {
          const win = windows[id];
          const app = APPS[id];
          const active = focusedId === id;
          const playing = id === 'maktunes' && musicPlaying;
          return (
            <li key={id}>
              <button
                type="button"
                id={taskbarButtonId(id)}
                className={`taskbar-window${active ? ' is-active' : ''}${win?.minimized ? ' is-minimized' : ''}`}
                aria-pressed={active}
                aria-label={`${app.label}${playing ? ', playing' : ''}${win?.minimized ? ' (minimized)' : ''}`}
                onClick={() => toggleFromTaskbar(id)}
              >
                <Icon name={app.icon} size={16} />
                <span className="taskbar-window-label">{app.label}</span>
                {playing && (
                  <span className="taskbar-eq" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="tray">
        <TrayBalloon onSearch={onSearch} />
        {/* Always-visible resume shortcut, as a tray icon. The plain-text version stays in the start menu. */}
        <a
          className="tray-icon"
          href={LINKS.resumePdf}
          target="_blank"
          rel="noreferrer"
          title="Resume (PDF)"
          aria-label="Resume (PDF)"
        >
          <Icon name="resume" size={18} />
        </a>
        <span className="tray-divider" aria-hidden="true" />
        <WeatherWidget />
        <span className="tray-divider" aria-hidden="true" />
        <Clock />
      </div>
    </nav>
  );
}
