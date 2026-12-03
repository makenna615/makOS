/**
 * makTunes instruments: every sound is synthesized live with the Web Audio API (no audio files), so all the
 * music is original and nothing is downloaded.
 */

export const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** Small seeded random numbers, so a track plays the same way each time. */
export function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function softClip(amount: number) {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(amount * x) / Math.tanh(amount);
  }
  return curve;
}

/** The mixing desk plus the instrument voices. One per makTunes window. */
export class Voices {
  readonly ctx: AudioContext;
  readonly analyser: AnalyserNode;
  /** Pitched instruments go through here: a low-pass that sets each track's tone. */
  readonly bus: BiquadFilterNode;
  private readonly volumeNode: GainNode;
  private readonly level: GainNode;
  /** Everything meets here (drums go straight in), then volume, the per-track level and the compressor. */
  private readonly mix: GainNode;
  private readonly echo: DelayNode;
  private readonly reverbSend: GainNode;
  private readonly crackleGain: GainNode;
  private readonly rainGain: GainNode;
  private readonly guitarBus: GainNode;
  private readonly sitarBus: GainNode;
  private readonly wobbleDepth: GainNode;
  private readonly noiseBuf: AudioBuffer;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.volumeNode = ctx.createGain();
    this.level = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.78;
    // A gentle master compressor glues the mix together and keeps peaks from clipping.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 10;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.2;
    this.mix = ctx.createGain();
    this.bus = ctx.createBiquadFilter();
    this.bus.type = 'lowpass';
    this.bus.frequency.value = 8000;
    this.bus.Q.value = 0.6;
    this.bus.connect(this.mix);
    this.mix.connect(this.volumeNode);
    this.volumeNode.connect(this.level);
    this.level.connect(comp);
    comp.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    this.echo = ctx.createDelay(1);
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    this.echo.connect(feedback);
    feedback.connect(this.echo);
    feedback.connect(this.bus);

    // Reverb: an impulse response made of decaying noise, so the room sound needs no audio file.
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.6), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    this.reverbSend = ctx.createGain();
    this.bus.connect(this.reverbSend);
    this.reverbSend.connect(verb);
    verb.connect(this.mix);

    // Tape wobble: a slow drift in pitch on sustained instruments.
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 0.35;
    this.wobbleDepth = ctx.createGain();
    this.wobbleDepth.gain.value = 6;
    wobble.connect(this.wobbleDepth);
    wobble.start();

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // Vinyl crackle: soft hiss with the odd pop, looped.
    const cb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const cd = cb.getChannelData(0);
    for (let i = 0; i < cd.length; i++) cd[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0007 ? (Math.random() * 2 - 1) * 0.5 : 0);
    this.crackleGain = this.loop(cb, 'highpass', 1200, 0);
    // Rain: soft filtered noise with a light patter of drops.
    const rb = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = rb.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.05 + (Math.random() < 0.002 ? (Math.random() - 0.5) * 0.35 : 0);
    }
    this.rainGain = this.loop(rb, 'bandpass', 2200, 0);

    // Guitar amp: soft clipping, then a speaker-cabinet low-pass.
    this.guitarBus = ctx.createGain();
    this.guitarBus.gain.value = 0.55;
    const drive = ctx.createWaveShaper();
    drive.curve = softClip(6);
    drive.oversample = '2x';
    const cab = ctx.createBiquadFilter();
    cab.type = 'lowpass';
    cab.frequency.value = 3600;
    this.guitarBus.connect(drive);
    drive.connect(cab);
    cab.connect(this.bus);

    // Sitar: a buzzy edge (the "jawari") from gentle distortion and a resonant band.
    this.sitarBus = ctx.createGain();
    this.sitarBus.gain.value = 0.9;
    const buzz = ctx.createWaveShaper();
    buzz.curve = softClip(2.5);
    const band = ctx.createBiquadFilter();
    band.type = 'peaking';
    band.frequency.value = 2400;
    band.gain.value = 8;
    band.Q.value = 1.4;
    this.sitarBus.connect(buzz);
    buzz.connect(band);
    band.connect(this.bus);
    band.connect(this.echo);
  }

  private loop(buffer: AudioBuffer, type: BiquadFilterType, freq: number, level: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = level;
    src.connect(f);
    f.connect(g);
    g.connect(this.volumeNode);
    src.start();
    return g;
  }

  /** Sets the per-track mix: tone, ambience, reverb and loudness. */
  configure(t: { tone: number; crackle: number; rain: number; verb: number; gain: number; bpm: number }) {
    const now = this.ctx.currentTime;
    this.bus.frequency.setTargetAtTime(t.tone, now, 0.2);
    this.crackleGain.gain.setTargetAtTime(t.crackle, now, 0.2);
    this.rainGain.gain.setTargetAtTime(t.rain, now, 0.4);
    this.reverbSend.gain.setTargetAtTime(t.verb, now, 0.2);
    this.level.gain.setTargetAtTime(t.gain, now, 0.1);
    this.echo.delayTime.value = (60 / t.bpm) * 0.75;
  }

  setVolume(v: number) {
    this.volumeNode.gain.setTargetAtTime(Math.pow(v, 2) * 0.8, this.ctx.currentTime, 0.02);
  }

  // ---------- building blocks ----------
  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    const p = Math.max(peak, 0.0002); // exponential ramps can't reach zero
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(p, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(type: OscillatorType, f: number, t: number, peak: number, attack: number, decay: number, dest: AudioNode = this.bus) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    this.env(g, t, peak, attack, decay);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
    return { o, g };
  }

  noise(t: number, dur: number, type: BiquadFilterType, freq: number, peak: number, dest: AudioNode = this.mix) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    this.env(g, t, peak, 0.002, dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  /** A held note with a shaped volume: rise, hold, release. */
  private hold(g: GainNode, t: number, peak: number, attack: number, sustainAt: number, sustain: number, end: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(sustain, t + sustainAt);
    g.gain.exponentialRampToValueAtTime(0.0001, t + end);
  }

  private vibrato(target: AudioParam, t: number, rate: number, depth: number, rise: number, end: number) {
    const lfo = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    lfo.frequency.value = rate;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(depth, t + rise);
    lfo.connect(lg);
    lg.connect(target);
    lfo.start(t);
    lfo.stop(end);
  }

  // ---------- drums ----------
  kick(t: number, v = 1) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    this.env(g, t, 0.9 * v, 0.004, 0.32);
    o.connect(g);
    g.connect(this.mix);
    o.start(t);
    o.stop(t + 0.4);
  }
  snare(t: number, v = 1) {
    this.noise(t, 0.16, 'bandpass', 1900, 0.32 * v);
    this.tone('triangle', 190, t, 0.18 * v, 0.002, 0.08, this.mix);
  }
  hat(t: number, v = 1) {
    this.noise(t, 0.04, 'highpass', 7500, 0.07 * v);
  }
  openHat(t: number, v = 1) {
    this.noise(t, 0.2, 'highpass', 8000, 0.08 * v);
  }
  clap(t: number, v = 1) {
    for (const d of [0, 0.011, 0.022]) this.noise(t + d, d === 0.022 ? 0.18 : 0.02, 'bandpass', 1500, 0.22 * v);
  }
  crash(t: number) {
    this.noise(t, 1.4, 'highpass', 5000, 0.09);
  }
  rim(t: number) {
    this.noise(t, 0.03, 'bandpass', 1700, 0.18);
    this.tone('sine', 820, t, 0.06, 0.001, 0.03, this.mix);
  }
  shaker(t: number, v: number) {
    this.noise(t, 0.05, 'highpass', 6500, v);
  }
  /** Tabla: the small drum rings at a pitch ("na", "tin"); the big one swoops up in pitch ("ge"). */
  tablaNa(t: number, v = 1, root = 74) {
    const f = hz(root);
    const { o } = this.tone('sine', f, t, 0.16 * v, 0.002, 0.32, this.mix);
    o.frequency.setValueAtTime(f * 1.02, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    this.tone('sine', f * 2.01, t, 0.07 * v, 0.002, 0.18, this.mix);
    this.tone('sine', f * 3.02, t, 0.03 * v, 0.002, 0.08, this.mix);
    this.noise(t, 0.02, 'bandpass', 3200, 0.08 * v);
  }
  tablaTin(t: number, v = 1, root = 74) {
    this.tone('sine', hz(root + 7), t, 0.07 * v, 0.002, 0.12, this.mix);
  }
  tablaGe(t: number, v = 1) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(85, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.25);
    this.env(g, t, 0.45 * v, 0.004, 0.5);
    o.connect(g);
    g.connect(this.mix);
    o.start(t);
    o.stop(t + 0.6);
  }
  tablaKa(t: number) {
    this.noise(t, 0.035, 'bandpass', 1200, 0.14);
  }

  // ---------- basses ----------
  bass(t: number, m: number, dur: number, v = 1) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.value = hz(m);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * v, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  synthBass(t: number, m: number, dur: number) {
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = hz(m);
    f.type = 'lowpass';
    f.Q.value = 6;
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(180, t + 0.18);
    this.env(g, t, 0.22, 0.004, dur);
    o.connect(f);
    f.connect(g);
    g.connect(this.bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  /** Upright bass: round, plucked, with a little pitch "thump" at the start. */
  upright(t: number, m: number, dur: number) {
    const o = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(hz(m) * 1.03, t);
    o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.04);
    o2.type = 'triangle';
    o2.frequency.value = hz(m);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(350, t + 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f);
    o2.connect(f);
    f.connect(g);
    g.connect(this.bus);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
  }

  // ---------- strings, keys and leads ----------
  /** A plucked string: a bright attack that quickly mellows. */
  pluck(t: number, m: number, dur: number, peak: number, bright = 3000, toGuitar = false, toEcho = false) {
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = hz(m);
    f.type = 'lowpass';
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(bright, t);
    f.frequency.exponentialRampToValueAtTime(450, t + 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(peak * 0.3, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f);
    f.connect(g);
    g.connect(toGuitar ? this.guitarBus : this.bus);
    if (toEcho) g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  strum(t: number, notes: readonly number[], dur: number, peak: number, down: boolean, electric: boolean) {
    const list = down ? notes : [...notes].reverse();
    list.forEach((m, i) => this.pluck(t + i * (electric ? 0.009 : 0.012), m, dur, peak, electric ? 3400 : 2200, electric));
  }
  leadGuitar(t: number, m: number, dur: number) {
    for (const cents of [-6, 6]) {
      const o = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = hz(m);
      o.detune.value = cents;
      this.vibrato(o.detune, t, 5.5, 14, Math.min(0.4, dur), t + dur + 0.15);
      f.type = 'lowpass';
      f.frequency.value = 2600;
      this.hold(g, t, 0.09, 0.01, 0.2, 0.05, dur + 0.1);
      o.connect(f);
      f.connect(g);
      g.connect(this.guitarBus);
      g.connect(this.echo);
      o.start(t);
      o.stop(t + dur + 0.15);
    }
  }
  sitar(t: number, m: number, dur: number, from?: number) {
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    // "Meend": slide into the note from the one before, like a pulled sitar string.
    o.frequency.setValueAtTime(hz(from ?? m), t);
    o.frequency.exponentialRampToValueAtTime(hz(m), t + (from === undefined ? 0.01 : 0.09));
    this.vibrato(o.detune, t, 6, 10, 0.3, t + dur + 0.25);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(5000, t);
    f.frequency.exponentialRampToValueAtTime(1400, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    o.connect(f);
    f.connect(g);
    g.connect(this.sitarBus);
    o.start(t);
    o.stop(t + dur + 0.25);
  }
  pad(t: number, notes: readonly number[], dur: number, level: number) {
    for (const m of notes) {
      for (const cents of [-9, 9]) {
        const o = this.ctx.createOscillator();
        const f = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.value = hz(m);
        o.detune.value = cents;
        f.type = 'lowpass';
        f.frequency.value = 1100;
        this.hold(g, t, level, Math.min(1.2, dur * 0.3), dur * 0.75, level, dur);
        o.connect(f);
        f.connect(g);
        g.connect(this.bus);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
  }
  strings(t: number, notes: readonly number[], dur: number, level: number) {
    for (const m of notes) {
      for (const cents of [-11, 0, 11]) {
        const o = this.ctx.createOscillator();
        const f = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.value = hz(m);
        o.detune.value = cents;
        f.type = 'lowpass';
        f.frequency.value = 1600;
        this.hold(g, t, level, Math.min(1.8, dur * 0.4), dur * 0.8, level, dur + 0.6);
        o.connect(f);
        f.connect(g);
        g.connect(this.bus);
        o.start(t);
        o.stop(t + dur + 0.7);
      }
    }
  }
  /** Piano: a hammer "tock", a bright strike that mellows, and a long natural fade. */
  piano(t: number, m: number, dur: number, v = 1) {
    const f = hz(m);
    const g = this.ctx.createGain();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800 + v * 3500, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 1.5);
    const partials: [OscillatorType, number, number][] = [
      ['triangle', 1, 0.08],
      ['sine', 2, 0.03],
      ['sine', 3, 0.012],
    ];
    for (const [type, ratio, level] of partials) {
      const o = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      o.type = type;
      o.frequency.value = f * ratio;
      o.detune.value = ratio === 2 ? 3 : 0;
      this.env(og, t, level * v, 0.003, Math.min(3, dur + 1.2) / ratio);
      o.connect(og);
      og.connect(g);
      o.start(t);
      o.stop(t + 3.2);
    }
    g.connect(lp);
    lp.connect(this.bus);
    this.noise(t, 0.015, 'bandpass', 2500, 0.02 * v, this.bus);
  }
  /** Electric piano: FM synthesis gives a tine piano's bell-like "bark" that softens as the note rings. */
  rhodes(t: number, notes: readonly number[], dur: number, v = 1) {
    notes.forEach((m, i) => {
      const s = t + i * 0.01;
      const f = hz(m);
      const car = this.ctx.createOscillator();
      const mod = this.ctx.createOscillator();
      const idx = this.ctx.createGain();
      const g = this.ctx.createGain();
      car.frequency.value = f;
      mod.frequency.value = f;
      this.wobbleDepth.connect(car.detune);
      idx.gain.setValueAtTime(f * 2.2, s);
      idx.gain.exponentialRampToValueAtTime(f * 0.25, s + 0.5);
      mod.connect(idx);
      idx.connect(car.frequency);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.055 * v, s + 0.006);
      g.gain.exponentialRampToValueAtTime(0.02 * v, s + 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
      car.connect(g);
      g.connect(this.bus);
      car.start(s);
      mod.start(s);
      car.stop(s + dur + 0.05);
      mod.stop(s + dur + 0.05);
    });
  }
  /** Flute: a soft tone with breath noise and a vibrato that blooms after the attack. */
  flute(t: number, m: number, dur: number) {
    const f = hz(m);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.value = f;
    this.vibrato(o.frequency, t, 5, f * 0.012, 0.35, t + dur + 0.2);
    this.hold(g, t, 0.07, 0.08, dur * 0.8, 0.06, dur + 0.15);
    o.connect(g);
    g.connect(this.bus);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.2);
    this.noise(t, Math.min(0.25, dur), 'bandpass', f * 2, 0.025, this.bus);
  }
  /** 8-bit voice: a square wave, like an old game console. */
  chip(t: number, m: number, dur: number, level: number, vibrato = false) {
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.value = hz(m);
    if (vibrato) this.vibrato(o.detune, t, 6, 12, 0.25, t + dur + 0.1);
    f.type = 'lowpass';
    f.frequency.value = 3800;
    this.hold(g, t, level, 0.005, dur * 0.7, level * 0.8, dur);
    o.connect(f);
    f.connect(g);
    g.connect(this.bus);
    if (vibrato) g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  /** A synth lead that glides from the previous note (portamento). */
  glideLead(t: number, m: number, dur: number, prev: number | null) {
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(hz(prev ?? m), t);
    o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.08);
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(2800, t);
    f.frequency.exponentialRampToValueAtTime(1300, t + dur);
    this.hold(g, t, 0.06, 0.01, dur * 0.8, 0.05, dur + 0.05);
    o.connect(f);
    f.connect(g);
    g.connect(this.bus);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.1);
  }
  /** A sung "la": a buzzy voice shaped by two vowel formants, opening from "l" into "ah", with vibrato. */
  sing(t: number, m: number, dur: number, prev: number | null) {
    const o = this.ctx.createOscillator();
    const f1 = this.ctx.createBiquadFilter();
    const f2 = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(hz(prev ?? m), t);
    o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.06);
    this.vibrato(o.detune, t, 5.3, 18, 0.3, t + dur + 0.1);
    f1.type = 'bandpass';
    f1.Q.value = 5;
    f1.frequency.setValueAtTime(320, t);
    f1.frequency.exponentialRampToValueAtTime(760, t + 0.07);
    f2.type = 'bandpass';
    f2.Q.value = 7;
    f2.frequency.setValueAtTime(1400, t);
    f2.frequency.exponentialRampToValueAtTime(1150, t + 0.07);
    o.connect(f1);
    o.connect(f2);
    f1.connect(g);
    f2.connect(g);
    this.hold(g, t, 0.5, 0.05, Math.max(0.06, dur * 0.75), 0.42, dur + 0.08);
    g.connect(this.bus);
    g.connect(this.echo);
    o.start(t);
    o.stop(t + dur + 0.1);
  }
}
