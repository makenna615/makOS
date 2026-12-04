// Builds the Retro wallpaper's sky maps from public/wallpaper.jpg:
//   wallpaper-sky-mask.png  where the land meets the sky in each column
//   wallpaper-sky.png       the clear-sky color of each row
// This analysis (src/wallpaper/skyAnalysis.ts) used to run in every visitor's browser; it only depends on the photo,
// so it runs once here instead. Run it again after changing wallpaper.jpg:  npm run wallpaper-assets
// It uses a real browser (Playwright's Chromium) so the results match what the site would have computed.
//
// (The photos stay JPEG on purpose: WebP files were ~38% smaller, but Chrome decodes them on the main thread,
// which cost a phone far more time than the smaller download saved.)
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: true } });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:5199/robots.txt'); // any same-origin page will do
  const files = await page.evaluate(async () => {
    const photo = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not load /wallpaper.jpg'));
      img.src = '/wallpaper.jpg';
    });
    const { analyseSkyPhoto } = await import('/src/wallpaper/skyAnalysis.ts');
    const maps = await analyseSkyPhoto(photo);
    return {
      'wallpaper-sky-mask.png': maps.mask.toDataURL('image/png'),
      'wallpaper-sky.png': maps.sky.toDataURL('image/png'),
    };
  });
  for (const [name, dataUrl] of Object.entries(files)) {
    const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    await writeFile(new URL(`../public/${name}`, import.meta.url), bytes);
    console.log(`public/${name}  ${(bytes.length / 1024).toFixed(1)} KB`);
  }
} finally {
  await browser.close();
  await server.close();
}
