const sources = {};
const buffers = {};
let audioContext = null;

function context() {
  audioContext ??= new AudioContext({ latencyHint: 'interactive' });
  return audioContext;
}

/** Short synthesized click used when a chess.com sound could not be downloaded. */
function fallbackClick(name) {
  const ctx = context();
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const frequency = name === 'capture' ? 220 : name === 'illegal' ? 120 : 420;
  oscillator.frequency.value = frequency;
  oscillator.type = 'triangle';
  gain.gain.setValueAtTime(0.25, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start();
  oscillator.stop(ctx.currentTime + 0.1);
}

/**
 * Sounds are decoded once into memory and played through Web Audio. Creating and decoding an
 * <audio> element on every move briefly stalls the UI right when a piece lands.
 */
export async function loadSounds() {
  const urls = await window.api.loadSounds();
  for (const [name, url] of Object.entries(urls)) {
    if (!url) continue;
    try {
      const bytes = await window.api.soundBytes(name);
      if (bytes) {
        const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        buffers[name] = await context().decodeAudioData(copy);
        continue;
      }
    } catch {
      // Fall back to a media element below.
    }
    const audio = new Audio(url);
    audio.preload = 'auto';
    sources[name] = audio;
  }
}

export function play(name) {
  const buffer = buffers[name];
  if (buffer) {
    const ctx = context();
    if (ctx.state === 'suspended') ctx.resume();
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    node.start();
    return;
  }
  const source = sources[name];
  if (!source) {
    fallbackClick(name);
    return;
  }
  const clone = source.cloneNode();
  clone.play().catch(() => fallbackClick(name));
}

/** Picks the chess.com sound matching a chess.js move result. */
export function playMove(move, { isCheck, isOpponent = false, isGameOver = false }) {
  if (isGameOver) play('game-end');
  else if (isCheck) play('move-check');
  else if (move.promotion) play('promote');
  else if (move.san.startsWith('O-O')) play('castle');
  else if (move.captured) play('capture');
  else play(isOpponent ? 'move-opponent' : 'move-self');
}
