/**
 * The Retro wallpaper's photo analysis: where the land meets the sky in each column, and the clear-sky color of
 * each row. It never changes for a given photo, so it runs ahead of time (`npm run wallpaper-assets`) and the
 * results ship as two small PNGs; the site itself doesn't run this.
 */

/** Width the photo is analysed at. */
const ANALYSIS_WIDTH = 840;

export interface SkyMaps {
  /** R: 1 where there is land. G: the horizon height of that column (0–1). */
  mask: HTMLCanvasElement;
  /** 1px-wide strip: the clear-sky color of each row. */
  sky: HTMLCanvasElement;
}

/** Lets the browser handle input between analysis steps, so a slow phone doesn't freeze. */
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function analyseSkyPhoto(photo: HTMLImageElement): Promise<SkyMaps> {
  // Work on a reduced copy: the masks are blurred anyway, and this is ~4x less work on slow phones.
  const scale = Math.min(1, ANALYSIS_WIDTH / photo.naturalWidth);
  const W = Math.round(photo.naturalWidth * scale);
  const H = Math.round(photo.naturalHeight * scale);
  const RUN = Math.max(3, Math.round(6 * scale)); // sky pixels in a row that count as the horizon
  const SMOOTH = Math.max(4, Math.round(12 * scale)); // rows averaged for the clear-sky color
  const work = document.createElement('canvas');
  work.width = W;
  work.height = H;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No 2D canvas');
  ctx.drawImage(photo, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const at = (x: number, y: number) => (y * W + x) * 4;
  const isBlue = (i: number) => d[i + 2]! > d[i + 1]! + 22 && d[i + 2]! > d[i]! + 55 && d[i + 2]! > 130;
  // Near the horizon, the distant blue mountains have very little red; the hazy sky there has plenty.
  const isMountain = (i: number, y: number) => y > H * 0.56 && d[i]! < 70;
  const isSky = (x: number, y: number) => {
    const i = at(x, y);
    if (isMountain(i, y)) return false;
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return isBlue(i) || (min > 175 && max - min < 60 && b >= g - 5); // blue sky or white cloud
  };

  await yieldToBrowser();
  // Horizon of each column: scanning up from the bottom, the first run of RUN sky pixels.
  const raw = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let y = H - 1;
    while (y > 6) {
      let run = true;
      for (let k = 0; k < RUN; k++) {
        if (!isSky(x, y - k)) {
          run = false;
          break;
        }
      }
      if (run) break;
      y--;
    }
    raw[x] = y + 1;
  }
  const horizon = new Float32Array(W); // median of 7 neighbours smooths out single-column noise
  for (let x = 0; x < W; x++) {
    const near: number[] = [];
    for (let j = -3; j <= 3; j++) near.push(raw[Math.max(0, Math.min(W - 1, x + j))]!);
    near.sort((a, b) => a - b);
    horizon[x] = near[3]!;
  }

  await yieldToBrowser();
  const maskData = ctx.createImageData(W, H);
  const m = maskData.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = at(x, y);
      const h = horizon[x]!;
      // Bits of cloud just below the horizon line count as sky too, so they drift with the rest.
      const land = y >= h && !(y < h + 45 * scale && isSky(x, y)) ? 255 : 0;
      m[o] = land;
      m[o + 1] = (h / H) * 255;
      m[o + 2] = 0;
      m[o + 3] = 255;
    }
  }
  const sharpMask = document.createElement('canvas');
  sharpMask.width = W;
  sharpMask.height = H;
  sharpMask.getContext('2d')!.putImageData(maskData, 0, 0);
  const mask = document.createElement('canvas');
  mask.width = W;
  mask.height = H;
  const maskCtx = mask.getContext('2d')!;
  maskCtx.filter = `blur(${(1.2 * scale).toFixed(2)}px)`; // soft edge; browsers without canvas filters just get a sharp one
  maskCtx.drawImage(sharpMask, 0, 0);

  await yieldToBrowser();
  // Clear-sky color per row: the darkest quarter of that row's blue pixels (sky with nothing in front).
  const rows: ([number, number, number] | null)[] = [];
  for (let y = 0; y < H; y++) {
    const blues: [number, number, number][] = [];
    for (let x = 0; x < W; x++) {
      if (y >= horizon[x]!) continue;
      const i = at(x, y);
      if (isBlue(i) && !isMountain(i, y)) blues.push([d[i]!, d[i + 1]!, d[i + 2]!]);
    }
    if (blues.length < 12) {
      rows.push(null);
      continue;
    }
    blues.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
    const n = Math.max(4, Math.floor(blues.length * 0.25));
    const sum = [0, 0, 0];
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) sum[c]! += blues[k]![c]!;
    rows.push([sum[0]! / n, sum[1]! / n, sum[2]! / n]);
  }
  for (let y = 0; y < H; y++) {
    if (rows[y]) continue;
    let up = y;
    while (up > 0 && !rows[up]) up--;
    rows[y] = rows[up] ?? [40, 110, 230];
  }
  const sky = document.createElement('canvas');
  sky.width = 1;
  sky.height = H;
  const skyCtx = sky.getContext('2d')!;
  const strip = skyCtx.createImageData(1, H);
  for (let y = 0; y < H; y++) {
    const acc = [0, 0, 0];
    for (let w = -SMOOTH; w <= SMOOTH; w++) {
      const row = rows[Math.max(0, Math.min(H - 1, y + w))]!;
      for (let c = 0; c < 3; c++) acc[c]! += row[c]!;
    }
    for (let c = 0; c < 3; c++) strip.data[y * 4 + c] = acc[c]! / (SMOOTH * 2 + 1);
    strip.data[y * 4 + 3] = 255;
  }
  skyCtx.putImageData(strip, 0, 0);

  return { mask, sky };
}
