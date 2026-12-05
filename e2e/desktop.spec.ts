import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator } from '@playwright/test';

/** Windows play a short scale-in animation when they open; measure geometry only once it has finished. */
async function settled(locator: Locator) {
  await locator.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return locator;
}

test.beforeEach(async ({ page }) => {
  // Serve canned weather so tests never depend on the real Open-Meteo service.
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({ json: { current: { temperature_2m: 41.6, weather_code: 2, is_day: 1 } } }),
  );
  // Most tests are about other features, so act as a visitor who has already been offered the guided tour.
  // The tour's own tests remove this.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e:fresh-visitor')) localStorage.setItem('makos:tour-offered', '1');
    // Achievement pop-ups off unless a test turns them on, so they don't cover what's being checked.
    if (!sessionStorage.getItem('e2e:popups') && !localStorage.getItem('makos:achievements')) {
      localStorage.setItem('makos:achievements', JSON.stringify({ popups: false }));
    }
  });
  await page.goto('/');
  await page.keyboard.press('Space'); // skip the boot screen
});

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop-only');

  test('About opens on load and windows can be dragged', async ({ page }) => {
    const about = page.getByRole('dialog', { name: 'About Me' });
    await expect(about).toBeVisible();
    await settled(about);

    const before = await about.boundingBox();
    const bar = about.locator('.titlebar');
    const box = (await bar.boundingBox())!;
    await page.mouse.move(box.x + 120, box.y + 15);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 95, { steps: 6 });
    await page.mouse.up();
    const after = await about.boundingBox();
    expect(Math.round(after!.x - before!.x)).toBe(-100);
    expect(Math.round(after!.y - before!.y)).toBe(80);
  });

  test('windows resize from the corner', async ({ page }) => {
    const about = page.getByRole('dialog', { name: 'About Me' });
    await expect(about).toBeVisible();
    await settled(about);
    const before = (await about.boundingBox())!;
    const handle = (await about.locator('.resize-se').boundingBox())!;
    await page.mouse.move(handle.x + 5, handle.y + 5);
    await page.mouse.down();
    await page.mouse.move(handle.x + 85, handle.y - 55, { steps: 6 });
    await page.mouse.up();
    const after = (await about.boundingBox())!;
    expect(Math.round(after.width - before.width)).toBe(80);
    expect(Math.round(after.height - before.height)).toBe(-60);
  });

  test('double-click opens a project, tabs work, close returns focus', async ({ page }) => {
    const icon = page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Fourth Down' });
    await icon.dblclick();
    const win = page.getByRole('dialog', { name: 'Fourth Down' });
    await expect(win).toBeVisible();
    await win.getByRole('tab', { name: 'Features' }).click();
    await expect(win.getByRole('tabpanel', { name: 'Features' })).toBeVisible();
    await page.getByRole('button', { name: 'Close Fourth Down' }).click();
    await expect(win).toHaveCount(0);
    await expect(icon).toBeFocused();
  });

  test('project windows have a screenshot gallery with working images', async ({ page }) => {
    await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Memories into Perfumes' }).dblclick();
    const win = page.getByRole('dialog', { name: 'Memories into Perfumes' });
    await win.getByRole('tab', { name: 'Screenshots' }).click();
    const panel = win.getByRole('tabpanel', { name: 'Screenshots' });
    const links = panel.getByRole('link');
    await expect(links).toHaveCount(5);
    await expect(links.first()).toHaveAttribute('href', '/projects/perfumes/collection.jpg');
    // Every thumbnail actually loads (no broken images).
    await expect
      .poll(() => panel.locator('img').evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > 0)))
      .toBe(true);
    const results = await new AxeBuilder({ page }).include('#window-perfumes').analyze();
    expect(results.violations).toEqual([]);
  });

  test('shows Fargo weather in the taskbar tray', async ({ page }) => {
    const weather = page.getByRole('navigation', { name: 'Taskbar' }).locator('.weather');
    await expect(weather).toContainText('Fargo, ND');
    await expect(weather).toContainText('42°F');
    await expect(weather).toHaveAttribute('title', /Partly cloudy, 42°F in Fargo, ND/);
  });

  test('a phone turned sideways gets the phone launcher, not the desktop', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.getByRole('list', { name: 'Apps' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Taskbar' })).toHaveCount(0);
  });

  test('has no detectable accessibility violations', async ({ page }) => {
    // Check the widget in its loaded state. Generous timeout: on CI the animated wallpaper is rendered in
    // software alongside other parallel tests, which can slow the first fetch.
    await expect(page.locator('.weather-temp')).toHaveText('42°F', { timeout: 15_000 });
    await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Resume' }).dblclick();
    await page.getByRole('button', { name: 'makOS' }).click();
    // The start menu fades in from opacity 0; checking contrast mid-fade gives false color-contrast failures.
    await settled(page.getByRole('menu', { name: 'makOS start menu' }));
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});

test.describe('themes', () => {
  for (const theme of ['Modern', 'Future'] as const) {
    test(`switches to ${theme}, remembers it, and has no accessibility violations`, async ({ page, isMobile }) => {
      await page.getByRole('radio', { name: theme }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());
      await expect(page.getByRole('radio', { name: theme })).toBeChecked();
      await expect(page.locator('.theme-warp')).toHaveCount(0); // transition finished

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.toLowerCase());

      if (!isMobile) {
        // Everything still works in the new skin: open an app from the desktop and the start menu.
        await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Resume' }).dblclick();
        await expect(page.getByRole('dialog', { name: /Resume/ })).toBeVisible();
        await page.getByRole('button', { name: 'makOS' }).click();
        await settled(page.getByRole('menu', { name: 'makOS start menu' }));
      }
      // The animated wallpaper has either started or (on a machine without a graphics chip) stood down.
      await expect(page.locator('.wallpaper:not(.is-ready)')).toHaveCount(0, { timeout: 15_000 });
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test('without a graphics chip, Retro keeps the still photo instead of animating in software', async ({ page }) => {
    const hardware = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
      return !!gl && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    });
    test.skip(hardware, 'this browser has hardware WebGL, so the animation runs');
    await expect(page.locator('.wallpaper')).toHaveCount(0, { timeout: 15_000 });
    const still = await page.locator('.desktop, .mobile').first().evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(still).toContain('wallpaper');
    expect(still).toContain('.jpg');
  });

  test('arrow keys move the theme switch', async ({ page }) => {
    await page.getByRole('radio', { name: 'Retro' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Modern' })).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'modern');
  });
});

test.describe('games', () => {
  test('Games folder opens Bug Sweeper and Stackdle, with no accessibility violations', async ({ page, isMobile }) => {
    // Two games and two scans: CI machines draw the animated wallpaper in software, so allow extra time.
    test.slow();
    // On desktop, scan just the game's window (the whole desktop is scanned by the accessibility tests above).
    const scan = () => (isMobile ? new AxeBuilder({ page }) : new AxeBuilder({ page }).include('.window.is-focused')).analyze();
    if (isMobile) await page.getByRole('button', { name: 'Games', exact: true }).click();
    else await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Games', exact: true }).dblclick();

    await page.getByRole('button', { name: /Bug Sweeper/ }).click();
    const cells = page.getByRole('group', { name: /Codebase/ }).getByRole('button');
    await expect(cells).toHaveCount(81);
    await cells.nth(40).click();
    await expect(page.getByText(/FATAL/)).toHaveCount(0); // the first click is always safe
    expect((await scan()).violations).toEqual([]);

    if (isMobile) await page.getByRole('button', { name: 'Back' }).click();
    else await page.getByRole('button', { name: 'Close Bug Sweeper' }).click(); // it sits on top of the Games folder
    await page.getByRole('button', { name: /Stackdle/ }).click();
    const keys = page.getByRole('group', { name: 'On-screen keyboard' });
    for (const ch of 'ZZZZZ') await keys.getByRole('button', { name: ch, exact: true }).click();
    await keys.getByRole('button', { name: 'Enter' }).click();
    await expect(page.getByRole('list', { name: 'Clues' })).toContainText('Category');
    expect((await scan()).violations).toEqual([]);
  });
});

test.describe('terminal', () => {
  test('answers commands and has no accessibility violations', async ({ page, isMobile }) => {
    if (isMobile) await page.getByRole('button', { name: 'Terminal', exact: true }).click();
    else await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Terminal', exact: true }).dblclick();
    await page.getByRole('group', { name: 'Quick commands' }).getByRole('button', { name: 'whoami' }).click();
    await expect(page.getByRole('log', { name: 'Terminal output' })).toContainText('Makenna Peters');
    await page.getByLabel(/Type a command/).fill('theme modern');
    await page.getByLabel(/Type a command/).press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'modern');
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
});

test.describe('desktop features', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop-only');

  test('dragging a window to the left edge snaps it to half the screen', async ({ page }) => {
    const about = page.getByRole('dialog', { name: 'About Me' });
    await settled(about);
    const bar = (await about.locator('.titlebar').boundingBox())!;
    await page.mouse.move(bar.x + 120, bar.y + 15);
    await page.mouse.down();
    await page.mouse.move(300, 300, { steps: 5 });
    await page.mouse.move(1, 300, { steps: 5 });
    await expect(page.locator('.snap-preview.is-left')).toBeVisible();
    await page.mouse.up();
    const box = (await about.boundingBox())!;
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(683);
  });

  test('desktop icons can be dragged to a new spot and box-selected', async ({ page }) => {
    await page.getByRole('button', { name: 'Close About Me' }).click();
    const contact = page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Contact', exact: true });
    const before = (await contact.boundingBox())!;
    await page.mouse.move(before.x + 40, before.y + 30);
    await page.mouse.down();
    await page.mouse.move(before.x + 340, before.y + 30, { steps: 8 });
    await page.mouse.up();
    expect(Math.round((await contact.boundingBox())!.x - before.x)).toBe(294);

    await page.mouse.move(130, 10);
    await page.mouse.down();
    await page.mouse.move(20, 260, { steps: 6 });
    await page.mouse.up();
    expect(await page.locator('.desktop-icon.is-selected').count()).toBeGreaterThanOrEqual(2);
  });

  test('Ctrl+K search opens an app, with no accessibility violations', async ({ page }) => {
    await expect(page.getByRole('dialog', { name: 'About Me' })).toBeVisible(); // desktop is up and listening
    await page.keyboard.press('Control+KeyK');
    await page.getByRole('combobox', { name: /Search apps/ }).fill('term');
    expect((await new AxeBuilder({ page }).include('.search-panel').analyze()).violations).toEqual([]);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Terminal' })).toBeVisible();
  });
});

test.describe('solitaire', () => {
  test('deals, draws and has no accessibility violations', async ({ page, isMobile }) => {
    if (isMobile) await page.getByRole('button', { name: 'Games', exact: true }).click();
    else await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Games', exact: true }).dblclick();
    await page.getByRole('button', { name: /Solitaire/ }).click();
    await page.getByRole('button', { name: /^Deck, 24 cards/ }).click();
    await expect(page.getByRole('button', { name: /^Deck, 23 cards/ })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test('Spider deals a row, shows a move and has no accessibility violations', async ({ page, isMobile }) => {
    if (isMobile) await page.getByRole('button', { name: 'Games', exact: true }).click();
    else await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Games', exact: true }).dblclick();
    await page.getByRole('button', { name: /^Spider/ }).click();
    const spider = page.locator('.app.spider');
    await expect(spider.locator('.spider-tableau .pc')).toHaveCount(54);
    await page.getByRole('button', { name: /^Deal a new row\. 5 deals left/ }).click();
    await expect(spider.locator('.spider-tableau .pc')).toHaveCount(64);
    await expect(page.getByRole('button', { name: /^Deal a new row\. 4 deals left/ })).toBeVisible();
    await spider.locator('.sol-stage').click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('m');
    await expect(spider.getByRole('status')).toHaveText(/Try moving|No moves left/);
    await settled(spider.locator('.spider-tableau .pc').last());
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test('dragging a card shows it under the pointer and drops it on a legal column', async ({ page, isMobile }) => {
    test.skip(isMobile, 'mouse drag');
    await page.getByRole('button', { name: 'Close About Me' }).click();
    await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Games', exact: true }).dblclick();
    await page.getByRole('button', { name: /Solitaire/ }).click();
    const win = page.getByRole('dialog', { name: 'Solitaire' });
    await settled(win);
    // Find a legal tableau-to-tableau move (redeal with F2 until there is one).
    const findMove = () =>
      page.evaluate(() => {
        const red = (s: string) => s === 'hearts' || s === 'diamonds';
        const names: Record<string, number> = { Ace: 1, Jack: 11, Queen: 12, King: 13 };
        const parse = (t: string | null | undefined) => {
          const m = /^(\w+) of (\w+)/.exec(t ?? '');
          return m ? { r: names[m[1]!] ?? Number(m[1]), s: m[2]! } : null;
        };
        const cols = Array.from(document.querySelectorAll('.sol-col'));
        const ups = cols.map((c) => Array.from(c.querySelectorAll('button.pc')));
        for (let f = 0; f < 7; f++)
          for (let k = 0; k < ups[f]!.length; k++) {
            const card = parse(ups[f]![k]!.querySelector('.visually-hidden')?.textContent)!;
            for (let t = 0; t < 7; t++) {
              const top = t === f ? null : parse(ups[t]!.at(-1)?.querySelector('.visually-hidden')?.textContent);
              if (top && red(top.s) !== red(card.s) && card.r === top.r - 1) return { f, k, t };
            }
          }
        return null;
      });
    let found = await findMove();
    for (let i = 0; !found && i < 20; i++) {
      await page.keyboard.press('F2');
      found = await findMove();
    }
    expect(found).not.toBeNull();
    const { f, k, t } = found!;
    const card = (await win.locator('.sol-col').nth(f).locator('button.pc').nth(k).boundingBox())!;
    const dest = (await win.locator('.sol-col').nth(t).boundingBox())!;
    const count = (col: number) => win.locator('.sol-col').nth(col).locator('.pc').count();
    const before = await count(t);
    await page.mouse.move(card.x + card.width / 2, card.y + 10);
    await page.mouse.down();
    await page.mouse.move(card.x + 60, card.y + 140, { steps: 6 });
    const ghost = (await page.locator('.sol-ghost .pc').first().boundingBox())!;
    expect(ghost.x).toBeLessThanOrEqual(card.x + 60);
    expect(ghost.x + ghost.width).toBeGreaterThanOrEqual(card.x + 60);
    expect(ghost.y).toBeLessThanOrEqual(card.y + 140);
    await page.mouse.move(dest.x + dest.width / 2, dest.y + dest.height - 20, { steps: 6 });
    await page.mouse.up();
    expect(await count(t)).toBeGreaterThan(before);
  });
});

test.describe('makTunes', () => {
  test('plays music, keeps playing while minimized, and is accessible', async ({ page, isMobile }) => {
    test.slow(); // live audio synthesis is heavy on small CI machines
    if (isMobile) await page.getByRole('button', { name: 'makTunes', exact: true }).click();
    else await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'makTunes', exact: true }).dblclick();
    const position = page.getByRole('slider', { name: 'Position' });
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect.poll(async () => Number(await position.inputValue()), { timeout: 10_000 }).toBeGreaterThan(0);
    await page.getByRole('combobox', { name: 'Visualization' }).selectOption('bars');
    await page.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Unmute', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    if (!isMobile) {
      const before = Number(await position.inputValue());
      await page.getByRole('button', { name: 'Minimize makTunes' }).click();
      await page.waitForTimeout(2500);
      await page.getByRole('list', { name: 'Open windows' }).getByRole('button', { name: /makTunes/ }).click();
      expect(Number(await position.inputValue())).toBeGreaterThan(before);
      // Closing stops the music; reopening starts fresh.
      await page.getByRole('button', { name: 'Close makTunes' }).click();
      await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'makTunes', exact: true }).dblclick();
      await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
      await expect(position).toHaveValue('0');
    }
  });
});

test.describe('tour, clock and shut down', () => {
  test('a first-time visitor is offered the tour and can step through it', async ({ page, isMobile }) => {
    // Become a brand-new visitor (the shared setup marks everyone as already offered).
    await page.evaluate(() => {
      sessionStorage.setItem('e2e:fresh-visitor', '1');
      localStorage.removeItem('makos:tour-offered');
      localStorage.removeItem('makos:theme-hint-seen');
    });
    await page.reload();
    const offer = page.getByRole('dialog', { name: 'Welcome to makOS' });
    await expect(offer).toBeVisible();
    await settled(page.locator('.tour-backdrop'));
    expect((await new AxeBuilder({ page }).include('.tour-offer').analyze()).violations).toEqual([]);
    await offer.getByRole('button', { name: 'Take the tour' }).click();
    const tip = page.locator('.tour-tip');
    await expect(tip.getByRole('heading')).toHaveText("Hi, I'm Makenna");
    await tip.getByRole('button', { name: 'Next' }).click();
    await expect(tip.getByRole('heading')).toHaveText('Featured project: Memories into Perfumes');
    if (!isMobile) await expect(page.getByRole('dialog', { name: 'Memories into Perfumes', exact: true })).toBeVisible();
    await settled(page.locator('.tour-dim'));
    expect((await new AxeBuilder({ page }).include('.tour-tip').analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    // Not offered again.
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Welcome to makOS' })).toHaveCount(0);
  });

  test('the clock opens a calendar flyout', async ({ page }) => {
    await page.locator('button.clock').click();
    const flyout = page.getByRole('dialog', { name: 'Date and time' });
    await expect(flyout).toBeVisible();
    await settled(flyout);
    await expect(flyout.getByText('Open to work')).toBeVisible();
    expect((await new AxeBuilder({ page }).include('.clock-flyout').analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(flyout).toHaveCount(0);
  });

  test('shut down shows the off screen, and Start makOS boots back up', async ({ page, isMobile }) => {
    if (isMobile) await page.getByRole('button', { name: 'Shut Down' }).click();
    else {
      await page.getByRole('button', { name: 'makOS' }).click();
      await page.getByRole('menuitem', { name: 'Shut Down' }).click();
    }
    await page.getByRole('alertdialog').getByRole('button', { name: 'Turn Off' }).click();
    await expect(page.getByRole('heading', { name: /safe to turn off/ })).toBeVisible();
    await settled(page.locator('.shutdown-screen')); // scan once the fade-in has finished
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByRole('button', { name: 'Start makOS' }).click();
    await page.keyboard.press('Space'); // skip the boot screen
    await expect(page.locator(isMobile ? '.mobile-home' : '.start-button')).toBeVisible();
  });
});

test.describe('desktop right-click menu and sticky notes', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop-only');

  test('right-click opens the desktop menu, which makes a sticky note, with no accessibility violations', async ({ page }) => {
    await page.getByRole('button', { name: 'Close About Me' }).click();
    await page.mouse.click(700, 400, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Desktop menu' });
    await expect(menu).toBeVisible();
    await page.getByRole('menuitem', { name: 'Theme' }).click();
    await settled(menu);
    expect((await new AxeBuilder({ page }).include('.cm-wrap').analyze()).violations).toEqual([]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    await page.mouse.click(600, 300, { button: 'right' });
    await page.getByRole('menuitem', { name: 'New' }).click();
    await page.getByRole('menuitem', { name: 'Sticky note' }).click();
    const note = page.getByRole('region', { name: 'Sticky note 1' });
    await expect(note.getByRole('textbox')).toBeFocused();
    await page.keyboard.type('Hello from a test');
    expect((await new AxeBuilder({ page }).include('.sn').analyze()).violations).toEqual([]);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Sticky note 1' }).getByRole('textbox')).toHaveValue('Hello from a test');
  });
});

test.describe('achievements', () => {
  test('unlocking one shows a pop-up that opens the Achievements window', async ({ page, isMobile }) => {
    await page.evaluate(() => {
      sessionStorage.setItem('e2e:popups', '1');
      localStorage.setItem('makos:achievements', JSON.stringify({ popups: true }));
    });
    await page.reload();
    await page.keyboard.press('Space'); // skip the boot screen
    if (isMobile) await page.getByRole('button', { name: 'Contact', exact: true }).click();
    else await page.getByRole('list', { name: 'Desktop' }).getByRole('button', { name: 'Contact' }).dblclick();
    const popup = page.locator('.ach-toast');
    await expect(popup).toContainText('Hello, World');
    await popup.hover(); // holds it open (it closes itself after a few seconds otherwise)
    await settled(popup);
    expect((await new AxeBuilder({ page }).include('.ach-toast').analyze()).violations).toEqual([]);
    await popup.getByRole('button', { name: /Achievement unlocked/ }).click();
    await expect(page.getByText('1 of 26 unlocked')).toBeVisible();
  });
});

test.describe('mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile-only');

  test('shows the launcher and opens apps as sheets', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Makenna Peters' })).toBeVisible();
    await expect(page.locator('.mobile-status .weather')).toContainText('42°F');
    await page.getByRole('button', { name: 'About Me' }).click();
    await expect(page.getByRole('heading', { name: 'About Me' })).toBeFocused();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('button', { name: 'About Me' })).toBeFocused();

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});
