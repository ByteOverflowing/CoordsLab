#!/usr/bin/env node
/**
 * Builds the website together with the installable web app (PWA) into one folder, ready to publish.
 *
 *   <out>/            the static download page (web/)
 *   <out>/app/        the app: renderer/ plus the engine, the Lichess client and the bundled repertoires
 *   <out>/node_modules/chess.js/...   kept at the same relative path the renderer imports it from
 *
 * usage: node tools/build-web-app.js [outDir] [--app-only]   (default: _site)
 *   --app-only  the app opens at the root instead of the download page (used by the Android wrapper)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const APP_ONLY = args.includes('--app-only');
const OUT = path.resolve(args.find((arg) => !arg.startsWith('--')) ?? path.join(ROOT, '_site'));
const APP = path.join(OUT, 'app');
const ENGINE_FILES = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'];

const copy = (from, to) => fs.cpSync(path.join(ROOT, from), path.join(OUT, to), { recursive: true });

fs.rmSync(OUT, { recursive: true, force: true });
copy('web', '.');
copy('renderer', 'app');
copy('node_modules/chess.js/dist/esm', 'node_modules/chess.js/dist/esm');
copy('lichess.js', 'app/platform/lichess.js');

fs.mkdirSync(path.join(APP, 'engine'), { recursive: true });
for (const file of ENGINE_FILES) copy(`node_modules/stockfish/bin/${file}`, `app/engine/${file}`);

// The browser cannot list a folder, so the bundled repertoires come with an index.
const repertoires = fs.readdirSync(path.join(ROOT, 'repertoires')).filter((file) => file.endsWith('.json'));
fs.mkdirSync(path.join(APP, 'repertoires'), { recursive: true });
for (const file of repertoires) copy(`repertoires/${file}`, `app/repertoires/${file}`);
fs.writeFileSync(path.join(APP, 'repertoires', 'index.json'), JSON.stringify(repertoires));

// A new cache name per build makes installed copies pick up the release.
const worker = path.join(APP, 'sw.js');
const build = process.env.GITHUB_SHA?.slice(0, 8) ?? Date.now().toString(36);
fs.writeFileSync(worker, fs.readFileSync(worker, 'utf8').replace('__BUILD__', build));

if (APP_ONLY) {
  fs.writeFileSync(path.join(OUT, 'index.html'), '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=app/index.html">');
}

console.log(`Web app built in ${OUT} (build ${build})`);
