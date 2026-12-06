/**
 * Opening catalogue used to start a generated repertoire without playing the moves by hand,
 * plus the helpers that translate a player's rating into Lichess explorer filters.
 */

export const OPENINGS = [
  // White
  { name: 'Italiana', color: 'white', moves: 'e4 e5 Nf3 Nc6 Bc4' },
  { name: 'Española (Ruy López)', color: 'white', moves: 'e4 e5 Nf3 Nc6 Bb5' },
  { name: 'Escocesa', color: 'white', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4' },
  { name: 'Gambito de rey', color: 'white', moves: 'e4 e5 f4' },
  { name: 'Apertura Vienesa', color: 'white', moves: 'e4 e5 Nc3' },
  { name: 'Gambito de dama', color: 'white', moves: 'd4 d5 c4' },
  { name: 'Sistema Londres', color: 'white', moves: 'd4 d5 Nf3 Nf6 Bf4' },
  { name: 'Catalana', color: 'white', moves: 'd4 Nf6 c4 e6 g3' },
  { name: 'Apertura Inglesa', color: 'white', moves: 'c4' },
  { name: 'Apertura Reti', color: 'white', moves: 'Nf3 d5 c4' },
  // Black
  { name: 'Siciliana', color: 'black', moves: 'e4 c5' },
  { name: 'Siciliana Dragón', color: 'black', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6' },
  { name: 'Siciliana Najdorf', color: 'black', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6' },
  { name: 'Defensa Francesa', color: 'black', moves: 'e4 e6' },
  { name: 'Defensa Caro-Kann', color: 'black', moves: 'e4 c6' },
  { name: 'Defensa Escandinava', color: 'black', moves: 'e4 d5' },
  { name: 'Defensa Pirc', color: 'black', moves: 'e4 d6 d4 Nf6 Nc3 g6' },
  { name: 'Defensa Petroff', color: 'black', moves: 'e4 e5 Nf3 Nf6' },
  { name: 'India de rey', color: 'black', moves: 'd4 Nf6 c4 g6' },
  { name: 'Defensa Nimzoindia', color: 'black', moves: 'd4 Nf6 c4 e6 Nc3 Bb4' },
  { name: 'Defensa Eslava', color: 'black', moves: 'd4 d5 c4 c6' },
  { name: 'Gambito de dama rehusado', color: 'black', moves: 'd4 d5 c4 e6' },
  { name: 'Defensa Holandesa', color: 'black', moves: 'd4 f5' },
];

/** The groups the Lichess explorer offers; each value is the lower bound of its group. */
const RATING_BUCKETS = [400, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];

/**
 * Explorer rating groups for a player of `elo`: the group they belong to and the next one up,
 * so the sample is larger and leans towards the opponents they would like to face.
 */
export function eloBuckets(elo) {
  const own = RATING_BUCKETS.reduce((best, bucket, index) => (bucket <= elo ? index : best), 0);
  return RATING_BUCKETS.slice(own, own + 2);
}

/** Human readable rating range of `eloBuckets(elo)`, e.g. "1600–2199". */
export function eloRangeLabel(elo) {
  const buckets = eloBuckets(elo);
  const last = buckets[buckets.length - 1];
  const next = RATING_BUCKETS[RATING_BUCKETS.indexOf(last) + 1];
  return next ? `${buckets[0]}–${next - 1}` : `${buckets[0]}+`;
}

/** Rating to suggest for the logged-in player: rapid, then the other formats, else a default. */
export function suggestedElo(account, fallback = 1500) {
  const perfs = account?.perfs ?? {};
  for (const key of ['rapid', 'blitz', 'classical', 'bullet']) {
    if (perfs[key]?.rating) return perfs[key].rating;
  }
  return fallback;
}
