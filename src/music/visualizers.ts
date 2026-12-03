/**
 * makTunes visualizations, drawn on a canvas from the live sound (an AnalyserNode), in the spirit of the
 * classic desktop media players. Colours follow the current makOS theme.
 */
import type { ThemeId } from '../theme/theme';

export const VISUALIZATIONS = [
  { id: 'bars', name: 'Bars' },
  { id: 'ambience', name: 'Ambience' },
  { id: 'scope', name: 'Glow Wave' },
  { id: 'battery', name: 'Star Rings' },
  { id: 'spikes', name: 'Spikes' },
  { id: 'tunnel', name: 'Tunnel' },
  { id: 'alchemy', name: 'Alchemy' },
] as const;

export type VizId = (typeof VISUALIZATIONS)[number]['id'];

export const isVizId = (value: unknown): value is VizId => VISUALIZATIONS.some((v) => v.id === value);
export const vizName = (id: VizId) => VISUALIZATIONS.find((v) => v.id === id)?.name ?? id;

interface Palette {
  bars: [string, string, string];
  peak: string;
  hues: [number, number, number, number];
  scope: string;
  hue: number;
}
const PALETTES: Record<ThemeId, Palette> = {
  retro: { bars: ['#19e34a', '#e8e81a', '#ff3b1f'], peak: '#ffffff', hues: [200, 120, 50, 300], scope: '#3cff6e', hue: 200 },
  modern: { bars: ['#60a5fa', '#a78bfa', '#f472b6'], peak: '#ede9fe', hues: [250, 280, 210, 320], scope: '#c4b5fd', hue: 260 },
  future: { bars: ['#6fe3ff', '#6fe3ff', '#ff4fd8'], peak: '#ff4fd8', hues: [190, 310, 190, 160], scope: '#6fe3ff', hue: 190 },
};

export interface VisualizerOptions {
  getAnalyser: () => AnalyserNode | null;
  isPlaying: () => boolean;
  getViz: () => VizId;
  getTheme: () => ThemeId;
  reducedMotion: () => boolean;
}

interface Spark {
  a: number;
  r: number;
  v: number;
  life: number;
}

/** Starts drawing; returns a function that stops it. Draws nothing while the window is hidden or minimized. */
export function startVisualizer(canvas: HTMLCanvasElement, opts: VisualizerOptions) {
  const g = canvas.getContext('2d');
  if (!g) return () => {};
  const freq = new Uint8Array(1024);
  const wave = new Uint8Array(2048).fill(128);
  const peaks: number[] = [];
  let sparks: Spark[] = [];
  let tick = 0;
  let rot = 0;
  let lastBass = 0;
  let flash = 0;
  /** Star Rings react to these smoothed levels, so it drifts with the music instead of jumping. */
  let calmBass = 0;
  const calmRings = [0, 0, 0, 0, 0];
  /** Glow Wave's points, eased toward the live sound each frame for a smooth, flowing line. */
  const wavePoints = new Float32Array(96);
  let waveGain = 1;
  let lastViz: VizId | null = null;
  let frame = 0;
  let clear = true;

  const W = () => canvas.width;
  const H = () => canvas.height;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      clear = true;
    }
  };
  const fade = (alpha: number) => {
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = `rgba(0,0,0,${alpha})`;
    g.fillRect(0, 0, W(), H());
  };
  const energy = (a: number, b: number) => {
    let s = 0;
    for (let i = a; i < b; i++) s += freq[i]!;
    return s / (b - a) / 255;
  };
  /** Frequency bins grouped into n bands on a log scale, so bass and treble both get room (0–1 each). */
  const bands = (n: number) => {
    const out: number[] = [];
    let lo = 2;
    for (let i = 0; i < n; i++) {
      const hi = Math.max(lo + 1, Math.round(2 * Math.pow(170 / 2, (i + 1) / n)));
      let sum = 0;
      for (let k = lo; k < hi; k++) sum += freq[k]!;
      out.push(sum / (hi - lo) / 255);
      lo = hi;
    }
    return out;
  };
  const star = (r1: number, r2: number, arms: number) => {
    g.beginPath();
    for (let q = 0; q <= arms * 2; q++) {
      const a = (q / (arms * 2)) * Math.PI * 2;
      const l = q % 2 ? r2 : r1;
      if (q) g.lineTo(Math.cos(a) * l, Math.sin(a) * l);
      else g.moveTo(l, 0);
    }
    g.closePath();
  };

  const DRAW: Record<VizId, (p: Palette, sp: number, bass: number, mid: number) => void> = {
    bars(p, sp) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W(), H());
      const n = 28;
      const b = bands(n);
      const gap = W() * 0.006;
      const bw = (W() - gap * (n + 1)) / n;
      const seg = Math.max(3, H() / 40);
      const grad = g.createLinearGradient(0, H(), 0, 0);
      grad.addColorStop(0, p.bars[0]);
      grad.addColorStop(0.6, p.bars[1]);
      grad.addColorStop(1, p.bars[2]);
      for (let i = 0; i < n; i++) {
        const h = Math.pow(b[i]!, 1.4) * H() * 0.92;
        const x = gap + i * (bw + gap);
        g.fillStyle = grad;
        // LED-style segments, like the old players.
        for (let y = H() - seg; y > H() - h; y -= seg) g.fillRect(x, y, bw, seg * 0.7);
        peaks[i] = Math.max(h, (peaks[i] ?? 0) - H() * 0.006 * sp);
        g.fillStyle = p.peak;
        g.fillRect(x, H() - peaks[i]! - seg, bw, seg * 0.55);
      }
    },
    ambience(p, sp, bass, mid) {
      fade(opts.reducedMotion() ? 0.16 : 0.1);
      g.globalCompositeOperation = 'lighter';
      const m = Math.min(W(), H());
      for (let k = 0; k < 4; k++) {
        const a = tick * 0.006 * sp * (k % 2 ? 1 : -1.3) + k * 1.7;
        const R = m * (0.18 + 0.12 * Math.sin(tick * 0.004 + k));
        const cx = W() / 2 + Math.cos(a) * R * 1.4;
        const cy = H() / 2 + Math.sin(a * 1.3) * R;
        const rad = m * (0.1 + bass * 0.22 + (k === 3 ? mid * 0.15 : 0));
        const hue = (p.hues[k]! + tick * 0.2 * sp) % 360;
        const rg = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
        rg.addColorStop(0, `hsla(${hue},95%,60%,.22)`);
        rg.addColorStop(1, `hsla(${hue},95%,40%,0)`);
        g.fillStyle = rg;
        g.beginPath();
        g.arc(cx, cy, rad, 0, Math.PI * 2);
        g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    },
    // Glow Wave: the sound's waveform as one soft, flowing line. It's averaged into a few dozen points, eased toward
    // the live sound each frame and drawn as a smooth curve, with a gentle glow and short trails.
    scope(p, sp) {
      fade(0.18);
      const n = wavePoints.length;
      const per = Math.floor(wave.length / n);
      const avg: number[] = [];
      let peak = 0.02;
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let k = 0; k < per; k++) sum += wave[i * per + k]! - 128;
        const v = sum / per / 128;
        avg.push(v);
        peak = Math.max(peak, Math.abs(v));
      }
      // Auto-size from the smoothed line itself, eased, so quiet and loud songs both move the same gentle amount.
      waveGain += (Math.min(12, 0.75 / peak) - waveGain) * 0.04;
      const ease = 0.2 * sp;
      for (let i = 0; i < n; i++) wavePoints[i] = wavePoints[i]! + (avg[i]! * waveGain - wavePoints[i]!) * ease;
      // Fade the ends to the centre line, so the wave floats rather than being clipped at the edges.
      const y = (i: number) => H() / 2 + Math.max(-1, Math.min(1, wavePoints[i]!)) * H() * 0.34 * Math.sin((i / (n - 1)) * Math.PI);
      const x = (i: number) => (i / (n - 1)) * W();
      g.lineWidth = Math.max(1.5, W() / 500);
      g.lineJoin = 'round';
      g.strokeStyle = p.scope;
      g.shadowColor = p.scope;
      g.shadowBlur = 6;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.moveTo(x(0), y(0));
      for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(x(i), y(i), (x(i) + x(i + 1)) / 2, (y(i) + y(i + 1)) / 2);
      g.lineTo(x(n - 1), y(n - 1));
      g.stroke();
      g.globalAlpha = 1;
      g.shadowBlur = 0;
    },
    // Glowing star rings that slowly turn and shift colour, mirrored like a kaleidoscope, with a soft glow and a few
    // sparks on the strongest beats. Everything follows smoothed levels, so it feels calm rather than busy.
    battery(p, sp, bass) {
      fade(0.2);
      calmBass += (bass - calmBass) * 0.06;
      const now = bands(5);
      const rings = calmRings.map((c, i) => (calmRings[i] = c + (now[i]! - c) * 0.08));
      if (bass - lastBass > 0.12 && bass > 0.45) {
        flash = Math.max(flash, 0.6);
        for (let e = 0; e < 6; e++) sparks.push({ a: Math.random() * Math.PI * 2, r: 0, v: 1.5 + Math.random() * 2, life: 1 });
      }
      rot += (0.0015 + calmBass * 0.008) * sp;
      flash *= 0.93;
      const m = Math.min(W(), H());
      g.save();
      g.translate(W() / 2, H() / 2);
      g.globalCompositeOperation = 'lighter';
      for (let side = 0; side < 2; side++) {
        g.save();
        if (side) g.scale(-1, 1);
        for (let r = 0; r < 5; r++) {
          g.save();
          g.rotate(rot * (r % 2 ? -1 : 1) * (1 + r * 0.35));
          const hue = (p.hue + r * 40 + tick * 0.15 * sp) % 360;
          g.strokeStyle = `hsla(${hue},80%,62%,${0.14 + rings[r]! * 0.26})`;
          g.lineWidth = 1 + rings[r]! * 1.5;
          g.shadowColor = `hsl(${hue},80%,60%)`;
          g.shadowBlur = 4;
          const rr = m * (0.08 + r * 0.085) * (1 + rings[r]! * 0.22 + flash * 0.06);
          star(rr, rr * (0.5 + 0.12 * Math.sin(tick * 0.01 + r)), 5 + r * 2);
          g.stroke();
          g.restore();
        }
        g.restore();
      }
      g.shadowBlur = 0;
      sparks = sparks.filter((s) => s.life > 0.02);
      for (const s of sparks) {
        s.r += s.v * sp;
        s.life *= 0.96;
        g.fillStyle = `hsla(${(p.hue + 60) % 360},90%,75%,${s.life * 0.6})`;
        g.beginPath();
        g.arc(Math.cos(s.a) * s.r * (m / 300), Math.sin(s.a) * s.r * (m / 300), 1.5 + s.life * 2, 0, Math.PI * 2);
        g.fill();
      }
      const core = g.createRadialGradient(0, 0, 0, 0, 0, m * (0.06 + calmBass * 0.06 + flash * 0.04));
      core.addColorStop(0, `hsla(${p.hue},90%,85%,${0.14 + flash * 0.15})`);
      core.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = core;
      g.beginPath();
      g.arc(0, 0, m * 0.25, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.globalCompositeOperation = 'source-over';
    },
    // Rays shooting from the centre, one per frequency band, mirrored round the circle.
    spikes(p, sp, bass) {
      fade(0.25);
      const n = 48;
      const b = bands(n);
      const m = Math.min(W(), H());
      g.save();
      g.translate(W() / 2, H() / 2);
      g.rotate(tick * 0.002 * sp);
      g.lineCap = 'round';
      g.globalCompositeOperation = 'lighter';
      g.lineWidth = Math.max(1.5, m / 220);
      for (let i = 0; i < n * 2; i++) {
        const v = b[i < n ? i : n * 2 - 1 - i]!;
        const a = (i / (n * 2)) * Math.PI * 2;
        const inner = m * 0.06;
        const len = inner + v * m * 0.46;
        g.strokeStyle = `hsla(${(p.hue + (i / (n * 2)) * 140 + tick * 0.3 * sp) % 360},95%,62%,.9)`;
        g.beginPath();
        g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        g.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        g.stroke();
      }
      g.fillStyle = `hsla(${p.hue},90%,70%,${0.3 + bass * 0.6})`;
      g.beginPath();
      g.arc(0, 0, m * (0.03 + bass * 0.04), 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.globalCompositeOperation = 'source-over';
    },
    // Each frame is redrawn slightly bigger and turned, so shapes fly toward you down a colourful warp tunnel.
    tunnel(p, sp, bass, mid) {
      const z = 1 + (0.03 + bass * 0.06) * sp;
      g.save();
      g.globalAlpha = 0.97;
      g.translate(W() / 2, H() / 2);
      g.rotate(0.012 * sp);
      g.scale(z, z);
      g.drawImage(canvas, -W() / 2, -H() / 2, W(), H());
      g.restore();
      g.globalAlpha = 1;
      fade(0.055);
      const m = Math.min(W(), H());
      const hue = (p.hue + tick * 0.9 * sp) % 360;
      g.save();
      g.translate(W() / 2, H() / 2);
      g.rotate(tick * 0.02 * sp);
      g.strokeStyle = `hsl(${hue},95%,62%)`;
      g.lineWidth = 1.5 + mid * 4;
      const r = m * (0.04 + bass * 0.05);
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        if (i) g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.moveTo(r, 0);
      }
      g.stroke();
      g.fillStyle = `hsl(${(hue + 120) % 360},95%,70%)`;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + tick * 0.01;
        g.beginPath();
        g.arc(Math.cos(a) * r * 1.8, Math.sin(a) * r * 1.8, 1.5 + bass * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    },
    // A slowly morphing kaleidoscope: mirrored, glowing petal curves that bend with the music and leave smoky
    // trails as the picture swirls inward. Its shape keeps transforming, but it is always its own visual.
    alchemy(p, sp, bass, mid) {
      g.save();
      g.globalAlpha = 0.9;
      g.translate(W() / 2, H() / 2);
      g.rotate(0.006 * sp);
      g.scale(0.985, 0.985);
      g.drawImage(canvas, -W() / 2, -H() / 2, W(), H());
      g.restore();
      g.globalAlpha = 1;
      fade(0.05);
      const m = Math.min(W(), H());
      const time = tick * 0.008 * sp;
      const arms = 6;
      const b = bands(arms);
      g.save();
      g.translate(W() / 2, H() / 2);
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      for (let k = 0; k < arms; k++) {
        const hue = (p.hue + k * 28 + tick * 0.35 * sp) % 360;
        const reach = m * (0.22 + b[k]! * 0.22 + bass * 0.08);
        // The curve's bend drifts with time, so the shape morphs continuously.
        const bend1 = Math.sin(time + k) * reach * 0.7;
        const bend2 = Math.cos(time * 1.3 + k * 0.7) * reach * 0.5;
        for (let mirror = 0; mirror < 2; mirror++) {
          g.save();
          g.rotate((k / arms) * Math.PI * 2 + time * 0.4);
          if (mirror) g.scale(1, -1);
          g.strokeStyle = `hsla(${hue},95%,${55 + mid * 20}%,0.55)`;
          g.lineWidth = 1.5 + b[k]! * 4;
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(reach * 0.35, bend1, reach * 0.7, bend2, reach, 0);
          g.stroke();
          g.restore();
        }
      }
      const core = g.createRadialGradient(0, 0, 0, 0, 0, m * (0.05 + bass * 0.1));
      core.addColorStop(0, `hsla(${(p.hue + 180) % 360},100%,80%,0.5)`);
      core.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = core;
      g.beginPath();
      g.arc(0, 0, m * 0.2, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.globalCompositeOperation = 'source-over';
    },
  };

  const draw = () => {
    frame = requestAnimationFrame(draw);
    // Skip the work while the window is minimized/hidden or the tab is in the background.
    // (getClientRects is empty when an ancestor is hidden; offsetParent can't be used, it's null in full screen.)
    if (document.hidden || !canvas.isConnected || canvas.getClientRects().length === 0) return;
    resize();
    const analyser = opts.getAnalyser();
    if (analyser && opts.isPlaying()) {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(wave);
    } else {
      // Paused: let the picture settle down gently.
      for (let i = 0; i < freq.length; i++) freq[i] = freq[i]! * 0.92;
      for (let i = 0; i < wave.length; i++) wave[i] = 128 + (wave[i]! - 128) * 0.9;
    }
    const viz = opts.getViz();
    if (viz !== lastViz) {
      lastViz = viz;
      clear = true;
      canvas.dataset.viz = viz; // what's on screen (used by the tests)
    }
    if (clear) {
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#000';
      g.fillRect(0, 0, W(), H());
      clear = false;
    }
    tick++;
    const bass = energy(2, 12);
    DRAW[viz](PALETTES[opts.getTheme()], opts.reducedMotion() ? 0.25 : 1, bass, energy(12, 80));
    lastBass = bass;
  };
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
