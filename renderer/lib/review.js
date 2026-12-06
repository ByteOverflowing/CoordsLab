import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';
import { scoreToCp, winPercent } from '../core/engine.js';

/**
 * Pure game-review logic shared by the Analysis tab and the player profile: move classification,
 * accuracy and the engine pass over every position of a game. Nothing here touches the DOM.
 */

export const REVIEW_DEPTH = 14;

export function uciOf(move) {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function classifyMove(before, after, playedUci, bestUci, secondScore, sign) {
  const winBefore = winPercent(sign * scoreToCp(before));
  const winAfter = winPercent(sign * scoreToCp(after));
  const loss = Math.max(0, winBefore - winAfter);
  if (playedUci === bestUci) {
    if (secondScore) {
      const winSecond = winPercent(sign * scoreToCp(secondScore));
      if (winBefore - winSecond >= 15 && winBefore > 35) return { kind: 'great', loss: 0 };
    }
    return { kind: 'best', loss: 0 };
  }
  if (loss <= 2) return { kind: 'excellent', loss };
  if (loss <= 5) return { kind: 'good', loss };
  if (loss <= 10) return { kind: 'inaccuracy', loss };
  if (loss <= 20) return { kind: 'mistake', loss };
  return { kind: 'blunder', loss };
}

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Material balance (white minus black) of a chess.js instance. */
export function materialBalance(chess) {
  let total = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) total += (cell.color === 'w' ? 1 : -1) * PIECE_VALUES[cell.type];
    }
  }
  return total;
}

/** Net material the side to move can win by starting captures on `square` (swap-off). */
function staticExchange(chess, square) {
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.to === square && m.captured)
    .sort((x, y) => (x.piece === 'k' ? 100 : PIECE_VALUES[x.piece]) - (y.piece === 'k' ? 100 : PIECE_VALUES[y.piece]));
  if (captures.length === 0) return 0;
  const capture = captures[0];
  const gained = PIECE_VALUES[capture.captured];
  chess.move(capture);
  const next = staticExchange(chess, square);
  chess.undo();
  return Math.max(0, gained - next);
}

/**
 * chess.com-style brilliant check: a near-best move that gives up material
 * (>= 2 points once the engine's follow-up line plays out) without leaving
 * the mover worse, and that was not already winning comfortably.
 */
export function isBrilliant({ fenBefore, move, pv, winBefore, winAfter, loss, sign, mateBefore }) {
  // A forced mate that is still far away (3+ moves) does not make the sacrifice obvious.
  const hiddenMate = mateBefore !== undefined && Math.abs(mateBefore) >= 3;
  const alreadyWinning = winBefore > 90 && !hiddenMate;
  if (loss > 2 || move.piece === 'p' || winAfter < 45 || alreadyWinning) return false;
  const chess = new Chess(fenBefore);
  const before = sign * materialBalance(chess);
  try {
    chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  } catch {
    return false;
  }
  // 1) The moved piece can be captured with a net material loss for the mover.
  const gainedByMove = move.captured ? PIECE_VALUES[move.captured] : 0;
  if (staticExchange(chess, move.to) - gainedByMove >= 2) return true;
  // 2) The engine's follow-up line shows the mover ending up at least 2 points down.
  if (!pv || pv.length === 0) return false;
  const limit = Math.min(pv.length, 4);
  const usable = limit % 2 === 0 ? limit : limit - 1;
  try {
    for (const uci of pv.slice(0, usable)) {
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    }
  } catch {
    return false;
  }
  return sign * materialBalance(chess) - before <= -2;
}

export function moveAccuracy(loss) {
  const value = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, value));
}

/** Engine evaluation of every position (before/after each ply). Resolves null if cancelled. */
export async function evaluatePositions(engine, fens, { depth = REVIEW_DEPTH, onEval = null, isCancelled = () => false } = {}) {
  const evals = [];
  for (let i = 0; i < fens.length; i += 1) {
    if (isCancelled()) return null;
    const probe = new Chess(fens[i]);
    let entry;
    if (probe.isGameOver()) {
      const whiteToMove = probe.turn() === 'w';
      const score = probe.isCheckmate() ? { cp: whiteToMove ? -10000 : 10000 } : { cp: 0 };
      entry = { score, best: null, lines: [], second: null };
    } else {
      const result = await engine.analyze(fens[i], { depth, multipv: 2 });
      if (isCancelled()) return null;
      const top = result.lines[0];
      entry = { score: top ? top.score : { cp: 0 }, best: result.best, lines: result.lines, second: result.lines[1]?.score ?? null };
    }
    evals.push(entry);
    onEval?.(i, entry);
  }
  return evals;
}

/**
 * Classifies every move of a game from its position evaluations.
 * `plies` are chess.js verbose moves and `fens[i]` is the position before `plies[i]`.
 */
export function computeReview({ evals, plies, fens }) {
  const classes = [null];
  const accuracy = { w: [], b: [] };
  const counts = { w: {}, b: {} };
  for (let ply = 1; ply < evals.length; ply += 1) {
    const sign = ply % 2 === 1 ? 1 : -1;
    const side = ply % 2 === 1 ? 'w' : 'b';
    const before = evals[ply - 1];
    const result = classifyMove(before.score, evals[ply].score, uciOf(plies[ply - 1]), before.best, before.second, sign);
    if (!['blunder', 'mistake', 'inaccuracy', 'good'].includes(result.kind)) {
      const brilliant = isBrilliant({
        fenBefore: fens[ply - 1],
        move: plies[ply - 1],
        pv: evals[ply].lines[0]?.pv,
        winBefore: winPercent(sign * scoreToCp(before.score)),
        winAfter: winPercent(sign * scoreToCp(evals[ply].score)),
        loss: result.loss,
        sign,
        mateBefore: before.score.mate,
      });
      if (brilliant) result.kind = 'brilliant';
    }
    classes.push(result);
    accuracy[side].push(moveAccuracy(result.loss));
    counts[side][result.kind] = (counts[side][result.kind] ?? 0) + 1;
  }
  const mean = (values) => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
  return { evals, classes, accuracy: { w: mean(accuracy.w), b: mean(accuracy.b) }, counts };
}
