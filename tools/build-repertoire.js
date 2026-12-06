#!/usr/bin/env node
/**
 * Builds an opening repertoire tree from the Lichess masters database, sanity-checked
 * by Stockfish.
 *
 * usage: node tools/build-repertoire.js <qg|dragon|kid> [--threshold 0.02] [--depth 16] [--since 1990]
 * requires TOKEN (Lichess personal API token) in the environment or in ./.env
 *
 * - Our moves: most played master move that Stockfish rates within TOLERANCE_CP of its best,
 *   else the engine's best. `forcedOwn` pins the opening setup (e.g. the Dragon structure).
 * - Opponent moves: master replies weighted by frequency, dropping engine blunders; when the
 *   database has too few games the engine candidates are used instead.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Chess } = require('chess.js');

const ROOT = path.join(__dirname, '..');

function loadEnvFile() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
loadEnvFile();
const ENGINE = path.join(ROOT, 'node_modules', 'stockfish', 'bin', 'stockfish-19-single.js');

const CONFIGS = {
  qg: {
    name: 'Gambito de dama (blancas)',
    color: 'w',
    startMoves: ['d4'],
    forcedReplies: { d4: ['d5'] },
    forcedOwn: { 'd4 d5': 'c4' },
    maxPly: 30,
    file: 'gambito-de-dama-blancas',
  },
  kid: {
    name: 'Gambito de dama vs India de rey (blancas)',
    color: 'w',
    startMoves: ['d4'],
    forcedReplies: { d4: ['Nf6'], 'd4 Nf6 c4': ['g6'], 'd4 Nf6 c4 g6 Nc3': ['Bg7', 'd5'] },
    // Saemisch setup, pinned so the repertoire stays a single learnable system.
    forcedOwn: {
      'd4 Nf6': 'c4',
      'd4 Nf6 c4 g6': 'Nc3',
      'd4 Nf6 c4 g6 Nc3 Bg7': 'e4',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6': 'f3',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 O-O': 'f3',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O': 'Be3',
      'd4 Nf6 c4 g6 Nc3 d5': 'cxd5',
    },
    maxPly: 32,
    file: 'gambito-de-dama-vs-india-de-rey',
  },
  dragon: {
    name: 'Dragón acelerado (negras)',
    color: 'b',
    startMoves: [],
    forcedReplies: { '': ['e4'] },
    forcedOwn: {
      e4: 'c5',
      'e4 c5 Nf3': 'Nc6',
      'e4 c5 Nf3 Nc6 d4': 'cxd4',
      'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4': 'g6',
    },
    maxPly: 31,
    file: 'dragon-acelerado-negras',
  },
};

function fenKeyOf(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

const args = process.argv.slice(2);
const which = args[0];
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const config = CONFIGS[which];
if (!config) {
  process.stderr.write('usage: build-repertoire.js <qg|dragon> [--threshold n] [--depth n]\n');
  process.exit(1);
}
const THRESHOLD = option('threshold', 0.02);
const DEPTH = option('depth', 16);
const SINCE = option('since', 1990);
const WORKERS = option('workers', 6);
const MULTIPV = 4;
const TOLERANCE_CP = 35;
const MIN_BRANCH_P = 0.003;
const TAIL_PLIES = 6;
const DECIDED_CP = 600;
const MIN_OWN_GAMES = 20;
const MIN_OPP_GAMES = 10;
const MIN_OPP_SHARE = 0.04;
const MAX_OPP_MOVES = 4;
const OPP_BLUNDER_CP = 150;
const MIN_OWN_SCORE = 0.42;
const MASTERS_DELAY_MS = 250;

// ---------------------------------------------------------------- engine pool

class Worker {
  constructor() {
    this.child = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.buffer = '';
    this.job = null;
    this.child.stdout.on('data', (chunk) => this.onData(chunk.toString()));
    this.send('uci');
    this.send('setoption name Hash value 64');
    this.send(`setoption name MultiPV value ${MULTIPV}`);
  }

  send(command) {
    this.child.stdin.write(`${command}\n`);
  }

  onData(text) {
    this.buffer += text;
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() ?? '';
    for (const raw of lines) this.onLine(raw.trim());
  }

  onLine(line) {
    if (!this.job) return;
    if (line.startsWith('bestmove')) {
      const { resolve, lines } = this.job;
      this.job = null;
      resolve(lines.filter(Boolean));
      return;
    }
    if (!line.startsWith('info') || !line.includes(' pv ')) return;
    const num = (key) => {
      const match = line.match(new RegExp(`\\b${key} (-?\\d+)`));
      return match ? Number(match[1]) : undefined;
    };
    const multipv = num('multipv') ?? 1;
    const cp = num('cp');
    const mate = num('mate');
    if (cp === undefined && mate === undefined) return;
    this.job.lines[multipv - 1] = {
      score: mate !== undefined ? { mate } : { cp },
      pv: line.split(' pv ')[1].trim().split(/\s+/),
    };
  }

  run(fen) {
    return new Promise((resolve) => {
      this.job = { resolve, lines: [] };
      this.send('ucinewgame');
      this.send(`position fen ${fen}`);
      this.send(`go depth ${DEPTH}`);
    });
  }

  quit() {
    this.child.kill();
  }
}

const cachePath = path.join(__dirname, `cache-d${DEPTH}.json`);
const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {};
const workers = [];
const idle = [];
const waiting = [];
let analysed = 0;

function acquire() {
  const free = idle.pop();
  if (free) return Promise.resolve(free);
  if (workers.length < WORKERS) {
    const worker = new Worker();
    workers.push(worker);
    return Promise.resolve(worker);
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function release(worker) {
  const next = waiting.shift();
  if (next) next(worker);
  else idle.push(worker);
}

const inflight = new Map();

/** Returns engine lines (score from the side to move) for a FEN, cached. */
async function analyse(fen) {
  const key = fenKeyOf(fen);
  if (cache[key]) return cache[key];
  if (inflight.has(key)) return inflight.get(key);
  const promise = (async () => {
    const worker = await acquire();
    const lines = await worker.run(fen);
    release(worker);
    cache[key] = lines;
    analysed += 1;
    if (analysed % 25 === 0) {
      fs.writeFileSync(cachePath, JSON.stringify(cache));
      process.stderr.write(`  analysed ${analysed} new positions\n`);
    }
    return lines;
  })();
  inflight.set(key, promise);
  return promise;
}

/** Centipawns from the side to move (mates clamped). */
function cpOf(score) {
  if (score.mate !== undefined) {
    return score.mate > 0 ? 3000 - score.mate : -3000 - score.mate;
  }
  return Math.max(-3000, Math.min(3000, score.cp));
}

// ---------------------------------------------------------------- masters database

const mastersPath = path.join(__dirname, `cache-masters-${SINCE}.json`);
const mastersCache = fs.existsSync(mastersPath) ? JSON.parse(fs.readFileSync(mastersPath, 'utf8')) : {};
let mastersQueue = Promise.resolve();
let mastersFetched = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchMasters(fen) {
  const url =
    `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}` +
    `&moves=12&topGames=0&since=${SINCE}`;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    let response;
    try {
      response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.TOKEN}` } });
    } catch {
      process.stderr.write('  network error, retrying in 10s\n');
      await sleep(10000);
      continue;
    }
    if (response.status === 429) {
      process.stderr.write('  rate limited, waiting 65s\n');
      await sleep(65000);
      continue;
    }
    if (!response.ok) throw new Error(`masters API ${response.status}`);
    const data = await response.json();
    return {
      total: data.white + data.draws + data.black,
      moves: data.moves.map((m) => ({
        san: m.san,
        white: m.white,
        draws: m.draws,
        black: m.black,
        games: m.white + m.draws + m.black,
      })),
    };
  }
  throw new Error('masters API: too many retries');
}

/** Master moves for a FEN (cached, requests are serialised to respect the rate limit). */
function masters(fen) {
  const key = fenKeyOf(fen);
  if (mastersCache[key]) return Promise.resolve(mastersCache[key]);
  const job = mastersQueue.then(async () => {
    if (mastersCache[key]) return mastersCache[key];
    const result = await fetchMasters(fen);
    mastersCache[key] = result;
    mastersFetched += 1;
    if (mastersFetched % 20 === 0) {
      fs.writeFileSync(mastersPath, JSON.stringify(mastersCache));
      process.stderr.write(`  fetched ${mastersFetched} master positions\n`);
    }
    await sleep(MASTERS_DELAY_MS);
    return result;
  });
  mastersQueue = job.catch(() => undefined);
  return job;
}

// ---------------------------------------------------------------- builder

const report = { overridden: [], leaves: 0, nodes: 0 };

function pathLabel(sans) {
  return sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(' ');
}

function uciOf(move) {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

/** Engine score (side to move's view, centipawns) of playing `san` from `fen`. */
async function evalMove(fen, lines, san, fallbackCp) {
  const trial = new Chess(fen);
  const move = trial.move(san);
  const inLines = lines.find((l) => l.pv[0] === uciOf(move));
  if (inLines) return cpOf(inLines.score);
  const child = await analyse(trial.fen());
  return child.length ? -cpOf(child[0].score) : fallbackCp;
}

async function chooseUserMove(chess, sans) {
  const fen = chess.fen();
  const lines = await analyse(fen);
  if (lines.length === 0) return null;
  const bestCp = cpOf(lines[0].score);
  const forced = config.forcedOwn[sans.join(' ')];
  if (forced) return { san: forced, eval: await evalMove(fen, lines, forced, bestCp) };

  const data = await masters(fen);
  const mine = (m) => (config.color === 'w' ? m.white : m.black);
  const candidates = data.moves
    .filter((m) => m.games >= MIN_OWN_GAMES && (mine(m) + m.draws / 2) / m.games >= MIN_OWN_SCORE)
    .sort((a, b) => b.games - a.games);
  for (const candidate of candidates) {
    const cp = await evalMove(fen, lines, candidate.san, bestCp);
    if (bestCp - cp <= TOLERANCE_CP) return { san: candidate.san, eval: cp };
    report.overridden.push(
      `${pathLabel(sans)} | masters ${candidate.san} (${candidate.games} games, ${cp}) vs best (${bestCp})`
    );
  }
  const uci = lines[0].pv[0];
  const move = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return { san: move.san, eval: bestCp };
}

function normalise(list) {
  const total = list.reduce((sum, c) => sum + c.weight, 0);
  return list.map((c) => ({ ...c, p: c.weight / total })).sort((a, b) => b.p - a.p);
}

/** Opponent replies from master games, with engine blunders removed. */
async function mastersReplies(fen, lines, bestCp) {
  const data = await masters(fen);
  const eligible = data.moves
    .filter((m) => m.games >= MIN_OPP_GAMES && m.games / data.total >= MIN_OPP_SHARE)
    .slice(0, MAX_OPP_MOVES);
  const kept = [];
  for (const m of eligible) {
    const cp = await evalMove(fen, lines, m.san, bestCp);
    if (bestCp - cp <= OPP_BLUNDER_CP) kept.push({ san: m.san, weight: m.games });
  }
  return kept;
}

/** Fallback when the database has no usable data: engine candidates. */
function engineReplies(fen, lines, bestCp) {
  const list = [];
  for (const line of lines) {
    const loss = bestCp - cpOf(line.score);
    if (loss > 70) continue;
    const uci = line.pv[0];
    const move = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    list.push({ san: move.san, weight: Math.exp(-loss / 50) });
  }
  return list;
}

async function opponentCandidates(chess, sans) {
  const fen = chess.fen();
  const forced = config.forcedReplies[sans.join(' ')];
  const lines = await analyse(fen);
  if (lines.length === 0) return [];
  const bestCp = cpOf(lines[0].score);
  let list = await mastersReplies(fen, lines, bestCp);
  if (list.length === 0) list = engineReplies(fen, lines, bestCp);
  if (forced) {
    list = list.filter((c) => forced.includes(c.san));
    if (list.length === 0) list = forced.map((san) => ({ san, weight: 1 }));
  }
  return normalise(list);
}

/** Expands the position in `chess`; returns child nodes for the side to move. */
async function expand(chess, sans, pathP, tail) {
  if (chess.isGameOver()) return [];
  const userTurn = chess.turn() === config.color;
  if (userTurn) {
    const choice = await chooseUserMove(chess, sans);
    if (!choice) return [];
    const node = { san: choice.san, children: [] };
    chess.move(choice.san);
    report.nodes += 1;
    const decided = Math.abs(choice.eval) > DECIDED_CP;
    const nextSans = [...sans, choice.san];
    if (!decided) node.children = await expand(chess, nextSans, pathP, tail);
    chess.undo();
    if (node.children.length === 0) report.leaves += 1;
    return [node];
  }
  if (sans.length >= config.maxPly) return [];
  const inTail = pathP < THRESHOLD;
  if (inTail && tail <= 0) return [];
  let candidates = await opponentCandidates(chess, sans);
  if (inTail) candidates = candidates.slice(0, 1).map((c) => ({ ...c, p: 1 }));
  const nodes = [];
  const jobs = [];
  for (const candidate of candidates) {
    const childP = pathP * candidate.p;
    if (childP < MIN_BRANCH_P && !inTail) continue;
    const nextTail = childP < THRESHOLD ? (inTail ? tail - 2 : TAIL_PLIES) : tail;
    const clone = new Chess(chess.fen());
    clone.move(candidate.san);
    const node = { san: candidate.san, children: [] };
    nodes.push(node);
    report.nodes += 1;
    jobs.push(
      expand(clone, [...sans, candidate.san], childP, nextTail).then((children) => {
        node.children = children;
      })
    );
  }
  await Promise.all(jobs);
  return nodes;
}

// ---------------------------------------------------------------- output

function countLines(node) {
  if (node.children.length === 0) return 1;
  return node.children.reduce((sum, child) => sum + countLines(child), 0);
}

function writeMoves(parent, ply, out, forceNumber) {
  if (parent.children.length === 0) return;
  const [main, ...alts] = parent.children;
  const number = (p) => (p % 2 === 0 ? `${p / 2 + 1}. ` : forceNumber ? `${(p - 1) / 2 + 1}... ` : '');
  out.push(`${number(ply)}${main.san}`);
  for (const alt of alts) {
    out.push('(');
    out.push(`${ply % 2 === 0 ? `${ply / 2 + 1}. ` : `${(ply - 1) / 2 + 1}... `}${alt.san}`);
    writeMoves(alt, ply + 1, out, false);
    out.push(')');
  }
  writeMoves(main, ply + 1, out, alts.length > 0);
}

function sortTree(node) {
  // Most likely branch first is already ensured by candidate ordering.
  for (const child of node.children) sortTree(child);
}

async function main() {
  const chess = new Chess();
  const root = { san: null, children: [] };
  let cursor = root;
  const prefix = [];
  for (const san of config.startMoves) {
    chess.move(san);
    const node = { san, children: [] };
    cursor.children.push(node);
    cursor = node;
    prefix.push(san);
  }
  // The very first move for black repertoires (1.e4) is forced via forcedReplies['']
  cursor.children = await expand(chess, prefix, 1, TAIL_PLIES);
  sortTree(root);
  fs.writeFileSync(cachePath, JSON.stringify(cache));
  fs.writeFileSync(mastersPath, JSON.stringify(mastersCache));
  for (const worker of workers) worker.quit();

  const out = [];
  writeMoves(root, 0, out, true);
  const pgn = [
    `[Event "${config.name}"]`,
    `[White "${config.color === 'w' ? 'Repertorio' : 'Rival'}"]`,
    `[Black "${config.color === 'b' ? 'Repertorio' : 'Rival'}"]`,
    '[Result "*"]',
    '',
    `${out.join(' ')} *`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, 'repertoires', `${config.file}.pgn`), pgn);
  fs.writeFileSync(
    path.join(ROOT, 'repertoires', `${config.file}.json`),
    JSON.stringify({ name: config.name, color: config.color === 'w' ? 'white' : 'black', root })
  );
  process.stdout.write(
    `${config.name}: ${countLines(root)} lines, ${report.nodes} moves, ${analysed} new analyses\n`
  );
  for (const line of report.overridden) process.stdout.write(`OVERRIDE ${line}\n`);
}

main();
