// «Чекаю на тебе» (R4, 2026-12-02): four candidates А–Г in the same Fallout 1/2 style; primitives copied from tools/sfx/make-sfx-fallout.mjs.
// Own synthesis only, no samples: retro-analog, lo-fi (8-bit / 22 kHz imitation, light tape hiss),
// RobCo-terminal beeps, CRT hum, relays and toggles, low metal, 50s atomic retro-futurism.
// Mono 44.1 kHz 16-bit WAV, deterministic (seeded noise). Limits: centroid <= ~1500 Hz,
// <= 5 % energy above 3 kHz, attack >= 4 ms, peak -6 dBFS, 0.3–1.5 s.
// Usage: node tools/sfx/make-sfx-waits.mjs <dir>, then node tools/sfx/level-sfx.mjs <dir> (the author picked В = waits-c, 2026-12-02)
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const SR = 44100;
const out = process.argv[2] || "out";
mkdirSync(out, { recursive: true });

let seed = 1977;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const TAU = 2 * Math.PI;

function lp1(x, hz) { const k = 1 - Math.exp((-TAU * hz) / SR); let y = 0; for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); x[i] = y; } return x; }
// RBJ biquad (lowpass / bandpass / highpass), in place
function biquad(x, type, hz, q = 0.707) {
  const w = (TAU * hz) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
  let b0, b1, b2; const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
  else if (type === "hp") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; const y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}
const lp = (x, hz) => biquad(biquad(x, "lp", hz), "lp", hz);
// mix src into dst; the last 10 ms of every part fade out, so no part ends with a click
function add(dst, src, at = 0, g = 1) { const o = Math.round(at * SR), f = Math.round(0.01 * SR); for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * g * Math.min(1, (src.length - i) / f); return dst; }

// soft square (RobCo terminal beep): band-limited-ish by a few odd harmonics
function beep(f, sec, a = 0.006, d = 0.12, sus = 0) {
  const x = buf(sec);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR; const e = t < a ? t / a : sus + (1 - sus) * Math.exp(-(t - a) / d);
    let v = 0; for (let h = 1; h <= 5; h += 2) v += Math.sin(TAU * f * h * t) / h;
    x[i] = v * e;
  }
  return x;
}
// CRT / transformer hum: 60 Hz family with a slow swell and fade
function hum(sec, a, d, base = 60, g = 1) {
  const x = buf(sec);
  for (let i = 0; i < x.length; i++) { const t = i / SR; const e = env(t, a, d) * g; x[i] = e * (Math.sin(TAU * base * t) + 0.5 * Math.sin(TAU * base * 2 * t) + 0.25 * Math.sin(TAU * base * 3 * t) + 0.12 * Math.sin(TAU * base * 5 * t)); }
  return x;
}
// relay / toggle click: band-passed noise burst + a low body ring, attack 4 ms
function relay(sec = 0.12, body = 180, bright = 1100) {
  const n = buf(sec); for (let i = 0; i < n.length; i++) n[i] = rnd() * env(i / SR, 0.006, 0.009);
  biquad(n, "bp", bright, 1.4);
  const r = buf(sec); for (let i = 0; i < r.length; i++) { const t = i / SR; r[i] = 0.7 * Math.sin(TAU * body * t) * env(t, 0.006, 0.03); }
  return add(n, r);
}
// low metal: inharmonic partials (plate / pipe), low-passed
function metal(f, sec, d, parts = [1, 2.76, 5.4, 8.93], amps = [1, 0.5, 0.25, 0.12]) {
  const x = buf(sec);
  for (let i = 0; i < x.length; i++) { const t = i / SR; let v = 0; parts.forEach((p, k) => (v += amps[k] * Math.sin(TAU * f * p * t) * env(t, 0.004, d / (1 + k * 0.8)))); x[i] = v; }
  return x;
}
// theremin-ish sine with vibrato and a pitch path
function theremin(sec, fOf, a = 0.05, d = 0.6, vib = 5.5, depth = 0.012) {
  const x = buf(sec); let ph = 0;
  for (let i = 0; i < x.length; i++) { const t = i / SR; const f = fOf(t / sec) * (1 + depth * Math.sin(TAU * vib * t)); ph += (TAU * f) / SR; x[i] = (Math.sin(ph) + 0.18 * Math.sin(2 * ph)) * env(t, a, d); }
  return x;
}
// tape hiss, already dark
function hiss(sec, g) { const x = buf(sec); for (let i = 0; i < x.length; i++) x[i] = rnd() * g; return lp(x, 1600); }

// lo-fi: 22 kHz sample-and-hold, 8-bit quantize, then lowpass again to keep the hiss of it out of the top
function lofi(x, cut = 2600, bits = 8) {
  const q = 2 ** (bits - 1);
  let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); const g = p ? 0.9 / p : 1;
  for (let i = 0; i < x.length; i += 2) { const v = Math.round(x[i] * g * q) / q; x[i] = v; if (i + 1 < x.length) x[i + 1] = v; }
  return lp(x, cut);
}
function finish(x, tail = 0.04) {
  const n = Math.round(tail * SR); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  const m = Math.round(0.004 * SR); for (let i = 0; i < m; i++) x[i] *= i / m; // never faster than 4 ms
  let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); const g = p ? 0.5 / p : 1;
  for (let i = 0; i < x.length; i++) x[i] *= g; return x;
}
function wav(name, x) {
  x = finish(x);
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  writeFileSync(join(out, name + ".wav"), b);
  // attack of the first onset: from 1 % of the peak to 90 % of the loudest point in the first 60 ms (1-ms peak envelope)
  const W = Math.round(0.001 * SR), E = []; for (let i = 0; i + W <= x.length; i += W) { let m = 0; for (let j = 0; j < W; j++) m = Math.max(m, Math.abs(x[i + j])); E.push(m); }
  const pk = Math.max(...E), i0 = E.findIndex((v) => v > pk * 0.01), P = Math.max(...E.slice(i0, i0 + 60)), i1 = E.findIndex((v, i) => i >= i0 && v >= 0.9 * P);
  console.log(name + "\tattack_ms\t" + (i1 - i0));
}


function tick(g = 1) { const x = buf(0.03); for (let i = 0; i < x.length; i++) x[i] = rnd() * env(i / SR, 0.007, 0.004) * g; return biquad(x, "bp", 900, 1.2); }

// ---------- waits: an attack waits for your avoidance ----------
// А — Pip-Boy radar: three quick even beeps, «біп-біп-біп»
{ const x = buf(0.55); [0, 0.12, 0.24].forEach((t0) => add(x, beep(midi(64), 0.1, 0.005, 0.04, 0.3), t0, 0.85));
  add(x, hum(0.55, 0.02, 0.25, 60, 0.08)); add(x, hiss(0.55, 0.02)); wav("waits-a", lofi(lp(x, 2000), 2200)); }
// Б — terminal asks: a beep, a higher held one (a question), and the cursor blinking twice
{ const x = buf(0.75); add(x, beep(midi(60), 0.14, 0.006, 0.05), 0, 0.8); add(x, beep(midi(67), 0.34, 0.006, 0.14, 0.35), 0.13);
  add(x, tick(0.7), 0.52); add(x, tick(0.7), 0.64); add(x, hum(0.75, 0.02, 0.3, 60, 0.1)); add(x, hiss(0.75, 0.02)); wav("waits-b", lofi(lp(x, 2000), 2200)); }
// В — Vault alarm, small and soft: two tones swapping twice, hi-lo-hi-lo
{ const x = buf(0.7); [67, 62, 67, 62].forEach((n, k) => add(x, beep(midi(n), 0.15, 0.006, 0.12, 0.7), k * 0.14, 0.7));
  add(x, hum(0.7, 0.02, 0.3, 60, 0.1)); add(x, hiss(0.7, 0.02)); wav("waits-c", lofi(lp(x, 1800), 2000)); }
// Г — theremin «увага?»: a quick rise and a small fall, 50s sci-fi
{ const x = buf(0.75); add(x, theremin(0.7, (u) => midi(55) * 2 ** ((u < 0.55 ? u / 0.55 : 1 - 0.35 * (u - 0.55) / 0.45) * 7 / 12), 0.03, 0.35, 6, 0.015));
  add(x, relay(0.08, 160, 900), 0, 0.3); add(x, hiss(0.75, 0.02)); wav("waits-d", lofi(lp(x, 1800), 2000)); }
console.log("written to", out);
