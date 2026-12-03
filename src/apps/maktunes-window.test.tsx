import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MakTunes } from './MakTunes';

describe('makTunes window', () => {
  it('lists the playlist and remembers the visualization', async () => {
    const user = userEvent.setup();
    render(<MakTunes />);
    const list = screen.getByRole('list', { name: 'Playlist' });
    expect(within(list).getAllByRole('button')).toHaveLength(8);
    expect(within(list).getByRole('button', { name: /At Dawn/ })).toHaveAttribute('aria-current', 'true');
    await user.click(screen.getByRole('button', { name: 'Next visualization' }));
    expect(screen.getByRole('combobox', { name: 'Visualization' })).toHaveValue('ambience');
    expect(JSON.parse(localStorage.getItem('makos:maktunes')!)).toMatchObject({ viz: 'ambience' });
  });

  it('says so politely when the browser cannot play audio', async () => {
    const user = userEvent.setup();
    render(<MakTunes />);
    await user.click(screen.getByRole('button', { name: 'Play' }));
    expect(screen.getByText(/can't play audio/)).toBeInTheDocument();
  });

  it('picks a track from the playlist', async () => {
    const user = userEvent.setup();
    render(<MakTunes />);
    await user.click(screen.getByRole('button', { name: /Lake Day/ }));
    expect(screen.getByRole('button', { name: /Lake Day/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Lake Day', { selector: 'b' })).toBeInTheDocument();
  });

  it('mutes and unmutes from the speaker button', async () => {
    const user = userEvent.setup();
    render(<MakTunes />);
    const volume = screen.getByRole('slider', { name: 'Volume' });
    expect(volume).toHaveValue('70');
    await user.click(screen.getByRole('button', { name: 'Mute' }));
    expect(screen.getByRole('button', { name: 'Unmute' })).toHaveAttribute('aria-pressed', 'true');
    expect(volume).toHaveValue('0'); // the bar drops to zero while muted…
    await user.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(screen.getByRole('button', { name: 'Mute' })).toHaveAttribute('aria-pressed', 'false');
    expect(volume).toHaveValue('70'); // …and comes back to where it was
    expect(JSON.parse(localStorage.getItem('makos:maktunes') ?? '{}').volume ?? 70).toBe(70); // muting doesn't overwrite the saved volume
  });

  it('shows the muted speaker when the volume is at zero, and unmuting brings it back up', async () => {
    const user = userEvent.setup();
    render(<MakTunes />);
    const volume = screen.getByRole('slider', { name: 'Volume' });
    fireEvent.change(volume, { target: { value: '0' } });
    expect(screen.getByRole('button', { name: 'Unmute' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(volume).toHaveValue('50');
    expect(screen.getByRole('button', { name: 'Mute' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('ignores tampered saved options', () => {
    localStorage.setItem('makos:maktunes', '{"volume":"<img>","viz":"__proto__"}');
    render(<MakTunes />);
    expect(screen.getByRole('combobox', { name: 'Visualization' })).toHaveValue('bars');
    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveValue('70');
  });
});
