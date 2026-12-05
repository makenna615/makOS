import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App';
import { forgetAchievements, getAchievements, unlock } from '../achievements/achievements';
import { Achievements } from '../apps/Achievements';
import { useThemeStore } from '../theme/theme';
import { startTour } from '../tour/tourState';
import { MAX_NOTES, addNote, forgetNotes, getNotes, parseNotes, raiseNote, removeNote, updateNote } from './stickyNotesStore';

const desktop = () => screen.getByRole('list', { name: 'Desktop' });

describe('sticky notes store', () => {
  beforeEach(() => {
    localStorage.removeItem('makos:sticky-notes');
    forgetNotes();
  });

  it('adds, edits, raises and removes notes, up to 12, and keeps them', () => {
    const a = addNote(40, 60)!;
    const b = addNote(300, 80)!;
    updateNote(a, { text: 'hello', color: 'pink' });
    raiseNote(a);
    expect(getNotes().map((n) => n.id)).toEqual([b, a]);
    expect(getNotes()[1]).toMatchObject({ text: 'hello', color: 'pink', x: 40, y: 60 });
    forgetNotes();
    expect(getNotes()).toHaveLength(2); // saved
    removeNote(b);
    expect(getNotes().map((n) => n.id)).toEqual([a]);
    while (getNotes().length < MAX_NOTES) addNote(0, 0);
    expect(addNote(0, 0)).toBeNull();
  });

  it("doesn't overwrite notes another tab added", () => {
    addNote(10, 10);
    const other = JSON.parse(localStorage.getItem('makos:sticky-notes')!);
    other.push({ id: 'nother', x: 50, y: 50, color: 'green', text: 'from the other tab' });
    localStorage.setItem('makos:sticky-notes', JSON.stringify(other));
    addNote(20, 20);
    expect(getNotes().map((n) => n.text)).toContain('from the other tab');
    expect(getNotes()).toHaveLength(3);
  });

  it('caps text length and ignores damaged saved data', () => {
    const id = addNote(0, 0)!;
    updateNote(id, { text: 'x'.repeat(5000) });
    expect(getNotes()[0]!.text).toHaveLength(2000);
    expect(parseNotes('nope')).toEqual([]);
    expect(
      parseNotes([
        { id: 'n1', x: 5, y: 5, color: 'yellow', text: 'ok' },
        { id: 'n1', x: 5, y: 5, color: 'yellow', text: 'duplicate' },
        { id: '<img>', x: 5, y: 5, color: 'yellow', text: 'bad id' },
        { id: 'n2', x: 'far', y: 5, color: 'yellow', text: 'bad x' },
        { id: 'n3', x: 5, y: 5, color: 'red', text: 'bad color' },
        { id: 'n4', x: -50, y: 1e9, color: 'blue', text: 'clamped' },
      ]),
    ).toEqual([
      { id: 'n1', x: 5, y: 5, color: 'yellow', text: 'ok' },
      { id: 'n4', x: 0, y: 10000, color: 'blue', text: 'clamped' },
    ]);
  });
});

describe('desktop right-click menu', () => {
  beforeEach(() => sessionStorage.setItem('makos:booted', '1'));

  it('opens on empty desktop with the desktop actions, and makes a sticky note', async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.contextMenu(desktop(), { clientX: 400, clientY: 300 });
    const menu = await screen.findByRole('menu', { name: 'Desktop menu' }); // its code loads on first use
    for (const name of ['Arrange icons', 'Refresh', 'New', 'Theme', 'Search…', 'Open Terminal', 'Achievements', 'Properties']) {
      expect(within(menu).getByRole('menuitem', { name: new RegExp(`^${name.replace('…', '…')}`) })).toBeInTheDocument();
    }
    await user.click(within(menu).getByRole('menuitem', { name: 'New' }));
    await user.click(screen.getByRole('menuitem', { name: 'Sticky note' }));
    expect(screen.queryByRole('menu', { name: 'Desktop menu' })).not.toBeInTheDocument();
    const note = await screen.findByRole('region', { name: 'Sticky note 1' });
    await waitFor(() => expect(within(note).getByRole('textbox')).toHaveFocus());
    await user.keyboard('Remember the demo');
    expect(getNotes()[0]!.text).toBe('Remember the demo');
    // Deleting a note with text asks first.
    await user.click(within(note).getByRole('button', { name: 'Delete note' }));
    await user.click(within(note).getByRole('button', { name: 'Delete' }));
    expect(screen.queryByRole('region', { name: 'Sticky note 1' })).not.toBeInTheDocument();
  });

  it('opens an icon menu with Shift+F10, and Properties describes the icon', async () => {
    const user = userEvent.setup();
    render(<App />);
    const icon = within(desktop()).getByRole('button', { name: 'Resume' });
    icon.focus();
    await user.keyboard('{Shift>}{F10}{/Shift}');
    const menu = await screen.findByRole('menu', { name: 'Resume menu' });
    await user.click(within(menu).getByRole('menuitem', { name: 'Properties' }));
    const box = await screen.findByRole('dialog', { name: 'Resume Properties' });
    expect(within(box).getByText('Experience, education and skills')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Resume Properties' })).not.toBeInTheDocument();
    expect(icon).toHaveFocus();
  });

  it('changes theme from the Theme submenu (with the usual transition) and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.contextMenu(desktop(), { clientX: 200, clientY: 200 });
    await screen.findByRole('menu', { name: 'Desktop menu' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: 'Desktop menu' })).not.toBeInTheDocument();
    fireEvent.contextMenu(desktop(), { clientX: 200, clientY: 200 });
    await user.click(await screen.findByRole('menuitem', { name: 'Theme' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Future' }));
    await waitFor(() => expect(useThemeStore.getState().theme).toBe('future'));
  });
});

describe('achievements', () => {
  beforeEach(() => {
    sessionStorage.setItem('makos:booted', '1');
    localStorage.setItem('makos:achievements', JSON.stringify({ popups: true }));
    forgetAchievements();
  });

  it('pops up when one is unlocked, and the pop-up opens the Achievements window', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.dblClick(within(desktop()).getByRole('button', { name: 'Contact' }));
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.ach-toast');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(popup).toHaveTextContent('Hello, World');
    await user.click(within(popup).getByRole('button', { name: /Achievement unlocked/ }));
    const win = await screen.findByRole('dialog', { name: 'Achievements' });
    expect(await within(win).findByText('1 of 26 unlocked')).toBeInTheDocument();
  });

  it('holds pop-ups during the tour, and never hides the tour while the pop-up loads', async () => {
    const user = userEvent.setup();
    render(<App />);
    act(() => startTour());
    const tip = await screen.findByRole('dialog', { name: "Hi, I'm Makenna" });
    act(() => unlock('dj'));
    await new Promise((r) => setTimeout(r, 50)); // let the pop-up's code load
    expect(tip).toBeVisible();
    expect(document.querySelector('.ach-toast')).toBeNull(); // waits for the tour
    await user.click(within(tip).getByRole('button', { name: 'Exit tour' }));
    await waitFor(() => expect(document.querySelector('.ach-toast')).not.toBeNull());
  });

  it('lists them, hides secrets until found, and resets after asking', async () => {
    const user = userEvent.setup();
    act(() => {
      unlock('blue-screen');
      unlock('card-shark');
    });
    render(<Achievements />);
    expect(screen.getByText('2 of 26 unlocked')).toBeInTheDocument();
    expect(screen.getByText('Blue Screen of Fun')).toBeInTheDocument(); // found
    expect(screen.getAllByText('???')).toHaveLength(4); // the other secrets
    expect(screen.queryByText('Still There?')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Show a pop-up/ }));
    expect(getAchievements().popups).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Reset achievements' }));
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByText('0 of 26 unlocked')).toBeInTheDocument();
  });
});
