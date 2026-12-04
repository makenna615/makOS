import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { readStats } from '../games/stats';
import { BugSweeper } from './BugSweeper';
import { Solitaire } from './Solitaire';
import { Spider } from './Spider';

const tile = (box: HTMLElement, label: string) => within(box).getByText(label).previousSibling?.textContent;

describe('Statistics in each game', () => {
  beforeEach(() => {
    for (const key of ['makos:game-stats', 'makos:spider-game', 'makos:spider', 'makos:bug-sweeper-best']) localStorage.removeItem(key);
  });

  it('Solitaire: a game left unfinished counts as a loss, and Game › Statistics… (F4) shows it per draw mode', async () => {
    const user = userEvent.setup();
    const { container, unmount } = render(<Solitaire />);
    await user.click(screen.getByRole('button', { name: /^Deck, 24 cards/ })); // a move: the game has started
    await user.keyboard('{F2}'); // deal again before winning
    expect(readStats('solitaire:1')).toMatchObject({ played: 1, won: 0, streak: -1 });

    await user.click(screen.getByRole('button', { name: /^Deck, 24 cards/ }));
    unmount(); // closing the window mid-game also counts
    expect(readStats('solitaire:1').played).toBe(2);

    render(<Solitaire />);
    await user.click(screen.getByRole('button', { name: 'Game' }));
    await user.click(screen.getByRole('menuitem', { name: /Statistics/ }));
    const box = screen.getByRole('dialog', { name: 'Solitaire Statistics' });
    expect(tile(box, 'Played')).toBe('2');
    expect(tile(box, 'Current streak')).toBe('2 losses');
    expect(within(box).getByText('High score').nextSibling).toHaveTextContent('–');
    await user.click(within(box).getByRole('tab', { name: 'Draw Three' }));
    expect(tile(box, 'Played')).toBe('0');
    // Reset asks first.
    await user.click(within(box).getByRole('button', { name: 'Reset' }));
    expect(within(box).getByText(/Reset all Solitaire statistics/)).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Reset' }));
    expect(readStats('solitaire:1').played).toBe(0);
    const reset = screen.getByRole('dialog', { name: 'Solitaire Statistics' }); // redrawn with the cleared numbers
    expect(tile(reset, 'Played')).toBe('0');
    await user.click(within(reset).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Solitaire Statistics' })).not.toBeInTheDocument();
    expect(container).toBeTruthy();
  });

  it('Spider: a win records the score and moves; dealing over a game in progress counts as a loss', async () => {
    const user = userEvent.setup();
    const col0 = Array.from({ length: 12 }, (_, i) => ({ id: i, suit: 'spades', rank: 13 - i, up: true }));
    const nearlyWon = {
      suits: 2,
      tableau: [col0, [{ id: 12, suit: 'spades', rank: 1, up: true }], [], [], [], [], [], [], [], []],
      stock: [],
      completed: ['spades', 'hearts', 'spades', 'hearts', 'spades', 'hearts', 'hearts'],
      score: 1100,
      moves: 120,
    };
    localStorage.setItem('makos:spider-game', JSON.stringify(nearlyWon));
    const { container } = render(<Spider />);
    await user.click(container.querySelector<HTMLElement>('.sol-col[data-drop="1"] button')!);
    const targets = container.querySelectorAll<HTMLElement>('.sol-col[data-drop="0"] button');
    await user.click(targets[targets.length - 1]!);
    expect(readStats('spider:2')).toMatchObject({ played: 1, won: 1, highScore: { value: 1199 }, fewestMoves: { value: 121 } });

    // A new game, one move in, then another new deal: a loss.
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    await user.click(screen.getByRole('button', { name: /^Deal a new row/ }));
    await user.keyboard('{F2}');
    expect(readStats('spider:2')).toMatchObject({ played: 2, won: 1, streak: -1 });

    (container.querySelector('.spider') as HTMLElement).focus();
    await user.keyboard('{F4}');
    const box = screen.getByRole('dialog', { name: 'Spider Statistics' });
    expect(within(box).getByRole('tab', { name: 'Two suits' })).toHaveAttribute('aria-selected', 'true');
    expect(tile(box, 'Win %')).toBe('50%');
    expect(within(box).getByText('Fewest moves').nextSibling).toHaveTextContent('121');
  });

  it('Bug Sweeper: best times saved before Statistics carry over, and the box shows them per level', async () => {
    const user = userEvent.setup();
    localStorage.setItem('makos:bug-sweeper-best', JSON.stringify({ junior: 42, senior: 'fast' }));
    render(<BugSweeper />);
    expect(screen.getByText('Best: 42s')).toBeInTheDocument();
    expect(localStorage.getItem('makos:bug-sweeper-best')).toBeNull(); // carried over once
    await user.click(screen.getByRole('button', { name: 'Statistics' }));
    const box = screen.getByRole('dialog', { name: 'Bug Sweeper Statistics' });
    expect(within(box).getByText('42s')).toBeInTheDocument();
    await user.click(within(box).getByRole('tab', { name: 'Senior' }));
    expect(within(box).getByText(/No wins yet/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Statistics' })).toHaveFocus();
  });
});
