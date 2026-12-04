import { afterEach, describe, expect, it, vi } from 'vitest';
import { getWebGL, isEmptySpace, runLoop, setWallpaperPaused } from './runtime';

describe('isEmptySpace', () => {
  it('is true for the bare desktop or home screen', () => {
    document.body.innerHTML = '<main class="desktop"><div id="bare"></div></main>';
    expect(isEmptySpace(document.querySelector('.desktop'))).toBe(true);
    expect(isEmptySpace(document.getElementById('bare'))).toBe(true);
  });

  it('is false for anything interactive or on top of the wallpaper', () => {
    document.body.innerHTML = `
      <button id="b"><span id="in-button">x</span></button>
      <section role="dialog"><p id="in-window">text</p></section>
      <nav class="taskbar"><span id="in-taskbar"></span></nav>
      <div class="mobile-intro"><p id="in-card"></p></div>`;
    for (const id of ['b', 'in-button', 'in-window', 'in-taskbar', 'in-card']) {
      expect(isEmptySpace(document.getElementById(id))).toBe(false);
    }
    expect(isEmptySpace(null)).toBe(false);
  });
});

describe('runLoop', () => {
  afterEach(() => setWallpaperPaused(false));

  /** Drives requestAnimationFrame by hand. */
  function fakeFrames() {
    let queued: FrameRequestCallback[] = [];
    let now = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (queued.push(cb), queued.length));
    vi.stubGlobal('cancelAnimationFrame', () => {
      queued = [];
    });
    return (count: number) => {
      for (let i = 0; i < count; i++) {
        now += 17;
        const run = queued;
        queued = [];
        run.forEach((cb) => cb(now));
      }
    };
  }

  it('stops drawing while the wallpaper is covered and resumes after', () => {
    const tick = fakeFrames();
    const draw = vi.fn();
    const stop = runLoop(draw, false);
    tick(3);
    expect(draw).toHaveBeenCalledTimes(3);

    setWallpaperPaused(true);
    tick(5);
    expect(draw).toHaveBeenCalledTimes(3);

    setWallpaperPaused(false);
    tick(2);
    expect(draw).toHaveBeenCalledTimes(5);
    stop();
  });

  it('draws a single still frame with reduced motion', () => {
    const tick = fakeFrames();
    const draw = vi.fn();
    runLoop(draw, true);
    tick(5);
    expect(draw).toHaveBeenCalledTimes(1);
  });
});

describe('getWebGL', () => {
  /** A canvas whose WebGL context reports the given renderer names. */
  function canvasWith(renderer: string, unmasked?: string) {
    const loseContext = vi.fn();
    const gl = {
      RENDERER: 1,
      getParameter: (p: number) => (p === 1 ? renderer : unmasked),
      getExtension: (name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext } : name === 'WEBGL_debug_renderer_info' && unmasked ? { UNMASKED_RENDERER_WEBGL: 2 } : null,
    };
    const getContext = vi.fn(() => gl);
    return { canvas: { getContext } as unknown as HTMLCanvasElement, gl, getContext, loseContext };
  }

  it('asks the browser to refuse slow (software) WebGL', () => {
    const { canvas, getContext } = canvasWith('ANGLE (NVIDIA GeForce)');
    getWebGL(canvas);
    expect(getContext).toHaveBeenCalledWith('webgl', expect.objectContaining({ failIfMajorPerformanceCaveat: true }));
  });

  it('uses a graphics chip, but not WebGL drawn in software', () => {
    expect(getWebGL(canvasWith('WebKit WebGL', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)').canvas)).not.toBeNull();
    expect(getWebGL(canvasWith('Apple GPU').canvas)).not.toBeNull();
    for (const name of ['Google SwiftShader', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Microsoft Basic Render Driver']) {
      const { canvas, loseContext } = canvasWith('WebKit WebGL', `ANGLE (Google, Vulkan 1.3.0 (${name}))`);
      expect(getWebGL(canvas)).toBeNull();
      expect(loseContext).toHaveBeenCalled(); // the unused context is freed right away
    }
    expect(getWebGL(canvasWith('llvmpipe').canvas)).toBeNull(); // Firefox names it directly
  });

  it('is null when there is no WebGL at all', () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
    expect(getWebGL(canvas)).toBeNull();
  });
});
