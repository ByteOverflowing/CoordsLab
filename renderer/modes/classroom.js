import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';
import { play } from '../core/sounds.js';
import { el, uid } from '../core/util.js';

const DEFAULT_PORT = 8765;

/**
 * "Aula" tab.
 * Coach: runs a hub; students see the coach's board, moves and drawn arrows.
 * Viewer: connects to a coach (classroom) or to a student (to watch their game).
 */
export class ClassroomMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.role = 'coach'; // which UI section is shown / in use
    this.model = new Chess();
    this.startFen = this.model.fen();
    this.line = [];
    this.index = 0;
    this.sessionId = uid();
    this.coachRunning = false;
    this.viewerConnected = false;
    this.viewState = null;
    this.shownGameId = null;
    this.lastViewFen = null;
    this.build();
    this.bindNetwork();
  }

  get isActive() {
    return this.ctx.activeMode === this;
  }

  // ---------- layout ----------

  build() {
    const { ctx } = this;
    this.nameInput = el('input', {
      className: 'field',
      value: ctx.settings.name,
      placeholder: 'Tu nombre',
      onchange: () => {
        ctx.settings.name = this.nameInput.value.trim() || 'Jugador';
        ctx.store.save('settings', ctx.settings);
      },
    });
    this.segCoach = el('button', { className: 'active', onclick: () => this.showRole('coach') }, 'Soy el entrenador');
    this.segViewer = el('button', { onclick: () => this.showRole('viewer') }, 'Quiero ver');

    // Coach section
    this.startBtn = el('button', { className: 'btn primary', onclick: () => this.toggleClassroom() }, 'Iniciar aula');
    this.addr = el('div', { className: 'addr', style: 'display:none' });
    this.students = el('div');
    this.fenInput = el('input', { className: 'field', placeholder: 'Cargar posición (FEN)' });
    this.gameSelect = el('select', { className: 'field' });
    this.coachControls = el(
      'div',
      { style: 'display:flex;flex-direction:column;gap:8px' },
      el(
        'div',
        { className: 'row grow' },
        el('button', { className: 'btn', onclick: () => this.reset() }, '↺ Reiniciar'),
        el('button', { className: 'btn', onclick: () => this.step(-1) }, '◀'),
        el('button', { className: 'btn', onclick: () => this.step(1) }, '▶'),
        el('button', { className: 'btn', onclick: () => this.flip() }, '⇅')
      ),
      el('div', { className: 'row' }, this.fenInput, el('button', { className: 'btn small', onclick: () => this.loadFen() }, 'Cargar')),
      el('div', { className: 'row' }, this.gameSelect, el('button', { className: 'btn small', onclick: () => this.loadGame() }, 'Cargar')),
      el(
        'div',
        { className: 'muted', style: 'font-size:12px' },
        'Mueve las piezas y dibuja flechas con clic derecho (Shift = rojo, Ctrl = amarillo, Alt = azul; clic derecho en una casilla = círculo). Los alumnos lo ven en directo.'
      )
    );
    this.coachBox = el(
      'div',
      { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      this.startBtn,
      this.addr,
      this.students,
      this.coachControls
    );

    // Viewer section
    this.hostInput = el('input', { className: 'field', placeholder: 'IP del entrenador o alumno' });
    this.portInput = el('input', { className: 'field', value: String(DEFAULT_PORT), style: 'width:90px' });
    this.connectBtn = el('button', { className: 'btn primary', onclick: () => this.toggleViewer() }, 'Conectar');
    this.evalToggle = el('input', { type: 'checkbox', checked: true, onchange: () => this.applyEvalSetting() });
    this.viewStatus = el('div', { className: 'feedback' }, 'Escribe la IP de quien quieres ver.');
    this.moveText = el('div', { className: 'move-list-text', style: 'display:none' });
    this.viewerBox = el(
      'div',
      { className: 'card', style: 'display:none;flex-direction:column;gap:8px' },
      el('div', { className: 'row' }, this.hostInput, this.portInput),
      this.connectBtn,
      el('label', { className: 'check' }, this.evalToggle, 'Mostrar evaluación de Stockfish'),
      this.viewStatus,
      this.moveText,
      el('button', { className: 'btn small', onclick: () => this.flip() }, '⇅ Girar tablero')
    );

    this.root.append(
      el('div', { className: 'seg' }, this.segCoach, this.segViewer),
      this.coachBox,
      this.viewerBox
    );
    this.refreshCoachUi();
  }

  showRole(role) {
    this.role = role;
    this.segCoach.classList.toggle('active', role === 'coach');
    this.segViewer.classList.toggle('active', role === 'viewer');
    this.coachBox.style.display = role === 'coach' ? 'flex' : 'none';
    this.viewerBox.style.display = role === 'viewer' ? 'flex' : 'none';
    if (this.isActive) this.enterRole();
  }

  // ---------- coach ----------

  async toggleClassroom() {
    const { lan } = this.ctx;
    if (this.coachRunning) {
      this.coachRunning = false;
      lan.stopHub();
      this.ctx.lastState = null;
    } else {
      const result = await lan.startHub(DEFAULT_PORT);
      if (!result.ok) {
        this.addr.style.display = '';
        this.addr.textContent = `No se pudo abrir el puerto ${DEFAULT_PORT}: ${result.error}`;
        return;
      }
      this.coachRunning = true;
      this.sessionId = uid();
      this.syncCoach(false);
    }
    this.refreshCoachUi();
  }

  refreshCoachUi() {
    const { lan } = this.ctx;
    this.startBtn.textContent = this.coachRunning ? 'Cerrar aula' : 'Iniciar aula';
    this.startBtn.classList.toggle('danger', this.coachRunning);
    this.addr.style.display = this.coachRunning ? '' : 'none';
    if (this.coachRunning) this.addr.textContent = `Los alumnos se conectan a: ${lan.formatAddress()}`;
    this.students.innerHTML = '';
    if (this.coachRunning) {
      const list = lan.clientsWithRole('spectator');
      this.students.append(el('div', { className: 'muted' }, `Alumnos conectados: ${list.length}`));
      for (const [id, info] of list) {
        this.students.append(
          el('span', { className: 'chip', title: 'Clic para expulsar', onclick: () => lan.kick(id) }, `👁 ${info.name}`)
        );
      }
    }
    this.gameSelect.innerHTML = '';
    const games = this.ctx.modes.games?.games ?? [];
    this.gameSelect.append(el('option', { value: '' }, 'Cargar partida guardada…'));
    for (const game of games) {
      this.gameSelect.append(
        el('option', { value: game.id }, `${game.headers.White ?? '?'} vs ${game.headers.Black ?? '?'}`)
      );
    }
  }

  coachState() {
    const { board } = this.ctx;
    const history = this.model.history({ verbose: true });
    return {
      kind: 'classroom',
      gameId: this.sessionId,
      fen: this.model.fen(),
      sans: history.map((m) => m.san),
      lastMove: this.ctx.describeMove(history[history.length - 1] ?? null),
      white: `Aula de ${this.ctx.settings.name}`,
      black: '',
      result: null,
      orientation: board.flipped ? 'b' : 'w',
      shapes: board.getUserShapes(),
    };
  }

  /** Rebuilds the model at `this.index`, redraws, publishes. */
  syncCoach(animate, sound = false) {
    const chess = new Chess(this.startFen);
    let last = null;
    for (const san of this.line.slice(0, this.index)) last = chess.move(san);
    this.model = chess;
    if (this.isActive && this.role === 'coach') {
      this.ctx.chess = chess;
      this.ctx.render({ animate, lastMove: last });
      if (sound && last) this.ctx.playMoveSound(last, false);
      this.ctx.requestAnalysis();
    }
    if (this.coachRunning) this.ctx.publish(this.coachState());
  }

  reset() {
    this.startFen = new Chess().fen();
    this.line = [];
    this.index = 0;
    this.syncCoach(false);
  }

  step(delta) {
    if (this.role !== 'coach') return;
    const target = Math.max(0, Math.min(this.line.length, this.index + delta));
    if (target === this.index) return;
    this.index = target;
    this.syncCoach(true, delta === 1);
  }

  loadFen() {
    const fen = this.fenInput.value.trim();
    if (!fen) return;
    try {
      const chess = new Chess(fen);
      this.startFen = chess.fen();
    } catch {
      this.fenInput.value = '';
      this.fenInput.placeholder = 'FEN no válido';
      return;
    }
    this.line = [];
    this.index = 0;
    this.syncCoach(false);
  }

  loadGame() {
    const game = this.ctx.modes.games.games.find((g) => g.id === this.gameSelect.value);
    if (!game) return;
    this.startFen = new Chess(game.startFen).fen();
    this.line = [...game.sans];
    this.index = 0;
    this.syncCoach(false);
  }

  flip() {
    this.ctx.board.setFlipped(!this.ctx.board.flipped);
    if (this.role === 'coach' && this.coachRunning) this.ctx.publish(this.coachState());
  }

  canDrag(square) {
    if (this.role !== 'coach') return false;
    const piece = this.model.get(square);
    return !!piece && piece.color === this.model.turn();
  }

  onUserMove(from, to, promotion) {
    const move = this.ctx.chess.move({ from, to, promotion });
    if (this.line[this.index] === move.san) {
      this.index += 1;
    } else {
      this.line = this.line.slice(0, this.index);
      this.line.push(move.san);
      this.index += 1;
    }
    this.ctx.render({ animate: false, lastMove: move });
    this.ctx.playMoveSound(move, false);
    this.ctx.requestAnalysis();
    if (this.coachRunning) this.ctx.publish(this.coachState());
  }

  onShapes() {
    if (this.role === 'coach' && this.coachRunning) this.ctx.publish(this.coachState());
  }

  onKey(event) {
    if (this.role !== 'coach') return;
    if (event.key === 'ArrowLeft') this.step(-1);
    else if (event.key === 'ArrowRight') this.step(1);
    else if (event.key.toLowerCase() === 'f') this.flip();
  }

  // ---------- viewer ----------

  async toggleViewer() {
    const { lan } = this.ctx;
    if (this.viewerConnected) {
      lan.disconnect();
      this.viewerConnected = false;
      this.connectBtn.textContent = 'Conectar';
      this.setViewStatus('Desconectado.');
      return;
    }
    const host = this.hostInput.value.trim();
    if (!host) return;
    this.setViewStatus('Conectando…');
    const result = await lan.connect(host, Number(this.portInput.value) || DEFAULT_PORT, {
      role: 'spectator',
      name: this.ctx.settings.name,
    });
    if (!result.ok) {
      this.setViewStatus(`No se pudo conectar: ${result.error}`, 'bad');
      return;
    }
    this.viewerConnected = true;
    this.connectBtn.textContent = 'Desconectar';
    this.setViewStatus('Conectado. Esperando la partida…', 'ok');
  }

  setViewStatus(text, kind = '') {
    this.viewStatus.className = `feedback ${kind}`;
    this.viewStatus.textContent = text;
  }

  applyEvalSetting() {
    if (this.role !== 'viewer' || !this.isActive) return;
    this.ctx.liveAnalysis = this.evalToggle.checked;
    if (this.evalToggle.checked) this.ctx.requestAnalysis();
    else {
      this.ctx.cancelAnalysis();
      this.ctx.setEvalBar(null);
    }
  }

  /** Renders the latest state received from the remote board. */
  applyViewState(animate = true) {
    const state = this.viewState;
    if (!state || !this.isActive || this.role !== 'viewer') return;
    let chess;
    try {
      chess = new Chess(state.fen);
    } catch {
      return;
    }
    const { ctx } = this;
    const changed = state.fen !== this.lastViewFen;
    const lastMove = state.lastMove && /^[a-h][1-8]$/.test(state.lastMove.from) ? state.lastMove : null;
    ctx.chess.load(chess.fen());
    ctx.render({ animate, lastMove });
    if (state.gameId !== this.shownGameId) {
      this.shownGameId = state.gameId;
      ctx.board.setFlipped(state.orientation === 'b');
    }
    if (changed && lastMove && this.lastViewFen !== null) {
      ctx.playMoveSound({ san: String(lastMove.san ?? ''), captured: lastMove.captured, promotion: lastMove.promotion }, true);
    }
    this.lastViewFen = state.fen;
    ctx.board.setUserShapes(state.shapes ?? { arrows: [], circles: [] });
    const white = String(state.white ?? '');
    const black = String(state.black ?? '');
    const flipped = ctx.board.flipped;
    const wInfo = { name: white || 'Blancas', icon: '♔' };
    const bInfo = { name: black || (state.kind === 'classroom' ? 'Pizarra del entrenador' : 'Negras'), icon: '♚' };
    if (flipped) ctx.setPlayers(wInfo, bInfo);
    else ctx.setPlayers(bInfo, wInfo);
    const sans = Array.isArray(state.sans) ? state.sans : [];
    this.moveText.style.display = sans.length > 0 ? '' : 'none';
    this.moveText.textContent = sans
      .map((san, index) => (index % 2 === 0 ? `${index / 2 + 1}. ${String(san)}` : String(san)))
      .join(' ');
    this.moveText.scrollTop = this.moveText.scrollHeight;
    const label = state.kind === 'classroom' ? 'Aula' : 'Partida';
    this.setViewStatus(
      state.result ? `${label} terminada (${state.result}) ${state.reason ?? ''}` : `Viendo: ${label.toLowerCase()} en directo.`,
      'ok'
    );
    if (state.result && changed) play('game-end');
    if (ctx.liveAnalysis) ctx.requestAnalysis();
  }

  // ---------- network events ----------

  bindNetwork() {
    const { lan } = this.ctx;
    lan.on('hub-client', () => this.refreshCoachUi());
    lan.on('hub-left', () => this.refreshCoachUi());
    lan.on('client-message', (msg) => {
      if (!this.viewerConnected || msg.t !== 'state') return;
      this.viewState = msg;
      this.applyViewState();
    });
    lan.on('client-closed', () => {
      if (!this.viewerConnected) return;
      this.viewerConnected = false;
      this.connectBtn.textContent = 'Conectar';
      this.setViewStatus('Se perdió la conexión.', 'bad');
    });
  }

  // ---------- mode interface ----------

  enterRole() {
    const { ctx } = this;
    if (this.role === 'coach') {
      ctx.liveAnalysis = true;
      ctx.board.setInteractive(true);
      this.syncCoach(false);
      this.ctx.setPlayers({ name: 'Alumnos', icon: '👥' }, { name: `Aula de ${ctx.settings.name}`, icon: '🎓' });
    } else {
      ctx.chess = ctx.baseChess;
      ctx.liveAnalysis = this.evalToggle.checked;
      ctx.cancelAnalysis();
      ctx.setEvalBar(null);
      ctx.board.setInteractive(false);
      ctx.board.setArrows([]);
      if (this.viewState) {
        this.lastViewFen = null;
        this.applyViewState(false);
      } else {
        ctx.chess.reset();
        ctx.render({ animate: false, lastMove: null });
        ctx.setPlayers({ name: 'Rival' }, { name: 'Tú' });
      }
    }
  }

  activate() {
    this.refreshCoachUi();
    this.enterRole();
  }

  deactivate() {
    this.ctx.chess = this.ctx.baseChess;
    this.ctx.liveAnalysis = true;
    this.ctx.cancelAnalysis();
    this.ctx.board.setInteractive(true);
  }

  onEngineReady() {
    if (this.ctx.liveAnalysis) this.ctx.requestAnalysis();
  }
}
