import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { AboutMakOS } from './apps/AboutMakOS';
import { Clock } from './components/Clock';
import { afterTour, endTour, offerTour, shouldOfferTour, startTour } from './tour/tourState';

const startMenuItem = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByRole('button', { name: 'makOS' }));
  await user.click(screen.getByRole('menuitem', { name }));
};

describe('guided tour', () => {
  beforeEach(() => {
    sessionStorage.setItem('makos:booted', '1');
    localStorage.removeItem('makos:tour-offered'); // a brand-new visitor
  });

  it('is offered once to first-time visitors, never to returning ones', () => {
    expect(shouldOfferTour()).toBe(true);
    localStorage.setItem('makos:theme-hint-seen', '1'); // visited before the tour existed
    expect(shouldOfferTour()).toBe(false);
    localStorage.removeItem('makos:theme-hint-seen');
    localStorage.setItem('makos:tour-offered', '1');
    expect(shouldOfferTour()).toBe(false);
  });

  it('offers the tour on a first visit; "Explore on my own" dismisses it for good', async () => {
    const user = userEvent.setup();
    render(<App />);
    const offer = await screen.findByRole('dialog', { name: 'Welcome to makOS' });
    await waitFor(() => expect(within(offer).getByRole('button', { name: 'Take the tour' })).toHaveFocus());
    await user.click(within(offer).getByRole('button', { name: 'Explore on my own' }));
    expect(screen.queryByRole('dialog', { name: 'Welcome to makOS' })).not.toBeInTheDocument();
    expect(localStorage.getItem('makos:tour-offered')).toBe('1');
  });

  it('walks through the steps, opening each window, and can be replayed from the Start menu', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(within(await screen.findByRole('dialog', { name: 'Welcome to makOS' })).getByRole('button', { name: 'Take the tour' }));
    const tip = () => document.querySelector<HTMLElement>('.tour-tip')!;
    expect(await screen.findByRole('dialog', { name: "Hi, I'm Makenna" })).toBeInTheDocument();
    await user.click(within(tip()).getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('dialog', { name: 'Memories into Perfumes' })).toBeInTheDocument(); // the project window
    expect(screen.getByRole('dialog', { name: 'Featured project: Memories into Perfumes' })).toBeInTheDocument();
    await user.click(within(tip()).getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('dialog', { name: "Hi, I'm Makenna" })).toBeInTheDocument();
    // From step 1: five Nexts, then Done.
    for (let i = 0; i < 6; i++) await user.click(within(tip()).getByRole('button', { name: /Next|Done/ }));
    expect(screen.queryByText(/of 6$/)).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Contact' })).toBeInTheDocument();

    await startMenuItem(user, 'Take the tour');
    expect(await screen.findByRole('dialog', { name: "Hi, I'm Makenna" })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: "Hi, I'm Makenna" })).not.toBeInTheDocument());
  });

  it('first-visit hints wait until the tour is over', () => {
    vi.useFakeTimers();
    try {
      const fn = vi.fn();
      offerTour();
      afterTour(fn, 1000);
      vi.advanceTimersByTime(5000);
      expect(fn).not.toHaveBeenCalled(); // tour still open
      startTour();
      vi.advanceTimersByTime(5000);
      expect(fn).not.toHaveBeenCalled();
      act(() => endTour());
      vi.advanceTimersByTime(3000);
      expect(fn).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Start menu submenus', () => {
  beforeEach(() => sessionStorage.setItem('makos:booted', '1'));

  it('keeps the projects and games in submenus, opened by click or the arrow keys', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('dialog', { name: 'About Me' });
    await user.click(screen.getByRole('button', { name: 'makOS' }));
    const menu = screen.getByRole('menu', { name: 'makOS start menu' });
    expect(within(menu).queryByRole('menuitem', { name: /^Fourth Down/ })).not.toBeInTheDocument();

    // Keyboard: → opens the submenu and focuses its first item; ← closes it and returns to the row.
    const projects = within(menu).getByRole('menuitem', { name: /^Projects/ });
    projects.focus();
    await user.keyboard('{ArrowRight}');
    const sub = screen.getByRole('menu', { name: 'Projects' });
    expect(within(sub).getByRole('menuitem', { name: /^All projects/ })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.queryByRole('menu', { name: 'Projects' })).not.toBeInTheDocument();
    expect(projects).toHaveFocus();
    expect(projects).toHaveAttribute('aria-expanded', 'false');

    // Click (or tap): open Games, then launch a game from it.
    await user.click(within(menu).getByRole('menuitem', { name: /^Games/ }));
    await user.click(within(screen.getByRole('menu', { name: 'Games' })).getByRole('menuitem', { name: /^Stackdle/ }));
    expect(screen.queryByRole('menu', { name: 'makOS start menu' })).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: /Stackdle/ })).toBeInTheDocument();
  });
});

describe('clock flyout', () => {
  it('opens a calendar with the availability note and closes with Escape', async () => {
    const user = userEvent.setup();
    render(<Clock />);
    const button = screen.getByRole('button', { name: /Open calendar/ });
    await user.click(button);
    const flyout = screen.getByRole('dialog', { name: 'Date and time' });
    expect(within(flyout).getByText('Open to work')).toBeInTheDocument();
    expect(within(flyout).getByText(/Available for interviews/)).toBeInTheDocument();
    expect(within(flyout).getByRole('link', { name: 'Email me' })).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
    expect(within(flyout).getByText(/last updated/)).toBeInTheDocument();
    expect(flyout.querySelector('[aria-current="date"]')).not.toBeNull(); // today is marked
    await user.click(within(flyout).getByRole('button', { name: 'Next month' }));
    expect(flyout.querySelector('[aria-current="date"]')).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Date and time' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});

describe('About makOS', () => {
  it('shows build facts and Lighthouse scores', async () => {
    const user = userEvent.setup();
    render(<AboutMakOS />);
    expect(screen.getByText(/build [0-9a-z]+/)).toBeInTheDocument();
    expect(screen.getByText(/\d+\+ unit tests/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Lighthouse' }));
    expect(document.querySelectorAll('.am-gauge')).toHaveLength(8); // 4 scores, desktop and phone
    expect(screen.getAllByText(/Performance/, { selector: 'li > span' })).toHaveLength(2);
  });
});

describe('Shut Down', () => {
  beforeEach(() => sessionStorage.setItem('makos:booted', '1'));

  it('asks first, shows the off screen, and starts back up through the boot screen', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('dialog', { name: 'About Me' });
    await startMenuItem(user, 'Shut Down');
    const ask = await screen.findByRole('alertdialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'About Me' })).toBeInTheDocument();

    await startMenuItem(user, 'Shut Down');
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Turn Off' }));
    expect(ask).not.toBeInTheDocument();
    const start = await screen.findByRole('button', { name: 'Start makOS' });
    expect(screen.getByText(/safe to turn off/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'About Me' })).not.toBeInTheDocument();
    await user.click(start);
    expect(await screen.findByRole('progressbar').catch(() => document.querySelector('.boot'))).toBeTruthy();
  });
});
