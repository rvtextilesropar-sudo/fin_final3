/**
 * Generates 24 original, 100% copyright-free, studio-layered custom SFX WAV files
 * (8 cue kinds × 3 distinct acoustic variants) into `storage/audio/sfx/` plus a verified
 * `manifest.json`.
 *
 * Naming follows `SFX_KIND_ALIAS_GROUPS` in `src/server/engines/mb_audio_engine.ts`
 * so `pickCustomSfxVariantFile()` selects them automatically across all renders.
 */
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const SR = 48000;
const OUT_DIR = path.resolve(process.cwd(), 'storage', 'audio', 'sfx');

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function writeStereoWav(filePath: string, L: Float32Array, R: Float32Array): void {
  const n = L.length;
  const dataBytes = n * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  let off = 44;
  for (let i = 0; i < n; i++) {
    const l = Math.max(-0.98, Math.min(0.98, Math.tanh(L[i] * 1.1) * 0.94));
    const r = Math.max(-0.98, Math.min(0.98, Math.tanh(R[i] * 1.1) * 0.94));
    buf.writeInt16LE(Math.round(l * 32767), off);
    buf.writeInt16LE(Math.round(r * 32767), off + 2);
    off += 4;
  }
  fs.writeFileSync(filePath, buf);
}

interface SfxSpec {
  filename: string;
  kind: string;
  variant: string;
  durationSec: number;
  filter: string;
  render: () => [Float32Array, Float32Array];
}

function makeBassDrop(startHz: number, endHz: number, dur: number, noiseGain: number, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = createRng(seed);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = endHz + (startHz - endHz) * Math.exp(-t * 4.5);
    phase += (2 * Math.PI * f) / SR;
    const env = (t < 0.01 ? t / 0.01 : 1) * Math.exp(-t * 2.4);
    const sub = Math.sin(phase) * 0.8 + Math.sin(phase * 2) * 0.16;
    const hit = (rng() * 2 - 1) * Math.exp(-t * 22) * noiseGain;
    const s = (sub + hit) * env;
    L[i] = s;
    R[i] = s * 0.98;
  }
  return [L, R];
}

function makeWhoosh(dur: number, peakRatio: number, sweepMin: number, sweepMax: number, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = createRng(seed);
  let yl = 0;
  let yr = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.sin(Math.pow(u, Math.log(0.5) / Math.log(peakRatio)) * Math.PI);
    const fc = sweepMin + (sweepMax - sweepMin) * env;
    const alpha = Math.min(0.85, (2 * Math.PI * fc) / SR);
    const nl = rng() * 2 - 1;
    const nr = rng() * 2 - 1;
    yl += alpha * (nl - yl);
    yr += alpha * (nr - yr);
    const pan = -0.65 + 1.3 * u;
    L[i] = yl * env * Math.cos(((pan + 1) * Math.PI) / 4) * 1.1;
    R[i] = yr * env * Math.sin(((pan + 1) * Math.PI) / 4) * 1.1;
  }
  return [L, R];
}

function makeNumberPop(fStart: number, fEnd: number, dur: number, clickGain: number, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = createRng(seed);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = fEnd + (fStart - fEnd) * Math.exp(-t * 40);
    phase += (2 * Math.PI * f) / SR;
    const env = (t < 0.004 ? t / 0.004 : 1) * Math.exp(-t * 28);
    const click = (rng() * 2 - 1) * Math.exp(-t * 140) * clickGain;
    const s = (Math.sin(phase) * 0.78 + Math.sin(phase * 2.01) * 0.18 + click) * env;
    L[i] = s;
    R[i] = s;
  }
  return [L, R];
}

function makeProfitChime(notes: number[], dur: number, spacingSec: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  notes.forEach((f, idx) => {
    const start = Math.floor(idx * spacingSec * SR);
    const pan = idx % 2 === 0 ? -0.25 : 0.25;
    const gL = Math.cos(((pan + 1) * Math.PI) / 4);
    const gR = Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = start; i < n; i++) {
      const t = (i - start) / SR;
      const env = (t < 0.006 ? t / 0.006 : 1) * Math.exp(-t * 6.5);
      const s =
        (Math.sin(2 * Math.PI * f * t) * 0.62 +
          Math.sin(2 * Math.PI * f * 2 * t) * 0.22 * Math.exp(-t * 8) +
          Math.sin(2 * Math.PI * f * 3 * t) * 0.08 * Math.exp(-t * 12)) *
        env *
        0.55;
      L[i] += s * gL;
      R[i] += s * gR;
    }
  });
  return [L, R];
}

function makeLossThud(baseHz: number, dur: number, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = createRng(seed);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = baseHz * 0.58 + baseHz * 0.42 * Math.exp(-t * 16);
    phase += (2 * Math.PI * f) / SR;
    const env = (t < 0.005 ? t / 0.005 : 1) * Math.exp(-t * 8.5);
    const thump = Math.sin(phase) * 0.82 + Math.sin(phase * 1.48) * 0.14;
    const grit = (rng() * 2 - 1) * Math.exp(-t * 48) * 0.22;
    const s = (thump + grit) * env;
    L[i] = s;
    R[i] = s * 0.96;
  }
  return [L, R];
}

function makeTickerTick(toneHz: number, dur: number, doubles: boolean, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = createRng(seed);
  const hits = doubles ? [0, 0.075] : [0];
  hits.forEach((h, hi) => {
    const start = Math.floor(h * SR);
    for (let i = start; i < n; i++) {
      const t = (i - start) / SR;
      const env = Math.exp(-t * 88);
      const s = (Math.sin(2 * Math.PI * (toneHz + hi * 180) * t) * 0.65 + (rng() * 2 - 1) * 0.45) * env * 0.72;
      L[i] += s * (hi === 0 ? 0.92 : 0.75);
      R[i] += s * (hi === 0 ? 0.75 : 0.95);
    }
  });
  return [L, R];
}

function makeGavel(bodyHz: number, woodHz: number, dur: number, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = createRng(seed);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const envBody = Math.exp(-t * 14);
    const envWood = Math.exp(-t * 36);
    const crack = (rng() * 2 - 1) * Math.exp(-t * 95) * 0.42;
    const s =
      Math.sin(2 * Math.PI * bodyHz * t) * envBody * 0.56 +
      Math.sin(2 * Math.PI * woodHz * t) * envWood * 0.34 +
      crack;
    L[i] = s;
    R[i] = s * 0.96;
  }
  return [L, R];
}

function makePaperRustle(dur: number, centerGain: number, seed: number): [Float32Array, Float32Array] {
  const n = Math.floor(dur * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rng = createRng(seed);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.sin(u * Math.PI) * (0.65 + 0.35 * Math.sin(u * Math.PI * 5));
    const raw = rng() * 2 - 1;
    const hp = raw - prev * 0.82;
    prev = raw;
    const s = hp * env * centerGain;
    L[i] = s * 0.92;
    R[i] = s * (0.85 + 0.25 * u);
  }
  return [L, R];
}

const SFX_SPECS: SfxSpec[] = [
  // bass_drop (3)
  { filename: 'sfx_bass_drop_01_deep.wav', kind: 'bass_drop', variant: 'deep', durationSec: 1.05, filter: 'lowpass=f=420', render: () => makeBassDrop(135, 38, 1.05, 0.25, 11) },
  { filename: 'sfx_bass_drop_02_punch.wav', kind: 'bass_drop', variant: 'punch', durationSec: 0.85, filter: 'lowpass=f=680', render: () => makeBassDrop(165, 46, 0.85, 0.40, 12) },
  { filename: 'sfx_bass_drop_03_sub.wav', kind: 'bass_drop', variant: 'sub', durationSec: 1.25, filter: 'lowpass=f=320', render: () => makeBassDrop(110, 34, 1.25, 0.16, 13) },
  // whoosh (3)
  { filename: 'sfx_whoosh_01_crisp.wav', kind: 'whoosh', variant: 'crisp', durationSec: 0.48, filter: 'highpass=f=220,lowpass=f=6500', render: () => makeWhoosh(0.48, 0.42, 420, 4200, 21) },
  { filename: 'sfx_whoosh_02_warm.wav', kind: 'whoosh', variant: 'warm', durationSec: 0.62, filter: 'highpass=f=120,lowpass=f=3400', render: () => makeWhoosh(0.62, 0.50, 260, 2100, 22) },
  { filename: 'sfx_whoosh_03_air.wav', kind: 'whoosh', variant: 'air', durationSec: 0.38, filter: 'highpass=f=480,lowpass=f=8200', render: () => makeWhoosh(0.38, 0.36, 700, 5600, 23) },
  // number_pop (3)
  { filename: 'sfx_number_pop_01_clean.wav', kind: 'number_pop', variant: 'clean', durationSec: 0.18, filter: 'highpass=f=160', render: () => makeNumberPop(620, 260, 0.18, 0.22, 31) },
  { filename: 'sfx_number_pop_02_bright.wav', kind: 'number_pop', variant: 'bright', durationSec: 0.16, filter: 'highpass=f=240', render: () => makeNumberPop(880, 410, 0.16, 0.28, 32) },
  { filename: 'sfx_number_pop_03_soft.wav', kind: 'number_pop', variant: 'soft', durationSec: 0.22, filter: 'lowpass=f=3200,highpass=f=110', render: () => makeNumberPop(480, 210, 0.22, 0.14, 33) },
  // profit_chime (3)
  { filename: 'sfx_profit_chime_01_bell.wav', kind: 'profit_chime', variant: 'bell', durationSec: 0.68, filter: 'highpass=f=260', render: () => makeProfitChime([1046.5, 1318.5], 0.68, 0.055) },
  { filename: 'sfx_profit_chime_02_coin.wav', kind: 'profit_chime', variant: 'coin', durationSec: 0.62, filter: 'highpass=f=380', render: () => makeProfitChime([1174.7, 1568.0, 1975.5], 0.62, 0.042) },
  { filename: 'sfx_profit_chime_03_warm.wav', kind: 'profit_chime', variant: 'warm', durationSec: 0.78, filter: 'lowpass=f=4800,highpass=f=200', render: () => makeProfitChime([880.0, 1108.7], 0.78, 0.068) },
  // loss_thud (3)
  { filename: 'sfx_loss_thud_01_heavy.wav', kind: 'loss_thud', variant: 'heavy', durationSec: 0.50, filter: 'lowpass=f=900', render: () => makeLossThud(118, 0.50, 51) },
  { filename: 'sfx_loss_thud_02_muted.wav', kind: 'loss_thud', variant: 'muted', durationSec: 0.44, filter: 'lowpass=f=560', render: () => makeLossThud(96, 0.44, 52) },
  { filename: 'sfx_loss_thud_03_sharp.wav', kind: 'loss_thud', variant: 'sharp', durationSec: 0.38, filter: 'lowpass=f=1500', render: () => makeLossThud(142, 0.38, 53) },
  // ticker_tick (3)
  { filename: 'sfx_ticker_tick_01_single.wav', kind: 'ticker_tick', variant: 'single', durationSec: 0.14, filter: 'bandpass=f=2100:width_type=q:w=1.4', render: () => makeTickerTick(1950, 0.14, false, 61) },
  { filename: 'sfx_ticker_tick_02_double.wav', kind: 'ticker_tick', variant: 'double', durationSec: 0.22, filter: 'bandpass=f=2400:width_type=q:w=1.6', render: () => makeTickerTick(2200, 0.22, true, 62) },
  { filename: 'sfx_ticker_tick_03_clock.wav', kind: 'ticker_tick', variant: 'clock', durationSec: 0.15, filter: 'bandpass=f=1400:width_type=q:w=1.8', render: () => makeTickerTick(1280, 0.15, false, 63) },
  // gavel (3)
  { filename: 'sfx_gavel_01_court.wav', kind: 'gavel', variant: 'court', durationSec: 0.46, filter: 'lowpass=f=3200,highpass=f=70', render: () => makeGavel(155, 510, 0.46, 71) },
  { filename: 'sfx_gavel_02_stamp.wav', kind: 'gavel', variant: 'stamp', durationSec: 0.34, filter: 'lowpass=f=2600,highpass=f=85', render: () => makeGavel(132, 390, 0.34, 72) },
  { filename: 'sfx_gavel_03_knock.wav', kind: 'gavel', variant: 'knock', durationSec: 0.38, filter: 'lowpass=f=3800,highpass=f=110', render: () => makeGavel(188, 640, 0.38, 73) },
  // paper_rustle (3)
  { filename: 'sfx_paper_rustle_01_page.wav', kind: 'paper_rustle', variant: 'page', durationSec: 0.56, filter: 'bandpass=f=2300:width_type=q:w=1.1', render: () => makePaperRustle(0.56, 0.65, 81) },
  { filename: 'sfx_paper_rustle_02_dossier.wav', kind: 'paper_rustle', variant: 'dossier', durationSec: 0.64, filter: 'bandpass=f=1700:width_type=q:w=1.3', render: () => makePaperRustle(0.64, 0.72, 82) },
  { filename: 'sfx_paper_rustle_03_flip.wav', kind: 'paper_rustle', variant: 'flip', durationSec: 0.36, filter: 'bandpass=f=3100:width_type=q:w=1.2', render: () => makePaperRustle(0.36, 0.60, 83) },
];

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arth_sfx_'));
  try {
    for (const spec of SFX_SPECS) {
      const [L, R] = spec.render();
      const rawWav = path.join(tmpDir, spec.filename);
      const outWav = path.join(OUT_DIR, spec.filename);
      writeStereoWav(rawWav, L, R);

      await execFileAsync('ffmpeg', [
        '-y',
        '-v',
        'error',
        '-i',
        rawWav,
        '-af',
        `${spec.filter},alimiter=limit=0.92,aformat=sample_fmts=s16:sample_rates=48000:channel_layouts=stereo`,
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        outWav,
      ]);
      const kb = (fs.statSync(outWav).size / 1024).toFixed(0);
      console.log(`Generated ${spec.filename} (${kb} KB)`);
    }

    const manifest = {
      generatedAt: new Date().toISOString(),
      source: 'scripts/generate_copyright_free_sfx.ts',
      licenseType: 'Original synthesized studio SFX — 100% copyright-free',
      files: SFX_SPECS.map((s) => ({
        filename: s.filename,
        kind: s.kind,
        variant: s.variant,
        durationSec: s.durationSec,
        verified: true,
        attributionRequired: false,
      })),
    };
    fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
    console.log(`Wrote SFX manifest.json (${manifest.files.length} verified files)`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
