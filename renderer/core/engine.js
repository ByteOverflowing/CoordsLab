/** Win probability (0-100) for the side the centipawn score favours. */
export function winPercent(cp) {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Converts a score object { cp?, mate? } (white perspective) into centipawns. */
export function scoreToCp(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 10000 - score.mate : -10000 - score.mate;
  return score.cp ?? 0;
}

export function formatScore(score) {
  if (score.mate !== undefined) {
    return score.mate === 0 ? '#' : `${score.mate > 0 ? '' : '-'}M${Math.abs(score.mate)}`;
  }
  if (Math.abs(score.cp ?? 0) >= 10000) return '#'; // A finished game scored as mate
  const value = (score.cp ?? 0) / 100;
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
}

function parseInfo(line, whiteToMove) {
  if (!line.startsWith('info') || !line.includes(' pv ')) return null;
  const read = (key) => {
    const match = line.match(new RegExp(`\\b${key} (-?\\d+)`));
    return match ? Number(match[1]) : undefined;
  };
  const depth = read('depth');
  const multipv = read('multipv') ?? 1;
  const cp = read('cp');
  const mate = read('mate');
  if (depth === undefined || (cp === undefined && mate === undefined)) return null;
  const sign = whiteToMove ? 1 : -1;
  const score = mate !== undefined ? { mate: mate * sign } : { cp: cp * sign };
  const pv = line.split(' pv ')[1].trim().split(/\s+/);
  return { depth, multipv, score, pv };
}

/** Promise-based UCI wrapper around the engine child process in the main process. */
export class Engine {
  constructor() {
    this.ready = false;
    this.job = null;
    this.pendingStart = null;
    this.readyResolvers = [];
    this.variant = 'lite';
    this.restarts = [];
    this.onLost = null;
    this.onRestart = null;
    window.api.onEngineLine((line) => this.handleLine(line));
    window.api.onEngineExit(() => this.handleExit());
  }

  async start(variant) {
    this.variant = variant;
    this.ready = false;
    // The previous engine is gone and will never answer: release its search so the new one is not left waiting for it.
    const stale = this.job;
    this.job = null;
    this.pendingStart = null;
    this.readyResolvers = [];
    stale?.resolve({ lines: [], best: null });
    await window.api.startEngine(variant);
    const wait = new Promise((resolve) => this.readyResolvers.push(resolve));
    window.api.sendEngine('uci');
    await wait;
    window.api.sendEngine('setoption name Hash value 64');
    window.api.sendEngine('isready');
    await new Promise((resolve) => this.readyResolvers.push(resolve));
    this.ready = true;
  }

  /** The engine process died unexpectedly: release waiting callers and start a new one. */
  handleExit() {
    const job = this.job;
    this.ready = false;
    this.job = null;
    this.pendingStart = null;
    this.readyResolvers = [];
    job?.resolve({ lines: [], best: null });
    this.onLost?.();
    const now = Date.now();
    this.restarts = this.restarts.filter((t) => now - t < 60000);
    if (this.restarts.length >= 5) return; // Crash loop: give up instead of spinning.
    this.restarts.push(now);
    setTimeout(async () => {
      await this.start(this.variant);
      this.onRestart?.();
    }, 400);
  }

  handleLine(line) {
    if (line === 'uciok' || line === 'readyok') {
      const resolve = this.readyResolvers.shift();
      if (resolve) resolve();
      return;
    }
    const job = this.job;
    if (!job) return;
    if (line.startsWith('bestmove')) {
      const best = line.split(/\s+/)[1];
      this.job = null;
      job.resolve({ lines: job.lines.filter(Boolean), best: best === '(none)' ? null : best });
      if (this.pendingStart) {
        const start = this.pendingStart;
        this.pendingStart = null;
        start();
      }
      return;
    }
    const info = parseInfo(line, job.whiteToMove);
    if (info) {
      job.lines[info.multipv - 1] = info;
      if (job.onInfo) job.onInfo(job.lines.filter(Boolean));
    }
  }

  /**
   * Analyses a FEN. A new call cancels the running search; the cancelled promise
   * still resolves with whatever was found.
   */
  analyze(fen, { depth = 16, multipv = 1, movetime = null, onInfo = null } = {}) {
    return new Promise((resolve) => {
      const begin = () => {
        this.job = {
          resolve,
          onInfo,
          lines: [],
          whiteToMove: fen.split(' ')[1] === 'w',
        };
        window.api.sendEngine(`setoption name MultiPV value ${multipv}`);
        window.api.sendEngine(`position fen ${fen}`);
        window.api.sendEngine(movetime ? `go movetime ${movetime}` : `go depth ${depth}`);
      };
      if (this.job) {
        this.pendingStart = begin;
        window.api.sendEngine('stop');
      } else {
        begin();
      }
    });
  }

  /** Sets playing strength. elo = null means full strength. */
  configure({ elo = null, skill = 20 } = {}) {
    window.api.sendEngine(`setoption name UCI_LimitStrength value ${elo ? 'true' : 'false'}`);
    if (elo) window.api.sendEngine(`setoption name UCI_Elo value ${elo}`);
    window.api.sendEngine(`setoption name Skill Level value ${skill}`);
  }

  stop() {
    this.pendingStart = null;
    if (this.job) window.api.sendEngine('stop');
  }
}
