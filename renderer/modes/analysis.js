import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';
import { formatScore, scoreToCp, winPercent } from '../core/engine.js';
import { computeReview, evaluatePositions, uciOf } from '../lib/review.js';
import { ExplorerPanel } from '../components/explorer.js';
import { askText, el, showContextMenu } from '../core/util.js';
import { t } from '../core/i18n.js';
import { eloNote } from '../lib/elo.js';

export const CLASSES = {
  brilliant: { sym: '!!', color: '#26c2a3', label: t('Brillante'), text: t('es brillante') },
  great: { sym: '!', color: '#749bbf', label: t('Genial'), text: t('es genial') },
  best: { sym: '★', color: '#96bc4b', label: t('Mejor'), text: t('es la mejor') },
  excellent: { sym: '✔', color: '#96bc4b', label: t('Excelente'), text: t('es excelente') },
  good: { sym: '✓', color: '#96af8b', label: t('Bueno'), text: t('es buena') },
  inaccuracy: { sym: '?!', color: '#f7c631', label: t('Imprecisión'), text: t('es una imprecisión') },
  mistake: { sym: '?', color: '#ffa459', label: t('Error'), text: t('es un error') },
  blunder: { sym: '??', color: '#fa412d', label: t('Error grave'), text: t('es un error grave') },
};

/** "Análisis" tab: game review in the style of chess.com. */
export class AnalysisMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.game = null;
    this.plies = [];
    this.fens = [new Chess().fen()];
    this.index = 0;
    this.review = null;
    this.reviewing = false;
    this.reviewToken = 0;
    this.originalSans = null;
    this.lastScore = null;
    this.diverged = false;
    this.tempComments = {};
    this.build();
  }

  // ---------- layout ----------

  build() {
    this.face = el('div', { className: 'face' }, '🧔');
    this.bubble = el('div', { className: 'bubble' });
    this.lines = el('div', { className: 'card engine-lines' });
    this.moves = el('div', { className: 'moves' });
    this.explorer = new ExplorerPanel(this.ctx, { onPick: (san) => this.playSan(san) });
    this.graph = el('canvas', { className: 'graph', width: 800, height: 160 });
    this.graph.addEventListener('click', (event) => this.onGraphClick(event));
    this.summary = el('div', { className: 'card summary' });
    this.reviewBox = el('div');
    this.restoreBtn = el(
      'button',
      { className: 'btn', style: 'display:none', onclick: () => this.restore() },
      t('Restaurar partida original')
    );
    const nav = el(
      'div',
      { className: 'nav-buttons' },
      el('button', { className: 'btn', title: t('Inicio'), onclick: () => this.goTo(0) }, '⏮'),
      el('button', { className: 'btn', title: t('Anterior'), onclick: () => this.step(-1) }, '◀'),
      el('button', { className: 'btn', title: t('Siguiente'), onclick: () => this.step(1) }, '▶'),
      el('button', { className: 'btn', title: t('Final'), onclick: () => this.goTo(this.plies.length) }, '⏭'),
      el('button', { className: 'btn', title: t('Girar tablero (F)'), onclick: () => this.flip() }, '⇅')
    );
    this.root.append(
      el('div', { className: 'coach' }, this.face, this.bubble),
      this.lines,
      this.moves,
      nav,
      this.arrowsSwitch(),
      this.explorer.root,
      this.restoreBtn,
      this.reviewBox,
      this.graph,
      this.summary
    );
    this.renderReviewBox();
    this.renderBubble();
    this.renderMoves();
  }

  // ---------- game loading ----------

  loadGame(game) {
    this.game = game;
    this.originalSans = [...game.sans];
    this.setSans(game.sans, game.startFen);
    this.review = game.review ? this.computeReview(game.review.evals) : null;
    this.diverged = false;
    this.tempComments = {};
    this.reviewToken += 1;
    this.reviewing = false;
    this.index = 0;
  }

  /** Saves the finished review (compacted) inside the stored game. */
  persistReview(evals) {
    if (!this.game) return;
    this.game.review = {
      evals: evals.map((entry) => ({
        score: entry.score,
        best: entry.best,
        second: entry.second,
        lines: entry.lines.map((line) => ({ ...line, pv: line.pv.slice(0, 8) })),
      })),
    };
    this.ctx.modes.games.persist();
  }

  commentStore() {
    if (this.game && !this.diverged) {
      this.game.comments ??= {};
      return this.game.comments;
    }
    return this.tempComments;
  }

  async editComment(ply) {
    const store = this.commentStore();
    const text = await askText(t('Comentario de la jugada'), store[ply] ?? '');
    if (text === null) return;
    store[ply] = text;
    this.persistComments();
    this.renderMoves();
    this.renderBubble();
  }

  deleteComment(ply) {
    delete this.commentStore()[ply];
    this.persistComments();
    this.renderMoves();
    this.renderBubble();
  }

  persistComments() {
    if (this.game && !this.diverged) this.ctx.modes.games.persist();
  }

  setSans(sans, startFen) {
    const chess = new Chess(startFen);
    this.startFen = chess.fen();
    this.plies = [];
    this.fens = [chess.fen()];
    for (const san of sans) {
      try {
        const move = chess.move(san);
        this.plies.push(move);
        this.fens.push(chess.fen());
      } catch {
        break;
      }
    }
  }

  restore() {
    this.setSans(this.originalSans, this.game.startFen);
    this.review = this.game?.review ? this.computeReview(this.game.review.evals) : null;
    this.diverged = false;
    this.index = 0;
    this.restoreBtn.style.display = 'none';
    this.refreshAll(false);
  }

  // ---------- mode interface ----------

  activate() {
    this.liveActive = true;
    this.ctx.liveAnalysis = !this.reviewing;
    this.ctx.onEngineLines = (lines, fen) => this.renderLines(lines, fen);
    this.ctx.board.setInteractive(true);
    this.updatePlayers();
    this.renderReviewBox();
    if (this.review) this.renderSummary();
    this.refreshAll(false);
    this.startLiveReview();
  }

  deactivate() {
    if (this.reviewing) this.cancelReview();
    this.liveActive = false;
    if (this.liveMode) this.reviewToken += 1; // stops the background classification
    this.ctx.onEngineLines = null;
    this.ctx.cancelAnalysis();
  }

  onEngineReady() {
    this.showEvaluation();
    this.startLiveReview();
  }

  canDrag(square) {
    if (this.reviewing) return false;
    const piece = this.ctx.chess.get(square);
    return !!piece && piece.color === this.ctx.chess.turn();
  }

  onUserMove(from, to, promotion) {
    const next = this.plies[this.index];
    const move = this.ctx.chess.move({ from, to, promotion });
    if (next && uciOf(next) === uciOf(move)) {
      this.afterStep(this.index + 1, true);
      return;
    }
    const sans = this.plies.slice(0, this.index).map((ply) => ply.san);
    sans.push(move.san);
    this.setSans(sans, this.game?.startFen);
    this.review = null;
    if (!this.diverged) this.tempComments = {};
    this.diverged = true;
    this.restoreBtn.style.display = this.originalSans ? '' : 'none';
    this.index = this.plies.length;
    this.refreshAll(true, true);
  }

  onKey(event) {
    if (event.key === 'ArrowLeft') this.step(-1);
    else if (event.key === 'ArrowRight') this.step(1);
    else if (event.key === 'ArrowUp' || event.key === 'Home') this.goTo(0);
    else if (event.key === 'ArrowDown' || event.key === 'End') this.goTo(this.plies.length);
    else if (event.key.toLowerCase() === 'f') this.flip();
  }

  /** Plays a SAN move from the current position (used by the opening explorer). */
  playSan(san) {
    try {
      const move = new Chess(this.fens[this.index]).move(san);
      this.onUserMove(move.from, move.to, move.promotion);
    } catch {
      // Move not legal here (stale explorer data).
    }
  }

  // ---------- navigation ----------

  step(delta) {
    const target = Math.max(0, Math.min(this.plies.length, this.index + delta));
    if (target === this.index) return;
    this.afterStep(target, delta === 1);
  }

  goTo(target) {
    this.afterStep(target, false);
  }

  afterStep(target, sound) {
    this.index = target;
    this.refreshAll(sound && target > 0, true);
  }

  refreshAll(sound, animate = false) {
    const { chess } = this.ctx;
    chess.load(this.fens[this.index]);
    const last = this.plies[this.index - 1] ?? null;
    this.ctx.render({ animate, lastMove: last });
    if (sound && last) this.ctx.playMoveSound(last, this.index % 2 === 0);
    this.decorateBoard();
    this.renderBubble();
    this.renderMoves();
    this.drawGraph();
    this.updateClocks();
    this.showEvaluation();
    this.explorer.update(this.fens[this.index]);
    this.onChange?.();
  }

  flip() {
    this.ctx.board.setFlipped(!this.ctx.board.flipped);
    this.updatePlayers();
    this.ctx.setEvalBar(this.lastScore);
  }

  updatePlayers() {
    const h = this.game?.headers ?? {};
    const white = { name: h.White ?? t('Blancas'), rating: h.WhiteElo, gain: this.liveMode ? eloNote(h, 'White') : null, title: h.WhiteTitle, photo: this.game?.photos?.White, anonymous: this.liveMode, onPhoto: () => this.onPhoto?.('White') };
    const black = { name: h.Black ?? t('Negras'), rating: h.BlackElo, gain: this.liveMode ? eloNote(h, 'Black') : null, title: h.BlackTitle, photo: this.game?.photos?.Black, anonymous: this.liveMode, onPhoto: () => this.onPhoto?.('Black') };
    if (this.ctx.board.flipped) this.ctx.setPlayers(white, black);
    else this.ctx.setPlayers(black, white);
    this.updateClocks();
  }

  /** Shows the clocks recorded for the viewed position (broadcast games carry them per ply). */
  updateClocks() {
    const clocks = this.game?.clocks;
    if (!clocks || this.diverged) {
      this.ctx.setClocks(null, null);
      return;
    }
    const lastOf = (parity) => {
      for (let ply = this.index; ply >= 1; ply -= 1) {
        if (ply % 2 === parity && clocks[ply - 1] != null) return clocks[ply - 1];
      }
      return null;
    };
    let white = lastOf(1);
    let black = lastOf(0);
    const running = !this.game.finished && this.index === this.plies.length;
    const whiteToMove = this.index % 2 === 0;
    if (running && this.plies.length > 0) {
      // The side to move has been thinking since its opponent's last move; the PGN clock is frozen then.
      const elapsed = (this.think?.ms ?? 0) + (performance.now() - (this.think?.at ?? this.snapshotAt ?? performance.now()));
      if (whiteToMove && white !== null) white = Math.max(0, white - elapsed);
      else if (!whiteToMove && black !== null) black = Math.max(0, black - elapsed);
    }
    const flipped = this.ctx.board.flipped;
    const [top, bottom] = flipped ? [white, black] : [black, white];
    const topIsWhite = flipped;
    const active = running ? (whiteToMove === topIsWhite ? 'top' : 'bottom') : null;
    this.ctx.setClocks(top, bottom, active);
  }

  // ---------- live broadcasts ----------

  /** Opens a broadcast game positioned on its latest move. */
  openLive(game) {
    this.loadGame(game);
    this.snapshotAt = performance.now();
    this.think = null;
    this.index = this.plies.length;
    this.restoreBtn.textContent = t('Volver a la partida en vivo');
    this.restoreBtn.style.display = 'none';
    this.ctx.board.setFlipped(false);
    this.liveMode = true;
    this.liveEvals = [];
    this.review = null;
    this.reviewBox.style.display = 'none';
    this.summary.innerHTML = '';
    this.updatePlayers();
    this.refreshAll(false);
    this.startLiveReview();
  }

  // ---------- live move classification ----------

  /** Starts (idempotent) the background pass that classifies each new live move as it is evaluated. */
  startLiveReview() {
    if (!this.liveMode || this.liveRunning || this.diverged || !this.ctx.engine.ready) return;
    this.runLiveReview();
  }

  async runLiveReview() {
    this.liveRunning = true;
    const token = this.reviewToken;
    const stale = () => token !== this.reviewToken || this.diverged;
    try {
      while (!stale() && this.liveEvals.length < this.fens.length) {
        const index = this.liveEvals.length;
        const fen = this.fens[index];
        const evals = await evaluatePositions(this.ctx.engine, [fen], { isCancelled: stale });
        if (!evals || stale() || this.fens[index] !== fen || this.liveEvals.length !== index) break;
        this.liveEvals.push(evals[0]);
        this.updateLiveReview(index);
      }
    } finally {
      this.liveRunning = false;
    }
    if (this.liveActive && !this.diverged && this.liveEvals.length < this.fens.length) this.startLiveReview();
  }

  /** Recomputes classifications with the positions evaluated so far and refreshes the views. */
  updateLiveReview(evaluatedIndex) {
    if (this.liveEvals.length < 2) return;
    this.review = this.computeReview(this.liveEvals);
    this.decorateBoard();
    this.renderBubble();
    this.renderMoves();
    this.drawGraph();
    this.renderSummary();
    if (evaluatedIndex === this.index) this.showEvaluation();
  }

  /** Records how long the side to move had been thinking when the snapshot was taken. */
  setThink(seconds) {
    this.think = { ms: seconds * 1000, at: performance.now() };
  }

  /** True while the board shows the live position the user has not left. */
  get atLive() {
    return !this.diverged && this.index === this.plies.length;
  }

  /**
   * Feeds a newer snapshot of the watched game. A viewer who is on the last move keeps following;
   * anyone browsing earlier moves or exploring a variation is left where they are.
   */
  applyLive(game) {
    const following = this.atLive;
    const before = this.plies.length;
    if (game.sans.length !== before) this.snapshotAt = performance.now();
    this.game = game;
    this.originalSans = [...game.sans];
    if (this.diverged) {
      this.restoreBtn.style.display = '';
      return;
    }
    const keep = this.index;
    const oldSans = this.plies.map((ply) => ply.san);
    this.setSans(game.sans, game.startFen);
    if (this.liveMode) {
      let common = 0;
      while (common < oldSans.length && oldSans[common] === this.plies[common]?.san) common += 1;
      this.liveEvals.length = Math.min(this.liveEvals.length, common + 1);
      this.review = this.liveEvals.length > 1 ? this.computeReview(this.liveEvals) : null;
    }
    this.index = following ? this.plies.length : Math.min(keep, this.plies.length);
    this.updatePlayers();
    this.refreshAll(following && this.plies.length > before, true);
    this.startLiveReview();
  }

  /** Leaves any variation and jumps to the latest live move. */
  backToLive() {
    if (this.diverged && this.game) {
      this.setSans(this.originalSans, this.game.startFen);
      this.diverged = false;
      this.restoreBtn.style.display = 'none';
      this.ctx.cancelAnalysis();
      this.review = this.liveEvals.length > 1 ? this.computeReview(this.liveEvals) : null;
    }
    this.index = this.plies.length;
    this.updatePlayers();
    this.refreshAll(false, true);
    this.startLiveReview();
  }

  // ---------- evaluation display ----------

  showEvaluation() {
    const stored = this.review?.evals[this.index];
    if (stored) {
      // In live mode the engine keeps classifying new moves in the background; do not interrupt it.
      if (!this.liveMode) this.ctx.cancelAnalysis();
      this.lastScore = stored.score;
      this.ctx.setEvalBar(stored.score);
      this.renderLines(stored.lines, this.fens[this.index]);
    } else if (this.liveMode && !this.diverged) {
      this.lines.replaceChildren(el('div', { className: 'muted' }, t('Analizando la posición…')));
      this.startLiveReview();
    } else if (this.ctx.liveAnalysis) {
      this.lines.innerHTML = '';
      this.ctx.requestAnalysis();
    }
  }

  renderLines(lines, fen) {
    if (lines[0]) this.lastScore = lines[0].score;
    this.variantFen = fen;
    this.variantBest = lines[0]?.pv?.[0] ?? null;
    if (!this.liveMode || this.diverged) this.decorateBoard();
    this.lines.innerHTML = '';
    if (lines.length === 0) {
      this.lines.append(el('div', { className: 'muted' }, t('Sin jugadas legales.')));
      return;
    }
    for (const line of lines) {
      const sans = this.ctx.uciToSan(fen, line.pv, 7);
      const negative = scoreToCp(line.score) < 0;
      this.lines.append(
        el(
          'div',
          { className: 'line' },
          el('span', { className: `sc ${negative ? 'neg' : ''}` }, formatScore(line.score)),
          el('span', { className: 'pv' }, sans.join(' '))
        )
      );
    }
    const depth = lines[0].depth;
    this.lines.append(el('div', { className: 'muted', style: 'font-size:11px' }, t('Profundidad {n}', { n: depth })));
  }

  decorateBoard() {
    const { board } = this.ctx;
    board.setArrows([]);
    board.setBadge(null);
    const cls = this.review?.classes[this.index];
    const arrows = [];
    const addArrow = (uci) => {
      if (!uci || arrows.some((arrow) => arrow.from === uci.slice(0, 2) && arrow.to === uci.slice(2, 4))) return;
      arrows.push({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
    };
    // The best move for the side about to move. In a variation there is no stored review: use the live search.
    const searched = this.variantFen === this.fens[this.index] ? this.variantBest : null;
    if (this.arrowsEnabled()) addArrow(this.diverged ? searched : this.review?.evals[this.index]?.best ?? searched);
    if (cls && this.index > 0) {
      const ply = this.plies[this.index - 1];
      const info = CLASSES[cls.kind];
      board.setBadge(ply.to, 'cls');
      if (board.badge) {
        board.badge.textContent = info.sym;
        board.badge.style.background = info.color;
      }
      // The correction for the last move lives in the bubble when watching live; otherwise it is also drawn.
      const best = this.review.evals[this.index - 1]?.best;
      if (this.arrowsEnabled() && best && !this.liveMode && !['best', 'great', 'brilliant'].includes(cls.kind)) addArrow(best);
    }
    board.setArrows(arrows);
  }

  /** Engine arrows are on by default and remembered in the settings; one switch for analysis and live. */
  arrowsEnabled() {
    return this.ctx.settings.liveArrows !== false;
  }

  /** Switch that shows or hides the engine's best-move arrows. */
  arrowsSwitch() {
    return el(
      'label',
      { className: 'bc-switch', title: t('Flecha con la mejor jugada del motor') },
      el('input', {
        type: 'checkbox',
        checked: this.arrowsEnabled(),
        onchange: (event) => {
          this.ctx.settings.liveArrows = event.target.checked;
          this.ctx.store.save('settings', this.ctx.settings);
          this.decorateBoard();
        },
      }),
      el('span', { className: 'bc-switch-track' }),
      t('Flechas del motor')
    );
  }

  renderBubble() {
    this.bubble.innerHTML = '';
    if (this.index === 0) {
      const h = this.game?.headers;
      this.bubble.append(
        el('div', { className: 'title' }, this.game ? `${h.White ?? '?'} vs ${h.Black ?? '?'}` : t('Análisis libre')),
        el(
          'div',
          { className: 'sub' },
          this.game
            ? t('Usa ← → para recorrer la partida o pulsa «Empezar revisión».')
            : t('Importa una partida en «Partidas» o mueve las piezas para analizar.')
        )
      );
      return;
    }
    const ply = this.plies[this.index - 1];
    const cls = this.review?.classes[this.index];
    const note = this.commentStore()[this.index];
    if (!cls) {
      this.bubble.append(el('div', { className: 'title' }, ply.san));
      if (note) this.bubble.append(el('div', { className: 'sub' }, `💬 ${note}`));
      return;
    }
    const info = CLASSES[cls.kind];
    const evalAfter = this.review.evals[this.index].score;
    const title = el(
      'div',
      { className: 'title' },
      el('span', { className: 'icon-dot', style: `background:${info.color}` }, info.sym),
      `${ply.san} ${info.text}`,
      el('span', { className: 'score' }, formatScore(evalAfter))
    );
    this.bubble.append(title);
    const best = this.review.evals[this.index - 1]?.best;
    if (best && !['best', 'great', 'brilliant'].includes(cls.kind)) {
      const bestSan = this.ctx.uciToSan(this.fens[this.index - 1], [best])[0];
      this.bubble.append(el('div', { className: 'sub' }, t('La mejor era {san}.', { san: bestSan })));
    }
    if (note) this.bubble.append(el('div', { className: 'sub' }, `💬 ${note}`));
  }

  renderMoves() {
    // The list is rebuilt on every engine update; keep the viewer's manual scroll position.
    const scrollTop = this.moves.scrollTop;
    this.moves.innerHTML = '';
    if (this.plies.length === 0) {
      this.moves.append(el('div', { className: 'muted', style: 'padding:10px 12px' }, t('Sin jugadas')));
      return;
    }
    const startsBlack = this.startFen.split(' ')[1] === 'b';
    const offset = startsBlack ? 1 : 0;
    const cell = (ply) => {
      const cls = this.review?.classes[ply];
      const mv = el('div', {
        className: `mv ${this.index === ply ? 'current' : ''}`,
        onclick: () => this.goTo(ply),
        oncontextmenu: (event) => {
          event.preventDefault();
          const items = [{ label: t('Comentar…'), onClick: () => this.editComment(ply) }];
          if (this.commentStore()[ply]) {
            items.push({ label: t('Borrar comentario'), onClick: () => this.deleteComment(ply) });
          }
          showContextMenu(event.clientX, event.clientY, items);
        },
      });
      if (cls) {
        const info = CLASSES[cls.kind];
        mv.append(el('span', { className: 'icon-dot', style: `background:${info.color}` }, info.sym));
      }
      mv.append(this.plies[ply - 1].san);
      const note = this.commentStore()[ply];
      if (note) mv.append(el('span', { title: note, style: 'margin-left:auto' }, '💬'));
      return mv;
    };
    for (let i = 0; i < this.plies.length + offset; i += 2) {
      const first = i - offset + 1;
      const row = el('div', { className: 'mrow' }, el('div', { className: 'num' }, `${i / 2 + 1}.`));
      row.append(first >= 1 && first <= this.plies.length ? cell(first) : el('div', { className: 'mv' }, '…'));
      row.append(first + 1 <= this.plies.length ? cell(first + 1) : el('div', { className: 'mv' }));
      this.moves.append(row);
    }
    this.moves.scrollTop = scrollTop;
    // Follow the current move only when it changed (navigation or a new live move), not on refreshes.
    const key = `${this.game?.id ?? ''}|${this.index}`;
    if (key === this.followedMove) return;
    this.followedMove = key;
    const current = this.moves.querySelector('.current');
    if (!current) return;
    const box = this.moves.getBoundingClientRect();
    const rect = current.getBoundingClientRect();
    if (rect.top < box.top) this.moves.scrollTop += rect.top - box.top;
    else if (rect.bottom > box.bottom) this.moves.scrollTop += rect.bottom - box.bottom;
  }

  // ---------- review ----------

  renderReviewBox() {
    this.reviewBox.innerHTML = '';
    if (this.reviewing) {
      this.progressBar = el('div');
      this.reviewBox.append(
        el('div', { className: 'progress' }, this.progressBar),
        el(
          'button',
          { className: 'btn danger', style: 'margin-top:8px;width:100%', onclick: () => this.cancelReview() },
          t('Cancelar revisión')
        )
      );
    } else {
      this.reviewBox.append(
        el(
          'button',
          {
            className: 'btn primary',
            style: 'width:100%',
            onclick: () => this.startReview(),
            disabled: this.plies.length === 0,
          },
          this.review ? t('Repetir revisión') : t('Empezar revisión')
        )
      );
    }
  }

  cancelReview() {
    this.reviewToken += 1;
    this.reviewing = false;
    this.ctx.engine.stop();
    this.ctx.liveAnalysis = true;
    this.renderReviewBox();
    this.refreshAll(false);
  }

  async startReview() {
    if (this.reviewing || this.plies.length === 0 || !this.ctx.engine.ready) return;
    this.reviewing = true;
    this.ctx.liveAnalysis = false;
    this.ctx.cancelAnalysis();
    const token = (this.reviewToken += 1);
    this.renderReviewBox();
    const evals = await evaluatePositions(this.ctx.engine, this.fens, {
      isCancelled: () => token !== this.reviewToken,
      onEval: (i, entry) => {
        if (this.progressBar) this.progressBar.style.width = `${((i + 1) / this.fens.length) * 100}%`;
        if (i === this.index) this.ctx.setEvalBar(entry.score);
      },
    });
    if (!evals) return;
    this.review = this.computeReview(evals);
    this.persistReview(evals);
    this.reviewing = false;
    this.ctx.liveAnalysis = true;
    this.renderReviewBox();
    this.renderSummary();
    this.refreshAll(false);
  }

  computeReview(evals) {
    return computeReview({ evals, plies: this.plies, fens: this.fens });
  }

  renderSummary() {
    this.summary.innerHTML = '';
    if (!this.review) return;
    const h = this.game?.headers ?? {};
    const { accuracy, counts } = this.review;
    const table = el('table');
    table.append(
      el(
        'tr',
        {},
        el('td'),
        el('td', {}, h.White ?? t('Blancas')),
        el('td'),
        el('td', {}, h.Black ?? t('Negras'))
      ),
      el(
        'tr',
        {},
        el('td', {}, t('Precisión')),
        el('td', {}, el('span', { className: 'acc' }, accuracy.w.toFixed(1))),
        el('td'),
        el('td', {}, el('span', { className: 'acc dark' }, accuracy.b.toFixed(1)))
      )
    );
    for (const kind of ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder']) {
      const info = CLASSES[kind];
      table.append(
        el(
          'tr',
          {},
          el('td', {}, info.label),
          el('td', { style: `color:${info.color};font-weight:700` }, counts.w[kind] ?? 0),
          el('td', {}, el('span', { className: 'icon-dot', style: `background:${info.color}` }, info.sym)),
          el('td', { style: `color:${info.color};font-weight:700` }, counts.b[kind] ?? 0)
        )
      );
    }
    this.summary.append(table);
  }

  // ---------- graph ----------

  drawGraph() {
    const canvas = this.graph;
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    g.clearRect(0, 0, width, height);
    const css = getComputedStyle(document.documentElement);
    const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    g.fillStyle = pick('--black-side', '#1b2231');
    g.fillRect(0, 0, width, height);
    if (!this.review) {
      canvas.style.display = 'none';
      return;
    }
    canvas.style.display = 'block';
    const evals = this.review.evals;
    const n = evals.length - 1;
    const x = (i) => (n === 0 ? 0 : (i / n) * width);
    const y = (i) => height - (winPercent(scoreToCp(evals[i].score)) / 100) * height;
    g.fillStyle = pick('--white-side', '#e9ecf3');
    g.beginPath();
    g.moveTo(0, height);
    for (let i = 0; i <= n; i += 1) g.lineTo(x(i), y(i));
    g.lineTo(width, height);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.moveTo(0, height / 2);
    g.lineTo(width, height / 2);
    g.stroke();
    for (let i = 1; i <= n; i += 1) {
      const kind = this.review.classes[i].kind;
      if (kind === 'mistake' || kind === 'blunder' || kind === 'inaccuracy') {
        g.fillStyle = CLASSES[kind].color;
        g.beginPath();
        g.arc(x(i), y(i), 5, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.strokeStyle = pick('--accent', '#f2b24a');
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x(this.index), 0);
    g.lineTo(x(this.index), height);
    g.stroke();
    g.lineWidth = 1;
  }

  onGraphClick(event) {
    if (!this.review) return;
    const rect = this.graph.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    this.goTo(Math.round(ratio * (this.fens.length - 1)));
  }
}
