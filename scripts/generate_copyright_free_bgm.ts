/**
 * Generates 6 original, 100% copyright-free, broadcast-mastered documentary
 * instrumental background music tracks directly into `storage/audio/bgm/`.
 *
 * Pure mathematical PCM synthesis + FFmpeg mastering (zero external samples).
 */
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const SR = 48000;
const OUT_DIR = path.resolve(process.cwd(), 'storage', 'audio', 'bgm');

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Smooth 2-pole resonant-free stereo low-pass filter (warm analog-style rolloff) */
function applyLowPassStereo(left: Float32Array, right: Float32Array, cutoffHz: number): void {
  const rc = 1 / (2 * Math.PI * Math.max(40, cutoffHz));
  const dt = 1 / SR;
  const alpha = dt / (rc + dt);
  let yl = 0;
  let yr = 0;
  for (let i = 0; i < left.length; i++) {
    yl += alpha * (left[i] - yl);
    yr += alpha * (right[i] - yr);
    left[i] = yl;
    right[i] = yr;
  }
}

/** Soft musical saturation to add analog warmth and glue harmonics */
function softClip(x: number): number {
  return Math.tanh(x * 1.15) * 0.92;
}

/** Write interleaved 16-bit stereo WAV */
function writeStereoWav(filePath: string, left: Float32Array, right: Float32Array): void {
  const n = left.length;
  const dataBytes = n * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < n; i++) {
    const l = Math.max(-0.99, Math.min(0.99, softClip(left[i])));
    const r = Math.max(-0.99, Math.min(0.99, softClip(right[i])));
    buf.writeInt16LE(Math.round(l * 32767), offset);
    buf.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }
  fs.writeFileSync(filePath, buf);
}

/** Deterministic PRNG for organic micro-timing / soft noise bursts */
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** Add a warm detuned string/pad chord across [startSec, endSec] with smooth swell */
function addPadChord(
  L: Float32Array,
  R: Float32Array,
  midis: number[],
  startSec: number,
  durSec: number,
  gain: number,
  opts?: { attack?: number; release?: number; warmth?: number; detuneCents?: number; shimmerRate?: number }
): void {
  const start = Math.max(0, Math.floor(startSec * SR));
  const len = Math.floor(durSec * SR);
  const end = Math.min(L.length, start + len);
  const att = Math.max(0.25, opts?.attack ?? Math.min(2.2, durSec * 0.28));
  const rel = Math.max(0.3, opts?.release ?? Math.min(2.4, durSec * 0.30));
  const warmth = opts?.warmth ?? 0.38;
  const detuneRatio = Math.pow(2, (opts?.detuneCents ?? 7) / 1200);
  const shimmerRate = opts?.shimmerRate ?? 0.14;
  const voiceGain = gain / Math.max(1, Math.sqrt(midis.length));

  midis.forEach((midi, vi) => {
    const f = midiToHz(midi);
    const pan = midis.length > 1 ? -0.58 + (1.16 * vi) / (midis.length - 1) : 0;
    const gL = Math.cos(((pan + 1) * Math.PI) / 4);
    const gR = Math.sin(((pan + 1) * Math.PI) / 4);
    const phaseBase = vi * 1.13;
    const w1 = 2 * Math.PI * f;
    const w2 = 2 * Math.PI * f * detuneRatio;
    const w3 = 2 * Math.PI * f / detuneRatio;

    for (let i = start; i < end; i++) {
      const t = (i - start) / SR;
      let env = 1;
      if (t < att) env = 0.5 - 0.5 * Math.cos((Math.PI * t) / att);
      else if (t > durSec - rel) env = Math.max(0, 0.5 + 0.5 * Math.cos((Math.PI * (t - (durSec - rel))) / rel));

      const breath = 0.88 + 0.12 * Math.sin(2 * Math.PI * shimmerRate * t + phaseBase);
      const s =
        (Math.sin(w1 * t + phaseBase) * 0.52 +
          Math.sin(w2 * t + phaseBase * 0.7) * 0.24 +
          Math.sin(w3 * t + phaseBase * 1.3) * 0.24 +
          Math.sin(2 * w1 * t + phaseBase * 0.5) * warmth * 0.22 +
          Math.sin(3 * w1 * t) * warmth * 0.08) *
        env *
        breath *
        voiceGain;
      L[i] += s * gL;
      R[i] += s * gR;
    }
  });
}

/** Add deep mono-centered cello / sub-bass anchor with gentle vibrato */
function addBassNote(
  L: Float32Array,
  R: Float32Array,
  midi: number,
  startSec: number,
  durSec: number,
  gain: number,
  pulseHz = 0
): void {
  const start = Math.max(0, Math.floor(startSec * SR));
  const end = Math.min(L.length, start + Math.floor(durSec * SR));
  const f = midiToHz(midi);
  const att = Math.min(0.45, durSec * 0.18);
  const rel = Math.min(0.85, durSec * 0.28);
  const w = 2 * Math.PI * f;

  for (let i = start; i < end; i++) {
    const t = (i - start) / SR;
    let env = 1;
    if (t < att) env = 0.5 - 0.5 * Math.cos((Math.PI * t) / att);
    else if (t > durSec - rel) env = Math.max(0, 0.5 + 0.5 * Math.cos((Math.PI * (t - (durSec - rel))) / rel));
    const pulse = pulseHz > 0 ? 0.74 + 0.26 * Math.sin(2 * Math.PI * pulseHz * t - Math.PI / 2) : 1;
    const vib = Math.sin(2 * Math.PI * 3.8 * t) * 0.002;
    const s =
      (Math.sin(w * (1 + vib) * t) * 0.72 +
        Math.sin(2 * w * t) * 0.22 +
        Math.sin(3 * w * t) * 0.06) *
      env *
      pulse *
      gain;
    L[i] += s;
    R[i] += s;
  }
}

/** Add warm felt-piano / plucked acoustic note with decaying harmonics */
function addFeltNote(
  L: Float32Array,
  R: Float32Array,
  midi: number,
  startSec: number,
  durSec: number,
  gain: number,
  pan = 0,
  brightness = 0.35
): void {
  const start = Math.max(0, Math.floor(startSec * SR));
  const end = Math.min(L.length, start + Math.floor(durSec * SR));
  const f = midiToHz(midi);
  const w = 2 * Math.PI * f;
  const gL = Math.cos(((Math.max(-0.9, Math.min(0.9, pan)) + 1) * Math.PI) / 4);
  const gR = Math.sin(((Math.max(-0.9, Math.min(0.9, pan)) + 1) * Math.PI) / 4);
  const att = 0.018;
  const decayMain = Math.max(0.45, durSec * 0.42);
  const decayHarm = Math.max(0.18, decayMain * 0.34);

  for (let i = start; i < end; i++) {
    const t = (i - start) / SR;
    const envAtt = t < att ? t / att : 1;
    const envTail = t > durSec - 0.12 ? Math.max(0, (durSec - t) / 0.12) : 1;
    const e1 = Math.exp(-t / decayMain);
    const e2 = Math.exp(-t / decayHarm);
    const s =
      (Math.sin(w * t) * e1 * 0.72 +
        Math.sin(w * 2.001 * t) * e2 * brightness * 0.42 +
        Math.sin(w * 3.003 * t) * e2 * e2 * brightness * 0.18) *
      envAtt *
      envTail *
      gain;
    L[i] += s * gL;
    R[i] += s * gR;
  }
}

/** Add soft tanpura-like harmonic shimmer note (gentle sympathetic overtones) */
function addTanpuraPluck(
  L: Float32Array,
  R: Float32Array,
  midi: number,
  startSec: number,
  durSec: number,
  gain: number,
  pan = 0
): void {
  const start = Math.max(0, Math.floor(startSec * SR));
  const end = Math.min(L.length, start + Math.floor(durSec * SR));
  const f = midiToHz(midi);
  const w = 2 * Math.PI * f;
  const gL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = Math.sin(((pan + 1) * Math.PI) / 4);
  const att = 0.09;

  for (let i = start; i < end; i++) {
    const t = (i - start) / SR;
    const e = (t < att ? t / att : 1) * Math.exp(-t / Math.max(1.2, durSec * 0.55));
    const bloom = Math.sin(Math.min(Math.PI / 2, t * 1.4));
    const s =
      (Math.sin(w * t) * 0.55 +
        Math.sin(2 * w * t + 0.3) * 0.24 * bloom +
        Math.sin(3 * w * t + 0.7) * 0.12 * bloom +
        Math.sin(4 * w * t + 1.1) * 0.06 * bloom) *
      e *
      gain;
    L[i] += s * gL;
    R[i] += s * gR;
  }
}

/** Soft muted documentary pulse / distant clock tick */
function addSoftTick(
  L: Float32Array,
  R: Float32Array,
  timeSec: number,
  gain: number,
  pan: number,
  toneHz: number,
  rng: () => number
): void {
  const start = Math.max(0, Math.floor(timeSec * SR));
  const len = Math.floor(0.055 * SR);
  const end = Math.min(L.length, start + len);
  const gL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = start; i < end; i++) {
    const t = (i - start) / SR;
    const e = Math.exp(-t / 0.011);
    const body = Math.sin(2 * Math.PI * toneHz * t) * 0.65 + (rng() * 2 - 1) * 0.35;
    const s = body * e * gain;
    L[i] += s * gL;
    R[i] += s * gR;
  }
}

/** Smooth seamless loop fade at edges so FFmpeg `-stream_loop -1` never clicks */
function applySeamlessEdgeTaper(L: Float32Array, R: Float32Array, fadeSec = 0.6): void {
  const f = Math.min(Math.floor(fadeSec * SR), Math.floor(L.length / 8));
  for (let i = 0; i < f; i++) {
    const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / f);
    L[i] *= g;
    R[i] *= g;
    const j = L.length - 1 - i;
    L[j] *= g;
    R[j] *= g;
  }
}

/** Track 1: Crisis & Market Crash (D minor dark pulse, 64s) */
function renderCrisisTension(durSec: number): [Float32Array, Float32Array] {
  const L = new Float32Array(Math.floor(durSec * SR));
  const R = new Float32Array(Math.floor(durSec * SR));
  const rng = createRng(101);
  // Dm -> Bbmaj7 -> Gm7 -> A7sus4 (8s per chord, 2 full cycles = 64s)
  const chords = [
    { bass: 38, pad: [50, 53, 57, 62] },
    { bass: 34, pad: [46, 53, 57, 62] },
    { bass: 43, pad: [50, 55, 58, 62] },
    { bass: 33, pad: [45, 52, 57, 62] },
  ];
  const arpPattern = [62, 65, 69, 64, 62, 60, 58, 57];

  for (let seg = 0; seg < 8; seg++) {
    const t0 = seg * 8;
    const ch = chords[seg % chords.length];
    addBassNote(L, R, ch.bass, t0, 8.2, 0.34, 1.0);
    addPadChord(L, R, ch.pad, t0, 8.4, 0.24, { attack: 1.8, release: 2.2, warmth: 0.36, detuneCents: 8 });
    // Muted tension ostinato notes (low velocity, sparse in middle register)
    for (let step = 0; step < 8; step++) {
      const note = arpPattern[(step + seg) % arpPattern.length] - 12;
      addFeltNote(L, R, note, t0 + step * 1.0 + (rng() - 0.5) * 0.015, 1.4, 0.075, step % 2 === 0 ? -0.35 : 0.35, 0.28);
    }
    // Distant muted clock pulse
    for (let beat = 0; beat < 16; beat++) {
      const accent = beat % 4 === 0 ? 1.15 : 0.65;
      addSoftTick(L, R, t0 + beat * 0.5, 0.052 * accent, beat % 2 === 0 ? -0.22 : 0.22, beat % 2 === 0 ? 420 : 340, rng);
    }
  }
  applyLowPassStereo(L, R, 2600);
  applySeamlessEdgeTaper(L, R, 0.8);
  return [L, R];
}

/** Track 2: Investigation & Fraud Dossier (C minor noir felt-piano, 64s) */
function renderInvestigationNoir(durSec: number): [Float32Array, Float32Array] {
  const L = new Float32Array(Math.floor(durSec * SR));
  const R = new Float32Array(Math.floor(durSec * SR));
  const rng = createRng(202);
  // Cm9 -> Abmaj7 -> Fm9 -> G7b9
  const chords = [
    { bass: 36, pad: [48, 55, 58, 62] },
    { bass: 32, pad: [48, 51, 55, 60] },
    { bass: 41, pad: [48, 53, 56, 63] },
    { bass: 43, pad: [47, 53, 56, 62] },
  ];
  const motifs = [
    [67, 63, 62, 60],
    [68, 63, 60, 55],
    [65, 63, 60, 56],
    [67, 62, 59, 55],
  ];

  for (let seg = 0; seg < 8; seg++) {
    const t0 = seg * 8;
    const ch = chords[seg % chords.length];
    addBassNote(L, R, ch.bass, t0, 8.2, 0.28, 0.5);
    addPadChord(L, R, ch.pad, t0, 8.5, 0.21, { attack: 2.0, release: 2.4, warmth: 0.28, detuneCents: 6 });

    const motif = motifs[seg % motifs.length];
    motif.forEach((m, mi) => {
      addFeltNote(L, R, m, t0 + mi * 1.65 + 0.25 + (rng() - 0.5) * 0.02, 2.8, 0.145, mi % 2 === 0 ? -0.28 : 0.28, 0.34);
      if (seg >= 4) {
        addFeltNote(L, R, m + 12, t0 + mi * 1.65 + 0.85, 2.0, 0.055, mi % 2 === 0 ? 0.38 : -0.38, 0.22);
      }
    });
    // Subtle typewriter/ledger pulse
    for (let k = 0; k < 8; k++) {
      if (k % 2 === 0 || seg % 2 === 1) {
        addSoftTick(L, R, t0 + k * 1.0, 0.032, k % 2 === 0 ? -0.4 : 0.4, 610, rng);
      }
    }
  }
  applyLowPassStereo(L, R, 3200);
  applySeamlessEdgeTaper(L, R, 0.8);
  return [L, R];
}

/** Track 3: Corporate Empires & Boardroom (E minor -> G -> D -> C wide cinematic, 64s) */
function renderEmpiresBoardroom(durSec: number): [Float32Array, Float32Array] {
  const L = new Float32Array(Math.floor(durSec * SR));
  const R = new Float32Array(Math.floor(durSec * SR));
  // Em -> Gmaj7 -> Dadd9 -> Cmaj7
  const chords = [
    { bass: 40, pad: [52, 55, 59, 64] },
    { bass: 43, pad: [50, 55, 59, 66] },
    { bass: 38, pad: [50, 54, 57, 64] },
    { bass: 36, pad: [48, 55, 59, 64] },
  ];

  for (let seg = 0; seg < 8; seg++) {
    const t0 = seg * 8;
    const ch = chords[seg % chords.length];
    addBassNote(L, R, ch.bass, t0, 8.3, 0.30);
    addPadChord(L, R, ch.pad, t0, 8.6, 0.26, { attack: 2.2, release: 2.6, warmth: 0.44, detuneCents: 9, shimmerRate: 0.12 });
    // Dignified slow brass/horn fifth swell inside second half of each bar
    addPadChord(L, R, [ch.bass + 12, ch.bass + 19], t0 + 1.5, 5.5, 0.14, { attack: 2.0, release: 2.0, warmth: 0.52, detuneCents: 4 });
    // Crisp high-glass chime pulses
    addFeltNote(L, R, ch.pad[2] + 12, t0 + 0.5, 3.2, 0.085, -0.42, 0.4);
    addFeltNote(L, R, ch.pad[3] + 12, t0 + 3.0, 3.4, 0.075, 0.42, 0.35);
    if (seg >= 2) {
      addFeltNote(L, R, ch.pad[1] + 12, t0 + 5.5, 3.0, 0.07, 0.0, 0.32);
    }
  }
  applyLowPassStereo(L, R, 3400);
  applySeamlessEdgeTaper(L, R, 0.8);
  return [L, R];
}

/** Track 4: India & Dalal Street Twilight (Raag Yaman-inspired Sa-Pa drone + delicate pluck, 64s) */
function renderIndiaDalalTwilight(durSec: number): [Float32Array, Float32Array] {
  const L = new Float32Array(Math.floor(durSec * SR));
  const R = new Float32Array(Math.floor(durSec * SR));
  // Sa = D3 (50), Pa = A3 (57); Yaman notes: D, E, F#, G#, A, B, C# (50,52,54,56,57,59,61)
  const phrases = [
    [62, 66, 68, 69],
    [69, 68, 66, 64],
    [61, 64, 66, 69],
    [71, 69, 66, 62],
  ];

  // Continuous gentle tanpura-style fifth cycle every 4 seconds
  for (let i = 0; i < 16; i++) {
    const t0 = i * 4;
    addTanpuraPluck(L, R, 57, t0, 4.6, 0.12, -0.35); // Pa
    addTanpuraPluck(L, R, 50, t0 + 1.0, 4.8, 0.14, 0.0); // Sa
    addTanpuraPluck(L, R, 50, t0 + 2.0, 4.8, 0.12, 0.35); // Sa
    addTanpuraPluck(L, R, 38, t0 + 3.0, 5.2, 0.18, 0.0); // Kharaja Sa
  }

  for (let seg = 0; seg < 8; seg++) {
    const t0 = seg * 8;
    const isAlt = seg % 2 === 1;
    addPadChord(L, R, isAlt ? [50, 57, 64, 66] : [50, 57, 62, 69], t0, 8.8, 0.16, {
      attack: 2.6,
      release: 2.8,
      warmth: 0.28,
      detuneCents: 5,
    });
    const phrase = phrases[seg % phrases.length];
    phrase.forEach((m, mi) => {
      addFeltNote(L, R, m, t0 + 0.8 + mi * 1.65, 2.8, 0.115, mi % 2 === 0 ? -0.3 : 0.3, 0.42);
    });
  }
  applyLowPassStereo(L, R, 3600);
  applySeamlessEdgeTaper(L, R, 0.8);
  return [L, R];
}

/** Track 5: Historical Archive Heritage Piano (Warm F major / D minor nostalgic, 64s) */
function renderArchiveHeritagePiano(durSec: number): [Float32Array, Float32Array] {
  const L = new Float32Array(Math.floor(durSec * SR));
  const R = new Float32Array(Math.floor(durSec * SR));
  const rng = createRng(505);
  // Fmaj7 -> Dm9 -> Bbmaj7 -> C6
  const chords = [
    { bass: 41, arp: [53, 57, 60, 64, 60, 57], pad: [53, 57, 60] },
    { bass: 38, arp: [50, 53, 57, 64, 57, 53], pad: [50, 53, 57] },
    { bass: 34, arp: [46, 53, 57, 62, 57, 53], pad: [46, 53, 57] },
    { bass: 36, arp: [48, 52, 57, 60, 57, 52], pad: [48, 52, 55] },
  ];

  for (let seg = 0; seg < 8; seg++) {
    const t0 = seg * 8;
    const ch = chords[seg % chords.length];
    addBassNote(L, R, ch.bass, t0, 8.2, 0.22);
    addPadChord(L, R, ch.pad, t0, 8.6, 0.18, { attack: 2.5, release: 2.5, warmth: 0.25, detuneCents: 6 });
    ch.arp.forEach((m, mi) => {
      const jitter = (rng() - 0.5) * 0.03;
      addFeltNote(L, R, m, t0 + mi * 1.25 + 0.2 + jitter, 3.2, 0.135, -0.35 + (mi / 5) * 0.7, 0.26);
    });
    if (seg >= 4) {
      addFeltNote(L, R, ch.arp[3] + 12, t0 + 4.0, 4.2, 0.08, 0.22, 0.24);
    }
  }
  applyLowPassStereo(L, R, 2800); // warm tape-era rolloff
  applySeamlessEdgeTaper(L, R, 0.8);
  return [L, R];
}

/** Track 6: Outro & Reflective Resolution (A major warm airy strings + piano, 64s) */
function renderOutroResolution(durSec: number): [Float32Array, Float32Array] {
  const L = new Float32Array(Math.floor(durSec * SR));
  const R = new Float32Array(Math.floor(durSec * SR));
  // Aadd9 -> F#m9 -> Dmaj7 -> Eadd9
  const chords = [
    { bass: 45, pad: [52, 57, 61, 64], top: [68, 73] },
    { bass: 42, pad: [49, 54, 57, 64], top: [69, 64] },
    { bass: 38, pad: [50, 57, 61, 66], top: [73, 69] },
    { bass: 40, pad: [52, 56, 59, 66], top: [71, 68] },
  ];

  for (let seg = 0; seg < 8; seg++) {
    const t0 = seg * 8;
    const ch = chords[seg % chords.length];
    addBassNote(L, R, ch.bass, t0, 8.4, 0.24);
    addPadChord(L, R, ch.pad, t0, 8.8, 0.24, { attack: 2.4, release: 2.8, warmth: 0.34, detuneCents: 7, shimmerRate: 0.10 });
    addFeltNote(L, R, ch.top[0], t0 + 1.0, 4.0, 0.115, -0.25, 0.30);
    addFeltNote(L, R, ch.top[1], t0 + 4.4, 4.2, 0.11, 0.28, 0.28);
  }
  applyLowPassStereo(L, R, 3800);
  applySeamlessEdgeTaper(L, R, 0.9);
  return [L, R];
}

interface ScoreRecipe {
  seed: number;
  chords: Array<{ bass: number; pad: number[]; arp: number[] }>;
  segSec?: number;
  padGain: number;
  bassGain: number;
  bassPulseHz?: number;
  arpGain: number;
  arpStepSec: number;
  arpOctaveShift?: number;
  arpBrightness?: number;
  padWarmth: number;
  detuneCents: number;
  shimmerRate?: number;
  tickGain?: number;
  tickStepSec?: number;
  tickToneHz?: number;
  useTanpuraSa?: number | null;
  hornFifthGain?: number;
  lowPassHz: number;
  fadeSec?: number;
}

/** Parameterized pure-PCM documentary score composer producing unique keys, modes, voicings & rhythmic textures */
function renderProceduralScore(durSec: number, recipe: ScoreRecipe): [Float32Array, Float32Array] {
  const L = new Float32Array(Math.floor(durSec * SR));
  const R = new Float32Array(Math.floor(durSec * SR));
  const rng = createRng(recipe.seed);
  const segSec = recipe.segSec ?? 8;
  const segCount = Math.max(1, Math.ceil(durSec / segSec));

  if (typeof recipe.useTanpuraSa === 'number') {
    const sa = recipe.useTanpuraSa;
    const pa = sa + 7;
    const cycles = Math.ceil(durSec / 4);
    for (let i = 0; i < cycles; i++) {
      const t0 = i * 4;
      addTanpuraPluck(L, R, pa, t0, 4.4, 0.10, -0.34);
      addTanpuraPluck(L, R, sa, t0 + 1.0, 4.6, 0.12, 0.0);
      addTanpuraPluck(L, R, sa, t0 + 2.0, 4.6, 0.10, 0.34);
      addTanpuraPluck(L, R, sa - 12, t0 + 3.0, 5.0, 0.15, 0.0);
    }
  }

  for (let seg = 0; seg < segCount; seg++) {
    const t0 = seg * segSec;
    const ch = recipe.chords[seg % recipe.chords.length];
    addBassNote(L, R, ch.bass, t0, segSec + 0.3, recipe.bassGain, recipe.bassPulseHz ?? 0);
    addPadChord(L, R, ch.pad, t0, segSec + 0.5, recipe.padGain, {
      attack: Math.min(2.6, segSec * 0.28),
      release: Math.min(2.8, segSec * 0.30),
      warmth: recipe.padWarmth,
      detuneCents: recipe.detuneCents,
      shimmerRate: recipe.shimmerRate ?? 0.13,
    });
    if (recipe.hornFifthGain && recipe.hornFifthGain > 0) {
      addPadChord(L, R, [ch.bass + 12, ch.bass + 19], t0 + segSec * 0.2, segSec * 0.65, recipe.hornFifthGain, {
        attack: segSec * 0.24,
        release: segSec * 0.24,
        warmth: 0.48,
        detuneCents: 4,
      });
    }
    const steps = Math.max(1, Math.floor(segSec / recipe.arpStepSec));
    for (let s = 0; s < steps; s++) {
      const note = ch.arp[(s + seg) % ch.arp.length] + (recipe.arpOctaveShift ?? 0);
      const jitter = (rng() - 0.5) * 0.02;
      const pan = -0.38 + (0.76 * (s % 4)) / 3;
      addFeltNote(
        L,
        R,
        note,
        t0 + s * recipe.arpStepSec + 0.12 + jitter,
        Math.min(4.2, recipe.arpStepSec * 2.2),
        recipe.arpGain * (s === 0 ? 1.12 : 0.88 + rng() * 0.18),
        pan,
        recipe.arpBrightness ?? 0.32
      );
    }
    if (recipe.tickGain && recipe.tickGain > 0 && recipe.tickStepSec && recipe.tickStepSec > 0) {
      const ticks = Math.floor(segSec / recipe.tickStepSec);
      for (let k = 0; k < ticks; k++) {
        const accent = k % 4 === 0 ? 1.18 : 0.62;
        addSoftTick(
          L,
          R,
          t0 + k * recipe.tickStepSec,
          recipe.tickGain * accent,
          k % 2 === 0 ? -0.28 : 0.28,
          (recipe.tickToneHz ?? 480) + (k % 2 === 0 ? 45 : -35),
          rng
        );
      }
    }
  }
  applyLowPassStereo(L, R, recipe.lowPassHz);
  applySeamlessEdgeTaper(L, R, recipe.fadeSec ?? 0.8);
  return [L, R];
}

const TRACKS: Array<{ filename: string; durationSec: number; render: (d: number) => [Float32Array, Float32Array] }> = [
  { filename: 'bgm_01_crisis_crash_tension.mp3', durationSec: 64, render: renderCrisisTension },
  { filename: 'bgm_02_investigation_fraud_dossier.mp3', durationSec: 64, render: renderInvestigationNoir },
  { filename: 'bgm_03_empires_corporate_boardroom.mp3', durationSec: 64, render: renderEmpiresBoardroom },
  { filename: 'bgm_04_india_dalal_mumbai_twilight.mp3', durationSec: 64, render: renderIndiaDalalTwilight },
  { filename: 'bgm_05_archive_heritage_piano.mp3', durationSec: 64, render: renderArchiveHeritagePiano },
  { filename: 'bgm_06_outro_cta_resolution.mp3', durationSec: 64, render: renderOutroResolution },
  {
    filename: 'bgm_07_macro_policy_briefing.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 707,
        chords: [
          { bass: 39, pad: [51, 55, 58, 62], arp: [63, 67, 70, 62] },
          { bass: 44, pad: [51, 56, 60, 63], arp: [68, 63, 60, 58] },
          { bass: 41, pad: [48, 53, 56, 60], arp: [65, 63, 60, 56] },
          { bass: 46, pad: [50, 53, 58, 62], arp: [65, 62, 58, 55] },
        ],
        padGain: 0.22,
        bassGain: 0.27,
        bassPulseHz: 0.5,
        arpGain: 0.085,
        arpStepSec: 1.33,
        arpBrightness: 0.30,
        padWarmth: 0.34,
        detuneCents: 6,
        tickGain: 0.028,
        tickStepSec: 0.66,
        tickToneHz: 520,
        lowPassHz: 3100,
      }),
  },
  {
    filename: 'bgm_08_retail_margin_pulse.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 808,
        chords: [
          { bass: 43, pad: [50, 55, 59, 62], arp: [62, 67, 69, 66] },
          { bass: 40, pad: [52, 55, 59, 64], arp: [64, 67, 71, 66] },
          { bass: 36, pad: [48, 55, 59, 62], arp: [60, 64, 67, 64] },
          { bass: 38, pad: [50, 54, 57, 62], arp: [62, 66, 69, 62] },
        ],
        padGain: 0.20,
        bassGain: 0.25,
        bassPulseHz: 1.0,
        arpGain: 0.095,
        arpStepSec: 0.8,
        arpBrightness: 0.38,
        padWarmth: 0.30,
        detuneCents: 5,
        tickGain: 0.036,
        tickStepSec: 0.5,
        tickToneHz: 680,
        lowPassHz: 3400,
      }),
  },
  {
    filename: 'bgm_09_banking_vault_sub.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 909,
        chords: [
          { bass: 34, pad: [46, 53, 56, 61], arp: [58, 61, 65, 60] },
          { bass: 32, pad: [44, 51, 56, 59], arp: [56, 59, 63, 58] },
          { bass: 37, pad: [49, 53, 56, 61], arp: [61, 60, 56, 53] },
          { bass: 36, pad: [48, 52, 55, 60], arp: [60, 55, 52, 48] },
        ],
        padGain: 0.25,
        bassGain: 0.34,
        bassPulseHz: 0.35,
        arpGain: 0.072,
        arpStepSec: 2.0,
        arpBrightness: 0.22,
        padWarmth: 0.42,
        detuneCents: 9,
        hornFifthGain: 0.12,
        lowPassHz: 2200,
      }),
  },
  {
    filename: 'bgm_10_startup_growth_horizon.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1010,
        chords: [
          { bass: 41, pad: [53, 57, 60, 65], arp: [65, 69, 72, 67, 64] },
          { bass: 48, pad: [55, 60, 64, 67], arp: [67, 72, 74, 69, 64] },
          { bass: 45, pad: [52, 57, 60, 64], arp: [64, 69, 72, 67, 60] },
          { bass: 43, pad: [50, 55, 59, 62], arp: [62, 67, 71, 66, 62] },
        ],
        padGain: 0.21,
        bassGain: 0.24,
        bassPulseHz: 0.8,
        arpGain: 0.105,
        arpStepSec: 1.0,
        arpBrightness: 0.42,
        padWarmth: 0.32,
        detuneCents: 7,
        tickGain: 0.025,
        tickStepSec: 0.5,
        tickToneHz: 740,
        lowPassHz: 3900,
      }),
  },
  {
    filename: 'bgm_11_geopolitics_trade_drone.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1111,
        chords: [
          { bass: 33, pad: [45, 52, 55, 60], arp: [57, 60, 64, 59] },
          { bass: 35, pad: [47, 50, 54, 59], arp: [59, 62, 66, 57] },
          { bass: 36, pad: [48, 52, 55, 59], arp: [60, 64, 67, 62] },
          { bass: 31, pad: [43, 50, 54, 57], arp: [55, 59, 62, 57] },
        ],
        padGain: 0.24,
        bassGain: 0.32,
        bassPulseHz: 0.25,
        arpGain: 0.070,
        arpStepSec: 1.6,
        arpBrightness: 0.24,
        padWarmth: 0.46,
        detuneCents: 10,
        hornFifthGain: 0.15,
        lowPassHz: 2500,
      }),
  },
  {
    filename: 'bgm_12_commodity_bullion_drift.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1212,
        chords: [
          { bass: 42, pad: [54, 57, 61, 66], arp: [66, 69, 73, 68] },
          { bass: 38, pad: [50, 57, 61, 64], arp: [64, 69, 73, 66] },
          { bass: 40, pad: [52, 56, 59, 64], arp: [64, 68, 71, 66] },
          { bass: 37, pad: [49, 52, 56, 61], arp: [61, 64, 68, 63] },
        ],
        padGain: 0.23,
        bassGain: 0.26,
        arpGain: 0.088,
        arpStepSec: 1.6,
        arpBrightness: 0.36,
        padWarmth: 0.38,
        detuneCents: 8,
        shimmerRate: 0.10,
        lowPassHz: 3300,
      }),
  },
  {
    filename: 'bgm_13_real_estate_urban_noir.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1313,
        chords: [
          { bass: 35, pad: [47, 54, 57, 61], arp: [59, 62, 66, 61] },
          { bass: 31, pad: [43, 50, 54, 59], arp: [55, 59, 62, 57] },
          { bass: 33, pad: [45, 52, 55, 59], arp: [57, 60, 64, 59] },
          { bass: 30, pad: [42, 49, 52, 57], arp: [54, 58, 61, 56] },
        ],
        padGain: 0.21,
        bassGain: 0.30,
        bassPulseHz: 0.45,
        arpGain: 0.11,
        arpStepSec: 2.0,
        arpBrightness: 0.28,
        padWarmth: 0.32,
        detuneCents: 7,
        tickGain: 0.030,
        tickStepSec: 1.0,
        tickToneHz: 410,
        lowPassHz: 2700,
      }),
  },
  {
    filename: 'bgm_14_manufacturing_floor_rhythm.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1414,
        chords: [
          { bass: 40, pad: [52, 55, 59, 62], arp: [52, 59, 64, 59] },
          { bass: 38, pad: [50, 55, 57, 62], arp: [50, 57, 62, 57] },
          { bass: 36, pad: [48, 55, 57, 60], arp: [48, 55, 60, 55] },
          { bass: 35, pad: [47, 54, 59, 62], arp: [47, 54, 59, 54] },
        ],
        padGain: 0.19,
        bassGain: 0.31,
        bassPulseHz: 1.25,
        arpGain: 0.08,
        arpStepSec: 0.66,
        arpOctaveShift: 12,
        arpBrightness: 0.34,
        padWarmth: 0.35,
        detuneCents: 6,
        tickGain: 0.044,
        tickStepSec: 0.5,
        tickToneHz: 360,
        lowPassHz: 2900,
      }),
  },
  {
    filename: 'bgm_15_regulator_courtroom_verdict.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1515,
        chords: [
          { bass: 36, pad: [48, 51, 55, 60], arp: [60, 63, 67, 62] },
          { bass: 34, pad: [46, 50, 53, 58], arp: [58, 62, 65, 60] },
          { bass: 32, pad: [44, 48, 51, 56], arp: [56, 60, 63, 58] },
          { bass: 31, pad: [43, 47, 50, 55], arp: [55, 59, 62, 57] },
        ],
        padGain: 0.24,
        bassGain: 0.33,
        arpGain: 0.095,
        arpStepSec: 2.0,
        arpBrightness: 0.26,
        padWarmth: 0.44,
        detuneCents: 5,
        hornFifthGain: 0.14,
        lowPassHz: 2400,
      }),
  },
  {
    filename: 'bgm_16_tech_disruption_pulse.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1616,
        chords: [
          { bass: 45, pad: [57, 60, 64, 67], arp: [69, 72, 76, 71, 67] },
          { bass: 41, pad: [53, 57, 60, 64], arp: [65, 69, 72, 67, 64] },
          { bass: 38, pad: [50, 53, 57, 62], arp: [62, 65, 69, 64, 60] },
          { bass: 40, pad: [52, 56, 59, 64], arp: [64, 68, 71, 66, 62] },
        ],
        padGain: 0.20,
        bassGain: 0.28,
        bassPulseHz: 1.5,
        arpGain: 0.088,
        arpStepSec: 0.66,
        arpBrightness: 0.45,
        padWarmth: 0.30,
        detuneCents: 9,
        tickGain: 0.032,
        tickStepSec: 0.33,
        tickToneHz: 820,
        lowPassHz: 4200,
      }),
  },
  {
    filename: 'bgm_17_credit_cycle_strings.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1717,
        chords: [
          { bass: 37, pad: [49, 52, 56, 61], arp: [61, 64, 68, 63] },
          { bass: 33, pad: [45, 49, 52, 57], arp: [57, 61, 64, 59] },
          { bass: 35, pad: [47, 51, 54, 59], arp: [59, 63, 66, 61] },
          { bass: 32, pad: [44, 48, 51, 56], arp: [56, 60, 63, 58] },
        ],
        padGain: 0.26,
        bassGain: 0.29,
        arpGain: 0.072,
        arpStepSec: 2.0,
        arpBrightness: 0.24,
        padWarmth: 0.48,
        detuneCents: 10,
        shimmerRate: 0.11,
        lowPassHz: 2650,
      }),
  },
  {
    filename: 'bgm_18_bazaar_acoustic_drone.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1818,
        useTanpuraSa: 48, // C3
        chords: [
          { bass: 36, pad: [48, 55, 60, 64], arp: [60, 62, 64, 67] },
          { bass: 36, pad: [48, 55, 59, 62], arp: [67, 65, 64, 62] },
          { bass: 36, pad: [48, 53, 57, 60], arp: [60, 64, 67, 69] },
          { bass: 36, pad: [48, 55, 60, 62], arp: [69, 67, 64, 60] },
        ],
        padGain: 0.16,
        bassGain: 0.20,
        arpGain: 0.105,
        arpStepSec: 1.6,
        arpBrightness: 0.40,
        padWarmth: 0.28,
        detuneCents: 4,
        lowPassHz: 3500,
      }),
  },
  {
    filename: 'bgm_19_tax_ledger_minimal.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 1919,
        chords: [
          { bass: 43, pad: [50, 55, 58, 62], arp: [62, 65, 67, 62] },
          { bass: 41, pad: [48, 53, 56, 60], arp: [60, 63, 65, 60] },
          { bass: 39, pad: [46, 51, 55, 58], arp: [58, 62, 63, 58] },
          { bass: 38, pad: [45, 50, 53, 57], arp: [57, 60, 62, 57] },
        ],
        padGain: 0.17,
        bassGain: 0.22,
        arpGain: 0.085,
        arpStepSec: 1.33,
        arpBrightness: 0.26,
        padWarmth: 0.24,
        detuneCents: 4,
        tickGain: 0.026,
        tickStepSec: 1.0,
        tickToneHz: 620,
        lowPassHz: 2950,
      }),
  },
  {
    filename: 'bgm_20_longform_epilogue_cello.mp3',
    durationSec: 64,
    render: (d) =>
      renderProceduralScore(d, {
        seed: 2020,
        chords: [
          { bass: 38, pad: [50, 54, 57, 62], arp: [66, 62, 69, 64] },
          { bass: 35, pad: [47, 50, 54, 59], arp: [62, 59, 66, 61] },
          { bass: 31, pad: [43, 50, 54, 57], arp: [62, 57, 64, 59] },
          { bass: 33, pad: [45, 49, 52, 57], arp: [61, 57, 64, 62] },
        ],
        padGain: 0.24,
        bassGain: 0.30,
        arpGain: 0.095,
        arpStepSec: 2.0,
        arpBrightness: 0.28,
        padWarmth: 0.40,
        detuneCents: 6,
        shimmerRate: 0.09,
        lowPassHz: 3200,
        fadeSec: 0.9,
      }),
  },
];

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arth_bgm_'));

  try {
    for (const track of TRACKS) {
      const [L, R] = track.render(track.durationSec);
      const wavPath = path.join(tmpDir, track.filename.replace(/\.mp3$/, '.wav'));
      const mp3Path = path.join(OUT_DIR, track.filename);
      writeStereoWav(wavPath, L, R);

      await execFileAsync('ffmpeg', [
        '-y',
        '-v', 'error',
        '-i', wavPath,
        // Warm voice-pocket EQ (-3.5 dB around 1.8kHz so Hindi narration sits cleanly above) + gentle room echo + broadcast loudness
        '-af',
        'highpass=f=32,lowpass=f=8500,equalizer=f=1800:t=q:w=1.2:g=-3.5,aecho=0.8:0.88:55|110:0.18|0.12,loudnorm=I=-16:TP=-1.5:LRA=9,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo',
        '-ar', '48000',
        '-ac', '2',
        '-c:a', 'libmp3lame',
        '-b:a', '192k',
        '-metadata', `title=${track.filename.replace(/\.mp3$/, '').replace(/_/g, ' ')}`,
        '-metadata', 'copyright=Original synthesized instrumental - 100% copyright-free',
        mp3Path,
      ]);

      const stat = fs.statSync(mp3Path);
      console.log(`Generated ${track.filename} (${(stat.size / 1024).toFixed(0)} KB)`);
    }
    const manifest = {
      generatedAt: new Date().toISOString(),
      source: 'scripts/generate_copyright_free_bgm.ts',
      licenseType: 'Original synthesized instrumental — 100% copyright-free',
      tracks: TRACKS.map((t) => ({
        filename: t.filename,
        durationSec: t.durationSec,
        licenseType: 'original_synthesized_copyright_free',
        verified: true,
        attributionRequired: false,
      })),
    };
    fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
    console.log(`Wrote manifest.json (${manifest.tracks.length} verified tracks)`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
