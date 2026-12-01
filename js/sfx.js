// Tiny synthesized sound kit — squish, boing, pop, sparkle, seal, shutter.
let ctx = null, on = true;
// a device without Web Audio (or one that refuses it) just stays silent; nothing else breaks
const ac = () => {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch (e) { return null; }
  return ctx;
};

function tone(f0, f1, dur, type = 'sine', vol = 0.18, delay = 0) {
  if (!on) return;
  const c = ac(); if (!c) return;
  if (c.state === 'suspended' && c.resume) c.resume().catch(() => {});
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.2, hp = 800, delay = 0) {
  if (!on) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  const s = c.createBufferSource(); s.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination);
  s.start(t);
}

export const sfx = {
  set enabled(v) { on = v; },
  get enabled() { return on; },
  squish(k = 1) { tone(260 * k, 120 * k, 0.22, 'sine', 0.16); noise(0.12, 0.05, 300); },
  boing(k = 1) { tone(180 * k, 420 * k, 0.12, 'sine', 0.12); tone(420 * k, 260 * k, 0.25, 'sine', 0.08, 0.1); },
  pop() { noise(0.09, 0.45, 1400); tone(900, 1600, 0.06, 'square', 0.06); tone(520, 180, 0.18, 'sine', 0.12, 0.03); },
  drop() { tone(1200 + Math.random() * 500, 700, 0.12, 'triangle', 0.07); },
  sparkle() { for (let i = 0; i < 5; i++) tone(1800 + i * 300 + Math.random() * 200, 2600, 0.18, 'sine', 0.04, i * 0.05); },
  seal() { noise(0.5, 0.12, 2200); tone(500, 900, 0.3, 'sine', 0.06, 0.9); tone(700, 1300, 0.4, 'sine', 0.06, 1.15); },
  unseal() { noise(0.4, 0.1, 2400); tone(800, 400, 0.3, 'sine', 0.05); },
  shutter() { noise(0.06, 0.4, 2000); noise(0.08, 0.3, 1200, 0.09); },
  tap() { tone(1500, 1300, 0.05, 'sine', 0.05); },
  chime() { [880, 1108, 1318, 1760].forEach((f, i) => tone(f, f, 0.5, 'sine', 0.06, i * 0.08)); },
};
