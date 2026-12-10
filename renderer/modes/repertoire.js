import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';
import { formatScore, scoreToCp, winPercent } from '../core/engine.js';
import { parsePgn } from '../lib/pgn.js';
import { t } from '../core/i18n.js';
import { askRepertoire, askText, el, scrollWithin, showContextMenu, uid } from '../core/util.js';
import { askContinueGenerator, askGenerator, openGeneratorProgress } from '../components/generator-dialog.js';
import { eloBuckets, eloRangeLabel, suggestedElo } from '../lib/openings.js';
import { generateRepertoire } from '../lib/repertoire-generator.js';

/** Counts all move nodes below (and excluding) a node. */
export function countNodes(node) {
  return node.children.reduce((sum, child) => sum + 1 + countNodes(child), 0);
}

/** All root-to-leaf lines as arrays of SAN strings. */
export function collectLines(node, prefix = []) {
  if (node.children.length === 0) return prefix.length > 0 ? [prefix] : [];
  return node.children.flatMap((child) => collectLines(child, [...prefix, child.san]));
}

/**
 * Lines to drill for a given side. Where the other side has several moves, all of them are kept.
 * Where this side has several moves in the same position only the main one (first child) is kept,
 * unless `allVariants` is set: then every move of this side becomes its own line.
 */
export function collectTrainingLines(node, userColor, { allVariants = false } = {}) {
  const walk = (current, ply, prefix) => {
    if (current.children.length === 0) return prefix.length > 0 ? [prefix] : [];
    const userMoves = (ply % 2 === 0) === (userColor === 'w');
    const children = userMoves && !allVariants ? current.children.slice(0, 1) : current.children;
    return children.flatMap((child) => walk(child, ply + 1, [...prefix, child.san]));
  };
  return walk(node, 0, []);
}

/** Merges a parsed PGN tree into a repertoire tree. */
function mergeTree(target, source) {
  for (const child of source.children) {
    let node = target.children.find((c) => c.san === child.san);
    if (!node) {
      node = { san: child.san, children: [] };
      target.children.push(node);
    }
    mergeTree(node, child);
  }
}

/** "Repertorio" tab: build opening repertoires by playing moves on the board. */
export class RepertoireMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.repertoires = [];
    this.current = null;
    this.path = [];
    this.showBest = false;
    this.bestUci = null;
    this.bestFen = null;
    this.bestLines = null;
    this.showMasters = true;
    this.tokEls = new Map(); // node -> token element currently shown in the tree
    this.treeFor = null; // repertoire whose tree is rendered
    this.treeDirty = true;
    this.shownEl = null;
    this.mastersFen = null;
    this.db = 'masters';
    this.mastersData = null;
    this.showBlunders = false;
    this.analysedFen = null;
    this.blunderToken = 0;
    this.blunderCache = new Map();
  }

  async init() {
    this.repertoires = await this.ctx.store.load('repertoires', []);
    this.build();
  }

  save() {
    this.ctx.store.save('repertoires', this.repertoires);
  }

  /** Used by the trainer. */
  getRepertoires() {
    return this.repertoires;
  }

  // ---------- layout ----------

  build() {
    this.select = el('select', {
      className: 'field',
      onchange: () => this.selectRepertoire(this.select.value),
    });
    this.info = el('div', { className: 'muted' });
    this.tree = el('div', { className: 'tree' });
    this.bestToggle = el('input', {
      type: 'checkbox',
      onchange: () => {
        this.showBest = this.bestToggle.checked;
        this.updateArrows();
        this.renderBestLine();
      },
    });
    this.bestLine = el('div', { className: 'best-line' });
    this.mastersToggle = el('input', {
      type: 'checkbox',
      checked: true,
      onchange: () => {
        this.showMasters = this.mastersToggle.checked;
        this.updateMasters();
      },
    });
    this.masters = el('div', { className: 'masters' });
    this.dbSelect = el(
      'select',
      {
        className: 'field',
        style: 'width:auto;padding:3px 6px',
        onchange: () => {
          this.db = this.dbSelect.value;
          this.updateMasters();
        },
      },
      el('option', { value: 'masters' }, 'Maestros'),
      el('option', { value: 'lichess' }, 'Jugadores de Lichess')
    );
    this.blundersToggle = el('input', {
      type: 'checkbox',
      onchange: () => {
        this.showBlunders = this.blundersToggle.checked;
        this.runBlunders();
      },
    });
    this.blunders = el('div', { className: 'blunders' });
    this.ctx.lichess.on('account', () => this.updateMasters());
    this.commentBox = el('div', { className: 'comment-box', style: 'display:none' });
    this.root.append(
      this.select,
      el(
        'div',
        { className: 'row grow' },
        el('button', { className: 'btn small', onclick: () => this.create() }, 'Crear'),
        el('button', { className: 'btn small', onclick: () => this.rename() }, 'Renombrar'),
        el('button', { className: 'btn small danger', onclick: () => this.remove() }, 'Eliminar')
      ),
      this.info,
      this.tree,
      this.commentBox,
      el(
        'div',
        { className: 'row grow' },
        el('button', { className: 'btn small', onclick: () => this.goTo([]) }, '⏮'),
        el('button', { className: 'btn small', onclick: () => this.stepBack() }, '◀'),
        el('button', { className: 'btn small', onclick: () => this.stepForward() }, '▶'),
        el('button', { className: 'btn small', onclick: () => this.goToEnd() }, '⏭'),
        el('button', { className: 'btn small', title: 'Girar tablero', onclick: () => this.flip() }, '⇅')
      ),
      el(
        'label',
        { className: 'switch-row' },
        this.bestToggle,
        el('span', { className: 'track' }),
        'Mostrar mejor jugada de Stockfish'
      ),
      this.bestLine,
      el(
        'div',
        { className: 'row', style: 'justify-content:space-between' },
        el('label', { className: 'switch-row' }, this.mastersToggle, el('span', { className: 'track' }), 'Base de datos'),
        this.dbSelect
      ),
      this.masters,
      el(
        'label',
        { className: 'switch-row' },
        this.blundersToggle,
        el('span', { className: 'track' }),
        'Errores frecuentes (3 jugadas que pierden ventaja)'
      ),
      this.blunders,
      el(
        'div',
        { className: 'row grow' },
        el('button', { className: 'btn small', onclick: () => this.importFiles() }, 'Importar PGN'),
        el('button', { className: 'btn small', onclick: () => this.openBundled() }, '📚 Repertorios incluidos')
      ),
      el('button', { className: 'btn primary', onclick: () => this.openGenerator() }, '✨ Generar repertorio')
    );
    this.refreshSelect();
  }

  refreshSelect() {
    this.select.innerHTML = '';
    if (this.repertoires.length === 0) {
      this.select.append(el('option', { value: '' }, 'Crea tu primer repertorio ↓'));
    }
    for (const rep of this.repertoires) {
      this.select.append(
        el('option', { value: rep.id, selected: this.current?.id === rep.id }, `${rep.color === 'white' ? '♔' : '♚'} ${rep.name}`)
      );
    }
  }

  // ---------- repertoire management ----------

  async create() {
    const result = await askRepertoire();
    if (!result) return;
    const rep = { id: uid(), name: result.name, color: result.color, root: { san: null, children: [] } };
    this.repertoires.push(rep);
    this.save();
    this.selectRepertoire(rep.id);
  }

  async rename() {
    if (!this.current) return;
    const name = await askText('Nuevo nombre', this.current.name);
    if (!name) return;
    this.current.name = name;
    this.save();
    this.refreshSelect();
  }

  remove() {
    if (!this.current) return;
    if (!confirm(`¿Eliminar el repertorio «${this.current.name}»?`)) return;
    this.repertoires = this.repertoires.filter((rep) => rep.id !== this.current.id);
    this.save();
    this.current = null;
    this.selectRepertoire(this.repertoires[0]?.id ?? '');
  }

  selectRepertoire(id) {
    this.current = this.repertoires.find((rep) => rep.id === id) ?? null;
    this.path = [];
    this.refreshSelect();
    if (this.current) {
      this.select.value = this.current.id;
      this.ctx.board.setFlipped(this.current.color === 'black');
    }
    this.sync(false);
  }

  /** Modal listing the repertoires shipped with the app so they can be added in one click. */
  async openBundled() {
    const bundled = await window.api.bundledRepertoires();
    const lines = (node) => (node.children.length === 0 ? 1 : node.children.reduce((sum, c) => sum + lines(c), 0));
    const rows = bundled.map((rep) => {
      const exists = this.repertoires.some((r) => r.name === rep.name);
      const button = el(
        'button',
        {
          className: 'btn small',
          disabled: exists,
          onclick: () => {
            const added = { id: uid(), name: rep.name, color: rep.color, root: rep.root };
            this.repertoires.push(added);
            this.save();
            overlay.remove();
            this.selectRepertoire(added.id);
          },
        },
        exists ? 'Ya añadido' : 'Añadir'
      );
      return el(
        'div',
        { className: 'row', style: 'justify-content:space-between;gap:10px' },
        el('div', {}, el('b', {}, rep.name), el('div', { className: 'muted', style: 'font-size:12px' }, `${rep.color === 'white' ? 'Blancas' : 'Negras'} · ${lines(rep.root)} líneas`)),
        button
      );
    });
    const overlay = el(
      'div',
      { className: 'modal-overlay' },
      el(
        'div',
        { className: 'modal card', style: 'width:430px' },
        el('h3', {}, '📚 Repertorios incluidos'),
        ...(rows.length > 0 ? rows : [el('div', { className: 'muted' }, 'No hay repertorios incluidos.')]),
        el('div', { className: 'row', style: 'justify-content:flex-end' }, el('button', { className: 'btn', onclick: () => overlay.remove() }, 'Cerrar'))
      )
    );
    document.body.append(overlay);
  }

  // ---------- generator ----------

  /** "1.d4 e5 2.c4" for the current position of the repertoire. */
  pathLabel() {
    return this.path.map((node, i) => (i % 2 === 0 ? `${i / 2 + 1}.${node.san}` : node.san)).join(' ');
  }

  /** Asks how to generate a repertoire and builds it from the explorer data checked by the engine. */
  async openGenerator() {
    const options = await askGenerator({
      repertoire: this.current,
      pathLabel: this.pathLabel(),
      defaultElo: suggestedElo(this.ctx.lichess.account),
      loggedIn: this.ctx.lichess.loggedIn,
    });
    if (!options) return;
    const isNew = options.start !== 'current';
    const rep = isNew ? { id: uid(), name: options.name, color: options.color, root: { san: null, children: [] } } : this.current;
    const startSans = options.start === 'current' ? this.path.map((node) => node.san) : options.start === 'opening' ? options.opening.moves.split(' ') : [];
    await this.runGenerator(rep, startSans, options, isNew);
  }

  async runGenerator(rep, startSans, options, isNew) {
    const { ctx } = this;
    let cancelled = false;
    ctx.cancelAnalysis();
    const evaluate = async (fen) => {
      const result = await ctx.engine.analyze(fen, { depth: 12 });
      return result.lines[0] ? scoreToCp(result.lines[0].score) : 0;
    };
    const services = {
      explore: (fen) => window.api.mastersExplore(fen, options.source, { ratings: eloBuckets(options.elo).join(','), speeds: options.speeds }),
      evaluate,
      engineMove: async (fen) => {
        const result = await ctx.engine.analyze(fen, { depth: 14 });
        if (!result.best || !result.lines[0]) return null;
        const move = new Chess(fen).move({ from: result.best.slice(0, 2), to: result.best.slice(2, 4), promotion: result.best[4] });
        return { san: move.san, cp: scoreToCp(result.lines[0].score) };
      },
    };
    const config = {
      size: options.size,
      style: options.style,
      minGames: options.source === 'masters' ? 8 : 30,
      sourceLabel: options.source === 'masters' ? 'Maestros' : `Lichess ${eloRangeLabel(options.elo)}`,
    };
    // Existing nodes are kept, so each pass picks up where the previous one stopped.
    let result = { nodes: 0 };
    ctx.liveAnalysis = false;
    for (;;) {
      cancelled = false;
      const progress = openGeneratorProgress({ onCancel: () => (cancelled = true), nodes: result.nodes });
      try {
        result = await generateRepertoire({
          rootNode: rep.root,
          startSans,
          color: rep.color === 'white' ? 'w' : 'b',
          config,
          services,
          onProgress: progress.update,
          onWait: progress.wait,
          isCancelled: () => cancelled,
          nodesDone: result.nodes,
        });
      } finally {
        progress.close();
      }
      if (result.nodes > 0) {
        // Keep what exists so far, so a stop (or closing the app) never loses the generated moves.
        if (isNew && !this.repertoires.includes(rep)) this.repertoires.push(rep);
        this.save();
      }
      if (!result.error || !result.resumable) break;
      if (!(await askContinueGenerator({ message: t(result.error), nodes: result.nodes }))) break;
    }
    ctx.liveAnalysis = true;
    if (result.nodes > 0) {
      this.treeDirty = true;
      this.selectRepertoire(rep.id);
    }
    if (result.error) alert(`No se pudo seguir generando: ${result.error}. ${result.nodes > 0 ? `Se conservaron ${result.nodes} jugadas.` : ''}`);
    else if (result.cancelled) alert(`Generación cancelada. Se conservaron ${result.nodes} jugadas.`);
    else if (result.nodes > 0) alert(`Listo: se añadieron ${result.nodes} jugadas con sus comentarios.`);
    else if (options.source === 'masters') alert('La base de Maestros casi no tiene partidas de esta posición. Prueba con la de Jugadores de Lichess, que es mucho más grande.');
    else alert('No había nada que añadir en esa posición.');
  }

  async importFiles() {
    if (!this.current) await this.create();
    if (!this.current) return;
    const texts = await window.api.openPgnFiles();
    for (const text of texts) this.addPgn(text);
  }

  addPgn(text) {
    if (!this.current) return;
    const games = parsePgn(text);
    for (const game of games) mergeTree(this.current.root, game.tree);
    if (games.length > 0) {
      this.save();
      this.treeDirty = true;
      this.sync(false);
    }
  }

  // ---------- tree navigation ----------

  currentNode() {
    return this.path[this.path.length - 1] ?? this.current?.root ?? null;
  }

  goTo(path) {
    this.path = path;
    this.sync(true);
  }

  stepBack() {
    if (this.path.length === 0) return;
    this.path = this.path.slice(0, -1);
    this.sync(false);
  }

  stepForward() {
    const node = this.currentNode();
    if (!node || node.children.length === 0) return;
    this.path = [...this.path, node.children[0]];
    this.sync(true);
  }

  goToEnd() {
    let node = this.currentNode();
    if (!node) return;
    const path = [...this.path];
    while (node.children.length > 0) {
      node = node.children[0];
      path.push(node);
    }
    this.path = path;
    this.sync(false);
  }

  flip() {
    this.ctx.board.setFlipped(!this.ctx.board.flipped);
    this.ctx.setEvalBar(this.lastScore ?? null);
    this.updatePlayers();
  }

  updatePlayers() {
    const mine = { name: this.current ? this.current.name : 'Repertorio', icon: '📖' };
    const rival = { name: 'Rival' };
    const myColorAtBottom =
      (this.current?.color ?? 'white') === (this.ctx.board.flipped ? 'black' : 'white');
    if (myColorAtBottom) this.ctx.setPlayers(rival, mine);
    else this.ctx.setPlayers(mine, rival);
  }

  /** Replays the current path into ctx.chess and refreshes board + UI. */
  sync(sound) {
    const chess = new Chess();
    let last = null;
    for (const node of this.path) {
      last = chess.move(node.san);
    }
    this.ctx.chess.load(chess.fen());
    this.ctx.render({ animate: true, lastMove: last });
    if (sound && last) this.ctx.playMoveSound(last, this.path.length % 2 === 0);
    this.refreshTreeView();
    this.updateArrows();
    this.renderBestLine();
    this.updatePlayers();
    this.updateMasters();
    this.ctx.requestAnalysis();
  }

  // ---------- masters database ----------

  get dbLabel() {
    return this.db === 'lichess' ? 'Jugadores de Lichess' : 'Maestros';
  }

  async updateMasters() {
    this.mastersData = null;
    if (!this.showMasters) {
      this.masters.replaceChildren();
      this.blunders.replaceChildren();
      this.mastersFen = null;
      return;
    }
    const fen = this.ctx.chess.fen();
    const db = this.db;
    this.mastersFen = fen;
    this.masters.replaceChildren(el('div', { className: 'muted' }, `Consultando ${this.dbLabel.toLowerCase()}…`));
    // Debounce: while the user is clicking through moves, only the final position is queried.
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (this.mastersFen !== fen || this.db !== db) return;
    const data = await window.api.mastersExplore(fen, db);
    if (this.mastersFen !== fen || this.db !== db) return; // The position or database changed while waiting.
    this.mastersData = data;
    this.renderMasters(data);
    this.runBlunders();
  }

  renderMasters(data) {
    if (data.error) {
      this.masters.replaceChildren(el('div', { className: 'muted' }, data.error));
      return;
    }
    const total = data.white + data.draws + data.black;
    if (total === 0) {
      this.masters.replaceChildren(el('div', { className: 'muted' }, `Sin partidas de ${this.dbLabel.toLowerCase()} en esta posición.`));
      return;
    }
    const known = new Set((this.currentNode()?.children ?? []).map((child) => child.san));
    const rows = data.moves.map((move) => {
      const games = move.white + move.draws + move.black;
      return el(
        'div',
        {
          className: 'masters-row',
          title: `Clic para añadir ${move.san} al repertorio · Elo medio ${move.rating ?? '?'}`,
          onclick: () => this.playSan(move.san),
        },
        el('span', { className: 'masters-san' }, `${known.has(move.san) ? '✓ ' : ''}${move.san}`),
        el('span', { className: 'masters-pct' }, `${Math.round((games / total) * 100)}%`),
        el('span', { className: 'masters-games' }, games.toLocaleString('es')),
        this.resultBar(move.white, move.draws, move.black)
      );
    });
    this.masters.replaceChildren(
      el(
        'div',
        { className: 'masters-head' },
        el('span', {}, this.dbLabel),
        el('span', {}, `${total.toLocaleString('es')} partidas`)
      ),
      ...rows,
      el(
        'div',
        { className: 'masters-row total' },
        el('span', { className: 'masters-san' }, 'Total'),
        el('span', { className: 'masters-pct' }, ''),
        el('span', { className: 'masters-games' }, total.toLocaleString('es')),
        this.resultBar(data.white, data.draws, data.black)
      )
    );
  }

  // ---------- frequent mistakes ----------

  /**
   * Of the moves people actually play here, finds the 3 most played ones that throw away a lot
   * of advantage for the side to move (win chance drops >= 10 points per Stockfish).
   */
  async runBlunders() {
    if (!this.showBlunders) {
      this.blunders.replaceChildren();
      return;
    }
    const fen = this.mastersFen;
    const data = this.mastersData;
    if (!fen || !data || data.error || data.moves.length === 0) {
      this.blunders.replaceChildren();
      return;
    }
    if (this.analysedFen !== fen || this.bestFen !== fen || !this.bestLines?.[0]) {
      this.blunders.replaceChildren(el('div', { className: 'muted' }, 'Esperando al motor…'));
      return; // Called again when the live analysis of this position completes.
    }
    const cacheKey = `${this.db}|${fen}`;
    if (this.blunderCache.has(cacheKey)) {
      this.renderBlunders(this.blunderCache.get(cacheKey));
      return;
    }
    const token = (this.blunderToken += 1);
    this.blunders.replaceChildren(el('div', { className: 'muted' }, 'Buscando errores frecuentes…'));
    const sign = new Chess(fen).turn() === 'w' ? 1 : -1;
    const bestCp = sign * scoreToCp(this.bestLines[0].score);
    const bestWin = winPercent(bestCp);
    const found = [];
    for (const candidate of data.moves.slice(0, 8)) {
      const games = candidate.white + candidate.draws + candidate.black;
      const chess = new Chess(fen);
      try {
        chess.move(candidate.san);
      } catch {
        continue;
      }
      let cp;
      if (chess.isCheckmate()) cp = 3000;
      else if (chess.isGameOver()) cp = 0;
      else {
        const result = await this.ctx.engine.analyze(chess.fen(), { depth: 12 });
        if (token !== this.blunderToken || this.mastersFen !== fen || this.ctx.activeMode !== this) return;
        if (!result.lines[0]) continue;
        cp = sign * scoreToCp(result.lines[0].score);
      }
      const loss = bestWin - winPercent(cp);
      if (loss >= 10) found.push({ san: candidate.san, games, loss, cpLoss: bestCp - cp });
    }
    const top = found.sort((a, b) => b.games - a.games).slice(0, 3);
    this.blunderCache.set(cacheKey, top);
    this.renderBlunders(top);
  }

  renderBlunders(list) {
    if (list.length === 0) {
      this.blunders.replaceChildren(el('div', { className: 'muted' }, 'No hay errores frecuentes que pierdan ventaja en esta posición.'));
      return;
    }
    this.blunders.replaceChildren(
      ...list.map((item) =>
        el(
          'div',
          { className: 'blunder-row', title: 'Clic para añadir esta jugada al repertorio (como línea del rival)', onclick: () => this.playSan(item.san) },
          el('b', {}, `${item.san}?`),
          el('span', { className: 'muted' }, `${item.games.toLocaleString('es')} partidas`),
          el('span', { className: 'loss' }, item.cpLoss >= 1500 ? 'pierde la partida' : `−${(item.cpLoss / 100).toFixed(1)} peones`)
        )
      )
    );
  }

  /** Lichess-style bar: white wins / draws / black wins, with percentages. */
  resultBar(white, draws, black) {
    const total = white + draws + black || 1;
    const part = (cls, count) => {
      const pct = (count / total) * 100;
      return el(
        'span',
        { className: `rbar ${cls}`, style: `width:${pct}%` },
        pct >= 12 ? `${Math.round(pct)}%` : ''
      );
    };
    return el('span', { className: 'result-bar' }, part('w', white), part('d', draws), part('b', black));
  }

  /** Plays a SAN move from the current position into the repertoire. */
  playSan(san) {
    if (!this.current) return;
    try {
      const move = new Chess(this.ctx.chess.fen()).move(san);
      this.onUserMove(move.from, move.to, move.promotion);
    } catch {
      // Ignore moves that are not legal in this position.
    }
  }

  updateArrows() {
    const arrows = [];
    const node = this.currentNode();
    if (node && node.children.length > 0) {
      const chess = new Chess(this.ctx.chess.fen());
      for (const child of node.children) {
        try {
          const move = chess.move(child.san);
          chess.undo();
          arrows.push({ from: move.from, to: move.to, color: '#81b64c', opacity: 0.7 });
        } catch {
          // Ignore moves that are no longer legal.
        }
      }
    }
    if (this.showBest && this.bestUci && this.bestFen === this.ctx.chess.fen()) {
      arrows.push({
        from: this.bestUci.slice(0, 2),
        to: this.bestUci.slice(2, 4),
        color: '#3fa9d8',
        opacity: 0.8,
      });
    }
    this.ctx.board.setArrows(arrows);
  }

  renderBestLine() {
    if (!this.showBest) {
      this.bestLine.textContent = '';
      return;
    }
    if (!this.bestLines || this.bestFen !== this.ctx.chess.fen()) {
      this.bestLine.textContent = 'Analizando…';
      return;
    }
    const top = this.bestLines[0];
    const sans = this.ctx.uciToSan(this.bestFen, top.pv, 6).join(' ');
    this.bestLine.textContent = `${formatScore(top.score)} · ${sans} (prof. ${top.depth})`;
  }

  // ---------- editing ----------

  canDrag(square) {
    if (!this.current) return false;
    const piece = this.ctx.chess.get(square);
    return !!piece && piece.color === this.ctx.chess.turn();
  }

  onUserMove(from, to, promotion) {
    if (!this.current) return;
    const move = this.ctx.chess.move({ from, to, promotion });
    const parent = this.currentNode();
    let node = parent.children.find((child) => child.san === move.san);
    let isNew = false;
    if (!node) {
      node = { san: move.san, children: [] };
      parent.children.push(node);
      isNew = true;
    }
    this.path = [...this.path, node];
    // Only the board and the sound happen now, so the piece lands without a hitch.
    this.ctx.render({ animate: false, lastMove: move });
    this.ctx.playMoveSound(move, this.path.length % 2 === 0);
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (isNew) {
          this.save();
          if (!this.appendNode(parent, node)) this.renderTree();
        }
        this.refreshTreeView();
        this.updateArrows();
        this.updateMasters();
        this.ctx.requestAnalysis();
      }, 40)
    );
  }

  /** Deletes the node at the end of `path` together with its subtree. */
  deleteAt(path) {
    if (path.length === 0) return;
    const node = path[path.length - 1];
    const size = countNodes(node);
    if (size > 0 && !confirm(`Se borrará esta jugada y ${size} jugadas posteriores. ¿Continuar?`)) return;
    const parent = path.length > 1 ? path[path.length - 2] : this.current.root;
    parent.children = parent.children.filter((child) => child !== node);
    if (this.path.includes(node)) this.path = path.slice(0, -1);
    this.save();
    this.treeDirty = true;
    this.sync(false);
  }

  /** Makes the node at the end of `path` the main continuation of its parent. */
  promoteAt(path) {
    if (path.length === 0) return;
    const node = path[path.length - 1];
    const parent = path.length > 1 ? path[path.length - 2] : this.current.root;
    parent.children = [node, ...parent.children.filter((child) => child !== node)];
    this.save();
    this.renderTree();
  }

  async editComment(node) {
    const text = await askText('Comentario de la jugada', node.comment ?? '');
    if (text !== null) this.setComment(node, text);
  }

  setComment(node, text) {
    if (text) node.comment = text;
    else delete node.comment;
    this.save();
    this.renderTree();
  }

  openMenu(event, path) {
    event.preventDefault();
    const node = path[path.length - 1];
    const parent = path.length > 1 ? path[path.length - 2] : this.current.root;
    const items = [];
    if (parent.children[0] !== node) {
      items.push({ label: 'Hacer línea principal', onClick: () => this.promoteAt(path) });
    }
    items.push({ label: 'Comentar…', onClick: () => this.editComment(node) });
    if (node.comment) {
      items.push({ label: 'Borrar comentario', onClick: () => this.setComment(node, '') });
    }
    items.push({ label: 'Borrar jugada', onClick: () => this.deleteAt(path) });
    showContextMenu(event.clientX, event.clientY, items);
  }

  // ---------- tree rendering ----------

  renderTree() {
    this.tree.innerHTML = '';
    this.tokEls = new Map();
    this.shownEl = null;
    this.treeDirty = false;
    this.treeFor = this.current;
    if (!this.current) {
      this.info.textContent = '';
      this.tree.append(el('div', { className: 'muted' }, 'Crea un repertorio para empezar.'));
      return;
    }
    const lines = collectLines(this.current.root).length;
    this.info.textContent = `${this.current.color === 'white' ? 'Blancas' : 'Negras'} · ${countNodes(this.current.root)} jugadas · ${lines} líneas`;
    if (this.current.root.children.length === 0) {
      this.tree.append(
        el('div', { className: 'muted' }, 'Repertorio vacío. Haz jugadas en el tablero para empezar.')
      );
      return;
    }
    const note = this.currentNode()?.comment;
    this.commentBox.style.display = note ? '' : 'none';
    this.commentBox.textContent = note ? `💬 ${note}` : '';
    this.renderChildren(this.current.root, [], 0, this.tree, true);
    const cur = this.tree.querySelector('.current');
    if (cur) scrollWithin(cur);
  }

  /** Navigating only moves the highlight; the whole tree is rebuilt just when its structure changes. */
  refreshTreeView() {
    if (
      this.treeDirty ||
      this.treeFor !== this.current ||
      !this.current ||
      this.current.root.children.length === 0 ||
      this.tree.querySelector('.muted')
    ) {
      this.renderTree();
      return;
    }
    this.highlightCurrent();
  }

  highlightCurrent() {
    const node = this.currentNode();
    const tok = this.tokEls.get(node) ?? null;
    if (this.shownEl && this.shownEl !== tok) this.shownEl.classList.remove('current');
    if (tok) {
      tok.classList.add('current');
      scrollWithin(tok);
    }
    this.shownEl = tok;
    const note = node?.comment;
    this.commentBox.style.display = note ? '' : 'none';
    this.commentBox.textContent = note ? `💬 ${note}` : '';
  }

  /**
   * Adds the token of a freshly created move without re-rendering the whole tree. Only valid when the
   * move extends a line (its parent had no other children); a new variation needs a full rebuild.
   */
  appendNode(parent, node) {
    if (this.treeDirty || this.treeFor !== this.current || parent.children.length !== 1) return false;
    if (parent === this.current.root) return false;
    const parentTok = this.tokEls.get(parent);
    if (!parentTok) return false;
    const ply = this.path.length - 1;
    const grand = this.path.length >= 3 ? this.path[this.path.length - 3] : this.current.root;
    parentTok.parentElement.append(this.token(node, [...this.path], ply, grand.children.length > 1));
    this.info.textContent = `${this.current.color === 'white' ? 'Blancas' : 'Negras'} · ${countNodes(this.current.root)} jugadas · ${collectLines(this.current.root).length} líneas`;
    return true;
  }

  renderChildren(parent, pathSoFar, ply, container, forceNumber) {
    if (parent.children.length === 0) return;
    const [main, ...alts] = parent.children;
    container.append(this.token(main, [...pathSoFar, main], ply, forceNumber));
    for (const alt of alts) {
      const block = el('div', { className: 'var' });
      block.append(this.token(alt, [...pathSoFar, alt], ply, true));
      this.renderChildren(alt, [...pathSoFar, alt], ply + 1, block, false);
      container.append(block);
    }
    this.renderChildren(main, [...pathSoFar, main], ply + 1, container, alts.length > 0);
  }

  token(node, path, ply, forceNumber) {
    const fragment = document.createDocumentFragment();
    const isWhite = ply % 2 === 0;
    if (isWhite || forceNumber) {
      fragment.append(
        el('span', { className: 'no' }, `${Math.floor(ply / 2) + 1}${isWhite ? '.' : '...'}`)
      );
    }
    const tok = el(
      'span',
      {
        className: `tok ${this.currentNode() === node ? 'current' : ''}`,
        onclick: () => this.goTo(path),
        oncontextmenu: (event) => this.openMenu(event, path),
      },
      node.san,
      node.comment ? el('span', { title: node.comment }, ' 💬') : null
    );
    this.tokEls.set(node, tok);
    if (this.currentNode() === node) this.shownEl = tok;
    fragment.append(tok);
    return fragment;
  }

  // ---------- mode interface ----------

  activate() {
    this.ctx.liveAnalysis = true;
    this.ctx.onAnalysisComplete = (fen) => {
      this.analysedFen = fen;
      this.runBlunders();
    };
    this.ctx.onEngineLines = (lines, fen) => {
      this.lastScore = lines[0]?.score ?? null;
      this.bestLines = lines;
      this.bestFen = fen;
      this.bestUci = lines[0]?.pv[0] ?? null;
      this.renderBestLine();
      if (this.showBest) this.updateArrows();
    };
    this.ctx.board.setInteractive(true);
    if (!this.current && this.repertoires.length > 0) {
      this.current = this.repertoires[0];
      this.select.value = this.current.id;
    }
    if (this.current) this.ctx.board.setFlipped(this.current.color === 'black');
    this.sync(false);
  }

  deactivate() {
    this.ctx.onEngineLines = null;
    this.ctx.onAnalysisComplete = null;
    this.ctx.cancelAnalysis();
    this.ctx.board.setArrows([]);
  }

  onEngineReady() {
    this.ctx.requestAnalysis();
  }

  onKey(event) {
    if (event.key === 'ArrowLeft') this.stepBack();
    else if (event.key === 'ArrowRight') this.stepForward();
    else if (event.key === 'ArrowUp' || event.key === 'Home') this.goTo([]);
    else if (event.key === 'ArrowDown' || event.key === 'End') this.goToEnd();
    else if (event.key.toLowerCase() === 'f') this.flip();
    else if (event.key === 'Delete') this.deleteAt(this.path);
  }
}
