/**
 * Time formats as Lichess defines them: the estimated duration of a game is
 * initial time + 40 × increment (in seconds), and each range below is its own rating pool.
 * (Ultrabullet, under 30 s, and correspondence play are not part of the profile.)
 */
export const FORMATS = [
  { id: 'bullet', label: 'Bullet', rule: 'menos de 3 min' },
  { id: 'blitz', label: 'Blitz', rule: 'de 3 a 8 min' },
  { id: 'rapid', label: 'Rápidas', rule: 'de 8 a 25 min' },
  { id: 'classical', label: 'Clásicas', rule: '25 min o más' },
];

export const FORMAT_IDS = new Set(FORMATS.map((format) => format.id));
