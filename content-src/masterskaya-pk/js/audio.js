// Звуки синтезируются на лету через Web Audio — аудиофайлов в игре нет.
let ctx = null;
let muted = false;
let hum = null;
try { muted = localStorage.getItem('pcw-muted') === '1'; } catch { /* хранилище недоступно */ }

function ac() {
  if (muted) return null;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(f0, f1, dur, type = 'sine', vol = 0.1, delay = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function noiseBuffer(a, dur) {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function noise(dur, cutoff, vol, delay = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuffer(a, dur);
  f.type = 'lowpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(a.destination);
  s.start(t);
}

function stopHum() {
  if (!hum) return;
  try { hum.g.gain.setTargetAtTime(0, hum.g.context.currentTime, 0.15); hum.s.stop(hum.g.context.currentTime + 0.6); } catch { /* уже остановлен */ }
  hum = null;
}

function startHum() {
  const a = ac(); if (!a || hum) return;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuffer(a, 2); s.loop = true;
  f.type = 'lowpass'; f.frequency.value = 260;
  g.gain.setValueAtTime(0.0001, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.07, a.currentTime + 1.6);
  s.connect(f).connect(g).connect(a.destination);
  s.start();
  hum = { s, g };
}

export const sfx = {
  pick() { tone(520, 800, 0.09, 'triangle', 0.09); },
  drop() { tone(430, 300, 0.1, 'triangle', 0.06); },
  place() { noise(0.07, 2600, 0.22); tone(150, 70, 0.14, 'sine', 0.28); },
  click(delay = 0) { noise(0.03, 5200, 0.16, delay); tone(1700, 900, 0.04, 'square', 0.03, delay); },
  ratchet() { noise(0.018, 3800, 0.11); tone(820, 520, 0.02, 'square', 0.012); },
  tight() { noise(0.05, 1800, 0.2); tone(260, 120, 0.09, 'triangle', 0.16); },
  latch() { noise(0.035, 6500, 0.2); tone(2100, 700, 0.05, 'square', 0.035); noise(0.05, 1500, 0.2, 0.03); },
  squeeze() { noise(0.09, 700, 0.05); },
  beep() { tone(1040, 1040, 0.13, 'square', 0.035); },
  usb() { tone(660, 660, 0.09, 'sine', 0.09); tone(880, 880, 0.14, 'sine', 0.09, 0.1); },
  key() { noise(0.02, 3200, 0.1); },
  cash() { tone(1200, 1500, 0.07, 'triangle', 0.08); tone(1700, 1900, 0.16, 'triangle', 0.08, 0.08); },
  error() { tone(190, 150, 0.16, 'sawtooth', 0.07); tone(150, 110, 0.22, 'sawtooth', 0.07, 0.14); },
  door() { noise(0.25, 520, 0.28); tone(95, 50, 0.25, 'sine', 0.3, 0.04); },
  power() {
    sfx.click();
    tone(220, 220, 0.6, 'sine', 0.08, 0.15); tone(330, 330, 0.6, 'sine', 0.06, 0.3); tone(440, 440, 0.9, 'sine', 0.06, 0.45);
    startHum();
  },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.35, 'triangle', 0.08, i * 0.11)); },
  stop: stopHum,
};

export const isMuted = () => muted;
export function setMuted(v) {
  muted = v;
  if (v) stopHum();
  try { localStorage.setItem('pcw-muted', v ? '1' : '0'); } catch { /* хранилище недоступно */ }
}
