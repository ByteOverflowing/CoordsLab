import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';

/**
 * Repertoire generator. Walks the opening tree from a start position and, for the player's own
 * turns, picks a move from the explorer statistics checked by the engine; for the opponent's
 * turns it adds the replies that cover most of the games. Pure logic: the explorer and the
 * engine are injected, so it can be tested without network or DOM.
 *
 * services.explore(fen) -> { white, draws, black, moves: [{ san, white, draws, black }] } | { error }
 * services.evaluate(fen) -> centipawns from White's point of view
 * services.engineMove(fen) -> { san, cp } (used when the explorer has no data)
 * services.sleep(ms) -> Promise (optional, injectable for tests)
 *
 * An explorer error carries a `kind`: 'rate-limit' (HTTP 429), 'network' (no connection or 5xx),
 * 'auth' or 'other'. Rate limits and network drops are waited out and retried automatically; when they
 * persist the run stops with `resumable: true`. Calling it again with the same tree continues from where
 * it stopped, because existing nodes are kept (pass `nodesDone` so the size limit counts earlier runs).
 */

export const SIZES = {
  small: { label: 'Pequeño', extraPlies: 12, maxNodes: 70 },
  medium: { label: 'Mediano', extraPlies: 18, maxNodes: 180 },
  large: { label: 'Grande', extraPlies: 24, maxNodes: 420 },
};

export const STYLES = {
  solid: { label: 'Sólido', weights: { popularity: 0.3, performance: 0.3, engine: 0.3, decisive: -0.1 } },
  balanced: { label: 'Equilibrado', weights: { popularity: 0.35, performance: 0.35, engine: 0.3, decisive: 0 } },
  aggressive: { label: 'Agresivo', weights: { popularity: 0.3, performance: 0.35, engine: 0.15, decisive: 0.2 } },
};

const COVERAGE = 0.9; // share of the opponent's games the added replies must cover
const MIN_REPLY_SHARE = 0.04;
const MAX_REPLIES = 5;
const RATE_LIMIT_WAIT_S = 65; // Lichess asks to pause a full minute after an HTTP 429
const MAX_RATE_LIMIT_WAITS = 5;
const NETWORK_RETRY_S = [4, 10, 25];
const CANDIDATES_TO_CHECK = 3;
const MIN_ENGINE_CP = -30; // our move must not leave us worse than this (centipawns)
const FALLBACK_ENGINE_CP = -80;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const gamesOf = (move) => move.white + move.draws + move.black;

/** Score of a move for `color` (1 win, 0.5 draw, 0 loss) from the explorer counts. */
function performance(move, color) {
  const games = gamesOf(move);
  return games === 0 ? 0.5 : ((color === 'w' ? move.white : move.black) + move.draws / 2) / games;
}

const formatEval = (cp) => `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1).replace('.', ',')}`;

/**
 * Builds or completes a repertoire tree.
 * - rootNode: repertoire root `{ san: null, children }`; startSans: moves to the start position
 *   (created if missing); color: 'w' | 'b' the player's side.
 * - config: { size, style, minGames, sourceLabel }.
 * Existing nodes are kept: the generator only adds what is missing.
 * Returns { nodes, cancelled, error, errorKind, resumable } where `nodes` includes `nodesDone`.
 */
export async function generateRepertoire({ rootNode, startSans, color, config, services, onProgress, onWait, isCancelled, nodesDone = 0 }) {
  const size = SIZES[config.size] ?? SIZES.medium;
  const style = STYLES[config.style] ?? STYLES.balanced;
  const stats = { nodes: nodesDone, cancelled: false, error: null, errorKind: null };
  const chess = new Chess();

  let start = rootNode;
  for (const san of startSans) {
    chess.move(san);
    let child = start.children.find((node) => node.san === san);
    if (!child) {
      child = { san, children: [] };
      start.children.push(child);
    }
    start = child;
  }
  const maxPly = chess.history().length + size.extraPlies;

  const stop = () => {
    if (isCancelled?.()) stats.cancelled = true;
    return stats.cancelled || stats.error !== null || stats.nodes >= size.maxNodes;
  };

  /** Waits `seconds`, reporting the countdown. Returns false if the run was cancelled meanwhile. */
  async function wait(seconds, kind) {
    const sleep = services.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    for (let left = seconds; left > 0; left -= 1) {
      if (isCancelled?.()) {
        stats.cancelled = true;
        onWait?.(null);
        return false;
      }
      onWait?.({ seconds: left, kind });
      await sleep(1000);
    }
    onWait?.(null);
    return true;
  }

  /** Explorer data: retries a displaced request, waits out rate limits and brief connection drops. */
  async function explore(fen) {
    let rateWaits = 0;
    let networkRetries = 0;
    for (;;) {
      let data = await services.explore(fen);
      if (data?.error === 'superseded') data = await services.explore(fen);
      if (!data?.error) return data;
      let delay = 0;
      if (data.kind === 'rate-limit' && rateWaits < MAX_RATE_LIMIT_WAITS) {
        rateWaits += 1;
        delay = RATE_LIMIT_WAIT_S;
      } else if (data.kind === 'network' && networkRetries < NETWORK_RETRY_S.length) {
        delay = NETWORK_RETRY_S[networkRetries];
        networkRetries += 1;
      }
      if (delay === 0) {
        stats.error = data.error;
        stats.errorKind = data.kind ?? 'other';
        return null;
      }
      if (!(await wait(delay, data.kind))) return null;
    }
  }

  function add(node, san, comment) {
    const child = { san, children: [], comment };
    node.children.push(child);
    stats.nodes += 1;
    onProgress?.({ nodes: stats.nodes, maxNodes: size.maxNodes });
    return child;
  }

  /** Picks our move from the explorer data, checked by the engine. */
  async function chooseOwnMove(data) {
    const fen = chess.fen();
    const usable = (data?.moves ?? []).filter((move) => gamesOf(move) >= config.minGames);
    if (usable.length === 0) {
      const found = await services.engineMove(fen);
      return found ? { san: found.san, comment: `Elegida por el motor (${formatEval(color === 'w' ? found.cp : -found.cp)})` } : null;
    }
    const total = usable.reduce((sum, move) => sum + gamesOf(move), 0);
    const mostGames = Math.max(...usable.map(gamesOf));
    const ranked = usable
      .map((move) => ({ move, pre: gamesOf(move) / mostGames + performance(move, color) }))
      .sort((a, b) => b.pre - a.pre)
      .slice(0, CANDIDATES_TO_CHECK);

    const checked = [];
    for (const { move } of ranked) {
      if (stop()) return null;
      chess.move(move.san);
      const cp = await services.evaluate(chess.fen());
      chess.undo();
      checked.push({ move, myCp: color === 'w' ? cp : -cp });
    }
    let pool = checked.filter((entry) => entry.myCp >= MIN_ENGINE_CP);
    if (pool.length === 0) pool = checked.filter((entry) => entry.myCp >= FALLBACK_ENGINE_CP);
    if (pool.length === 0) {
      const found = await services.engineMove(fen);
      return found ? { san: found.san, comment: `Elegida por el motor (${formatEval(color === 'w' ? found.cp : -found.cp)})` } : null;
    }
    const weights = style.weights;
    const scored = pool.map(({ move, myCp }) => {
      const games = gamesOf(move);
      const value =
        weights.popularity * (games / mostGames) +
        weights.performance * performance(move, color) +
        weights.engine * ((clamp(myCp, -100, 150) + 100) / 250) +
        weights.decisive * (1 - move.draws / games);
      return { move, myCp, value, games };
    });
    scored.sort((a, b) => b.value - a.value);
    const best = scored[0];
    const points = Math.round(performance(best.move, color) * 100);
    return {
      san: best.move.san,
      comment: `${config.sourceLabel}: ${points} % de puntos · ${best.games.toLocaleString('es')} partidas (${Math.round((best.games / total) * 100)} % de las jugadas) · motor ${formatEval(best.myCp)}`,
    };
  }

  /** Replies to cover: the most played until `COVERAGE` of the games is reached. */
  function replyCandidates(data) {
    const moves = (data?.moves ?? []).filter((move) => gamesOf(move) >= config.minGames).sort((a, b) => gamesOf(b) - gamesOf(a));
    const total = moves.reduce((sum, move) => sum + gamesOf(move), 0);
    const picked = [];
    let covered = 0;
    for (const move of moves) {
      const share = gamesOf(move) / total;
      if (picked.length >= MAX_REPLIES || (picked.length > 0 && (covered >= COVERAGE || share < MIN_REPLY_SHARE))) break;
      picked.push({ move, share });
      covered += share;
    }
    return picked;
  }

  async function expand(node, ply) {
    if (stop() || ply >= maxPly || chess.isGameOver()) return;
    const ownTurn = chess.turn() === color;
    const data = await explore(chess.fen());
    if (stop()) return;
    if (ownTurn) {
      if (node.children.length === 0) {
        const pick = await chooseOwnMove(data);
        if (!pick) return;
        add(node, pick.san, pick.comment);
      }
    } else {
      const existing = new Set(node.children.map((child) => child.san));
      for (const { move, share } of replyCandidates(data)) {
        if (stop()) break;
        if (existing.has(move.san)) continue;
        add(node, move.san, `Lo juega el ${Math.round(share * 100)} % (${gamesOf(move).toLocaleString('es')} partidas)`);
      }
    }
    for (const child of [...node.children]) {
      if (stop()) return;
      chess.move(child.san);
      await expand(child, ply + 1);
      chess.undo();
    }
  }

  await expand(start, chess.history().length);
  return {
    nodes: stats.nodes,
    cancelled: stats.cancelled,
    error: stats.error,
    errorKind: stats.errorKind,
    resumable: stats.error !== null && stats.errorKind !== 'auth',
  };
}
