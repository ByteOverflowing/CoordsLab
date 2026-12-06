import { scoreToCp, winPercent } from '../../core/engine.js';
import { moveAccuracy, uciOf } from '../../lib/review.js';

/**
 * Skill metrics of the player profile. Pure functions: a reviewed game is reduced to a few counters
 * (`extractGameMetrics`) and a set of games is turned into five 0-100 scores (`scoreAxes`).
 */

/** The five areas shown on the radar chart. */
export const AXES = [
  {
    id: 'opening',
    label: 'Apertura',
    description: 'Precisión en tus primeras 10 jugadas.',
    advice: 'Estudia y entrena tu repertorio.',
    tab: 'repertoire',
  },
  {
    id: 'tactics',
    label: 'Táctica',
    description: 'Golpes que ves y errores graves que evitas.',
    advice: 'Resuelve puzzles de Lichess.',
    tab: 'puzzles',
  },
  {
    id: 'endgame',
    label: 'Finales',
    description: 'Precisión cuando queda poco material.',
    advice: 'Practica los finales teóricos.',
    tab: 'endgames',
  },
  {
    id: 'conversion',
    label: 'Conversión',
    description: 'Partidas ganadas cuando tenías ventaja clara.',
    advice: 'Entrena la técnica de ganar posiciones ganadas.',
    tab: 'endgames',
  },
  {
    id: 'defense',
    label: 'Defensa',
    description: 'Puntos salvados cuando estabas muy peor.',
    advice: 'Resuelve puzzles y revisa tus derrotas.',
    tab: 'puzzles',
  },
];

// Phases and thresholds.
const OPENING_PLIES = 20; // first 10 moves of each side
const ENDGAME_MATERIAL = 16; // combined non-pawn material (queen 9, rook 5, minor piece 3)
const PIECE_VALUES = { q: 9, r: 5, b: 3, n: 3 };
const TACTIC_SWING = 15; // win% the best move gains over the second best
const TACTIC_MATE_MOVES = 3; // a forced mate this close is a tactical chance too
const BLUNDER_LOSS = 20; // win% lost by a blunder
const WINNING = 85; // "clearly winning" (win%)
const LOSING = 15; // "clearly losing" (win%)

// A score of 100 means this level; chosen so a strong club player reaches it.
const TARGET_CONVERSION = 0.9;
const TARGET_DEFENSE = 0.35;

// Minimum evidence before an axis is shown instead of "not enough data".
const MIN_SAMPLES = { opening: 30, tactics: 5, endgame: 20, conversion: 3, defense: 3 };

const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value));

/** Combined material of the pieces other than kings and pawns, from a FEN. */
function nonPawnMaterial(fen) {
  let total = 0;
  for (const char of fen.split(' ')[0].toLowerCase()) total += PIECE_VALUES[char] ?? 0;
  return total;
}

/**
 * Counters of one reviewed game from the point of view of `color`.
 * `fens[i]` is the position before `plies[i]`; `evals[i]` is the evaluation of `fens[i]`.
 */
export function extractGameMetrics({ evals, plies, fens, color }) {
  const metrics = {
    ownMoves: 0,
    openingMoves: 0,
    openingAccuracy: 0,
    endgameMoves: 0,
    endgameAccuracy: 0,
    tacticChances: 0,
    tacticFound: 0,
    blunders: 0,
    peakWin: 0,
    lowWin: 100,
  };
  for (let ply = 1; ply <= plies.length; ply += 1) {
    const side = ply % 2 === 1 ? 'w' : 'b';
    if (side !== color) continue;
    const sign = side === 'w' ? 1 : -1;
    const before = evals[ply - 1];
    const after = evals[ply];
    const winBefore = winPercent(sign * scoreToCp(before.score));
    const winAfter = winPercent(sign * scoreToCp(after.score));
    const loss = Math.max(0, winBefore - winAfter);
    const accuracy = moveAccuracy(loss);

    metrics.ownMoves += 1;
    if (ply <= OPENING_PLIES) {
      metrics.openingMoves += 1;
      metrics.openingAccuracy += accuracy;
    } else {
      metrics.peakWin = Math.max(metrics.peakWin, winBefore);
      metrics.lowWin = Math.min(metrics.lowWin, winBefore);
    }
    if (nonPawnMaterial(fens[ply - 1]) <= ENDGAME_MATERIAL) {
      metrics.endgameMoves += 1;
      metrics.endgameAccuracy += accuracy;
    }
    const swing = before.second ? winBefore - winPercent(sign * scoreToCp(before.second)) : 0;
    const matesSoon = before.score.mate !== undefined && sign * before.score.mate > 0 && Math.abs(before.score.mate) <= TACTIC_MATE_MOVES;
    if ((swing >= TACTIC_SWING && winBefore > 35) || matesSoon) {
      metrics.tacticChances += 1;
      if (uciOf(plies[ply - 1]) === before.best) metrics.tacticFound += 1;
    }
    if (loss > BLUNDER_LOSS) metrics.blunders += 1;
  }
  return metrics;
}

/** Score of a game for the player: 1 win, 0.5 draw, 0 loss. */
export function resultScore(result, color) {
  if (result === '1/2-1/2') return 0.5;
  return (result === '1-0') === (color === 'w') ? 1 : 0;
}

/**
 * Turns analysed games (`{ metrics, score }`) into `{ [axisId]: { value, samples } }`.
 * `value` is null when there is not enough evidence.
 */
export function scoreAxes(games) {
  const sum = (key) => games.reduce((total, game) => total + game.metrics[key], 0);
  const axis = (value, samples, minimum) => ({ value: samples >= minimum ? clamp(value) : null, samples });

  const openingMoves = sum('openingMoves');
  const endgameMoves = sum('endgameMoves');
  const chances = sum('tacticChances');
  const foundRate = chances > 0 ? sum('tacticFound') / chances : 0;
  const blunderRate = sum('ownMoves') > 0 ? sum('blunders') / sum('ownMoves') : 0;
  const tactics = 0.6 * foundRate * 100 + 0.4 * clamp(100 - blunderRate * 1000);

  const winning = games.filter((game) => game.metrics.peakWin >= WINNING);
  const converted = winning.reduce((total, game) => total + (game.score === 1 ? 1 : 0), 0);
  const losing = games.filter((game) => game.metrics.lowWin <= LOSING);
  const saved = losing.reduce((total, game) => total + game.score, 0);

  return {
    opening: axis(openingMoves > 0 ? sum('openingAccuracy') / openingMoves : 0, openingMoves, MIN_SAMPLES.opening),
    tactics: axis(tactics, chances, MIN_SAMPLES.tactics),
    endgame: axis(endgameMoves > 0 ? sum('endgameAccuracy') / endgameMoves : 0, endgameMoves, MIN_SAMPLES.endgame),
    conversion: axis(winning.length > 0 ? (converted / winning.length / TARGET_CONVERSION) * 100 : 0, winning.length, MIN_SAMPLES.conversion),
    defense: axis(losing.length > 0 ? (saved / losing.length / TARGET_DEFENSE) * 100 : 0, losing.length, MIN_SAMPLES.defense),
  };
}
