import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { dealSpider, type SpiderState } from '../games/spider';
import { Spider } from './Spider';

const tableauCards = (container: HTMLElement) => container.querySelectorAll('.spider-tableau .pc');
const saved = () => JSON.parse(localStorage.getItem('makos:spider-game') ?? 'null') as SpiderState | null;

describe('Spider window', () => {
  beforeEach(() => {
    localStorage.removeItem('makos:spider');
    localStorage.removeItem('makos:spider-game');
  });

  it('deals a new game, deals rows from the deck, and keeps the game saved', async () => {
    const user = userEvent.setup();
    const { container } = render(<Spider />);
    expect(tableauCards(container)).toHaveLength(54);
    expect(screen.getByText('Score: 500')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Deal a new row\. 5 deals left/ }));
    expect(tableauCards(container)).toHaveLength(64);
    expect(screen.getByText('Moves: 1')).toBeInTheDocument();
    expect(saved()?.stock).toHaveLength(40);
    // Undo brings the row back but still counts as a move.
    await user.keyboard('{Control>}z{/Control}');
    expect(tableauCards(container)).toHaveLength(54);
    expect(screen.getByText('Score: 498')).toBeInTheDocument();
  });

  it('changes difficulty from the Game menu and remembers it', async () => {
    const user = userEvent.setup();
    render(<Spider />);
    await user.click(screen.getByRole('button', { name: 'Game' }));
    await user.click(screen.getByRole('menuitemradio', { name: /Four suits/ }));
    const suits = new Set([...saved()!.tableau.flat(), ...saved()!.stock].map((c) => c.suit));
    expect(suits.size).toBe(4);
    expect(JSON.parse(localStorage.getItem('makos:spider')!)).toMatchObject({ suits: 4 });
    await user.click(screen.getByRole('button', { name: 'Game' }));
    expect(screen.getByRole('menuitemradio', { name: /Four suits/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('resumes an unfinished game, and ignores a damaged save', () => {
    const game = { ...dealSpider(2), moves: 7, score: 493 };
    localStorage.setItem('makos:spider-game', JSON.stringify(game));
    const { unmount } = render(<Spider />);
    expect(screen.getByText('Moves: 7')).toBeInTheDocument();
    expect(screen.getByText(/Welcome back/)).toBeInTheDocument();
    unmount();

    localStorage.setItem('makos:spider-game', '{"suits":1,"tableau":[[{"id":"<img>"}]]}');
    const { container } = render(<Spider />);
    expect(tableauCards(container)).toHaveLength(54);
    expect(screen.getByText('Moves: 0')).toBeInTheDocument();
  });

  it("won't deal while a column is empty, and says why", async () => {
    const user = userEvent.setup();
    const game = dealSpider(1);
    const moved = game.tableau[9]!.map((c) => ({ ...c, up: false }));
    game.tableau[8] = [...game.tableau[8]!.map((c) => ({ ...c, up: false })), ...moved];
    game.tableau[8][game.tableau[8].length - 1]!.up = true;
    game.tableau[9] = [];
    localStorage.setItem('makos:spider-game', JSON.stringify(game));
    render(<Spider />);
    await user.click(screen.getByRole('button', { name: /Deal a new row/ }));
    const message = screen.getByRole('alertdialog');
    expect(within(message).getByText(/empty columns/)).toBeInTheDocument();
    await user.click(within(message).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(saved()?.stock).toHaveLength(50); // nothing was dealt
  });

  it('Show a move points out a move (and cycles with M)', async () => {
    const user = userEvent.setup();
    const { container } = render(<Spider />);
    (container.querySelector('.spider') as HTMLElement).focus();
    await user.keyboard('m');
    expect(screen.getByRole('status')).toHaveTextContent(/Try moving|No moves left/);
  });
});
