import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { APPS, DESKTOP_APPS, GAME_APPS, LINKS, type AppId } from '../data/apps';
import { openApp } from '../store/actions';
import { startTour } from '../tour/tourState';
import { Icon } from './Icons';

interface StartMenuProps {
  onClose: (returnFocus: boolean) => void;
  onRestart: () => void;
  onShutDown: () => void;
}

type SubId = 'projects' | 'games';

/** Folders that open a submenu: an "All …" item for the folder itself, then its contents. */
const SUBMENUS: Record<SubId, { all: string; items: AppId[] }> = {
  projects: { all: 'All projects', items: ['fourth-down', 'perfumes'] },
  games: { all: 'All games', items: GAME_APPS },
};
/** The big rows at the top of the left column, with descriptions. */
const MAIN: AppId[] = ['about', 'resume', 'projects', 'contact'];
/** Everything else on the desktop (minus the projects, which live in their submenu) as smaller rows. */
const MORE = DESKTOP_APPS.filter((id) => !MAIN.includes(id) && !SUBMENUS.projects.items.includes(id));

/** The items of one menu level (not those of a submenu nested inside it). */
const itemsOf = (menu: Element | null | undefined) =>
  Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []).filter((el) => el.closest('[role="menu"]') === menu);

const isSub = (id: AppId): id is SubId => id in SUBMENUS;
/** How long the pointer has to rest on a row before its submenu opens or closes (so a diagonal move into a submenu doesn't close it). */
const HOVER_DELAY = 200;

/**
 * Two columns, like XP's Start menu: the main apps on the left (Projects and Games open submenus), quick links on
 * the right, and Restart / Shut Down along the bottom. WAI-ARIA menu pattern: arrow keys / Home / End move,
 * → or Enter opens a submenu, ← or Escape closes it, Escape at the top level closes the menu and returns focus
 * to Start.
 */
export function StartMenu({ onClose, onRestart, onShutDown }: StartMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  /** The open submenu, and whether to move focus into it (when opened from the keyboard). */
  const [sub, setSub] = useState<{ id: SubId; focus: boolean } | null>(null);

  useEffect(() => {
    itemsOf(menuRef.current)[0]?.focus();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement;
      if (!rootRef.current?.contains(target) && !target.closest('.start-button')) onClose(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.clearTimeout(hoverTimer.current);
    };
  }, [onClose]);

  // Opened from the keyboard: move focus to the submenu's first item.
  useEffect(() => {
    if (sub?.focus) itemsOf(document.getElementById(`start-sub-${sub.id}`))[0]?.focus();
  }, [sub]);

  const closeSub = (focusTrigger: boolean) => {
    if (sub && focusTrigger) document.getElementById(`start-trigger-${sub.id}`)?.focus();
    setSub(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const active = document.activeElement as HTMLElement | null;
    const menu = active?.closest('[role="menu"]');
    const inSub = !!menu && menu !== menuRef.current;
    const list = itemsOf(menu ?? menuRef.current);
    const index = active ? list.indexOf(active) : -1;
    const go = (i: number) => {
      event.preventDefault();
      list[(i + list.length) % list.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        return go(index + 1);
      case 'ArrowUp':
        return go(index - 1);
      case 'Home':
        return go(0);
      case 'End':
        return go(list.length - 1);
      case 'ArrowRight': {
        const id = active?.dataset.sub as SubId | undefined;
        if (!inSub && id) {
          event.preventDefault();
          setSub({ id, focus: true });
        }
        return;
      }
      case 'ArrowLeft':
        if (inSub) {
          event.preventDefault();
          closeSub(true);
        }
        return;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        if (inSub) return closeSub(true);
        return onClose(true);
      case 'Tab':
        return onClose(false);
    }
  };

  /** Mouse hover opens a row's submenu, or closes the open one, after a short rest. Touch uses taps instead. */
  const onRowHover = (id: SubId | null) => (event: ReactPointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(hoverTimer.current);
    if ((sub?.id ?? null) === id) return;
    hoverTimer.current = window.setTimeout(() => setSub(id ? { id, focus: false } : null), HOVER_DELAY);
  };
  const keepSub = () => window.clearTimeout(hoverTimer.current);
  /** The highlight follows the mouse (as in XP), so the keyboard's highlight and the hovered row never both show. */
  const followPointer = (event: ReactPointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const item = (event.target as HTMLElement).closest<HTMLElement>('[role="menuitem"]');
    if (item && item !== document.activeElement) item.focus({ preventScroll: true });
  };

  const launch = (id: AppId) => {
    onClose(false);
    openApp(id, document.querySelector('.start-button'));
  };

  const row = (id: AppId, small: boolean) => {
    const app = APPS[id];
    if (isSub(id)) {
      const open = sub?.id === id;
      const contents = SUBMENUS[id].items;
      return (
        <li role="none" key={id} className="start-has-sub" onPointerEnter={onRowHover(id)}>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            id={`start-trigger-${id}`}
            data-sub={id}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={open ? `start-sub-${id}` : undefined}
            className={small ? 'is-small' : undefined}
            onClick={(e: MouseEvent) => {
              window.clearTimeout(hoverTimer.current);
              setSub({ id, focus: e.detail === 0 }); // detail 0: Enter or Space, not a click
            }}
          >
            <Icon name={app.icon} size={small ? 22 : 28} />
            <span>
              <span className="start-item-title">{app.label}</span>
              {!small && <span className="start-item-desc">{contents.map((c) => APPS[c].label).join(', ')}</span>}
            </span>
            <span className="start-arrow" aria-hidden="true" />
          </button>
          {open && (
            <ul
              className={`start-sub${id === 'games' ? ' is-up' : ''}`}
              role="menu"
              id={`start-sub-${id}`}
              aria-label={app.label}
              onPointerEnter={keepSub}
            >
              <li role="none">
                <button type="button" role="menuitem" tabIndex={-1} onClick={() => launch(id)}>
                  <Icon name={app.icon} size={28} />
                  <span>
                    <span className="start-item-title">{SUBMENUS[id].all}</span>
                    <span className="start-item-desc">{app.description}</span>
                  </span>
                </button>
              </li>
              <li role="separator" className="start-separator" />
              {contents.map((c) => (
                <li role="none" key={c}>
                  <button type="button" role="menuitem" tabIndex={-1} onClick={() => launch(c)}>
                    <Icon name={APPS[c].icon} size={28} />
                    <span>
                      <span className="start-item-title">{APPS[c].label}</span>
                      <span className="start-item-desc">{APPS[c].description}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </li>
      );
    }
    return (
      <li role="none" key={id} onPointerEnter={onRowHover(null)}>
        <button type="button" role="menuitem" tabIndex={-1} className={small ? 'is-small' : undefined} onClick={() => launch(id)}>
          <Icon name={app.icon} size={small ? 22 : 28} />
          <span>
            <span className="start-item-title">{app.label}</span>
            {!small && <span className="start-item-desc">{app.description}</span>}
          </span>
        </button>
      </li>
    );
  };

  const link = (key: string, icon: Parameters<typeof Icon>[0]['name'], label: string, props: { href?: string; onClick?: () => void }) => (
    <li role="none" key={key} onPointerEnter={onRowHover(null)}>
      {props.href ? (
        <a role="menuitem" tabIndex={-1} className="is-small" href={props.href} target="_blank" rel="noreferrer">
          <Icon name={icon} size={22} />
          <span className="start-item-title">{label}</span>
        </a>
      ) : (
        <button type="button" role="menuitem" tabIndex={-1} className="is-small" onClick={props.onClick}>
          <Icon name={icon} size={22} />
          <span className="start-item-title">{label}</span>
        </button>
      )}
    </li>
  );

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="start-menu" ref={rootRef} onKeyDown={onKeyDown} onPointerOver={followPointer}>
      <div className="start-menu-header">
        <span className="start-avatar" aria-hidden="true">
          MP
        </span>
        <div>
          <p className="start-name">Makenna Peters</p>
          <p className="start-role">Full-stack software engineer</p>
        </div>
      </div>
      <div className="start-menu-list" role="menu" id="start-menu" aria-label="makOS start menu" ref={menuRef}>
        <div className="start-cols" role="none">
          <ul className="start-col-main" role="none">
            {MAIN.map((id) => row(id, false))}
            <li role="separator" className="start-separator" />
            {MORE.map((id) => row(id, true))}
          </ul>
          <ul className="start-col-side" role="group" aria-label="Quick links">
            <li role="none" className="start-col-title">
              <span aria-hidden="true">Quick links</span>
            </li>
            {link('txt', 'text', 'Plain-text resume', { href: LINKS.resumeTxt })}
            {link('src', 'projects', 'Source on GitHub', { href: LINKS.repo })}
            <li role="separator" className="start-separator" />
            {link('tour', 'about', 'Take the tour', {
              onClick: () => {
                onClose(false);
                startTour();
              },
            })}
            {link('system', 'logo', 'About makOS', { onClick: () => launch('system') })}
            {link('achievements', 'trophy', 'Achievements', { onClick: () => launch('achievements') })}
          </ul>
        </div>
        <div role="none" className="start-menu-footer" onPointerEnter={onRowHover(null)}>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="start-restart"
            onClick={() => {
              onClose(false);
              onRestart();
            }}
          >
            <Icon name="restart" size={20} />
            <span className="start-item-title">Restart</span>
          </button>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="start-shutdown"
            onClick={() => {
              onClose(false);
              onShutDown();
            }}
          >
            <Icon name="power" size={20} />
            <span className="start-item-title">Shut Down</span>
          </button>
        </div>
      </div>
    </div>
  );
}
