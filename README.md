# CoordsLab

Run: `bash run.sh` (or `npm start`). run.sh unpacks Electron into ~/.cache/coordslab because this folder is on a vfat volume where binaries cannot be executed.

Sounds are downloaded from chess.com on first start and cached in the user-data folder; if a download fails a synthesized click is used.

## Project layout

```
main.js, preload.js        Electron main process and the bridge exposed to the renderer
lan.js, lichess.js         LAN hub and Lichess client (main process)
renderer/
  app.js                   Entry point: shared context (ctx), tab switching, boot
  core/                    Reusable building blocks: board, engine (UCI), sounds, util, LAN/Lichess clients
  lib/                     Pure logic without DOM: pgn.js, review.js (classification and accuracy)
  components/              Panels shared by several tabs: explorer, settings
  modes/                   One module (or folder) per tab
    endgames/              Theory + practice (data.js holds the catalogue)
    puzzles/               Lichess puzzles: classic, race and 3 lives
    profile/               Skill radar per time format from rated Lichess games (formats, metrics, service, radar, view)
```

Interface language: Spanish is the source language. `t('Texto en español')` (renderer/core/i18n.js) returns the text itself for Spanish and the entry of `renderer/lang/<code>.js` (en, pt, fr) for the others; missing entries fall back to Spanish. The choice is made in Settings and reloads the window. Covered so far: shell, Settings, Games, Live and Analysis; the other tabs are still Spanish only. To add a language, create `renderer/lang/xx.js` and register it in `i18n.js`.

The Live tab (`renderer/modes/live.js`) follows Lichess broadcasts through public endpoints (no login): tournament list, round PGN polled every 4 s, running clocks from the JSON endpoint, and background move classification with Stockfish.

Every tab is a class with `activate()`/`deactivate()` (and optionally `canDrag`, `onUserMove`, `onKey`) registered in `ctx.modes`.

## Installers and website

- `npm run dist:linux` builds an AppImage and `npm run dist:win` a portable Windows ZIP into `dist/` (electron-builder; configuration in the `build` key of `package.json`). Building on the target system gives the most reliable result; Windows builds made on Linux have no embedded .exe icon.
- `node tools/publish-downloads.js` copies the installers to `web/downloads/` and writes their names and sizes into `web/index.html`.
- `web/` is the static download page (HTML, CSS and a few lines of JS, no build step). Serve it with any static host, or locally with `python3 -m http.server --directory web`.

## Web app (PWA)

The same interface runs in a browser. `renderer/platform/web-api.js` implements the `window.api` bridge that `preload.js` provides on the desktop: Stockfish runs in a Web Worker, data lives in IndexedDB and Lichess is called directly. `renderer/platform/bootstrap.js` (the first import of `app.js`) loads it only when `window.api` is missing. Playing over a local network is not available there.

`node tools/build-web-app.js [outDir]` builds the website and the app (`<out>/app/`) into one folder; the `Deploy website` workflow runs it and publishes the result to GitHub Pages.

## License

CoordsLab is free software under the [GNU General Public License v3.0 or later](LICENSE). It bundles and builds on third-party work that keeps its own license:

| Component | License |
|---|---|
| [Stockfish](https://stockfishchess.org/) (engine) | GPL-3.0 |
| [chessground](https://github.com/lichess-org/chessground) (piece images, cburnett set) | GPL-3.0-or-later |
| [chess.js](https://github.com/jhlywa/chess.js) | BSD-2-Clause |
| [ws](https://github.com/websockets/ws) | MIT |
| Bricolage Grotesque, Lexend and Hanken Grotesk fonts | SIL OFL 1.1 |
