import { Suspense, useEffect, useRef, useState } from 'react';
import { APPS, DESKTOP_APPS, LINKS, type AppId } from '../data/apps';
import { APP_COMPONENTS } from '../apps/registry';
import { AppLoading } from './AppLoading';
import { LoadBoundary } from './LoadBoundary';
import { Clock } from './Clock';
import { Icon } from './Icons';
import { ThemeSwitch } from './ThemeSwitch';
import { Wallpaper } from './Wallpaper';
import { WeatherWidget } from './Weather';
import { startTour } from '../tour/tourState';

/**
 * Small screens get a phone-style launcher instead of draggable windows:
 * a list of apps, each opening as a full-screen sheet with a Back button.
 */
/** Ask the phone launcher to open an app as a sheet (search uses this). */
export const OPEN_APP_EVENT = 'makos:open-app';

export function MobileLauncher({ onRestart, onSearch, onShutDown }: { onRestart: () => void; onSearch: () => void; onShutDown: () => void }) {
  // Sheets opened from inside other sheets (Games → Bug Sweeper) stack up, so Back returns one level.
  const [stack, setStack] = useState<AppId[]>([]);
  const openId = stack.at(-1) ?? null;
  const openFromSheet = (id: AppId) =>
    setStack((s) => (s.includes(id) ? s.slice(0, s.indexOf(id) + 1) : [...s, id]));
  const lastId = useRef<AppId | null>(null);
  const sheetHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const id = (event as CustomEvent<AppId>).detail;
      if (typeof id === "string" && Object.hasOwn(APPS, id)) setStack([id]);
    };
    window.addEventListener(OPEN_APP_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_APP_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (openId) sheetHeading.current?.focus();
    else if (lastId.current) document.querySelector<HTMLElement>(`[data-app="${lastId.current}"]`)?.focus();
  }, [openId]);

  if (openId) {
    const app = APPS[openId];
    const Content = APP_COMPONENTS[openId];
    return (
      <div className="mobile">
        <section className="mobile-sheet" aria-labelledby="mobile-sheet-title">
          <header className="mobile-sheet-bar">
            <button type="button" className="mobile-back" onClick={() => setStack((s) => s.slice(0, -1))}>
              <span aria-hidden="true">‹</span> Back
            </button>
            <h2 id="mobile-sheet-title" ref={sheetHeading} tabIndex={-1}>
              {app.label}
            </h2>
          </header>
          <div className="mobile-sheet-body window-body">
            <LoadBoundary key={openId}>
              <Suspense fallback={<AppLoading />}>
                <Content onOpenApp={openFromSheet} />
              </Suspense>
            </LoadBoundary>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mobile">
      <Wallpaper />
      <header className="mobile-status">
        <span className="mobile-brand">
          <Icon name="logo" size={20} /> makOS
        </span>
        <span className="mobile-status-right">
          <WeatherWidget />
          <span className="tray-divider" aria-hidden="true" />
          <Clock placement="down" />
        </span>
      </header>
      <main className="mobile-home">
        <div className="mobile-theme">
          <ThemeSwitch />
        </div>
        <button type="button" className="mobile-search" onClick={onSearch}>
          <Icon name="search" size={18} />
          <span>Search apps, games, skills…</span>
        </button>
        <div className="mobile-intro">
          <h1>Makenna Peters</h1>
          <p>Full-stack software engineer: Ruby on Rails, React and TypeScript, 4+ years in K-12 EdTech.</p>
          <a className="btn" href={LINKS.resumeTxt}>
            Plain-text resume
          </a>
        </div>
        <ul className="mobile-apps" aria-label="Apps">
          {DESKTOP_APPS.map((id) => (
            <li key={id}>
              <button
                type="button"
                className="mobile-app"
                data-app={id}
                onClick={() => {
                  lastId.current = id;
                  setStack([id]);
                }}
              >
                <span className="desktop-icon-art">
                  <Icon name={APPS[id].icon} size={40} />
                </span>
                <span>{APPS[id].label}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mobile-system">
          <button type="button" className="btn" onClick={startTour}>
            Take the tour
          </button>
          <button type="button" className="btn" onClick={() => setStack(['system'])}>
            About makOS
          </button>
          <button type="button" className="btn" onClick={() => setStack(['achievements'])}>
            Achievements
          </button>
        </div>
        <div className="mobile-system">
          <button type="button" className="btn mobile-restart" onClick={onRestart}>
            <Icon name="restart" size={16} /> Restart
          </button>
          <button type="button" className="btn mobile-restart" onClick={onShutDown}>
            <Icon name="power" size={16} /> Shut Down
          </button>
        </div>
      </main>
    </div>
  );
}
