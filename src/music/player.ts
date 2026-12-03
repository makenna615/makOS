import { Voices, seeded } from './instruments';
import { TRACKS, stepLength, trackLength, type Track } from './tracks';

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export const audioSupported = () => audioContextCtor() !== null;

/**
 * Plays the makTunes playlist. Notes are scheduled a fraction of a second ahead on the audio clock, so timing
 * stays tight even if the page is busy. Nothing is created until the first Play (browsers need a click to
 * start audio anyway), and dispose() releases the audio device.
 */
export class Player {
  index = 0;
  playing = false;
  shuffle = false;
  muted = false;
  private ctx: AudioContext | null = null;
  private voices: Voices | null = null;
  private timer = 0;
  private nextTime = 0;
  private step = 0;
  private bar = 0;
  private random = seeded(1);
  private readonly memory: { prev: number | null } = { prev: null };
  private volume: number;
  private readonly listeners = new Set<() => void>();
  /** Plays the sound through a real audio element, so the browser shows media controls and media keys work. */
  private mediaEl: HTMLAudioElement | null = null;

  constructor(volume: number) {
    this.volume = volume;
    this.reseed();
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  get track(): Track {
    return TRACKS[this.index]!;
  }

  get analyser() {
    return this.voices?.analyser ?? null;
  }

  /** Seconds into the current track. */
  elapsed() {
    return (this.bar * 16 + this.step) * stepLength(this.track);
  }

  duration() {
    return trackLength(this.track);
  }

  /** Starts (or resumes) playback. Returns false if this browser can't play audio. */
  play() {
    if (!this.ensureAudio()) return false;
    void this.ctx!.resume();
    void this.mediaEl?.play().catch(() => {});
    if (!this.playing) {
      this.playing = true;
      this.startClock();
    }
    this.emit();
    return true;
  }

  pause() {
    this.playing = false;
    window.clearInterval(this.timer);
    void this.ctx?.suspend();
    this.mediaEl?.pause();
    this.emit();
  }

  toggle() {
    return this.playing ? (this.pause(), true) : this.play();
  }

  stop() {
    this.pause();
    this.bar = 0;
    this.step = 0;
    this.reseed();
    this.emit();
  }

  /** Switches track; keeps playing if it was playing (or if `play` is true). */
  select(index: number, play = this.playing) {
    this.index = ((index % TRACKS.length) + TRACKS.length) % TRACKS.length;
    this.bar = 0;
    this.step = 0;
    this.reseed();
    if (play && this.ensureAudio()) {
      void this.ctx!.resume();
      void this.mediaEl?.play().catch(() => {});
      this.playing = true;
      this.startClock();
    }
    this.emit();
  }

  next(auto = false) {
    const i = this.shuffle ? this.index + 1 + Math.floor(Math.random() * (TRACKS.length - 1)) : this.index + 1;
    this.select(i, auto || this.playing);
  }

  /** Back to the start of the track, or to the previous track if it just started (like most players). */
  previous() {
    this.select(this.elapsed() > 3 ? this.index : this.index - 1);
  }

  /** Jumps to a point in the track, 0–1. */
  seek(fraction: number) {
    const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
    this.bar = Math.min(this.track.bars - 1, Math.floor(f * this.track.bars));
    this.step = 0;
    if (this.playing) this.startClock();
    this.emit();
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    this.muted = false;
    this.voices?.setVolume(this.volume);
    this.emit();
  }

  setMuted(on: boolean) {
    this.muted = on;
    this.voices?.setVolume(on ? 0 : this.volume);
    this.emit();
  }

  setShuffle(on: boolean) {
    this.shuffle = on;
    this.emit();
  }

  /** Stops the music and releases the audio device. */
  dispose() {
    window.clearInterval(this.timer);
    this.playing = false;
    this.listeners.clear();
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.mediaEl.srcObject = null;
      this.mediaEl = null;
    }
    clearMediaSession();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.voices = null;
  }

  private emit() {
    this.updateMediaSession();
    for (const fn of this.listeners) fn();
  }

  private updateMediaSession() {
    const session = mediaSession();
    if (!session || !this.ctx) return;
    if (typeof MediaMetadata !== 'undefined') {
      session.metadata = new MediaMetadata({
        title: this.track.title,
        artist: 'makTunes Originals',
        album: 'makOS',
        artwork: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
      });
    }
    session.playbackState = this.playing ? 'playing' : 'paused';
    try {
      session.setPositionState?.({ duration: this.duration(), position: Math.min(this.elapsed(), this.duration()), playbackRate: 1 });
    } catch {
      /* some browsers are strict about position state; it's only a nicety */
    }
  }

  private reseed() {
    this.random = seeded(7 + this.index * 13);
    this.memory.prev = null;
  }

  private ensureAudio() {
    if (this.ctx) return true;
    const Ctor = audioContextCtor();
    if (!Ctor) return false;
    try {
      this.ctx = new Ctor();
      this.voices = new Voices(this.ctx);
      this.voices.setVolume(this.muted ? 0 : this.volume);
      this.connectMediaControls();
      return true;
    } catch {
      this.ctx = null;
      this.voices = null;
      return false;
    }
  }

  /**
   * Routes the sound through a hidden <audio> element playing a live stream (not a file, so nothing is downloaded)
   * and sets up the browser's media controls. If the browser refuses, the sound keeps going straight to the speakers.
   */
  private connectMediaControls() {
    const ctx = this.ctx;
    const voices = this.voices;
    const session = mediaSession();
    if (!ctx || !voices || !session) return;
    session.setActionHandler('play', () => this.play());
    session.setActionHandler('pause', () => this.pause());
    session.setActionHandler('stop', () => this.stop());
    session.setActionHandler('previoustrack', () => this.previous());
    session.setActionHandler('nexttrack', () => this.next());
    try {
      session.setActionHandler('seekto', (d) => d.seekTime !== undefined && this.seek(d.seekTime / this.duration()));
    } catch {
      /* not every browser supports seeking from its media controls */
    }
    // iPhone/iPad Safari can play a live stream quietly or through the wrong speaker, so there the sound stays direct.
    if (typeof ctx.createMediaStreamDestination !== 'function' || isAppleTouchDevice()) return;
    try {
      const stream = ctx.createMediaStreamDestination();
      const el = new Audio();
      el.srcObject = stream.stream;
      // If the system pauses the sound (another app takes audio, a call comes in), show it as paused too.
      el.addEventListener('pause', () => {
        if (this.mediaEl === el && this.playing) this.pause();
      });
      voices.analyser.connect(stream);
      this.mediaEl = el;
      el.play().then(
        () => {
          // The element is playing the sound now, so stop the direct path (otherwise it would play twice).
          if (this.mediaEl === el) voices.analyser.disconnect(ctx.destination);
        },
        () => {
          voices.analyser.disconnect(stream);
          if (this.mediaEl === el) this.mediaEl = null;
        },
      );
    } catch {
      this.mediaEl = null;
    }
  }

  private startClock() {
    const ctx = this.ctx;
    if (!ctx || !this.voices) return;
    this.voices.configure(this.track);
    this.nextTime = ctx.currentTime + 0.05;
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  private schedule() {
    const ctx = this.ctx;
    const voices = this.voices;
    if (!ctx || !voices) return;
    const track = this.track;
    const sd = stepLength(track);
    // Background tabs run timers less often, so schedule further ahead there to avoid gaps.
    const ahead = document.hidden ? 1.2 : 0.15;
    while (this.nextTime < ctx.currentTime + ahead) {
      track.play({
        v: voices,
        s: this.step,
        b: this.bar,
        t: this.nextTime + (this.step % 2 ? track.swing * sd : 0),
        sd,
        bars: track.bars,
        random: this.random,
        memory: this.memory,
      });
      this.nextTime += sd;
      if (++this.step === 16) {
        this.step = 0;
        if (++this.bar >= track.bars) {
          this.next(true);
          return;
        }
      }
    }
  }
}

function mediaSession(): MediaSession | null {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null;
}

function clearMediaSession() {
  const session = mediaSession();
  if (!session) return;
  for (const action of ['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekto'] as const) {
    try {
      session.setActionHandler(action, null);
    } catch {
      /* unsupported action */
    }
  }
  session.metadata = null;
  session.playbackState = 'none';
}

function isAppleTouchDevice() {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
}
