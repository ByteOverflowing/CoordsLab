#!/usr/bin/env node
/**
 * Copies the installers built by `npm run dist` (dist/) into web/downloads and updates the download
 * section of web/index.html with their real file names and sizes.
 *
 * usage: node tools/publish-downloads.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const TARGET = path.join(ROOT, 'web', 'downloads');
const PAGE = path.join(ROOT, 'web', 'index.html');

const PLATFORMS = {
  linux: (name) => name.endsWith('.AppImage'),
  windows: (name) => name.endsWith('.zip') && name.includes('windows'),
};

const formatSize = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;

fs.mkdirSync(TARGET, { recursive: true });
let html = fs.readFileSync(PAGE, 'utf8');
const available = fs.existsSync(DIST) ? fs.readdirSync(DIST) : [];

for (const [platform, matches] of Object.entries(PLATFORMS)) {
  const file = available.find(matches);
  if (!file) {
    console.log(`${platform}: no installer found in dist/`);
    continue;
  }
  fs.copyFileSync(path.join(DIST, file), path.join(TARGET, file));
  const size = formatSize(fs.statSync(path.join(TARGET, file)).size);
  html = html
    .replace(new RegExp(`(<p class="file" data-file="${platform}">)[^<]*(</p>)`), `$1${file}, ${size}$2`)
    .replace(new RegExp(`href="downloads/[^"]*"( download data-platform="${platform}" data-link="${platform}")`), `href="downloads/${file}"$1`);
  console.log(`${platform}: ${file} (${size})`);
}

fs.writeFileSync(PAGE, html);
