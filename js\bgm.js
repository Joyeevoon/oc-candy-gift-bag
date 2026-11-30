// Background music: a soft music-box waltz played live with Web Audio.
// Nothing is downloaded and no audio file ships with the page (the mini-tool package only allows
// html / css / js / images / fonts / json), so the tune is written here as notes.
let ctx = null, master = null, timer = 0, playing = false, nextT = 0, step = 0;
const BPM = 92, BEAT = 60 / BPM, EIGHTH = BEAT / 2;

// C major pentatonic-ish lullaby, 3/4, eighth-note grid: [melody midi | 0 = rest]
const MEL = [
  76, 0, 79, 0, 84, 83, 81, 0, 79, 0, 76, 0,
  77, 0, 81, 0, 84, 0, 83, 81, 79, 0, 0, 0,
  76, 0, 79, 0, 84, 86, 88, 0, 86, 84, 83, 0,
  81, 0, 79, 0, 77, 76, 74, 0, 72, 0, 0, 0,
];
// one chord per bar (root, third, fifth)
const BASS = [[48, 55, 64], [53, 60, 69], [48, 55, 64], [55, 62, 71], [57, 64, 72], [53, 60, 69], [50, 57, 65], [55, 59, 67]];
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function ac() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch (e) { return null; }
  master = ctx.createGain(); master.gain.value = 0;
  master.connect(ctx.destination);
  return ctx;
}
// a music-box tine: bright attack, long soft decay, a quiet octave partial
function tine(f, t, vol, dur) {
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
  o.type = 'sine'; o.frequency.value = f;
  o2.type = 'sine'; o2.frequency.value = f * 2.01;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(vol * 0.25, t + 0.006);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.4);
  o.connect(g).connect(master); o2.connect(g2).connect(master);
  o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}
function schedule() {
  if (!playing || !ctx) return;
  // schedule ~0.6 s ahead; the timer only tops the queue up
  while (nextT < ctx.currentTime + 0.6) {
    const i = step % MEL.length;
    const m = MEL[i];
    if (m) tine(hz(m), nextT, 0.11, 1.6);
    if (i % 6 === 0) {                                  // downbeat of each 3/4 bar: the chord, gently rolled
      const ch = BASS[(Math.floor(step / 6)) % BASS.length];
      ch.forEach((n, k) => tine(hz(n), nextT + k * 0.045, k ? 0.04 : 0.06, 2.4));
    } else if (i % 2 === 0) {                           // beats 2 and 3: a soft fifth
      const ch = BASS[(Math.floor(step / 6)) % BASS.length];
      tine(hz(ch[2]), nextT, 0.025, 0.9);
    }
    nextT += EIGHTH; step++;
  }
}

export const bgm = {
  // must be called from a user gesture the first time (browsers keep audio muted until then)
  start() {
    if (!ac() || playing) return;
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => {});
    playing = true;
    nextT = ctx.currentTime + 0.1;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.55, ctx.currentTime + 1.2);
    schedule();
    clearInterval(timer); timer = setInterval(schedule, 200);
  },
  stop() {
    if (!ctx || !playing) return;
    playing = false;
    clearInterval(timer);
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
  },
  get playing() { return playing; },
  // page hidden: silence and stop the clock; shown again: carry on
  pause() { if (ctx && ctx.suspend) ctx.suspend().catch(() => {}); clearInterval(timer); },
  resume() {
    if (!ctx || !playing) return;
    if (ctx.resume) ctx.resume().catch(() => {});
    nextT = Math.max(nextT, ctx.currentTime + 0.1);
    clearInterval(timer); timer = setInterval(schedule, 200);
  },
};
