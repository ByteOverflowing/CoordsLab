/**
 * Game accuracy as Lichess computes it, so the number shown here is comparable with the one Lichess
 * publishes and can be used to estimate a rating. Nothing here touches the DOM or the engine.
 *
 * Every move gets an accuracy from the win probability it gave away; the game value is the mean of a
 * volatility-weighted average (quiet positions count less than sharp ones) and a harmonic mean (which
 * punishes single bad moves).
 */

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** Accuracy (0-100) of one move from the mover's win probability before and after it. */
export function moveAccuracyFromWin(before, after) {
  const lost = Math.max(0, before - after);
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * lost) - 3.166924740191411 + 1; // +1: uncertainty bonus
  return clamp(raw, 0, 100);
}

/**
 * @param {number[]} winPercents White's win probability (0-100) of the start position and after every ply.
 * @returns {{ w: number, b: number }} accuracy of each side, 0 when a side has not moved.
 */
export function gameAccuracy(winPercents) {
  const plies = winPercents.length - 1;
  if (plies < 1) return { w: 0, b: 0 };
  const windowSize = clamp(Math.floor(plies / 10), 2, 8);
  const padded = [...Array(Math.max(0, Math.min(windowSize, winPercents.length) - 2)).fill(winPercents[0]), ...winPercents];
  const sides = { w: { accuracy: [], weight: [] }, b: { accuracy: [], weight: [] } };
  for (let i = 0; i < plies; i += 1) {
    const window = padded.slice(i, i + windowSize);
    const mean = window.reduce((sum, value) => sum + value, 0) / window.length;
    const deviation = Math.sqrt(window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / window.length);
    const white = i % 2 === 0;
    const before = white ? winPercents[i] : 100 - winPercents[i];
    const after = white ? winPercents[i + 1] : 100 - winPercents[i + 1];
    const side = sides[white ? 'w' : 'b'];
    side.accuracy.push(moveAccuracyFromWin(before, after));
    side.weight.push(clamp(deviation, 0.5, 12));
  }
  const combine = ({ accuracy, weight }) => {
    if (accuracy.length === 0) return 0;
    const weightSum = weight.reduce((sum, value) => sum + value, 0);
    const weighted = accuracy.reduce((sum, value, index) => sum + value * weight[index], 0) / weightSum;
    const harmonic = accuracy.length / accuracy.reduce((sum, value) => sum + 1 / Math.max(value, 0.01), 0);
    return (weighted + harmonic) / 2;
  };
  return { w: combine(sides.w), b: combine(sides.b) };
}
