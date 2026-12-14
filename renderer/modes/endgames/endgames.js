import { Chess } from '../../../node_modules/chess.js/dist/esm/chess.js';
import { play } from '../../core/sounds.js';
import { scoreToCp } from '../../core/engine.js';
import { el, scrollWithin } from '../../core/util.js';
import { ENDGAMES, LEVELS } from './data.js';

const OPPONENT_DELAY = 300;
const WRONG_MOVE_DELAY = 1100;
const MASTERED_STREAK = 3;
const FILES = 'abcdefgh';

const RANK_TEXT = { 0: 'perdida', 2: 'tablas', 4: 'ganada' };
const RESULT_MARGIN_CP = 150;

const rand = (n) => Math.floor(Math.random() * n);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Mirrors files and/or swaps colours of a FEN (board + side to move only). */
function transformFen(fen, { mirror, swap }) {
  const [board, turn] = fen.split(' ');
  let rows = board.split('/').map((row) => row.replace(/\d/g, (d) => '.'.repeat(Number(d))));
  if (mirror) rows = rows.map((row) => [...row].reverse().join(''));
  if (swap) {
    rows = rows
      .reverse()
      .map((row) => [...row].map((c) => (c === '.' ? c : c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join(''));
  }
  const packed = rows.map((row) => row.replace(/\.+/g, (dots) => String(dots.length))).join('/');
  return `${packed} ${swap ? (turn === 'w' ? 'b' : 'w') : turn} - - 0 1`;
}

const squareColor = (square) => (FILES.indexOf(square[0]) + Number(square[1])) % 2;
const randomSquare = () => FILES[rand(8)] + (1 + rand(8));
const distance = (a, b) => Math.max(Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0])), Math.abs(Number(a[1]) - Number(b[1])));

/** Builds a random position: white has king + `pieces`, black only a king; white to move. */
function randomFen(pieces) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const used = new Set();
    const place = () => {
      let square;
      do square = randomSquare();
      while (used.has(square));
      used.add(square);
      return square;
    };
    const whiteKing = place();
    const blackKing = place();
    if (distance(whiteKing, blackKing) < 2) continue;
    const placed = pieces.map((type) => ({ type, square: place() }));
    const bishops = placed.filter((p) => p.type === 'B');
    if (bishops.length === 2 && squareColor(bishops[0].square) === squareColor(bishops[1].square)) continue;
    const grid = Array.from({ length: 8 }, () => Array(8).fill(''));
    const put = (square, char) => {
      grid[8 - Number(square[1])][FILES.indexOf(square[0])] = char;
    };
    put(whiteKing, 'K');
    put(blackKing, 'k');
    for (const piece of placed) put(piece.square, piece.type);
    const board = grid
      .map((row) => {
        let out = '';
        let empty = 0;
        for (const cell of row) {
          if (!cell) empty += 1;
          else {
            if (empty) out += empty;
            empty = 0;
            out += cell;
          }
        }
        return out + (empty || '');
      })
      .join('/');
    const fen = `${board} w - - 0 1`;
    try {
      // Black must not be in check while white is to move.
      if (new Chess(`${board} b - - 0 1`).isCheck()) continue;
      const chess = new Chess(fen);
      if (chess.isGameOver()) continue;
    } catch {
      continue;
    }
    return fen;
  }
  return null;
}

/**
 * Judges positions with the local Stockfish (fast, works offline). Outcomes are ranked from the point of
 * view of the side to move: 4 won, 2 drawn, 0 lost.
 */
class Oracle {
  constructor(engine) {
    this.engine = engine;
  }

  /** Centipawns from the mover's point of view (mates count as ±10000). */
  povCp(score, mover) {
    return scoreToCp(score) * (mover === 'w' ? 1 : -1);
  }

  rankFromScore(score, mover) {
    const cp = this.povCp(score, mover);
    return cp >= 200 ? 4 : cp > -200 ? 2 : 0;
  }

  async waitForEngine() {
    for (let i = 0; i < 40 && !this.engine.ready; i += 1) await sleep(250);
  }

  /** Every legal move (up to `multipv`) with the outcome it leads to, best first. */
  async probe(fen, { depth = 12, multipv = 10 } = {}) {
    await this.waitForEngine();
    const mover = fen.split(' ')[1];
    const result = await this.engine.analyze(fen, { depth, multipv });
    const chess = new Chess(fen);
    const moves = [];
    for (const line of result.lines) {
      const uci = line.pv[0];
      try {
        const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        chess.undo();
        moves.push({ uci, san: move.san, rank: this.rankFromScore(line.score, mover), cp: this.povCp(line.score, mover), dtm: this.plies(line.score, mover) });
      } catch {
        // Ignore unparsable lines.
      }
    }
    const mate = result.lines[0]?.score.mate;
    return { rank: moves[0]?.rank ?? 2, dtm: mate ? Math.abs(mate) * 2 - 1 : null, moves };
  }

  /** Plies left after the move when the mover mates, else null. */
  plies(score, mover) {
    const mate = score.mate === undefined ? null : score.mate * (mover === 'w' ? 1 : -1);
    return mate !== null && mate > 0 ? mate * 2 - 2 : null;
  }

  /** The opponent's answer: a short full-strength search. */
  async quickReply(fen) {
    await this.waitForEngine();
    const result = await this.engine.analyze(fen, { movetime: 200, multipv: 1 });
    return result.best;
  }

  /** Outcome of `move` (a chess.js move) played in the position described by `info`. */
  async rankOf(info, fenBefore, move, depth = 10) {
    const uci = move.from + move.to + (move.promotion ?? '');
    const entry = info.moves.find((m) => m.uci === uci);
    if (entry) return entry;
    const chess = new Chess(fenBefore);
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    const after = await this.engine.analyze(chess.fen(), { depth, multipv: 1 });
    const mover = fenBefore.split(' ')[1];
    const rank = after.lines[0] ? this.rankFromScore(after.lines[0].score, mover) : info.rank;
    const cp = after.lines[0] ? this.povCp(after.lines[0].score, mover) : info.moves[0]?.cp ?? 0;
    // The opponent is to move after `move`: a mate for the mover appears with the mover's sign.
    const mate = after.lines[0]?.score.mate;
    const winning = mate !== undefined && (mate > 0) === (mover === 'w');
    const dtm = mate === 0 ? 0 : winning ? Math.abs(mate) * 2 : null;
    return { uci, san: move.san, rank, cp, dtm };
  }

  /** The same judgement with a deeper search, to confirm a move before it is called a mistake. */
  async confirm(fenBefore, move) {
    const info = await this.probe(fenBefore, { depth: 18, multipv: 8 });
    const entry = await this.rankOf(info, fenBefore, move, 16);
    return { info, entry, best: info.moves[0] ?? entry };
  }
}

/**
 * "Finales" tab: theory + practice of basic endings against Stockfish. Every move is checked
 * against Stockfish, so a mistake (a won position that becomes a draw, ...) is explained and taken back.
 */
export class EndgamesMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.oracle = new Oracle(ctx.engine);
    this.progress = {};
    this.loaded = false;
    this.selected = null;
    this.session = null; // { ending, startFen, userSide, moves: [], ... }
    this.locked = true;
    this.active = false;
    this.token = 0;
    this.timer = null;
    this.rows = new Map();
    this.build();
  }

  build() {
    this.summary = el('div', { className: 'muted' });
    this.list = el('div', { className: 'eg-list' });
    this.theory = el('div', { className: 'card theory' });
    this.practiceBtn = el('button', { className: 'btn primary', onclick: () => this.startPractice() }, 'Practicar este final');
    this.hintBtn = el('button', { className: 'btn', onclick: () => this.hint() }, '💡 Pista');
    this.nextBtn = el('button', { className: 'btn', onclick: () => this.selectNext() }, 'Siguiente final ▶');
    this.feedback = el('div', { className: 'feedback' }, 'Elige un final para ver su teoría y practicarlo.');
    this.stats = el('div', { className: 'muted' });
    this.source = el('div', { className: 'muted', style: 'font-size:12px' });
    this.root.append(
      this.summary,
      this.list,
      el('div', { className: 'row grow' }, this.practiceBtn, this.hintBtn),
      this.feedback,
      this.stats,
      this.theory,
      this.nextBtn,
      this.source
    );
    this.renderList();
  }

  // ---------- progress ----------

  async load() {
    if (this.loaded) return;
    this.progress = await this.ctx.store.load('endgames', {});
    this.loaded = true;
  }

  statusOf(id) {
    const entry = this.progress[id];
    if (!entry || !entry.done) return 'new';
    return entry.streak >= MASTERED_STREAK ? 'mastered' : 'seen';
  }

  record(id, perfect) {
    const entry = (this.progress[id] ??= { done: 0, streak: 0 });
    entry.done += 1;
    entry.streak = perfect ? entry.streak + 1 : 0;
    this.ctx.store.save('endgames', this.progress);
    this.refreshList();
  }

  // ---------- list & theory ----------

  renderList() {
    this.list.replaceChildren();
    this.rows.clear();
    for (const level of LEVELS) {
      this.list.append(el('div', { className: 'eg-level' }, level.name));
      for (const ending of ENDGAMES.filter((e) => e.level === level.id)) {
        const mark = el('span', { className: 'mark' }, '·');
        const row = el('button', { className: 'eg-row', onclick: () => this.select(ending.id) }, mark, el('span', {}, ending.title));
        this.list.append(row);
        this.rows.set(ending.id, { row, mark });
      }
    }
    this.refreshList();
  }

  refreshList() {
    let mastered = 0;
    for (const ending of ENDGAMES) {
      const { row, mark } = this.rows.get(ending.id);
      const status = this.statusOf(ending.id);
      if (status === 'mastered') mastered += 1;
      row.className = `eg-row ${status}${this.selected?.id === ending.id ? ' current' : ''}`;
      mark.textContent = status === 'mastered' ? '✓' : status === 'seen' ? '◐' : '·';
    }
    this.summary.textContent = `Dominados: ${mastered} de ${ENDGAMES.length} (gana ${MASTERED_STREAK} veces seguidas sin errores ni pistas)`;
  }

  select(id) {
    const ending = ENDGAMES.find((e) => e.id === id);
    if (!ending) return;
    this.endSession();
    this.selected = ending;
    this.refreshList();
    scrollWithin(this.rows.get(id).row);
    this.renderTheory(ending);
    this.practiceBtn.textContent = 'Practicar este final';
    this.hintBtn.disabled = true;
    this.stats.textContent = '';
    this.setFeedback('Lee la teoría y pulsa «Practicar» para jugarlo contra Stockfish.');
    this.showDemo(ending);
  }

  selectNext() {
    const index = ENDGAMES.findIndex((e) => e.id === this.selected?.id);
    this.select(ENDGAMES[(index + 1) % ENDGAMES.length].id);
  }

  renderTheory(ending) {
    const { idea, plan, mistakes, rule } = ending.theory;
    this.theory.replaceChildren(
      el('h3', {}, ending.title),
      el('p', {}, idea),
      el('h4', {}, 'Cómo se gana'),
      el('ol', {}, plan.map((step) => el('li', {}, step))),
      el('h4', {}, 'Errores típicos'),
      el('ul', {}, mistakes.map((item) => el('li', {}, item))),
      el('div', { className: 'rule' }, rule)
    );
  }

  showDemo(ending) {
    const fen = ending.fen ?? ending.fens?.[0] ?? ending.demo;
    this.ctx.chess.load(fen);
    this.ctx.board.setFlipped(this.ctx.chess.turn() === 'b');
    this.ctx.render({ animate: false, lastMove: null });
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    this.ctx.setPlayers({ name: 'Stockfish', icon: '🧠' }, { name: 'Tú', icon: '🎓' });
  }

  // ---------- session ----------

  endSession() {
    this.token += 1;
    clearTimeout(this.timer);
    this.session = null;
    this.locked = true;
  }

  async startPractice() {
    const ending = this.selected;
    if (!ending) {
      this.setFeedback('Elige primero un final de la lista.', 'bad');
      return;
    }
    this.endSession();
    const token = this.token;
    this.locked = true;
    this.practiceBtn.disabled = true;
    this.setFeedback('Preparando la posición…');
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    const fen = await this.prepareFen(ending, token);
    this.practiceBtn.disabled = false;
    if (token !== this.token) return;
    if (!fen) {
      this.setFeedback('No se pudo preparar la posición. Inténtalo de nuevo.', 'bad');
      return;
    }
    const chess = this.ctx.chess;
    chess.load(fen);
    this.session = {
      ending,
      startFen: fen,
      userSide: chess.turn(),
      moves: [],
      userMoves: 0,
      mistakes: 0,
      hints: 0,
      hintStep: 0,
      probe: null,
      over: false,
    };
    this.ctx.engine.configure({});
    this.showBoard(null);
    this.practiceBtn.textContent = 'Otra posición ↺';
    this.hintBtn.disabled = false;
    this.updateStats();
    play('game-start');
    this.beginUserTurn(token);
    this.setFeedback('Tu turno. Aplica la teoría; Stockfish comprueba cada jugada.');
  }

  /** Fixed positions are mirrored/colour-swapped at random; random ones are generated and verified. */
  async prepareFen(ending, token) {
    const fixed = ending.fens ? ending.fens[rand(ending.fens.length)] : ending.fen;
    if (fixed) return transformFen(fixed, { mirror: Math.random() < 0.5, swap: Math.random() < 0.5 });
    const swap = Math.random() < 0.5;
    const expected = ending.random.expect ?? 'win';
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const white = randomFen(ending.random.pieces);
      if (!white) return null;
      const fen = transformFen(white, { mirror: false, swap });
      const info = await this.oracle.probe(fen, { depth: 10, multipv: 1 });
      if (token !== this.token) return null;
      const category = info.rank === 2 ? 'draw' : info.rank >= 3 ? 'win' : 'loss';
      if (category !== expected) continue;
      if (expected === 'win' && info.dtm !== null && info.dtm < (ending.random.minDtm ?? 0)) continue;
      return fen;
    }
    return null;
  }

  showBoard(lastMove) {
    const { userSide } = this.session;
    this.ctx.board.setFlipped(userSide === 'b');
    this.ctx.render({ animate: false, lastMove });
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    this.ctx.setPlayers({ name: 'Stockfish', icon: '🧠' }, { name: 'Tú', icon: '🎓' });
  }

  /** Starts fetching the verdict for the position before the user moves, so it is ready on time. */
  beginUserTurn(token) {
    const session = this.session;
    const fen = this.ctx.chess.fen();
    session.fen = fen;
    session.hintStep = 0;
    session.probe = this.oracle.probe(fen);
    this.locked = false;
  }

  canDrag(square) {
    if (!this.active || !this.session || this.locked || this.session.over) return false;
    const piece = this.ctx.chess.get(square);
    return !!piece && piece.color === this.session.userSide;
  }

  async onUserMove(from, to, promotion) {
    const session = this.session;
    const token = this.token;
    const { chess } = this.ctx;
    const fenBefore = session.fen;
    const move = chess.move({ from, to, promotion });
    session.moves.push(move.san);
    this.locked = true;
    this.ctx.render({ animate: false, lastMove: move });
    this.ctx.playMoveSound(move, false);
    this.ctx.board.setArrows([]);

    this.setFeedback('Comprobando la jugada…');
    const info = await session.probe;
    let entry = await this.oracle.rankOf(info, fenBefore, move);
    if (token !== this.token) return;
    let best = info.moves[0] ?? entry;

    // A quick search near the win/draw/loss limits can mislabel a good move: confirm with a deeper one first.
    if (this.throwsResultAway(entry, best)) {
      this.setFeedback('Revisando la jugada con más profundidad…');
      const deep = await this.oracle.confirm(fenBefore, move);
      if (token !== this.token) return;
      entry = deep.entry;
      best = deep.best;
      if (this.throwsResultAway(entry, best)) {
        this.rejectMove(move, deep.info, entry, best, token);
        return;
      }
    }
    session.userMoves += 1;
    this.ctx.board.setMarks({ [move.to]: 'good' });
    this.updateStats();
    const slow = entry.dtm !== null && best.dtm !== null && entry.dtm > best.dtm + 8;
    this.setFeedback(
      slow
        ? `✓ ${move.san} sigue ganando, aunque hay un camino más corto (mate en ${Math.ceil(best.dtm / 2)} en vez de ${Math.ceil(entry.dtm / 2)}).`
        : `✓ ${move.san}: posición ${RANK_TEXT[entry.rank]}${entry.dtm ? `, mate en ${Math.ceil(entry.dtm / 2)}` : ''}.`,
      'ok'
    );
    this.afterGoodMove(move, token);
  }

  /**
   * True when the move drops to a worse outcome class (won, drawn, lost) by a clear margin. Two scores on either
   * side of a class limit that are close together are the same position for practical purposes.
   */
  throwsResultAway(entry, best) {
    return entry.rank < best.rank && best.cp - entry.cp >= RESULT_MARGIN_CP;
  }

  /** Explains why the move throws the result away and takes it back. */
  rejectMove(move, info, entry, best, token) {
    const session = this.session;
    session.mistakes += 1;
    this.updateStats();
    this.ctx.board.setMarks({ [move.to]: 'bad' });
    play('illegal');
    this.setFeedback(
      `✗ ${move.san}: la posición pasa de ${RANK_TEXT[best.rank]} a ${RANK_TEXT[entry.rank]}. Mejor era ${best.san}.`,
      'bad'
    );
    this.timer = setTimeout(() => {
      if (token !== this.token) return;
      this.ctx.chess.undo();
      session.moves.pop();
      const history = this.ctx.chess.history({ verbose: true });
      this.ctx.render({ animate: true, lastMove: history[history.length - 1] ?? null });
      this.ctx.board.setMarks({});
      this.ctx.board.setArrows([{ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), color: '#81b64c', opacity: 0.85 }]);
      this.locked = false;
    }, WRONG_MOVE_DELAY);
  }

  afterGoodMove(move, token) {
    const session = this.session;
    const { chess } = this.ctx;
    const goal = session.ending.goal;
    if (goal === 'mate' && chess.isCheckmate()) return this.finish(true, token);
    if (goal === 'promote' && move.promotion) return this.finish(true, token);
    if (goal === 'capture' && move.captured) return this.finish(true, token);
    if (goal === 'draw' && (chess.isDraw() || chess.isStalemate())) return this.finish(true, token);
    if (goal === 'draw' && session.userMoves >= (session.ending.holdMoves ?? 12)) return this.finish(true, token);
    if (chess.isGameOver()) return this.finish(false, token, this.endReason());
    if (session.userMoves >= 100) return this.finish(false, token, 'demasiadas jugadas');
    this.opponentReply(token);
  }

  async opponentReply(token) {
    const session = this.session;
    const started = Date.now();
    const uci = await this.oracle.quickReply(this.ctx.chess.fen());
    const remaining = OPPONENT_DELAY - (Date.now() - started);
    if (remaining > 0) await sleep(remaining);
    if (token !== this.token) return;
    if (!uci) return this.finish(false, token);
    const move = this.ctx.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    session.moves.push(move.san);
    this.ctx.render({ animate: true, lastMove: move });
    this.ctx.playMoveSound(move, true);
    this.ctx.board.setMarks({});
    if (this.ctx.chess.isGameOver()) {
      const goal = session.ending.goal;
      this.finish(goal === 'draw' && (this.ctx.chess.isDraw() || this.ctx.chess.isStalemate()), token, this.endReason());
      return;
    }
    this.setFeedback('Tu turno.');
    this.beginUserTurn(token);
  }

  endReason() {
    const { chess } = this.ctx;
    if (chess.isThreefoldRepetition()) return 'tablas por repetición de posición';
    if (chess.isDrawByFiftyMoves()) return 'tablas por la regla de las 50 jugadas';
    if (chess.isStalemate()) return 'ahogado';
    if (chess.isInsufficientMaterial()) return 'material insuficiente';
    return 'fin de la partida';
  }

  finish(success, token, reason = '') {
    if (token !== this.token) return;
    const session = this.session;
    session.over = true;
    this.locked = true;
    const perfect = success && session.mistakes === 0 && session.hints === 0;
    if (success) {
      this.record(session.ending.id, perfect);
      play('notify');
      const wording = {
        mate: '¡Jaque mate!',
        promote: '¡Coronaste y sigues ganando!',
        capture: '¡Capturaste sin estropear la posición!',
        draw: '¡Lo lograste: tablas aseguradas!',
      }[session.ending.goal];
      this.setFeedback(
        `🏆 ${wording} ${perfect ? 'Sin errores ni pistas.' : `Errores: ${session.mistakes}, pistas: ${session.hints}.`}${
          perfect ? '' : ' Repite sin pistas para dominarlo.'
        }`,
        'ok'
      );
    } else {
      this.setFeedback(`La partida terminó sin cumplir el objetivo${reason ? ` (${reason})` : ''}. Pulsa «Otra posición» para intentarlo de nuevo.`, 'bad');
    }
    this.updateStats();
    const sourceText = 'Veredictos de Stockfish: en finales muy largos (como la carrera de peones) pueden ser aproximados.';
    this.source.textContent = sourceText;
  }

  async hint() {
    const session = this.session;
    if (!session || session.over || this.locked) return;
    const token = this.token;
    if (session.hintStep === 0) {
      session.hintStep = 1;
      session.hints += 1;
      this.updateStats();
      this.setFeedback(`💡 ${session.ending.hint} (Pulsa otra vez para ver la jugada.)`);
      return;
    }
    const info = await session.probe;
    if (token !== this.token || !info.moves[0]) return;
    const best = info.moves[0];
    this.ctx.board.setArrows([{ from: best.uci.slice(0, 2), to: best.uci.slice(2, 4), color: '#81b64c', opacity: 0.85 }]);
    this.setFeedback(`💡 La jugada exacta es ${best.san}.`);
  }

  // ---------- helpers ----------

  setFeedback(text, kind = '') {
    this.feedback.className = `feedback ${kind}`;
    this.feedback.textContent = text;
  }

  updateStats() {
    const session = this.session;
    this.stats.textContent = session
      ? `Jugadas: ${session.userMoves} · Errores: ${session.mistakes} · Pistas: ${session.hints}`
      : '';
  }

  // ---------- mode interface ----------

  async activate() {
    this.active = true;
    this.ctx.liveAnalysis = false;
    this.ctx.cancelAnalysis();
    this.ctx.setEvalBar(null);
    this.ctx.board.setInteractive(true);
    await this.load();
    this.refreshList();
    const session = this.session;
    if (session) {
      // Back from another tab: rebuild the position of the running practice.
      const { chess } = this.ctx;
      chess.load(session.startFen);
      let last = null;
      for (const san of session.moves) last = chess.move(san);
      this.showBoard(last);
      this.locked = true;
      if (!session.over && chess.turn() === session.userSide) this.beginUserTurn(this.token);
      else if (!session.over) this.opponentReply(this.token);
    } else if (this.selected) {
      this.showDemo(this.selected);
    } else {
      this.ctx.chess.reset();
      this.ctx.render({ animate: false, lastMove: null });
      this.ctx.board.setArrows([]);
      this.ctx.setPlayers({ name: 'Stockfish', icon: '🧠' }, { name: 'Tú', icon: '🎓' });
      this.select(ENDGAMES[0].id);
    }
  }

  deactivate() {
    this.active = false;
    clearTimeout(this.timer);
    this.token += 1; // Pending async work of the running practice is dropped; activate() rebuilds it.
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    this.ctx.liveAnalysis = true;
    this.locked = true;
  }
}
