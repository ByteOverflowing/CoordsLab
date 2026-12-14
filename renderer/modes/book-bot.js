import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';
import { play } from '../core/sounds.js';
import { t } from '../core/i18n.js';
import { el } from '../core/util.js';
import { OPENINGS, eloBuckets } from '../lib/openings.js';
import { LEVELS } from './play.js';

// Moves backed by fewer games than this do not count as "the database has moves here".
const MIN_GAMES = 3;
const MIN_BOT_DELAY_MS = 600;
const TOP_CHOICES = [1, 2, 3, 4, 5];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Picks one candidate with a probability proportional to its number of games. */
function pickWeighted(candidates) {
  let roll = Math.random() * candidates.reduce((sum, candidate) => sum + candidate.games, 0);
  for (const candidate of candidates) {
    roll -= candidate.games;
    if (roll <= 0) return candidate;
  }
  return candidates[candidates.length - 1];
}

/**
 * Opening sparring inside the "Entrenar" tab: a game from a chosen position against a bot that answers
 * with one of the most played moves of an opening database (masters or Lichess players) and, once the
 * database has nothing left for the position, carries on as Stockfish at the chosen level.
 */
export class BookBot {
  constructor(ctx) {
    this.ctx = ctx;
    this.model = new Chess();
    this.startFen = this.model.fen();
    this.started = false;
    this.userColor = 'w';
    this.levelIndex = 3;
    this.db = 'masters';
    this.topN = 3;
    this.result = null;
    this.reason = '';
    this.thinking = false;
    this.outOfBook = false;
    this.token = 0;
    this.active = false;
    this.setupOpen = true;
    this.flipOverride = null;
    this.root = this.build();
  }

  get playing() {
    return this.started && this.result === null;
  }

  // ---------- layout ----------

  build() {
    this.positionKind = el(
      'select',
      { className: 'field', onchange: () => this.refreshPositionInputs() },
      el('option', { value: 'start' }, t('Posición inicial')),
      el('option', { value: 'board' }, t('Mover las piezas en el tablero')),
      el('option', { value: 'opening' }, t('Una apertura')),
      el('option', { value: 'custom' }, t('FEN o jugadas')),
      el('option', { value: 'analysis' }, t('La posición del análisis'))
    );
    this.openingSelect = el('select', { className: 'field', style: 'display:none', onchange: () => { this.syncColorToOpening(); this.previewPosition(); } });
    for (const color of ['white', 'black']) {
      const group = el('optgroup', { label: color === 'white' ? t('Con blancas') : t('Con negras') });
      OPENINGS.forEach((opening, index) => {
        if (opening.color === color) group.append(el('option', { value: index }, opening.name));
      });
      this.openingSelect.append(group);
    }
    this.customInput = el('input', {
      className: 'field',
      style: 'display:none',
      placeholder: t('FEN, o jugadas como 1.e4 c5 2.Nf3'),
      oninput: () => this.previewPosition(),
    });
    // Board set-up: both sides are moved by hand on the board until the wanted position is reached.
    this.editBox = el(
      'div',
      { style: 'display:none;flex-direction:column;gap:6px' },
      el('div', { className: 'muted', style: 'font-size:12px' }, t('Mueve las piezas en el tablero (juegas con los dos bandos). La partida empieza desde la posición que dejes.')),
      el(
        'div',
        { className: 'row grow' },
        el('button', { className: 'btn', onclick: () => this.undoSetup() }, t('↶ Deshacer')),
        el('button', { className: 'btn', onclick: () => this.resetSetup() }, t('Reiniciar')),
        el('button', { className: 'btn', onclick: () => this.flipBoard() }, t('⇅ Girar'))
      )
    );

    this.colorSelect = el(
      'select',
      { className: 'field', onchange: () => { this.flipOverride = null; this.render({ animate: false }); } },
      el('option', { value: 'w' }, t('Juego con blancas')),
      el('option', { value: 'b' }, t('Juego con negras')),
      el('option', { value: 'r' }, t('Color aleatorio'))
    );
    this.levelSelect = el(
      'select',
      { className: 'field', onchange: () => (this.levelIndex = Number(this.levelSelect.value)) },
      LEVELS.map((level, index) => el('option', { value: index, selected: index === this.levelIndex }, level.name))
    );
    this.dbSelect = el(
      'select',
      { className: 'field', onchange: () => { this.db = this.dbSelect.value; this.refreshHint(); } },
      el('option', { value: 'masters' }, t('Base de datos: maestros')),
      el('option', { value: 'lichess' }, t('Base de datos: jugadores de Lichess'))
    );
    this.topSelect = el(
      'select',
      { className: 'field', onchange: () => (this.topN = Number(this.topSelect.value)) },
      TOP_CHOICES.map((count) =>
        el('option', { value: count, selected: count === this.topN }, count === 1 ? t('Solo la jugada más frecuente') : t('Una de las {n} jugadas más frecuentes', { n: count }))
      )
    );
    this.hint = el('div', { className: 'muted', style: 'font-size:12px' });
    this.startBtn = el('button', { className: 'btn primary', onclick: () => this.start() }, t('Empezar partida'));

    this.setup = el(
      'div',
      { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      this.positionKind,
      this.openingSelect,
      this.customInput,
      this.editBox,
      this.colorSelect,
      this.levelSelect,
      this.dbSelect,
      this.topSelect,
      this.hint,
      this.startBtn
    );

    this.status = el('div', { className: 'feedback' }, t('Elige la posición y las opciones del bot y pulsa «Empezar partida».'));
    this.source = el('div', { className: 'muted', style: 'font-size:12.5px' });
    this.moveText = el('div', { className: 'move-list-text', style: 'display:none' });
    this.resignBtn = el('button', { className: 'btn', onclick: () => this.resign() }, t('🏳 Rendirse'));
    this.restartBtn = el('button', { className: 'btn', onclick: () => this.start() }, t('↻ Otra vez'));
    this.analyzeBtn = el('button', { className: 'btn', onclick: () => this.analyze() }, t('🔍 Analizar partida'));

    const root = el(
      'div',
      { style: 'display:none;flex-direction:column;gap:14px' },
      this.setup,
      this.status,
      this.source,
      el('div', { className: 'row grow' }, this.resignBtn, this.restartBtn, this.analyzeBtn),
      this.moveText
    );
    this.refreshPositionInputs();
    this.refreshHint();
    this.refreshControls();
    return root;
  }

  refreshPositionInputs() {
    const kind = this.positionKind.value;
    this.openingSelect.style.display = kind === 'opening' ? '' : 'none';
    this.customInput.style.display = kind === 'custom' ? '' : 'none';
    this.editBox.style.display = kind === 'board' ? 'flex' : 'none';
    if (kind === 'opening') this.syncColorToOpening();
    this.previewPosition();
  }

  /** True while the board is the set-up area: the user moves both sides by hand. */
  get editing() {
    return this.active && this.setupOpen && this.positionKind.value === 'board';
  }

  /** Shows the chosen position on the board so the user sees what the game will start from. */
  previewPosition() {
    if (!this.setupOpen || !this.active) return;
    // "Mover las piezas" keeps whatever is on the board (it starts from the position shown before).
    if (this.positionKind.value === 'board') {
      this.render({ animate: false });
      return;
    }
    const chess = this.chosenChess({ silent: true });
    if (!chess) return;
    this.model = chess;
    this.ctx.chess = chess;
    this.render({ animate: false });
    this.refreshControls();
  }

  undoSetup() {
    if (!this.editing || this.model.history().length === 0) return;
    this.model.undo();
    this.render({ animate: false });
    this.refreshControls();
  }

  resetSetup() {
    if (!this.editing) return;
    this.model = new Chess();
    this.ctx.chess = this.model;
    this.render({ animate: false });
    this.refreshControls();
  }

  flipBoard() {
    this.flipOverride = !this.ctx.board.flipped;
    this.render({ animate: false });
  }

  /** The side of the chosen opening is the natural side to practise it with. */
  syncColorToOpening() {
    this.colorSelect.value = OPENINGS[Number(this.openingSelect.value)].color === 'white' ? 'w' : 'b';
  }

  refreshHint() {
    const lichessNote = this.ctx.lichess.loggedIn ? '' : ` ${t('Necesita iniciar sesión con Lichess en ⚙ Configuración.')}`;
    this.hint.textContent =
      (this.db === 'lichess'
        ? t('Usa partidas de jugadores de un nivel parecido al del bot.')
        : t('Usa partidas entre maestros.')) +
      ` ${t('Si en una posición quedan menos de {n} partidas, el bot sigue con el motor.', { n: MIN_GAMES })}` +
      lichessNote;
  }

  refreshControls() {
    this.resignBtn.disabled = !this.playing;
    this.restartBtn.disabled = !this.started;
    this.analyzeBtn.disabled = this.model.history().length === 0;
    const sans = this.model.history();
    this.moveText.style.display = sans.length > 0 ? '' : 'none';
    this.moveText.textContent = sans.map((san, index) => (index % 2 === 0 ? `${index / 2 + 1}. ${san}` : san)).join(' ');
    this.moveText.scrollTop = this.moveText.scrollHeight;
  }

  setStatus(text, kind = '') {
    this.status.className = `feedback ${kind}`;
    this.status.textContent = text;
  }

  // ---------- game lifecycle ----------

  /** The chess position chosen in the setup, or null when it is not valid (a message is shown unless `silent`). */
  chosenChess({ silent = false } = {}) {
    const kind = this.positionKind.value;
    try {
      if (kind === 'board') return this.model;
      if (kind === 'opening') {
        const chess = new Chess();
        for (const san of OPENINGS[Number(this.openingSelect.value)].moves.split(' ')) chess.move(san);
        return chess;
      }
      if (kind === 'analysis') {
        const analysis = this.ctx.modes.analysis;
        return new Chess(analysis.fens[analysis.index]);
      }
      if (kind === 'custom') {
        const text = this.customInput.value.trim();
        if (text.includes('/')) return new Chess(text);
        const chess = new Chess();
        for (const san of text.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean)) chess.move(san);
        return chess;
      }
    } catch {
      if (!silent) this.setStatus(t('La posición o las jugadas no son válidas.'), 'bad');
      return null;
    }
    return new Chess();
  }

  start() {
    const chosen = this.chosenChess();
    if (!chosen) return;
    if (chosen.isGameOver()) {
      this.setStatus(t('Esa posición ya está terminada: elige otra.'), 'bad');
      return;
    }
    const fen = chosen.fen();
    this.token += 1;
    this.ctx.engine.stop();
    this.startFen = fen;
    this.model = new Chess(fen);
    this.ctx.chess = this.model;
    this.started = true;
    this.result = null;
    this.reason = '';
    this.thinking = false;
    this.outOfBook = false;
    const choice = this.colorSelect.value;
    this.userColor = choice === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
    this.source.textContent = '';
    this.setupOpen = false;
    this.flipOverride = null;
    this.setup.style.display = 'none';
    play('game-start');
    this.render({ animate: false });
    this.updateStatus();
    this.refreshControls();
    if (this.model.turn() !== this.userColor) this.botMove();
  }

  /** Back to the setup form (the finished or running game stays on the board until a new one starts). */
  showSetup() {
    this.setupOpen = true;
    this.setup.style.display = 'flex';
  }

  botLabel() {
    return `${t('Bot')} · ${LEVELS[this.levelIndex].name}`;
  }

  render({ animate = false } = {}) {
    if (!this.active) return;
    const { ctx } = this;
    const history = this.model.history({ verbose: true });
    ctx.render({ animate, lastMove: history[history.length - 1] ?? null });
    // Before the game starts the board faces the side chosen to play; "Girar" overrides it.
    const side = this.setupOpen ? (this.colorSelect.value === 'b' ? 'b' : 'w') : this.userColor;
    ctx.board.setFlipped(this.flipOverride ?? side === 'b');
    ctx.board.setArrows([]);
    ctx.setPlayers({ name: this.botLabel(), icon: '🤖' }, { name: ctx.settings.name || 'Jugador', icon: '🎓' });
  }

  updateStatus() {
    if (this.result) {
      const winner = this.result === '1/2-1/2' ? t('Tablas') : this.result === '1-0' ? t('Ganan las blancas') : t('Ganan las negras');
      const mine = this.result === (this.userColor === 'w' ? '1-0' : '0-1');
      this.setStatus(`${winner} (${this.result})${this.reason ? ` — ${this.reason}` : ''}`, this.result === '1/2-1/2' ? '' : mine ? 'ok' : 'bad');
    } else if (this.thinking) {
      this.setStatus(t('El bot está pensando…'));
    } else if (this.model.turn() === this.userColor) {
      this.setStatus(this.model.inCheck() ? t('Tu turno — estás en jaque.') : t('Tu turno.'), 'ok');
    }
  }

  setResult(result, reason) {
    if (this.result) return;
    this.result = result;
    this.reason = reason;
    this.thinking = false;
    this.token += 1;
    this.ctx.engine.configure({});
    if (this.active) play('game-end');
    this.showSetup();
    this.updateStatus();
    this.refreshControls();
  }

  checkEnd() {
    if (this.result || !this.model.isGameOver()) return;
    if (this.model.isCheckmate()) this.setResult(this.model.turn() === 'w' ? '0-1' : '1-0', t('Jaque mate'));
    else if (this.model.isStalemate()) this.setResult('1/2-1/2', t('Rey ahogado'));
    else if (this.model.isInsufficientMaterial()) this.setResult('1/2-1/2', t('Material insuficiente'));
    else if (this.model.isThreefoldRepetition()) this.setResult('1/2-1/2', t('Triple repetición'));
    else this.setResult('1/2-1/2', t('Regla de los 50 movimientos'));
  }

  resign() {
    if (!this.playing) return;
    this.setResult(this.userColor === 'w' ? '0-1' : '1-0', t('Rendición'));
  }

  analyze() {
    const sans = this.model.history();
    if (sans.length === 0) return;
    const now = new Date();
    const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    const me = this.ctx.settings.name || 'Jugador';
    const headers = {
      Event: 'Opening sparring',
      Date: date,
      White: this.userColor === 'w' ? me : this.botLabel(),
      Black: this.userColor === 'b' ? me : this.botLabel(),
      Result: this.result ?? '*',
    };
    const standard = this.startFen === new Chess().fen();
    if (!standard) Object.assign(headers, { SetUp: '1', FEN: this.startFen });
    const game = this.ctx.modes.games.addGame({ headers, sans, startFen: standard ? undefined : this.startFen });
    this.ctx.modes.analysis.loadGame(game);
    this.ctx.switchTab('analysis');
  }

  // ---------- input ----------

  canDrag(square) {
    if (this.editing) return this.model.get(square)?.color === this.model.turn();
    if (!this.active || !this.playing || this.thinking || this.model.turn() !== this.userColor) return false;
    const piece = this.model.get(square);
    return !!piece && piece.color === this.userColor;
  }

  onUserMove(from, to, promotion) {
    const move = this.model.move({ from, to, promotion });
    if (this.editing) {
      this.ctx.render({ animate: false, lastMove: move });
      this.ctx.playMoveSound(move, false);
      this.refreshControls();
      return;
    }
    this.afterMove(move, false);
  }

  afterMove(move, byBot) {
    if (this.active) {
      this.ctx.render({ animate: byBot, lastMove: move });
      this.ctx.playMoveSound(move, byBot);
    }
    this.checkEnd();
    this.updateStatus();
    this.refreshControls();
    if (this.playing && this.model.turn() !== this.userColor) this.botMove();
  }

  // ---------- the bot ----------

  /** One of the most played moves of the database in the current position, or null when it has none. */
  async bookMove() {
    const level = LEVELS[this.levelIndex];
    const fen = this.model.fen();
    const options = { ratings: eloBuckets(level.elo ?? 2500).join(',') };
    let data = await window.api.mastersExplore(fen, this.db, options);
    if (data?.error === 'superseded') data = await window.api.mastersExplore(fen, this.db, options);
    if (data?.error) {
      this.outOfBook = true;
      this.source.textContent = t('Libro no disponible ({error}): el bot juega con el motor.', { error: data.error });
      return null;
    }
    const legal = new Set(this.model.moves());
    const candidates = data.moves
      .map((move) => ({ san: move.san, games: move.white + move.draws + move.black }))
      .filter((move) => legal.has(move.san) && move.games >= MIN_GAMES)
      .sort((a, b) => b.games - a.games)
      .slice(0, this.topN);
    if (candidates.length === 0) {
      this.outOfBook = true;
      this.source.textContent = t('Fin del libro: desde aquí el bot juega con el motor ({level}).', { level: level.name });
      return null;
    }
    const total = data.white + data.draws + data.black;
    const pick = pickWeighted(candidates);
    this.source.textContent = t('Libro: {san} ({games} de {total} partidas)', { san: pick.san, games: pick.games, total });
    return pick.san;
  }

  async engineMove(token) {
    const { engine } = this.ctx;
    while (!engine.ready) {
      if (token !== this.token) return null;
      await sleep(500);
    }
    const level = LEVELS[this.levelIndex];
    engine.configure({ elo: level.elo ?? null, skill: level.skill ?? 20 });
    const result = await engine.analyze(this.model.fen(), { depth: level.depth ?? 12, movetime: level.movetime ?? null });
    return result.best ? { from: result.best.slice(0, 2), to: result.best.slice(2, 4), promotion: result.best[4] } : null;
  }

  async botMove() {
    if (this.thinking || !this.playing || this.model.turn() === this.userColor) return;
    this.thinking = true;
    const token = this.token;
    this.updateStatus();
    const started = Date.now();
    const san = this.outOfBook ? null : await this.bookMove();
    const choice = san ?? (await this.engineMove(token));
    const remaining = MIN_BOT_DELAY_MS - (Date.now() - started);
    if (remaining > 0) await sleep(remaining);
    if (token !== this.token) return;
    this.thinking = false;
    if (!this.playing || !choice) {
      this.updateStatus();
      return;
    }
    let move = null;
    try {
      move = this.model.move(choice);
    } catch {
      move = null;
    }
    if (move) this.afterMove(move, true);
  }

  // ---------- mode interface ----------

  /** The section becomes visible and takes over the board. */
  enter() {
    this.root.style.display = 'flex';
    this.activate();
  }

  /** The section is hidden: nothing keeps running and the shared board model is handed back. */
  leave() {
    this.root.style.display = 'none';
    this.deactivate();
  }

  activate() {
    const { ctx } = this;
    this.active = true;
    this.refreshHint();
    ctx.liveAnalysis = false;
    ctx.cancelAnalysis();
    ctx.setEvalBar(null);
    ctx.board.setInteractive(true);
    ctx.board.setMarks({});
    ctx.chess = this.model;
    if (this.setupOpen && this.result === null) this.previewPosition();
    else this.render({ animate: false });
    if (this.playing && this.model.turn() !== this.userColor) this.botMove();
  }

  deactivate() {
    if (!this.active) return;
    this.active = false;
    this.token += 1;
    this.thinking = false;
    this.ctx.engine.stop();
    this.ctx.engine.configure({});
    this.ctx.chess = this.ctx.baseChess;
  }
}
