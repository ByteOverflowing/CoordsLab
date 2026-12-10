import { play } from '../core/sounds.js';
import { collectTrainingLines } from './repertoire.js';
import { el, shuffle } from '../core/util.js';
import { t } from '../core/i18n.js';
import { BookBot } from './book-bot.js';

const OPPONENT_DELAY = 450;
const WRONG_MOVE_DELAY = 750;

const lineKey = (line) => line.join(' ');

function formatLine(line) {
  return line.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(' ');
}

/**
 * "Entrenar" tab. Every leaf line of the repertoire is drilled exactly as written:
 * the opponent plays the line's moves and the user must answer with the repertoire move.
 *
 * - Forks (two answers of yours in the same position) are separate lines; each one is drilled.
 * - A session ends only when every line is done without errors (lines with mistakes come back).
 * - The session survives switching tabs and progress is saved per repertoire, so unfinished
 *   lines can always be continued.
 */
export class TrainerMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.rep = null;
    this.userSide = 'w'; // colour the user plays in the running session
    this.sideFor = null; // repertoire id the side selector was last defaulted for
    this.allLines = [];
    this.queue = [];
    this.state = new Map(); // line key -> { status: 'pending' | 'done' | 'retry', mistakes }
    this.saved = null; // repertoire id -> array of completed line keys (persisted)
    this.current = null; // { line, key }
    this.walked = []; // SAN moves played so far in the current line
    this.node = null;
    this.ply = 0;
    this.locked = true;
    this.active = false;
    this.timer = null;
    this.lineMistakes = 0;
    this.hinted = false;
    this.stats = { correct: 0, mistakes: 0, perfect: 0, done: 0 };
    this.section = 'repertoire';
    this.bot = new BookBot(ctx);
    this.build();
  }

  build() {
    this.select = el('select', {
      className: 'field',
      onchange: () => {
        this.syncSideToRepertoire(true);
        this.updateStartButton();
      },
    });
    this.sideSelect = el(
      'select',
      { className: 'field', onchange: () => this.updateStartButton() },
      el('option', { value: 'w' }, 'Entrenar jugando con blancas'),
      el('option', { value: 'b' }, 'Entrenar jugando con negras')
    );
    this.sideHint = el('div', { className: 'muted', style: 'font-size:12px' });
    this.startBtn = el('button', { className: 'btn primary', onclick: () => this.startSession(false) }, 'Empezar entrenamiento');
    this.resetBtn = el(
      'button',
      { className: 'btn small', style: 'display:none', onclick: () => this.startSession(true) },
      '↺ Empezar de cero'
    );
    this.feedback = el('div', { className: 'feedback' }, 'Elige un repertorio y pulsa «Empezar».');
    this.progress = el('div', { className: 'muted' });
    this.statEls = {
      correct: el('div', { className: 'big' }, '0'),
      mistakes: el('div', { className: 'big' }, '0'),
      perfect: el('div', { className: 'big' }, '0'),
    };
    this.autoNext = el('input', { type: 'checkbox', checked: true });
    this.variantsToggle = el('input', {
      type: 'checkbox',
      onchange: () => {
        this.ctx.settings.trainVariants = this.variantsToggle.checked;
        this.ctx.store.save('settings', this.ctx.settings);
        this.refreshSelect();
        if (this.state.size > 0) this.setFeedback(t('El cambio se aplica al pulsar «Empezar entrenamiento».'));
      },
    });
    this.nextBtn = el('button', { className: 'btn primary', style: 'display:none', onclick: () => this.nextLine() }, 'Siguiente línea ▶');
    this.coverage = el('div', { className: 'coverage' });
    // The repertoire controls live in a box that disappears while the bot section is shown.
    this.repBox = el(
      'div',
      { style: 'display:contents' },
      this.select,
      this.sideSelect,
      this.sideHint,
      el('div', { className: 'row grow' }, this.startBtn, this.resetBtn),
      this.progress,
      this.feedback,
      this.nextBtn,
      el(
        'div',
        { className: 'row grow' },
        el('button', { className: 'btn', onclick: () => this.hint() }, '💡 Pista'),
        el('button', { className: 'btn', onclick: () => this.skipLine() }, 'Saltar línea')
      ),
      el(
        'div',
        { className: 'card stat-row' },
        el('div', {}, this.statEls.correct, el('div', { className: 'muted' }, 'Aciertos')),
        el('div', {}, this.statEls.mistakes, el('div', { className: 'muted' }, 'Errores')),
        el('div', {}, this.statEls.perfect, el('div', { className: 'muted' }, 'Líneas perfectas'))
      ),
      el('label', { className: 'check' }, this.autoNext, 'Pasar a la siguiente línea automáticamente'),
      el('label', { className: 'check' }, this.variantsToggle, t('Entrenar también mis variantes')),
      el(
        'div',
        { className: 'muted', style: 'font-size:12px' },
        t('Cada jugada alternativa de tu lado pasa a ser una línea más. Cuando una línea se aparta de la principal, el programa te indica la primera jugada de la variante y desde ahí sigues con lo que está en el repertorio.')
      ),
      el('h3', {}, 'Cobertura del repertorio'),
      this.coverage,
      el(
        'div',
        { className: 'muted', style: 'font-size:12px' },
        t('Por defecto solo se entrena la línea principal de tu lado (si tienes varias jugadas en una posición, cuenta la primera). Sí se entrenan todas las variantes del rival. El progreso se guarda.')
      )
    );
    this.segRepertoire = el('button', { className: 'active', onclick: () => this.showSection('repertoire') }, t('Repertorio'));
    this.segBot = el('button', { onclick: () => this.showSection('bot') }, t('Contra el bot'));
    this.root.append(el('div', { className: 'seg' }, this.segRepertoire, this.segBot), this.repBox, this.bot.root);
  }

  showSection(name) {
    if (name === this.section) return;
    this.section = name;
    this.segRepertoire.classList.toggle('active', name === 'repertoire');
    this.segBot.classList.toggle('active', name === 'bot');
    this.repBox.style.display = name === 'repertoire' ? 'contents' : 'none';
    if (name === 'bot') {
      clearTimeout(this.timer);
      this.locked = true;
      this.ctx.board.setArrows([]);
      this.ctx.board.setMarks({});
      this.bot.enter();
      return;
    }
    this.bot.leave();
    this.showRepertoireBoard();
  }


  /** The lines drilled for a repertoire and side, with or without the user's own variants. */
  linesFor(rep, side) {
    return collectTrainingLines(rep.root, side, { allVariants: this.variantsToggle.checked });
  }

  refreshSelect() {
    this.variantsToggle.checked = this.ctx.settings.trainVariants === true;
    const reps = this.ctx.modes.repertoire.getRepertoires();
    const previous = this.select.value;
    this.select.innerHTML = '';
    for (const rep of reps) {
      this.select.append(
        el('option', { value: rep.id }, `${rep.color === 'white' ? '♔' : '♚'} ${rep.name} (${this.linesFor(rep, rep.color === 'white' ? 'w' : 'b').length} líneas)`)
      );
    }
    if (reps.length === 0) this.select.append(el('option', { value: '' }, 'No hay repertorios todavía'));
    if (reps.some((rep) => rep.id === previous)) this.select.value = previous;
    this.syncSideToRepertoire(false);
    this.updateStartButton();
  }

  selectedRepertoire() {
    return this.ctx.modes.repertoire.getRepertoires().find((r) => r.id === this.select.value) ?? null;
  }

  /** Defaults the colour selector to the repertoire's own colour when the repertoire changes. */
  syncSideToRepertoire(force) {
    const rep = this.selectedRepertoire();
    if (!rep) return;
    if (force || this.sideFor !== rep.id) {
      this.sideSelect.value = rep.color === 'white' ? 'w' : 'b';
      this.sideFor = rep.id;
    }
    const own = rep.color === 'white' ? 'w' : 'b';
    this.sideHint.textContent =
      this.sideSelect.value === own
        ? 'Juegas tu repertorio: el rival sigue todas sus variantes y tú respondes con tu jugada principal.'
        : 'Juegas el lado contrario: el programa juega tu repertorio y tú debes saber qué responde el rival en cada línea.';
  }

  // ---------- saved progress ----------

  async loadSaved() {
    this.saved ??= await this.ctx.store.load('trainer', {});
  }

  /** Progress is stored separately for each colour the repertoire is trained from. */
  progressKey(rep, side) {
    const own = rep.color === 'white' ? 'w' : 'b';
    return side === own ? rep.id : `${rep.id}:opposite`;
  }

  savedDoneKeys(rep, side = this.sideSelect.value) {
    const lines = new Set(this.linesFor(rep, side).map(lineKey));
    return (this.saved?.[this.progressKey(rep, side)] ?? []).filter((key) => lines.has(key));
  }

  persistProgress() {
    if (!this.rep) return;
    this.saved ??= {};
    this.saved[this.progressKey(this.rep, this.userSide)] = [...this.state.entries()].filter(([, s]) => s.status === 'done').map(([key]) => key);
    this.ctx.store.save('trainer', this.saved);
  }

  updateStartButton() {
    const rep = this.selectedRepertoire();
    if (!rep) return;
    this.syncSideToRepertoire(false);
    const total = this.linesFor(rep, this.sideSelect.value).length;
    const sameSession = this.rep?.id === rep.id && this.userSide === this.sideSelect.value && this.sessionVariants === this.variantsToggle.checked;
    const done = sameSession ? total - this.pendingCount() : this.savedDoneKeys(rep).length;
    const partial = done > 0 && done < total;
    this.startBtn.textContent = partial ? `Continuar entrenamiento (${done}/${total})` : 'Empezar entrenamiento';
    this.resetBtn.style.display = done > 0 ? '' : 'none';
  }

  // ---------- session ----------

  async startSession(fresh) {
    await this.loadSaved();
    const rep = this.selectedRepertoire();
    if (!rep) {
      this.setFeedback('Crea primero un repertorio en la pestaña «Repertorio».', 'bad');
      return;
    }
    const lines = this.linesFor(rep, this.sideSelect.value);
    if (lines.length === 0) {
      this.setFeedback('Ese repertorio está vacío.', 'bad');
      return;
    }
    clearTimeout(this.timer);
    this.userSide = this.sideSelect.value;
    this.sessionVariants = this.variantsToggle.checked;
    let doneKeys = fresh ? [] : this.savedDoneKeys(rep, this.userSide);
    if (doneKeys.length >= lines.length) doneKeys = []; // Everything was done: start a new round.
    this.rep = rep;
    this.allLines = lines;
    const done = new Set(doneKeys);
    this.state = new Map(lines.map((line) => [lineKey(line), { status: done.has(lineKey(line)) ? 'done' : 'pending', mistakes: 0 }]));
    this.queue = shuffle(lines.filter((line) => !done.has(lineKey(line))));
    this.stats = { correct: 0, mistakes: 0, perfect: 0, done: 0 };
    this.current = null;
    this.persistProgress();
    this.updateStats();
    this.updateStartButton();
    this.nextLine();
  }

  userColor() {
    return this.userSide;
  }

  /** True when the user plays the side opposite to the repertoire's owner. */
  playsOpposite() {
    return this.userSide !== (this.rep.color === 'white' ? 'w' : 'b');
  }

  isUserTurn() {
    return this.ctx.chess.turn() === this.userColor();
  }

  pendingCount() {
    return [...this.state.values()].filter((s) => s.status !== 'done').length;
  }

  /** Takes the next line from the queue; ends the session when nothing is left. */
  nextLine() {
    clearTimeout(this.timer);
    this.nextBtn.style.display = 'none';
    this.nextBtn.textContent = 'Siguiente línea ▶';
    this.nextBtn.onclick = () => this.nextLine();
    const line = this.queue.shift();
    if (!line) {
      if (this.pendingCount() > 0) {
        // Safety net: something is pending but not queued (never lose a line).
        this.queue = this.allLines.filter((l) => this.state.get(lineKey(l)).status !== 'done');
        this.nextLine();
        return;
      }
      this.finishSession();
      return;
    }
    this.startLine(line);
  }

  finishSession() {
    this.locked = true;
    this.current = null;
    this.renderCoverage();
    this.persistProgress();
    play('notify');
    this.progress.textContent = `Completadas ${this.allLines.length} de ${this.allLines.length} líneas`;
    this.setFeedback(
      `🏆 ¡Repertorio completo! Las ${this.allLines.length} líneas están hechas. Errores totales: ${this.stats.mistakes}.`,
      'ok'
    );
    this.nextBtn.textContent = 'Entrenar de nuevo ↺';
    this.nextBtn.onclick = () => this.startSession(true);
    this.nextBtn.style.display = '';
    this.updateStartButton();
  }

  startLine(line) {
    this.current = { line, key: lineKey(line) };
    this.node = this.rep.root;
    this.ply = 0;
    this.walked = [];
    this.lineMistakes = 0;
    this.hinted = false;
    this.ctx.chess.reset();
    this.showBoard(null, false);
    this.updateProgress();
    this.renderCoverage();
    play('game-start');
    this.locked = true;
    this.setFeedback(this.isUserTurn() ? 'Tu turno: juega el movimiento de tu repertorio.' : 'El rival mueve…');
    this.afterAdvance();
  }

  showBoard(lastMove, animate) {
    this.ctx.board.setFlipped(this.userSide === 'b');
    this.ctx.render({ animate, lastMove });
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    this.ctx.setPlayers({ name: this.playsOpposite() ? 'Repertorio' : 'Rival (repertorio)' }, { name: 'Tú', icon: '🎓' });
  }

  updateProgress() {
    const total = this.allLines.length;
    const done = total - this.pendingCount();
    this.progress.textContent = `Completadas ${done} de ${total} · pendientes ${this.pendingCount()}`;
  }

  /** Decides what happens next based on whose turn it is. */
  afterAdvance() {
    if (this.node.children.length === 0) {
      this.finishLine();
      return;
    }
    if (this.isUserTurn()) {
      this.locked = false;
      this.announceFork();
    } else {
      this.locked = true;
      this.timer = setTimeout(() => this.opponentMove(), OPPONENT_DELAY);
    }
  }

  /**
   * With the user's variants on, a position of the user's side can have several repertoire moves and the
   * program cannot know which one is wanted: it says which one this line follows. When that is a variant
   * its move is shown, from there on the user carries on with what the repertoire contains.
   */
  announceFork() {
    if (!this.sessionVariants || this.node.children.length < 2) return;
    const expected = this.expectedSan();
    const main = this.node.children[0].san;
    if (expected === main) {
      this.setFeedback(t('Aquí tu repertorio tiene varias jugadas: en esta línea toca la principal.'));
      return;
    }
    this.setFeedback(t('Variante: aquí tu repertorio se bifurca. En esta línea juega {san} (la principal es {main}).', { san: expected, main }));
    this.showExpectedArrows();
  }

  opponentMove() {
    if (!this.active || !this.current) return;
    const expected = this.current.line[this.ply];
    const child =
      this.node.children.find((c) => c.san === expected) ??
      this.node.children[Math.floor(Math.random() * this.node.children.length)];
    let move;
    try {
      move = this.ctx.chess.move(child.san);
    } catch {
      this.brokenLine(child.san);
      return;
    }
    this.node = child;
    this.ply += 1;
    this.walked.push(child.san);
    this.ctx.render({ animate: true, lastMove: move });
    this.ctx.playMoveSound(move, true);
    this.ctx.board.setMarks({});
    this.setFeedback('Tu turno: juega el movimiento de tu repertorio.');
    this.afterAdvance();
  }

  /** The repertoire contains a move that is illegal in its position: report it and go on. */
  brokenLine(san) {
    this.locked = true;
    const entry = this.state.get(this.current.key);
    entry.status = 'done'; // It can never be completed; do not trap the session on it.
    this.persistProgress();
    this.setFeedback(`⚠ La línea «${formatLine(this.current.line)}» tiene una jugada ilegal (${san}). Corrígela en Repertorio. Se omite.`, 'bad');
    this.renderCoverage();
    this.nextBtn.style.display = '';
  }

  finishLine() {
    this.locked = true;
    const key = this.current.key;
    const entry = this.state.get(key);
    const clean = this.lineMistakes === 0 && !this.hinted;
    this.stats.done += 1;
    if (clean) {
      entry.status = 'done';
      this.stats.perfect += 1;
    } else {
      entry.status = 'retry';
      entry.mistakes += this.lineMistakes + (this.hinted ? 1 : 0);
      this.queue.push(this.current.line);
    }
    // The piece has just been dropped: let it land smoothly first and do the bookkeeping after.
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (this.current?.key !== key) return;
        this.updateStats();
        this.persistProgress();
        this.updateProgress();
        this.renderCoverage();
        play('notify');
        const left = this.pendingCount();
        this.setFeedback(
          clean
            ? `🎉 ¡Línea perfecta! Faltan ${left}.`
            : `Línea terminada con errores (${this.lineMistakes}). Volverá a salir. Faltan ${left}.`,
          clean ? 'ok' : ''
        );
        if (left === 0) {
          this.finishSession();
          return;
        }
        this.nextBtn.style.display = '';
        if (this.autoNext.checked) this.timer = setTimeout(() => this.nextLine(), 1800);
      }, 90)
    );
  }

  skipLine() {
    if (!this.rep || !this.current) return;
    const entry = this.state.get(this.current.key);
    if (entry.status !== 'done') entry.status = 'retry';
    this.queue.push(this.current.line);
    this.nextLine();
  }

  // ---------- user input ----------

  canDrag(square) {
    if (this.section === 'bot') return this.bot.canDrag(square);
    if (!this.rep || this.locked || !this.active) return false;
    const piece = this.ctx.chess.get(square);
    return !!piece && piece.color === this.userColor();
  }

  onUserMove(from, to, promotion) {
    if (this.section === 'bot') {
      this.bot.onUserMove(from, to, promotion);
      return;
    }
    const move = this.ctx.chess.move({ from, to, promotion });
    const expected = this.current.line[this.ply];
    this.ctx.render({ animate: false, lastMove: move });
    this.ctx.playMoveSound(move, false);
    if (move.san !== expected) {
      // Another move of the repertoire is only an alternative: just the main move is trained.
      const isAlternative = this.node.children.some((c) => c.san === move.san);
      this.rejectMove(move, isAlternative);
      return;
    }
    this.stats.correct += 1;
    this.updateStats();
    this.setFeedback(
      this.playsOpposite() ? '✓ Correcto, esa es la respuesta del rival en el repertorio.' : '✓ Correcto, está en tu repertorio.',
      'ok'
    );
    this.node = this.node.children.find((c) => c.san === expected);
    this.ply += 1;
    this.walked.push(move.san);
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({ [move.to]: 'good' });
    this.afterAdvance();
  }

  /** The main move to play in the current position (the first child of the repertoire node). */
  expectedSan() {
    return this.current.line[this.ply];
  }

  rejectMove(move, isAlternative = false) {
    this.locked = true;
    const expected = this.expectedSan();
    if (isAlternative) {
      // A valid but secondary move: not an error, it just is not what is trained here.
      this.ctx.board.setMarks({});
      this.setFeedback(
        this.sessionVariants
          ? t('↩ {san} es otra variante de tu repertorio. En esta línea toca: {expected}.', { san: move.san, expected })
          : `↩ ${move.san} es una alternativa de tu repertorio. Aquí se entrena la jugada principal: ${expected}.`
      );
    } else {
      this.lineMistakes += 1;
      this.stats.mistakes += 1;
      this.updateStats();
      this.ctx.board.setMarks({ [move.to]: 'bad' });
      this.setFeedback(
        this.playsOpposite()
          ? `✗ ${move.san} no es lo que responde el rival en tu repertorio. Aquí juega: ${expected}.`
          : `✗ ${move.san} no está en tu repertorio. Tu jugada principal aquí: ${expected}.`,
        'bad'
      );
    }
    this.timer = setTimeout(() => {
      this.ctx.chess.undo();
      const history = this.ctx.chess.history({ verbose: true });
      this.ctx.render({ animate: true, lastMove: history[history.length - 1] ?? null });
      this.ctx.board.setMarks({});
      if (!isAlternative) this.showExpectedArrows();
      this.locked = false;
    }, WRONG_MOVE_DELAY);
  }

  showExpectedArrows() {
    const { chess } = this.ctx;
    const move = chess.move(this.expectedSan());
    chess.undo();
    this.ctx.board.setArrows([{ from: move.from, to: move.to, color: '#81b64c', opacity: 0.85 }]);
  }

  hint() {
    if (!this.rep || this.locked || !this.isUserTurn()) return;
    this.hinted = true;
    this.showExpectedArrows();
  }

  // ---------- helpers ----------

  setFeedback(text, kind = '') {
    this.feedback.className = `feedback ${kind}`;
    this.feedback.textContent = text;
  }

  updateStats() {
    this.statEls.correct.textContent = String(this.stats.correct);
    this.statEls.mistakes.textContent = String(this.stats.mistakes);
    this.statEls.perfect.textContent = String(this.stats.perfect);
  }

  /**
   * Builds the coverage list once per session and afterwards only touches rows whose state changed,
   * so finishing a line never rebuilds (and re-lays-out) the whole list.
   */
  renderCoverage() {
    if (this.coverageFor !== this.allLines) {
      this.coverage.innerHTML = '';
      this.coverageRows = new Map();
      this.allLines.forEach((line, index) => {
        const mark = el('span', { className: 'mark' }, '·');
        const row = el('div', { className: 'cov-row pending', title: formatLine(line) }, mark, el('span', { className: 'num' }, `${index + 1}.`), formatLine(line));
        this.coverage.append(row);
        this.coverageRows.set(lineKey(line), { row, mark, cls: 'cov-row pending', glyph: '·' });
      });
      this.coverageFor = this.allLines;
    }
    for (const [key, item] of this.coverageRows) {
      const entry = this.state.get(key);
      const isCurrent = this.current?.key === key;
      const status = entry?.status ?? 'pending';
      const cls = `cov-row ${status}${isCurrent ? ' current' : ''}`;
      const glyph = isCurrent ? '▶' : status === 'done' ? '✓' : status === 'retry' ? '↻' : '·';
      if (cls !== item.cls) {
        item.row.className = cls;
        item.cls = cls;
      }
      if (glyph !== item.glyph) {
        item.mark.textContent = glyph;
        item.glyph = glyph;
      }
    }
  }

  // ---------- mode interface ----------

  async activate() {
    this.active = true;
    this.ctx.liveAnalysis = false;
    this.ctx.cancelAnalysis();
    this.ctx.setEvalBar(null);
    this.ctx.board.setInteractive(true);
    if (this.section === 'bot') {
      this.bot.activate();
      return;
    }
    await this.loadSaved();
    this.refreshSelect();
    this.showRepertoireBoard();
  }

  /** Repertoire section: resume the running session or show the empty start position. */
  showRepertoireBoard() {
    if (this.rep && this.state.size > 0) {
      this.resume();
      return;
    }
    this.ctx.chess.reset();
    this.ctx.render({ animate: false, lastMove: null });
    this.ctx.board.setArrows([]);
    this.ctx.setPlayers({ name: 'Rival (repertorio)' }, { name: 'Tú', icon: '🎓' });
    this.locked = true;
  }

  /** Comes back to the tab: restore the board and carry on exactly where the session was. */
  resume() {
    this.renderCoverage();
    this.updateProgress();
    this.updateStartButton();
    if (!this.current) {
      // No line in progress: either everything is done or the next line was never started.
      if (this.pendingCount() > 0) {
        this.setFeedback(`Sesión en pausa: faltan ${this.pendingCount()} líneas. Pulsa «Siguiente línea».`);
        this.nextBtn.style.display = '';
      }
      return;
    }
    this.ctx.chess.reset();
    let last = null;
    for (const san of this.walked) last = this.ctx.chess.move(san);
    this.showBoard(last, false);
    this.locked = true;
    this.setFeedback(this.isUserTurn() ? 'Sesión reanudada. Tu turno.' : 'Sesión reanudada…');
    this.afterAdvance();
  }

  deactivate() {
    this.active = false;
    this.bot.deactivate();
    clearTimeout(this.timer);
    this.ctx.board.setArrows([]);
    this.ctx.board.setMarks({});
    this.ctx.liveAnalysis = true;
    this.locked = true;
    // The session (queue, progress, current line) is kept so it can be resumed.
  }
}
