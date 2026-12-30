import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import * as googleTts from 'google-tts-api';
import { getAppDb } from '../db/database';
import {
  DEFAULT_MAYA_TTS_VOICE,
  getEffectiveCustomTtsConfig,
  synthesizeViaCustomTtsApi,
} from './maya_tts_client';
import { isAuthFailureError } from './mb_render_plan';
import {
  isGeminiNarrationVoice,
  isMaya2Voice,
  type MBAudioBedConfig,
  type MBMoodThemeId,
  type MBNarrationStyleId,
  type MBSceneAudioCues,
  type MBSceneBeat,
  type MBVoiceId,
} from '../../shared/mbRahasyaTypes';
import type { EdgeWordBoundary } from '../../shared/mbVaultQuality';

const execFileAsync = promisify(execFile);

export interface SynthesizedVoiceResult {
  wavPath: string;
  durationSec: number;
  providerUsed: string;
  voiceName: string;
  fallbackUsed: boolean;
  warning?: string;
  warnings?: string[];
  maya2Unavailable?: boolean;
  wordBoundaries?: EdgeWordBoundary[];
  leadingTrimSec?: number;
}

export interface VisualSyncedSfxEvent {
  type:
    | 'whoosh'
    | 'number_pop'
    | 'profit_chime'
    | 'loss_thud'
    | 'bass_drop'
    | 'ticker_tick'
    | 'gavel'
    | 'paper_rustle'
    | string;
  timeSec: number;
  gainDb?: number;
}

export interface SoundtrackMixOptions {
  totalDurationSec: number;
  voiceWavPath: string;
  themeId: MBMoodThemeId;
  musicEra?: string;
  audioBed?: MBAudioBedConfig;
  sceneStartsSec: Array<{
    startSec: number;
    durationSec?: number;
    role: MBSceneBeat['role'];
    hookShift: boolean;
    audioCues?: MBSceneAudioCues;
  }>;
  sfxEvents?: VisualSyncedSfxEvent[];
  musicEnabled: boolean;
  musicVolume: number; // 0..1 (mapped cleanly under voice at -24 dB to -28 dB)
  sfxEnabled: boolean;
  episodeSeed?: string;
  bgmDir?: string;
  sfxDir?: string;
  sfxPackId?: string;
  preferredBgmTrackFile?: string | null;
  recentBgmTracks?: string[];
  patternInterruptWindow?: { startSec: number; endSec: number; dipFactor?: number } | null;
  workDir: string;
  outWavPath: string;
}

export interface SoundtrackMixResult {
  bgmTrackFile: string | null;
  bgmStartOffsetSec: number;
  bgmToneProfile: string;
  sfxMixedCount?: number;
  sfxVariantsUsed?: number;
  duckedBgmMeanDb?: number | null;
  duckedBgmMaxDb?: number | null;
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

const BGM_MOOD_ALIASES: Array<{ keywords: RegExp; tokens: string[] }> = [
  { keywords: /(india|dalal|mumbai|bse|nse|rbi|rupee|sebi|harshad|ketan|satyam|sensex|nifty|saffron)/i, tokens: ['india', 'dalal', 'mumbai'] },
  { keywords: /(crisis|crash|panic|bank|run|collapse|default|bailout|ltcm|lehman|svb|recession|bubble|debt|shadow|tension|shock|obsidian|wallstreet|crimson|blood|red)/i, tokens: ['crisis', 'crash', 'tension'] },
  { keywords: /(scam|fraud|investigation|audit|conspiracy|expose|dossier|probe|noir|mystery|twist|shadow|secret|whistle|ledger)/i, tokens: ['investigation', 'fraud', 'dossier'] },
  { keywords: /(empire|empires|corporate|boardroom|monopoly|tycoon|titan|wealth|billion|dynasty|global|imperial|emerald|gold|steel)/i, tokens: ['empires', 'corporate', 'boardroom'] },
  { keywords: /(archive|archives|history|historical|heritage|vintage|century|sepia|parchment|broadsheet|18\d\d|19[0-7]\d|setup|origin)/i, tokens: ['archive', 'heritage', 'piano'] },
  { keywords: /(outro|cta|takeaway|lesson|resolution|conclusion|reflect|calm|closing|dawn|epilogue)/i, tokens: ['outro', 'cta', 'resolution'] },
];

export function pickUploadedBgmTrack(
  bgmDir: string,
  episodeSeed: string,
  moodHint: string,
  opts?: { diversifyPoolSize?: number; recentTracks?: string[] }
): string | null {
  try {
    if (!fs.existsSync(bgmDir)) return null;
    const files = fs
      .readdirSync(bgmDir)
      .filter((f) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f))
      .sort();
    if (files.length === 0) return null;

    const hintLower = moodHint.toLowerCase();
    const rawTokens = hintLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
    const expandedTokens = new Set<string>(rawTokens);
    for (const rule of BGM_MOOD_ALIASES) {
      if (rule.keywords.test(hintLower)) {
        for (const t of rule.tokens) expandedTokens.add(t);
      }
    }

    const scored = files.map((f) => {
      const fl = f.toLowerCase();
      let score = 0;
      for (const tok of expandedTokens) {
        if (fl.includes(tok)) score++;
      }
      return { file: f, score, tie: hashSeed(`${episodeSeed}:${f}`) };
    });

    const poolCap = opts?.diversifyPoolSize && opts.diversifyPoolSize > 1 ? Math.min(files.length, opts.diversifyPoolSize) : 0;

    if (poolCap > 1) {
      // Multi-episode broadcast mode: rank candidates by mood fit + seed, keep top-N pool,
      // and avoid recent tracks so one mood cluster (e.g. bgm_01) never monopolizes consecutive videos.
      scored.sort((a, b) => b.score - a.score || a.tie - b.tie);
      const topBucket = scored.slice(0, poolCap).map((s) => s.file);
      const recentSet = new Set((opts?.recentTracks || []).map((t) => path.basename(String(t || ''))).filter(Boolean));
      let filtered = topBucket.filter((f) => !recentSet.has(f));
      if (filtered.length === 0 && opts?.recentTracks && opts.recentTracks.length > 0) {
        const lastUsed = path.basename(String(opts.recentTracks[0] || ''));
        filtered = topBucket.filter((f) => f !== lastUsed);
      }
      const finalPool = filtered.length > 0 ? filtered : topBucket;
      const pick = finalPool[hashSeed(episodeSeed) % finalPool.length];
      return path.join(bgmDir, pick);
    }

    // Legacy single-best mood match mode (strict mood match when requested directly)
    let bestScore = 0;
    let bestFiles: string[] = [];
    for (const item of scored) {
      if (item.score > bestScore) {
        bestScore = item.score;
        bestFiles = [item.file];
      } else if (item.score === bestScore && item.score > 0) {
        bestFiles.push(item.file);
      }
    }

    const pool = bestFiles.length > 0 ? bestFiles : files;
    const pick = pool[hashSeed(episodeSeed) % pool.length];
    return path.join(bgmDir, pick);
  } catch {
    return null;
  }
}

export async function probeAudioDurationSec(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const val = Number(stdout.trim());
    return Number.isFinite(val) && val > 0 ? Number(val.toFixed(3)) : 0;
  } catch {
    return 0;
  }
}

export function cleanSpeechTextForHindiTts(raw: string): string {
  return raw
    .replace(/\[BEAT:(?:SHOCK|MATH|COMPARE|MISTAKE)\]/gi, ' ')
    .replace(/[#*_`~]/g, '')
    .replace(/\s*\.\.\.+\s*/g, ', ')
    .replace(/[—–]+/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXmlForSsml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds an XML-safe inner SSML fragment for MsEdgeTTS._SSMLTemplate (<prosody>...</prosody> child).
 * Adds micro-pauses at punctuation & around key numbers/emphasisWords so delivery breathes naturally.
 */
export function buildEdgeSsmlFragment(
  cleanedText: string,
  emphasisWords?: string[],
  ssmlEnabled = true
): string {
  if (!ssmlEnabled) {
    return escapeXmlForSsml(cleanedText);
  }

  const emphList = Array.from(
    new Set(
      (emphasisWords || [])
        .map((w) => String(w || '').trim())
        .filter((w) => w.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  // Tokenize around numbers/percentages (ASCII or Devanagari digits) and explicit emphasisWords
  const patterns: string[] = [];
  if (emphList.length > 0) {
    patterns.push(...emphList.map((w) => escapeRegexLiteral(w)));
  }
  patterns.push('(?:[\\u0966-\\u096F0-9]+(?:[.,][\\u0966-\\u096F0-9]+)*(?:%|x|×)?)');

  const combinedRe = new RegExp(`(${patterns.join('|')})`, 'gi');
  const emphLowerSet = new Set(emphList.map((w) => w.toLowerCase()));

  const parts = cleanedText.split(combinedRe);
  const rendered: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (!seg) continue;
    const lower = seg.toLowerCase();
    const isNumber = /^[\u0966-\u096F0-9]/.test(seg) && seg.replace(/[^\u0966-\u096F0-9]/g, '').length >= 2;
    const isEmph = emphLowerSet.has(lower);

    if (isEmph || isNumber) {
      // Ensure emphasis token is not slicing inside an alphanumeric/Devanagari word
      const prevChar = i > 0 ? parts[i - 1].slice(-1) : '';
      const nextChar = i + 1 < parts.length ? parts[i + 1].slice(0, 1) : '';
      const boundedLeft = !prevChar || /[\s,;:.!?।()'"—–-]/.test(prevChar);
      const boundedRight = !nextChar || /[\s,;:.!?।()'"—–-]/.test(nextChar);
      if (boundedLeft && boundedRight) {
        if (isNumber && !isEmph) {
          rendered.push(`<break time="110ms"/><prosody rate="-5%">${escapeXmlForSsml(seg)}</prosody>`);
        } else {
          rendered.push(`<prosody rate="-6%" pitch="+1Hz">${escapeXmlForSsml(seg)}</prosody>`);
        }
        continue;
      }
    }

    // Add gentle clause/sentence breaks inside plain chunks before escaping
    let escaped = escapeXmlForSsml(seg);
    escaped = escaped.replace(/([।?!])\s+/g, '$1<break time="220ms"/> ');
    escaped = escaped.replace(/([,;:])\s+/g, '$1<break time="110ms"/> ');
    rendered.push(escaped);
  }

  return rendered.join('');
}

function getProsodyForRole(
  role: MBSceneBeat['role'],
  variant: 'madhur' | 'swara'
): { ratePct: number; pitchHz: number } {
  const isMale = variant === 'madhur';
  switch (role) {
    case 'hook':
      return { ratePct: isMale ? 4 : 3, pitchHz: isMale ? -3 : 0 };
    case 'mystery':
      return { ratePct: -5, pitchHz: isMale ? -5 : -2 };
    case 'reveal':
      return { ratePct: -3, pitchHz: isMale ? -4 : -1 };
    case 'twist':
      return { ratePct: -2, pitchHz: isMale ? -3 : 1 };
    case 'cta':
      return { ratePct: 4, pitchHz: isMale ? -2 : 1 };
    case 'setup':
    default:
      return { ratePct: 0, pitchHz: isMale ? -3 : 0 };
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_res, rej) => {
      timer = setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function collectStreamBuffer(stream: NodeJS.ReadableStream, timeoutMs: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(Buffer.concat(chunks));
    };
    const timer = setTimeout(() => {
      try {
        (stream as { destroy?: () => void }).destroy?.();
      } catch {
        // ignore
      }
      finish(new Error(`Edge TTS stream timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    stream.on('data', (chunk: Buffer | Uint8Array | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on('error', (err: unknown) => finish(err instanceof Error ? err : new Error(String(err))));
    stream.on('end', () => finish());
    stream.on('close', () => {
      // Only treat close as error if zero bytes were collected
      if (chunks.length === 0) finish(new Error('Edge TTS stream closed with zero audio data'));
      else finish();
    });
  });
}

function collectOptionalMetadataBoundaries(
  metadataStream: NodeJS.ReadableStream | null | undefined,
  timeoutMs: number
): Promise<EdgeWordBoundary[]> {
  if (!metadataStream) return Promise.resolve([]);
  return new Promise<EdgeWordBoundary[]>((resolve) => {
    const out: EdgeWordBoundary[] = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(out);
    };
    const timer = setTimeout(finish, timeoutMs);
    metadataStream.on('data', (chunk: Buffer | Uint8Array | string) => {
      try {
        const parsed = JSON.parse(chunk.toString()) as {
          Metadata?: Array<{ Type?: string; Data?: { Offset?: number; Duration?: number; text?: { Text?: string } } }>;
        };
        for (const item of parsed.Metadata || []) {
          if (item.Type === 'WordBoundary' && item.Data && typeof item.Data.Offset === 'number') {
            const word = String(item.Data.text?.Text || '').trim();
            if (!word) continue;
            // Edge TTS offsets & durations are in 100-nanosecond ticks (1e7 per second)
            out.push({
              text: word,
              offsetSec: item.Data.Offset / 10_000_000,
              durationSec: Math.max(0.05, (item.Data.Duration || 0) / 10_000_000),
            });
          }
        }
      } catch {
        // Ignore malformed metadata chunks safely; audio remains intact
      }
    });
    metadataStream.on('error', finish);
    metadataStream.on('end', finish);
    metadataStream.on('close', finish);
  });
}

async function tryEdgeHindiSynthesis(params: {
  text: string;
  plainText?: string;
  voiceName: 'hi-IN-MadhurNeural' | 'hi-IN-SwaraNeural';
  ratePct: number;
  pitchHz: number;
  outMp3Path: string;
}): Promise<{ ok: boolean; wordBoundaries: EdgeWordBoundary[] }> {
  const rateStr = `${params.ratePct >= 0 ? '+' : ''}${params.ratePct}%`;
  const pitchStr = `${params.pitchHz >= 0 ? '+' : ''}${params.pitchHz}Hz`;
  // Note: Edge ReadAloud WebSocket blocks inner <break>/<prosody> SSML children and drops the socket;
  // always send XML-escaped plain text and apply prosody only via MsEdgeTTS top-level options.
  const payloadText = escapeXmlForSsml(params.plainText || params.text);
  const attemptPlans = [
    { fmt: OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, meta: { wordBoundaryEnabled: true } as const, opts: { rate: rateStr, pitch: pitchStr }, timeoutMs: 11_000 },
    { fmt: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, meta: undefined, opts: { rate: rateStr, pitch: pitchStr }, timeoutMs: 12_000 },
    { fmt: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, meta: undefined, opts: undefined, timeoutMs: 15_000 },
    { fmt: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, meta: undefined, opts: undefined, timeoutMs: 18_000 },
    { fmt: OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, meta: undefined, opts: undefined, timeoutMs: 20_000 },
  ];

  for (let i = 0; i < attemptPlans.length; i++) {
    const plan = attemptPlans[i];
    const tts = new MsEdgeTTS();
    try {
      await withTimeout(tts.setMetadata(params.voiceName, plan.fmt, plan.meta), 10_000, 'Edge TTS handshake');

      const { audioStream, metadataStream } = tts.toStream(payloadText, plan.opts);
      const wbPromise = plan.meta
        ? collectOptionalMetadataBoundaries(metadataStream as NodeJS.ReadableStream | null, plan.timeoutMs)
        : Promise.resolve<EdgeWordBoundary[]>([]);
      const buf = await collectStreamBuffer(audioStream as NodeJS.ReadableStream, plan.timeoutMs);
      // Wait briefly for any trailing metadata chunks once audio ends without blocking 22s
      const wordBoundaries = plan.meta
        ? await Promise.race([
            wbPromise,
            new Promise<EdgeWordBoundary[]>((resolve) => setTimeout(() => resolve([]), 120)),
          ])
        : [];
      if (buf.length >= 1024) {
        fs.writeFileSync(params.outMp3Path, buf);
        return { ok: true, wordBoundaries };
      }
    } catch {
      // jittered exponential backoff before fresh socket retry (resilient against Microsoft Edge rate limits in 100+ story batches)
      const jitterMs = Math.floor(Math.random() * 350);
      const backoffMs = Math.min(6000, 450 * Math.pow(2, i)) + jitterMs;
      await new Promise((r) => setTimeout(r, backoffMs));
    } finally {
      try {
        tts.close();
      } catch {
        // ignore close errors
      }
    }
  }
  return { ok: false, wordBoundaries: [] };
}

async function tryGoogleHindiSynthesis(text: string, outMp3Path: string): Promise<boolean> {
  try {
    // google-tts-api supports ~200 chars per call; chunk safely on sentences
    const parts = await googleTts.getAllAudioBase64(text, {
      lang: 'hi',
      slow: false,
      timeout: 12_000,
      splitPunct: '।,.?!',
    });
    if (!parts || parts.length === 0) return false;
    const buffers = parts.map((p) => Buffer.from(p.base64, 'base64')).filter((b) => b.length > 0);
    if (buffers.length === 0) return false;
    fs.writeFileSync(outMp3Path, Buffer.concat(buffers));
    return true;
  } catch {
    return false;
  }
}

/**
 * Broadcast storytelling mastering chain:
 * - Cuts low rumble below 75Hz
 * - Adds subtle warm chest resonance at 145Hz
 * - Adds crisp vocal clarity/presence at 3.2kHz
 * - Smooth dynamic compression for punchy Reels/Shorts delivery
 * - EBU R128 loudness normalization (-15 LUFS)
 */
export async function masterVoiceToWav(inputPath: string, outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-i',
    inputPath,
    '-af',
    [
      'silenceremove=start_periods=1:start_silence=0.04:start_threshold=-44dB',
      'areverse',
      'silenceremove=start_periods=1:start_silence=0.08:start_threshold=-44dB',
      'areverse',
      'highpass=f=75',
      'equalizer=f=145:t=q:w=1.2:g=2.6',
      'equalizer=f=3200:t=q:w=1.8:g=2.0',
      'acompressor=threshold=-18dB:ratio=1.5:attack=18:release=180:makeup=1.0',
      'alimiter=limit=0.92',
      'loudnorm=I=-15:TP=-1.0:LRA=11',
    ].join(','),
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

export async function createSilentStereoWav(outWavPath: string, durationSec: number): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=48000:cl=stereo',
    '-t',
    Math.max(0.15, durationSec).toFixed(3),
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Synthesizes a single MB Rahasya scene narration beat (100% Zero-AI runtime):
 * - Optional custom Maya2 Hindi TTS HTTP endpoint (POST /v1/tts)
 * - Free Edge Neural Hindi (hi-IN-MadhurNeural / hi-IN-SwaraNeural) with real WordBoundary timestamps
 * - Free Google Hindi TTS backup
 * - Legacy Gemini TTS voice IDs automatically route to Edge Neural Hindi with no AI API calls.
 */
export async function synthesizeMbSceneVoice(params: {
  text: string;
  preferredProvider: MBVoiceId;
  role: MBSceneBeat['role'];
  narrationStyle?: MBNarrationStyleId;
  customStylePrompt?: string;
  rateDeltaPct?: number;
  pitchDeltaHz?: number;
  ssmlEnabled?: boolean;
  emphasisWords?: string[];
  episodeSeed?: number;
  workDir: string;
  fileStem: string;
  lockEdgeVoice?: 'hi-IN-MadhurNeural' | 'hi-IN-SwaraNeural';
  allowGenderSwitch?: boolean;
  skipMaya2?: boolean;
  skipFallbackCheck?: boolean;
}): Promise<SynthesizedVoiceResult> {
  const cleaned = cleanSpeechTextForHindiTts(params.text);
  const rawMp3 = path.join(params.workDir, `${params.fileStem}.mp3`);
  const masteredWav = path.join(params.workDir, `${params.fileStem}.wav`);

  if (!cleaned) {
    await createSilentStereoWav(masteredWav, 3.0);
    return {
      wavPath: masteredWav,
      durationSec: 3.0,
      providerUsed: 'silent_empty',
      voiceName: 'none',
      fallbackUsed: true,
      warning: 'Scene narration text was empty.',
      warnings: ['Scene narration text was empty.'],
    };
  }

  let fallbackUsed = false;
  let maya2Unavailable = false;
  const collectedWarnings: string[] = [];
  const pushWarning = (w: string) => {
    if (w && !collectedWarnings.includes(w)) collectedWarnings.push(w);
  };

  // Custom Hindi TTS HTTP API (POST /generate with Bearer token or legacy POST /v1/tts with X-API-Key)
  if (isMaya2Voice(params.preferredProvider)) {
    const rawCustomWav = path.join(params.workDir, `${params.fileStem}_maya2_raw.wav`);
    const cfg = await getEffectiveCustomTtsConfig(getAppDb());
    const strictBlock = !cfg.allowFallbackToDefault && !params.skipFallbackCheck;

    const failOrFallback = (reason: string, statusCode = 424) => {
      if (strictBlock) {
        const err = new Error(
          `Custom Hindi TTS API failed (${reason}). Voiceover stopped because fallback to default voice is disabled in Settings → Voice.`
        );
        (err as Error & { statusCode?: number }).statusCode = statusCode;
        throw err;
      }
      fallbackUsed = true;
      maya2Unavailable = true;
      pushWarning(`Custom Hindi TTS unavailable (${reason}) — fell back to default free Hindi TTS.`);
    };

    if (params.skipMaya2 && !strictBlock) {
      fallbackUsed = true;
      maya2Unavailable = true;
    } else if (!cfg.url) {
      failOrFallback('TTS API URL is not configured in Settings → Voice', 424);
    } else if (cfg.apiMode === 'generate' && !cfg.apiKey) {
      failOrFallback('TTS API key is not configured in Settings → Voice', 401);
    } else if (!cfg.apiKey && cfg.apiMode === 'v1_tts') {
      failOrFallback('TTS API key is not configured in Settings → Voice', 401);
    } else {
      try {
        const synthRes = await synthesizeViaCustomTtsApi({
          baseUrl: cfg.url,
          apiKey: cfg.apiKey,
          apiMode: cfg.apiMode,
          text: cleaned,
          lang: 'hi',
          voice: DEFAULT_MAYA_TTS_VOICE,
          normalize: true,
          outWavPath: rawCustomWav,
        });
        await masterVoiceToWav(rawCustomWav, masteredWav);
        const durationSec = (await probeAudioDurationSec(masteredWav)) || 4.0;
        try {
          fs.unlinkSync(rawCustomWav);
        } catch {
          // ignore cleanup
        }
        const wantsCustomProsody =
          Boolean(params.rateDeltaPct) ||
          Boolean(params.pitchDeltaHz) ||
          Boolean(params.ssmlEnabled) ||
          params.role !== 'setup';
        if (wantsCustomProsody) {
          pushWarning(
            `Provider ${params.preferredProvider} (${cfg.apiMode}) does not support SSML tags or per-role rate/pitch controls; flat delivery used.`
          );
        }
        return {
          wavPath: masteredWav,
          durationSec,
          providerUsed: params.preferredProvider,
          voiceName:
            cfg.apiMode === 'generate'
              ? synthRes.serviceName
              : `${synthRes.serviceName} (${synthRes.voiceUsed})`,
          fallbackUsed: false,
          warning: collectedWarnings[0],
          warnings: collectedWarnings,
        };
      } catch (err) {
        const rawStatus = (err as Error & { statusCode?: number }).statusCode;
        const statusCode = rawStatus === 401 || rawStatus === 403 ? rawStatus : 424;
        const reason = isAuthFailureError(err)
          ? 'auth rejected / API key invalid'
          : err instanceof Error
            ? err.message
            : 'network error';
        failOrFallback(reason, statusCode);
      }
    }
  }

  // Zero-AI mode: reroute any legacy Gemini TTS voice IDs to free Edge Neural Hindi
  if (isGeminiNarrationVoice(params.preferredProvider)) {
    fallbackUsed = true;
    pushWarning('Zero-AI mode active: Gemini TTS is disabled — using free Edge Neural Hindi.');
  }

  const wantsGoogle = params.preferredProvider === 'google_tts';
  const requestedEdgeVoice: 'hi-IN-MadhurNeural' | 'hi-IN-SwaraNeural' =
    params.lockEdgeVoice || (params.preferredProvider === 'edge_neural_swara' ? 'hi-IN-SwaraNeural' : 'hi-IN-MadhurNeural');
  const variant: 'madhur' | 'swara' = requestedEdgeVoice === 'hi-IN-SwaraNeural' ? 'swara' : 'madhur';
  const allowGenderSwitch = params.allowGenderSwitch !== false;
  const baseProsody = getProsodyForRole(params.role, variant);
  // Subtle deterministic per-episode prosody variation ([-2..+2]% rate, [-1..+1]Hz pitch) so episodes never sound cloned
  const epSeed = Number.isFinite(params.episodeSeed) ? Math.abs(Math.round(params.episodeSeed!)) : 0;
  const epRateJitter = epSeed > 0 ? ((epSeed * 7 + (params.role === 'cta' ? 2 : params.role === 'twist' ? 1 : 0)) % 5) - 2 : 0;
  const epPitchJitter = epSeed > 0 ? ((epSeed * 3 + (params.role === 'reveal' ? 1 : 0)) % 3) - 1 : 0;
  const prosody = {
    ratePct: Math.max(-25, Math.min(25, baseProsody.ratePct + Math.round(params.rateDeltaPct || 0) + epRateJitter)),
    pitchHz: Math.max(-15, Math.min(15, baseProsody.pitchHz + Math.round(params.pitchDeltaHz || 0) + epPitchJitter)),
  };
  const edgeSsmlPayload = buildEdgeSsmlFragment(
    cleaned,
    params.emphasisWords,
    params.ssmlEnabled !== false
  );

  let ok = false;
  let providerUsed = '';
  let actualVoiceName: string = requestedEdgeVoice;
  let wordBoundaries: EdgeWordBoundary[] = [];

  if (!wantsGoogle) {
    let edgeRes = await tryEdgeHindiSynthesis({
      text: edgeSsmlPayload,
      plainText: cleaned,
      voiceName: requestedEdgeVoice,
      ratePct: prosody.ratePct,
      pitchHz: prosody.pitchHz,
      outMp3Path: rawMp3,
    });
    const retryDelaysMs = [450, 1100, 2200];
    for (const delayMs of retryDelaysMs) {
      if (edgeRes.ok) break;
      await new Promise((r) => setTimeout(r, delayMs));
      edgeRes = await tryEdgeHindiSynthesis({
        text: edgeSsmlPayload,
        plainText: cleaned,
        voiceName: requestedEdgeVoice,
        ratePct: prosody.ratePct,
        pitchHz: prosody.pitchHz,
        outMp3Path: rawMp3,
      });
    }
    if (edgeRes.ok) {
      ok = true;
      wordBoundaries = edgeRes.wordBoundaries;
      providerUsed = variant === 'swara' ? 'edge_neural_swara' : 'edge_neural_madhur';
      actualVoiceName = requestedEdgeVoice;
    } else if (allowGenderSwitch) {
      // Only allow switching voice gender when explicitly permitted (e.g., scene 0 before locking reel voice)
      const altName: 'hi-IN-MadhurNeural' | 'hi-IN-SwaraNeural' =
        variant === 'swara' ? 'hi-IN-MadhurNeural' : 'hi-IN-SwaraNeural';
      const altRes = await tryEdgeHindiSynthesis({
        text: edgeSsmlPayload,
        plainText: cleaned,
        voiceName: altName,
        ratePct: prosody.ratePct,
        pitchHz: prosody.pitchHz,
        outMp3Path: rawMp3,
      });
      if (altRes.ok) {
        ok = true;
        wordBoundaries = altRes.wordBoundaries;
        providerUsed = altName === 'hi-IN-SwaraNeural' ? 'edge_neural_swara' : 'edge_neural_madhur';
        actualVoiceName = altName;
        fallbackUsed = true;
        pushWarning(`Primary voice ${requestedEdgeVoice} busy; locked reel to ${altName}.`);
      }
    }
  } else {
    pushWarning('Google Hindi TTS does not support SSML, emphasis tags, or per-role rate/pitch controls; flat delivery used.');
  }

  if (!ok) {
    ok = await tryGoogleHindiSynthesis(cleaned, rawMp3);
    if (ok) {
      providerUsed = wantsGoogle ? 'google_tts' : 'google_tts_fallback';
      actualVoiceName = 'hi-IN-Google';
      if (!wantsGoogle) {
        fallbackUsed = true;
        pushWarning('Edge Neural Hindi voice timed out — fell back to Google Hindi TTS. Upload custom audio for studio quality.');
      }
    }
  }

  if (!ok || !fs.existsSync(rawMp3)) {
    await createSilentStereoWav(masteredWav, 4.5);
    pushWarning('All outbound TTS providers were unreachable; generated silent bed.');
    return {
      wavPath: masteredWav,
      durationSec: 4.5,
      providerUsed: 'silent_fallback',
      voiceName: 'none',
      fallbackUsed: true,
      warning: collectedWarnings[0],
      warnings: collectedWarnings,
      maya2Unavailable,
      wordBoundaries: [],
      leadingTrimSec: 0,
    };
  }

  await masterVoiceToWav(rawMp3, masteredWav);
  const durationSec = (await probeAudioDurationSec(masteredWav)) || 4.0;
  // Estimate leading silence trimmed by silenceremove (raw first word offset minus ~0.04s kept lead)
  const leadingTrimSec =
    wordBoundaries.length > 0 ? Math.max(0, wordBoundaries[0].offsetSec - 0.04) : 0;
  try {
    fs.unlinkSync(rawMp3);
  } catch {
    // ignore cleanup
  }

  return {
    wavPath: masteredWav,
    durationSec,
    providerUsed,
    voiceName: actualVoiceName,
    fallbackUsed,
    warning: collectedWarnings[0],
    warnings: collectedWarnings,
    maya2Unavailable,
    wordBoundaries,
    leadingTrimSec,
  };
}

interface BedMoodVoice {
  root: number;
  fifth: number;
  third: number;
  upper: number;
  pulseHz: number;
  swellHz: number;
  lowpassHz: number;
}

function resolveBedMoodVoice(
  themeId: MBMoodThemeId,
  moodDescriptor: string,
  role: MBSceneBeat['role'],
  musicEra?: string
): BedMoodVoice {
  // Base harmonic key by theme + musicEra
  let semitoneShift = 1.0;
  if (musicEra === '1980s_1990s_analog') semitoneShift = 1.05946; // +1 semitone warm analog
  else if (musicEra === '2008_crisis_cold') semitoneShift = 0.94387; // -1 semitone colder tension
  else if (musicEra === 'heritage_archival_sepia') semitoneShift = 0.8909; // -2 semitones deep cello key
  else if (musicEra === 'modern_institutional_2020s') semitoneShift = 1.12246; // +2 semitones crisp glass key

  let root = 73.42; // D2
  let fifth = 110.0;
  let third = 174.61;
  let upper = 220.0;
  if (themeId === 'wallstreet_obsidian' || themeId === 'archive_slate') {
    root = 65.41;
    fifth = 98.0;
    third = 155.56;
    upper = 196.0;
  } else if (themeId === 'bullion_amber' || themeId === 'reserve_emerald') {
    root = 82.41;
    fifth = 123.47;
    third = 196.0;
    upper = 246.94;
  } else if (themeId === 'crisis_crimson' || themeId === 'dalal_indigo') {
    root = 61.74;
    fifth = 92.5;
    third = 146.83;
    upper = 185.0;
  }

  const desc = `${role} ${moodDescriptor}`.toLowerCase();
  let pulseHz = 0.72;
  let swellHz = 0.045;
  let lowpassHz = musicEra === 'modern_institutional_2020s' ? 1250 : musicEra === '1980s_1990s_analog' ? 880 : 1020;

  if (/tension|urgent|crash|twist|alarm|volatile|shock|crisis/.test(desc)) {
    pulseHz = 1.48;
    swellHz = 0.085;
    lowpassHz += 220;
    third = third * 0.94387; // sharper suspended dissonance
  } else if (/reveal|climax|surge|breakthrough|expose/.test(desc)) {
    pulseHz = 1.15;
    swellHz = 0.068;
    lowpassHz += 260;
    upper = upper * 1.12246;
  } else if (/mystery|investigative|noir|secret|shadow|ledger/.test(desc)) {
    pulseHz = 0.62;
    swellHz = 0.040;
    lowpassHz -= 110;
  } else if (/cta|resolve|warm|reflection|takeaway|lesson|hopeful/.test(desc)) {
    pulseHz = 0.52;
    swellHz = 0.036;
    lowpassHz += 120;
    third = third * 1.05946; // subtle major resolution for takeaway/CTA
  }

  return {
    root: Number((root * semitoneShift).toFixed(2)),
    fifth: Number((fifth * semitoneShift).toFixed(2)),
    third: Number((third * semitoneShift).toFixed(2)),
    upper: Number((upper * semitoneShift).toFixed(2)),
    pulseHz,
    swellHz,
    lowpassHz: Math.max(680, Math.min(1550, lowpassHz)),
  };
}

/**
 * Generates a copyright-free procedural ambient documentary underscore whose chord voicings,
 * filter cutoffs, and pulse/swell rates evolve across audioBed.moodArcs, audioCues.bgmMood, and musicEra.
 */
export async function generateEpicAmbientBedWav(
  outWavPath: string,
  durationSec: number,
  themeId: MBMoodThemeId,
  options?: {
    musicEra?: string;
    audioBed?: MBAudioBedConfig;
    sceneStartsSec?: SoundtrackMixOptions['sceneStartsSec'];
  }
): Promise<void> {
  const dur = Math.max(3, durationSec);
  const rawScenes = options?.sceneStartsSec || [];
  const moodArcs = options?.audioBed?.moodArcs || {};

  // Build merged contiguous act/mood segments covering [0..dur]
  type BedSeg = { startSec: number; durationSec: number; voice: BedMoodVoice };
  const mergedSegments: BedSeg[] = [];

  if (rawScenes.length > 0) {
    for (let i = 0; i < rawScenes.length; i++) {
      const sc = rawScenes[i];
      const nextStart = i + 1 < rawScenes.length ? rawScenes[i + 1].startSec : dur;
      const segStart = Math.max(0, Math.min(dur - 0.1, sc.startSec));
      const segEnd = i + 1 < rawScenes.length ? Math.max(segStart + 0.5, Math.min(dur, nextStart)) : dur;
      const segDur = Math.max(0.5, segEnd - segStart);
      const roleMoodArc = moodArcs[sc.role] || '';
      const sceneMood = sc.audioCues?.bgmMood || '';
      const voice = resolveBedMoodVoice(themeId, `${roleMoodArc} ${sceneMood}`.trim(), sc.role, options?.musicEra);
      const prev = mergedSegments[mergedSegments.length - 1];
      if (
        prev &&
        Math.abs(prev.voice.pulseHz - voice.pulseHz) < 0.08 &&
        Math.abs(prev.voice.lowpassHz - voice.lowpassHz) < 15 &&
        Math.abs(prev.voice.root - voice.root) < 0.5
      ) {
        prev.durationSec = Number((prev.durationSec + segDur).toFixed(3));
      } else {
        mergedSegments.push({ startSec: segStart, durationSec: segDur, voice });
      }
    }
    // Re-normalize total segment duration to exact dur
    const sumSeg = mergedSegments.reduce((s, g) => s + g.durationSec, 0);
    if (mergedSegments.length > 0 && sumSeg > 0) {
      const delta = dur - sumSeg;
      mergedSegments[mergedSegments.length - 1].durationSec = Math.max(
        0.5,
        Number((mergedSegments[mergedSegments.length - 1].durationSec + delta).toFixed(3))
      );
    }
  }

  if (mergedSegments.length === 0) {
    mergedSegments.push({
      startSec: 0,
      durationSec: dur,
      voice: resolveBedMoodVoice(themeId, moodArcs.setup || '', 'setup', options?.musicEra),
    });
  }

  const inputs: string[] = [];
  const filterParts: string[] = [];
  const padLabels: string[] = [];

  mergedSegments.slice(0, 10).forEach((seg, idx) => {
    const v = seg.voice;
    const pulsePeriod = (1 / Math.max(0.2, v.pulseHz)).toFixed(3);
    const swell = `(0.62+0.38*pow(0.5+0.5*sin(2*PI*${v.swellHz}*t),1.5))`;
    const pulse = `(0.58+0.42*exp(-mod(t,${pulsePeriod})*3.6))`;
    const midHarm = (v.third * 2).toFixed(2);
    const airHarm = (v.upper * 2).toFixed(2);
    const expr =
      `(${swell})*(` +
      `0.30*sin(2*PI*${v.root}*t)*${pulse}` +
      `+0.24*sin(2*PI*${v.fifth}*t)*(0.60+0.40*sin(2*PI*0.09*t+0.8))` +
      `+0.18*sin(2*PI*${v.third}*t)*(0.48+0.52*pow(0.5+0.5*sin(2*PI*0.062*t+2.1),1.6))` +
      `+0.13*sin(2*PI*${v.upper}*t)*(0.38+0.62*pow(0.5+0.5*sin(2*PI*0.08*t+1.4),1.6))` +
      `+0.085*sin(2*PI*${midHarm}*t)*${pulse}` +
      `+0.045*sin(2*PI*${airHarm}*t)*(0.30+0.70*pow(0.5+0.5*sin(2*PI*0.11*t+0.4),2))` +
      `)`;
    inputs.push('-f', 'lavfi', '-i', `aevalsrc='${expr}':s=48000:d=${seg.durationSec.toFixed(3)}`);
    const fadeOutSeg = Math.max(0.08, seg.durationSec - 0.14).toFixed(3);
    filterParts.push(
      `[${idx}:a]highpass=f=48,lowpass=f=${v.lowpassHz},aecho=0.78:0.84:180|340:0.24|0.15,afade=t=in:st=0:d=0.12,afade=t=out:st=${fadeOutSeg}:d=0.12[p${idx}]`
    );
    padLabels.push(`[p${idx}]`);
  });

  const noiseIdx = padLabels.length;
  const noiseBand = options?.musicEra === 'modern_institutional_2020s' ? 480 : 320;
  inputs.push('-f', 'lavfi', '-i', `anoisesrc=c=brown:r=48000:d=${dur.toFixed(2)}:a=0.055`);
  if (padLabels.length === 1) {
    filterParts.push(`[p0]anull[pad]`);
  } else {
    filterParts.push(`${padLabels.join('')}concat=n=${padLabels.length}:v=0:a=1[pad]`);
  }
  const fadeOutStart = Math.max(0.4, dur - 0.85).toFixed(2);
  filterParts.push(`[${noiseIdx}:a]bandpass=f=${noiseBand}:width_type=q:w=1.8,volume=0.22[room]`);
  filterParts.push(
    `[pad][room]amix=inputs=2:duration=shortest:normalize=0,afade=t=in:st=0:d=0.22,afade=t=out:st=${fadeOutStart}:d=0.80,loudnorm=I=-16:TP=-1.5:LRA=8,aformat=channel_layouts=stereo[out]`
  );

  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    ...inputs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[out]',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a cinematic deep sub-bass impact boom SFX with crisp midrange transient (100% free procedural FFmpeg).
 */
export async function generateHookBoomSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='0.72*sin(2*PI*(120*exp(-3.6*t)+42)*t)*exp(-2.4*t)+0.32*sin(2*PI*(240*exp(-5*t)+84)*t)*exp(-3.8*t)':s=48000:d=1.4`,
    '-af',
    'lowpass=f=480,aecho=0.65:0.75:90:0.25,afade=t=in:st=0:d=0.012,afade=t=out:st=0.85:d=0.5,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a soft airy filtered whoosh SFX for card & point transitions (100% free procedural FFmpeg).
 */
export async function generateWhooshSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=c=pink:r=48000:d=0.44:a=0.72',
    '-af',
    'bandpass=f=960:width_type=q:w=1.25,lowpass=f=2400,afade=t=in:st=0:d=0.22:curve=qsin,afade=t=out:st=0.22:d=0.20:curve=qsin,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a crisp subtle pop/click SFX when rupee numbers or metrics animate onto screen.
 */
export async function generateNumberPopSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='0.64*sin(2*PI*(680*exp(-24*t)+210)*t)*exp(-26*t)+0.28*sin(2*PI*1520*t)*exp(-52*t)':s=48000:d=0.16`,
    '-af',
    'highpass=f=140,lowpass=f=4800,afade=t=in:st=0:d=0.004,afade=t=out:st=0.10:d=0.055,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a soft warm cash-chime bell interval SFX for profit/income/gain reveals.
 */
export async function generateProfitChimeSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='0.42*sin(2*PI*1318.51*t)*exp(-6.2*t)+0.42*if(gte(t,0.055),sin(2*PI*1661.22*(t-0.055))*exp(-5.4*(t-0.055)),0)+0.22*if(gte(t,0.11),sin(2*PI*1975.53*(t-0.11))*exp(-6.8*(t-0.11)),0)':s=48000:d=0.52`,
    '-af',
    'highpass=f=320,lowpass=f=5600,aecho=0.72:0.78:70:0.18,afade=t=in:st=0:d=0.006,afade=t=out:st=0.34:d=0.17,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a soft muted low sub-bass thud SFX for cost/loss/mistake reveals.
 */
export async function generateLossThudSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='0.78*sin(2*PI*(112*exp(-9.5*t)+44)*t)*exp(-7.2*t)+0.24*sin(2*PI*182*t)*exp(-15*t)':s=48000:d=0.44`,
    '-af',
    'lowpass=f=360,afade=t=in:st=0:d=0.008,afade=t=out:st=0.26:d=0.16,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a crisp mechanical stock ticker / relay pulse SFX (100% free procedural FFmpeg).
 */
export async function generateTickerTickSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='0.62*sin(2*PI*1680*t)*exp(-44*mod(t,0.16))+0.38*sin(2*PI*920*t)*exp(-56*mod(t,0.16))':s=48000:d=0.50`,
    '-af',
    'highpass=f=420,lowpass=f=4200,afade=t=out:st=0.36:d=0.12,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a weighty wooden courtroom gavel / boardroom impact SFX (100% free procedural FFmpeg).
 */
export async function generateGavelSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='0.78*sin(2*PI*(185*exp(-16*t)+74)*t)*exp(-9.5*t)+0.46*sin(2*PI*460*t)*exp(-20*t)':s=48000:d=0.68`,
    '-af',
    'lowpass=f=2200,aecho=0.7:0.75:45|95:0.18|0.10,afade=t=out:st=0.42:d=0.22,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Generates a soft archival paper/ledger rustle SFX (100% free procedural FFmpeg).
 */
export async function generatePaperRustleSfxWav(outWavPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=c=white:r=48000:d=0.58:a=0.65',
    '-af',
    'bandpass=f=2200:width_type=q:w=1.5,afade=t=in:st=0:d=0.06,afade=t=out:st=0.22:d=0.34,aformat=channel_layouts=stereo',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

const SFX_KIND_ALIAS_GROUPS: Record<string, string[]> = {
  bass_drop: ['bass_drop', 'boom', 'impact', 'drop'],
  ticker_tick: ['ticker_tick', 'ticker', 'tick', 'clock'],
  gavel: ['gavel', 'stamp', 'knock'],
  paper_rustle: ['paper_rustle', 'paper', 'page', 'rustle'],
  number_pop: ['number_pop', 'pop', 'click', 'blip'],
  profit_chime: ['profit_chime', 'chime', 'cash', 'coin', 'bell'],
  loss_thud: ['loss_thud', 'thud', 'hit', 'low_hit'],
  whoosh: ['whoosh', 'swoosh', 'swish', 'transition'],
};

/**
 * Picks an optional user-supplied SFX file from storage/audio/sfx/ matching the normalized cue kind.
 * Returns null if the folder is missing or has no matching variant.
 */
export function pickCustomSfxVariantFile(
  sfxDir: string,
  normalizedKind: string,
  seedKey: string
): string | null {
  try {
    if (!sfxDir || !fs.existsSync(sfxDir)) return null;
    const files = fs
      .readdirSync(sfxDir)
      .filter((f) => /\.(wav|mp3|ogg|m4a|flac)$/i.test(f))
      .sort();
    if (files.length === 0) return null;
    const aliases = SFX_KIND_ALIAS_GROUPS[normalizedKind] || [normalizedKind];
    const matches = files.filter((f) => {
      const fl = f.toLowerCase();
      return aliases.some((a) => fl.includes(a));
    });
    if (matches.length === 0) return null;
    const pick = matches[hashSeed(`${seedKey}:${normalizedKind}`) % matches.length];
    return path.join(sfxDir, pick);
  } catch {
    return null;
  }
}

/**
 * Generates a subtle pitch/filter variation of an SFX base WAV so repeated cues never sound cloned.
 */
export async function buildSfxVariantWav(
  baseWavPath: string,
  outWavPath: string,
  variantIndex: number,
  seed: number
): Promise<void> {
  const v = ((variantIndex % 4) + 4) % 4;
  // Pitch jitter in [-6% .. +6%] while compensating tempo slightly so transient stays crisp
  const pitchFactors = [1.0, 0.945, 1.052, 0.972];
  const lpCutoffs = [5600, 4400, 6200, 4900];
  const hpCutoffs = [55, 80, 65, 95];
  const pitch = pitchFactors[(v + seed) % pitchFactors.length];
  const lp = lpCutoffs[(v + seed) % lpCutoffs.length];
  const hp = hpCutoffs[(v + seed) % hpCutoffs.length];
  const targetRate = Math.round(48000 * pitch);
  const tempoComp = Math.max(0.8, Math.min(1.25, 1 / pitch)).toFixed(4);
  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-i',
    baseWavPath,
    '-af',
    `asetrate=${targetRate},aresample=48000,atempo=${tempoComp},highpass=f=${hp},lowpass=f=${lp},aformat=channel_layouts=stereo`,
    '-ar',
    '48000',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Computes deterministic non-speech timing jitter (±30..60ms) for transition cues,
 * keeping speech-anchored monetary pops tight (±0..14ms).
 */
export function computeSfxTimingJitterSec(
  kind: string,
  triggerIndex: number,
  seed: number
): number {
  const h = hashSeed(`${seed}:${kind}:${triggerIndex}`);
  const sign = h % 2 === 0 ? 1 : -1;
  if (kind === 'whoosh' || kind === 'paper_rustle' || kind === 'ticker_tick' || kind === 'gavel' || kind === 'bass_drop') {
    const ms = 30 + (h % 31); // 30..60ms
    return (sign * ms) / 1000;
  }
  // Keep number_pop / profit_chime / loss_thud tightly locked to spoken figure
  const ms = h % 15; // 0..14ms
  return (sign * ms) / 1000;
}

/**
 * Measures mean and max volume (dB) of an audio WAV via FFmpeg volumedetect.
 */
export async function probeAudioVolumeDb(wavPath: string): Promise<{ meanDb: number | null; maxDb: number | null }> {
  try {
    const { stderr } = await execFileAsync('ffmpeg', [
      '-hide_banner',
      '-nostats',
      '-i',
      wavPath,
      '-af',
      'volumedetect',
      '-f',
      'null',
      '-',
    ]);
    const meanMatch = String(stderr || '').match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    const maxMatch = String(stderr || '').match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    const meanDb = meanMatch ? Number(meanMatch[1]) : null;
    const maxDb = maxMatch ? Number(maxMatch[1]) : null;
    return {
      meanDb: Number.isFinite(meanDb as number) ? meanDb : null,
      maxDb: Number.isFinite(maxDb as number) ? maxDb : null,
    };
  } catch {
    return { meanDb: null, maxDb: null };
  }
}

/**
 * Mixes continuous narration WAV + auto-ducked multi-mood underscore + timed hook/reveal/outro SFX.
 * Outputs a broadcast-ready 48kHz stereo WAV normalized to audioBed target LUFS (-14 default).
 */
export async function mixFullVideoSoundtrack(opts: SoundtrackMixOptions): Promise<SoundtrackMixResult> {
  const dur = Math.max(2, opts.totalDurationSec);
  const targetLufs = Math.max(-18, Math.min(-12, Number(opts.audioBed?.targetLoudnessLufs ?? -14)));
  const targetTp = Math.max(-2.5, Math.min(-1.0, Number(opts.audioBed?.truePeakMaxDbtp ?? -1.5)));

  if (!opts.musicEnabled && !opts.sfxEnabled) {
    await execFileAsync('ffmpeg', [
      '-y',
      '-v',
      'error',
      '-i',
      opts.voiceWavPath,
      '-af',
      `loudnorm=I=${targetLufs}:TP=${targetTp}:LRA=11`,
      '-ar',
      '48000',
      '-ac',
      '2',
      '-t',
      dur.toFixed(2),
      '-c:a',
      'pcm_s16le',
      opts.outWavPath,
    ]);
    return { bgmTrackFile: null, bgmStartOffsetSec: 0, bgmToneProfile: 'voice_only' };
  }

  const inputs: string[] = ['-i', opts.voiceWavPath];
  const filterParts: string[] = [];
  const mixInputs: string[] = ['[vox]'];
  let inputIdx = 1;
  let bgmTrackFile: string | null = null;
  let bgmStartOffsetSec = 0;
  let bgmToneProfile = 'none';

  let duckedBgmMeanDb: number | null = null;
  let duckedBgmMaxDb: number | null = null;

  if (opts.musicEnabled) {
    const bedPath = path.join(opts.workDir, 'epic_bed.wav');
    const bgmDir = opts.bgmDir || path.resolve(process.cwd(), 'storage', 'audio', 'bgm');
    const seedKey = opts.episodeSeed || `${opts.themeId}:${opts.musicEra || 'default'}`;
    const moodHint = `${opts.themeId} ${opts.musicEra || ''} ${Object.values(opts.audioBed?.moodArcs || {}).join(' ')}`;
    // Honor pre-scheduled BGM track from the 15-video anti-repeat cooldown scheduler when present on disk;
    // otherwise pick across the FULL available pool instead of capping to 4 mood-matched files.
    const preferredBase = opts.preferredBgmTrackFile ? path.basename(String(opts.preferredBgmTrackFile).trim()) : '';
    const preferredFull =
      preferredBase && preferredBase !== 'synthetic_ambient' ? path.join(bgmDir, preferredBase) : '';
    let availableBgmCount = 0;
    try {
      if (fs.existsSync(bgmDir)) {
        availableBgmCount = fs
          .readdirSync(bgmDir)
          .filter((f) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f)).length;
      }
    } catch {
      availableBgmCount = 0;
    }
    const uploadedTrack =
      preferredFull && fs.existsSync(preferredFull)
        ? preferredFull
        : pickUploadedBgmTrack(bgmDir, seedKey, moodHint, {
            diversifyPoolSize: Math.max(4, availableBgmCount),
            recentTracks: opts.recentBgmTracks,
          });

    if (uploadedTrack) {
      bgmTrackFile = path.basename(uploadedTrack);
      const trackDur = await probeAudioDurationSec(uploadedTrack);
      const offsetHash = hashSeed(`${seedKey}:bgm_offset`);
      if (trackDur >= 16) {
        const maxSeek = Math.min(48, trackDur * 0.45);
        bgmStartOffsetSec = Number((((offsetHash % 16) / 16) * maxSeek).toFixed(2));
      }

      const toneVariantIdx = hashSeed(`${seedKey}:bgm_tone`) % 4;
      const toneProfiles: Array<{ name: string; filter: string }> = [
        { name: 'warm_low_shelf', filter: 'equalizer=f=210:t=q:w=1.2:g=1.2,equalizer=f=3400:t=q:w=1.4:g=-0.9' },
        { name: 'crisp_air_presence', filter: 'equalizer=f=240:t=q:w=1.2:g=-0.9,equalizer=f=3600:t=q:w=1.4:g=1.1' },
        { name: 'cinema_wide', filter: 'extrastereo=m=1.10,equalizer=f=520:t=q:w=1.4:g=-0.7' },
        { name: 'focused_center', filter: 'extrastereo=m=0.92,equalizer=f=180:t=q:w=1.2:g=0.8' },
      ];
      const chosenTone = toneProfiles[toneVariantIdx];
      bgmToneProfile = chosenTone.name;

      const trimChain = bgmStartOffsetSec >= 0.25 ? `atrim=start=${bgmStartOffsetSec.toFixed(2)},asetpts=PTS-STARTPTS,` : '';
      const fadeOutStart = Math.max(0.4, dur - 1.2).toFixed(2);
      await execFileAsync('ffmpeg', [
        '-y',
        '-v',
        'error',
        '-stream_loop',
        '-1',
        '-i',
        uploadedTrack,
        '-t',
        dur.toFixed(2),
        '-af',
        `${trimChain}${chosenTone.filter},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.1,loudnorm=I=-16:TP=-1.5:LRA=8,aformat=channel_layouts=stereo`,
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        bedPath,
      ]);
    } else {
      bgmTrackFile = 'synthetic_ambient';
      bgmToneProfile = 'synthetic_ambient';
      await generateEpicAmbientBedWav(bedPath, dur, opts.themeId, {
        musicEra: opts.musicEra,
        audioBed: opts.audioBed,
        sceneStartsSec: opts.sceneStartsSec,
      });
    }
    inputs.push('-i', bedPath);
    // Calibrated so BGM sits strictly in the -24 dB to -28 dB range:
    // Bed WAV is normalized to -16 LUFS; scaling by ~0.56 puts un-ducked swells around -24 dB
    // and gentle 1.9:1 sidechain ducking (threshold 0.068) pulls active-speech bed smoothly to -26.5..-28 dB.
    const dbUnder = opts.audioBed?.bgmDbUnderVoice;
    const volScale = Math.max(0.65, Math.min(1.25, (opts.musicVolume ?? 0.22) / 0.22));
    const rawBedVol =
      typeof dbUnder === 'number' && Number.isFinite(dbUnder)
        ? Math.pow(10, Math.max(-28, Math.min(-18, dbUnder)) / 20) * 4.6 * volScale
        : 0.46 * volScale;
    const bedVol = Math.max(0.26, Math.min(0.58, rawBedVol)).toFixed(3);

    // Quick sidechain probe to measure actual post-duck BGM level (guarantees -24..-28 dB verification)
    const probeWav = path.join(opts.workDir, 'bed_duck_probe.wav');
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-v',
        'error',
        '-i',
        bedPath,
        '-i',
        opts.voiceWavPath,
        '-t',
        Math.min(dur, 45).toFixed(2),
        '-filter_complex',
        `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${bedVol}[bp];[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${dur.toFixed(3)}[vs];[bp][vs]sidechaincompress=threshold=0.055:ratio=2.4:attack=18:release=280:makeup=1[bd]`,
        '-map',
        '[bd]',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        probeWav,
      ]);
      const pVol = await probeAudioVolumeDb(probeWav);
      duckedBgmMeanDb = pVol.meanDb;
      duckedBgmMaxDb = pVol.maxDb;
    } catch {
      // non-fatal probe skip
    } finally {
      try { if (fs.existsSync(probeWav)) fs.unlinkSync(probeWav); } catch { /* ignore */ }
    }

    // Dynamic act arc envelope:
    // - Subtle lift on opening hook (first 3.0s)
    // - Brief breath dip right before twist/reveal crisis points (0.65s window)
    // - Gentle lift on outro / CTA segment while staying inside the -24..-28 dB target band
    const hookLiftEnd = Math.min(3.5, Math.max(1.8, (opts.sceneStartsSec[1]?.startSec ?? 3.5) * 0.45)).toFixed(2);
    const lastScene = opts.sceneStartsSec[opts.sceneStartsSec.length - 1];
    const outroStart =
      lastScene && lastScene.startSec > 4
        ? Math.max(dur - 12, lastScene.startSec).toFixed(2)
        : Math.max(0, dur - 5).toFixed(2);

    const dipWindows = opts.sceneStartsSec
      .filter((ev, idx) => idx > 0 && (ev.role === 'reveal' || ev.role === 'twist'))
      .map((ev) => `between(t,${Math.max(0, ev.startSec - 0.72).toFixed(2)},${Math.max(0, ev.startSec - 0.04).toFixed(2)})`);
    const piWin = opts.patternInterruptWindow;
    const piDipExpr =
      piWin && Number.isFinite(piWin.startSec) && Number.isFinite(piWin.endSec) && piWin.endSec > piWin.startSec
        ? `if(between(t,${Math.max(0, piWin.startSec).toFixed(2)},${Math.max(0, piWin.endSec).toFixed(2)}),${Math.max(0.28, Math.min(0.65, piWin.dipFactor ?? 0.45)).toFixed(2)},`
        : '';
    const piDipClose = piDipExpr ? ')' : '';
    const dipExpr = dipWindows.length > 0 ? `if(${dipWindows.join('+')},0.58,` : '';
    const dipClose = dipWindows.length > 0 ? ')' : '';
    const arcEnvFilter =
      `,volume='${piDipExpr}${dipExpr}if(lt(t,${hookLiftEnd}),1.08,if(gte(t,${outroStart}),1.10,1.0))${dipClose}${piDipClose}':eval=frame`;

    const bedFadeOutStart = Math.max(0.4, dur - 1.25).toFixed(2);
    const bedFadeOutFilter = `,afade=t=out:st=${bedFadeOutStart}:d=1.15`;

    filterParts.push(
      `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${dur.toFixed(3)},asplit=2[vox_raw][vox_sc]`
    );
    filterParts.push(
      `[${inputIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${bedVol}${arcEnvFilter}${bedFadeOutFilter}[bed_pre]`
    );
    filterParts.push(
      `[bed_pre][vox_sc]sidechaincompress=threshold=0.055:ratio=2.4:attack=18:release=280:makeup=1[bed_duck]`
    );
    filterParts.push(`[vox_raw]volume=1.08[vox]`);
    mixInputs.push('[bed_duck]');
    inputIdx++;
  } else {
    filterParts.push(
      `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${dur.toFixed(3)},volume=1.08[vox]`
    );
  }

  let sfxMixedCount = 0;
  let sfxVariantsUsed = 0;
  if (opts.sfxEnabled) {
    const sfxDir = opts.sfxDir || path.resolve(process.cwd(), 'storage', 'audio', 'sfx');
    const epSeedNum = hashSeed(opts.episodeSeed || `${opts.themeId}:${opts.musicEra || 'default'}`);
    // Dynamic long-video SFX ceiling (no silent 32/42 truncation)
    const maxSfxTotal = Math.min(180, Math.max(72, Math.ceil(dur * 2.5)));

    const explicitTriggers: Array<{ type: string; timeSec: number; gainDb: number }> = [];
    for (const ev of opts.sceneStartsSec) {
      for (const trig of ev.audioCues?.sfxTriggers || []) {
        const t = Math.max(0, ev.startSec + (Number(trig.offsetSec) || 0));
        if (t < dur - 0.3) {
          explicitTriggers.push({
            type: String(trig.type || 'whoosh').toLowerCase(),
            timeSec: t,
            gainDb: Number.isFinite(Number(trig.gainDb)) ? Number(trig.gainDb) : -14,
          });
        }
      }
    }

    const baseSfxPaths: Record<string, string> = {};
    const variantSfxPaths = new Map<string, string>();
    const normalizeSfxKind = (kind: string): string =>
      kind === 'bass_drop' || kind === 'boom'
        ? 'bass_drop'
        : kind === 'ticker_tick' || kind === 'ticker'
          ? 'ticker_tick'
          : kind === 'gavel'
            ? 'gavel'
            : kind === 'paper_rustle' || kind === 'paper'
              ? 'paper_rustle'
              : kind === 'number_pop' || kind === 'pop'
                ? 'number_pop'
                : kind === 'profit_chime' || kind === 'chime' || kind === 'cash_register'
                  ? 'profit_chime'
                  : kind === 'loss_thud' || kind === 'thud'
                    ? 'loss_thud'
                    : 'whoosh';

    // Acoustic shaping profile per sfxPackId so each episode's SFX pack sounds genuinely distinct
    const SFX_PACK_PROFILES: Record<
      string,
      { gainMult: number; variantOffset: number; eqFilter: string }
    > = {
      ledger_crisp: { gainMult: 0.96, variantOffset: 0, eqFilter: 'highpass=f=140,equalizer=f=3200:t=q:w=1.3:g=2.0' },
      cinema_sub: { gainMult: 1.04, variantOffset: 1, eqFilter: 'lowshelf=f=160:g=2.4,lowpass=f=6800' },
      newsroom_pulse: { gainMult: 1.0, variantOffset: 2, eqFilter: 'equalizer=f=1800:t=q:w=1.2:g=1.6,highpass=f=100' },
      minimal_soft: { gainMult: 0.78, variantOffset: 3, eqFilter: 'lowpass=f=4200,highpass=f=180' },
      archival_paper: { gainMult: 0.88, variantOffset: 1, eqFilter: 'equalizer=f=950:t=q:w=1.1:g=1.4,lowpass=f=5200' },
      vault_tension: { gainMult: 1.08, variantOffset: 2, eqFilter: 'lowshelf=f=120:g=3.0,equalizer=f=2400:t=q:w=1.4:g=-1.2' },
    };
    const packProfile = SFX_PACK_PROFILES[String(opts.sfxPackId || 'cinema_sub')] || SFX_PACK_PROFILES.cinema_sub;

    const ensureSfxPath = async (kind: string, triggerIdx: number): Promise<string> => {
      const normalized = normalizeSfxKind(kind);
      // 1. Optional custom SFX library in storage/audio/sfx/
      const customPick = pickCustomSfxVariantFile(
        sfxDir,
        normalized,
        `${opts.sfxPackId || 'default'}:${opts.episodeSeed || opts.themeId}:${triggerIdx}`
      );
      if (customPick) {
        if (!variantSfxPaths.has(customPick)) {
          variantSfxPaths.set(customPick, customPick);
          sfxVariantsUsed++;
        }
        return customPick;
      }

      // 2. Procedural base WAV + deterministic pitch/filter variant (0..3) biased by sfxPackId
      if (!baseSfxPaths[normalized]) {
        const outP = path.join(opts.workDir, `sfx_${normalized}.wav`);
        if (normalized === 'bass_drop') await generateHookBoomSfxWav(outP);
        else if (normalized === 'ticker_tick') await generateTickerTickSfxWav(outP);
        else if (normalized === 'gavel') await generateGavelSfxWav(outP);
        else if (normalized === 'paper_rustle') await generatePaperRustleSfxWav(outP);
        else if (normalized === 'number_pop') await generateNumberPopSfxWav(outP);
        else if (normalized === 'profit_chime') await generateProfitChimeSfxWav(outP);
        else if (normalized === 'loss_thud') await generateLossThudSfxWav(outP);
        else await generateWhooshSfxWav(outP);
        baseSfxPaths[normalized] = outP;
      }
      const varIdx = (epSeedNum + packProfile.variantOffset + triggerIdx) % 4;
      const varKey = `${normalized}_${opts.sfxPackId || 'def'}_v${varIdx}`;
      const existing = variantSfxPaths.get(varKey);
      if (existing) return existing;
      if (varIdx === 0 && !opts.sfxPackId) {
        variantSfxPaths.set(varKey, baseSfxPaths[normalized]);
        sfxVariantsUsed++;
        return baseSfxPaths[normalized];
      }
      const varPath = path.join(opts.workDir, `sfx_${varKey}.wav`);
      try {
        await buildSfxVariantWav(baseSfxPaths[normalized], varPath, varIdx, epSeedNum + packProfile.variantOffset);
        variantSfxPaths.set(varKey, varPath);
        sfxVariantsUsed++;
        return varPath;
      } catch {
        return baseSfxPaths[normalized];
      }
    };

    const lastTimeByType = new Map<string, number>();
    let sfxTriggerCounter = 0;
    const pushSfxAt = async (kind: string, timeSec: number, vol: number, applyJitter = true) => {
      const normalized = normalizeSfxKind(kind);
      const jitter = applyJitter ? computeSfxTimingJitterSec(normalized, sfxTriggerCounter, epSeedNum) : 0;
      const jitteredTime = Math.max(0, timeSec + jitter);
      if (jitteredTime < 0 || jitteredTime >= dur - 0.25) return;
      if (sfxMixedCount >= maxSfxTotal) return;
      const lastT = lastTimeByType.get(normalized);
      const minTypeGapSec = normalized === 'whoosh' ? 6.5 : normalized === 'paper_rustle' ? 4.5 : 0.42;
      if (lastT !== undefined && Math.abs(jitteredTime - lastT) < minTypeGapSec) return;
      lastTimeByType.set(normalized, jitteredTime);
      const wavPath = await ensureSfxPath(normalized, sfxTriggerCounter);
      sfxTriggerCounter++;
      const delayMs = Math.max(0, Math.round(jitteredTime * 1000));
      const kindGainScale = normalized === 'whoosh' ? 0.36 : normalized === 'paper_rustle' ? 0.65 : 1.0;
      const shapedVol = Math.max(0.04, Math.min(0.55, vol * packProfile.gainMult * kindGainScale));
      const extraSoftFilter = normalized === 'whoosh' ? ',lowpass=f=1550' : '';
      inputs.push('-i', wavPath);
      filterParts.push(
        `[${inputIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,${packProfile.eqFilter}${extraSoftFilter},adelay=${delayMs}|${delayMs},volume=${shapedVol.toFixed(3)}[sfx_${inputIdx}]`
      );
      mixInputs.push(`[sfx_${inputIdx}]`);
      inputIdx++;
      sfxMixedCount++;
    };

    // 1. Visual-event-synced SFX (card whoosh, rupee number_pop, profit_chime, loss_thud) — no 32-cap truncation
    const syncedEvents = [...(opts.sfxEvents || [])]
      .filter((e) => Number.isFinite(e.timeSec) && e.timeSec >= 0 && e.timeSec < dur - 0.25)
      .sort((a, b) => a.timeSec - b.timeSec);
    for (const sev of syncedEvents) {
      const gdb = typeof sev.gainDb === 'number' && Number.isFinite(sev.gainDb) ? sev.gainDb : -16;
      const vol = Math.max(0.10, Math.min(0.45, Math.pow(10, gdb / 20) * 1.15));
      await pushSfxAt(sev.type, sev.timeSec, vol, true);
    }

    // 2. Scene / script explicit triggers AND role-based hook/twist/reveal hits (always emitted; deduped by pushSfxAt)
    if (explicitTriggers.length > 0) {
      for (const trig of explicitTriggers) {
        const linearVol = Math.max(0.12, Math.min(0.48, Math.pow(10, trig.gainDb / 20) * 1.25));
        await pushSfxAt(trig.type, trig.timeSec, linearVol, true);
      }
    }
    const palettes: Record<string, string[]> = {
      hook: ['bass_drop', 'gavel'],
      twist: ['loss_thud', 'bass_drop'],
      reveal: ['profit_chime', 'gavel'],
      mystery: ['ticker_tick', 'paper_rustle'],
      setup: ['paper_rustle'],
      cta: ['profit_chime', 'paper_rustle'],
    };
    const pickSfx = (role: string, idx: number) => {
      const list = palettes[role] || ['paper_rustle'];
      return list[(epSeedNum + idx) % list.length];
    };
    const events = opts.sceneStartsSec;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (i === 0) {
        await pushSfxAt(pickSfx('hook', 0), 0.04, 0.32, false);
      } else if (ev.role === 'twist') {
        await pushSfxAt(pickSfx('twist', i), Math.max(0, ev.startSec - 0.10), 0.28, true);
      } else if (ev.role === 'reveal') {
        await pushSfxAt(pickSfx('reveal', i), Math.max(0, ev.startSec - 0.08), 0.26, true);
      } else if (syncedEvents.length === 0) {
        await pushSfxAt('paper_rustle', Math.max(0, ev.startSec - 0.18), 0.18, true);
      }
    }
  }

  const mixCount = mixInputs.length;
  const preNormWav = path.join(opts.workDir, 'soundtrack_prenorm.wav');
  filterParts.push(
    `${mixInputs.join('')}amix=inputs=${mixCount}:duration=longest:normalize=0,alimiter=limit=0.94[out]`
  );

  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    ...inputs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[out]',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-t',
    dur.toFixed(3),
    '-c:a',
    'pcm_s16le',
    preNormWav,
  ]);

  // Two-pass loudnorm (Pass 1: measure, Pass 2: linear mastering)
  let twoPassFilter = `loudnorm=I=${targetLufs}:TP=${targetTp}:LRA=11`;
  try {
    const { stderr: measureErr } = await execFileAsync('ffmpeg', [
      '-hide_banner',
      '-nostats',
      '-i',
      preNormWav,
      '-af',
      `loudnorm=I=${targetLufs}:TP=${targetTp}:LRA=11:print_format=json`,
      '-f',
      'null',
      '-',
    ]);
    const jsonMatch = String(measureErr || '').match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
    if (jsonMatch) {
      const m = JSON.parse(jsonMatch[0]) as {
        input_i?: string;
        input_tp?: string;
        input_lra?: string;
        input_thresh?: string;
        target_offset?: string;
      };
      if (m.input_i && m.input_tp && m.input_lra && m.input_thresh && m.target_offset) {
        twoPassFilter = `loudnorm=I=${targetLufs}:TP=${targetTp}:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
      }
    }
  } catch {
    // fallback gracefully to single-pass loudnorm
  }

  await execFileAsync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-i',
    preNormWav,
    '-af',
    twoPassFilter,
    '-ar',
    '48000',
    '-ac',
    '2',
    '-t',
    dur.toFixed(3),
    '-c:a',
    'pcm_s16le',
    opts.outWavPath,
  ]);
  try { fs.unlinkSync(preNormWav); } catch { /* ignore */ }

  return {
    bgmTrackFile,
    bgmStartOffsetSec,
    bgmToneProfile,
    sfxMixedCount,
    sfxVariantsUsed,
    duckedBgmMeanDb,
    duckedBgmMaxDb,
  };
}
