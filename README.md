# makOS

[![CI](https://github.com/makenna615/makOS/actions/workflows/ci.yml/badge.svg)](https://github.com/makenna615/makOS/actions/workflows/ci.yml)

**My portfolio, built as a desktop OS.** Each project opens as an app in its own window, and you can drag, resize, minimize and maximize them, or use the whole thing from the keyboard. Switch between three themes (Retro, Modern and Future), each with its own animated wallpaper. Built using Claude Code.

**Live:** [mak-os-portfolio.vercel.app](https://mak-os-portfolio.vercel.app) · **Resume:** [PDF](public/resume.pdf) · [plain text](public/resume.txt)

![makOS desktop with the About Me window in front of a project window showing its screenshot gallery](docs/screenshot.jpg)

## Themes

A switch at the top of the screen changes the whole desktop between three looks. The choice is remembered for next time, and on a first visit the switch points itself out once with a short pulse and tooltip.

- **Retro** (the default): the original early-2000s look. The wallpaper photo is softly blurred, and its own clouds drift slowly across the sky, with faint cloud shadows and a breeze in the grass.
- **Modern**: frosted glass, rounded windows and a light, clean layout. Soft pastel blobs drift and merge like a lava lamp; one follows your mouse, and clicking (or tapping) empty space adds another.
- **Future**: dark neon panels and monospace type. Thousands of particles in the logo's colors spell out "makOS"; move the mouse through them to scatter them and they spring back, or tap to send a shockwave through them.

Each theme has its own transition (a CRT squeeze, a white fade, a scanline flash) and its own boot screen (the original loading bar, a frosted-glass logo with a spinner, a terminal log that types itself out), and every app window is restyled to match.

| Retro | Modern | Future |
| --- | --- | --- |
| ![Retro theme: blue XP-style windows and taskbar over a softly blurred photo of green hills and a cloudy blue sky](docs/theme-retro.jpg) | ![Modern theme: a white, rounded About Me window and frosted-glass icons over soft pastel blobs](docs/theme-modern.jpg) | ![Future theme: glowing hexagon icons and a neon taskbar on a starry black background, with "makOS / SOFTWARE ENGINEER" spelled out in colored particles](docs/theme-future.jpg) |

## What's inside

- **A hand-built window manager.** Open, close, focus/z-order, minimize, maximize and restore, drag, and resize from all 8 edges and corners. Drag a window to the left or right edge to snap it to half the screen, or to the top to maximize; dragging it away restores its size. It uses plain pointer events (with pointer capture and one update per animation frame) and no window library.
- **State in one Zustand store** (`src/store/windows.ts`), with pure, unit-tested geometry: cascading new windows, clamping so a title bar can never be lost off-screen, and re-clamping when the browser resizes.
- **Taskbar** with a two-column start menu (in the style of XP's, with Projects and Games submenus), a button for each open window (click to focus, click again to minimize), and a tray with a resume shortcut, live weather and a clock.
- **Project windows** with Overview, Features, Screenshots, Engineering and Links tabs for [Fourth Down](https://github.com/makenna615/fantasy-football-app) and [Memories into Perfumes](https://github.com/makenna615/perfume-app).
- **Live Fargo, ND weather** in the tray and the phone status bar, from [Open-Meteo](https://open-meteo.com/) (no API key), refreshed every 15 minutes.
- **Short, skippable boot screen** that only plays once per browser session.
- **Mobile layout:** below 700px wide (or 500px tall, like a phone in landscape) the desktop becomes a phone-style launcher where apps open as full-screen sheets.
- **Three themes** with animated wallpapers (see above).
- **Search (Ctrl+K / ⌘K).** Finds apps, games, themes, every skill on my resume, and quick actions like downloading the resume or copying my email. There's a search button in the taskbar and a search bar on phones.
- **Desktop you can rearrange.** Drag icons to new spots (remembered for next time), drag on empty space to select several, Ctrl-click to add one, and Ctrl+Arrow moves an icon from the keyboard.
- **Right-click the desktop.** A context menu in each theme's style (XP, macOS, HUD): arrange icons by name or reset them, refresh, change theme, search, open the Terminal or Achievements, and Properties. Right-click an icon to open it or see its Properties. Shift+F10 or the Menu key opens it from the keyboard, and it follows the WAI-ARIA menu pattern.
- **Sticky notes.** New ▸ Sticky note puts a note on the desktop: type on it, drag it by its top strip (or move it with the arrow keys), pick one of four colors, and delete it (with a check if it has text). Up to 12, kept in the browser.
- **Achievements.** 26 goals for exploring the portfolio and playing the games (open both projects, read the resume to the end, win Spider on Four suits…), plus a few secrets that stay hidden until found. Unlocking one shows a pop-up in the theme's style (an XP tray pop-up, a macOS notification, a HUD toast) that opens the Achievements window, with progress, dates, a switch to turn pop-ups off, and Reset. Kept in the browser.
- **Tray tips.** One short tip per visit pops up from the tray, like a desktop OS notification balloon, rotating through things worth trying.
- **Guided tour.** First-time visitors can take a short tour or explore on their own. The tour opens and spotlights About Me, the featured project, my skills and contact details, then points out the extras, with Back, Next and Exit (or Escape) at every step. It can be replayed from the Start menu or search. The first-visit hints wait until it's finished.
- **About makOS.** A System Properties-style window with the version, commit, last-updated date and test counts (filled in automatically on every deploy) and the site's Lighthouse scores.
- **Clock flyout.** Clicking the tray clock opens a calendar with an "Open to work" note, quick links to email me or open my resume, and when the site was last updated.
- **Shut Down.** Beside Restart in the Start menu: a themed "Turn off" confirmation, then the classic "It's now safe to turn off your computer" screen (or its Modern and Future versions), and Start makOS boots back up.
- **Each theme follows its inspiration.** Retro's dialogs and tips follow Windows XP, Modern's follow macOS (sheets, popovers, widget cards, an "About This Mac" layout), and Future uses glowing HUD panels.
- **Games folder.** **Solitaire**: Klondike in the spirit of the classic desktop version, with Draw One or Draw Three, Standard or Vegas scoring, a timer, undo, drag and drop or click-to-move, full keyboard play, the bouncing-cards win celebration, and the classic hidden instant-win trick. **Spider**: the two-deck classic, with One, Two or Four suits, the original rules and scoring (500, −1 per move, +100 per suit), Show a move (M) that cycles through suggestions, dealt rows and completed suits that animate, a fireworks win, and a game in progress that's saved so it can be finished later. Both share the same cards, card backs and Deck… box. Plus two original games: **Bug Sweeper**, a developer-themed mine-sweeping puzzle (find the bugs hidden in a codebase, set breakpoints, `git push` when you win), and **Stackdle**, a daily 5-letter tech-word game where each wrong guess unlocks a clue, some of them taken from my resume. Both work with a keyboard, a mouse or touch, and save progress in the browser. **Statistics** for every game, like the Windows versions: games played, win %, current and best streaks, high scores, fastest wins and fewest moves (per draw mode, difficulty or level), Bug Sweeper's five best times, and a Wordle-style guess distribution for Stackdle that opens after each daily puzzle. Kept in the browser only, with a Reset button.
- **makTunes.** A retro media player with eight original songs (ambient piano, lo-fi, power-pop, an 8-bit tune and more) that are composed in code and synthesized live with the Web Audio API, so there are no audio files and nothing copyrighted. Seven classic-style visualizations (Bars, Ambience, Glow Wave, Star Rings, Spikes, Tunnel and a morphing kaleidoscope called Alchemy), a skin per theme, shuffle, seeking, mute, a full-screen mode, and keyboard shortcuts. It shows up in the browser's and phone's media controls (media keys work too), and if music is playing when the screensaver starts, the visualization becomes the screensaver. Every track was loudness-matched by measurement. It keeps playing while minimized and stops when closed.
- **Terminal app.** A small shell that answers from my resume data (`whoami`, `skills`, `experience`, `projects`, `contact`, `neofetch`), opens apps and switches themes (`open stackdle`, `theme future`), with history, Tab completion and tap-friendly quick commands on phones. Styled to match each theme. There are a few hidden commands too.
- **Screensaver.** After two idle minutes on desktop, the current theme's wallpaper fills the screen with a bouncing makOS badge. Any input wakes it without clicking through, and it's skipped with reduced motion.
- **A hidden easter egg.** I'll leave that one for you to find.
- **Original look:** inspired by early-2000s desktops. Every style and icon is hand-made, the wallpaper was generated with Canva's AI image tool, and there are no third-party OS assets.

## Engineering decisions

- **No window library.** Dragging and resizing use pointer capture, and pointer moves are coalesced into one store update per animation frame, so it stays smooth on slow machines. The geometry (resize math, clamping, cascading) is pure functions with unit tests.
- **Focus management is part of the design.** Opening a window moves keyboard focus into it; closing it sends focus back to whatever opened it (an icon, a menu item, a button). Minimizing sends focus to the window's taskbar button.
- **Accessibility is tested, not assumed.** axe-core runs in CI against both the desktop and mobile layouts, alongside Playwright tests for drag, resize, tabs and focus return.
- **Tests never depend on the network.** Unit tests stub `fetch`, and end-to-end tests serve canned weather responses, so CI can't fail because a third-party API is slow or down. If the weather service is unavailable in production, the tray just shows "Fargo, ND".
- **Fast first paint.** The wallpaper is preloaded so it downloads during the boot screen, phones on high-density screens get the full-size image, and project screenshots load lazily as small thumbnails.
- **Animated wallpapers that stay light.** Retro and Modern are WebGL fragment shaders and Future is a 2D canvas, with no libraries or video files. The wallpaper photo is analysed ahead of time (where the land meets the sky, and the clear-sky color of each row; `npm run wallpaper-assets`) so the Retro shader can lift the real clouds off the sky and move them. Retro draws in a background worker (`OffscreenCanvas`), so starting the graphics card, decoding the photo and drawing frames never hold up the page; browsers without WebGL in workers draw it on the page instead. Wallpapers start once the page has loaded, shaders compile in the background where supported, animation pauses in background tabs, the blurred Retro scene renders at reduced resolution and 30fps, and visitors with `prefers-reduced-motion` get a still frame. Without WebGL, or where WebGL would run in software (no graphics chip), each theme keeps a still CSS background.
- **Themes are CSS, not components.** The chosen theme sets `data-theme` on `<html>`, and everything else is styles scoped to it, so the window manager and apps are the same code in every theme. The saved choice is validated before use.
- **Small first load.** About, Resume, Projects and Contact are in the main download; the games (Solitaire and Spider share one card module), terminal, project windows, the tour, About makOS, the Shut Down screens, the easter egg, makTunes and each theme's wallpaper are separate files fetched on demand (and quietly preloaded once the page is idle, so they still open instantly). If a file can't load, for example after a deploy while the tab was open, the window offers a reload instead of breaking the page.
- **Privacy-friendly analytics.** Visit counts come from Vercel Web Analytics: no cookies, no personal data, served from this site's own domain so the Content Security Policy is unchanged. It only runs on the live site and is skipped when the browser sends Do Not Track or Global Privacy Control.
- **Lighthouse:** 94 Performance and 100 Accessibility, Best Practices and SEO on phones; 96 and 100s on desktop (measured on the live site, also shown in About makOS).
- **Card games stay light.** Card faces are memoized by suit and rank, table clicks and drags are handled once for the whole table, and card backs share one logo image, so a move only redraws the cards that changed.
- **Locked-down hosting.** `vercel.json` sets a strict Content Security Policy (scripts and styles only from this site, network calls only to the weather API, no framing) plus other security headers, and long-term caching for fingerprinted assets.

### Accessibility

- Desktop icons use a roving tabindex (one Tab stop, arrow keys between icons, Enter to open).
- Windows are labelled `dialog`s. Focus moves into a window when it opens and goes back to whatever opened it when it closes.
- <kbd>Esc</kbd> closes the active window, <kbd>Alt</kbd>+<kbd>Arrows</kbd> moves it and <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Arrows</kbd> resizes it.
- The start menu follows the WAI-ARIA menu pattern (arrow keys, with → / ← to open and close its submenus), and project windows use the tabs pattern.
- Every screenshot has a written description, and icon labels stay readable over the wallpaper.
- The theme switch is a radio group (one Tab stop, arrow keys to change theme), and axe runs against every theme in CI.
- Visible focus styles, a skip link, and support for `prefers-reduced-motion`.

### Recruiter-friendly

- The About window opens on load, and first-time visitors are offered a short guided tour of my work (replayable from the Start menu).
- The tray clock's calendar says I'm open to work and available for interviews, with one-click email and resume links.
- A resume (PDF) shortcut is always visible in the taskbar tray, plus a plain-text `resume.txt` (in the start menu) and an `llms.txt` for AI agents.
- Open Graph and meta tags for link previews.

## Tech stack

| | |
| --- | --- |
| App | React 19, TypeScript, Vite |
| State | Zustand |
| Styling | Plain CSS with custom properties (`src/styles/theme.css`), themes scoped by `data-theme` |
| Wallpapers | WebGL shaders and 2D canvas, no libraries |
| Unit tests | Vitest + React Testing Library |
| End-to-end + a11y | Playwright + @axe-core/playwright (desktop and mobile) |
| CI | GitHub Actions: lint, type check, unit tests, build, e2e |
| Hosting | Vercel (static, with security headers in `vercel.json`) |

## Project structure

```text
src/
  apps/         window contents (About, Resume, Contact, Projects, ProjectWindow, Games, BugSweeper, Stackdle,
                Terminal and its commands, MakTunes)
  components/   desktop shell (Window, Desktop, Taskbar, StartMenu, BootScreen, MobileLauncher, Tabs, Icons, Weather,
                ThemeSwitch, Wallpaper, Screensaver, BlueScreen, SearchPalette, TrayBalloon, desktop icon layout)
  data/         app registry, resume and project content, weather codes
  hooks/        useDragResize (pointer drag/resize), useMediaQuery, useWeather
  store/        windows.ts (Zustand store), actions.ts (focus management)
  theme/        theme.ts (current theme and saved choice)
  music/        makTunes: instruments (Web Audio synthesis), the eight songs, the player and the visualizations
  games/        game logic for Solitaire, Spider, Bug Sweeper and Stackdle (pure functions, unit-tested) and the Stackdle word list
  wallpaper/    animated wallpapers (retroSky, liquidBlobs, particleName) and shared WebGL/canvas helpers
  styles/       theme, desktop, window, apps, mobile, themes (Modern and Future chrome), themes-apps (window contents),
                games (games, terminal, screensaver, easter egg)
e2e/            Playwright specs with axe checks
public/         wallpaper, project screenshots, resume (PDF + text), llms.txt, og-image, favicon
docs/           README screenshots (desktop and one per theme)
```

### Adding an app

1. Add an id and metadata to `APPS` in `src/data/apps.ts` (and to `DESKTOP_APPS` to show an icon).
2. Create the component in `src/apps/` and register it in `src/apps/registry.tsx`.
3. For a game, add it to `GAME_APPS` instead so it shows up in the Games folder.

## License

The source code is [MIT](LICENSE). The resume content, icons and project screenshots are © Makenna Peters, and the wallpaper was generated with Canva.
