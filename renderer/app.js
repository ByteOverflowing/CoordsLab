import './platform/bootstrap.js';
import { Chess } from '../node_modules/chess.js/dist/esm/chess.js';
import { Board } from './core/board.js';
import { Engine, formatScore, scoreToCp, winPercent } from './core/engine.js';
import { loadSounds, play, playMove } from './core/sounds.js';
import { AnalysisMode } from './modes/analysis.js';
import { RepertoireMode } from './modes/repertoire.js';
import { TrainerMode } from './modes/trainer.js';
import { LiveMode } from './modes/live.js';
import { GamesMode } from './modes/games.js';
import { PlayMode } from './modes/play.js';
import { ClassroomMode } from './modes/classroom.js';
import { EndgamesMode } from './modes/endgames/endgames.js';
import { PuzzleMode } from './modes/puzzles/puzzles.js';
import { ProfileMode } from './modes/profile/profile.js';
import { ProfileService } from './modes/profile/service.js';
import { Lan } from './core/lan.js';
import { LichessClient } from './core/lichess.js';
import { openSettings } from './components/settings.js';
import { anonymousAvatar } from './core/util.js';
import { getLanguage, setLanguage, t, translateStatic } from './core/i18n.js';

const els = {
  evalBlack: document.getElementById('evalBlack'),
  evalText: document.getElementById('evalText'),
  engineStatus: document.getElementById('engineStatus'),
  engineVariant: document.getElementById('engineVariant'),
  playerTop: document.getElementById('playerTop'),
  playerBottom: document.getElementById('playerBottom'),
};

/** Shared services handed to every mode. */
const ctx = {
  chess: new Chess(),
  baseChess: null,
  lan: new Lan(),
  lichess: new LichessClient(),
  settings: { name: 'Jugador' },
  lastState: null,
  engine: new Engine(),
  liveAnalysis: true,
  analysisToken: 0,
  analysisTimer: null,
  pushTimer: 0,
  onEngineLines: null,
  onAnalysisComplete: null,
  lastMove: null,
  activeMode: null,
  modes: {},
};

ctx.baseChess = ctx.chess;
ctx.profile = new ProfileService(ctx);

ctx.board = new Board(document.getElementById('board'), {
  getLegalTargets: (square) => ctx.activeMode?.legalTargets?.(square) ?? defaultTargets(square),
  canDrag: (square) => ctx.activeMode?.canDrag?.(square) ?? false,
  needsPromotion: (from, to) => {
    const piece = ctx.activeMode?.pieceAt ? ctx.activeMode.pieceAt(from) : ctx.chess.get(from);
    if (!piece || piece.type !== 'p') return false;
    return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
  },
  onMove: (from, to, promotion) => ctx.activeMode?.onUserMove?.(from, to, promotion),
  onIllegal: () => play('illegal'),
  onShapesChange: (shapes) => ctx.activeMode?.onShapes?.(shapes),
});

function defaultTargets(square) {
  return ctx.chess.moves({ square, verbose: true }).map((move) => move.to);
}

/** Finds the square of the king in check, if any. */
function checkedKingSquare() {
  if (!ctx.chess.inCheck()) return null;
  const turn = ctx.chess.turn();
  for (const row of ctx.chess.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === turn) return cell.square;
    }
  }
  return null;
}

/** Re-renders the board from ctx.chess. */
ctx.render = ({ animate = true, lastMove = ctx.lastMove } = {}) => {
  ctx.lastMove = lastMove;
  ctx.board.clearSelection();
  ctx.board.clearUserShapes();
  ctx.board.setPosition(ctx.chess.board(), { animate });
  ctx.board.setLastMove(lastMove?.from ?? null, lastMove?.to ?? null);
  ctx.board.setCheck(checkedKingSquare());
  ctx.board.setBadge(null);
};

ctx.playMoveSound = (move, isOpponent = false) => {
  playMove(move, {
    isCheck: ctx.chess.inCheck(),
    isOpponent,
    isGameOver: ctx.chess.isGameOver(),
  });
};

const clockEls = { top: document.createElement('span'), bottom: document.createElement('span') };
for (const clock of Object.values(clockEls)) {
  clock.className = 'clock';
  clock.style.display = 'none';
}

ctx.setPlayers = (top, bottom) => {
  const fill = (el, info, clock) => {
    el.innerHTML = '';
    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    if (info.photo) {
      const photo = document.createElement('img');
      photo.src = info.photo;
      photo.alt = '';
      if (info.onPhoto) {
        photo.classList.add('zoomable');
        photo.addEventListener('click', info.onPhoto);
      }
      photo.onerror = () => {
        photo.remove();
        if (info.anonymous) {
          avatar.classList.add('anon');
          avatar.append(anonymousAvatar());
        } else {
          avatar.textContent = info.icon ?? '♟';
        }
      };
      avatar.append(photo);
    } else if (info.anonymous) {
      avatar.classList.add('anon');
      avatar.append(anonymousAvatar());
    } else {
      avatar.textContent = info.icon ?? '♟';
    }
    const name = document.createElement('span');
    name.className = 'name';
    if (info.title) {
      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = info.title;
      name.append(title);
    }
    name.append(document.createTextNode(info.name));
    el.append(avatar, name);
    if (info.rating) {
      const rating = document.createElement('span');
      rating.className = 'rating';
      rating.textContent = `(${info.rating})`;
      el.append(rating);
    }
    if (info.gain) {
      const gain = document.createElement('span');
      gain.className = `elo-gain ${info.gain.tone}`;
      gain.textContent = info.gain.text;
      gain.title = info.gain.title;
      el.append(gain);
    }
    el.append(clock);
  };
  fill(els.playerTop, top, clockEls.top);
  fill(els.playerBottom, bottom, clockEls.bottom);
};

const formatClock = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (total >= 3600) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(seconds)}`;
  }
  if (ms < 10000 && ms > 0) return `${minutes}:${String(seconds).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

/** Shows clocks (ms) in the player bars; pass null to hide. active = 'top' | 'bottom' | null. */
ctx.setClocks = (topMs, bottomMs, active = null) => {
  for (const [key, ms] of [['top', topMs], ['bottom', bottomMs]]) {
    const clock = clockEls[key];
    clock.style.display = ms === null || ms === undefined ? 'none' : '';
    if (ms !== null && ms !== undefined) {
      clock.textContent = formatClock(ms);
      clock.classList.toggle('active', active === key);
      clock.classList.toggle('low', ms < 20000);
    }
  }
};

// ---------- evaluation bar ----------

ctx.setEvalBar = (score) => {
  if (!score) {
    els.evalBlack.style.transform = 'scaleY(0.5)';
    els.evalText.textContent = '';
    return;
  }
  const white = winPercent(scoreToCp(score));
  const flipped = ctx.board.flipped;
  // The bar is oriented like the board: white at the bottom unless flipped.
  // The dark part is a full-height layer scaled from the side that is losing (compositor-only animation).
  els.evalBlack.style.transformOrigin = flipped ? 'bottom' : 'top';
  els.evalBlack.style.transform = `scaleY(${(100 - white) / 100})`;
  const whiteAhead = scoreToCp(score) >= 0;
  els.evalText.textContent = formatScore(score).replace('+', '');
  els.evalText.className = `eval-text ${whiteAhead !== flipped ? 'pos-bottom' : 'pos-top'} ${whiteAhead ? 'on-white' : 'on-black'}`;
};

// ---------- live analysis ----------

ctx.clearPush = () => {
  clearTimeout(ctx.pushTimer);
  ctx.pushTimer = 0;
};

ctx.requestAnalysis = (fen = ctx.chess.fen(), { depth = 18, multipv = 3 } = {}) => {
  clearTimeout(ctx.analysisTimer);
  ctx.clearPush();
  ctx.engine.stop();
  const token = (ctx.analysisToken += 1);
  if (!ctx.liveAnalysis || !ctx.engine.ready) return;

  // A finished position has nothing to search: the engine would answer "(none)" and the bar would keep the old score.
  const probe = new Chess(fen);
  if (probe.isGameOver()) {
    ctx.setEvalBar(probe.isCheckmate() ? { cp: probe.turn() === 'w' ? -10000 : 10000 } : { cp: 0 });
    ctx.onEngineLines?.([], fen);
    return;
  }

  // Engine output arrives many times per second; repainting the panel that often competes with
  // piece dragging, so updates are limited to ~5 per second (the first one goes out at once) and
  // held while a piece is being dragged.
  let latest = null;
  let lastPush = 0;
  const flush = () => {
    ctx.pushTimer = 0;
    if (token !== ctx.analysisToken || !latest) return;
    if (ctx.board.drag?.lifted) {
      ctx.pushTimer = setTimeout(flush, 200);
      return;
    }
    lastPush = performance.now();
    ctx.setEvalBar(latest[0].score);
    ctx.onEngineLines?.(latest, fen);
  };

  ctx.analysisTimer = setTimeout(() => {
    ctx.engine
      .analyze(fen, {
        depth,
        multipv,
        onInfo: (lines) => {
          if (token !== ctx.analysisToken) return;
          latest = lines;
          if (ctx.pushTimer) return;
          const wait = Math.max(0, 200 - (performance.now() - lastPush));
          ctx.pushTimer = setTimeout(flush, wait);
        },
      })
      .then((result) => {
        if (token !== ctx.analysisToken || !result.lines[0]) return;
        ctx.clearPush();
        ctx.setEvalBar(result.lines[0].score);
        ctx.onEngineLines?.(result.lines, fen);
        ctx.onAnalysisComplete?.(fen);
      });
  }, 120);
};

ctx.cancelAnalysis = () => {
  clearTimeout(ctx.analysisTimer);
  ctx.clearPush();
  ctx.analysisToken += 1;
  ctx.engine.stop();
};

/** Converts a UCI move list into SAN starting from `fen`. */
ctx.uciToSan = (fen, uciMoves, limit = 8) => {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of uciMoves.slice(0, limit)) {
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      });
      out.push(move.san);
    } catch {
      break;
    }
  }
  return out;
};

// ---------- network publishing ----------

/** Publishes the current game/board state to every connected spectator. */
ctx.publish = (state) => {
  ctx.lastState = { t: 'state', ...state };
  ctx.lan.hubBroadcast(ctx.lastState, 'spectator');
};

/** Serializable description of a chess.js move for spectators (sounds need these fields). */
ctx.describeMove = (move) =>
  move
    ? { from: move.from, to: move.to, san: move.san, captured: move.captured ?? null, promotion: move.promotion ?? null }
    : null;

ctx.lan.on('hub-client', (id, info) => {
  if (info.role === 'spectator' && ctx.lastState) ctx.lan.hubSend(id, ctx.lastState);
});

// ---------- persistence ----------

ctx.store = {
  async load(key, fallback) {
    return (await window.api.storeGet(key)) ?? fallback;
  },
  save(key, value) {
    return window.api.storeSet(key, value);
  },
};

// ---------- mode switching ----------

const PANEL_TITLES = {
  games: [t('Partidas'), t('Importa y revisa tus PGN')],
  live: [t('En vivo'), t('Partidas de Lichess en directo')],
  analysis: [t('Análisis'), t('Revisión de partidas con Stockfish')],
  repertoire: [t('Repertorio'), t('Construye y consulta tus líneas')],
  train: [t('Entrenar'), t('Practica tu repertorio jugada a jugada')],
  endgames: [t('Finales'), t('Teoría y práctica contra Stockfish')],
  puzzles: [t('Puzzles'), t('Tácticas de Lichess')],
  profile: [t('Perfil'), t('Tus fortalezas en Lichess')],
  play: [t('Jugar'), t('Contra la máquina, en red local o en Lichess')],
  classroom: [t('Aula'), t('Entrenador y alumnos en directo')],
};

// Apply the last used theme immediately to avoid a flash of the default colours.
try {
  const cached = localStorage.getItem('theme');
  if (cached) document.documentElement.dataset.theme = cached;
  const cachedBoard = localStorage.getItem('boardTheme');
  if (cachedBoard && cachedBoard !== 'auto') document.documentElement.dataset.board = cachedBoard;
} catch {
  // Ignore.
}

function applyBoardTheme(theme) {
  // 'auto' (or nothing) lets the colour theme provide its own board.
  if (!theme || theme === 'auto') delete document.documentElement.dataset.board;
  else document.documentElement.dataset.board = theme;
  try {
    localStorage.setItem('boardTheme', theme ?? 'auto');
  } catch {
    // Ignore.
  }
}
ctx.applyBoardTheme = applyBoardTheme;

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme ?? 'londres';
  try {
    localStorage.setItem('theme', document.documentElement.dataset.theme);
    localStorage.setItem('boardTheme', document.documentElement.dataset.board ?? 'auto');
  } catch {
    // Storage may be unavailable; the saved settings still apply a moment later.
  }
}
ctx.applyTheme = applyTheme;

// Phones: the bottom bar shows four sections and "More". Picking a section from the "More" sheet turns that last
// slot into the chosen section: its icon rolls up from below while the previous one leaves upward.
const moreBtn = document.getElementById('moreBtn');
const moreSheet = document.getElementById('moreSheet');
const navIndicator = document.getElementById('navIndicator');
const moreContent = [...moreBtn.children];
let moreShows = 'more';

function setMoreOpen(open) {
  moreSheet.hidden = !open;
  moreBtn.setAttribute('aria-expanded', String(open));
}

function moreFace(name) {
  const content = name === 'more' ? moreContent : [...document.querySelector(`#tabs [data-more][data-tab="${name}"]`).children];
  const face = document.createElement('span');
  face.className = 'face';
  face.append(...content.map((child) => child.cloneNode(true)));
  return face;
}

function rollMore(name) {
  const old = moreBtn.querySelector('.face:not(.leave)');
  const fresh = moreFace(name);
  fresh.classList.add('enter');
  moreBtn.append(fresh);
  fresh.getBoundingClientRect(); // commit the start position before the transition
  fresh.classList.remove('enter');
  old?.classList.add('leave');
  setTimeout(() => old?.remove(), 500);
  moreShows = name;
}

function moveNavIndicator() {
  const target = document.querySelector('#tabs > button.active:not([data-more])');
  if (!target || !target.offsetWidth) return;
  const width = target.offsetWidth * 0.52;
  navIndicator.style.width = `${width}px`;
  navIndicator.style.left = `${target.offsetLeft + (target.offsetWidth - width) / 2}px`;
}

moreBtn.replaceChildren(moreFace('more'));
for (const source of document.querySelectorAll('#tabs [data-more]')) moreSheet.append(source.cloneNode(true));
moreBtn.addEventListener('click', () => setMoreOpen(moreSheet.hidden));
document.addEventListener('pointerdown', (event) => {
  if (!moreSheet.hidden && !moreSheet.contains(event.target) && !moreBtn.contains(event.target)) setMoreOpen(false);
});
window.addEventListener('resize', moveNavIndicator);

function switchTab(name) {
  const [title, subtitle] = PANEL_TITLES[name] ?? [name, ''];
  document.getElementById('panelTitle').textContent = title;
  document.getElementById('panelSub').textContent = subtitle;
  ctx.activeMode?.deactivate?.();
  const secondary = Boolean(document.querySelector(`#tabs [data-more][data-tab="${name}"]`));
  const wanted = secondary ? name : 'more';
  if (wanted !== moreShows) rollMore(wanted);
  for (const button of document.querySelectorAll('#tabs button[data-tab], #moreSheet button')) {
    button.classList.toggle('active', button.dataset.tab === name);
  }
  moreBtn.classList.toggle('active', secondary);
  setMoreOpen(false);
  moveNavIndicator();
  for (const pane of document.querySelectorAll('.tab-pane')) {
    pane.classList.toggle('active', pane.id === `pane-${name}`);
  }
  ctx.activeMode = ctx.modes[name];
  ctx.activeMode.activate();
}
ctx.switchTab = switchTab;

// Phones: lists and trees need the whole screen, so the board can be folded away.
const boardToggle = document.getElementById('boardToggle');
boardToggle.addEventListener('click', () => {
  const hidden = document.getElementById('app').classList.toggle('board-hidden');
  boardToggle.setAttribute('aria-pressed', String(hidden));
});

for (const button of document.querySelectorAll('#tabs button[data-tab], #moreSheet button')) {
  button.addEventListener('click', () => switchTab(button.dataset.tab));
}

window.addEventListener('keydown', (event) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '')) return;
  ctx.activeMode?.onKey?.(event);
});

// ---------- boot ----------

async function boot() {
  translateStatic();
  ctx.modes.games = new GamesMode(ctx, document.getElementById('pane-games'));
  ctx.modes.live = new LiveMode(ctx, document.getElementById('pane-live'));
  ctx.modes.analysis = new AnalysisMode(ctx, document.getElementById('pane-analysis'));
  ctx.modes.repertoire = new RepertoireMode(ctx, document.getElementById('pane-repertoire'));
  ctx.modes.train = new TrainerMode(ctx, document.getElementById('pane-train'));
  ctx.modes.endgames = new EndgamesMode(ctx, document.getElementById('pane-endgames'));
  ctx.modes.puzzles = new PuzzleMode(ctx, document.getElementById('pane-puzzles'));
  ctx.modes.profile = new ProfileMode(ctx, document.getElementById('pane-profile'));
  ctx.modes.play = new PlayMode(ctx, document.getElementById('pane-play'));
  ctx.modes.classroom = new ClassroomMode(ctx, document.getElementById('pane-classroom'));
  ctx.settings = await ctx.store.load('settings', { name: 'Jugador' });
  if (ctx.settings.lang && ctx.settings.lang !== getLanguage()) {
    setLanguage(ctx.settings.lang);
    return;
  }
  applyTheme(ctx.settings.theme);
  applyBoardTheme(ctx.settings.boardTheme);

  ctx.engine.onLost = () => {
    els.engineStatus.textContent = t('Motor: se detuvo, reiniciando…');
  };
  ctx.engine.onRestart = () => {
    els.engineStatus.textContent = t('Motor: reiniciado');
    ctx.activeMode?.onEngineReady?.();
  };

  const startEngine = async (variant) => {
    els.engineStatus.textContent = t('Motor: iniciando…');
    await ctx.engine.start(variant);
    els.engineStatus.textContent = t('Motor: Stockfish 19 {variant} listo', { variant: variant === 'full' ? 'Full' : 'Lite' });
    ctx.activeMode?.onEngineReady?.();
  };
  els.engineVariant.addEventListener('change', () => startEngine(els.engineVariant.value));

  document.getElementById('settingsBtn').addEventListener('click', () => openSettings(ctx));
  const renderUser = () => {
    const nameEl = document.getElementById('userName');
    const account = ctx.lichess.account;
    nameEl.replaceChildren();
    if (account) {
      if (account.title) {
        const title = document.createElement('span');
        title.className = 'utitle';
        title.textContent = account.title;
        nameEl.append(title);
      }
      nameEl.append(document.createTextNode(account.username));
      const best = Object.values(account.perfs).map((p) => p.rating);
      if (best.length > 0) {
        const rating = document.createElement('span');
        rating.className = 'urating';
        rating.textContent = String(Math.max(...best));
        nameEl.append(rating);
      }
    } else {
      nameEl.textContent = t('Anónimo');
    }
    document.getElementById('userAvatar').textContent = account ? '♞' : '👤';
  };
  ctx.lichess.on('account', renderUser);
  ctx.lichess.refresh();
  await Promise.all([ctx.modes.games.init(), ctx.modes.repertoire.init()]);
  switchTab('games');
  loadSounds().then(() => play('game-start'));
  await startEngine('lite');
}

if (new URLSearchParams(location.search).has('debug')) window.__ctx = ctx;

boot();
