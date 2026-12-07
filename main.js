const { app, BrowserWindow, Menu, ipcMain, dialog, net, safeStorage, shell } = require('electron');
const { spawn } = require('child_process');
const os = require('os');
const fs = require('fs');
const path = require('path');

// Under GNOME's Wayland session Electron runs through XWayland by default, where full screen leaves the
// clickable area at the old window size (clicks on the right of the screen reach the window behind).
// Chromium picks its display backend before any script runs, so switching to native Wayland needs a relaunch.
if (process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland' && !app.commandLine.hasSwitch('ozone-platform')) {
  app.relaunch({ args: [...process.argv.slice(1), '--ozone-platform=wayland'] });
  app.exit(0);
}
const { pathToFileURL } = require('url');
const { Lan } = require('./lan');
const { Lichess } = require('./lichess');

// AppImage and other unprivileged installs cannot use Chromium's setuid sandbox; the app only loads local files.
if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox');

const SOUND_NAMES = [
  'move-self',
  'move-opponent',
  'capture',
  'castle',
  'move-check',
  'promote',
  'game-start',
  'game-end',
  'illegal',
  'notify',
  'premove',
  'tenseconds',
];

const SOUND_BASE_URLS = [
  'https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/',
  'http://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/',
];

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// The app used to be called "herramienta-ajedrez": keep the existing games, settings and Lichess session.
const legacyData = path.join(app.getPath('appData'), 'herramienta-ajedrez');
app.setPath('userData', path.join(app.getPath('appData'), 'CoordsLab'));
try {
  if (!fs.existsSync(app.getPath('userData')) && fs.existsSync(legacyData)) {
    fs.cpSync(legacyData, app.getPath('userData'), { recursive: true });
  }
} catch {
  // Starting with empty data is better than failing to launch.
}

let mainWindow = null;
let engineProcess = null;
let engineVariant = null;
const lan = new Lan((channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
});

function dataPath(name) {
  return path.join(app.getPath('userData'), name);
}

const sendToWindow = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

/** Lichess token is stored encrypted with the OS keychain when available. */
function loadLichessToken() {
  try {
    const raw = fs.readFileSync(dataPath('lichess-token.bin'));
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
  } catch {
    return null;
  }
}

function saveLichessToken(token) {
  const file = dataPath('lichess-token.bin');
  if (!token) {
    fs.rmSync(file, { force: true });
    return;
  }
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(token) : Buffer.from(token);
  fs.writeFileSync(file, data, { mode: 0o600 });
}

let lichess = null;
function getLichess() {
  lichess ??= new Lichess({
    fetchImpl: (url, options) => net.fetch(url, options),
    // With a test server override the "browser" step is simulated by following the redirect.
    openExternal: (url) =>
      process.env.LICHESS_URL ? net.fetch(url, { redirect: 'follow' }).catch(() => undefined) : shell.openExternal(url),
    loadToken: loadLichessToken,
    saveToken: saveLichessToken,
    emit: sendToWindow,
    baseUrl: process.env.LICHESS_URL,
    explorerUrl: process.env.LICHESS_EXPLORER_URL,
  });
  return lichess;
}

const wrap = async (work) => {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, error: String(error.message ?? error) };
  }
};

ipcMain.handle('lichess:status', () =>
  wrap(async () => {
    const li = getLichess();
    const account = li.token ? await li.getAccount().catch(() => li.account) : null;
    if (account) li.startEvents();
    return account;
  })
);
ipcMain.handle('lichess:login', () => wrap(() => getLichess().login()));
ipcMain.handle('lichess:logout', () => wrap(() => getLichess().logout()));
ipcMain.handle('lichess:userGames', (_event, options) =>
  wrap(async () => {
    const li = getLichess();
    const result = await li.userGames({ ...options, token: li.token || loadEnvToken() });
    if (!result.ok) throw new Error(result.error);
    return result.games;
  })
);
ipcMain.handle('players:top', (_event, perf) => wrap(() => getLichess().topPlayers(String(perf))));
ipcMain.handle('players:user', (_event, id) => wrap(() => getLichess().lichessUser(String(id))));
ipcMain.handle('players:search', (_event, query) =>
  wrap(async () => {
    const term = String(query).trim().slice(0, 60);
    if (term.length < 2) return { fide: [], lichess: [], exact: false };
    const li = getLichess();
    const [fide, lichess] = await Promise.all([
      li.searchFide(term).catch(() => []),
      li.searchLichessUsers(term).catch(() => ({ exact: true, users: [] })),
    ]);
    return { fide, lichess: lichess.users, exact: lichess.exact };
  })
);
const BROADCAST_ID = /^[A-Za-z0-9]{8}$/;
const checkBroadcastId = (id) => {
  if (!BROADCAST_ID.test(String(id))) throw new Error('Identificador de retransmisión no válido');
  return String(id);
};
ipcMain.handle('broadcast:top', (_event, page) => wrap(() => getLichess().broadcastTop(page)));
ipcMain.handle('broadcast:search', (_event, query) => wrap(() => getLichess().broadcastSearch(String(query).slice(0, 80))));
ipcMain.handle('broadcast:tour', (_event, id) => wrap(() => getLichess().broadcastTour(checkBroadcastId(id))));
ipcMain.handle('broadcast:round', (_event, id) => wrap(() => getLichess().broadcastRoundInfo(checkBroadcastId(id))));
ipcMain.handle('broadcast:pgn', (_event, id) => wrap(() => getLichess().broadcastRoundPgn(checkBroadcastId(id))));
ipcMain.handle('lichess:explorer', (_event, db, fen) => wrap(() => getLichess().explorer(db, fen)));
ipcMain.on('lichess:seek', (_event, params) => {
  getLichess().seek(params);
});
ipcMain.on('lichess:cancel-seek', () => getLichess().cancelSeek());
ipcMain.on('lichess:open-game', (_event, id) => {
  getLichess().openGame(String(id));
});
ipcMain.handle('lichess:move', (_event, id, uci) => getLichess().move(String(id), String(uci)));
ipcMain.handle('lichess:resign', (_event, id) => getLichess().resign(String(id)));
ipcMain.handle('lichess:abort', (_event, id) => getLichess().abort(String(id)));
ipcMain.handle('lichess:draw', (_event, id, answer) => getLichess().draw(String(id), answer));

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#262421',
    icon: path.join(__dirname, 'renderer', 'img', 'logo-mark.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // The default GTK menu bar changes the window's content area when it hides in full screen, and on some
  // Linux desktops the clickable area stays out of sync with what is drawn (clicks land elsewhere).
  // Without the menu there is nothing to resize, so F11 toggles full screen directly.
  Menu.setApplicationMenu(null);
  mainWindow.removeMenu();
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });
  // After any size-mode change, force the page to re-layout and re-sync its input area.
  for (const name of ['enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) {
    mainWindow.on(name, () => {
      setTimeout(() => {
        if (mainWindow.isDestroyed()) return;
        mainWindow.webContents.invalidate();
      }, 120);
    });
  }
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'), {
    query: process.env.CHESS_DEBUG ? { debug: '1' } : {},
  });
}

function stopEngine() {
  if (engineProcess) {
    engineProcess.kill();
    engineProcess = null;
    engineVariant = null;
  }
}

function startEngine(variant) {
  if (engineProcess && engineVariant === variant) return;
  stopEngine();
  const file = variant === 'full' ? 'stockfish-19-single.js' : 'stockfish-19-lite-single.js';
  // In a packaged build the engine is unpacked next to app.asar so it runs as a plain script.
  const enginePath = path
    .join(path.dirname(require.resolve('stockfish/package.json')), 'bin', file)
    .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
  const child = spawn(process.execPath, [enginePath], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('engine:line', line.trim());
      }
    }
  });
  child.on('exit', () => {
    if (engineProcess === child) {
      // Not stopped on purpose: tell the renderer so it can start a new engine.
      engineProcess = null;
      engineVariant = null;
      sendToWindow('engine:exit', {});
    }
  });
  try {
    // Keep the UI responsive: the engine may use spare CPU but must not compete with rendering.
    os.setPriority(child.pid, 10);
  } catch {
    // Not permitted on this platform; the engine just runs at normal priority.
  }
  engineProcess = child;
  engineVariant = variant;
}

async function downloadSound(name) {
  const dir = dataPath('sounds');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `${name}.mp3`);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) {
    return pathToFileURL(target).href;
  }
  for (const base of SOUND_BASE_URLS) {
    try {
      const response = await net.fetch(`${base}${name}.mp3`, {
        headers: { 'User-Agent': USER_AGENT, Referer: 'https://www.chess.com/' },
      });
      if (!response.ok) continue;
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 500) continue;
      fs.writeFileSync(target, bytes);
      return pathToFileURL(target).href;
    } catch {
      // Try the next mirror.
    }
  }
  return `${SOUND_BASE_URLS[0]}${name}.mp3`;
}

ipcMain.handle('engine:start', (_event, variant) => {
  startEngine(variant === 'full' ? 'full' : 'lite');
});

ipcMain.on('engine:send', (_event, command) => {
  if (engineProcess && typeof command === 'string') {
    engineProcess.stdin.write(`${command}\n`);
  }
});

ipcMain.handle('lan:addresses', () => lan.addresses());

ipcMain.handle('lan:hub-start', async (_event, port) => {
  try {
    return { ok: true, ...(await lan.startHub(Number(port) || 8765)) };
  } catch (error) {
    return { ok: false, error: String(error.message ?? error) };
  }
});

ipcMain.on('lan:hub-stop', () => lan.stopHub());
ipcMain.on('lan:hub-send', (_event, target, msg) => lan.hubSend(target, msg));
ipcMain.on('lan:hub-kick', (_event, id) => lan.kick(id));

ipcMain.handle('lan:connect', async (_event, url) => {
  try {
    await lan.connect(url);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String(error.message ?? error) };
  }
});

ipcMain.on('lan:client-send', (_event, msg) => lan.clientSend(msg));
ipcMain.on('lan:disconnect', () => lan.disconnect());

ipcMain.handle('sounds:bytes', (_event, name) => {
  if (!SOUND_NAMES.includes(name)) return null;
  try {
    return fs.readFileSync(path.join(dataPath('sounds'), `${name}.mp3`));
  } catch {
    return null;
  }
});

ipcMain.handle('sounds:load', async () => {
  const entries = await Promise.all(
    SOUND_NAMES.map(async (name) => [name, await downloadSound(name)])
  );
  return Object.fromEntries(entries);
});

ipcMain.handle('store:get', (_event, key) => {
  try {
    return JSON.parse(fs.readFileSync(dataPath(`${key}.json`), 'utf8'));
  } catch {
    return null;
  }
});

ipcMain.handle('store:set', (_event, key, value) => {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(dataPath(`${key}.json`), JSON.stringify(value));
});

// ---------- Lichess masters database ----------

function loadEnvToken() {
  if (process.env.TOKEN) return process.env.TOKEN;
  try {
    const text = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const match = text.match(/^\s*TOKEN\s*=\s*(.*?)\s*$/m);
    return match ? match[1].replace(/^(['"])(.*)\1$/, '$2') : '';
  } catch {
    return '';
  }
}

const mastersCache = new Map();
let mastersQueue = Promise.resolve();
let latestMastersKey = null;

const EXPLORER_TIMEOUT_MS = 20000;
const RATING_BUCKETS = new Set(['400', '1000', '1200', '1400', '1600', '1800', '2000', '2200', '2500']);
const SPEEDS = new Set(['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']);

/** Keeps only known explorer filter values from a comma separated list. */
const cleanList = (value, allowed) => String(value ?? '').split(',').filter((item) => allowed.has(item)).join(',');

async function fetchMasters(fen, db, options = {}) {
  // Prefer the OAuth session; fall back to a personal token in .env.
  const token = getLichess().token || loadEnvToken();
  if (!token) return { error: 'Inicia sesión con Lichess en ⚙ Configuración para ver la base de maestros', kind: 'auth' };
  const base = `https://explorer.lichess.ovh/${db === 'lichess' ? 'lichess' : 'masters'}`;
  const ratings = cleanList(options.ratings, RATING_BUCKETS) || '1600,1800,2000,2200,2500';
  const speeds = cleanList(options.speeds, SPEEDS) || 'blitz,rapid,classical';
  const filters = db === 'lichess' ? `&ratings=${ratings}&speeds=${speeds}&recentGames=0` : '';
  const url = `${base}?fen=${encodeURIComponent(fen)}&moves=12&topGames=0${filters}`;
  try {
    // Chromium's network stack (net.fetch) connects more reliably than Node's fetch here.
    const response = await net.fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(EXPLORER_TIMEOUT_MS) });
    if (response.status === 429) return { error: 'Lichess limitó las peticiones; reintenta en un minuto', kind: 'rate-limit' };
    if (response.status === 401) return { error: 'Sesión de Lichess no válida (401): vuelve a iniciar sesión en ⚙ Configuración', kind: 'auth' };
    if (!response.ok) return { error: `Error de Lichess (${response.status})`, kind: response.status >= 500 ? 'network' : 'other' };
    const data = await response.json();
    return {
      white: data.white,
      draws: data.draws,
      black: data.black,
      moves: data.moves.map((m) => ({
        san: m.san,
        white: m.white,
        draws: m.draws,
        black: m.black,
        rating: m.averageRating,
      })),
    };
  } catch (error) {
    return { error: 'Sin conexión con Lichess', kind: 'network', detail: String(error?.message ?? error) };
  }
}

ipcMain.handle('masters:explore', (_event, fen, db, options = {}) => {
  const source = db === 'lichess' ? 'lichess' : 'masters';
  const filterKey = source === 'lichess' ? `${options.ratings ?? ''}|${options.speeds ?? ''}` : '';
  const key = `${source}|${filterKey}|${fen.split(' ').slice(0, 4).join(' ')}`;
  if (mastersCache.has(key)) return mastersCache.get(key);
  latestMastersKey = key;
  const job = mastersQueue.then(async () => {
    if (mastersCache.has(key)) return mastersCache.get(key);
    // Newer positions were requested while this one waited in line: skip the stale request.
    if (latestMastersKey !== key) return { error: 'superseded' };
    const result = await fetchMasters(fen, source, options);
    if (!result.error) mastersCache.set(key, result);
    return result;
  });
  mastersQueue = job.then(
    () => new Promise((resolve) => setTimeout(resolve, 150)),
    () => undefined
  );
  return job;
});

/** A batch of Lichess puzzles. Kept in memory by the renderer only, so nothing survives closing the app. */
ipcMain.handle('puzzles:batch', async (_event, { angle = 'mix', nb = 30, difficulty = 'normal' } = {}) => {
  const safeAngle = /^[A-Za-z0-9]{1,30}$/.test(angle) ? angle : 'mix';
  const safeDifficulty = ['easiest', 'easier', 'normal', 'harder', 'hardest'].includes(difficulty) ? difficulty : 'normal';
  const count = Math.max(1, Math.min(50, Number(nb) || 30));
  const base = process.env.LICHESS_URL ?? 'https://lichess.org';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await net.fetch(`${base}/api/puzzle/batch/${safeAngle}?nb=${count}&difficulty=${safeDifficulty}`, {
      signal: controller.signal,
    });
    if (response.status === 429) return { error: 'Lichess limitó las peticiones; espera un minuto' };
    if (!response.ok) return { error: `Error de Lichess (${response.status})` };
    const data = await response.json();
    return {
      puzzles: (data.puzzles ?? []).map((item) => ({
        id: item.puzzle.id,
        rating: item.puzzle.rating,
        themes: item.puzzle.themes,
        solution: item.puzzle.solution,
        pgn: item.game.pgn,
      })),
    };
  } catch {
    return { error: 'Sin conexión con Lichess' };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('bundled:repertoires', () => {
  const dir = path.join(__dirname, 'repertoires');
  try {
    return fs
      .readdirSync(dir)
      .filter((file) => file.endsWith('.json'))
      .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')))
      .filter((rep) => rep && rep.name && rep.root);
  } catch {
    return [];
  }
});

ipcMain.handle('dialog:openPgn', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Importar PGN',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'PGN', extensions: ['pgn', 'txt'] }],
  });
  if (result.canceled) return [];
  return result.filePaths.map((file) => fs.readFileSync(file, 'utf8'));
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  lichess?.stopEvents();
  lan.shutdown();
  stopEngine();
  app.quit();
});
app.on('before-quit', stopEngine);
