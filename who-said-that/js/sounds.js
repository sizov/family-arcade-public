// Small synthesized sounds, no audio files. Browsers allow sound only after a tap.
let ctx = null;

export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!ctx && AC) ctx = new AC();
  if (ctx?.state === 'suspended') ctx.resume();
}

function note(freq, start, length, gain = 0.15) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  vol.gain.setValueAtTime(gain, t);
  vol.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(vol).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length);
}

export const sounds = {
  card: () => note(440, 0, 0.12),
  right: () => [523, 659, 784].forEach((f, i) => note(f, i * 0.09, 0.25)),
  wrong: () => [330, 262].forEach((f, i) => note(f, i * 0.14, 0.25)),
  results: () => [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.14, 0.45)),
};
