import { describe, expect, it } from 'vitest';
import type { Voices } from './instruments';
import { Player, audioSupported } from './player';
import { TRACKS, melodyAt, trackLength, type StepContext } from './tracks';
import { VISUALIZATIONS, isVizId } from './visualizers';

/** A stand-in for the instruments that records every note a track asks for. */
function recorder() {
  const calls: { name: string; args: unknown[] }[] = [];
  const voices = new Proxy({}, { get: (_t, name) => (...args: unknown[]) => void calls.push({ name: String(name), args }) }) as Voices;
  return { voices, calls };
}

describe('makTunes tracks', () => {
  it('has eight uniquely named songs of a sensible length', () => {
    expect(TRACKS).toHaveLength(8);
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(8);
    expect(new Set(TRACKS.map((t) => t.title)).size).toBe(8);
    for (const t of TRACKS) {
      expect(trackLength(t)).toBeGreaterThan(60);
      expect(trackLength(t)).toBeLessThan(180);
      expect(t.gain).toBeGreaterThan(0);
    }
  });

  it('every song plays start to finish with in-range notes', () => {
    for (const track of TRACKS) {
      const { voices, calls } = recorder();
      const memory = { prev: null };
      let seed = 1;
      for (let b = 0; b < track.bars; b++) {
        for (let s = 0; s < 16; s++) {
          const ctx: StepContext = { v: voices, s, b, t: b + s / 16, sd: 0.1, bars: track.bars, random: () => (seed = (seed * 9301 + 49297) % 233280) / 233280, memory };
          expect(() => track.play(ctx)).not.toThrow();
        }
      }
      expect(calls.length).toBeGreaterThan(200);
      for (const { args } of calls) {
        for (const a of args) {
          if (typeof a === 'number') expect(Number.isFinite(a)).toBe(true);
          if (Array.isArray(a)) for (const m of a) expect(m).toBeGreaterThanOrEqual(20);
        }
      }
    }
  });

  it('finds melody notes by bar and step', () => {
    const phrases = [[[0, 60, 4], [20, 62, 2]], [[4, 64, 4]]] as const;
    expect(melodyAt(phrases, 2, 0, 0)?.[1]).toBe(60);
    expect(melodyAt(phrases, 2, 1, 4)?.[1]).toBe(62);
    expect(melodyAt(phrases, 2, 2, 4)?.[1]).toBe(64);
    expect(melodyAt(phrases, 2, 0, 1)).toBeNull();
  });
});

describe('makTunes player', () => {
  it('reports when the browser has no audio, instead of throwing', () => {
    expect(audioSupported()).toBe(false); // jsdom has no Web Audio
    const p = new Player(0.7);
    expect(p.play()).toBe(false);
    expect(p.playing).toBe(false);
    p.dispose();
  });

  it('moves through the playlist, wraps around and seeks safely', () => {
    const p = new Player(0.7);
    p.select(TRACKS.length - 1, false);
    p.next();
    expect(p.index).toBe(0);
    p.previous();
    expect(p.index).toBe(TRACKS.length - 1);
    p.seek(0.5);
    expect(p.elapsed()).toBeGreaterThan(0);
    p.seek(Number.NaN);
    expect(p.elapsed()).toBe(0);
    p.seek(5);
    expect(p.elapsed()).toBeLessThan(p.duration());
    p.dispose();
  });

  it('knows its visualizations', () => {
    expect(VISUALIZATIONS.map((v) => v.id)).toEqual(['bars', 'ambience', 'scope', 'battery', 'spikes', 'tunnel', 'alchemy']);
    expect(isVizId('battery')).toBe(true);
    expect(isVizId('__proto__')).toBe(false);
    expect(isVizId('fire')).toBe(false); // removed; a saved choice of it falls back to Bars
  });
});
