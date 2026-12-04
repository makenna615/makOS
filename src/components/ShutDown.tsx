import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { useThemeStore } from '../theme/theme';
import { Icon } from './Icons';

export interface ShutDownDialogProps {
  onShutDown: () => void;
  onRestart: () => void;
  onCancel: () => void;
}

/**
 * Confirmation before shutting down, styled per theme: the Windows XP "Turn off computer" box (Turn Off /
 * Restart / Cancel), a macOS-style alert, or a sci-fi "initiate shutdown" prompt.
 */
export function ShutDownDialog({ onShutDown, onRestart, onCancel }: ShutDownDialogProps) {
  const theme = useThemeStore((s) => s.theme);
  const primary = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => primary.current?.focus(), []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onCancel();
    }
    // Keep focus inside while it's open.
    if (event.key === 'Tab') {
      const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button') ?? []);
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    }
  };

  const title = theme === 'retro' ? 'Turn off makOS' : theme === 'modern' ? 'Are you sure you want to shut down makOS now?' : 'Initiate shutdown sequence?';
  const text =
    theme === 'retro'
      ? 'What do you want makOS to do?'
      : theme === 'modern'
        ? 'Open windows will close. You can start makOS again right away.'
        : 'All windows will be closed. Reboot is available at any time.';

  return (
    <div className={`shutdown-backdrop is-${theme}`}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape cancels, Tab stays inside */}
      <div className="shutdown-dialog" role="alertdialog" aria-modal="true" aria-labelledby="shutdown-title" aria-describedby="shutdown-text" ref={dialog} onKeyDown={onKeyDown}>
        <div className="shutdown-head">
          {theme === 'modern' && (
            <span className="shutdown-app-icon" aria-hidden="true">
              <Icon name="logo" size={56} />
            </span>
          )}
          <h2 id="shutdown-title">{title}</h2>
          {theme === 'retro' && (
            <span className="shutdown-xp-logo" aria-hidden="true">
              <Icon name="logo" size={28} />
            </span>
          )}
        </div>
        <p id="shutdown-text">{text}</p>
        {theme === 'retro' ? (
          <div className="shutdown-xp-choices">
            <button type="button" className="shutdown-xp is-off" ref={primary} onClick={onShutDown}>
              <span aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <path d="M8 6.5a7.5 7.5 0 1 0 8 0" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
                  <path d="M12 3v8" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              </span>
              Turn Off
            </button>
            <button type="button" className="shutdown-xp is-restart" onClick={onRestart}>
              <span aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <path d="M17.5 8.5A7 7 0 1 0 19 13" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
                  <path d="M18.5 3.5v5h-5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              Restart
            </button>
          </div>
        ) : null}
        <div className="shutdown-actions">
          {theme === 'retro' ? (
            <button type="button" className="btn" onClick={onCancel}>
              Cancel
            </button>
          ) : (
            <>
              <button type="button" className="btn" onClick={onCancel}>
                {theme === 'future' ? 'Abort' : 'Cancel'}
              </button>
              <button type="button" className="btn btn-primary" ref={primary} onClick={onShutDown}>
                {theme === 'future' ? 'Confirm' : 'Shut Down'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The "off" screen: Retro shows the classic orange "It's now safe to turn off your computer", Modern a quiet
 * dark screen with the logo, Future a terminal halt log. "Start makOS" boots back up.
 */
export function ShutDownScreen({ onStart }: { onStart: () => void }) {
  const theme = useThemeStore((s) => s.theme);
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => start.current?.focus(), []);
  return (
    <main className={`shutdown-screen is-${theme}`}>
      {theme === 'retro' && (
        <>
          <h1>
            It&apos;s now safe to turn off
            <br />
            your computer.
          </h1>
          <p>(Or start makOS back up.)</p>
        </>
      )}
      {theme === 'modern' && (
        <>
          <span className="shutdown-screen-logo" aria-hidden="true">
            <Icon name="logo" size={64} />
          </span>
          <h1>makOS is shut down</h1>
          <p>It&apos;s safe to close this tab, or start back up.</p>
        </>
      )}
      {theme === 'future' && (
        <>
          <h1 className="visually-hidden">makOS is shut down</h1>
          <pre aria-hidden="true">
            {'> shutdown -h now\n> closing windows ........ done\n> all processes halted\n> SAFE TO POWER OFF'}
            <span className="shutdown-cursor">_</span>
          </pre>
          <p>// or start makOS to reboot</p>
        </>
      )}
      <button type="button" className="btn btn-primary shutdown-start" ref={start} onClick={onStart}>
        Start makOS
      </button>
    </main>
  );
}
