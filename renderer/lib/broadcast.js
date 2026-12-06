import { mainLine, parseHeaders, parsePgn, splitGames } from './pgn.js';

const CLOCK = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d+))?\]/g;

/** Clock remaining (ms) after each ply, in move order; missing clocks stay null. */
function parseClocks(chunk, plyCount) {
  const body = chunk.replace(/^\s*\[\w+\s+".*"\]\s*$/gm, '');
  const clocks = [];
  for (const comment of body.match(/\{[^}]*\}/g) ?? []) {
    CLOCK.lastIndex = 0;
    const m = CLOCK.exec(comment);
    clocks.push(m ? ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number((m[4] ?? '0').padEnd(3, '0').slice(0, 3)) : null);
  }
  return clocks.length === plyCount ? clocks : clocks.slice(0, plyCount);
}

/**
 * Splits the PGN of a broadcast round into games. Unlike a plain import, games without moves
 * are kept (a round lists its boards before the first move is played).
 * Each game: { id, board, headers, sans, clocks, startFen, finished }.
 */
export function parseBroadcastPgn(text) {
  return splitGames(text)
    .map((chunk) => {
      const headers = parseHeaders(chunk);
      const parsed = parsePgn(chunk)[0];
      const sans = parsed ? mainLine(parsed.tree) : [];
      const site = headers.GameURL ?? headers.Site ?? '';
      const id = site.split('/').filter(Boolean).pop() ?? `${headers.White}-${headers.Black}`;
      return {
        id,
        board: headers.Round ?? '',
        headers,
        sans,
        clocks: parseClocks(chunk, sans.length),
        startFen: parsed?.startFen,
        finished: (headers.Result ?? '*') !== '*',
      };
    })
    .filter((game) => game.headers.White || game.headers.Black);
}
