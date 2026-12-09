/**
 * Browser implementation of the `window.api` bridge. On the desktop, preload.js exposes the same functions
 * on top of Electron's main process; here the engine runs in a Web Worker, data lives in IndexedDB and the
 * Lichess calls go straight to the public API (Lichess allows cross-origin requests).
 * Not available in a browser: playing over a local network (it needs a server on this device).
 */

const LICHESS_URL = 'https://lichess.org';
const EXPLORER_URL = 'https://explorer.lichess.ovh';
const TOKEN_KEY = 'lichess-token';
const OAUTH_KEY = 'lichess-oauth';
const EXPLORER_TIMEOUT_MS = 20000;
const SOUND_NAMES = ['move-self', 'move-opponent', 'capture', 'castle', 'move-check', 'promote', 'game-start', 'game-end', 'illegal', 'notify', 'premove', 'tenseconds'];
const SOUND_BASE_URL = 'https://images.chesscomfiles.com/chess-themes/sounds/_MP3_/default/';
const RATING_BUCKETS = new Set(['400', '1000', '1200', '1400', '1600', '1800', '2000', '2200', '2500']);
const SPEEDS = new Set(['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']);
const BROADCAST_ID = /^[A-Za-z0-9]{8}$/;
const NO_LAN = 'Jugar en red local no está disponible en el navegador';

// ---------- events ----------

const listeners = new Map();
const on = (channel, callback) => {
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  listeners.get(channel).add(callback);
};
const emit = (channel, payload) => {
  for (const callback of listeners.get(channel) ?? []) callback(payload);
};

// ---------- storage ----------

let dbPromise = null;
function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('coordslab', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

const memoryStore = new Map(); // used when IndexedDB is blocked (private windows)
async function withStore(mode, work) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = work(db.transaction('kv', mode).objectStore('kv'));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storeGet(key) {
  try {
    return (await withStore('readonly', (store) => store.get(key))) ?? null;
  } catch {
    return memoryStore.get(key) ?? null;
  }
}

async function storeSet(key, value) {
  try {
    await withStore('readwrite', (store) => store.put(value, key));
  } catch {
    memoryStore.set(key, value);
  }
}

// ---------- engine ----------

let worker = null;
const ENGINE_URL = new URL('../engine/stockfish-19-lite-single.js', import.meta.url);

function stopEngine() {
  worker?.terminate();
  worker = null;
}

async function startEngine() {
  // The full network is too large to download in a browser, so both variants use the lite engine.
  stopEngine();
  const current = new Worker(ENGINE_URL);
  worker = current;
  current.onmessage = (event) => {
    for (const line of String(event.data).split('\n')) if (line) emit('engine:line', line);
  };
  current.onerror = () => {
    if (worker !== current) return;
    worker = null;
    emit('engine:exit');
  };
}

// ---------- Lichess ----------

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // The session lasts until the page closes.
  }
}

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`No se pudo cargar ${url}`));
    document.head.append(script);
  });
}

await loadScript(new URL('./lichess.js', import.meta.url));
const { Lichess } = globalThis.CoordsLichess;

/** Custom scheme the Android app registers; Lichess sends the user back to it after the login. */
const NATIVE_REDIRECT = 'app.coordslab://oauth';
const nativePlugins = () => (globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor.Plugins : null);

/**
 * The browser version of the login redirects to Lichess and comes back to this page with a code.
 * Inside the Android app Lichess opens in the system browser instead: Cloudflare's check fails in embedded WebViews.
 */
class WebLichess extends Lichess {
  async login() {
    const bytes = (length) => crypto.getRandomValues(new Uint8Array(length));
    const verifier = base64url(bytes(32));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    const state = base64url(bytes(16));
    const native = nativePlugins();
    const redirectUri = native ? NATIVE_REDIRECT : `${location.origin}${location.pathname}`;
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: 'coordslab',
      redirect_uri: redirectUri,
      scope: 'board:play preference:read',
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state,
    });
    const url = `${this.baseUrl}/oauth?${params}`;
    if (native) return this.loginInSystemBrowser(native, { verifier, state, redirectUri }, url);
    sessionStorage.setItem(OAUTH_KEY, JSON.stringify({ verifier, state, redirectUri }));
    location.assign(url);
    return new Promise(() => {}); // The page is replaced by Lichess; the result is read when it comes back.
  }

  loginInSystemBrowser({ App, Browser }, { verifier, state, redirectUri }, url) {
    return new Promise((resolve, reject) => {
      const listeners = [];
      let returned = false;
      const finish = (action) => {
        for (const listener of listeners) listener?.remove?.();
        action();
      };
      // Depending on how the plugin is exposed, addListener returns a promise or the handle itself.
      const listen = (plugin, name, handler) => Promise.resolve(plugin.addListener(name, handler)).then((listener) => listeners.push(listener));
      listen(App, 'appUrlOpen', async (event) => {
        if (!event.url.startsWith(NATIVE_REDIRECT)) return;
        returned = true;
        const params = new URL(event.url).searchParams;
        await Promise.resolve(Browser.close()).catch(() => undefined);
        const code = params.get('code');
        if (!code || params.get('state') !== state) {
          finish(() => reject(new Error(params.get('error_description') ?? 'Inicio de sesión cancelado')));
          return;
        }
        try {
          const account = await this.exchangeCode({ code, verifier, redirectUri });
          finish(() => resolve(account));
        } catch (error) {
          finish(() => reject(error));
        }
      });
      // Closing the browser tab without finishing the login: give a returning code a moment to arrive first.
      listen(Browser, 'browserFinished', () => {
        setTimeout(() => {
          if (!returned) finish(() => reject(new Error('Inicio de sesión cancelado')));
        }, 1500);
      });
      Promise.resolve(Browser.open({ url })).catch((error) => finish(() => reject(error)));
    });
  }
}

const lichess = new WebLichess({
  fetchImpl: (url, options) => fetch(url, options),
  openExternal: (url) => window.open(url, '_blank', 'noopener'),
  loadToken: readToken,
  saveToken: writeToken,
  emit,
  baseUrl: LICHESS_URL,
  explorerUrl: EXPLORER_URL,
});

/** Finishes a login that just came back from Lichess (the address carries ?code=&state=). */
async function finishLogin() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  if (!code) return;
  let saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(OAUTH_KEY) ?? 'null');
    sessionStorage.removeItem(OAUTH_KEY);
  } catch {
    // No stored login attempt.
  }
  history.replaceState(null, '', location.pathname);
  if (!saved || saved.state !== params.get('state')) return;
  await lichess.exchangeCode({ code, verifier: saved.verifier, redirectUri: saved.redirectUri }).catch(() => undefined);
}
const loginDone = finishLogin();

const wrap = async (work) => {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, error: String(error.message ?? error) };
  }
};

const checkBroadcastId = (id) => {
  if (!BROADCAST_ID.test(String(id))) throw new Error('Identificador de retransmisión no válido');
  return String(id);
};

// ---------- opening explorer with the generator's rate handling (same rules as the desktop main process) ----------

const cleanList = (value, allowed) => String(value ?? '').split(',').filter((item) => allowed.has(item)).join(',');
const mastersCache = new Map();
let mastersQueue = Promise.resolve();
let latestMastersKey = '';

async function fetchMasters(fen, db, options = {}) {
  const token = lichess.token;
  if (!token) return { error: 'Inicia sesión con Lichess en ⚙ Configuración para ver la base de maestros', kind: 'auth' };
  const ratings = cleanList(options.ratings, RATING_BUCKETS) || '1600,1800,2000,2200,2500';
  const speeds = cleanList(options.speeds, SPEEDS) || 'blitz,rapid,classical';
  const filters = db === 'lichess' ? `&ratings=${ratings}&speeds=${speeds}&recentGames=0` : '';
  const url = `${EXPLORER_URL}/${db === 'lichess' ? 'lichess' : 'masters'}?fen=${encodeURIComponent(fen)}&moves=12&topGames=0${filters}`;
  try {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(EXPLORER_TIMEOUT_MS) });
    if (response.status === 429) return { error: 'Lichess limitó las peticiones; reintenta en un minuto', kind: 'rate-limit' };
    if (response.status === 401) return { error: 'Sesión de Lichess no válida (401): vuelve a iniciar sesión en ⚙ Configuración', kind: 'auth' };
    if (!response.ok) return { error: `Error de Lichess (${response.status})`, kind: response.status >= 500 ? 'network' : 'other' };
    const data = await response.json();
    return {
      white: data.white,
      draws: data.draws,
      black: data.black,
      moves: data.moves.map((m) => ({ san: m.san, white: m.white, draws: m.draws, black: m.black, rating: m.averageRating })),
    };
  } catch (error) {
    return { error: 'Sin conexión con Lichess', kind: 'network', detail: String(error?.message ?? error) };
  }
}

function mastersExplore(fen, db, options = {}) {
  const source = db === 'lichess' ? 'lichess' : 'masters';
  const filterKey = source === 'lichess' ? `${options.ratings ?? ''}|${options.speeds ?? ''}` : '';
  const key = `${source}|${filterKey}|${fen.split(' ').slice(0, 4).join(' ')}`;
  if (mastersCache.has(key)) return Promise.resolve(mastersCache.get(key));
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
}

async function puzzlesBatch({ angle = 'mix', nb = 30, difficulty = 'normal' } = {}) {
  const safeAngle = /^[A-Za-z0-9]{1,30}$/.test(angle) ? angle : 'mix';
  const safeDifficulty = ['easiest', 'easier', 'normal', 'harder', 'hardest'].includes(difficulty) ? difficulty : 'normal';
  const count = Math.max(1, Math.min(50, Number(nb) || 30));
  try {
    const response = await fetch(`${LICHESS_URL}/api/puzzle/batch/${safeAngle}?nb=${count}&difficulty=${safeDifficulty}`, { signal: AbortSignal.timeout(15000) });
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
  }
}

// ---------- sounds, bundled repertoires, files ----------

async function soundBytes(name) {
  if (!SOUND_NAMES.includes(name)) return null;
  try {
    const response = await fetch(`${SOUND_BASE_URL}${name}.mp3`);
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length > 500 ? bytes : null;
  } catch {
    return null; // The caller falls back to a media element.
  }
}

async function bundledRepertoires() {
  try {
    const files = await (await fetch(new URL('../repertoires/index.json', import.meta.url))).json();
    const loaded = await Promise.all(files.map((file) => fetch(new URL(`../repertoires/${file}`, import.meta.url)).then((r) => r.json())));
    return loaded.filter((rep) => rep && rep.name && rep.root);
  } catch {
    return [];
  }
}

function openPgnFiles() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pgn,.txt,text/plain';
    input.multiple = true;
    input.addEventListener('change', async () => resolve(await Promise.all([...input.files].map((file) => file.text()))));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

// ---------- the bridge ----------

window.api = {
  startEngine,
  sendEngine: (command) => worker?.postMessage(command),
  onEngineLine: (callback) => on('engine:line', callback),
  onEngineExit: (callback) => on('engine:exit', callback),
  soundBytes,
  loadSounds: async () => Object.fromEntries(SOUND_NAMES.map((name) => [name, `${SOUND_BASE_URL}${name}.mp3`])),
  storeGet,
  storeSet,
  lanAddresses: async () => [],
  lanHubStart: async () => ({ ok: false, error: NO_LAN }),
  lanHubStop: () => undefined,
  lanHubSend: () => undefined,
  lanHubKick: () => undefined,
  lanConnect: async () => ({ ok: false, error: NO_LAN }),
  lanClientSend: () => undefined,
  lanDisconnect: () => undefined,
  onLanHubEvent: () => undefined,
  onLanClientEvent: () => undefined,
  mastersExplore,
  lichessStatus: () =>
    wrap(async () => {
      await loginDone;
      const account = lichess.token ? await lichess.getAccount().catch(() => lichess.account) : null;
      if (account) lichess.startEvents();
      return account;
    }),
  lichessLogin: () => wrap(() => lichess.login()),
  lichessLogout: () => wrap(() => lichess.logout()),
  lichessUserGames: (options) =>
    wrap(async () => {
      const result = await lichess.userGames({ ...options, token: lichess.token });
      if (!result.ok) throw new Error(result.error);
      return result.games;
    }),
  lichessExplorer: (db, fen) => wrap(() => lichess.explorer(db, fen)),
  playersTop: (perf) => wrap(() => lichess.topPlayers(String(perf))),
  playersUser: (id) => wrap(() => lichess.lichessUser(String(id))),
  playersSearch: (query) =>
    wrap(async () => {
      const term = String(query).trim().slice(0, 60);
      if (term.length < 2) return { fide: [], lichess: [], exact: false };
      const [fide, found] = await Promise.all([
        lichess.searchFide(term).catch(() => []),
        lichess.searchLichessUsers(term).catch(() => ({ exact: true, users: [] })),
      ]);
      return { fide, lichess: found.users, exact: found.exact };
    }),
  broadcastTop: (page) => wrap(() => lichess.broadcastTop(page)),
  broadcastSearch: (query) => wrap(() => lichess.broadcastSearch(String(query).slice(0, 80))),
  broadcastTour: (id) => wrap(() => lichess.broadcastTour(checkBroadcastId(id))),
  broadcastRound: (id) => wrap(() => lichess.broadcastRoundInfo(checkBroadcastId(id))),
  broadcastPgn: (id) => wrap(() => lichess.broadcastRoundPgn(checkBroadcastId(id))),
  lichessSeek: (params) => {
    lichess.seek(params);
  },
  lichessCancelSeek: () => lichess.cancelSeek(),
  lichessOpenGame: (id) => {
    lichess.openGame(String(id));
  },
  lichessMove: (id, uci) => lichess.move(String(id), String(uci)),
  lichessResign: (id) => lichess.resign(String(id)),
  lichessAbort: (id) => lichess.abort(String(id)),
  lichessDraw: (id, answer) => lichess.draw(String(id), answer),
  onLichessEvent: (channel, callback) => on(`lichess:${channel}`, callback),
  puzzlesBatch,
  bundledRepertoires,
  openPgnFiles,
};
