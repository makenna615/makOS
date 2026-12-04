import { GLSL_NOISE, bindFullScreenTriangle, createProgramsInBackground, createTexture } from './runtime';

/**
 * The Retro wallpaper's drawing: the real wallpaper photo, softly blurred, with its own clouds slowly drifting
 * across the sky. It uses no page APIs, so it runs either in a background worker (retroSky.worker.ts) or, where a
 * browser can't do WebGL in a worker, on the page itself (retroSky.ts).
 *
 * Ahead of time, the photo is analysed (skyAnalysis.ts): where the land meets the sky in each column, and the
 * clear-sky color of each row. Each frame then (1) lifts the photo's clouds off the sky, slides them sideways
 * (looping with a cross-fade so there's no seam) and lets cloud shadows drift over the hills, and (2) blurs the
 * result.
 */

/** The photo, and the two maps worked out from it ahead of time (see skyAnalysis.ts). */
const PHOTO_URL = '/wallpaper.jpg';
const MASK_URL = '/wallpaper-sky-mask.png';
const SKY_URL = '/wallpaper-sky.png';
/** How far the clouds drift per second, as a fraction of the photo's width (~4 minutes to cross). */
const DRIFT_SPEED = 0.0035;
/** It's blurred, so it doesn't need full resolution: render at most this wide and let CSS scale it up. */
export const SKY_MAX_WIDTH = 800;
/** The clouds move slowly; 30fps looks the same and halves the GPU work. */
export const SKY_MAX_FPS = 30;

export interface SkyImages {
  photo: TexImageSource;
  /** R: 1 where there is land. G: the horizon height of that column (0–1). */
  mask: TexImageSource;
  /** 1px-wide strip: the clear-sky color of each row. */
  sky: TexImageSource;
  aspect: number;
}

/**
 * Downloads and decodes the three images off the main thread (createImageBitmap). The maps are data, not colors,
 * so they're decoded without any color-profile conversion.
 */
export async function loadSkyBitmaps(): Promise<SkyImages> {
  const bitmap = async (url: string, options?: ImageBitmapOptions) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}`);
    return createImageBitmap(await response.blob(), options);
  };
  const [photo, mask, sky] = await Promise.all([
    bitmap(PHOTO_URL),
    bitmap(MASK_URL, { colorSpaceConversion: 'none' }),
    bitmap(SKY_URL, { colorSpaceConversion: 'none' }),
  ]);
  return { photo, mask, sky, aspect: photo.width / photo.height };
}

/** The same images as <img> elements, for browsers without createImageBitmap (page only, not in a worker). */
export async function loadSkyImageElements(): Promise<SkyImages> {
  const load = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not load ${src}`));
      img.src = src;
    });
  const [photo, mask, sky] = await Promise.all([load(PHOTO_URL), load(MASK_URL), load(SKY_URL)]);
  return { photo, mask, sky, aspect: photo.naturalWidth / photo.naturalHeight };
}

// The images are uploaded top row first (no flip), so texture y runs down the photo, like the screen.
const SCENE_SHADER = `
precision highp float;
uniform vec2 uRes;
uniform float uT, uAspect, uFocusX;
uniform sampler2D uPhoto, uMask, uSky;
${GLSL_NOISE}
vec3 P(vec2 u) { return texture2D(uPhoto, u).rgb; }
vec2 Mk(vec2 u) { return texture2D(uMask, u).rg; }
vec3 K(float y) { return texture2D(uSky, vec2(0.5, y)).rgb; }
// How much of a photo pixel is cloud: its brightness above the clear sky of its row,
// faded out near where the hill cut the cloud off (so no flat-bottomed clouds drift into view).
vec4 cloudAt(vec2 u) {
  vec3 p = P(u), k = K(u.y);
  vec2 m = Mk(u);
  float a = clamp(dot(p - k, vec3(1.0)) / max(dot(vec3(1.0) - k, vec3(1.0)), 0.05) * 1.15, 0.0, 1.0);
  a *= (1.0 - m.r) * smoothstep(0.0, 0.035, m.g - u.y);
  return vec4(p, a);
}
void main() {
  vec2 s = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  // Cover-fit the photo, keeping uFocusX in view when the screen is narrower than the photo.
  float A = uRes.x / uRes.y;
  vec2 puv;
  if (A < uAspect) { float f = A / uAspect; puv = vec2((1.0 - f) * uFocusX + s.x * f, s.y); }
  else { float f = uAspect / A; puv = vec2(s.x, (1.0 - f) * 0.5 + s.y * f); }
  vec3 photo = P(puv);
  float land = Mk(puv).r;
  float t = uT;

  // Drift: slide the photo's real clouds sideways and loop them with a soft cross-fade.
  float period = 0.80, overlap = 0.20;
  vec2 warp = (vec2(fbm3(puv * 3.0 + vec2(t * 0.015, 0.0)), fbm3(puv * 3.0 + vec2(7.1, t * 0.012))) - 0.5) * 0.008;
  float x = mod(puv.x - t * ${DRIFT_SPEED}, period);
  vec4 c = cloudAt(vec2(x, puv.y) + warp);
  if (x < overlap) c = mix(cloudAt(vec2(x + period, puv.y) + warp), c, smoothstep(0.0, 1.0, x / overlap));
  vec3 skyColor = mix(K(puv.y), c.rgb, c.a);

  // Faint cloud shadows drifting over the hills, and a light breeze in the near grass.
  vec2 lp = vec2((puv.x - t * ${DRIFT_SPEED}) * 2.4, puv.y * 5.0);
  float shade = smoothstep(0.55, 0.75, fbm(lp)) * 0.22;
  float wind = sin(puv.x * 9.0 + puv.y * 26.0 - t * 1.1 + fbm3(puv * 5.0 + t * 0.05) * 5.0);
  vec3 ground = photo * (1.0 - shade) * (1.0 + wind * 0.04 * smoothstep(0.62, 0.95, puv.y));

  gl_FragColor = vec4(mix(skyColor, ground, land), 1.0);
}`;

const BLUR_SHADER = `
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform float uScale;
vec3 disc(vec2 uv, float radius) {
  vec3 sum = texture2D(uSrc, uv).rgb;
  for (int k = 0; k < 24; k++) {
    float f = float(k);
    float r = sqrt((f + 0.5) / 24.0) * radius * uScale;
    sum += texture2D(uSrc, uv + vec2(cos(f * 2.39996), sin(f * 2.39996)) * r / uRes).rgb;
  }
  return sum / 25.0;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 soft = mix(disc(uv, 3.5), disc(uv, 7.5), 0.5);
  gl_FragColor = vec4(mix(texture2D(uSrc, uv).rgb, soft, 0.92), 1.0);
}`;

export interface SkyScene {
  /** Call with the canvas's new pixel size (after setting it). */
  resize: (width: number, height: number) => void;
  /** Draws the scene at a time in seconds. */
  draw: (seconds: number) => void;
}

/** Compiles the shaders (in the background where supported) and uploads the images. Rejects if WebGL fails. */
export async function createSkyScene(gl: WebGLRenderingContext, images: SkyImages): Promise<SkyScene> {
  const [scene, blur] = (await createProgramsInBackground(gl, [SCENE_SHADER, BLUR_SHADER])) as [WebGLProgram, WebGLProgram];
  if (gl.isContextLost()) throw new Error('WebGL context lost');

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  createTexture(gl, 0, images.photo);
  // The maps are data, not colors: upload their exact values (an <img> would otherwise be color-converted).
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  createTexture(gl, 1, images.mask);
  createTexture(gl, 2, images.sky);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  gl.useProgram(scene);
  bindFullScreenTriangle(gl, scene);
  gl.uniform1i(gl.getUniformLocation(scene, 'uPhoto'), 0);
  gl.uniform1i(gl.getUniformLocation(scene, 'uMask'), 1);
  gl.uniform1i(gl.getUniformLocation(scene, 'uSky'), 2);
  gl.uniform1f(gl.getUniformLocation(scene, 'uAspect'), images.aspect);
  const sceneRes = gl.getUniformLocation(scene, 'uRes');
  const sceneFocus = gl.getUniformLocation(scene, 'uFocusX');
  const sceneTime = gl.getUniformLocation(scene, 'uT');

  gl.useProgram(blur);
  bindFullScreenTriangle(gl, blur);
  gl.uniform1i(gl.getUniformLocation(blur, 'uSrc'), 3);
  const blurRes = gl.getUniformLocation(blur, 'uRes');
  const blurScale = gl.getUniformLocation(blur, 'uScale');

  // The scene renders into a texture, which the blur pass then draws to the screen.
  let size: [number, number] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const target = createTexture(gl, 3, null, size);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);

  return {
    resize(w, h) {
      size = [w, h];
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.useProgram(scene);
      gl.uniform2f(sceneRes, w, h);
      gl.uniform1f(sceneFocus, w / h < 1 ? 0.75 : 0.5); // portrait phones: keep the big hill in view
      gl.useProgram(blur);
      gl.uniform2f(blurRes, w, h);
      gl.uniform1f(blurScale, w / 1280);
    },
    draw(seconds) {
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, size[0], size[1]);
      gl.useProgram(scene);
      gl.uniform1f(sceneTime, seconds);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.useProgram(blur);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
