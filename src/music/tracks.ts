/**
 * The makTunes playlist. Every song is original: each one describes what plays on each 16th-note step of
 * each bar, using the instruments in ./instruments.
 */
import type { Voices } from './instruments';

/** [position in 16ths from the start of the phrase, MIDI note, length in 16ths, optional note to slide from]. */
type Note = readonly [number, number, number, number?];
type Phrase = readonly Note[];
type Chords = readonly (readonly number[])[];

export interface StepContext {
  v: Voices;
  /** Step within the bar (0–15). */
  s: number;
  /** Bar number. */
  b: number;
  /** When the step plays, in AudioContext seconds. */
  t: number;
  /** Length of one step, in seconds. */
  sd: number;
  bars: number;
  random: () => number;
  /** The last melody note, for instruments that slide between notes. */
  memory: { prev: number | null };
}

export interface Track {
  id: string;
  title: string;
  bpm: number;
  bars: number;
  /** Low-pass cutoff for the instruments (lower is warmer and more muffled). */
  tone: number;
  crackle: number;
  rain: number;
  /** Delay on every other 16th note, as a fraction of a step (the "swing" feel). */
  swing: number;
  verb: number;
  /** Loudness correction, measured so every track plays at the same perceived volume. */
  gain: number;
  play: (c: StepContext) => void;
}

const at = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length]!;

/** The note (if any) that starts on this step, cycling through phrases that are `len` bars long. */
export function melodyAt(phrases: readonly Phrase[], len: number, bar: number, step: number): Note | null {
  const phrase = at(phrases, Math.floor(bar / len));
  const pos = (bar % len) * 16 + step;
  return phrase.find((n) => n[0] === pos) ?? null;
}

// ---------- 1. At Dawn: cinematic piano, strings swelling in, a soft heartbeat later ----------
const DAWN_CHORDS: Chords = [[60, 64, 67, 72], [59, 62, 67, 71], [57, 60, 64, 69], [57, 60, 65, 69]]; // C, G/B, Am, F
const DAWN_BASS = [36, 35, 33, 29];
const DAWN_MEL: Phrase[] = [
  [[0, 76, 6], [6, 74, 2], [8, 72, 4], [12, 74, 4], [16, 71, 8], [24, 67, 8], [32, 69, 6], [38, 71, 2], [40, 72, 4], [44, 76, 4], [48, 77, 8], [56, 76, 4], [60, 74, 4]],
  [[0, 79, 8], [8, 77, 4], [12, 76, 4], [16, 74, 8], [24, 71, 4], [28, 72, 4], [32, 72, 6], [38, 74, 2], [40, 76, 4], [44, 74, 4], [48, 72, 16]],
];
function atDawn({ v, s, b, t, sd, bars }: StepContext) {
  const ch = at(DAWN_CHORDS, b);
  const root = at(DAWN_BASS, b);
  if (b === bars - 1) {
    if (s === 0) {
      v.piano(t, 36, sd * 16, 0.8);
      v.piano(t, 48, sd * 16, 0.6);
      for (const m of at(DAWN_CHORDS, 0)) v.piano(t + 0.03, m, sd * 16, 0.5);
    }
    return;
  }
  if (s === 0) {
    v.piano(t, root, sd * 8, 0.75);
    v.piano(t, root + 12, sd * 8, 0.5);
  }
  if (s === 8) v.piano(t, root + 7, sd * 8, 0.45);
  if (s % 2 === 0) v.piano(t, at(ch, at([0, 1, 2, 3, 2, 1, 2, 3], s / 2)), sd * 3, 0.32 + (s === 0 ? 0.1 : 0));
  if (b >= 8 && s === 0) v.strings(t, [root + 24, ...ch.slice(1, 3)], sd * 16, b >= 16 ? 0.014 : 0.009);
  if (b >= 8) {
    const n = melodyAt(DAWN_MEL, 4, b - 8, s);
    if (n) v.piano(t, n[1], n[2] * sd, 0.8);
  }
  if (b >= 16 && b < bars - 2) {
    if (s === 0 || s === 8) v.kick(t, 0.45);
    if (s % 4 === 2) v.noise(t, 0.05, 'highpass', 6000, 0.012);
  }
}

// ---------- 2. Long Distance: downtempo with tabla, a drone and a sliding sitar-style lead ----------
const LD_CHORDS: Chords = [[50, 53, 57, 62], [48, 52, 55, 60], [46, 50, 53, 58], [48, 52, 55, 60]]; // Dm, C, Bb, C
const LD_BASS = [38, 36, 34, 36];
const LD_SITAR: Phrase[] = [
  [[0, 69, 6, 67], [6, 70, 2], [8, 69, 4], [12, 67, 4], [16, 65, 6, 64], [22, 64, 2], [24, 62, 8]],
  [[0, 62, 4], [4, 65, 4, 64], [8, 67, 4], [12, 69, 8, 67], [24, 72, 4, 70], [28, 70, 4]],
  [[0, 74, 6, 72], [6, 72, 2], [8, 70, 4], [12, 69, 4], [16, 67, 4], [20, 65, 4], [24, 64, 4, 62], [28, 62, 4]],
  [[0, 62, 2], [2, 64, 2], [4, 65, 4], [8, 69, 8, 67], [16, 70, 4], [20, 69, 4], [24, 67, 8, 69]],
];
function longDistance({ v, s, b, t, sd, bars, random }: StepContext) {
  const ci = Math.floor(b / 2);
  if (s === 0 && b % 2 === 0) v.pad(t, [38, 45, 50], sd * 32, 0.018); // drone on D and A
  if (s % 4 === 0) v.pluck(t, at([57, 62, 62, 50], s / 4), sd * 7, 0.035, 1800); // tanpura
  if (b >= 4 && s === 0 && b % 2 === 0) v.pad(t, at(LD_CHORDS, ci), sd * 32, 0.012);
  if (b >= 2) {
    const vel = 0.7 + random() * 0.3;
    if (s === 0 || s === 6 || s === 10) v.tablaGe(t, s === 0 ? 1 : 0.7);
    if (s === 2 || s === 8 || s === 12) v.tablaNa(t, vel);
    if (s === 4 || s === 14) v.tablaTin(t, vel);
    if (s === 5 || s === 13) v.tablaKa(t);
    if (b >= 8 && s % 2 === 1 && random() < 0.15) v.tablaNa(t, 0.5);
  }
  if (b >= 8) {
    if (s === 0 || s === 10) v.kick(t, 0.6);
    if (s === 8) v.snare(t, 0.45);
    if (s === 0) v.bass(t, at(LD_BASS, ci), sd * 7);
    if (s === 8 && b % 2) v.bass(t, at(LD_BASS, ci), sd * 6, 0.8);
  }
  if ((b >= 8 && b < 20) || (b >= 26 && b < bars - 2)) {
    const n = melodyAt(LD_SITAR, 2, b - 8, s);
    if (n) v.sitar(t, n[1], n[2] * sd, n[3]);
  }
}

// ---------- 3. Overworld: soft, sparse ambient piano with lots of space ----------
const OW_CHORDS: Chords = [[50, 57, 62, 64], [47, 54, 57, 62], [43, 50, 54, 59], [45, 52, 57, 59]]; // D(add9), Bm7, Gmaj7, Asus2
const OW_MEL: Phrase[] = [
  [[0, 74, 8], [8, 76, 4], [12, 78, 4], [16, 76, 12], [32, 71, 8], [40, 74, 8], [48, 69, 16]],
  [[4, 81, 4], [8, 78, 8], [16, 76, 4], [20, 74, 4], [24, 76, 8], [32, 78, 8], [40, 76, 4], [44, 74, 4], [48, 71, 16]],
  [],
  [[0, 69, 4], [4, 71, 4], [8, 74, 8], [16, 78, 6], [22, 76, 2], [24, 74, 8], [32, 76, 4], [36, 74, 4], [40, 71, 8], [48, 74, 16]],
];
function overworld({ v, s, b, t, sd, bars }: StepContext) {
  const ch = at(OW_CHORDS, b);
  if (s === 0) {
    v.piano(t, at(ch, 0) - 12, sd * 16, 0.6);
    v.piano(t + 0.04, at(ch, 0), sd * 12, 0.42);
  }
  if (b === bars - 1) {
    if (s === 0) ch.slice(1).forEach((m, i) => v.piano(t + 0.08 * (i + 1), m + 12, sd * 16, 0.3));
    return;
  }
  if (s === 8) v.piano(t, at(ch, 1), sd * 8, 0.36);
  if (s === 6 || s === 12) v.piano(t, at(ch, s === 12 ? 3 : 2), sd * 6, 0.28);
  if (b >= 8 && s === 0) v.strings(t, [at(ch, 0) + 12, at(ch, 2) + 12], sd * 16, 0.005);
  if (b >= 4) {
    const n = melodyAt(OW_MEL, 4, b - 4, s);
    if (n) v.piano(t, n[1], n[2] * sd, 0.7);
  }
}

// ---------- 4. Block Party: plucky arpeggios, a rubbery bass, a playful sliding lead ----------
const BP_CHORDS: Chords = [[52, 55, 59, 62, 66], [48, 52, 55, 59], [50, 55, 59, 62], [54, 57, 62, 66]]; // Em9, Cmaj7, G, D/F#
const BP_BASS = [40, 36, 43, 42];
const BP_BASSLINE: Record<number, number> = { 0: 0, 3: 0, 6: 12, 8: 0, 11: 7, 14: 12 };
const BP_LEAD: Phrase[] = [
  [[0, 79, 3], [4, 78, 2], [6, 76, 2], [8, 74, 4], [12, 76, 4], [16, 71, 8], [24, 74, 4], [28, 76, 4], [32, 79, 4], [36, 81, 4], [40, 83, 4], [44, 81, 2], [46, 79, 2], [48, 78, 16]],
  [[0, 76, 2], [2, 78, 2], [4, 79, 4], [8, 76, 4], [12, 74, 4], [16, 72, 6], [22, 71, 2], [24, 72, 8], [32, 74, 2], [34, 76, 2], [36, 78, 4], [40, 81, 4], [44, 79, 4], [48, 76, 16]],
];
function blockParty({ v, s, b, t, sd, bars, memory }: StepContext) {
  const ch = at(BP_CHORDS, b);
  if (b === bars - 1) {
    if (s === 0) {
      for (const m of ch) v.pluck(t, m + 12, sd * 14, 0.035, 2200);
      v.bass(t, 40, sd * 12);
      v.kick(t, 0.8);
    }
    return;
  }
  v.pluck(t, at(ch, s) + 12, sd * 1.2, s % 4 === 0 ? 0.035 : 0.022, 2600);
  const line = BP_BASSLINE[s];
  if (b >= 2 && line !== undefined) v.synthBass(t, at(BP_BASS, b) - 12 + line, sd * 1.6);
  if (b >= 4) {
    if (s === 0 || s === 6 || s === 10) v.kick(t, 0.85);
    if (s === 4 || s === 12) v.clap(t, 0.7);
    v.hat(t, s % 2 ? 0.35 : 0.7);
  }
  if ((b >= 8 && b < 24) || (b >= 28 && b < bars - 1)) {
    const n = melodyAt(BP_LEAD, 4, b - 8, s);
    if (n) {
      v.glideLead(t, n[1], n[2] * sd, memory.prev);
      memory.prev = n[1];
    }
  }
}

// ---------- 5. Lake Day: bright, jangly power-pop guitars ----------
const LAKE_CHORDS: Chords = [[52, 59, 64, 68, 71], [47, 54, 59, 63, 66], [49, 56, 61, 64, 68], [45, 52, 57, 61, 64]]; // E, B, C#m, A
const LAKE_BASS = [40, 35, 37, 33];
const LAKE_LEAD: Phrase[] = [
  [[0, 71, 3], [4, 73, 2], [6, 71, 2], [8, 68, 4], [12, 66, 4], [16, 68, 2], [18, 71, 2], [20, 71, 4], [26, 66, 2], [28, 64, 4], [32, 73, 3], [36, 76, 2], [38, 73, 2], [40, 71, 6], [46, 68, 2], [48, 69, 4], [52, 68, 2], [54, 66, 2], [56, 64, 8]],
  [[0, 76, 2], [2, 75, 2], [4, 73, 4], [8, 71, 4], [12, 68, 4], [16, 71, 2], [18, 73, 2], [20, 75, 6], [28, 71, 4], [32, 73, 2], [34, 75, 2], [36, 76, 4], [40, 78, 4], [44, 76, 4], [48, 73, 4], [52, 71, 4], [56, 76, 8]],
];
/** Down, down-up, up-down-up: [down?, loudness, length in steps]. */
const LAKE_STROKES: Record<number, readonly [boolean, number, number]> = { 0: [true, 0.11, 4], 4: [true, 0.08, 2], 6: [false, 0.06, 2], 10: [false, 0.06, 2], 12: [true, 0.08, 2], 14: [false, 0.06, 2] };
function lakeDay({ v, s, b, t, sd, bars }: StepContext) {
  const ch = at(LAKE_CHORDS, b);
  if (b === bars - 1) {
    if (s === 0) {
      v.strum(t, at(LAKE_CHORDS, 0), sd * 16, 0.1, true, true);
      v.crash(t);
      v.kick(t);
      v.bass(t, 40, sd * 14);
    }
    return;
  }
  if (b >= 2) {
    if (s === 0 || s === 8 || (s === 10 && b % 2)) v.kick(t);
    if (s === 4 || s === 12) v.snare(t, 1.1);
    if (s % 2 === 0) {
      v.hat(t, s % 4 === 0 ? 1.1 : 0.7);
      v.bass(t, at(LAKE_BASS, b), sd * 1.8, 0.9);
    }
  }
  if (s === 0 && b % 8 === 0 && b > 0) v.crash(t);
  const stroke = LAKE_STROKES[s];
  if (stroke) v.strum(t, ch, sd * stroke[2], stroke[1], stroke[0], true);
  if ((b >= 8 && b < 16) || (b >= 24 && b < bars - 1)) {
    const n = melodyAt(LAKE_LEAD, 4, b - (b >= 24 ? 24 : 8), s);
    if (n) v.leadGuitar(t, n[1], n[2] * sd);
  }
}

// ---------- 6. Pixel Garden: a bright 8-bit melody, like a cheerful game level ----------
const PIX_CHORDS: Chords = [[65, 69, 72], [64, 69, 72], [65, 70, 74], [64, 67, 72]]; // F, Am, Bb, C
const PIX_BASS = [41, 45, 46, 48];
const PIX_LEAD: Phrase[] = [
  [[0, 77, 3], [4, 76, 2], [6, 74, 2], [8, 72, 4], [12, 69, 4], [16, 70, 4], [20, 72, 4], [24, 74, 8], [32, 77, 2], [34, 79, 2], [36, 81, 4], [40, 79, 4], [44, 77, 4], [48, 76, 8], [56, 72, 8]],
  [[0, 72, 2], [2, 74, 2], [4, 77, 4], [8, 81, 4], [12, 79, 2], [14, 77, 2], [16, 79, 8], [24, 76, 8], [32, 74, 4], [36, 77, 4], [40, 76, 4], [44, 72, 4], [48, 77, 16]],
];
function pixelGarden({ v, s, b, t, sd, bars }: StepContext) {
  const ch = at(PIX_CHORDS, b);
  if (b === bars - 1) {
    if (s === 0) {
      for (const m of at(PIX_CHORDS, 0)) v.chip(t, m + 12, sd * 12, 0.03);
      v.chip(t, 41, sd * 12, 0.05);
      v.kick(t, 0.7);
    }
    return;
  }
  v.chip(t, at(ch, s) + 12, sd * 0.9, b >= 2 ? 0.022 : 0.03);
  if (b >= 2 && s % 2 === 0) v.chip(t, at(PIX_BASS, b) - 12 + (s % 4 ? 12 : 0), sd * 1.7, 0.045);
  if (b >= 4) {
    if (s === 0 || s === 8 || s === 11) v.kick(t, 0.7);
    if (s === 4 || s === 12) v.noise(t, 0.09, 'bandpass', 2500, 0.18);
    v.noise(t, 0.025, 'highpass', 8000, s % 2 ? 0.02 : 0.04);
  }
  if (b >= 8) {
    const n = melodyAt(PIX_LEAD, 4, b - 8, s);
    if (n) v.chip(t, n[1], n[2] * sd * 0.95, 0.055, true);
  }
  if (b >= 16 && s % 4 === 0) v.chip(t, at(ch, s / 4) + 24, sd * 1.5, 0.012);
}

// ---------- 7. Rainy Commute: lo-fi hip hop with electric piano, flute and rain ----------
const RAIN_CHORDS: Chords = [[51, 54, 58, 61, 65], [54, 58, 60, 65], [49, 53, 56, 60], [49, 53, 56, 58]]; // Ebm9, Ab9sus, Dbmaj7, Bbm7
const RAIN_BASS = [39, 44, 37, 34];
const RAIN_FLUTE: Phrase[] = [
  [[0, 70, 6], [6, 68, 2], [8, 66, 4], [12, 63, 4], [16, 65, 8], [26, 66, 2], [28, 68, 4], [32, 70, 4], [36, 73, 4], [40, 70, 4], [44, 68, 2], [46, 66, 2], [48, 65, 12]],
  [[2, 75, 2], [4, 73, 4], [8, 70, 6], [14, 68, 2], [16, 66, 4], [20, 68, 4], [24, 65, 8], [32, 63, 4], [36, 66, 4], [40, 68, 4], [44, 70, 4], [48, 68, 6], [54, 66, 2], [56, 63, 8]],
];
function rainyCommute({ v, s, b, t, sd, bars }: StepContext) {
  const ch = at(RAIN_CHORDS, b);
  const root = at(RAIN_BASS, b);
  const ending = b >= bars - 2;
  if (s === 0) v.rhodes(t, ch, sd * 9);
  if (s === 10 && !ending) v.rhodes(t, ch.slice(1), sd * 5, 0.6);
  if (b >= 2 && !ending) {
    if (s === 0 || s === 7 || s === 10 || (s === 15 && b % 4 === 3)) v.kick(t, s === 0 ? 1 : 0.8);
    if (s === 4 || s === 12) {
      v.snare(t, 0.9);
      v.clap(t, 0.35);
    }
    if (s % 2 === 0 && s !== 14) v.hat(t, s % 4 === 0 ? 0.9 : 0.55);
    if (s === 14) v.openHat(t, 0.5);
    if (s === 0) v.bass(t, root, sd * 7);
    if (s === 10) v.bass(t, root + 7, sd * 3, 0.7);
    if (s === 13) v.bass(t, root + 12, sd * 2, 0.5);
  }
  if (b >= 6 && !ending) {
    const n = melodyAt(RAIN_FLUTE, 4, b - 6, s);
    if (n) v.flute(t, n[1], n[2] * sd);
  }
}

// ---------- 8. Sunday Blues: strummed acoustic guitar, upright bass and a "la-la" singing melody ----------
const SUN_CHORDS: Chords = [[48, 52, 55, 60, 64], [45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [43, 47, 50, 55, 59]]; // C, Am, F, G
const SUN_BASS = [36, 33, 29, 31];
const SUN_STROKES: Record<number, readonly [boolean, number]> = { 0: [true, 0.07], 4: [true, 0.05], 6: [false, 0.04], 10: [false, 0.04], 12: [true, 0.05], 14: [false, 0.04] };
const SUN_VOX: Phrase[] = [
  [[0, 67, 2], [2, 69, 2], [4, 72, 4], [8, 72, 2], [10, 74, 2], [12, 72, 4], [16, 69, 4], [20, 67, 4], [24, 64, 8], [32, 65, 2], [34, 67, 2], [36, 69, 4], [40, 72, 4], [44, 71, 4], [48, 67, 12]],
  [[0, 76, 4], [4, 74, 2], [6, 72, 2], [8, 74, 4], [12, 72, 4], [16, 69, 6], [22, 67, 2], [24, 69, 8], [32, 65, 4], [36, 69, 4], [40, 72, 2], [42, 71, 2], [44, 69, 4], [48, 67, 12]],
];
function sundayBlues({ v, s, b, t, sd, bars, random, memory }: StepContext) {
  const ch = at(SUN_CHORDS, b);
  if (b === bars - 1) {
    if (s === 0) {
      ch.forEach((m, i) => v.pluck(t + i * 0.03, m, sd * 16, 0.06, 2200));
      v.upright(t, 36, sd * 12);
    }
    return;
  }
  const stroke = SUN_STROKES[s];
  if (stroke) v.strum(t, ch, sd * 3, stroke[1], stroke[0], false);
  if (b >= 2) {
    if (s === 0) v.upright(t, at(SUN_BASS, b), sd * 6);
    if (s === 8) v.upright(t, at(SUN_BASS, b) + 7, sd * 4);
    if (s === 14) v.upright(t, at(SUN_BASS, b + 1) + (random() < 0.5 ? 2 : -1), sd * 2);
    v.shaker(t, s % 2 ? 0.015 : 0.03);
    if (s === 0 || s === 8) v.kick(t, 0.4);
    if (s === 4 || s === 12) v.rim(t);
  }
  if ((b >= 4 && b < 20) || (b >= 24 && b < bars - 1)) {
    const n = melodyAt(SUN_VOX, 4, b - (b >= 24 ? 24 : 4), s);
    if (n) {
      v.sing(t, n[1], n[2] * sd * 0.92, memory.prev);
      memory.prev = n[1];
    }
  }
}

export const TRACKS: readonly Track[] = [
  { id: 'at-dawn', title: 'At Dawn', bpm: 70, bars: 33, tone: 8000, crackle: 0, rain: 0, swing: 0, verb: 0.4, gain: 3.3, play: atDawn },
  { id: 'long-distance', title: 'Long Distance', bpm: 92, bars: 40, tone: 7000, crackle: 0.1, rain: 0, swing: 0.06, verb: 0.22, gain: 1, play: longDistance },
  { id: 'overworld', title: 'Overworld', bpm: 62, bars: 33, tone: 6000, crackle: 0, rain: 0, swing: 0, verb: 0.5, gain: 4.8, play: overworld },
  { id: 'block-party', title: 'Block Party', bpm: 100, bars: 41, tone: 8000, crackle: 0, rain: 0, swing: 0, verb: 0.18, gain: 1.39, play: blockParty },
  { id: 'lake-day', title: 'Lake Day', bpm: 124, bars: 40, tone: 9000, crackle: 0, rain: 0, swing: 0, verb: 0.12, gain: 0.45, play: lakeDay },
  { id: 'pixel-garden', title: 'Pixel Garden', bpm: 104, bars: 33, tone: 9000, crackle: 0, rain: 0, swing: 0, verb: 0.15, gain: 1.3, play: pixelGarden },
  { id: 'rainy-commute', title: 'Rainy Commute', bpm: 82, bars: 34, tone: 2600, crackle: 0.15, rain: 0.5, swing: 0.15, verb: 0.18, gain: 1.5, play: rainyCommute },
  { id: 'sunday-blues', title: 'Sunday Blues', bpm: 96, bars: 41, tone: 7000, crackle: 0.05, rain: 0, swing: 0.12, verb: 0.22, gain: 0.66, play: sundayBlues },
];

/** A step lasts a 16th note. */
export const stepLength = (track: Track) => 60 / track.bpm / 4;
export const trackLength = (track: Track) => track.bars * 16 * stepLength(track);
