import { Chess } from '../../node_modules/chess.js/dist/esm/chess.js';

/**
 * Parsed move tree node. The root node has san === null.
 * @typedef {{ san: string | null, children: PgnNode[] }} PgnNode
 */

export function splitGames(text) {
  const normalized = text.replace(/\r/g, '').replace(/^﻿/, '');
  const chunks = [];
  let current = [];
  let sawMoves = false;
  for (const line of normalized.split('\n')) {
    const isHeader = /^\s*\[\w+\s+".*"\]\s*$/.test(line);
    if (isHeader && sawMoves) {
      chunks.push(current.join('\n'));
      current = [];
      sawMoves = false;
    }
    if (!isHeader && line.trim() !== '') sawMoves = true;
    current.push(line);
  }
  if (current.join('').trim() !== '') chunks.push(current.join('\n'));
  return chunks;
}

export function parseHeaders(chunk) {
  const headers = {};
  const re = /^\s*\[(\w+)\s+"(.*)"\]\s*$/gm;
  let match = re.exec(chunk);
  while (match) {
    headers[match[1]] = match[2];
    match = re.exec(chunk);
  }
  return headers;
}

function tokenizeMovetext(chunk) {
  const body = chunk.replace(/^\s*\[\w+\s+".*"\]\s*$/gm, '');
  const tokens = [];
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (/\s/.test(ch)) {
      i += 1;
    } else if (ch === '{') {
      const end = body.indexOf('}', i);
      i = end === -1 ? body.length : end + 1;
    } else if (ch === ';') {
      const end = body.indexOf('\n', i);
      i = end === -1 ? body.length : end + 1;
    } else if (ch === '(' || ch === ')') {
      tokens.push(ch);
      i += 1;
    } else {
      let j = i;
      while (j < body.length && !/[\s(){};]/.test(body[j])) j += 1;
      tokens.push(body.slice(i, j));
      i = j;
    }
  }
  return tokens;
}

function cleanSan(token) {
  if (/^\$\d+$/.test(token)) return null;
  if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) return null;
  const stripped = token.replace(/^\d+\.(\.\.)?/, '').replace(/[!?]+$/, '');
  if (stripped === '' || /^\.+$/.test(stripped)) return null;
  return stripped;
}

/**
 * Parses movetext (with variations) into a tree, validating each move.
 * Invalid moves truncate the branch they appear in.
 */
function buildTree(tokens, startFen) {
  const root = { san: null, children: [] };
  const frames = [];
  let parentNode = root;
  let parentFen = startFen;
  let lastNode = null;
  let lastParent = null;
  let lastParentFen = startFen;
  let broken = false;

  for (const token of tokens) {
    if (token === '(') {
      frames.push({ parentNode, parentFen, lastNode, lastParent, lastParentFen, broken });
      if (lastNode) {
        parentNode = lastParent;
        parentFen = lastParentFen;
      }
      lastNode = null;
      broken = false;
    } else if (token === ')') {
      const frame = frames.pop();
      if (frame) ({ parentNode, parentFen, lastNode, lastParent, lastParentFen, broken } = frame);
    } else {
      const san = cleanSan(token);
      if (san && !broken) {
        const chess = new Chess(parentFen);
        let move = null;
        try {
          move = chess.move(san);
        } catch {
          move = null;
        }
        if (move) {
          let node = parentNode.children.find((child) => child.san === move.san);
          if (!node) {
            node = { san: move.san, children: [] };
            parentNode.children.push(node);
          }
          lastParent = parentNode;
          lastParentFen = parentFen;
          lastNode = node;
          parentNode = node;
          parentFen = chess.fen();
        } else {
          broken = true;
        }
      }
    }
  }
  return root;
}

/** Parses PGN text into a list of games with headers and a variation tree. */
export function parsePgn(text) {
  return splitGames(text)
    .map((chunk) => {
      const headers = parseHeaders(chunk);
      const startFen = headers.SetUp === '1' && headers.FEN ? headers.FEN : undefined;
      const tree = buildTree(tokenizeMovetext(chunk), startFen);
      return { headers, startFen, tree };
    })
    .filter((game) => game.tree.children.length > 0);
}

/** Returns the main line as a list of SAN strings. */
export function mainLine(tree) {
  const sans = [];
  let node = tree;
  while (node.children.length > 0) {
    node = node.children[0];
    sans.push(node.san);
  }
  return sans;
}

/** Serializes the main line plus headers back to PGN text. */
export function toPgn(headers, sans) {
  const head = Object.entries(headers)
    .map(([key, value]) => `[${key} "${value}"]`)
    .join('\n');
  const moves = sans
    .map((san, index) => (index % 2 === 0 ? `${index / 2 + 1}. ${san}` : san))
    .join(' ');
  return `${head}\n\n${moves} ${headers.Result ?? '*'}\n`;
}
