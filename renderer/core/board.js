const FILES = 'abcdefgh';
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Interactive chessboard with drag & drop, click-to-move, animated moves,
 * highlights, legal-move hints and arrows.
 *
 * Callbacks:
 *  - getLegalTargets(from): string[]   squares the piece on `from` may move to
 *  - canDrag(from): boolean            whether a piece may be picked up
 *  - onMove(from, to, promotion?): void  user attempted a legal move
 */
export class Board {
  constructor(root, options) {
    this.root = root;
    this.options = options;
    this.flipped = false;
    this.pieces = new Map();
    this.selected = null;
    this.lastMove = null;
    this.checkSquare = null;
    this.hints = [];
    this.arrows = [];
    this.marks = new Map();
    this.drag = null;
    this.overSquare = null;
    this.moveFrame = 0;
    this.pendingMove = null;
    this.interactive = true;
    this.userArrows = [];
    this.userCircles = [];
    this.rightDrag = null;

    root.classList.add('board');
    this.squaresLayer = document.createElement('div');
    this.squaresLayer.className = 'board-squares';
    this.piecesLayer = document.createElement('div');
    this.piecesLayer.className = 'board-pieces';
    this.arrowLayer = document.createElementNS(SVG_NS, 'svg');
    this.arrowLayer.setAttribute('class', 'board-arrows');
    this.arrowLayer.setAttribute('viewBox', '0 0 8 8');
    root.append(this.squaresLayer, this.arrowLayer, this.piecesLayer);

    this.buildSquares();
    this.piecesLayer.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    root.addEventListener('contextmenu', (event) => event.preventDefault());
    root.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button === 0) this.clearUserShapes();
        else if (event.button === 2) this.startShape(event);
      },
      true
    );
    window.addEventListener('pointermove', (event) => {
      this.onPointerMove(event);
      this.moveShape(event);
    });
    window.addEventListener('pointerup', (event) => {
      this.onPointerUp(event);
      if (event.button === 2) this.endShape(event);
    });
    window.addEventListener('pointercancel', () => this.cancelDrag());
    window.addEventListener('blur', () => this.cancelDrag());
  }

  // ---------- coordinates ----------

  squareToXY(square) {
    const file = FILES.indexOf(square[0]);
    const rank = Number(square[1]) - 1;
    return this.flipped ? { x: 7 - file, y: rank } : { x: file, y: 7 - rank };
  }

  xyToSquare(x, y) {
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    const file = this.flipped ? 7 - x : x;
    const rank = this.flipped ? y : 7 - y;
    return `${FILES[file]}${rank + 1}`;
  }

  pointToSquare(clientX, clientY) {
    const rect = this.root.getBoundingClientRect();
    const x = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const y = Math.floor(((clientY - rect.top) / rect.height) * 8);
    return this.xyToSquare(x, y);
  }

  place(element, square) {
    const { x, y } = this.squareToXY(square);
    element.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  // ---------- squares ----------

  buildSquares() {
    this.squareEls = new Map();
    this.squaresLayer.innerHTML = '';
    for (let rank = 1; rank <= 8; rank += 1) {
      for (let file = 0; file < 8; file += 1) {
        const square = `${FILES[file]}${rank}`;
        const el = document.createElement('div');
        el._base = `square ${(file + rank) % 2 === 0 ? 'light' : 'dark'}`;
        el._state = '';
        el.className = el._base;
        this.squareEls.set(square, el);
        this.squaresLayer.append(el);
      }
    }
    this.layoutSquares();
  }

  layoutSquares() {
    for (const [square, el] of this.squareEls) {
      const { x, y } = this.squareToXY(square);
      el.style.left = `${x * 12.5}%`;
      el.style.top = `${y * 12.5}%`;
      el.innerHTML = '';
      if (x === 0) el.append(this.coordLabel('rank', square[1]));
      if (y === 7) el.append(this.coordLabel('file', square[0]));
    }
  }

  coordLabel(kind, text) {
    const label = document.createElement('span');
    label.className = `coord ${kind}`;
    label.textContent = text;
    return label;
  }

  /** Writes square classes only for squares whose state actually changed (cheap on CPU-rendered setups). */
  refreshSquareClasses() {
    const hintSquares = new Set(this.hints.map((hint) => hint.square));
    const captureSquares = new Set(this.hints.filter((hint) => hint.capture).map((hint) => hint.square));
    for (const [square, el] of this.squareEls) {
      const mods = [];
      if (this.lastMove?.includes(square)) mods.push('last');
      if (this.selected === square) mods.push('selected');
      if (this.checkSquare === square) mods.push('check');
      if (hintSquares.has(square) && !captureSquares.has(square)) mods.push('hint');
      if (captureSquares.has(square)) mods.push('hint-capture');
      const mark = this.marks.get(square);
      if (mark) mods.push(`mark-${mark}`);
      if (this.overSquare === square) mods.push('drag-over');
      const state = mods.join(' ');
      if (state !== el._state) {
        el._state = state;
        el.className = state ? `${el._base} ${state}` : el._base;
      }
    }
  }

  // ---------- public API ----------

  setFlipped(flipped) {
    this.flipped = flipped;
    this.layoutSquares();
    for (const [square, piece] of this.pieces) {
      piece.el.classList.add('no-anim');
      this.place(piece.el, square);
    }
    requestAnimationFrame(() => {
      for (const piece of this.pieces.values()) piece.el.classList.remove('no-anim');
    });
    this.renderArrows();
    this.refreshSquareClasses();
  }

  setInteractive(value) {
    this.interactive = value;
  }

  /** Syncs pieces with a chess.js board() array, animating when possible. */
  setPosition(boardArray, { animate = true } = {}) {
    const target = new Map();
    for (const row of boardArray) {
      for (const cell of row) {
        if (cell) target.set(cell.square, `${cell.color}${cell.type}`);
      }
    }
    const spare = [];
    for (const [square, piece] of [...this.pieces]) {
      if (target.get(square) === piece.code) {
        target.delete(square);
      } else {
        spare.push({ square, piece });
        this.pieces.delete(square);
      }
    }
    for (const [square, code] of target) {
      const idx = spare.findIndex((entry) => entry.piece.code === code);
      let piece;
      if (idx >= 0) {
        piece = spare.splice(idx, 1)[0].piece;
        piece.el.classList.toggle('no-anim', !animate);
      } else {
        piece = this.createPiece(code);
        piece.el.classList.add('no-anim');
        this.place(piece.el, square);
        this.piecesLayer.append(piece.el);
        requestAnimationFrame(() => piece.el.classList.remove('no-anim'));
      }
      this.place(piece.el, square);
      this.pieces.set(square, piece);
    }
    for (const entry of spare) entry.piece.el.remove();
    if (!animate) {
      requestAnimationFrame(() => {
        for (const piece of this.pieces.values()) piece.el.classList.remove('no-anim');
      });
    }
  }

  createPiece(code) {
    const el = document.createElement('div');
    el.className = `piece ${code}`;
    return { code, el };
  }

  setLastMove(from, to) {
    this.lastMove = from && to ? [from, to] : null;
    this.refreshSquareClasses();
  }

  setCheck(square) {
    this.checkSquare = square;
    this.refreshSquareClasses();
  }

  setMarks(marks) {
    this.marks = new Map(Object.entries(marks));
    this.refreshSquareClasses();
  }

  setArrows(arrows) {
    this.arrows = arrows;
    this.renderArrows();
  }

  /** Floating badge (e.g. best-move star) on a square. */
  setBadge(square, className) {
    if (this.badge) this.badge.remove();
    this.badge = null;
    if (!square || !className) return;
    const el = document.createElement('div');
    el.className = `badge ${className}`;
    const { x, y } = this.squareToXY(square);
    el.style.left = `${(x + 1) * 12.5}%`;
    el.style.top = `${y * 12.5}%`;
    this.root.append(el);
    this.badge = el;
  }

  clearSelection() {
    this.selected = null;
    this.hints = [];
    this.refreshSquareClasses();
  }

  // ---------- arrows ----------

  renderArrows() {
    this.arrowLayer.innerHTML = '';
    const preview = this.rightDrag && this.rightDrag.to && this.rightDrag.to !== this.rightDrag.from
      ? [{ from: this.rightDrag.from, to: this.rightDrag.to, color: this.rightDrag.color, opacity: 0.55 }]
      : [];
    for (const circle of this.userCircles) {
      const { x, y } = this.squareToXY(circle.square);
      const ring = document.createElementNS(SVG_NS, 'circle');
      ring.setAttribute('cx', String(x + 0.5));
      ring.setAttribute('cy', String(y + 0.5));
      ring.setAttribute('r', '0.44');
      ring.setAttribute('fill', 'none');
      ring.setAttribute('stroke', circle.color);
      ring.setAttribute('stroke-width', '0.07');
      ring.setAttribute('opacity', '0.8');
      this.arrowLayer.append(ring);
    }
    for (const arrow of [...this.arrows, ...this.userArrows, ...preview]) {
      const from = this.squareToXY(arrow.from);
      const to = this.squareToXY(arrow.to);
      const x1 = from.x + 0.5;
      const y1 = from.y + 0.5;
      const x2 = to.x + 0.5;
      const y2 = to.y + 0.5;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = 0.42;
      const width = 0.16;
      const bx = x2 - Math.cos(angle) * head;
      const by = y2 - Math.sin(angle) * head;
      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('fill', arrow.color ?? '#3fa9d8');
      group.setAttribute('opacity', String(arrow.opacity ?? 0.75));
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(x1));
      line.setAttribute('y1', String(y1));
      line.setAttribute('x2', String(bx));
      line.setAttribute('y2', String(by));
      line.setAttribute('stroke', arrow.color ?? '#3fa9d8');
      line.setAttribute('stroke-width', String(width));
      const tip = document.createElementNS(SVG_NS, 'polygon');
      const px = Math.cos(angle + Math.PI / 2) * 0.24;
      const py = Math.sin(angle + Math.PI / 2) * 0.24;
      tip.setAttribute(
        'points',
        `${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}`
      );
      group.append(line, tip);
      this.arrowLayer.append(group);
    }
  }

  // ---------- user-drawn shapes (right click) ----------

  static shapeColor(event) {
    if (event.shiftKey) return '#e63946';
    if (event.ctrlKey || event.metaKey) return '#f2b01e';
    if (event.altKey) return '#3b82f6';
    return '#22b14c';
  }

  startShape(event) {
    const from = this.pointToSquare(event.clientX, event.clientY);
    if (!from) return;
    this.rightDrag = { from, to: from, color: Board.shapeColor(event) };
  }

  moveShape(event) {
    if (!this.rightDrag) return;
    const to = this.pointToSquare(event.clientX, event.clientY);
    if (to && to !== this.rightDrag.to) {
      this.rightDrag.to = to;
      this.renderArrows();
    }
  }

  endShape(event) {
    const drag = this.rightDrag;
    this.rightDrag = null;
    if (!drag) return;
    const to = this.pointToSquare(event.clientX, event.clientY) ?? drag.from;
    if (to === drag.from) {
      const index = this.userCircles.findIndex((c) => c.square === to && c.color === drag.color);
      if (index >= 0) this.userCircles.splice(index, 1);
      else this.userCircles.push({ square: to, color: drag.color });
    } else {
      const index = this.userArrows.findIndex((a) => a.from === drag.from && a.to === to);
      const same = index >= 0 && this.userArrows[index].color === drag.color;
      if (index >= 0) this.userArrows.splice(index, 1);
      if (!same) this.userArrows.push({ from: drag.from, to, color: drag.color });
    }
    this.renderArrows();
    this.options.onShapesChange?.(this.getUserShapes());
  }

  getUserShapes() {
    return {
      arrows: this.userArrows.map((a) => ({ ...a })),
      circles: this.userCircles.map((c) => ({ ...c })),
    };
  }

  /** Replaces the user shapes without notifying (used for shapes received over the network). */
  setUserShapes(shapes) {
    const colorOk = (c) => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#22b14c');
    const squareOk = (s) => typeof s === 'string' && /^[a-h][1-8]$/.test(s);
    this.userArrows = (shapes?.arrows ?? [])
      .filter((a) => squareOk(a.from) && squareOk(a.to))
      .map((a) => ({ from: a.from, to: a.to, color: colorOk(a.color) }));
    this.userCircles = (shapes?.circles ?? [])
      .filter((c) => squareOk(c.square))
      .map((c) => ({ square: c.square, color: colorOk(c.color) }));
    this.renderArrows();
  }

  clearUserShapes() {
    if (this.userArrows.length === 0 && this.userCircles.length === 0) return;
    this.userArrows = [];
    this.userCircles = [];
    this.renderArrows();
    this.options.onShapesChange?.(this.getUserShapes());
  }

  // ---------- interaction ----------

  onPointerDown(event) {
    if (event.button !== 0 || !this.interactive) return;
    const square = this.pointToSquare(event.clientX, event.clientY);
    if (!square) return;
    const options = this.options;

    if (this.selected && this.selected !== square) {
      const targets = options.getLegalTargets(this.selected);
      if (targets.includes(square)) {
        this.tryMove(this.selected, square);
        return;
      }
    }
    const piece = this.pieces.get(square);
    if (!piece || !options.canDrag(square)) {
      this.clearSelection();
      return;
    }
    event.preventDefault();
    this.select(square);
    // The piece is not lifted until the pointer really moves, so a plain click only selects it.
    const rect = this.root.getBoundingClientRect();
    this.drag = {
      square,
      piece,
      moved: false,
      lifted: false,
      startX: event.clientX,
      startY: event.clientY,
      rect,
      size: rect.width / 8,
    };
  }

  select(square) {
    this.selected = square;
    const targets = this.options.getLegalTargets(square);
    this.hints = targets.map((target) => ({
      square: target,
      capture: this.pieces.has(target),
    }));
    this.refreshSquareClasses();
  }

  /** Moves the lifted piece under the pointer using the rect cached when the drag started. */
  positionDrag(clientX, clientY) {
    const { piece, size, rect } = this.drag;
    const x = clientX - rect.left - size / 2;
    const y = clientY - rect.top - size / 2;
    piece.el.style.transform = `translate(${(x / size) * 100}%, ${(y / size) * 100}%)`;
  }

  /** Pointer moves are coalesced to one update per animation frame. */
  onPointerMove(event) {
    if (!this.drag) return;
    // The button was released where no pointerup reached the window (outside it, over a dialog): drop the stuck drag.
    if (event.buttons === 0 && event.pointerType === 'mouse') {
      this.cancelDrag();
      return;
    }
    this.pendingMove = { x: event.clientX, y: event.clientY };
    if (this.moveFrame) return;
    this.moveFrame = requestAnimationFrame(() => {
      this.moveFrame = 0;
      this.applyPendingMove();
    });
  }

  applyPendingMove() {
    const drag = this.drag;
    const point = this.pendingMove;
    if (!drag || !point) return;
    if (!drag.moved && Math.hypot(point.x - drag.startX, point.y - drag.startY) > 3) drag.moved = true;
    if (!drag.moved) return;
    if (!drag.lifted) {
      drag.lifted = true;
      drag.piece.el.classList.add('dragging');
    }
    this.positionDrag(point.x, point.y);
    const square = this.pointToSquare(point.x, point.y);
    const over = square && this.hints.some((hint) => hint.square === square) ? square : null;
    if (over !== this.overSquare) {
      this.overSquare = over;
      this.refreshSquareClasses();
    }
  }

  endDragVisuals() {
    cancelAnimationFrame(this.moveFrame);
    this.moveFrame = 0;
    this.pendingMove = null;
    if (this.overSquare) {
      this.overSquare = null;
      this.refreshSquareClasses();
    }
  }

  onPointerUp(event) {
    if (!this.drag) return;
    const { square, piece, moved, lifted } = this.drag;
    // Apply the very last position so the drop uses the final pointer location.
    this.pendingMove = { x: event.clientX, y: event.clientY };
    if (!lifted && Math.hypot(event.clientX - this.drag.startX, event.clientY - this.drag.startY) > 3) {
      this.drag.moved = true;
    }
    const wasMoved = moved || this.drag.moved;
    this.drag = null;
    this.endDragVisuals();
    if (lifted || wasMoved) piece.el.classList.remove('dragging');
    const target = this.pointToSquare(event.clientX, event.clientY);
    const legal = this.options.getLegalTargets(square);
    if (wasMoved && target && target !== square && legal.includes(target)) {
      this.tryMove(square, target, piece);
      return;
    }
    if (!wasMoved) return; // A plain click: the piece never moved, selection stays for click-to-move.
    // Snap back (animated) to origin.
    this.place(piece.el, square);
    if (target && target !== square) this.options.onIllegal?.(square, target);
    this.clearSelection();
  }

  cancelDrag() {
    if (!this.drag) return;
    const { square, piece, lifted } = this.drag;
    this.drag = null;
    this.endDragVisuals();
    if (lifted) {
      piece.el.classList.remove('dragging');
      this.place(piece.el, square);
    }
  }

  async tryMove(from, to, draggedPiece = null) {
    this.clearSelection();
    const promotion = this.options.needsPromotion?.(from, to)
      ? await this.askPromotion(from, to)
      : undefined;
    if (promotion === null) {
      const piece = draggedPiece ?? this.pieces.get(from);
      if (piece) this.place(piece.el, from);
      return;
    }
    if (draggedPiece) {
      // Land the dragged piece exactly on the target before the game state updates.
      draggedPiece.el.classList.add('no-anim');
      this.place(draggedPiece.el, to);
      requestAnimationFrame(() => draggedPiece.el.classList.remove('no-anim'));
    }
    this.options.onMove(from, to, promotion);
  }

  askPromotion(from, square) {
    return new Promise((resolve) => {
      const color = this.pieces.get(from)?.code[0] ?? 'w';
      const { x, y } = this.squareToXY(square);
      const overlay = document.createElement('div');
      overlay.className = 'promotion-overlay';
      const picker = document.createElement('div');
      picker.className = 'promotion-picker';
      const down = y === 0;
      picker.style.left = `${x * 12.5}%`;
      picker.style.top = down ? '0%' : `${(8 - 4) * 12.5}%`;
      const order = down ? ['q', 'n', 'r', 'b'] : ['b', 'r', 'n', 'q'];
      for (const type of order) {
        const choice = document.createElement('div');
        choice.className = `piece-choice piece ${color}${type}`;
        choice.addEventListener('click', (event) => {
          event.stopPropagation();
          overlay.remove();
          resolve(type);
        });
        picker.append(choice);
      }
      overlay.append(picker);
      overlay.addEventListener('click', () => {
        overlay.remove();
        resolve(null);
      });
      this.root.append(overlay);
    });
  }
}
