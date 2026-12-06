import { Chess } from '../../../node_modules/chess.js/dist/esm/chess.js';
import { evaluatePositions } from '../../lib/review.js';
import { FORMATS, FORMAT_IDS } from './formats.js';
import { extractGameMetrics, resultScore } from './metrics.js';

const STORE_KEY = 'profile';
const MAX_GAMES = 400;
const GAMES_PER_FORMAT = 20;
const MIN_PLIES = 14;
const PROFILE_DEPTH = 12;
const IMPORT_PAUSE_MS = 400;
const STANDARD_START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const RESULTS = new Set(['1-0', '0-1', '1/2-1/2']);
const UNFINISHED = new Set(['created', 'started', 'aborted', 'noStart', 'unknownFinish']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Keeps the rated Lichess games of the player (the ones they finish here and the latest ones
 * imported from their account) and turns them into skill metrics. Games are queued and analysed
 * with Stockfish one at a time; only the resulting counters are kept, not the evaluations.
 */
export class ProfileService {
  constructor(ctx) {
    this.ctx = ctx;
    this.games = [];
    this.lastImportAt = 0;
    this.loadPromise = null;
  }

  load() {
    this.loadPromise ??= this.ctx.store.load(STORE_KEY, { games: [] }).then((data) => {
      this.games = data.games ?? [];
      this.lastImportAt = data.lastImportAt ?? 0;
    });
    return this.loadPromise;
  }

  save() {
    return this.ctx.store.save(STORE_KEY, { games: this.games, lastImportAt: this.lastImportAt });
  }

  // ---------- adding games ----------

  /** Called when a Lichess game ends here. */
  async recordLichessGame(snapshot) {
    await this.load();
    const added = this.add(snapshot);
    if (added) await this.save();
    return added;
  }

  /**
   * Queues a finished rated standard game of a known format. `snapshot.ucis` are its moves.
   * Returns false when the game is not eligible or is already stored.
   */
  add(snapshot) {
    const { id, rated, result, ucis, color, speed } = snapshot;
    const startFen = snapshot.startFen && snapshot.startFen !== 'startpos' ? snapshot.startFen : STANDARD_START;
    if (!rated || !FORMAT_IDS.has(speed) || !RESULTS.has(result) || ucis.length < MIN_PLIES || startFen !== STANDARD_START) return false;
    if (this.games.some((game) => game.id === id)) return false;
    this.games.push({
      id,
      ts: snapshot.ts,
      color,
      result,
      speed,
      myRating: snapshot.myRating ?? null,
      oppRating: snapshot.oppRating ?? null,
      opponent: snapshot.opponent ?? null,
      score: resultScore(result, color),
      ucis,
      metrics: null,
    });
    this.games.sort((a, b) => b.ts - a.ts);
    this.games.length = Math.min(this.games.length, MAX_GAMES);
    return true;
  }

  /**
   * Downloads the latest rated games of each format from the player's Lichess account.
   * `onStatus(text)` reports what is being fetched. Returns `{ added, error }`.
   */
  async importRecent(username, { onStatus } = {}) {
    await this.load();
    let added = 0;
    for (const format of FORMATS) {
      onStatus?.(`Descargando tus partidas ${format.label.toLowerCase()}…`);
      const result = await this.ctx.lichess.userGames(username, format.id, GAMES_PER_FORMAT);
      if (!result.ok) return { added, error: result.error };
      for (const game of result.games) {
        const snapshot = this.fromLichessExport(game, username);
        if (snapshot && this.add(snapshot)) added += 1;
      }
      await sleep(IMPORT_PAUSE_MS);
    }
    this.lastImportAt = Date.now();
    await this.save();
    return { added, error: null };
  }

  /** Converts a game of the Lichess export (SAN moves) to the stored shape; null if unusable. */
  fromLichessExport(game, username) {
    if (UNFINISHED.has(game.status) || game.variant !== 'standard' || game.initialFen) return null;
    const me = username.toLowerCase();
    const color = game.white.id === me ? 'w' : game.black.id === me ? 'b' : null;
    if (!color) return null;
    const chess = new Chess();
    const ucis = [];
    try {
      for (const san of game.moves.split(' ').filter(Boolean)) {
        const move = chess.move(san);
        ucis.push(move.from + move.to + (move.promotion ?? ''));
      }
    } catch {
      return null;
    }
    const mine = color === 'w' ? game.white : game.black;
    const theirs = color === 'w' ? game.black : game.white;
    return {
      id: game.id,
      ts: game.createdAt,
      color,
      ucis,
      result: game.winner === 'white' ? '1-0' : game.winner === 'black' ? '0-1' : '1/2-1/2',
      rated: game.rated,
      speed: game.speed,
      myRating: mine.rating,
      oppRating: theirs.rating,
      opponent: theirs.name,
    };
  }

  // ---------- queries ----------

  /** Games still to analyse; those of `prefer` (a format id) come first. */
  pending(prefer = null) {
    const queue = this.games.filter((game) => !game.metrics);
    return prefer ? [...queue.filter((g) => g.speed === prefer), ...queue.filter((g) => g.speed !== prefer)] : queue;
  }

  /** Analysed games of one format, newest first. */
  analysed(format) {
    return this.games.filter((game) => game.metrics && game.speed === format);
  }

  // ---------- analysis ----------

  /**
   * Analyses the queued games one after another. `isCancelled` is checked between engine calls;
   * a game interrupted midway stays queued. `onProgress(done, total)` reports finished games.
   */
  async analysePending({ prefer, isCancelled, onProgress, onGameDone }) {
    await this.load();
    const queue = this.pending(prefer);
    let done = 0;
    onProgress?.(done, queue.length);
    for (const game of queue) {
      if (isCancelled()) return;
      const { fens, plies } = this.replay(game.ucis);
      const evals = await evaluatePositions(this.ctx.engine, fens, { depth: PROFILE_DEPTH, isCancelled });
      if (!evals) return;
      game.metrics = extractGameMetrics({ evals, plies, fens, color: game.color });
      game.ucis = null; // The counters are enough from now on.
      await this.save();
      done += 1;
      onProgress?.(done, queue.length);
      onGameDone?.(game);
    }
  }

  /** Positions and verbose moves of a game given as UCI moves from the standard start. */
  replay(ucis) {
    const chess = new Chess(STANDARD_START);
    const fens = [chess.fen()];
    const plies = [];
    for (const uci of ucis) {
      plies.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }));
      fens.push(chess.fen());
    }
    return { fens, plies };
  }
}
