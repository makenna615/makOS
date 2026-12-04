/**
 * Spider's win celebration: fireworks over the table, in the spirit of the classic game (original drawing, all in
 * code). Rockets rise from the bottom and burst into sparks that fall and fade. Runs for a few seconds, then calls
 * onDone. Returns a function that stops it early.
 */

const COLORS = ['#ffd23f', '#ff5d8f', '#5dd2ff', '#9dff6a', '#ff9f43', '#c58bff', '#ffffff'];
const DURATION = 7000;
const GRAVITY = 90; // px per second²

interface Rocket {
  x: number;
  y: number;
  vy: number;
  burstAt: number;
  color: string;
}
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
}

export function startFireworks(canvas: HTMLCanvasElement, onDone: () => void, random: () => number = Math.random): () => void {
  const g = canvas.getContext('2d');
  if (!g) {
    onDone();
    return () => {};
  }
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 600;
  const h = canvas.clientHeight || 400;
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  g.scale(ratio, ratio);

  const rockets: Rocket[] = [];
  const sparks: Spark[] = [];
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)]!;
  let nextLaunch = 0;
  let opened = false;
  let start = 0;
  let last = 0;
  let frame = 0;
  let finished = false;

  const launch = () => {
    rockets.push({
      x: w * (0.12 + random() * 0.76),
      y: h + 4,
      vy: -(h * 0.75 + random() * h * 0.35),
      burstAt: h * (0.15 + random() * 0.35),
      color: pick(COLORS),
    });
  };

  const burst = (r: Rocket) => {
    const count = 70 + Math.floor(random() * 30);
    const speed = Math.min(w, h) * (0.34 + random() * 0.16);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + random() * 0.1;
      const v = speed * (0.55 + random() * 0.45);
      const max = 1.1 + random() * 0.7;
      sparks.push({ x: r.x, y: r.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life: max, max, color: random() < 0.15 ? '#ffffff' : r.color });
    }
  };

  const step = (now: number) => {
    if (finished) return;
    if (!start) start = last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = now - start;

    if (!opened) {
      // Open with a couple of rockets at once.
      opened = true;
      launch();
      launch();
    }
    if (t < DURATION - 1500 && t >= nextLaunch) {
      launch();
      if (random() < 0.35) launch();
      nextLaunch = t + 350 + random() * 450;
    }

    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]!;
      r.y += r.vy * dt;
      r.vy += GRAVITY * 0.4 * dt;
      g.strokeStyle = r.color;
      g.globalAlpha = 0.8;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(r.x, r.y);
      g.lineTo(r.x, r.y + 14);
      g.stroke();
      if (r.y <= r.burstAt || r.vy >= 0) {
        burst(r);
        rockets.splice(i, 1);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]!;
      s.life -= dt;
      if (s.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      s.vx *= 1 - 1.4 * dt;
      s.vy = s.vy * (1 - 1.4 * dt) + GRAVITY * dt;
      const x0 = s.x;
      const y0 = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const fade = Math.max(0, s.life / s.max);
      // A short streak behind each spark, and a bright head.
      g.globalAlpha = fade * 0.7;
      g.strokeStyle = s.color;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x0 - (s.x - x0) * 2, y0 - (s.y - y0) * 2);
      g.lineTo(s.x, s.y);
      g.stroke();
      g.globalAlpha = fade;
      g.fillStyle = s.color;
      g.beginPath();
      g.arc(s.x, s.y, 1.6 + fade * 1.4, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    if (t > DURATION && !rockets.length && !sparks.length) {
      finished = true;
      onDone();
      return;
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);

  return () => {
    finished = true;
    cancelAnimationFrame(frame);
  };
}
