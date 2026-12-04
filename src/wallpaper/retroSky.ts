import type { FromSkyWorker, ToSkyWorker } from './retroSky.worker';
import {
  isSoftwareWebGL,
  isWallpaperPaused,
  releaseWebGL,
  requestWebGL,
  runLoop,
  subscribeWallpaperPaused,
  trackSize,
  watchSize,
  type Wallpaper,
  type WallpaperOptions,
} from './runtime';
import { SKY_MAX_FPS, SKY_MAX_WIDTH, createSkyScene, loadSkyBitmaps, loadSkyImageElements, type SkyImages } from './skyScene';

/**
 * Retro: the real wallpaper photo, softly blurred, with its own clouds slowly drifting across the sky (see
 * skyScene.ts). It's drawn in a background worker where the browser can do WebGL there, so it never holds up the
 * page; otherwise it's drawn on the page as before.
 */
export const retroSky: Wallpaper = async (canvas, options) => {
  if (typeof Worker === 'function' && 'transferControlToOffscreen' in canvas) {
    const result = await startInWorker(canvas, options);
    if (result !== 'unavailable') return result;
    // The browser has OffscreenCanvas but not WebGL in a worker. The original canvas now belongs to the worker,
    // so draw on a fresh one in its place.
    const fresh = document.createElement('canvas');
    fresh.className = canvas.className;
    canvas.replaceWith(fresh);
    const stop = await startOnPage(fresh, options);
    if (!stop) {
      fresh.remove();
      return null;
    }
    return () => {
      stop();
      fresh.remove();
    };
  }
  return startOnPage(canvas, options);
};

/** Hands the canvas to the worker. Resolves to a cleanup function, null if it can't run, or 'unavailable'. */
function startInWorker(canvas: HTMLCanvasElement, { reducedMotion, ignorePause }: WallpaperOptions) {
  return new Promise<(() => void) | null | 'unavailable'>((resolve) => {
    let worker: Worker;
    let offscreen: OffscreenCanvas;
    try {
      worker = new Worker(new URL('./retroSky.worker.ts', import.meta.url), { type: 'module' });
      offscreen = canvas.transferControlToOffscreen();
    } catch {
      resolve('unavailable');
      return;
    }
    const send = (message: ToSkyWorker, transfer: Transferable[] = []) => worker.postMessage(message, transfer);
    const isPaused = () => document.hidden || (!ignorePause && isWallpaperPaused());
    let wasPaused = isPaused();
    const onPauseChange = () => {
      if (isPaused() === wasPaused) return;
      wasPaused = !wasPaused;
      send({ type: 'paused', paused: wasPaused });
    };

    let size = { width: 1, height: 1 };
    let started = false;
    const stopSize = watchSize(canvas, { maxRatio: 1, maxWidth: SKY_MAX_WIDTH }, (width, height) => {
      if (width === size.width && height === size.height) return;
      size = { width, height };
      if (started) send({ type: 'size', width, height });
    });
    document.addEventListener('visibilitychange', onPauseChange);
    const unsubscribe = subscribeWallpaperPaused(onPauseChange);

    let settled = false;
    const cleanup = () => {
      stopSize();
      unsubscribe();
      document.removeEventListener('visibilitychange', onPauseChange);
      send({ type: 'stop' }); // the worker frees its graphics context and closes itself
      window.setTimeout(() => worker.terminate(), 1000); // in case it's stuck
    };
    const finish = (result: (() => void) | null | 'unavailable') => {
      if (settled) return;
      settled = true;
      if (result !== cleanup) cleanup();
      resolve(result);
    };
    worker.onmessage = (event: MessageEvent<FromSkyWorker>) => {
      const { type } = event.data;
      if (type === 'ready') {
        canvas.classList.add('is-ready');
        finish(cleanup);
      } else finish(type === 'unavailable' ? 'unavailable' : null);
    };
    // The worker script failed to load or run before it was ready: fall back to drawing on the page. (After
    // it's ready this does nothing; the still background would show if it ever stopped drawing.)
    worker.onerror = (event) => {
      event.preventDefault();
      finish('unavailable');
    };

    started = true;
    send({ type: 'start', canvas: offscreen, ...size, reducedMotion, paused: wasPaused }, [offscreen]);
  });
}

/** Draws on the page itself: for browsers that can't do WebGL in a worker. */
async function startOnPage(canvas: HTMLCanvasElement, { reducedMotion, ignorePause }: WallpaperOptions) {
  // Ask for the context first, then load the images while the browser sets it up, and only then ask it anything.
  const gl = requestWebGL(canvas);
  if (!gl) return null;
  let images: SkyImages;
  try {
    images = typeof createImageBitmap === 'function' ? await loadSkyBitmaps().catch(loadSkyImageElements) : await loadSkyImageElements();
  } catch {
    releaseWebGL(gl);
    return null;
  }
  if (!canvas.isConnected || gl.isContextLost() || isSoftwareWebGL(gl)) {
    releaseWebGL(gl);
    return null;
  }
  let scene: Awaited<ReturnType<typeof createSkyScene>>;
  try {
    scene = await createSkyScene(gl, images);
  } catch {
    releaseWebGL(gl);
    return null;
  }
  if (!canvas.isConnected) {
    releaseWebGL(gl);
    return null;
  }

  const stopSize = trackSize(canvas, { maxRatio: 1, maxWidth: SKY_MAX_WIDTH }, (w, h) => {
    scene.resize(w, h);
    if (reducedMotion) scene.draw(0);
  });
  const stopLoop = runLoop((elapsed) => scene.draw(elapsed / 1000), reducedMotion, SKY_MAX_FPS, ignorePause);
  canvas.classList.add('is-ready');

  return () => {
    stopLoop();
    stopSize();
    releaseWebGL(gl);
  };
}
