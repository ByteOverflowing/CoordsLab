import { t } from '../core/i18n.js';

/**
 * Estimated FIDE rating change for one game. FIDE publishes the rule: change = K × (score − expected),
 * where the expected score comes from the rating difference (capped at 400 points) and K is 10 from
 * 2400 up and 20 below. The 40 that FIDE uses for new and young players is not known from the broadcast,
 * so those players are shown with the standard value; the figure is an estimate.
 */

const SIGMA = 200 * Math.SQRT2; // FIDE's table is a normal distribution with this spread

/** Standard normal CDF (Abramowitz-Stegun 7.1.26 error function). */
function normalCdf(x) {
  const z = Math.abs(x) / Math.SQRT2;
  const k = 1 / (1 + 0.3275911 * z);
  const poly = k * (0.254829592 + k * (-0.284496736 + k * (1.421413741 + k * (-1.453152027 + k * 1.061405429))));
  const erf = 1 - poly * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/** Expected score of `rating` against `opponent`, rounded to two decimals like FIDE's table. */
export function expectedScore(rating, opponent) {
  const diff = Math.max(-400, Math.min(400, rating - opponent));
  return Math.round(normalCdf(diff / SIGMA) * 100) / 100;
}

export const kFactor = (rating) => (rating >= 2400 ? 10 : 20);

/** Rating change for a game scored `score` (1, 0.5 or 0). */
export function eloChange(rating, opponent, score) {
  return kFactor(rating) * (score - expectedScore(rating, opponent));
}

const SCORES = { '1-0': { White: 1, Black: 0 }, '0-1': { White: 0, Black: 1 }, '1/2-1/2': { White: 0.5, Black: 0.5 } };

const fmt = (value) => `${value > 0 ? '+' : value < 0 ? '−' : '±'}${Math.abs(value).toFixed(1)}`;

/**
 * What to show next to a player's rating in a broadcast game: the gain if they win while the game is on,
 * the actual change once it is over. Returns { text, title, tone } or null when a rating is missing.
 */
export function eloNote(headers, side) {
  const rating = Number(headers[`${side}Elo`]);
  const opponent = Number(headers[`${side === 'White' ? 'Black' : 'White'}Elo`]);
  if (!(rating > 0) || !(opponent > 0)) return null;
  const k = kFactor(rating);
  const score = SCORES[headers.Result]?.[side];
  if (score !== undefined) {
    const change = eloChange(rating, opponent, score);
    return {
      text: fmt(change),
      title: t('Cambio de Elo estimado con esta partida (K={k}, sistema FIDE)', { k }),
      tone: change > 0 ? 'up' : change < 0 ? 'down' : 'even',
    };
  }
  const win = eloChange(rating, opponent, 1);
  return {
    text: fmt(win),
    title: t('Si gana: {win} · tablas: {draw} · pierde: {loss}. Estimación según el sistema FIDE (K={k}).', {
      win: fmt(win),
      draw: fmt(eloChange(rating, opponent, 0.5)),
      loss: fmt(eloChange(rating, opponent, 0)),
      k,
    }),
    tone: 'hint',
  };
}
