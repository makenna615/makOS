import { isSoftwareWebGL, releaseWebGL, requestWebGL } from './runtime';
import { SKY_MAX_FPS, createSkyScene, loadSkyBitmaps, type SkyScene } from './skyScene';

/**
 * Draws the Retro wallpaper in a background thread, so nothing it does (starting up the graphics card, compiling
 * shaders, decoding the photo, drawing frames) can hold up the page. The page sends the canvas and its size,
 * pauses it while it can't be seen, and stops it; see retroSky.ts.
 */

export type ToSkyWorker =
  | { type: 'start'; canvas: OffscreenCanvas; width: number; height: number; reducedMotion: boolean; paused: boolean }
  | { type: 'size'; width: number; height: number }
  | { type: 'paused'; paused: boolean }
  | { type: 'stop' };

/** ready: first frame drawn. failed: can't run here (no graphics chip…), keep the still background.
 *  unavailable: this browser can't do WebGL in a worker, so the page should draw it itself. */
export type FromSkyWorker = { type: 'ready' } | { type: 'failed' } | { type: 'unavailable' };

// The DOM typings describe a page, not a worker; this is the part of the worker's global scope used here.
const scope = self as unknown as {
  postMessage: (message: FromSkyWorker) => void;
  onmessage: ((event: MessageEvent<ToSkyWorker>) => void) | null;
  requestAnimationFrame?: (callback: (now: number) => void) => number;
  cancelAnimationFrame?: (handle: number) => void;
  close: () => void;
};

let canvas: OffscreenCanvas | null = null;
let gl: WebGLRenderingContext | null = null;
let scene: SkyScene | null = null;
let reducedMotion = false;
let paused = false;
let stopped = false;
let elapsed = 0;
let last = 0;
let frame = 0;

const minGap = 1000 / SKY_MAX_FPS - 2;
const nextFrame = (callback: (now: number) => void) =>
  scope.requestAnimationFrame
    ? scope.requestAnimationFrame(callback)
    : (setTimeout(() => callback(performance.now()), 1000 / SKY_MAX_FPS) as unknown as number);
const cancelFrame = (handle: number) => (scope.cancelAnimationFrame ? scope.cancelAnimationFrame(handle) : clearTimeout(handle as unknown as ReturnType<typeof setTimeout>));

/** Same pacing as runLoop: at most SKY_MAX_FPS, and the clock only advances while it's running. */
function tick(now: number) {
  frame = 0;
  if (stopped || paused || !scene) return;
  if (last && now - last < minGap) {
    frame = nextFrame(tick);
    return;
  }
  elapsed += last ? Math.min(50, now - last) : 16;
  last = now;
  scene.draw(elapsed / 1000);
  frame = nextFrame(tick);
}

function sync() {
  if (frame) cancelFrame(frame);
  frame = 0;
  last = 0;
  if (!scene || stopped) return;
  if (reducedMotion) scene.draw(0);
  else if (!paused) frame = nextFrame(tick);
}

function resize(width: number, height: number) {
  if (!canvas) return;
  canvas.width = width;
  canvas.height = height;
  if (!scene) return; // still starting: it picks the new size up when it's ready
  scene.resize(width, height);
  if (reducedMotion || paused) scene.draw(elapsed / 1000); // keep the still frame sharp at the new size
}

function stop() {
  stopped = true;
  if (frame) cancelFrame(frame);
  if (gl) releaseWebGL(gl);
  scope.close();
}

async function start(message: Extract<ToSkyWorker, { type: 'start' }>) {
  canvas = message.canvas;
  canvas.width = message.width;
  canvas.height = message.height;
  reducedMotion = message.reducedMotion;
  paused = message.paused;
  // Ask for the context, then load the images while the browser sets it up, and only then ask it anything.
  gl = requestWebGL(canvas);
  if (!gl) return scope.postMessage({ type: 'unavailable' });
  try {
    const images = await loadSkyBitmaps();
    if (stopped) return;
    if (gl.isContextLost() || isSoftwareWebGL(gl)) throw new Error('No hardware graphics');
    scene = await createSkyScene(gl, images);
    if (stopped) return;
  } catch {
    releaseWebGL(gl);
    gl = null;
    return scope.postMessage({ type: 'failed' });
  }
  scene.resize(canvas.width, canvas.height);
  scene.draw(0);
  scope.postMessage({ type: 'ready' });
  sync();
}

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === 'start') void start(message);
  else if (message.type === 'size') resize(message.width, message.height);
  else if (message.type === 'paused') {
    paused = message.paused;
    sync();
  } else if (message.type === 'stop') stop();
};
