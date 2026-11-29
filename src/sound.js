// Every sound is synthesised on the spot with Web Audio: no audio files, and nothing
// plays until the visitor switches sound on.
let ac = null;
let master = null;
let echo = null;
let on = false;
let washNodes = null;
let lull = null;
let noise = null;

function ensure() {
  if (ac) return ac;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0.55;
    master.connect(ac.destination);
    // a short feedback echo gives the bells and the music box some air
    const delay = ac.createDelay(1);
    delay.delayTime.value = 0.29;
    const fb = ac.createGain();
    fb.gain.value = 0.3;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    echo = ac.createGain();
    echo.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(master);
  } catch (e) {
    ac = null;
  }
  return ac;
}

// Must be called from a click / key handler the first time (browsers require a gesture).
export function setSound(v) {
  on = !!v;
  if (on) {
    if (ensure()) { try { ac.resume(); } catch (e) { /* stays suspended until the next gesture */ } }
  } else {
    stopWashSound();
    stopLullaby();
  }
  return on && !!ac;
}
export const soundOn = () => on && !!ac;

function tone({ type = 'sine', f0, f1 = f0, dur = 0.15, gain = 0.2, when = 0, attack = 0.006, wet = false }) {
  if (!on || !ac) return;
  const t0 = ac.currentTime + when;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(master);
  if (wet) g.connect(echo);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}
function noiseBuffer() {
  if (noise) return noise;
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}
function puff(dur, freq, gain, when = 0) {
  if (!on || !ac) return;
  const t0 = ac.currentTime + when;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer();
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(bp);
  bp.connect(g);
  g.connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

export const sfx = {
  boop() {
    tone({ f0: 640, f1: 300, dur: 0.15, gain: 0.26 });
    tone({ type: 'triangle', f0: 1280, f1: 640, dur: 0.07, gain: 0.05 });
  },
  squeak() {
    tone({ type: 'triangle', f0: 860, f1: 1480, dur: 0.1, gain: 0.13 });
    tone({ type: 'triangle', f0: 1480, f1: 1020, dur: 0.16, gain: 0.13, when: 0.1 });
  },
  grab() { tone({ f0: 300, f1: 620, dur: 0.16, gain: 0.12 }); },
  whee() { tone({ type: 'triangle', f0: 560, f1: 250, dur: 0.24, gain: 0.07 }); },
  plop(v = 1) {
    tone({ f0: 170, f1: 70, dur: 0.2, gain: 0.16 + 0.1 * Math.min(1, v) });
    puff(0.07, 700, 0.06);
  },
  click() { tone({ type: 'square', f0: 1700, f1: 850, dur: 0.035, gain: 0.04 }); },
  tick() { tone({ f0: 880, dur: 0.06, gain: 0.05 }); },
  ding() { [1318.5, 1975.5, 2637].forEach((f, i) => tone({ f0: f, dur: 1.5 - i * 0.35, gain: 0.13 / (i + 1), wet: true })); },
  sparkle() { [0, 0.07, 0.14, 0.22].forEach((w, i) => tone({ f0: 1568 * Math.pow(1.189, i), dur: 0.35, gain: 0.05, when: w, wet: true })); },
  pop() { tone({ f0: 420, f1: 880, dur: 0.07, gain: 0.08 }); },
  // chalk on a board: a few short, bright scratches
  scribble() { for (let i = 0; i < 3; i++) puff(0.03 + Math.random() * 0.03, 2600 + Math.random() * 2400, 0.035, i * 0.065 + Math.random() * 0.02); },
};

// ---- the washing machine: filtered noise that sloshes, over a low motor hum
export function startWashSound() {
  if (!on || !ac || washNodes) return;
  const t0 = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer();
  src.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 240;
  bp.Q.value = 0.7;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.1, t0 + 0.8);
  const lfo = ac.createOscillator();
  lfo.frequency.value = 2.4;
  const lg = ac.createGain();
  lg.gain.value = 0.05;
  lfo.connect(lg);
  lg.connect(g.gain);
  const hum = ac.createOscillator();
  hum.frequency.value = 58;
  const hg = ac.createGain();
  hg.gain.setValueAtTime(0.0001, t0);
  hg.gain.exponentialRampToValueAtTime(0.07, t0 + 0.8);
  src.connect(bp);
  bp.connect(g);
  g.connect(master);
  hum.connect(hg);
  hg.connect(master);
  src.start();
  lfo.start();
  hum.start();
  washNodes = { src, lfo, hum, g, hg };
}
export function stopWashSound() {
  if (!washNodes) return;
  const { src, lfo, hum, g, hg } = washNodes;
  washNodes = null;
  if (!ac) return;
  const t0 = ac.currentTime;
  for (const p of [g.gain, hg.gain]) {
    p.cancelScheduledValues(t0);
    p.setTargetAtTime(0.0001, t0, 0.12);
  }
  for (const n of [src, lfo, hum]) { try { n.stop(t0 + 0.7); } catch (e) { /* already stopped */ } }
}

// ---- bedtime: an original little music-box waltz (C pentatonic), looped
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const TUNE = [ // [midi note, beats]; three beats to the bar
  [76, 1], [79, 1], [76, 1], [74, 2], [72, 1], [76, 1], [79, 1], [81, 1], [79, 3],
  [76, 1], [79, 1], [76, 1], [74, 2], [72, 1], [74, 1], [76, 1], [74, 1], [72, 3],
  [81, 1], [79, 1], [76, 1], [79, 2], [76, 1], [74, 1], [72, 1], [74, 1], [76, 3],
  [76, 1], [79, 1], [76, 1], [74, 2], [72, 1], [69, 1], [72, 1], [74, 1], [72, 3],
];
const BASS = [48, 43, 45, 43, 48, 43, 41, 48, 45, 48, 41, 43, 48, 43, 41, 48]; // one per bar

function pluck(freq, t0, gain = 0.1) {
  // a struck tine: fundamental, a soft octave, and a brief metallic ping
  [[1, 1, 2.2], [2, 0.22, 1.1], [5.4, 0.05, 0.12]].forEach(([mul, amp, dur]) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = freq * mul;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain * amp, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    g.connect(echo);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  });
}
export function startLullaby() {
  if (!on || !ac || lull) return;
  const beat = 60 / 74;
  const st = { i: 0, next: ac.currentTime + 0.3, pos: 0, timer: 0 };
  st.timer = setInterval(() => {
    if (!ac || !on) return;
    if (st.next < ac.currentTime) st.next = ac.currentTime + 0.1; // the tab was asleep: pick the tune back up
    while (st.next < ac.currentTime + 0.4) {
      const [m, b] = TUNE[st.i];
      pluck(hz(m), st.next);
      if (st.pos % 3 === 0) pluck(hz(BASS[(st.pos / 3) % BASS.length]), st.next, 0.06);
      st.next += b * beat;
      st.pos += b;
      st.i = (st.i + 1) % TUNE.length;
      if (st.i === 0) st.pos = 0;
    }
  }, 120);
  lull = st;
}
export function stopLullaby() {
  if (!lull) return;
  clearInterval(lull.timer);
  lull = null;
}
