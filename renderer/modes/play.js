import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';
import { play } from '../core/sounds.js';
import { el, uid } from '../core/util.js';

const DEFAULT_PORT = 8765;
// Minimum time the computer "thinks"; this is also the window the user has to queue premoves.
const RESPONSE_SPEEDS = [
  { name: 'Respuesta rápida (0.5 s)', ms: 500 },
  { name: 'Respuesta normal (1.5 s)', ms: 1500 },
  { name: 'Respuesta lenta (3 s)', ms: 3000 },
];

export const LEVELS = [
  { name: 'Principiante (~800)', skill: 0, depth: 1 },
  { name: 'Fácil (~1000)', skill: 3, depth: 2 },
  { name: 'Aficionado (~1350)', elo: 1350, movetime: 250 },
  { name: 'Club (~1600)', elo: 1600, movetime: 400 },
  { name: 'Avanzado (~1900)', elo: 1900, movetime: 600 },
  { name: 'Experto (~2200)', elo: 2200, movetime: 800 },
  { name: 'Maestro (~2600)', elo: 2600, movetime: 1000 },
  { name: 'Máximo (Stockfish)', elo: null, skill: 20, movetime: 1500 },
];

// Lichess's Board API only accepts rapid or slower seeks (estimated time >= 8 min).
const TIME_CONTROLS = ['8+0', '10+0', '10+5', '15+0', '15+10', '20+0', '30+0', '30+20'];

const LICHESS_END_REASONS = {
  mate: 'Jaque mate',
  resign: 'Rendición',
  stalemate: 'Rey ahogado',
  timeout: 'Tiempo agotado',
  outoftime: 'Tiempo agotado',
  draw: 'Tablas',
  aborted: 'Partida abortada',
  noStart: 'La partida no empezó',
  cheat: 'Violación de reglas',
  variantEnd: 'Final de variante',
  unknownFinish: 'Partida terminada',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const uciOf = (move) => `${move.from}${move.to}${move.promotion ?? ''}`;

/** FEN with the side to move forced (used to validate premoves as if the opponent passed). */
function withTurn(fen, color) {
  const parts = fen.split(' ');
  parts[1] = color;
  parts[3] = '-';
  return parts.join(' ');
}

/** "Jugar" tab: Stockfish levels, people on the LAN, and real players on Lichess. */
export class PlayMode {
  constructor(ctx, root) {
    this.ctx = ctx;
    this.root = root;
    this.model = new Chess();
    this.kind = null; // 'computer' | 'human' | 'lichess'
    this.role = null; // human games: 'host' | 'guest'
    this.myColor = 'w';
    this.result = null;
    this.reason = '';
    this.thinking = false;
    this.token = 0;
    this.levelIndex = 3;
    this.speedIndex = 1;
    this.opponentName = 'Rival';
    this.gameId = uid();
    this.peerId = null;
    this.pendingColor = null;
    this.peerGone = false;
    this.section = 'computer';
    this.premoves = [];
    this.lichessGame = null; // { id, white, black, startFen }
    this.seeking = false;
    this.drawOffered = false;
    this.clock = { w: null, b: null, stamp: 0, running: false };
    this.clockTimer = null;
    this.build();
    this.bindNetwork();
    this.bindLichess();
  }

  get isActive() {
    return this.ctx.activeMode === this;
  }

  get playing() {
    return this.kind !== null && this.result === null;
  }

  // ---------- layout ----------

  build() {
    const { ctx } = this;
    this.segComputer = el('button', { className: 'active', onclick: () => this.showSection('computer') }, 'Computadora');
    this.segHuman = el('button', { onclick: () => this.showSection('human') }, 'Red local');
    this.segLichess = el('button', { onclick: () => this.showSection('lichess') }, 'Lichess');

    this.levelSelect = el(
      'select',
      { className: 'field', onchange: () => (this.levelIndex = Number(this.levelSelect.value)) },
      LEVELS.map((level, index) => el('option', { value: index, selected: index === this.levelIndex }, level.name))
    );
    this.colorSelect = el(
      'select',
      { className: 'field' },
      el('option', { value: 'r' }, 'Color: aleatorio'),
      el('option', { value: 'w' }, 'Color: blancas'),
      el('option', { value: 'b' }, 'Color: negras')
    );
    this.speedSelect = el(
      'select',
      { className: 'field', onchange: () => (this.speedIndex = Number(this.speedSelect.value)) },
      RESPONSE_SPEEDS.map((speed, index) => el('option', { value: index, selected: index === this.speedIndex }, speed.name))
    );
    this.computerBox = el(
      'div',
      { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      this.levelSelect,
      this.colorSelect,
      this.speedSelect,
      (this.premoveHint = el('div', { className: 'muted', style: 'font-size:12px' }, 'Mientras la computadora piensa puedes arrastrar tus piezas para encadenar premoves.')),
      el('button', { className: 'btn primary', onclick: () => this.startComputer() }, 'Jugar contra la computadora')
    );

    this.hostColor = el(
      'select',
      { className: 'field' },
      el('option', { value: 'r' }, 'Mi color: aleatorio'),
      el('option', { value: 'w' }, 'Mi color: blancas'),
      el('option', { value: 'b' }, 'Mi color: negras')
    );
    this.hostInput = el('input', { className: 'field', placeholder: 'IP del anfitrión (ej. 192.168.1.20)' });
    this.portInput = el('input', { className: 'field', value: String(DEFAULT_PORT), style: 'width:90px' });
    this.humanBox = el(
      'div',
      { className: 'card', style: 'display:none;flex-direction:column;gap:8px' },
      el('h3', {}, 'Crear partida'),
      this.hostColor,
      el('button', { className: 'btn primary', onclick: () => this.hostGame() }, 'Crear y esperar rival'),
      el('h3', { style: 'margin-top:6px' }, 'Unirme a una partida'),
      el('div', { className: 'row' }, this.hostInput, this.portInput),
      el('button', { className: 'btn', onclick: () => this.joinGame() }, 'Unirme')
    );

    this.timeSelect = el(
      'select',
      { className: 'field' },
      TIME_CONTROLS.map((tc) => el('option', { value: tc, selected: tc === '10+0' }, `${tc} (${this.categoryOf(tc)})`))
    );
    this.ratedToggle = el('input', { type: 'checkbox' });
    this.lichessColor = el(
      'select',
      { className: 'field' },
      el('option', { value: 'random' }, 'Color: aleatorio'),
      el('option', { value: 'white' }, 'Color: blancas'),
      el('option', { value: 'black' }, 'Color: negras')
    );
    this.lichessAccount = el('div');
    this.seekBtn = el('button', { className: 'btn primary', onclick: () => this.toggleSeek() }, 'Buscar rival en Lichess');
    this.lichessBox = el(
      'div',
      { className: 'card', style: 'display:none;flex-direction:column;gap:8px' },
      this.lichessAccount,
      this.timeSelect,
      this.lichessColor,
      el('label', { className: 'check' }, this.ratedToggle, 'Partida puntuada'),
      el('div', { className: 'muted', style: 'font-size:12px' }, 'Lichess solo permite buscar partidas rápidas o más lentas (8+ minutos) desde aplicaciones externas.'),
      this.seekBtn
    );

    this.blindToggle = el('input', { type: 'checkbox', onchange: () => this.updateBlind() });
    this.blindInput = el('input', {
      className: 'field',
      placeholder: 'Escribe tu jugada (ej. e4, Cf3, O-O) y pulsa Enter',
      style: 'display:none',
      onkeydown: (event) => {
        if (event.key === 'Enter') this.submitBlindMove();
      },
    });
    this.peekBtn = el('button', { className: 'btn', style: 'display:none' }, '👁 Ver piezas (mantén pulsado)');
    for (const type of ['pointerdown', 'pointerup', 'pointerleave']) {
      this.peekBtn.addEventListener(type, () => {
        this.peeking = type === 'pointerdown';
        this.updateBlind();
      });
    }
    this.blindBox = el(
      'div',
      { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      el('label', { className: 'check' }, this.blindToggle, 'Jugar a ciegas (ocultar las piezas)'),
      el(
        'div',
        { className: 'muted', style: 'font-size:12px' },
        'Las piezas desaparecen durante la partida. Mueve haciendo clic o arrastrando desde la casilla, o escribiendo la jugada. Al terminar se muestran.'
      ),
      this.blindInput,
      this.peekBtn
    );

    this.status = el('div', { className: 'feedback' }, 'Elige un modo y empieza una partida.');
    this.moveText = el('div', { className: 'move-list-text', style: 'display:none' });
    this.resignBtn = el('button', { className: 'btn', onclick: () => this.resign() }, '🏳 Rendirse');
    this.drawBtn = el('button', { className: 'btn', style: 'display:none', onclick: () => this.offerDraw() }, '½ Tablas');
    this.undoBtn = el('button', { className: 'btn', onclick: () => this.undo() }, '↶ Deshacer');
    this.rematchBtn = el('button', { className: 'btn', style: 'display:none', onclick: () => this.rematch() }, '↻ Revancha');
    this.analyzeBtn = el('button', { className: 'btn', onclick: () => this.analyze() }, '🔍 Analizar partida');
    this.premoveBtn = el('button', { className: 'btn', style: 'display:none', onclick: () => this.clearPremoves() }, '✖ Cancelar premoves (Esc)');

    this.shareAddr = el('div', { className: 'addr', style: 'display:none' });
    this.shareViewers = el('div');
    this.shareBtn = el('button', { className: 'btn', onclick: () => this.toggleShare() }, 'Compartir mi partida');

    this.root.append(
      el('div', { className: 'seg' }, this.segComputer, this.segHuman, this.segLichess),
      this.computerBox,
      this.humanBox,
      this.lichessBox,
      this.blindBox,
      this.status,
      el('div', { className: 'row grow' }, this.resignBtn, this.drawBtn, this.undoBtn, this.rematchBtn, this.analyzeBtn),
      this.premoveBtn,
      this.moveText,
      el(
        'div',
        { className: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
        el('h3', {}, 'Entrenador'),
        el(
          'div',
          { className: 'muted', style: 'font-size:12px' },
          'Activa esto para que tu entrenador se conecte a tu IP y vea tu partida en directo (contra la computadora, una persona o Lichess).'
        ),
        this.shareBtn,
        this.shareAddr,
        this.shareViewers
      )
    );
    this.refreshLichessBox();
    this.refreshControls();
  }

  categoryOf(tc) {
    const [minutes, inc] = tc.split('+').map(Number);
    const estimated = minutes * 60 + inc * 40;
    if (estimated < 180) return 'Bullet';
    if (estimated < 480) return 'Blitz';
    if (estimated < 1500) return 'Rápida';
    return 'Clásica';
  }

  showSection(name) {
    this.section = name;
    this.segComputer.classList.toggle('active', name === 'computer');
    this.segHuman.classList.toggle('active', name === 'human');
    this.segLichess.classList.toggle('active', name === 'lichess');
    this.computerBox.style.display = name === 'computer' ? 'flex' : 'none';
    this.humanBox.style.display = name === 'human' ? 'flex' : 'none';
    this.lichessBox.style.display = name === 'lichess' ? 'flex' : 'none';
    if (name === 'lichess') this.refreshLichessBox();
  }

  // ---------- helpers ----------

  myName() {
    return this.ctx.settings.name || 'Jugador';
  }

  opponentLabel() {
    return this.kind === 'computer' ? `Stockfish · ${LEVELS[this.levelIndex].name}` : this.opponentName;
  }

  /** Name / rating / title shown for a colour. */
  playerInfo(color) {
    if (this.kind === 'lichess' && this.lichessGame) {
      const side = color === 'w' ? this.lichessGame.white : this.lichessGame.black;
      return { name: side.name, rating: side.rating, title: side.title, icon: color === this.myColor ? '🎓' : '♟' };
    }
    if (color === this.myColor) return { name: this.myName(), icon: '🎓' };
    return { name: this.kind ? this.opponentLabel() : 'Rival', icon: this.kind === 'computer' ? '🤖' : '♟' };
  }

  names() {
    const label = (info) => `${info.title ? `${info.title} ` : ''}${info.name}`;
    return { white: label(this.playerInfo('w')), black: label(this.playerInfo('b')) };
  }

  lastMoveObj() {
    const history = this.model.history({ verbose: true });
    return history[history.length - 1] ?? null;
  }

  setStatus(text, kind = '') {
    this.status.className = `feedback ${kind}`;
    this.status.textContent = text;
  }

  refreshStatus() {
    if (this.kind === null) return;
    if (this.result) {
      if (this.result === '*') {
        this.setStatus(this.reason || 'Partida terminada');
        return;
      }
      const winner = this.result === '1/2-1/2' ? 'Tablas' : this.result === '1-0' ? 'Ganan las blancas' : 'Ganan las negras';
      const mine = this.result === (this.myColor === 'w' ? '1-0' : '0-1');
      const kind = this.result === '1/2-1/2' ? '' : mine ? 'ok' : 'bad';
      this.setStatus(`${winner} (${this.result})${this.reason ? ` — ${this.reason}` : ''}`, kind);
      return;
    }
    if (this.pendingColor) {
      this.setStatus(`Esperando rival… Dile que se una a: ${this.ctx.lan.formatAddress()}`);
    } else if (this.kind === 'human' && this.peerGone) {
      this.setStatus('El rival se desconectó.', 'bad');
    } else if (this.thinking) {
      this.setStatus('La computadora está pensando…');
    } else if (this.drawOffered) {
      this.setStatus('Tu rival ofrece tablas. Pulsa «Tablas» para aceptar.');
    } else if (this.model.turn() === this.myColor) {
      this.setStatus(this.model.inCheck() ? 'Tu turno — estás en jaque.' : 'Tu turno.', 'ok');
    } else {
      this.setStatus(this.premoves.length > 0 ? `Turno del rival… (${this.premoves.length} premove${this.premoves.length > 1 ? 's' : ''})` : 'Turno del rival…');
    }
  }

  refreshControls() {
    const human = this.kind === 'human';
    const lichessGame = this.kind === 'lichess';
    const historyLength = this.model.history().length;
    this.resignBtn.disabled = !this.playing || this.pendingColor !== null;
    this.resignBtn.textContent = lichessGame && historyLength < 2 ? '✖ Abortar' : '🏳 Rendirse';
    this.drawBtn.style.display = lichessGame && this.playing ? '' : 'none';
    this.drawBtn.textContent = this.drawOffered ? '½ Aceptar tablas' : '½ Ofrecer tablas';
    this.undoBtn.style.display = this.kind === 'computer' ? '' : 'none';
    this.undoBtn.disabled = !this.playing || this.thinking || historyLength === 0;
    this.rematchBtn.style.display = human && this.role === 'host' && this.result && this.peerId !== null ? '' : 'none';
    this.analyzeBtn.disabled = historyLength === 0;
    this.updateBlind();
    this.premoveBtn.style.display = this.premoves.length > 0 ? '' : 'none';
    const sans = this.model.history();
    this.moveText.style.display = sans.length > 0 ? '' : 'none';
    this.moveText.textContent = sans
      .map((san, index) => (index % 2 === 0 ? `${index / 2 + 1}. ${san}` : san))
      .join(' ');
    this.moveText.scrollTop = this.moveText.scrollHeight;
  }

  /** Redraws the board from the model (plus pending premoves). */
  renderModel({ animate = false, lastMove = this.lastMoveObj() } = {}) {
    if (!this.isActive) return;
    this.ctx.render({ animate, lastMove });
    this.showPremoves();
  }

  /** Re-renders everything that depends on the model. */
  refreshAll({ animate = false } = {}) {
    if (this.isActive) {
      this.renderModel({ animate });
      this.ctx.board.setFlipped(this.myColor === 'b');
      const mine = this.playerInfo(this.myColor);
      const theirs = this.playerInfo(this.myColor === 'w' ? 'b' : 'w');
      this.ctx.setPlayers(theirs, mine);
      this.updateClocks();
    }
    this.refreshStatus();
    this.refreshControls();
  }

  // ---------- game lifecycle ----------

  resetGame(kind) {
    this.token += 1;
    this.thinking = false;
    this.kind = kind;
    this.result = null;
    this.reason = '';
    this.peerGone = false;
    this.drawOffered = false;
    this.premoves = [];
    this.gameId = uid();
    this.model.reset();
    this.stopClock();
    this.ctx.engine.stop();
  }

  pickColor(choice) {
    return choice === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : choice;
  }

  startComputer() {
    this.leaveNetworkGame();
    this.resetGame('computer');
    this.role = null;
    this.lichessGame = null;
    this.myColor = this.pickColor(this.colorSelect.value);
    this.begin();
  }

  begin() {
    play('game-start');
    this.refreshAll();
    this.sendState();
    if (this.kind === 'computer' && this.model.turn() !== this.myColor) this.computerMove();
  }

  /** Disconnects from any human game (as host: drops the peer; as guest: closes the connection). */
  leaveNetworkGame() {
    if (this.kind === 'human') {
      if (this.role === 'guest') this.ctx.lan.disconnect();
      else if (this.peerId !== null) this.ctx.lan.kick(this.peerId);
    }
    this.peerId = null;
    this.pendingColor = null;
  }

  // ---------- input (moves and premoves) ----------

  canDrag(square) {
    if (!this.playing || this.pendingColor || this.peerGone) return false;
    // Premoves are an opt-in setting: off, the pieces cannot be moved before your turn.
    if (this.model.turn() !== this.myColor && !this.ctx.settings.premoves) return false;
    if (this.model.turn() === this.myColor && this.thinking) return false;
    const chess = this.model.turn() === this.myColor ? this.model : this.hypothetical();
    const piece = chess?.get(square);
    return !!piece && piece.color === this.myColor;
  }

  /** Piece currently displayed on a square (premoves included). */
  pieceAt(square) {
    const chess = this.model.turn() === this.myColor ? this.model : this.hypothetical();
    return chess?.get(square) ?? null;
  }

  legalTargets(square) {
    const chess = this.model.turn() === this.myColor ? this.model : this.hypothetical();
    return chess ? chess.moves({ square, verbose: true }).map((m) => m.to) : [];
  }

  onUserMove(from, to, promotion) {
    if (this.model.turn() !== this.myColor) {
      this.addPremove(from, to, promotion);
      return;
    }
    // The board only offers legal targets, so this cannot throw.
    const move = this.model.move({ from, to, promotion });
    this.afterMove(move, 'local');
  }

  /**
   * Position after all queued premoves, as if the opponent had passed each time.
   * Premoves that can no longer be applied are dropped. Returns null if the base position is unusable.
   */
  hypothetical() {
    let chess;
    try {
      chess = new Chess(withTurn(this.model.fen(), this.myColor));
    } catch {
      return null;
    }
    const kept = [];
    for (const pm of this.premoves) {
      try {
        chess.move({ from: pm.from, to: pm.to, promotion: pm.promotion });
        kept.push(pm);
        chess = new Chess(withTurn(chess.fen(), this.myColor));
      } catch {
        break;
      }
    }
    if (kept.length !== this.premoves.length) this.premoves = kept;
    return chess;
  }

  addPremove(from, to, promotion) {
    this.premoves.push({ from, to, promotion });
    this.showPremoves();
    this.refreshStatus();
    this.refreshControls();
  }

  clearPremoves() {
    if (this.premoves.length === 0) return;
    this.premoves = [];
    this.showPremoves();
    this.refreshStatus();
    this.refreshControls();
  }

  /** Draws queued premoves on the board (moved pieces + red squares + arrows). */
  showPremoves() {
    if (!this.isActive) return;
    const { board } = this.ctx;
    if (this.premoves.length === 0) {
      board.setMarks({});
      board.setArrows([]);
      return;
    }
    const chess = this.hypothetical();
    if (chess) board.setPosition(chess.board(), { animate: false });
    const marks = {};
    for (const pm of this.premoves) {
      marks[pm.from] = 'premove';
      marks[pm.to] = 'premove';
    }
    board.setMarks(marks);
    board.setArrows(this.premoves.map((pm) => ({ from: pm.from, to: pm.to, color: '#eb6150', opacity: 0.6 })));
  }

  /** Runs the first queued premove if it is legal now; otherwise drops them all. */
  tryPremove() {
    if (this.premoves.length === 0 || !this.playing || this.model.turn() !== this.myColor) return;
    const [next, ...rest] = this.premoves;
    const legal = this.model
      .moves({ verbose: true })
      .find((m) => m.from === next.from && m.to === next.to && (m.promotion ?? null) === (next.promotion ?? null));
    this.premoves = legal ? rest : [];
    if (!legal) {
      this.showPremoves();
      this.refreshStatus();
      this.refreshControls();
      return;
    }
    const move = this.model.move({ from: next.from, to: next.to, promotion: next.promotion });
    this.afterMove(move, 'local');
  }

  afterMove(move, source) {
    if (this.isActive) {
      this.renderModel({ animate: source === 'remote', lastMove: move });
      this.ctx.playMoveSound(move, source === 'remote');
    }
    this.checkEnd();
    if (source === 'local' && this.kind === 'human' && this.role === 'guest') {
      this.ctx.lan.clientSend({ t: 'move', from: move.from, to: move.to, promotion: move.promotion ?? undefined });
    }
    if (source === 'local' && this.kind === 'lichess' && this.lichessGame) {
      this.sendLichessMove(move);
    }
    this.sendState();
    this.refreshStatus();
    this.refreshControls();
    if (this.kind === 'lichess') this.syncClockOwner();
    if (this.kind === 'computer' && this.playing && this.model.turn() !== this.myColor) {
      this.computerMove();
    }
    if (source === 'remote') this.tryPremove();
  }

  checkEnd() {
    if (this.result || !this.model.isGameOver() || this.kind === 'lichess') return;
    if (this.model.isCheckmate()) {
      this.setResult(this.model.turn() === 'w' ? '0-1' : '1-0', 'Jaque mate');
    } else if (this.model.isStalemate()) {
      this.setResult('1/2-1/2', 'Rey ahogado');
    } else if (this.model.isInsufficientMaterial()) {
      this.setResult('1/2-1/2', 'Material insuficiente');
    } else if (this.model.isThreefoldRepetition()) {
      this.setResult('1/2-1/2', 'Triple repetición');
    } else {
      this.setResult('1/2-1/2', 'Regla de los 50 movimientos');
    }
  }

  setResult(result, reason) {
    if (this.result) return;
    this.result = result;
    this.reason = reason;
    this.thinking = false;
    this.token += 1;
    this.premoves = [];
    this.stopClock();
    this.ctx.engine.configure({});
    if (this.isActive) {
      play('game-end');
      this.showPremoves();
    }
    this.recordForProfile();
    this.refreshStatus();
    this.refreshControls();
  }

  /** Hands a finished rated Lichess game to the player profile. */
  recordForProfile() {
    const game = this.lichessGame;
    if (this.kind !== 'lichess' || !game) return;
    const mine = this.myColor === 'w' ? game.white : game.black;
    const theirs = this.myColor === 'w' ? game.black : game.white;
    this.ctx.profile.recordLichessGame({
      id: game.id,
      ts: Date.now(),
      color: this.myColor,
      startFen: game.startFen,
      ucis: this.model.history({ verbose: true }).map(uciOf),
      result: this.result,
      rated: game.rated,
      speed: game.speed,
      myRating: mine.rating,
      oppRating: theirs.rating,
      opponent: theirs.name,
    });
  }

  resign() {
    if (!this.playing) return;
    if (this.kind === 'lichess' && this.lichessGame) {
      if (this.model.history().length < 2) this.ctx.lichess.abort(this.lichessGame.id);
      else this.ctx.lichess.resign(this.lichessGame.id);
      return; // The game stream reports the final status.
    }
    const result = this.myColor === 'w' ? '0-1' : '1-0';
    if (this.kind === 'human' && this.role === 'guest') {
      this.ctx.lan.clientSend({ t: 'resign' });
    }
    this.setResult(result, 'Rendición');
    this.sendState();
  }

  undo() {
    if (this.kind !== 'computer' || !this.playing || this.thinking) return;
    this.premoves = [];
    const count = this.model.turn() === this.myColor ? 2 : 1;
    for (let i = 0; i < count && this.model.history().length > 0; i += 1) this.model.undo();
    this.refreshAll();
    this.sendState();
    if (this.model.turn() !== this.myColor) this.computerMove();
  }

  analyze() {
    const sans = this.model.history();
    if (sans.length === 0) return;
    const { white, black } = this.names();
    const now = new Date();
    const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    const headers = { Event: 'Partida en la aplicación', Date: date, White: white, Black: black, Result: this.result ?? '*' };
    if (this.kind === 'lichess' && this.lichessGame) {
      headers.Event = 'Partida en Lichess';
      headers.Site = `https://lichess.org/${this.lichessGame.id}`;
      if (this.lichessGame.white.rating) headers.WhiteElo = String(this.lichessGame.white.rating);
      if (this.lichessGame.black.rating) headers.BlackElo = String(this.lichessGame.black.rating);
    }
    const game = this.ctx.modes.games.addGame({ headers, sans });
    this.ctx.modes.analysis.loadGame(game);
    this.ctx.switchTab('analysis');
  }

  /** Hides the pieces while a game is running if blindfold play is on. */
  updateBlind() {
    const enabled = this.blindToggle.checked;
    const hidden = enabled && this.isActive && this.playing && !this.peeking;
    document.getElementById('board').classList.toggle('blindfold', hidden);
    this.blindInput.style.display = enabled ? '' : 'none';
    this.peekBtn.style.display = enabled ? '' : 'none';
  }

  /** Plays the move typed in blindfold mode (Spanish piece letters R D T A C, or English). */
  submitBlindMove() {
    const text = this.blindInput.value.trim();
    if (!text) return;
    if (!this.playing || this.model.turn() !== this.myColor) {
      this.setStatus('No es tu turno: espera la jugada del rival.', 'bad');
      return;
    }
    const clean = (value) => value.replace(/[+#!?x:\s-]/g, '').replace(/0/g, 'O').replace(/=/g, '');
    const spanish = text.replace(/^[RDTAC]/, (letter) => ({ R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N' })[letter]).replace(/[DTAC]$/, (letter) => ({ D: 'Q', T: 'R', A: 'B', C: 'N' })[letter]);
    const wanted = new Set([clean(spanish), clean(text)]);
    const moves = this.model.moves({ verbose: true });
    const match = moves.find((m) => wanted.has(clean(m.san)) || wanted.has(m.from + m.to + (m.promotion ?? '')));
    if (!match) {
      this.setStatus(`«${text}» no es una jugada legal ahora. Prueba con otra.`, 'bad');
      return;
    }
    this.blindInput.value = '';
    this.onUserMove(match.from, match.to, match.promotion);
  }

  onKey(event) {
    if (event.key === 'Escape') this.clearPremoves();
  }

  // ---------- computer ----------

  async computerMove() {
    if (this.thinking || !this.playing || this.model.turn() === this.myColor) return;
    if (!this.ctx.engine.ready) {
      setTimeout(() => this.computerMove(), 800);
      return;
    }
    this.thinking = true;
    const token = this.token;
    this.refreshStatus();
    this.refreshControls();
    const level = LEVELS[this.levelIndex];
    this.ctx.engine.configure({ elo: level.elo ?? null, skill: level.skill ?? 20 });
    const started = Date.now();
    const result = await this.ctx.engine.analyze(this.model.fen(), {
      depth: level.depth ?? 12,
      movetime: level.movetime ?? null,
    });
    const remaining = RESPONSE_SPEEDS[this.speedIndex].ms - (Date.now() - started);
    if (remaining > 0) await sleep(remaining);
    if (token !== this.token) return;
    this.thinking = false;
    if (!this.playing || this.model.turn() === this.myColor || !result.best) {
      this.refreshStatus();
      return;
    }
    const best = result.best;
    let move = null;
    try {
      move = this.model.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] });
    } catch {
      move = null;
    }
    if (move) this.afterMove(move, 'remote');
  }

  // ---------- human games over the LAN ----------

  async hostGame() {
    this.leaveNetworkGame();
    this.resetGame('human');
    this.role = 'host';
    this.lichessGame = null;
    this.peerGone = false;
    const started = await this.ctx.lan.startHub(DEFAULT_PORT);
    if (!started.ok) {
      this.kind = null;
      this.setStatus(`No se pudo abrir el puerto ${DEFAULT_PORT}: ${started.error}`, 'bad');
      return;
    }
    this.pendingColor = this.pickColor(this.hostColor.value);
    this.myColor = this.pendingColor;
    this.opponentName = 'Rival';
    this.refreshAll();
    this.refreshShare();
  }

  async joinGame() {
    const host = this.hostInput.value.trim();
    if (!host) {
      this.setStatus('Escribe la IP del anfitrión.', 'bad');
      return;
    }
    this.leaveNetworkGame();
    this.resetGame('human');
    this.role = 'guest';
    this.lichessGame = null;
    this.pendingColor = null;
    this.setStatus('Conectando…');
    const result = await this.ctx.lan.connect(host, Number(this.portInput.value) || DEFAULT_PORT, {
      role: 'player',
      name: this.myName(),
    });
    if (!result.ok) {
      this.kind = null;
      this.setStatus(`No se pudo conectar: ${result.error}`, 'bad');
      return;
    }
    this.setStatus('Conectado. Esperando a que el anfitrión inicie la partida…');
  }

  rematch() {
    if (this.role !== 'host' || this.peerId === null) return;
    const theirColor = this.myColor;
    this.resetGame('human');
    this.myColor = theirColor === 'w' ? 'b' : 'w';
    this.startHostedGame();
  }

  startHostedGame() {
    this.ctx.lan.hubSend(this.peerId, {
      t: 'game-start',
      color: this.myColor === 'w' ? 'b' : 'w',
      hostName: this.myName(),
      gameId: this.gameId,
    });
    this.begin();
  }

  bindNetwork() {
    const { lan } = this.ctx;
    lan.on('hub-client', (id, info) => {
      this.refreshShare();
      if (info.role !== 'player') return;
      if (this.kind === 'human' && this.role === 'host' && this.pendingColor && this.peerId === null) {
        this.peerId = id;
        this.opponentName = info.name;
        this.pendingColor = null;
        this.startHostedGame();
      } else {
        lan.hubSend(id, { t: 'reject', reason: 'No hay una partida disponible en este equipo.' });
        setTimeout(() => lan.kick(id), 300);
      }
    });
    lan.on('hub-left', (id) => {
      this.refreshShare();
      if (id === this.peerId) {
        this.peerId = null;
        this.peerGone = true;
        this.refreshStatus();
        this.refreshControls();
      }
    });
    lan.on('hub-message', (id, msg) => {
      if (id !== this.peerId || this.kind !== 'human' || this.role !== 'host') return;
      if (msg.t === 'move' && this.playing && this.model.turn() !== this.myColor) {
        let move = null;
        try {
          move = this.model.move({ from: msg.from, to: msg.to, promotion: msg.promotion });
        } catch {
          move = null;
        }
        if (move) this.afterMove(move, 'remote');
        else this.sendState();
      } else if (msg.t === 'resign' && this.playing) {
        this.setResult(this.myColor === 'w' ? '1-0' : '0-1', 'Rendición del rival');
        this.sendState();
      }
    });
    lan.on('client-message', (msg) => {
      if (this.kind !== 'human' || this.role !== 'guest') return;
      if (msg.t === 'game-start') {
        this.model.reset();
        this.result = null;
        this.reason = '';
        this.premoves = [];
        this.gameId = String(msg.gameId ?? uid());
        this.myColor = msg.color === 'b' ? 'b' : 'w';
        this.opponentName = String(msg.hostName ?? 'Anfitrión').slice(0, 30);
        this.begin();
      } else if (msg.t === 'state') {
        this.applyRemoteState(msg);
      } else if (msg.t === 'reject') {
        this.kind = null;
        this.setStatus(String(msg.reason ?? 'Conexión rechazada.'), 'bad');
      }
    });
    lan.on('client-closed', () => {
      if (this.kind === 'human' && this.role === 'guest') {
        this.peerGone = true;
        this.refreshStatus();
        this.refreshControls();
      }
    });
  }

  /** Guest side: bring the local model in line with the host's authoritative state. */
  applyRemoteState(msg) {
    if (!Array.isArray(msg.sans)) return;
    const local = this.model.history();
    const prefixMatches = local.every((san, index) => msg.sans[index] === san);
    if (prefixMatches && msg.sans.length === local.length + 1) {
      const move = this.model.move(msg.sans[local.length]);
      this.afterMove(move, 'remote');
    } else if (!(prefixMatches && msg.sans.length === local.length)) {
      const chess = new Chess();
      try {
        for (const san of msg.sans) chess.move(san);
      } catch {
        return;
      }
      this.replaceModel(chess);
      this.refreshAll();
    }
    if (msg.result && !this.result) this.setResult(String(msg.result), String(msg.reason ?? ''));
  }

  replaceModel(chess) {
    this.model = chess;
    if (this.isActive) this.ctx.chess = chess;
  }

  // ---------- Lichess ----------

  refreshLichessBox() {
    const { lichess } = this.ctx;
    this.lichessAccount.innerHTML = '';
    if (lichess.loggedIn) {
      const acc = lichess.account;
      this.lichessAccount.append(
        el('div', {}, '♞ ', el('b', {}, `${acc.title ? `${acc.title} ` : ''}${acc.username}`)),
        el('div', { className: 'muted', style: 'font-size:12px' }, lichess.ratingsText())
      );
      this.seekBtn.disabled = false;
    } else {
      this.lichessAccount.append(
        el('div', { className: 'muted' }, 'Para jugar contra personas reales de Lichess inicia sesión.'),
        el('button', { className: 'btn small', onclick: () => document.getElementById('settingsBtn').click() }, '⚙ Abrir configuración')
      );
      this.seekBtn.disabled = true;
    }
    this.seekBtn.textContent = this.seeking ? '✖ Cancelar búsqueda' : 'Buscar rival en Lichess';
  }

  toggleSeek() {
    const { lichess } = this.ctx;
    if (this.seeking) {
      lichess.cancelSeek();
      this.seeking = false;
      this.refreshLichessBox();
      this.setStatus('Búsqueda cancelada.');
      return;
    }
    if (!lichess.loggedIn) return;
    if (this.kind === 'lichess' && this.playing) {
      this.setStatus('Ya tienes una partida de Lichess en curso.', 'bad');
      return;
    }
    const [time, increment] = this.timeSelect.value.split('+').map(Number);
    this.seeking = true;
    lichess.seek({ time, increment, rated: this.ratedToggle.checked, color: this.lichessColor.value });
    this.refreshLichessBox();
    this.setStatus(`Buscando rival (${this.timeSelect.value})…`);
  }

  bindLichess() {
    const { lichess } = this.ctx;
    lichess.on('account', () => this.refreshLichessBox());
    lichess.on('event', (event) => {
      if (event.type === 'gameStart' && event.game?.gameId) {
        if (this.kind === 'lichess' && this.playing && this.lichessGame?.id !== event.game.gameId) return;
        this.seeking = false;
        this.refreshLichessBox();
        lichess.openGame(event.game.gameId);
      }
    });
    lichess.on('seek-end', () => {
      if (this.seeking) {
        this.seeking = false;
        this.refreshLichessBox();
      }
    });
    lichess.on('error', (message) => {
      if (this.seeking) {
        this.seeking = false;
        this.refreshLichessBox();
      }
      const friendly = message.includes('Invalid time control')
        ? 'Lichess solo acepta partidas rápidas o más lentas (8+ minutos) desde aplicaciones externas. Elige otro ritmo.'
        : `Lichess: ${message}`;
      if (this.isActive) this.setStatus(friendly, 'bad');
    });
    lichess.on('game', ({ id, data }) => this.onLichessGame(id, data));
  }

  onLichessGame(id, data) {
    if (data.type === 'gameFull') {
      this.startLichessGame(id, data);
    } else if (data.type === 'gameState' && this.lichessGame?.id === id) {
      this.applyLichessState(data);
    } else if (data.type === 'opponentGone' && this.lichessGame?.id === id) {
      if (this.isActive && this.playing) this.setStatus('Tu rival se desconectó…');
    } else if (data.type === 'streamEnd' && this.lichessGame?.id === id && this.playing) {
      this.setStatus('Se perdió la conexión con la partida de Lichess.', 'bad');
    }
  }

  startLichessGame(id, full) {
    const account = this.ctx.lichess.account;
    if (full.variant && full.variant.key !== 'standard') {
      this.ctx.lichess.abort(id);
      this.setStatus('Solo se admiten partidas de ajedrez estándar.', 'bad');
      return;
    }
    const side = (info) => ({
      id: info?.id ?? null,
      name: info?.name ?? (info?.aiLevel ? `Stockfish nivel ${info.aiLevel}` : 'Anónimo'),
      rating: info?.rating ?? null,
      title: info?.title ?? null,
    });
    this.leaveNetworkGame();
    this.resetGame('lichess');
    this.role = null;
    this.lichessGame = {
      id,
      white: side(full.white),
      black: side(full.black),
      startFen: full.initialFen,
      rated: !!full.rated,
      speed: full.speed ?? null,
    };
    this.myColor = account && full.black?.id === account.id ? 'b' : 'w';
    this.opponentName = this.myColor === 'w' ? this.lichessGame.black.name : this.lichessGame.white.name;
    if (full.initialFen && full.initialFen !== 'startpos') {
      try {
        this.replaceModel(new Chess(full.initialFen));
      } catch {
        this.model.reset();
      }
    }
    play('game-start');
    this.applyLichessState(full.state ?? {}, { initial: true });
    this.refreshAll();
    this.sendState();
    if (!this.isActive) this.ctx.switchTab('play');
  }

  applyLichessState(state, { initial = false } = {}) {
    const moves = state.moves ? state.moves.split(' ').filter(Boolean) : [];
    const local = this.model.history({ verbose: true }).map(uciOf);
    const consistent = local.every((uci, index) => uci === moves[index]);
    if (!consistent) {
      this.rebuildFromLichess(moves);
    } else {
      for (let i = local.length; i < moves.length; i += 1) {
        const uci = moves[i];
        let move = null;
        try {
          move = this.model.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch {
          move = null;
        }
        if (!move) {
          this.rebuildFromLichess(moves);
          break;
        }
        const mine = move.color === this.myColor;
        // Our own optimistic moves are already applied; only moves from the server arrive here.
        this.afterMove(move, mine ? 'echo' : 'remote');
      }
    }
    if (typeof state.wtime === 'number') this.clock.w = state.wtime;
    if (typeof state.btime === 'number') this.clock.b = state.btime;
    this.clock.stamp = Date.now();
    this.drawOffered = this.myColor === 'w' ? !!state.bdraw : !!state.wdraw;
    const status = state.status;
    if (status && status !== 'started' && status !== 'created') {
      const winner = state.winner;
      const result = winner === 'white' ? '1-0' : winner === 'black' ? '0-1' : status === 'aborted' || status === 'noStart' ? '*' : '1/2-1/2';
      this.setResult(result, LICHESS_END_REASONS[status] ?? 'Partida terminada');
    } else if (!initial) {
      this.refreshStatus();
    }
    this.syncClockOwner();
    this.refreshControls();
    this.updateClocks();
  }

  rebuildFromLichess(moves) {
    const chess = this.lichessGame?.startFen && this.lichessGame.startFen !== 'startpos'
      ? new Chess(this.lichessGame.startFen)
      : new Chess();
    for (const uci of moves) {
      try {
        chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      } catch {
        break;
      }
    }
    this.replaceModel(chess);
    this.premoves = [];
    this.refreshAll();
    this.tryPremove();
  }

  async sendLichessMove(move) {
    const result = await this.ctx.lichess.move(this.lichessGame.id, uciOf(move));
    if (!result.ok && this.isActive) {
      this.setStatus(`Lichess rechazó la jugada: ${result.error}`, 'bad');
    }
  }

  offerDraw() {
    if (this.kind !== 'lichess' || !this.lichessGame || !this.playing) return;
    this.ctx.lichess.draw(this.lichessGame.id, 'yes');
    if (!this.drawOffered) this.setStatus('Oferta de tablas enviada.');
  }

  // ---------- clocks (Lichess) ----------

  syncClockOwner() {
    const running = this.kind === 'lichess' && this.playing && this.model.history().length >= 2;
    this.clock.running = running;
    if (running && !this.clockTimer) {
      this.clockTimer = setInterval(() => this.updateClocks(), 100);
    } else if (!running) {
      this.stopClock(false);
    }
  }

  stopClock(reset = true) {
    clearInterval(this.clockTimer);
    this.clockTimer = null;
    this.clock.running = false;
    if (reset) {
      this.clock.w = null;
      this.clock.b = null;
      if (this.isActive) this.ctx.setClocks(null, null);
    }
  }

  updateClocks() {
    if (!this.isActive) return;
    if (this.kind !== 'lichess' || this.clock.w === null) {
      this.ctx.setClocks(null, null);
      return;
    }
    const elapsed = this.clock.running ? Date.now() - this.clock.stamp : 0;
    const turn = this.model.turn();
    const value = (color) => (this.clock.running && turn === color ? this.clock[color] - elapsed : this.clock[color]);
    const mine = this.myColor;
    const theirs = mine === 'w' ? 'b' : 'w';
    const active = this.clock.running ? (turn === mine ? 'bottom' : 'top') : null;
    this.ctx.setClocks(value(theirs), value(mine), active);
  }

  // ---------- publishing ----------

  buildState() {
    const { white, black } = this.names();
    return {
      kind: 'game',
      gameId: this.gameId,
      fen: this.model.fen(),
      sans: this.model.history(),
      lastMove: this.ctx.describeMove(this.lastMoveObj()),
      white,
      black,
      result: this.result,
      reason: this.reason,
      orientation: this.myColor,
    };
  }

  sendState() {
    if (this.kind === null) return;
    const state = this.buildState();
    this.ctx.publish(state);
    if (this.kind === 'human' && this.role === 'host') {
      this.ctx.lan.hubBroadcast({ t: 'state', ...state }, 'player');
    }
  }

  // ---------- sharing with a coach ----------

  async toggleShare() {
    const { lan } = this.ctx;
    if (lan.hubRunning) {
      if (this.kind === 'human' && this.role === 'host') {
        this.setStatus('No puedes cerrar el servidor mientras alojas una partida.', 'bad');
        return;
      }
      lan.stopHub();
    } else {
      const result = await lan.startHub(DEFAULT_PORT);
      if (!result.ok) {
        this.setStatus(`No se pudo abrir el puerto ${DEFAULT_PORT}: ${result.error}`, 'bad');
        return;
      }
      if (this.kind) this.sendState();
    }
    this.refreshShare();
  }

  refreshShare() {
    const { lan } = this.ctx;
    const running = lan.hubRunning;
    this.shareBtn.textContent = running ? 'Dejar de compartir' : 'Compartir mi partida';
    this.shareAddr.style.display = running ? '' : 'none';
    this.shareAddr.textContent = running ? `Tu entrenador debe conectarse a: ${lan.formatAddress()}` : '';
    this.shareViewers.innerHTML = '';
    for (const [, info] of lan.clientsWithRole('spectator')) {
      this.shareViewers.append(el('span', { className: 'chip' }, `👁 ${info.name}`));
    }
  }

  // ---------- mode interface ----------

  activate() {
    const { ctx } = this;
    ctx.liveAnalysis = false;
    ctx.cancelAnalysis();
    ctx.setEvalBar(null);
    ctx.chess = this.model;
    ctx.board.setInteractive(true);
    ctx.board.setArrows([]);
    this.premoveHint.style.display = ctx.settings.premoves ? '' : 'none';
    this.refreshAll();
    this.refreshShare();
    this.refreshLichessBox();
    this.updateBlind();
    if (this.kind === 'computer' && this.playing && !this.thinking && this.model.turn() !== this.myColor) {
      this.computerMove();
    }
  }

  deactivate() {
    document.getElementById('board').classList.remove('blindfold');
    this.ctx.chess = this.ctx.baseChess;
    this.ctx.liveAnalysis = true;
    this.ctx.engine.configure({});
    this.ctx.setClocks(null, null);
  }
}
