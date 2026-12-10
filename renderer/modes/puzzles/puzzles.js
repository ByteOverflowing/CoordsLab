import { Chess } from '../../../node_modules/chess.js/dist/esm/chess.js';
import { play } from '../../core/sounds.js';
import { t } from '../../core/i18n.js';
import { el } from '../../core/util.js';

const BATCH_SIZE = 30;
const LOW_QUEUE = 8;
const PENALTY_MS = 10000;
const OPPONENT_DELAY = 420;
const FAIL_DELAY = 900;
const LIVES = 3;

const MODES = {
  classic: { label: 'Clásico', text: 'Sin límite de tiempo. Si fallas puedes reintentar o ver la solución.' },
  race: { label: 'Carrera', text: 'Resuelve cuantos puedas antes de que acabe el tiempo. Cada fallo te quita 10 segundos y pasas al siguiente.' },
  survival: { label: '3 vidas', text: 'Tienes 3 vidas y un tiempo. Pierdes si se acaba el tiempo o gastas las 3 vidas antes.' },
};

const DURATIONS = {
  race: [60, 180, 300],
  survival: [180, 300, 600],
};
const DEFAULT_DURATION = { race: 180, survival: 300 };

/** Every theme Lichess offers for puzzles, grouped like on its own training page. */
const THEME_GROUPS = [
  ['Fases', [['opening', 'Apertura'], ['middlegame', 'Medio juego'], ['endgame', 'Final']]],
  [
    'Motivos',
    [
      ['advancedPawn', 'Peón avanzado'],
      ['attackingF2F7', 'Ataque a f2 o f7'],
      ['attraction', 'Atracción'],
      ['capturingDefender', 'Capturar al defensor'],
      ['clearance', 'Despeje'],
      ['collinearMove', 'Jugada colineal'],
      ['defensiveMove', 'Jugada defensiva'],
      ['deflection', 'Desviación'],
      ['discoveredAttack', 'Ataque descubierto'],
      ['discoveredCheck', 'Jaque descubierto'],
      ['doubleCheck', 'Jaque doble'],
      ['exposedKing', 'Rey expuesto'],
      ['fork', 'Horquilla'],
      ['hangingPiece', 'Pieza colgada'],
      ['interference', 'Interferencia'],
      ['intermezzo', 'Jugada intermedia'],
      ['kingsideAttack', 'Ataque en el flanco de rey'],
      ['pin', 'Clavada'],
      ['queensideAttack', 'Ataque en el flanco de dama'],
      ['quietMove', 'Jugada tranquila'],
      ['sacrifice', 'Sacrificio'],
      ['skewer', 'Ensartada'],
      ['trappedPiece', 'Pieza atrapada'],
      ['xRayAttack', 'Ataque de rayos X'],
      ['zugzwang', 'Zugzwang'],
    ],
  ],
  [
    'Mates',
    [
      ['mate', 'Jaque mate'],
      ['mateIn1', 'Mate en 1'],
      ['mateIn2', 'Mate en 2'],
      ['mateIn3', 'Mate en 3'],
      ['mateIn4', 'Mate en 4'],
      ['mateIn5', 'Mate en 5 o más'],
      ['anastasiaMate', 'Mate de Anastasia'],
      ['arabianMate', 'Mate árabe'],
      ['backRankMate', 'Mate de pasillo'],
      ['balestraMate', 'Mate de Balestra'],
      ['blindSwineMate', 'Mate de los cerdos ciegos'],
      ['bodenMate', 'Mate de Boden'],
      ['cornerMate', 'Mate de esquina'],
      ['doubleBishopMate', 'Mate de los dos alfiles'],
      ['dovetailMate', 'Mate de cola de milano'],
      ['epauletteMate', 'Mate de charreteras'],
      ['hookMate', 'Mate del gancho'],
      ['killBoxMate', 'Mate de la caja mortal'],
      ['morphysMate', 'Mate de Morphy'],
      ['operaMate', 'Mate de la ópera'],
      ['pillsburysMate', 'Mate de Pillsbury'],
      ['smotheredMate', 'Mate ahogado'],
      ['swallowstailMate', 'Mate de cola de golondrina'],
      ['triangleMate', 'Mate del triángulo'],
      ['vukovicMate', 'Mate de Vuković'],
    ],
  ],
  ['Movimientos especiales', [['castling', 'Enroque'], ['enPassant', 'Captura al paso'], ['promotion', 'Promoción'], ['underPromotion', 'Subpromoción']]],
  ['Objetivo', [['advantage', 'Ventaja'], ['crushing', 'Ventaja decisiva'], ['equality', 'Igualdad']]],
  ['Duración', [['oneMove', 'Una jugada'], ['short', 'Corto'], ['long', 'Largo'], ['veryLong', 'Muy largo']]],
  [
    'Finales',
    [
      ['bishopEndgame', 'Final de alfiles'],
      ['knightEndgame', 'Final de caballos'],
      ['pawnEndgame', 'Final de peones'],
      ['queenEndgame', 'Final de damas'],
      ['queenRookEndgame', 'Final de dama y torre'],
      ['rookEndgame', 'Final de torres'],
    ],
  ],
  ['Origen', [['master', 'Partidas de maestros'], ['masterVsMaster', 'Maestro contra maestro'], ['superGM', 'Partidas de súper GM']]],
];

const THEME_LABELS = new Map([['mix', 'Variado'], ...THEME_GROUPS.flatMap(([, themes]) => themes)]);

const DIFFICULTIES = [
  ['easiest', 'Muy fácil'],
  ['easier', 'Fácil'],
  ['normal', 'Normal'],
  ['harder', 'Difícil'],
  ['hardest', 'Muy difícil'],
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const formatTime = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/**
 * "Puzzles" tab with puzzles from Lichess. Puzzles are downloaded in batches when the user starts and
 * more are fetched in the background while the queue runs low; they live in memory only, so closing
 * the app discards them.
 */
export class PuzzleMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.mode = 'classic';
    this.queue = [];
    this.seen = new Set();
    this.fetching = null;
    this.puzzle = null;
    this.idx = 0;
    this.userSide = 'w';
    this.failed = false;
    this.locked = true;
    this.active = false;
    this.run = null; // timed run: { remaining, lives, score, tick, last }
    this.token = 0;
    this.timer = null;
    this.hintStep = 0;
    this.stats = { solved: 0, failed: 0, streak: 0 };
    this.best = { race: 0, survival: 0 };
    this.bestLoaded = false;
    this.build();
  }

  build() {
    this.segs = {};
    const seg = el('div', { className: 'seg' });
    for (const [key, info] of Object.entries(MODES)) {
      this.segs[key] = el('button', { onclick: () => this.setMode(key) }, info.label);
      seg.append(this.segs[key]);
    }
    this.modeText = el('div', { className: 'muted', style: 'font-size:12px' });
    this.angleSelect = el(
      'select',
      { className: 'field', onchange: () => this.resetQueue() },
      el('option', { value: 'mix' }, t('Variado')),
      THEME_GROUPS.map(([group, themes]) =>
        el('optgroup', { label: t(group) }, themes.map(([value, label]) => el('option', { value }, t(label))))
      )
    );
    this.difficultySelect = el(
      'select',
      { className: 'field', onchange: () => this.resetQueue() },
      DIFFICULTIES.map(([value, label]) => el('option', { value, selected: value === 'normal' }, label))
    );
    this.durationSelect = el('select', { className: 'field' });
    this.startBtn = el('button', { className: 'btn primary', onclick: () => this.start() }, 'Empezar');
    this.options = el(
      'div',
      { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      this.modeText,
      this.angleSelect,
      this.difficultySelect,
      this.durationSelect,
      this.startBtn
    );

    this.timerEl = el('div', { className: 'pz-timer' }, '0:00');
    this.livesEl = el('div', { className: 'pz-lives' });
    this.scoreEl = el('div', { className: 'pz-score' }, '0');
    this.hud = el(
      'div',
      { className: 'card pz-hud', style: 'display:none' },
      el('div', {}, this.timerEl, el('div', { className: 'muted' }, 'Tiempo')),
      el('div', {}, this.livesEl, el('div', { className: 'muted' }, 'Vidas')),
      el('div', {}, this.scoreEl, el('div', { className: 'muted' }, 'Resueltos'))
    );

    this.feedback = el('div', { className: 'feedback' }, 'Elige un modo y pulsa «Empezar».');
    this.info = el('div', { className: 'muted' });
    this.hintBtn = el('button', { className: 'btn', onclick: () => this.hint() }, '💡 Pista');
    this.solutionBtn = el('button', { className: 'btn', onclick: () => this.showSolution() }, 'Ver solución');
    this.nextBtn = el('button', { className: 'btn primary', onclick: () => this.next() }, 'Siguiente ▶');
    this.abandonBtn = el('button', { className: 'btn', onclick: () => this.endRun('abandonado') }, 'Abandonar');
    this.actions = el('div', { className: 'row grow', style: 'display:none' }, this.hintBtn, this.solutionBtn, this.nextBtn, this.abandonBtn);

    this.statsEl = el('div', { className: 'card stat-row' });
    this.queueEl = el('div', { className: 'muted', style: 'font-size:12px' });
    this.root.append(
      seg,
      this.options,
      this.hud,
      this.feedback,
      this.info,
      this.actions,
      this.statsEl,
      this.queueEl,
      el('div', { className: 'muted', style: 'font-size:12px' }, 'Los puzzles vienen de Lichess. Se descargan por lotes al empezar y se borran al cerrar el programa.')
    );
    this.setMode('classic');
  }

  // ---------- options ----------

  setMode(mode) {
    if (this.run) return;
    this.mode = mode;
    for (const [key, button] of Object.entries(this.segs)) button.classList.toggle('active', key === mode);
    this.modeText.textContent = MODES[mode].text;
    const timed = mode !== 'classic';
    this.durationSelect.style.display = timed ? '' : 'none';
    if (timed) {
      this.durationSelect.replaceChildren(
        ...DURATIONS[mode].map((seconds) => el('option', { value: seconds, selected: seconds === DEFAULT_DURATION[mode] }, `Tiempo: ${seconds / 60} min`))
      );
    }
    this.startBtn.textContent = timed ? 'Empezar' : 'Empezar puzzles';
    this.renderStats();
  }

  resetQueue() {
    this.queue = [];
    this.renderQueue();
  }

  renderStats() {
    const stat = (value, label) => el('div', {}, el('div', { className: 'big' }, String(value)), el('div', { className: 'muted' }, label));
    if (this.mode === 'classic') {
      this.statsEl.replaceChildren(stat(this.stats.solved, 'Resueltos'), stat(this.stats.failed, 'Fallados'), stat(this.stats.streak, 'Racha'));
    } else {
      this.statsEl.replaceChildren(stat(this.best[this.mode], 'Mejor marca'));
    }
  }

  renderQueue() {
    this.queueEl.textContent = this.fetching
      ? 'Descargando más puzzles…'
      : this.queue.length > 0
        ? `Puzzles listos: ${this.queue.length}`
        : '';
  }

  // ---------- downloading ----------

  /** Fetches a batch (once at a time) and appends the puzzles that have not been seen yet. */
  fetchBatch() {
    if (this.fetching) return this.fetching;
    this.fetchError = null;
    this.fetching = (async () => {
      const result = await window.api.puzzlesBatch({
        angle: this.angleSelect.value,
        difficulty: this.difficultySelect.value,
        nb: BATCH_SIZE,
      });
      if (result.error) {
        this.fetchError = result.error;
        return;
      }
      const fresh = result.puzzles.filter((p) => !this.seen.has(p.id) && !this.queue.some((q) => q.id === p.id));
      if (this.mode !== 'classic') fresh.sort((a, b) => a.rating - b.rating);
      this.queue.push(...fresh);
    })().finally(() => {
      this.fetching = null;
      this.renderQueue();
    });
    this.renderQueue();
    return this.fetching;
  }

  async takePuzzle() {
    if (this.queue.length === 0) await this.fetchBatch();
    const puzzle = this.queue.shift() ?? null;
    if (puzzle) this.seen.add(puzzle.id);
    if (this.queue.length < LOW_QUEUE) this.fetchBatch();
    this.renderQueue();
    return puzzle;
  }

  // ---------- run control ----------

  async start() {
    if (this.run || this.starting) return;
    this.starting = true;
    this.startBtn.disabled = true;
    this.setFeedback('Descargando puzzles de Lichess…');
    if (!this.bestLoaded) {
      this.best = { ...this.best, ...(await this.ctx.store.load('puzzles', {})) };
      this.bestLoaded = true;
    }
    if (this.queue.length < LOW_QUEUE) await this.fetchBatch();
    this.starting = false;
    this.startBtn.disabled = false;
    if (this.queue.length === 0) {
      this.setFeedback(`${this.fetchError ?? 'No se pudieron descargar puzzles'}. Revisa tu conexión e inténtalo de nuevo.`, 'bad');
      return;
    }
    this.stats = { solved: 0, failed: 0, streak: 0 };
    if (this.mode === 'classic') {
      this.run = { classic: true };
      this.options.style.display = 'none';
    } else {
      const seconds = Number(this.durationSelect.value);
      this.run = { remaining: seconds * 1000, lives: LIVES, score: 0, last: performance.now() };
      this.options.style.display = 'none';
      this.hud.style.display = '';
      this.renderHud();
      this.run.tick = setInterval(() => this.tick(), 200);
    }
    this.renderStats();
    this.updateActions();
    await this.nextPuzzle();
  }

  tick() {
    const run = this.run;
    if (!run || run.classic || !this.active) return;
    const now = performance.now();
    run.remaining -= now - run.last;
    run.last = now;
    this.renderHud();
    if (run.remaining <= 0) this.endRun('tiempo');
  }

  renderHud() {
    const run = this.run;
    if (!run || run.classic) return;
    this.timerEl.textContent = formatTime(run.remaining);
    this.timerEl.classList.toggle('low', run.remaining < 10000);
    this.livesEl.textContent = this.mode === 'survival' ? '♥'.repeat(run.lives) + '♡'.repeat(LIVES - run.lives) : '—';
    this.scoreEl.textContent = String(run.score);
  }

  async endRun(reason) {
    const run = this.run;
    if (!run) return;
    this.token += 1;
    clearTimeout(this.timer);
    this.timerKind = null;
    clearInterval(run.tick);
    this.run = null;
    this.loading = false;
    this.locked = true;
    this.hud.style.display = 'none';
    this.options.style.display = '';
    this.updateActions();
    if (run.classic) {
      this.setFeedback(`Sesión terminada: ${this.stats.solved} resueltos, ${this.stats.failed} fallados.`);
      return;
    }
    const record = run.score > this.best[this.mode];
    if (record) {
      this.best[this.mode] = run.score;
      this.ctx.store.save('puzzles', this.best);
    }
    const why = { tiempo: 'Se acabó el tiempo', vidas: 'Gastaste las 3 vidas', abandonado: 'Abandonaste' }[reason];
    play('notify');
    this.setFeedback(`${why}. Resolviste ${run.score} puzzles.${record ? ' ¡Nuevo récord!' : ''}`, record ? 'ok' : '');
    this.renderStats();
  }

  // ---------- one puzzle ----------

  async nextPuzzle() {
    const token = (this.token += 1);
    clearTimeout(this.timer);
    this.timerKind = null;
    this.locked = true;
    this.loading = true;
    this.setFeedback('Cargando puzzle…');
    let puzzle = null;
    // Skip puzzles whose game cannot be loaded.
    for (let attempt = 0; attempt < 5 && !puzzle; attempt += 1) {
      const candidate = await this.takePuzzle();
      if (token !== this.token) return;
      if (!candidate) break;
      const moves = this.parseMoves(candidate.pgn);
      if (moves && moves.length > 0) puzzle = { ...candidate, moves };
    }
    if (!puzzle) {
      this.loading = false;
      this.setFeedback(`${this.fetchError ?? 'No hay más puzzles'}. Pulsa «Siguiente» para reintentar.`, 'bad');
      this.nextBtn.style.display = '';
      return;
    }
    this.puzzle = puzzle;
    this.idx = 0;
    this.failed = false;
    this.hintStep = 0;
    const { chess } = this.ctx;
    chess.reset();
    for (const san of puzzle.moves.slice(0, -1)) chess.move(san);
    // The last move of the game is the opponent's: the user answers it.
    this.userSide = chess.turn() === 'w' ? 'b' : 'w';
    this.ctx.board.setFlipped(this.userSide === 'b');
    this.ctx.render({ animate: false, lastMove: null });
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    this.ctx.setPlayers({ name: 'Puzzle de Lichess', icon: '🧩', rating: puzzle.rating }, { name: 'Tú', icon: '🎓' });
    this.info.textContent = '';
    this.updateActions();
    // Show the opponent's last move first, as Lichess does.
    await sleep(350);
    if (token !== this.token) return;
    const last = chess.move(puzzle.moves[puzzle.moves.length - 1]);
    this.ctx.render({ animate: true, lastMove: last });
    this.ctx.playMoveSound(last, true);
    this.setFeedback(`Juegan ${this.userSide === 'w' ? 'blancas' : 'negras'}: encuentra la mejor jugada.`);
    if (this.run && !this.run.classic) this.run.last = performance.now();
    this.loading = false;
    this.locked = false;
  }

  parseMoves(pgn) {
    try {
      const chess = new Chess();
      chess.loadPgn(pgn);
      return chess.history();
    } catch {
      return null;
    }
  }

  canDrag(square) {
    if (!this.active || this.locked || !this.puzzle) return false;
    const piece = this.ctx.chess.get(square);
    return !!piece && piece.color === this.userSide;
  }

  onUserMove(from, to, promotion) {
    const { chess } = this.ctx;
    const move = chess.move({ from, to, promotion });
    const uci = move.from + move.to + (move.promotion ?? '');
    this.ctx.render({ animate: false, lastMove: move });
    this.ctx.playMoveSound(move, false);
    this.ctx.board.setArrows([]);
    const expected = this.puzzle.solution[this.idx];
    if (uci !== expected && !chess.isCheckmate()) {
      this.wrongMove(move);
      return;
    }
    this.idx += 1;
    this.ctx.board.setMarks({ [move.to]: 'good' });
    if (chess.isCheckmate() || this.idx >= this.puzzle.solution.length) {
      this.solved();
      return;
    }
    this.locked = true;
    this.schedule('reply', OPPONENT_DELAY);
  }

  /** Runs a delayed step; if the tab is left meanwhile the step is remembered and resumed on return. */
  schedule(kind, delay) {
    const token = this.token;
    this.timerKind = kind;
    this.timer = setTimeout(() => {
      this.timerKind = null;
      if (token === this.token) this.runStep(kind);
    }, delay);
  }

  runStep(kind) {
    if (!this.puzzle) return;
    if (kind === 'reply') this.opponentReply();
    else if (kind === 'next') {
      if (this.run) this.nextPuzzle();
    } else if (kind === 'end-lives') this.endRun('vidas');
    else if (kind === 'undo') {
      this.ctx.chess.undo();
      const history = this.ctx.chess.history({ verbose: true });
      this.ctx.render({ animate: true, lastMove: history[history.length - 1] ?? null });
      this.ctx.board.setMarks({});
      this.locked = false;
    }
  }

  opponentReply() {
    const uci = this.puzzle.solution[this.idx];
    const move = this.ctx.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    this.idx += 1;
    this.ctx.render({ animate: true, lastMove: move });
    this.ctx.playMoveSound(move, true);
    this.ctx.board.setMarks({});
    this.setFeedback('Bien. Sigue con la mejor jugada.', 'ok');
    this.locked = false;
  }

  solved() {
    this.locked = true;
    const themes = this.puzzle.themes.map((theme) => (THEME_LABELS.has(theme) ? t(THEME_LABELS.get(theme)) : theme)).join(', ');
    if (this.run?.classic) {
      if (!this.failed) {
        this.stats.solved += 1;
        this.stats.streak += 1;
      }
      this.renderStats();
      play('notify');
      this.setFeedback(this.failed ? '✓ Completado (con fallos).' : '🎉 ¡Resuelto!', 'ok');
      this.info.textContent = `Puzzle ${this.puzzle.id} · dificultad ${this.puzzle.rating} · ${themes}`;
      this.nextBtn.style.display = '';
      return;
    }
    const run = this.run;
    run.score += 1;
    this.renderHud();
    this.setFeedback('✓ Correcto.', 'ok');
    this.schedule('next', 450);
  }

  wrongMove(move) {
    this.locked = true;
    play('illegal');
    this.ctx.board.setMarks({ [move.to]: 'bad' });
    if (this.run?.classic) {
      if (!this.failed) {
        this.failed = true;
        this.stats.failed += 1;
        this.stats.streak = 0;
        this.renderStats();
      }
      this.setFeedback('✗ Esa no es la jugada. Prueba otra o pulsa «Ver solución».', 'bad');
      this.schedule('undo', FAIL_DELAY);
      return;
    }
    const run = this.run;
    if (this.mode === 'race') {
      run.remaining -= PENALTY_MS;
      this.setFeedback('✗ Fallo: pierdes 10 segundos.', 'bad');
    } else {
      run.lives -= 1;
      this.setFeedback(run.lives > 0 ? `✗ Fallo: te quedan ${run.lives} vidas.` : '✗ Fallo: sin vidas.', 'bad');
    }
    this.renderHud();
    this.ctx.chess.undo();
    this.ctx.render({ animate: true, lastMove: null });
    this.showSolutionArrow();
    if (run.remaining <= 0) {
      this.endRun('tiempo');
      return;
    }
    this.schedule(this.mode === 'survival' && run.lives <= 0 ? 'end-lives' : 'next', FAIL_DELAY);
  }

  showSolutionArrow() {
    const uci = this.puzzle?.solution[this.idx];
    if (!uci) return;
    this.ctx.board.setArrows([{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: '#81b64c', opacity: 0.85 }]);
  }

  // ---------- buttons ----------

  hint() {
    if (!this.puzzle || this.locked || !this.run?.classic) return;
    const uci = this.puzzle.solution[this.idx];
    if (this.hintStep === 0) {
      this.hintStep = 1;
      this.setFeedback(`💡 Mueve la pieza de ${uci.slice(0, 2)}. (Pulsa otra vez para ver la jugada.)`);
      return;
    }
    this.showSolutionArrow();
  }

  showSolution() {
    if (!this.puzzle || !this.run?.classic || this.idx >= this.puzzle.solution.length) return;
    if (!this.failed) {
      this.failed = true;
      this.stats.failed += 1;
      this.stats.streak = 0;
      this.renderStats();
    }
    this.showSolutionArrow();
    const rest = this.ctx.uciToSan(this.ctx.chess.fen(), this.puzzle.solution.slice(this.idx), 10);
    this.setFeedback(`Solución: ${rest.join(' ')}`);
    this.nextBtn.style.display = '';
  }

  next() {
    if (!this.run) return;
    this.nextPuzzle();
  }

  updateActions() {
    const running = !!this.run;
    const classic = !!this.run?.classic;
    this.actions.style.display = running ? '' : 'none';
    this.hintBtn.style.display = classic ? '' : 'none';
    this.solutionBtn.style.display = classic ? '' : 'none';
    this.nextBtn.style.display = 'none';
    this.abandonBtn.style.display = running ? '' : 'none';
    this.abandonBtn.textContent = classic ? 'Terminar sesión' : 'Abandonar';
  }

  setFeedback(text, kind = '') {
    this.feedback.className = `feedback ${kind}`;
    this.feedback.textContent = text;
  }

  // ---------- mode interface ----------

  async activate() {
    this.active = true;
    this.ctx.liveAnalysis = false;
    this.ctx.cancelAnalysis();
    this.ctx.setEvalBar(null);
    this.ctx.board.setInteractive(true);
    if (!this.bestLoaded) {
      this.best = { ...this.best, ...(await this.ctx.store.load('puzzles', {})) };
      this.bestLoaded = true;
      this.renderStats();
    }
    const players = () => this.ctx.setPlayers({ name: 'Puzzle de Lichess', icon: '🧩', rating: this.puzzle?.rating }, { name: 'Tú', icon: '🎓' });
    if (!this.puzzle) {
      this.ctx.chess.reset();
      this.ctx.render({ animate: false, lastMove: null });
      this.ctx.board.setArrows([]);
      players();
      return;
    }
    // Back from another tab: the shared board holds another position, so restore ours and carry on.
    const resume = this.resume ?? {};
    this.resume = null;
    if (resume.loading) {
      players();
      this.nextPuzzle();
      return;
    }
    this.ctx.chess.load(this.fenNow);
    this.ctx.board.setFlipped(this.userSide === 'b');
    this.ctx.render({ animate: false, lastMove: null });
    this.ctx.board.setArrows([]);
    players();
    if (this.run && !this.run.classic) this.run.last = performance.now();
    this.locked = !resume.unlocked;
    if (resume.kind) this.runStep(resume.kind);
  }

  deactivate() {
    this.active = false;
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    this.ctx.liveAnalysis = true;
    if (!this.puzzle) return;
    this.fenNow = this.ctx.chess.fen();
    this.resume = { unlocked: !this.locked, kind: this.timerKind, loading: this.loading };
    if (this.run) {
      // Cancel whatever is in flight; activate() resumes it.
      this.token += 1;
      clearTimeout(this.timer);
      this.timerKind = null;
    }
  }
}
