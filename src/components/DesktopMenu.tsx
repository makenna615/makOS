import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { KeyboardEvent, ReactNode } from 'react';
import { APPS, type AppId } from '../data/apps';
import { THEMES, useThemeStore } from '../theme/theme';
import { Icon } from './Icons';

export type MenuTarget = { kind: 'desktop' } | { kind: 'icon'; id: AppId };

export interface DesktopMenuActions {
  arrange: (by: 'name' | 'default') => void;
  refresh: () => void;
  newNote: () => void;
  canAddNote: boolean;
  setTheme: (id: (typeof THEMES)[number]['id']) => void;
  search: () => void;
  open: (id: AppId) => void;
  iconProperties: (id: AppId) => void;
}

type SubId = 'arrange' | 'new' | 'theme';
const HOVER_DELAY = 180;

/** The items of one menu level (not those of a submenu nested inside it). */
const itemsOf = (menu: Element | null | undefined) =>
  Array.from(menu?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []).filter((el) => el.closest('[role="menu"]') === menu && !el.hasAttribute('aria-disabled'));

/**
 * The desktop's right-click menu (also Shift+F10 or the Menu key on an icon), in the style of each theme: an XP
 * context menu, a macOS menu, a HUD panel. WAI-ARIA menu pattern, like the Start menu.
 */
export function DesktopMenu({ x, y, target, actions, onClose }: { x: number; y: number; target: MenuTarget; actions: DesktopMenuActions; onClose: (returnFocus: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef(0);
  const [sub, setSub] = useState<{ id: SubId; focus: boolean } | null>(null);
  const theme = useThemeStore((s) => s.theme);

  // Keep the menu on screen (flipping up or left near the edges), then focus its first item.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.max(4, Math.min(x, window.innerWidth - r.width - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(y, window.innerHeight - r.height - 4))}px`;
    itemsOf(el.querySelector('[role="menu"]'))[0]?.focus();
  }, [x, y]);

  // Submenus open to the right, or to the left when there's no room.
  useLayoutEffect(() => {
    if (!sub) return;
    const panel = ref.current?.querySelector<HTMLElement>(`#desktop-sub-${sub.id}`);
    if (!panel) return;
    if (panel.getBoundingClientRect().right > window.innerWidth - 4) panel.classList.add('is-left');
    if (sub.focus) itemsOf(panel)[0]?.focus();
  }, [sub]);

  // Clicking elsewhere, resizing or scrolling closes it.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose(false);
    };
    const close = () => onClose(false);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      window.clearTimeout(hoverTimer.current);
    };
  }, [onClose]);

  const run = (fn: () => void) => () => {
    onClose(false);
    fn();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const active = document.activeElement as HTMLElement | null;
    const menu = active?.closest('[role="menu"]');
    const inSub = !!menu && menu.classList.contains('cm-sub');
    const list = itemsOf(menu);
    const i = active ? list.indexOf(active) : -1;
    const go = (n: number) => {
      event.preventDefault();
      list[(n + list.length) % list.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        return go(i + 1);
      case 'ArrowUp':
        return go(i - 1);
      case 'Home':
        return go(0);
      case 'End':
        return go(list.length - 1);
      case 'ArrowRight': {
        const id = active?.dataset.sub as SubId | undefined;
        if (id && !inSub) {
          event.preventDefault();
          setSub({ id, focus: true });
        }
        return;
      }
      case 'ArrowLeft':
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        if (inSub) {
          const trigger = ref.current?.querySelector<HTMLElement>(`[data-sub="${sub?.id}"]`);
          setSub(null);
          trigger?.focus();
        } else if (event.key === 'Escape') onClose(true);
        return;
      case 'Tab':
        event.preventDefault();
        onClose(true);
    }
  };

  const hover = (id: SubId | null) => () => {
    window.clearTimeout(hoverTimer.current);
    if ((sub?.id ?? null) === id) return;
    hoverTimer.current = window.setTimeout(() => setSub(id ? { id, focus: false } : null), HOVER_DELAY);
  };

  // Top-level items close an open submenu when hovered; items inside a submenu (sub) don't.
  const item = (label: ReactNode, onClick: () => void, extra: { kbd?: string; disabled?: boolean; bold?: boolean; sub?: boolean } = {}) => (
    <li role="none" onPointerEnter={extra.sub ? undefined : hover(null)}>
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className={`cm-item${extra.bold ? ' cm-default' : ''}`}
        aria-disabled={extra.disabled || undefined}
        onClick={() => !extra.disabled && run(onClick)()}
      >
        {label}
        {extra.kbd && <kbd>{extra.kbd}</kbd>}
      </button>
    </li>
  );

  const submenu = (id: SubId, label: string, children: ReactNode) => (
    <li role="none" className="cm-has-sub" onPointerEnter={hover(id)}>
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className="cm-item"
        data-sub={id}
        aria-haspopup="menu"
        aria-expanded={sub?.id === id}
        onClick={(e) => setSub({ id, focus: e.detail === 0 })}
      >
        {label}
        <span className="cm-arrow" aria-hidden="true" />
      </button>
      {sub?.id === id && (
        <ul className="cm cm-sub" role="menu" id={`desktop-sub-${id}`} aria-label={label} onPointerEnter={() => window.clearTimeout(hoverTimer.current)}>
          {children}
        </ul>
      )}
    </li>
  );

  const separator = <li role="separator" className="cm-sep" />;

  return createPortal(
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys and Escape for the whole menu
    <div className="cm-wrap" ref={ref} style={{ left: x, top: y }} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()}>
      {target.kind === 'icon' ? (
        <ul className="cm" role="menu" aria-label={`${APPS[target.id].label} menu`}>
          {item('Open', () => actions.open(target.id), { bold: true })}
          {separator}
          {item('Properties', () => actions.iconProperties(target.id))}
        </ul>
      ) : (
        <ul className="cm" role="menu" aria-label="Desktop menu">
          {submenu(
            'arrange',
            'Arrange icons',
            <>
              {item('By name', () => actions.arrange('name'), { sub: true })}
              {item('Default order', () => actions.arrange('default'), { sub: true })}
            </>,
          )}
          {item('Refresh', actions.refresh)}
          {separator}
          {submenu('new', 'New', item(actions.canAddNote ? 'Sticky note' : 'Sticky note (12 max)', actions.newNote, { disabled: !actions.canAddNote, sub: true }))}
          {separator}
          {submenu(
            'theme',
            'Theme',
            THEMES.map((t) => (
              <li role="none" key={t.id}>
                <button type="button" role="menuitemradio" tabIndex={-1} className="cm-item" aria-checked={theme === t.id} onClick={run(() => actions.setTheme(t.id))}>
                  <span className="cm-check" aria-hidden="true">
                    {theme === t.id ? '●' : ''}
                  </span>
                  {t.label}
                </button>
              </li>
            )),
          )}
          {item('Search…', actions.search, { kbd: 'Ctrl+K' })}
          {item('Open Terminal', () => actions.open('terminal'))}
          {item('Achievements', () => actions.open('achievements'))}
          {separator}
          {item('Properties', () => actions.open('system'))}
        </ul>
      )}
    </div>,
    document.body,
  );
}

const TYPE: Partial<Record<AppId, string>> = {
  projects: 'Folder',
  games: 'Folder',
  'fourth-down': 'Project',
  perfumes: 'Project',
};

/** An icon's Properties box (from its right-click menu): what it is and what it does. */
export function IconProperties({ id, onClose }: { id: AppId; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const app = APPS[id];
  useEffect(() => okRef.current?.focus(), []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.key === 'Tab') {
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])];
      const i = items.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
  };

  return createPortal(
    // A click on the dimmed background closes it, like clicking away from a dialog.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div className="props-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape, Enter and Tab for the box */}
      <div className="props-dialog" role="dialog" aria-modal="true" aria-labelledby="props-title" ref={ref} onKeyDown={onKeyDown}>
        <div className="props-head">
          <h2 id="props-title">{app.label} Properties</h2>
          <button type="button" className="props-x" aria-label="Close" onClick={onClose}>
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="props-body">
          <div className="props-top">
            <Icon name={app.icon} size={40} />
            <strong>{app.label}</strong>
          </div>
          <dl>
            <dt>Type:</dt>
            <dd>{TYPE[id] ?? 'Application'}</dd>
            <dt>Description:</dt>
            <dd>{app.description}</dd>
            <dt>Opens:</dt>
            <dd>{TYPE[id] === 'Folder' ? 'A folder window' : 'A window'} (double-click, or Enter)</dd>
          </dl>
          <div className="props-actions">
            <button ref={okRef} type="button" className="btn btn-primary" onClick={onClose}>
              OK
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
