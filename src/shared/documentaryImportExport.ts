import {
  MB_BRAND_DEFAULTS,
  buildMultiPlatformSeoPack,
  estimateScenesDurationSec,
  extractCharactersFromText,
  pickThemeForEpicAndMood,
  roundDurationBucket,
  sanitizeHighlightWords,
  type MBAssetBudgetPolicy,
  type MBAudioBedConfig,
  type MBCameraMotion,
  type MBComplianceConfig,
  type MBCropPreset,
  type MBDataGraphicOverlay,
  type MBEpic,
  type MBHookMode,
  type MBHookMood,
  type MBHookOption,
  type MBLowerThirdOverlay,
  type MBMoodThemeId,
  type MBPillar,
  type MBSceneAudioCues,
  type MBSceneBeat,
  type MBSceneOverlays,
  type MBSceneShotSpec,
  type MBScriptBlueprint,
  type MBSfxTrigger,
  type MBShotAssetType,
  type MBShotReusePolicy,
  type MBShotType,
  type MBSourceType,
  type MBTransition,
  type MBVoiceId,
} from './mbRahasyaTypes';
import { classifyEpicAndPillar, sanitizeImagePromptNoText } from './docClassification';
import { requiresAiImageGeneration } from './assetAllocationPlanner';

export type ImportFormat = 'json' | 'csv';
export type DetectedImportLayout =
  | 'json_single'
  | 'json_batch'
  | 'json_hooks'
  | 'csv_unified'
  | 'csv_scenes'
  | 'csv_hooks';

export interface ImportedHookItem {
  mood: MBHookMood;
  label: string;
  epic: MBEpic;
  spokenDevanagari: string;
  spokenHinglish: string;
  onScreenText: string;
  onScreenTextHinglish: string;
  highlightWords: string[];
  scriptTitle?: string;
}

export interface ParsedImportedScript {
  scriptKey: string;
  title: string;
  titleHinglish: string;
  summary: string;
  epic: MBEpic;
  pillar: MBPillar;
  language: 'hi' | 'hinglish';
  voiceProvider: MBVoiceId;
  aspectRatio: '16:9' | '9:16';
  wordCount: number;
  estimatedMinutes: number;
  sceneCount: number;
  hookCount: number;
  promptCount: number;
  hasThumbnailPrompt: boolean;
  blueprint: MBScriptBlueprint;
  issues: ImportValidationIssue[];
}

export type ImportValidationSeverity = 'error' | 'warning';

export interface ImportValidationIssue {
  severity: ImportValidationSeverity;
  code: string;
  message: string;
  storyIndex?: number;
  sceneIndex?: number;
}

export const DEMO_JSON_SCHEMA_VERSION = '2.0';
export const MAX_IMPORT_BATCH_STORIES = 500;

export interface DocumentaryImportPreview {
  detectedFormat: ImportFormat;
  detectedLayout: DetectedImportLayout;
  scripts: ParsedImportedScript[];
  standaloneHooks: ImportedHookItem[];
  totalWords: number;
  totalEstimatedMinutes: number;
  warnings: string[];
  issues: ImportValidationIssue[];
  errorCount: number;
  warningCount: number;
  duplicateTitlesInBatch: number;
}

export interface DocumentaryImportOptions {
  formatHint?: 'auto' | ImportFormat;
  fallbackTitle?: string;
  fallbackEpic?: MBEpic;
  fallbackPillar?: MBPillar;
  fallbackTheme?: MBMoodThemeId;
  fallbackVoice?: MBVoiceId;
  fallbackLanguage?: 'hi' | 'hinglish';
  fallbackAspectRatio?: '16:9' | '9:16';
}

const VALID_EPICS: MBEpic[] = ['empires', 'crises', 'india'];
const VALID_PILLARS: MBPillar[] = [
  'billionaire_stories',
  'corporate_empires',
  'wealth_and_power',
  'money_psychology',
  'middle_class_money',
  'startups_entrepreneurs',
  'scams_and_frauds',
  'market_crashes',
  'banking_and_currency',
  'generational_wealth',
  'corporate_wars',
  'rags_to_riches',
  'india_finance',
  'financial_history',
  'hidden_money_truths',
];
const VALID_MOODS: MBHookMood[] = ['emotional', 'enthusiastic', 'strange', 'question', 'twist', 'connection'];
const VALID_ROLES: MBSceneBeat['role'][] = ['hook', 'setup', 'mystery', 'twist', 'reveal', 'cta'];
const VALID_THEMES: MBMoodThemeId[] = [
  'wallstreet_obsidian',
  'bullion_amber',
  'crisis_crimson',
  'reserve_emerald',
  'dalal_indigo',
  'archive_slate',
];
const VALID_SHOT_TYPES: MBShotType[] = [
  'establishing_wide',
  'hero_portrait',
  'dramatic_closeup',
  'duo_confrontation',
  'action_midshot',
  'divine_reveal',
  'artifact_detail',
];
const VALID_MOTIONS: MBCameraMotion[] = [
  'zoom_in_punch',
  'slow_push',
  'pull_out_reveal',
  'pan_left',
  'pan_right',
  'drift_up',
];
const VALID_TRANSITIONS: MBTransition[] = ['fade', 'fadeblack', 'dissolve', 'wipeleft', 'smoothleft'];
const VALID_CROPS: MBCropPreset[] = [
  'full',
  'closeup_top',
  'closeup_center',
  'closeup_left',
  'closeup_right',
  'detail_zoom',
  'pan_frame_left',
  'pan_frame_right',
];
const VALID_SOURCE_TYPES: MBSourceType[] = [
  'public_filing',
  'historical_archive',
  'central_bank_record',
  'investigative_report',
];
const VALID_VOICES: MBVoiceId[] = [
  'edge_neural_madhur',
  'edge_neural_swara',
  'gemini_narration_charon',
  'gemini_narration_orus',
  'gemini_narration_fenrir',
  'gemini_narration_kore',
  'gemini_narration_aoede',
  'gemini_narration_lite',
  'maya2_tts',
  'google_tts',
  'mithi_v2_flash',
];

const DEVANAGARI_RE = /[\u0900-\u097F]/;

function countWords(text: string): number {
  const cleaned = String(text || '')
    .replace(/[।!?,.;:()[\]{}"'“”‘’—–-]+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function normKey(key: string): string {
  return key
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function normalizeObjectKeys(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    out[normKey(k)] = v;
  }
  return out;
}

function parseBooleanLoose(val: unknown, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (['true', '1', 'yes', 'y'].includes(s)) return true;
    if (['false', '0', 'no', 'n', ''].includes(s)) return false;
  }
  return fallback;
}

function pickNum(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const k of keys) {
    const val = obj[k];
    if (val === undefined || val === null || val === '') continue;
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function pickStr(obj: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return fallback;
}

function pickList(obj: Record<string, unknown>, keys: string[]): string[] {
  for (const k of keys) {
    const val = obj[k];
    if (Array.isArray(val)) {
      return val.map((x) => String(x || '').trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
      return val
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function pickPipeList(obj: Record<string, unknown>, keys: string[]): string[] {
  for (const k of keys) {
    const val = obj[k];
    if (Array.isArray(val)) {
      return val.map((x) => String(x || '').trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
      return val
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function normalizeEpic(raw: string, fallback: MBEpic = 'empires'): MBEpic {
  const v = raw.trim().toLowerCase();
  if ((VALID_EPICS as string[]).includes(v)) return v as MBEpic;
  if (v.includes('india') || v.includes('bharat') || v.includes('middle')) return 'india';
  if (v.includes('cris') || v.includes('scam') || v.includes('crash') || v.includes('fraud') || v.includes('bank')) {
    return 'crises';
  }
  return fallback;
}

function normalizePillar(raw: string, fallback: MBPillar = 'billionaire_stories'): MBPillar {
  const v = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((VALID_PILLARS as string[]).includes(v)) return v as MBPillar;
  if (v.includes('scam') || v.includes('fraud')) return 'scams_and_frauds';
  if (v.includes('crash') || v.includes('crisis')) return 'market_crashes';
  if (v.includes('psych')) return 'money_psychology';
  if (v.includes('middle')) return 'middle_class_money';
  if (v.includes('india')) return 'india_finance';
  if (v.includes('bank') || v.includes('currency') || v.includes('rbi') || v.includes('fed')) return 'banking_and_currency';
  if (v.includes('generat') || v.includes('family')) return 'generational_wealth';
  if (v.includes('startup') || v.includes('entrep')) return 'startups_entrepreneurs';
  if (v.includes('war') || v.includes('rival')) return 'corporate_wars';
  if (v.includes('empire') || v.includes('corp')) return 'corporate_empires';
  if (v.includes('history')) return 'financial_history';
  if (v.includes('rags')) return 'rags_to_riches';
  if (v.includes('truth')) return 'hidden_money_truths';
  if (v.includes('wealth') || v.includes('power')) return 'wealth_and_power';
  return fallback;
}

function normalizeMood(raw: string, fallback: MBHookMood = 'question'): MBHookMood {
  const v = raw.trim().toLowerCase();
  return (VALID_MOODS as string[]).includes(v) ? (v as MBHookMood) : fallback;
}

function normalizeTheme(raw: string, epic: MBEpic, mood: MBHookMood, fallback?: MBMoodThemeId): MBMoodThemeId {
  const v = raw.trim().toLowerCase();
  if ((VALID_THEMES as string[]).includes(v)) return v as MBMoodThemeId;
  return fallback || pickThemeForEpicAndMood(epic, mood);
}

function normalizeVoice(raw: string, fallback: MBVoiceId = 'edge_neural_madhur'): MBVoiceId {
  const v = raw.trim().toLowerCase();
  if ((VALID_VOICES as string[]).includes(v)) return v as MBVoiceId;
  return fallback;
}

function normalizeSourceType(raw: string): MBSourceType {
  const v = raw.trim().toLowerCase();
  if ((VALID_SOURCE_TYPES as string[]).includes(v)) return v as MBSourceType;
  if (v.includes('central') || v.includes('bank') || v.includes('rbi') || v.includes('fed')) return 'central_bank_record';
  if (v.includes('filing') || v.includes('sec') || v.includes('annual')) return 'public_filing';
  if (v.includes('investig') || v.includes('report')) return 'investigative_report';
  return 'historical_archive';
}

function formatTimestampRange(startSec: number, endSec: number): string {
  const fmt = (total: number) => {
    const s = Math.max(0, Math.round(total));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };
  return `${fmt(startSec)}–${fmt(endSec)}`;
}

function makeShortCaption(text: string, maxWords = 8): string {
  return String(text || '')
    .replace(/[।!?—–,:;]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxWords)
    .join(' ');
}

const DANGLING_HEADLINE_END_RE = /^(को|का|की|के|में|से|पर|और|या|ने|भी|था|थी|थे|है|हैं|to|of|in|on|at|for|and|or|the|a|an|with)$/i;

function trimCleanHeadline(text: string, maxWords = 7): string {
  const words = makeShortCaption(text, maxWords).split(/\s+/).filter(Boolean);
  while (words.length > 3 && DANGLING_HEADLINE_END_RE.test(words[words.length - 1])) {
    words.pop();
  }
  return words.join(' ');
}

function extractAutoHighlights(text: string): string[] {
  const nums = (text.match(/[\d,.$₹%]+/g) || []).filter((tok) => /\d/.test(tok));
  const words = text
    .replace(/[।!?—–,:;()[\]"'“”‘’]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5);
  return sanitizeHighlightWords([...nums.slice(0, 2), ...words.slice(0, 2)]).slice(0, 3);
}

const DEFAULT_FINANCIAL_DISCLAIMER_HI =
  'अस्वीकरण: यह डॉक्यूमेंट्री केवल शैक्षणिक और ऐतिहासिक जानकारी के उद्देश्य से बनाई गई है। यह कोई वित्तीय, निवेश, कर या कानूनी सलाह नहीं है। कृपया किसी भी वित्तीय निर्णय से पहले स्वयं शोध करें या पंजीकृत वित्तीय सलाहकार से परामर्श लें।';

const DEFAULT_FINANCIAL_DISCLAIMER_HINGLISH =
  'Disclaimer: Yeh documentary sirf educational aur historical jankari ke liye hai — yeh koi financial, investment, tax ya legal advice nahi hai. Koi bhi financial decision lene se pehle khud research karein ya certified advisor se salah lein.';

function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function buildChaptersFromScenes(scenes: Array<{ durationSec: number; label: string }>): string[] {
  let cursor = 0;
  return scenes.map((sc, idx) => {
    const startStr = formatMmSs(cursor);
    cursor += Math.max(1, Math.round(sc.durationSec || 15));
    const cleanLabel = String(sc.label || `Scene ${idx + 1}`).replace(/\s+/g, ' ').trim();
    return `${startStr} ${cleanLabel}`;
  });
}

function buildDefaultAudioBedForTheme(themeId: MBMoodThemeId): MBAudioBedConfig {
  const isDalal = themeId === 'dalal_indigo';
  return {
    targetLoudnessLufs: -14,
    truePeakMaxDbtp: -1.5,
    bgmDbUnderVoice: -18,
    moodArcs: isDalal
      ? {
          hook: 'retro_ticker_tension',
          setup: 'vintage_documentary_strings',
          mystery: 'investigative_bass_pulse',
          twist: 'urgent_percussion_riser',
          reveal: 'market_crash_orchestral_drop',
          cta: 'calm_editorial_resolve',
        }
      : {
          hook: 'dark_tense_pulse',
          setup: 'archival_documentary_bed',
          mystery: 'investigative_tension_strings',
          twist: 'escalating_percussion_sub',
          reveal: 'dramatic_orchestral_drop',
          cta: 'reflective_piano_resolve',
        },
  };
}

function parseAudioCuesRecord(raw: unknown): MBSceneAudioCues | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = normalizeObjectKeys(raw);
  const bgmMood = pickStr(r, ['bgmmood', 'bgm_mood', 'mood']) || undefined;
  const rawTriggers = r.sfxtriggers ?? r.sfx_triggers ?? r.sfx;
  const sfxTriggers: MBSfxTrigger[] = Array.isArray(rawTriggers)
    ? rawTriggers
        .map((x): MBSfxTrigger | null => {
          if (typeof x === 'string') {
            const name = x.trim();
            return name ? { type: name, offsetSec: 0 } : null;
          }
          if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
          const t = normalizeObjectKeys(x);
          const type = pickStr(t, ['type', 'kind', 'sfx'], 'whoosh');
          if (!type) return null;
          const offset = pickNum(t, ['offsetsec', 'offset_sec', 'offset']);
          const gain = pickNum(t, ['gaindb', 'gain_db', 'gain']);
          return {
            type,
            offsetSec: offset !== undefined ? Math.max(0, offset) : 0,
            ...(gain !== undefined ? { gainDb: Math.max(-36, Math.min(6, gain)) } : {}),
          };
        })
        .filter((item): item is MBSfxTrigger => item !== null)
    : [];
  const rawEmphasis = r.emphasiswords ?? r.emphasis_words ?? r.emphasis;
  const emphasisWords = Array.isArray(rawEmphasis)
    ? sanitizeHighlightWords(rawEmphasis.map((w) => String(w || '')))
    : typeof rawEmphasis === 'string' && rawEmphasis.trim()
      ? sanitizeHighlightWords(rawEmphasis.split(/[|;,]/))
      : undefined;
  if (!bgmMood && sfxTriggers.length === 0 && (!emphasisWords || emphasisWords.length === 0)) {
    return undefined;
  }
  return {
    ...(bgmMood ? { bgmMood } : {}),
    ...(sfxTriggers.length > 0 ? { sfxTriggers } : {}),
    ...(emphasisWords && emphasisWords.length > 0 ? { emphasisWords } : {}),
  };
}

function parseOverlaysRecord(raw: unknown): MBSceneOverlays | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = normalizeObjectKeys(raw);
  let lowerThirds: MBLowerThirdOverlay | undefined;
  const rawLt = r.lowerthirds ?? r.lower_thirds ?? r.lowerthird ?? r.lower_third;
  if (rawLt && typeof rawLt === 'object' && !Array.isArray(rawLt)) {
    const lt = normalizeObjectKeys(rawLt);
    const title = pickStr(lt, ['title', 'heading']);
    if (title) {
      const subtitle = pickStr(lt, ['subtitle', 'sub_title']);
      const sourceTag = pickStr(lt, ['sourcetag', 'source_tag', 'source']);
      const startSec = pickNum(lt, ['startsec', 'start_sec']);
      const durationSec = pickNum(lt, ['durationsec', 'duration_sec']);
      lowerThirds = {
        title,
        ...(subtitle ? { subtitle } : {}),
        ...(sourceTag ? { sourceTag } : {}),
        ...(startSec !== undefined ? { startSec: Math.max(0, startSec) } : {}),
        ...(durationSec !== undefined ? { durationSec: Math.max(1, durationSec) } : {}),
      };
    }
  }
  let dataGraphic: MBDataGraphicOverlay | undefined;
  const rawDg = r.datagraphic ?? r.data_graphic;
  if (rawDg && typeof rawDg === 'object' && !Array.isArray(rawDg)) {
    const dg = normalizeObjectKeys(rawDg);
    const rawType = pickStr(dg, ['type', 'chart_type'], 'bar_compare');
    const type: MBDataGraphicOverlay['type'] =
      rawType === 'line_chart' || rawType === 'bar_compare' || rawType === 'leverage_math' || rawType === 'timeline_callout'
        ? rawType
        : 'bar_compare';
    const title = pickStr(dg, ['title', 'heading']);
    const rawPoints = dg.datapoints ?? dg.data_points ?? dg.points;
    const dataPoints = Array.isArray(rawPoints)
      ? rawPoints
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object' && !Array.isArray(p)))
          .map((p) => {
            const pt = normalizeObjectKeys(p);
            return {
              label: pickStr(pt, ['label', 'name']),
              value: Number(pt.value),
            };
          })
          .filter((p) => p.label && Number.isFinite(p.value))
      : [];
    if (title && dataPoints.length > 0) {
      const unit = pickStr(dg, ['unit']);
      const highlightNote = pickStr(dg, ['highlightnote', 'highlight_note', 'note']);
      dataGraphic = {
        type,
        title,
        dataPoints,
        ...(unit ? { unit } : {}),
        ...(highlightNote ? { highlightNote } : {}),
      };
    }
  }
  if (!lowerThirds && !dataGraphic) return undefined;
  return {
    ...(lowerThirds ? { lowerThirds } : {}),
    ...(dataGraphic ? { dataGraphic } : {}),
  };
}

const VALID_BEAT_INTENTS = new Set<NonNullable<MBSceneBeat['beatIntent']>>([
  'SHOCK',
  'MATH',
  'COMPARE',
  'MISTAKE',
  'STORY',
  'CTA',
]);

function normalizeBeatIntent(raw: string): MBSceneBeat['beatIntent'] | undefined {
  const upper = raw.trim().toUpperCase();
  if (VALID_BEAT_INTENTS.has(upper as NonNullable<MBSceneBeat['beatIntent']>)) {
    return upper as NonNullable<MBSceneBeat['beatIntent']>;
  }
  return undefined;
}

function normalizeShotAssetType(raw: string): MBShotAssetType {
  const v = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (v === 'ledger_canvas' || v === 'ledger' || v === 'canvas' || v === 'math_sheet') return 'ledger_canvas';
  if (v === 'data_card' || v === 'data' || v === 'chart' || v === 'data_chart') return 'data_card';
  if (v === 'comparison_card' || v === 'comparison' || v === 'compare') return 'comparison_card';
  if (v === 'signature_anchor' || v === 'anchor' || v === 'callback' || v === 'hook_callback') return 'signature_anchor';
  return 'broll_ai';
}

function normalizeShotReusePolicy(raw: string, assetType: MBShotAssetType): MBShotReusePolicy {
  const v = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (
    v === 'once' ||
    v === 'cap_2_cross_act' ||
    v === 'cap_2_with_delta' ||
    v === 'cap_3_with_delta' ||
    v === 'once_callback'
  ) {
    return v;
  }
  if (assetType === 'ledger_canvas') return 'cap_3_with_delta';
  if (assetType === 'data_card' || assetType === 'comparison_card') return 'cap_2_with_delta';
  if (assetType === 'signature_anchor') return 'once_callback';
  return 'once';
}

function normalizeAssetBudgetPolicy(raw: unknown): MBAssetBudgetPolicy | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = normalizeObjectKeys(raw);
  const targetAvgBeatSec = pickNum(o, ['targetavgbeatsec', 'target_avg_beat_sec', 'avg_beat_sec']);
  const distinctAssetRatio = pickNum(o, ['distinctassetratio', 'distinct_asset_ratio']);
  const maxBrollReuse = pickNum(o, ['maxbrollreuse', 'max_broll_reuse']);
  const maxCanvasReuse = pickNum(o, ['maxcanvasreuse', 'max_canvas_reuse']);
  const minReuseGapRatio = pickNum(o, ['minreusegapratio', 'min_reuse_gap_ratio']);
  const signatureAnchorAssetKey = pickStr(o, ['signatureanchorassetkey', 'signature_anchor_asset_key']);

  if (
    targetAvgBeatSec === undefined &&
    distinctAssetRatio === undefined &&
    maxBrollReuse === undefined &&
    maxCanvasReuse === undefined &&
    minReuseGapRatio === undefined &&
    !signatureAnchorAssetKey
  ) {
    return undefined;
  }

  return {
    ...(targetAvgBeatSec !== undefined
      ? { targetAvgBeatSec: Math.max(3.0, Math.min(5.0, targetAvgBeatSec)) }
      : {}),
    ...(distinctAssetRatio !== undefined
      ? { distinctAssetRatio: Math.max(0.55, Math.min(0.65, distinctAssetRatio)) }
      : {}),
    ...(maxBrollReuse !== undefined ? { maxBrollReuse: Math.max(1, Math.min(2, Math.round(maxBrollReuse))) } : {}),
    ...(maxCanvasReuse !== undefined ? { maxCanvasReuse: Math.max(2, Math.min(3, Math.round(maxCanvasReuse))) } : {}),
    ...(minReuseGapRatio !== undefined
      ? { minReuseGapRatio: Math.max(0.08, Math.min(0.4, minReuseGapRatio)) }
      : {}),
    ...(signatureAnchorAssetKey ? { signatureAnchorAssetKey } : {}),
  };
}

function normalizeShotsArray(rawShots: unknown): MBSceneShotSpec[] | undefined {
  if (!Array.isArray(rawShots) || rawShots.length === 0) return undefined;
  const result: MBSceneShotSpec[] = [];
  rawShots.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const o = normalizeObjectKeys(entry);
    const assetType = normalizeShotAssetType(pickStr(o, ['assettype', 'asset_type', 'type'], 'broll_ai'));
    const slotDefault = idx < 26 ? String.fromCharCode(65 + idx) : `S${idx + 1}`;
    const slot = pickStr(o, ['slot', 'slot_id', 'beat_slot'], slotDefault).toUpperCase();
    const targetDurationSec = pickNum(o, ['targetdurationsec', 'target_duration_sec', 'duration_sec', 'duration', 'dur']);
    const imagePrompt = pickStr(o, ['imageprompt', 'image_prompt', 'prompt']);
    const imageAssetKey = pickStr(o, ['imageassetkey', 'image_asset_key', 'asset_key']);
    const imageAssetId = pickNum(o, ['imageassetid', 'image_asset_id', 'asset_id']);
    const assetRef = pickStr(o, ['assetref', 'asset_ref']);
    const reuseGroupId = pickStr(o, ['reusegroupid', 'reuse_group_id']);
    const onScreenDelta = pickStr(o, ['onscreendelta', 'on_screen_delta', 'delta']);
    const reusePolicy = normalizeShotReusePolicy(pickStr(o, ['reusepolicy', 'reuse_policy']), assetType);
    const subjectTag = pickStr(o, ['subjecttag', 'subject_tag', 'subject']);

    result.push({
      slot,
      assetType,
      ...(targetDurationSec !== undefined
        ? { targetDurationSec: Number(Math.max(2.0, Math.min(12.0, targetDurationSec)).toFixed(1)) }
        : {}),
      ...(imagePrompt ? { imagePrompt } : {}),
      ...(imageAssetKey ? { imageAssetKey } : {}),
      ...(imageAssetId !== undefined ? { imageAssetId } : {}),
      ...(assetRef ? { assetRef } : {}),
      ...(reuseGroupId ? { reuseGroupId } : {}),
      ...(onScreenDelta ? { onScreenDelta } : {}),
      reusePolicy,
      ...(subjectTag ? { subjectTag } : {}),
    });
  });

  return result.length > 0 ? result : undefined;
}

/** RFC-4180 CSV parser with UTF-8 BOM stripping and multiline quoted cell support */
export function parseCsvRecords(rawCsv: string): { headers: string[]; rows: Array<Record<string, string>> } {
  const text = rawCsv.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) matrix.push(row);

  if (matrix.length < 2) {
    return { headers: (matrix[0] || []).map(normKey).filter(Boolean), rows: [] };
  }

  const headers = matrix[0].map(normKey);
  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < matrix.length; r++) {
    const vals = matrix[r];
    if (!vals.some((v) => v.trim() !== '')) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      obj[h] = (vals[c] ?? '').trim();
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function escapeCsvCell(val: unknown): string {
  let s = String(val ?? '');
  // Guard against spreadsheet formula execution when opened in Excel/Sheets
  if (/^[=@\t\r]/.test(s) || /^[+-][a-zA-Z(]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeCsvRecords(headers: string[], rows: Array<Record<string, unknown>>): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCsvCell(r[h])).join(','));
  }
  // Include UTF-8 BOM so Devanagari Hindi renders cleanly in Microsoft Excel
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function normalizeSceneRecord(
  rawInput: Record<string, unknown>,
  idx: number,
  defaults: { epic: MBEpic; themeId: MBMoodThemeId; subjects: string[]; language: 'hi' | 'hinglish' }
): MBSceneBeat {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawInput)) {
    obj[normKey(k)] = v;
  }

  const narrationHi = pickStr(obj, [
    'narrationdevanagari',
    'narration_devanagari',
    'narration_hi',
    'hindi_narration',
    'narrationline',
    'narration_line',
    'narration',
    'script_hi',
    'spoken_hi',
    'text',
  ]);
  const narrationHg = pickStr(obj, [
    'narrationhinglish',
    'narration_hinglish',
    'narration_hg',
    'hinglish_narration',
    'script_hg',
    'spoken_hg',
  ]);

  const primaryNarration =
    defaults.language === 'hinglish'
      ? narrationHg || narrationHi
      : narrationHi || narrationHg;

  const captionHi =
    pickStr(obj, ['onscreencaption', 'on_screen_caption', 'caption_hi', 'caption', 'subtitle']) ||
    makeShortCaption(narrationHi || primaryNarration, 8);
  const captionHg =
    pickStr(obj, ['onscreencaptionhinglish', 'on_screen_caption_hinglish', 'caption_hg']) ||
    makeShortCaption(narrationHg || primaryNarration, 8);

  const highlights = pickList(obj, ['captionhighlightwords', 'caption_highlight_words', 'highlights', 'highlight_words']);
  const roleRaw = pickStr(obj, ['role', 'act_role', 'beat_role'], idx === 0 ? 'hook' : 'setup').toLowerCase();
  const role = (VALID_ROLES as string[]).includes(roleRaw) ? (roleRaw as MBSceneBeat['role']) : idx === 0 ? 'hook' : 'setup';

  const estSpeechSec = Math.max(8, Math.round(countWords(primaryNarration) / 2.25) + 1);
  const durationSec = estSpeechSec;

  const chars = pickList(obj, ['characters', 'subjects', 'domain_tags']);
  const effectiveChars = chars.length > 0 ? chars : defaults.subjects;
  const audioCues = parseAudioCuesRecord(obj.audiocues ?? obj.audio_cues);
  const overlays = parseOverlaysRecord(obj.overlays);
  const actId = pickStr(obj, ['actid', 'act_id', 'act']);
  const beatIntent = normalizeBeatIntent(pickStr(obj, ['beatintent', 'beat_intent', 'intent']));
  const shots = normalizeShotsArray(obj.shots ?? obj.visual_shots ?? obj.visualshots);

  const explicitPromptA = pickStr(obj, [
    'imageprompt',
    'image_prompt',
    'image_prompt_a',
    'imageprompta',
    'prompt_a',
    'image_a_prompt',
    'prompt_1',
    'visualcue',
    'visual_cue',
  ]);
  const explicitPromptB = pickStr(obj, [
    'secondaryimageprompt',
    'secondary_image_prompt',
    'image_prompt_b',
    'imagepromptb',
    'prompt_b',
    'image_b_prompt',
    'prompt_2',
  ]);
  const aiShotPrompts = (shots || [])
    .filter((s) => requiresAiImageGeneration(s) && Boolean(s.imagePrompt?.trim()))
    .map((s) => s.imagePrompt!.trim());
  const firstAssetKey = pickStr(obj, ['imageassetkey', 'image_asset_key', 'image_a']);
  const secondAssetKey = pickStr(obj, ['secondaryimageassetkey', 'secondary_image_asset_key', 'image_b']);

  return {
    sceneIndex: idx + 1,
    ...(actId ? { actId } : {}),
    ...(beatIntent ? { beatIntent } : {}),
    label: pickStr(obj, ['label', 'act_label', 'scene_label', 'heading'], `Scene ${idx + 1}`),
    role,
    hookShift: parseBooleanLoose(obj.hookshift ?? obj.hook_shift, role === 'twist' || idx === 1),
    durationSec,
    narrationLine: primaryNarration,
    narrationDevanagari: narrationHi || primaryNarration,
    narrationHinglish: narrationHg || undefined,
    onScreenCaption: defaults.language === 'hinglish' ? captionHg || captionHi : captionHi || captionHg,
    onScreenCaptionHinglish: captionHg || undefined,
    captionHighlightWords:
      highlights.length > 0
        ? sanitizeHighlightWords(highlights).slice(0, 3)
        : extractAutoHighlights(primaryNarration),
    visualCue: pickStr(obj, ['visualcue', 'visual_cue', 'broll', 'visual'], `Editorial documentary visual for scene ${idx + 1}`),
    characters: effectiveChars.length > 0 ? effectiveChars : ['wall_street'],
    shotType: VALID_SHOT_TYPES[idx % VALID_SHOT_TYPES.length],
    cameraMotion: VALID_MOTIONS[idx % VALID_MOTIONS.length],
    transition: 'fade',
    moodTheme: defaults.themeId,
    cropPreset: VALID_CROPS[idx % VALID_CROPS.length],
    imageAssetKey: firstAssetKey,
    secondaryImageAssetKey: secondAssetKey || undefined,
    secondaryCropPreset: undefined,
    imagePrompt: explicitPromptA || aiShotPrompts[0] || '',
    secondaryImagePrompt: explicitPromptB || aiShotPrompts[1] || undefined,
    ...(shots ? { shots } : {}),
    ...(audioCues ? { audioCues } : {}),
    ...(overlays ? { overlays } : {}),
  };
}

function normalizeHookRecord(rawInput: Record<string, unknown>, idx: number, epicFallback: MBEpic = 'empires'): ImportedHookItem {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawInput)) {
    obj[normKey(k)] = v;
  }
  const mood = normalizeMood(pickStr(obj, ['mood', 'hook_mood', 'angle']), 'question');
  const spokenHi = pickStr(obj, ['spokendevanagari', 'spoken_devanagari', 'spoken_hi', 'spokenline', 'spoken_line', 'narration_hi', 'text', 'hook_text']);
  const spokenHg = pickStr(obj, ['spokenhinglish', 'spoken_hinglish', 'spoken_hg', 'narration_hg', 'text_hinglish', 'texthinglish']);
  const onScreenHi = pickStr(obj, ['onscreentext', 'on_screen_text', 'caption_hi', 'on_screen_caption']) || makeShortCaption(spokenHi || spokenHg, 7);
  const onScreenHg = pickStr(obj, ['onscreentexthinglish', 'on_screen_text_hinglish', 'caption_hg']) || makeShortCaption(spokenHg || spokenHi, 7);
  const highlights = pickList(obj, ['highlightwords', 'highlight_words', 'highlights']);

  return {
    mood,
    label: pickStr(obj, ['label', 'hook_label', 'title'], `Hook ${idx + 1}`),
    epic: normalizeEpic(pickStr(obj, ['epic', 'series']), epicFallback),
    spokenDevanagari: spokenHi || spokenHg,
    spokenHinglish: spokenHg || spokenHi,
    onScreenText: onScreenHi,
    onScreenTextHinglish: onScreenHg,
    highlightWords: highlights.length > 0 ? highlights.slice(0, 3) : extractAutoHighlights(spokenHi || spokenHg),
    scriptTitle: pickStr(obj, ['script_title', 'story_title']) || undefined,
  };
}

function finalizeBlueprint(
  metaRaw: Record<string, unknown>,
  rawScenes: Record<string, unknown>[],
  rawHooks: Record<string, unknown>[],
  opts: DocumentaryImportOptions,
  idx: number,
  warnings: string[]
): ParsedImportedScript {
  const meta = normalizeObjectKeys(metaRaw);
  const storyIssues: ImportValidationIssue[] = [];

  const explicitTitle = pickStr(meta, ['title', 'title_hi', 'titledevanagari']);
  const fallbackTitle = (opts.fallbackTitle || '').trim();
  const titleHi = explicitTitle || fallbackTitle || `Imported Financial Documentary ${idx + 1}`;
  if (!explicitTitle && !fallbackTitle) {
    storyIssues.push({
      severity: 'error',
      code: 'missing_title',
      message: `Story #${idx + 1} is missing a required "title" field.`,
      storyIndex: idx,
    });
  }
  const titleHg = pickStr(meta, ['titlehinglish', 'title_hinglish', 'title_hg'], titleHi);
  const summary = pickStr(meta, ['summary', 'description', 'overview'], `${titleHi} — imported financial documentary script.`);
  const rawEpic = normalizeEpic(pickStr(meta, ['epic', 'series']), opts.fallbackEpic || 'empires');
  const rawPillar = normalizePillar(pickStr(meta, ['pillar', 'category']), opts.fallbackPillar || 'hidden_money_truths');
  const hookMood = normalizeMood(pickStr(meta, ['hookmood', 'hook_mood']), 'question');
  const rawThemeId = normalizeTheme(pickStr(meta, ['themeid', 'theme_id', 'theme']), rawEpic, hookMood, opts.fallbackTheme);
  const voiceProvider = normalizeVoice(pickStr(meta, ['voiceprovider', 'voice_provider', 'voice']), opts.fallbackVoice || 'edge_neural_madhur');
  const aspectRatioRaw = pickStr(meta, ['aspectratio', 'aspect_ratio', 'format']);
  const aspectRatio: '16:9' | '9:16' = aspectRatioRaw === '9:16' ? '9:16' : opts.fallbackAspectRatio || '16:9';
  const langRaw = pickStr(meta, ['language', 'lang']).toLowerCase();

  const validRawScenes = rawScenes.filter((s, si) => {
    if (!s || typeof s !== 'object' || Array.isArray(s)) {
      storyIssues.push({
        severity: 'error',
        code: 'invalid_scene_object',
        message: `"${titleHi}" Scene #${si + 1} must be a JSON object.`,
        storyIndex: idx,
        sceneIndex: si,
      });
      return false;
    }
    return Object.values(s).some((v) => String(v ?? '').trim() !== '');
  });

  const rawTextSample = validRawScenes
    .slice(0, 3)
    .map((s) => `${s.narrationDevanagari || s.narration_hi || s.narration || ''}`)
    .join(' ');
  const detectedDevanagari = DEVANAGARI_RE.test(titleHi) || DEVANAGARI_RE.test(rawTextSample);
  const language: 'hi' | 'hinglish' =
    langRaw === 'hinglish' || langRaw === 'hg'
      ? 'hinglish'
      : langRaw === 'hi' || langRaw === 'hindi'
        ? 'hi'
        : opts.fallbackLanguage || (detectedDevanagari ? 'hi' : 'hinglish');

  const sourceType = normalizeSourceType(pickStr(meta, ['sourcetype', 'source_type']));
  const explicitSourceRef = pickStr(meta, ['sourceref', 'source_ref', 'source']);
  const sourceRef = explicitSourceRef || 'Imported Research Archive';
  if (!explicitSourceRef) {
    storyIssues.push({
      severity: 'warning',
      code: 'missing_source_ref',
      message: `"${titleHi}": missing "sourceRef" citation — defaulted to "Imported Research Archive".`,
      storyIndex: idx,
    });
  }
  const yearTag = pickStr(meta, ['yeartag', 'year_tag', 'year'], '');
  const metaSubjects = Array.from(
    new Set([
      ...pickList(meta, ['characters', 'subjects', 'domain_tags']),
      ...extractCharactersFromText(`${titleHi} ${titleHg} ${summary}`),
    ])
  );
  const preliminarySubjects = metaSubjects.length > 0 ? metaSubjects : ['wall_street'];

  const validRawHooks = rawHooks.filter((h, hi) => {
    if (!h || typeof h !== 'object' || Array.isArray(h)) {
      storyIssues.push({
        severity: 'warning',
        code: 'invalid_hook_object',
        message: `"${titleHi}" Hook #${hi + 1} is not an object and was skipped.`,
        storyIndex: idx,
      });
      return false;
    }
    return true;
  });
  const hooksNormalized = validRawHooks
    .map((h, hi) => normalizeHookRecord(h, hi, rawEpic))
    .filter((h) => Boolean((h.spokenDevanagari || '').trim() || (h.spokenHinglish || '').trim()));
  if (validRawHooks.length > 0 && hooksNormalized.length < validRawHooks.length) {
    storyIssues.push({
      severity: 'warning',
      code: 'empty_hook_skipped',
      message: `"${titleHi}": skipped ${validRawHooks.length - hooksNormalized.length} empty hook object(s).`,
      storyIndex: idx,
    });
  }

  const prelimScenes = validRawScenes.map((s, si) =>
    normalizeSceneRecord(s, si, {
      epic: rawEpic,
      themeId: rawThemeId,
      subjects: preliminarySubjects,
      language,
    })
  );

  // Validate per-scene narration, baked-text image prompt hygiene, and v2 shots[] anti-repeat contracts
  const seenCanvasReuseGroups = new Set<string>();
  prelimScenes.forEach((sc, si) => {
    if (!(sc.narrationDevanagari || sc.narrationLine || '').trim()) {
      storyIssues.push({
        severity: 'error',
        code: 'empty_scene_narration',
        message: `"${titleHi}" Scene ${si + 1} is missing narration text.`,
        storyIndex: idx,
        sceneIndex: si,
      });
    }
    if (sc.imagePrompt && /\b(crisp typography|bold typography|text overlay|headline reading)\b/i.test(sc.imagePrompt)) {
      sc.imagePrompt = sanitizeImagePromptNoText(sc.imagePrompt, [titleHi, titleHg]);
      storyIssues.push({
        severity: 'warning',
        code: 'sanitized_scene_prompt_text',
        message: `"${titleHi}" Scene ${si + 1} Shot A prompt contained typography cues and was sanitized.`,
        storyIndex: idx,
        sceneIndex: si,
      });
    }
    if (
      sc.secondaryImagePrompt &&
      /\b(crisp typography|bold typography|text overlay|headline reading)\b/i.test(sc.secondaryImagePrompt)
    ) {
      sc.secondaryImagePrompt = sanitizeImagePromptNoText(sc.secondaryImagePrompt, [titleHi, titleHg]);
      storyIssues.push({
        severity: 'warning',
        code: 'sanitized_scene_prompt_text',
        message: `"${titleHi}" Scene ${si + 1} Shot B prompt contained typography cues and was sanitized.`,
        storyIndex: idx,
        sceneIndex: si,
      });
    }
    if (sc.shots && sc.shots.length > 0) {
      for (const shot of sc.shots) {
        if (
          requiresAiImageGeneration(shot) &&
          shot.imagePrompt &&
          /\b(crisp typography|bold typography|text overlay|headline reading)\b/i.test(shot.imagePrompt)
        ) {
          shot.imagePrompt = sanitizeImagePromptNoText(shot.imagePrompt, [titleHi, titleHg]);
          storyIssues.push({
            severity: 'warning',
            code: 'sanitized_scene_prompt_text',
            message: `"${titleHi}" Scene ${si + 1} Shot ${shot.slot} prompt contained typography cues and was sanitized.`,
            storyIndex: idx,
            sceneIndex: si,
          });
        }
        if (shot.targetDurationSec !== undefined && shot.targetDurationSec > 8.5) {
          storyIssues.push({
            severity: 'warning',
            code: 'long_shot_hold',
            message: `"${titleHi}" Scene ${si + 1} Shot ${shot.slot} hold is ${shot.targetDurationSec}s (>8.5s); keep beats around 3.0–5.0s.`,
            storyIndex: idx,
            sceneIndex: si,
          });
        }
        if (
          shot.reuseGroupId &&
          (shot.assetType === 'ledger_canvas' || shot.assetType === 'data_card' || shot.assetType === 'comparison_card')
        ) {
          const groupKey = shot.reuseGroupId.trim().toLowerCase();
          if (seenCanvasReuseGroups.has(groupKey) && !(shot.onScreenDelta || '').trim()) {
            storyIssues.push({
              severity: 'warning',
              code: 'missing_canvas_reuse_delta',
              message: `"${titleHi}" Scene ${si + 1} Shot ${shot.slot} reuses canvas "${shot.reuseGroupId}" without onScreenDelta.`,
              storyIndex: idx,
              sceneIndex: si,
            });
          }
          seenCanvasReuseGroups.add(groupKey);
        }
      }
    }
  });

  // Merge every scene character into story.characters so validateMbStory never flags missing_story_character
  const mergedSubjectSet = new Set<string>(metaSubjects);
  for (const sc of prelimScenes) {
    for (const ch of sc.characters || []) {
      const clean = String(ch || '').trim();
      if (clean) mergedSubjectSet.add(clean);
    }
  }
  const effectiveSubjects = mergedSubjectSet.size > 0 ? Array.from(mergedSubjectSet) : preliminarySubjects;

  const classified = classifyEpicAndPillar({
    title: titleHi,
    summary,
    scenes: prelimScenes,
    currentEpic: rawEpic,
    currentPillar: rawPillar,
  });
  const epic = classified.epic;
  const pillar = classified.pillar;
  const themeId =
    rawEpic === 'crises' && epic !== 'crises' && rawThemeId === 'crisis_crimson'
      ? pickThemeForEpicAndMood(epic, hookMood)
      : rawThemeId;

  const hooks: MBHookOption[] =
    hooksNormalized.length > 0
      ? hooksNormalized.map((h, i) => ({
          index: i,
          mood: h.mood,
          label: h.label,
          spokenLine: language === 'hinglish' ? h.spokenHinglish || h.spokenDevanagari : h.spokenDevanagari || h.spokenHinglish,
          spokenDevanagari: h.spokenDevanagari,
          spokenHinglish: h.spokenHinglish,
          onScreenText: language === 'hinglish' ? h.onScreenTextHinglish || h.onScreenText : h.onScreenText,
          onScreenTextHinglish: h.onScreenTextHinglish,
          highlightWords: h.highlightWords,
        }))
      : [
          {
            index: 0,
            mood: hookMood,
            label: 'Opening Hook',
            spokenLine: titleHi,
            spokenDevanagari: titleHi,
            spokenHinglish: titleHg,
            onScreenText: trimCleanHeadline(titleHi, 7),
            onScreenTextHinglish: trimCleanHeadline(titleHg, 7),
            highlightWords: extractAutoHighlights(titleHi),
          },
        ];

  const scenes: MBSceneBeat[] = prelimScenes.map((sc, idx) => ({
    ...sc,
    sceneIndex: idx + 1,
    moodTheme: sc.moodTheme === rawThemeId ? themeId : sc.moodTheme,
  }));

  if (scenes.length === 0) {
    const msg = `"${titleHi}": no narration scenes were found.`;
    warnings.push(msg);
    storyIssues.push({
      severity: 'error',
      code: 'empty_scenes',
      message: msg,
      storyIndex: idx,
    });
  }

  const wordCount = scenes.reduce(
    (sum, s) => sum + countWords(language === 'hinglish' ? s.narrationHinglish || s.narrationLine : s.narrationDevanagari || s.narrationLine),
    0
  );
  const estSecFromSpeech = estimateScenesDurationSec(scenes);
  const explicitTargetMin = Number(pickStr(meta, ['targetminutes', 'target_minutes']));
  const estMinutes = Math.max(0.2, Math.round((estSecFromSpeech / 60) * 10) / 10);
  const targetMinutes =
    Number.isFinite(explicitTargetMin) && explicitTargetMin >= 1
      ? Math.round(explicitTargetMin)
      : Math.max(1, Math.round(estMinutes));

  if (estMinutes < 6.5 && scenes.length > 0) {
    const msg = `"${titleHi}": currently ~${estMinutes} min (${wordCount} words). For a 7–12 min video, target ~950–1,650 spoken words across 18–36 scenes.`;
    warnings.push(msg);
    storyIssues.push({
      severity: 'warning',
      code: 'short_duration',
      message: msg,
      storyIndex: idx,
    });
  }

  const conceptHi = pickStr(meta, ['conceptbreakdownhi', 'concept_breakdown_hi', 'concept_hi']);
  const conceptHg = pickStr(meta, ['conceptbreakdownhinglish', 'concept_breakdown_hinglish', 'concept_hg']);
  const realFacts = pickPipeList(meta, ['realfacts', 'real_facts', 'facts']);
  const hashtags = pickList(meta, ['hashtags']);
  const youtubeTags = pickList(meta, ['youtubetags', 'youtube_tags', 'tags']);
  const ctaHi = pickStr(
    meta,
    ['ctaloopline', 'cta_loopline', 'cta_hi', 'cta'],
    'ऐसे ही तथ्यात्मक आर्थिक और बिज़नेस डॉक्यूमेंट्री के लिए Finance ki files को सब्सक्राइब करें।'
  );
  const ctaHg = pickStr(
    meta,
    ['ctalooplinehinglish', 'cta_loopline_hinglish', 'cta_hg'],
    'Aise hi factual financial aur business documentaries ke liye Finance ki files ko subscribe karein.'
  );

  const thumbMeta: Record<string, unknown> =
    meta.thumbnailconcept && typeof meta.thumbnailconcept === 'object' && !Array.isArray(meta.thumbnailconcept)
      ? normalizeObjectKeys(meta.thumbnailconcept)
      : meta.thumbnail_concept && typeof meta.thumbnail_concept === 'object' && !Array.isArray(meta.thumbnail_concept)
        ? normalizeObjectKeys(meta.thumbnail_concept)
        : meta;
  const thumbHeadHi = pickStr(
    thumbMeta,
    ['headlinehi', 'headline_hi', 'thumbnail_headline_hi', 'thumb_hi'],
    trimCleanHeadline(titleHi, 7)
  );
  const thumbHeadHg = pickStr(
    thumbMeta,
    ['headlinehinglish', 'headline_hinglish', 'thumbnail_headline_hg', 'thumb_hg'],
    trimCleanHeadline(titleHg, 7)
  );
  const titlesToStrip = [titleHi, titleHg, thumbHeadHi, thumbHeadHg].filter(Boolean);
  const rawThumbVisual = pickStr(
    thumbMeta,
    ['visualscene', 'visual_scene', 'thumbnail_visual', 'thumb_visual'],
    'Editorial archival documentary background photograph with moody dramatic lighting, dark negative space on left'
  );
  const thumbVisual =
    sanitizeImagePromptNoText(rawThumbVisual, titlesToStrip) ||
    'Editorial archival documentary background photograph with moody dramatic lighting, dark negative space on left';
  const rawThumbPrompt = pickStr(
    thumbMeta,
    [
      'imageprompt',
      'image_prompt',
      'thumbnailprompt',
      'thumbnail_prompt',
      'thumb_prompt',
      'thumbprompt',
      'prompt',
    ],
    ''
  ) || pickStr(
    meta,
    ['thumbnailprompt', 'thumbnail_prompt', 'thumb_prompt', 'thumbprompt'],
    ''
  );
  const cleanedThumbPrompt = sanitizeImagePromptNoText(rawThumbPrompt, titlesToStrip);
  const thumbPrompt = cleanedThumbPrompt
    ? /zero text|no text/i.test(cleanedThumbPrompt)
      ? cleanedThumbPrompt
      : `${cleanedThumbPrompt}, strictly zero text, no words, no letters, no logos.`
    : '';
  const rawThumbColor = pickStr(
    thumbMeta,
    ['colorscheme', 'color_scheme', 'thumbnail_colors'],
    'Obsidian slate background, warm bullion gold accent'
  );
  const thumbColor =
    sanitizeImagePromptNoText(rawThumbColor, titlesToStrip) ||
    'Obsidian slate background, warm bullion gold accent';

  const staleCrisisTags = /^#(marketcrashes|scamscrashes|scamsandfrauds|bankingandcurrency|archivehistory|archive_history)$/i;
  const staleCrisisYtTags = /^(market crashes|scams and frauds|banking and currency|archive history|archive_history|archive history story|archive history hindi)$/i;
  const cleanedHashtags = (hashtags.length > 0 ? hashtags : [...MB_BRAND_DEFAULTS.hashtags]).filter((h) =>
    epic === 'crises' ? !/^#(archivehistory|archive_history)$/i.test(h.trim()) : !staleCrisisTags.test(h.trim())
  );
  const cleanedYoutubeTags = youtubeTags.filter((t) =>
    epic === 'crises' ? !/^(archive history|archive_history|archive history story|archive history hindi)$/i.test(t.trim()) : !staleCrisisYtTags.test(t.trim())
  );

  const seo = buildMultiPlatformSeoPack({
    title: titleHi,
    titleHinglish: titleHg,
    summary,
    yearTag,
    epic,
    pillar,
    sourceType,
    sourceRef,
    characters: effectiveSubjects,
    hookLine: hooks[0]?.spokenLine,
    ctaLoopLine: ctaHi,
    hashtags: cleanedHashtags,
  });

  const mergedYoutubeTags = Array.from(new Set([...cleanedYoutubeTags, ...seo.youtubeTags])).slice(0, 15);
  const effectiveVoiceProvider: MBVoiceId = voiceProvider;

  const rawAudioBedObj = meta.audiobed ?? meta.audio_bed;
  const rawAudioBed =
    rawAudioBedObj && typeof rawAudioBedObj === 'object' && !Array.isArray(rawAudioBedObj)
      ? normalizeObjectKeys(rawAudioBedObj)
      : null;
  const defaultAudioBed = buildDefaultAudioBedForTheme(themeId);
  const rawMoodArcs = rawAudioBed ? rawAudioBed.moodarcs ?? rawAudioBed.mood_arcs : undefined;
  const normalizedMoodArcs =
    rawMoodArcs && typeof rawMoodArcs === 'object' && !Array.isArray(rawMoodArcs)
      ? Object.fromEntries(
          Object.entries(normalizeObjectKeys(rawMoodArcs)).map(([k, v]) => [k, String(v || '').trim()]).filter(([, v]) => Boolean(v))
        )
      : undefined;
  const audioBed: MBAudioBedConfig = rawAudioBed
    ? {
        targetLoudnessLufs:
          pickNum(rawAudioBed, ['targetloudnesslufs', 'target_loudness_lufs', 'target_lufs']) ??
          defaultAudioBed.targetLoudnessLufs,
        truePeakMaxDbtp:
          pickNum(rawAudioBed, ['truepeakmaxdbtp', 'true_peak_max_dbtp', 'true_peak']) ??
          defaultAudioBed.truePeakMaxDbtp,
        bgmDbUnderVoice:
          pickNum(rawAudioBed, ['bgmdbundervoice', 'bgm_db_under_voice']) ??
          defaultAudioBed.bgmDbUnderVoice,
        moodArcs: normalizedMoodArcs
          ? { ...defaultAudioBed.moodArcs, ...normalizedMoodArcs }
          : defaultAudioBed.moodArcs,
      }
    : defaultAudioBed;

  const hookModeRaw = pickStr(meta, ['hookmode', 'hook_mode'], 'replace_scene_1').toLowerCase();
  const hookMode: MBHookMode = hookModeRaw === 'prepend' ? 'prepend' : 'replace_scene_1';
  const selectedHookRaw = pickNum(meta, ['selectedhookindex', 'selected_hook_index']) ?? 0;
  const selectedHookIndex =
    Number.isFinite(selectedHookRaw) && hooks.length > 0
      ? Math.max(0, Math.min(hooks.length - 1, Math.round(selectedHookRaw)))
      : 0;

  const totalDurationSec = scenes.reduce((sum, s) => sum + Math.max(1, Math.round(s.durationSec || 15)), 0);
  const chapters =
    Array.isArray(meta.chapters) && meta.chapters.length > 0
      ? meta.chapters.map((c) => String(c || '').trim()).filter(Boolean)
      : buildChaptersFromScenes(scenes);

  const rawComplianceObj = meta.compliance;
  const rawCompliance =
    rawComplianceObj && typeof rawComplianceObj === 'object' && !Array.isArray(rawComplianceObj)
      ? normalizeObjectKeys(rawComplianceObj)
      : null;
  const compliance: MBComplianceConfig = {
    financialDisclaimerHi:
      (rawCompliance && pickStr(rawCompliance, ['financialdisclaimerhi', 'financial_disclaimer_hi', 'disclaimer_hi'])) ||
      DEFAULT_FINANCIAL_DISCLAIMER_HI,
    financialDisclaimerHinglish:
      (rawCompliance && pickStr(rawCompliance, ['financialdisclaimerhinglish', 'financial_disclaimer_hinglish', 'disclaimer_hinglish'])) ||
      DEFAULT_FINANCIAL_DISCLAIMER_HINGLISH,
    syntheticMediaDisclosure: rawCompliance
      ? parseBooleanLoose(rawCompliance.syntheticmediadisclosure ?? rawCompliance.synthetic_media_disclosure, true)
      : true,
    alteredOrSyntheticLabel:
      (rawCompliance && pickStr(rawCompliance, ['alteredorsyntheticlabel', 'altered_or_synthetic_label'])) ||
      'AI-assisted visuals and narration',
  };

  const assetBudgetPolicy = normalizeAssetBudgetPolicy(meta.assetbudgetpolicy ?? meta.asset_budget_policy);
  const visualStyleAnchor = pickStr(meta, ['visualstyleanchor', 'visual_style_anchor']);

  const blueprint: MBScriptBlueprint = {
    hookMode,
    audioBed,
    ...(assetBudgetPolicy ? { assetBudgetPolicy } : {}),
    ...(visualStyleAnchor ? { visualStyleAnchor } : {}),
    totalDurationSec,
    chapters,
    compliance,
    title: titleHi,
    titleHinglish: titleHg,
    epic,
    pillar,
    sourceType,
    sourceRef,
    language,
    artStyle: 'cinematic_documentary',
    durationSec: roundDurationBucket(totalDurationSec || estSecFromSpeech || targetMinutes * 60),
    targetMinutes,
    yearTag,
    aspectRatio,
    hookMood,
    selectedHookIndex,
    themeId,
    characters: effectiveSubjects,
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi: conceptHi || undefined,
    conceptBreakdownHinglish: conceptHg || undefined,
    realFacts: realFacts.length > 0 ? realFacts : undefined,
    thumbnailConcept: {
      visualScene: thumbVisual,
      imagePrompt: thumbPrompt || undefined,
      headlineHi: thumbHeadHi,
      headlineHinglish: thumbHeadHg,
      emotionCue: hookMood,
      colorScheme: thumbColor,
    },
    seoTitle: pickStr(meta, ['seotitle', 'seo_title'], seo.seoTitle),
    seoTitleHinglish: pickStr(meta, ['seotitlehinglish', 'seo_title_hinglish'], `${titleHg} | Finance ki files`),
    seoDescription: pickStr(meta, ['seodescription', 'seo_description'], seo.seoDescription),
    seoDescriptionHinglish: pickStr(meta, ['seodescriptionhinglish', 'seo_description_hinglish'], `${summary}\n\nSource: ${sourceRef}\n\n${ctaHg}`),
    hashtags: seo.hashtags,
    youtubeTags: mergedYoutubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'curated_vault',
  };

  return {
    scriptKey: pickStr(meta, ['scriptkey', 'script_key', 'storykey', 'story_key'], `imported_${idx + 1}`),
    title: titleHi,
    titleHinglish: titleHg,
    summary,
    epic,
    pillar,
    language: blueprint.language,
    voiceProvider: effectiveVoiceProvider,
    aspectRatio,
    wordCount,
    estimatedMinutes: estMinutes,
    sceneCount: scenes.length,
    hookCount: hooks.length,
    promptCount: scenes.reduce((sum, sc) => {
      if (sc.shots && sc.shots.length > 0) {
        const aiShotsCount = sc.shots.filter((sh) => requiresAiImageGeneration(sh) && Boolean((sh.imagePrompt || '').trim())).length;
        return sum + aiShotsCount;
      }
      return (
        sum +
        (sc.imagePrompt && sc.imagePrompt.trim() ? 1 : 0) +
        (sc.secondaryImagePrompt && sc.secondaryImagePrompt.trim() ? 1 : 0)
      );
    }, 0),
    hasThumbnailPrompt: Boolean(thumbPrompt && thumbPrompt.trim()),
    blueprint,
    issues: storyIssues,
  };
}

/**
 * Parses and validates JSON or CSV containing documentary scripts, scenes, and/or hooks.
 */
export function parseDocumentaryImportInput(
  rawText: string,
  options: DocumentaryImportOptions = {}
): DocumentaryImportPreview {
  const trimmed = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error('Uploaded file or pasted content is empty.');
  }
  if (trimmed.length > 25 * 1024 * 1024) {
    throw new Error('Import payload exceeds the 25 MB limit.');
  }

  const warnings: string[] = [];
  const formatHint = options.formatHint || 'auto';
  const looksLikeJson = formatHint === 'json' || (formatHint === 'auto' && (trimmed.startsWith('{') || trimmed.startsWith('[')));

  if (looksLikeJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(`Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}`);
    }

    const scripts: ParsedImportedScript[] = [];
    const standaloneHooks: ImportedHookItem[] = [];
    let detectedLayout: DetectedImportLayout = 'json_single';

    const pushHookArray = (arr: unknown[]) => {
      arr.forEach((h, i) => {
        if (h && typeof h === 'object') {
          standaloneHooks.push(normalizeHookRecord(h as Record<string, unknown>, i, options.fallbackEpic));
        }
      });
    };

    const isHookOnlyObj = (o: Record<string, unknown>) =>
      ('spokenDevanagari' in o || 'spoken_hi' in o || 'spokenLine' in o || 'spokenHinglish' in o || 'text' in o) &&
      !('scenes' in o);

    const issues: ImportValidationIssue[] = [];
    const pushStoryEntry = (item: unknown, idx: number) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        issues.push({
          severity: 'error',
          code: 'invalid_story_object',
          message: `Story entry #${idx + 1} is not a valid JSON object.`,
          storyIndex: idx,
        });
        return;
      }
      const obj = item as Record<string, unknown>;
      const rawMeta =
        obj.documentary && typeof obj.documentary === 'object' && !Array.isArray(obj.documentary)
          ? (obj.documentary as Record<string, unknown>)
          : obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta)
            ? (obj.meta as Record<string, unknown>)
            : obj.script && typeof obj.script === 'object' && !Array.isArray(obj.script)
              ? (obj.script as Record<string, unknown>)
              : obj;
      const meta: Record<string, unknown> = {
        ...rawMeta,
        ...(obj.hookMode || obj.hook_mode ? { hookMode: obj.hookMode || obj.hook_mode } : {}),
        ...(obj.selectedHookIndex !== undefined ? { selectedHookIndex: obj.selectedHookIndex } : {}),
        ...(obj.selected_hook_index !== undefined ? { selected_hook_index: obj.selected_hook_index } : {}),
        ...(obj.audioBed ? { audioBed: obj.audioBed } : {}),
        ...(obj.audio_bed ? { audio_bed: obj.audio_bed } : {}),
        ...(obj.assetBudgetPolicy ? { assetBudgetPolicy: obj.assetBudgetPolicy } : {}),
        ...(obj.asset_budget_policy ? { asset_budget_policy: obj.asset_budget_policy } : {}),
        ...(obj.visualStyleAnchor ? { visualStyleAnchor: obj.visualStyleAnchor } : {}),
        ...(obj.visual_style_anchor ? { visual_style_anchor: obj.visual_style_anchor } : {}),
        ...(obj.scriptKey || obj.script_key || obj.storyKey || obj.story_key
          ? { scriptKey: obj.scriptKey || obj.script_key || obj.storyKey || obj.story_key }
          : {}),
      };
      const scenes = Array.isArray(obj.scenes)
        ? obj.scenes
        : Array.isArray(meta.scenes)
          ? (meta.scenes as unknown[])
          : [];
      const hooks = Array.isArray(obj.hooks)
        ? obj.hooks
        : Array.isArray(meta.hooks)
          ? (meta.hooks as unknown[])
          : [];
      scripts.push(finalizeBlueprint(meta, scenes as Record<string, unknown>[], hooks as Record<string, unknown>[], options, idx, warnings));
    };

    if (Array.isArray(parsed)) {
      if (parsed.length === 0) throw new Error('JSON array is empty.');
      const first = parsed[0] as Record<string, unknown>;
      if (first && typeof first === 'object' && !Array.isArray(first) && isHookOnlyObj(first)) {
        detectedLayout = 'json_hooks';
        pushHookArray(parsed);
      } else {
        detectedLayout = parsed.length > 1 ? 'json_batch' : 'json_single';
        if (parsed.length > MAX_IMPORT_BATCH_STORIES) {
          issues.push({
            severity: 'error',
            code: 'batch_size_exceeded',
            message: `Batch has ${parsed.length} stories (max ${MAX_IMPORT_BATCH_STORIES} per upload). Split into smaller files.`,
          });
        }
        parsed.slice(0, MAX_IMPORT_BATCH_STORIES).forEach((item, idx) => pushStoryEntry(item, idx));
      }
    } else if (parsed && typeof parsed === 'object') {
      const root = parsed as Record<string, unknown>;
      if (Array.isArray(root.scripts) || Array.isArray(root.stories) || Array.isArray(root.documentaries)) {
        const list = (root.scripts || root.stories || root.documentaries) as unknown[];
        if (list.length === 0) {
          throw new Error('JSON "stories" array is empty.');
        }
        detectedLayout = list.length > 1 ? 'json_batch' : 'json_single';
        if (list.length > MAX_IMPORT_BATCH_STORIES) {
          issues.push({
            severity: 'error',
            code: 'batch_size_exceeded',
            message: `Batch has ${list.length} stories (max ${MAX_IMPORT_BATCH_STORIES} per upload). Split into smaller files.`,
          });
        }
        list.slice(0, MAX_IMPORT_BATCH_STORIES).forEach((item, idx) => pushStoryEntry(item, idx));
        if (Array.isArray(root.hooks)) pushHookArray(root.hooks);
      } else if (Array.isArray(root.hooks) && !Array.isArray(root.scenes) && !root.documentary && !root.title) {
        detectedLayout = 'json_hooks';
        pushHookArray(root.hooks);
      } else {
        detectedLayout = 'json_single';
        const rawMeta =
          root.documentary && typeof root.documentary === 'object' && !Array.isArray(root.documentary)
            ? (root.documentary as Record<string, unknown>)
            : root.meta && typeof root.meta === 'object' && !Array.isArray(root.meta)
              ? (root.meta as Record<string, unknown>)
              : root.script && typeof root.script === 'object' && !Array.isArray(root.script)
                ? (root.script as Record<string, unknown>)
                : root;
        const scenes = Array.isArray(root.scenes)
          ? root.scenes
          : Array.isArray(rawMeta.scenes)
            ? (rawMeta.scenes as unknown[])
            : [];
        const hooks = Array.isArray(root.hooks)
          ? root.hooks
          : Array.isArray(rawMeta.hooks)
            ? (rawMeta.hooks as unknown[])
            : [];
        if (scenes.length === 0 && hooks.length > 0 && !rawMeta.title) {
          detectedLayout = 'json_hooks';
          pushHookArray(hooks);
        } else {
          pushStoryEntry(root, 0);
        }
      }
    } else {
      throw new Error('JSON root must be an object or array.');
    }

    if (scripts.length === 0 && standaloneHooks.length === 0 && issues.length === 0) {
      throw new Error('JSON did not contain any valid scripts, scenes, or hooks.');
    }

    const seenTitles = new Map<string, number>();
    let duplicateTitlesInBatch = 0;
    for (let i = 0; i < scripts.length; i++) {
      const sc = scripts[i];
      for (const iss of sc.issues) issues.push(iss);
      const normTitle = sc.title.trim().toLowerCase().replace(/\s+/g, ' ');
      if (normTitle) {
        if (seenTitles.has(normTitle)) {
          duplicateTitlesInBatch++;
          const firstIdx = seenTitles.get(normTitle)!;
          issues.push({
            severity: 'error',
            code: 'duplicate_title_in_batch',
            message: `Story #${i + 1} "${sc.title}" duplicates Story #${firstIdx + 1} in the same upload file.`,
            storyIndex: i,
          });
        } else {
          seenTitles.set(normTitle, i);
        }
      }
    }

    const errorCount = issues.filter((x) => x.severity === 'error').length;
    const warningCount = issues.filter((x) => x.severity === 'warning').length;
    const totalWords = scripts.reduce((a, s) => a + s.wordCount, 0);
    const totalEstimatedMinutes = Math.round(scripts.reduce((a, s) => a + s.estimatedMinutes, 0) * 10) / 10;

    return {
      detectedFormat: 'json',
      detectedLayout,
      scripts,
      standaloneHooks,
      totalWords,
      totalEstimatedMinutes,
      warnings,
      issues,
      errorCount,
      warningCount,
      duplicateTitlesInBatch,
    };
  }

  // CSV path
  const { headers, rows } = parseCsvRecords(trimmed);
  if (rows.length === 0) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const hasRowType = headers.includes('row_type') || headers.includes('type');
  const hasNarration = headers.some((h) =>
    ['narration_hi', 'narration_devanagari', 'narration_hg', 'narration_hinglish', 'narration', 'narrationline', 'script_hi'].includes(h)
  );
  const hasHookColumns = headers.some((h) =>
    ['hook_mood', 'spoken_hi', 'spoken_hg', 'spoken_devanagari', 'spoken_hinglish', 'hook_text'].includes(h)
  );

  const scripts: ParsedImportedScript[] = [];
  const standaloneHooks: ImportedHookItem[] = [];
  let detectedLayout: DetectedImportLayout = 'csv_unified';

  if (hasRowType) {
    detectedLayout = 'csv_unified';
    const groups = new Map<
      string,
      { meta: Record<string, unknown>; hooks: Record<string, unknown>[]; scenes: Record<string, unknown>[] }
    >();

    for (const r of rows) {
      const key = (r.script_key || r.story_key || 'doc_1').trim() || 'doc_1';
      if (!groups.has(key)) {
        groups.set(key, { meta: { script_key: key }, hooks: [], scenes: [] });
      }
      const g = groups.get(key)!;
      const rt = (r.row_type || r.type || '').trim().toLowerCase();
      if (rt === 'meta' || rt === 'metadata' || rt === 'documentary' || rt === 'script') {
        Object.assign(g.meta, r);
      } else if (rt === 'hook' || rt === 'hooks') {
        g.hooks.push(r);
      } else {
        g.scenes.push(r);
      }
    }

    let idx = 0;
    for (const g of groups.values()) {
      if (g.scenes.length === 0 && g.hooks.length > 0 && !g.meta.title) {
        g.hooks.forEach((h, hi) => standaloneHooks.push(normalizeHookRecord(h, hi, options.fallbackEpic)));
      } else {
        scripts.push(finalizeBlueprint(g.meta, g.scenes, g.hooks, options, idx++, warnings));
      }
    }
  } else if (!hasNarration && hasHookColumns) {
    detectedLayout = 'csv_hooks';
    rows.forEach((r, idx) => {
      const hook = normalizeHookRecord(r, idx, options.fallbackEpic);
      if (hook.spokenDevanagari || hook.spokenHinglish) {
        standaloneHooks.push(hook);
      }
    });
  } else {
    detectedLayout = 'csv_scenes';
    const first = rows[0] || {};
    const meta: Record<string, unknown> = {
      title: first.title || first.script_title || options.fallbackTitle || 'Imported Documentary CSV',
      title_hinglish: first.title_hinglish || first.title_hg || first.title || '',
      summary: first.summary || '',
      epic: first.epic || first.series || '',
      pillar: first.pillar || first.category || '',
      language: first.language || first.lang || '',
      source_ref: first.source_ref || first.source || '',
      theme_id: first.theme_id || first.theme || '',
      voice_provider: first.voice_provider || first.voice || '',
      year_tag: first.year_tag || first.year || '',
      real_facts: first.real_facts || '',
      hashtags: first.hashtags || '',
    };
    const inlineHooks: Record<string, unknown>[] = [];
    if (first.spoken_hi || first.hook_hi) {
      inlineHooks.push({
        mood: first.hook_mood || 'question',
        label: first.hook_label || 'Primary Hook',
        spoken_hi: first.spoken_hi || first.hook_hi,
        spoken_hg: first.spoken_hg || first.hook_hg,
        on_screen_text: first.hook_caption || first.on_screen_text,
      });
    }
    scripts.push(finalizeBlueprint(meta, rows, inlineHooks, options, 0, warnings));
  }

  if (scripts.length === 0 && standaloneHooks.length === 0) {
    throw new Error('Could not find valid scenes or hooks in this CSV. Download a Demo CSV to inspect the exact headers.');
  }

  const csvIssues: ImportValidationIssue[] = [];
  for (const sc of scripts) {
    for (const iss of sc.issues) csvIssues.push(iss);
  }
  const csvErrorCount = csvIssues.filter((x) => x.severity === 'error').length;
  const csvWarningCount = csvIssues.filter((x) => x.severity === 'warning').length;
  const totalWords = scripts.reduce((a, s) => a + s.wordCount, 0);
  const totalEstimatedMinutes = Math.round(scripts.reduce((a, s) => a + s.estimatedMinutes, 0) * 10) / 10;

  return {
    detectedFormat: 'csv',
    detectedLayout,
    scripts,
    standaloneHooks,
    totalWords,
    totalEstimatedMinutes,
    warnings,
    issues: csvIssues,
    errorCount: csvErrorCount,
    warningCount: csvWarningCount,
    duplicateTitlesInBatch: 0,
  };
}

/** Builds a streamlined JSON object for a single documentary blueprint */
export function buildJsonBlueprintPayload(
  bp: MBScriptBlueprint,
  voiceProvider?: MBVoiceId,
  _scriptKey?: string
): Record<string, unknown> {
  const effectiveVoice = voiceProvider || 'edge_neural_madhur';
  const scenesList = bp.scenes || [];
  const chapters = bp.chapters && bp.chapters.length > 0 ? bp.chapters : buildChaptersFromScenes(scenesList);
  const audioBed = bp.audioBed || buildDefaultAudioBedForTheme(bp.themeId || 'wallstreet_obsidian');
  const compliance: MBComplianceConfig = bp.compliance || {
    financialDisclaimerHi: DEFAULT_FINANCIAL_DISCLAIMER_HI,
    financialDisclaimerHinglish: DEFAULT_FINANCIAL_DISCLAIMER_HINGLISH,
    syntheticMediaDisclosure: true,
    alteredOrSyntheticLabel: 'AI-assisted visuals and narration',
  };

  return {
    hookMode: bp.hookMode || 'replace_scene_1',
    selectedHookIndex: bp.selectedHookIndex ?? 0,
    audioBed,
    ...(bp.assetBudgetPolicy ? { assetBudgetPolicy: bp.assetBudgetPolicy } : {}),
    ...(bp.visualStyleAnchor ? { visualStyleAnchor: bp.visualStyleAnchor } : {}),
    documentary: {
      title: bp.title,
      titleHinglish: bp.titleHinglish || bp.title,
      epic: bp.epic,
      pillar: bp.pillar,
      language: bp.language || 'hi',
      yearTag: bp.yearTag || '',
      sourceType: bp.sourceType,
      sourceRef: bp.sourceRef,
      themeId: bp.themeId,
      voiceProvider: effectiveVoice,
      aspectRatio: bp.aspectRatio || '16:9',
      hookMood: bp.hookMood,
      summary: bp.seoDescription?.split('\n')[0] || '',
      characters: bp.characters || [],
      conceptBreakdownHi: bp.conceptBreakdownHi || '',
      conceptBreakdownHinglish: bp.conceptBreakdownHinglish || '',
      realFacts: bp.realFacts || [],
      thumbnailConcept: bp.thumbnailConcept
        ? {
            visualScene: bp.thumbnailConcept.visualScene,
            imagePrompt: bp.thumbnailConcept.imagePrompt || '',
            headlineHi: bp.thumbnailConcept.headlineHi,
            headlineHinglish: bp.thumbnailConcept.headlineHinglish,
            emotionCue: bp.thumbnailConcept.emotionCue,
            colorScheme: bp.thumbnailConcept.colorScheme,
          }
        : null,
      ctaLoopLine: bp.ctaLoopLine,
      ctaLoopLineHinglish: bp.ctaLoopLineHinglish || '',
      hashtags: bp.hashtags || [],
      youtubeTags: bp.youtubeTags || [],
      seoTitle: bp.seoTitle,
      seoDescription: bp.seoDescription,
      chapters,
      compliance,
    },
    hooks: (bp.hooks || []).map((h) => ({
      mood: h.mood,
      label: h.label,
      spokenDevanagari: h.spokenDevanagari || h.spokenLine,
      spokenHinglish: h.spokenHinglish || '',
      onScreenText: h.onScreenText,
      onScreenTextHinglish: h.onScreenTextHinglish || '',
      highlightWords: sanitizeHighlightWords(h.highlightWords),
    })),
    scenes: scenesList.map((sc) => {
      const cleanHighlights = sanitizeHighlightWords(sc.captionHighlightWords);
      const roleMood = audioBed.moodArcs?.[sc.role] || audioBed.moodArcs?.setup || 'archival_documentary_bed';
      return {
        ...(sc.actId ? { actId: sc.actId } : {}),
        ...(sc.beatIntent ? { beatIntent: sc.beatIntent } : {}),
        label: sc.label,
        role: sc.role,
        narrationDevanagari: sc.narrationDevanagari || sc.narrationLine,
        narrationHinglish: sc.narrationHinglish || '',
        onScreenCaption: sc.onScreenCaption,
        onScreenCaptionHinglish: sc.onScreenCaptionHinglish || '',
        captionHighlightWords: cleanHighlights,
        visualCue: sc.visualCue || '',
        characters: sc.characters || [],
        imagePrompt: sc.imagePrompt || sc.visualCue || '',
        secondaryImagePrompt: sc.secondaryImagePrompt || '',
        ...(sc.shots && sc.shots.length > 0 ? { shots: sc.shots } : {}),
        audioCues: sc.audioCues || {
          bgmMood: roleMood,
          sfxTriggers:
            sc.role === 'reveal' || sc.role === 'twist'
              ? [{ type: 'bass_drop', offsetSec: 1, gainDb: -11 }]
              : sc.role === 'hook'
                ? [{ type: 'bass_drop', offsetSec: 0, gainDb: -10 }]
                : [{ type: 'whoosh', offsetSec: 1, gainDb: -14 }],
          emphasisWords: cleanHighlights,
        },
        overlays: sc.overlays || {},
      };
    }),
  };
}

/** Exports any blueprint into clean structured JSON for editing & re-import */
export function exportBlueprintToJson(bp: MBScriptBlueprint, voiceProvider?: MBVoiceId): string {
  return `${JSON.stringify(buildJsonBlueprintPayload(bp, voiceProvider), null, 2)}\n`;
}

const UNIFIED_CSV_HEADERS = [
  'script_key',
  'row_type',
  'scene_index',
  'label',
  'role',
  'duration_sec',
  'timestamp_range',
  'hook_mood',
  'epic',
  'pillar',
  'language',
  'target_minutes',
  'year_tag',
  'source_type',
  'source_ref',
  'theme_id',
  'voice_provider',
  'aspect_ratio',
  'title',
  'title_hinglish',
  'summary',
  'cta_loopline',
  'cta_loopline_hinglish',
  'narration_hi',
  'narration_hg',
  'caption_hi',
  'caption_hg',
  'highlights',
  'visual_cue',
  'image_a',
  'crop_a',
  'prompt_a',
  'image_b',
  'crop_b',
  'prompt_b',
  'shot_type',
  'camera_motion',
  'transition',
  'characters',
  'concept_hi',
  'concept_hg',
  'real_facts',
  'hashtags',
  'youtube_tags',
  'thumbnail_headline_hi',
  'thumbnail_headline_hg',
  'thumbnail_visual',
  'thumbnail_prompt',
];

export function exportBlueprintToCsv(bp: MBScriptBlueprint, scriptKey = 'doc_1', voiceProvider?: MBVoiceId): string {
  const rows: Array<Record<string, unknown>> = [
    {
      script_key: scriptKey,
      row_type: 'meta',
      hook_mood: bp.hookMood,
      epic: bp.epic,
      pillar: bp.pillar,
      language: bp.language || 'hi',
      target_minutes: bp.targetMinutes || Math.max(1, Math.round((bp.durationSec || 600) / 60)),
      year_tag: bp.yearTag || '',
      source_type: bp.sourceType,
      source_ref: bp.sourceRef,
      theme_id: bp.themeId,
      voice_provider: voiceProvider || 'edge_neural_madhur',
      aspect_ratio: bp.aspectRatio || '16:9',
      title: bp.title,
      title_hinglish: bp.titleHinglish || bp.title,
      summary: bp.seoDescription?.split('\n')[0] || '',
      cta_loopline: bp.ctaLoopLine || '',
      cta_loopline_hinglish: bp.ctaLoopLineHinglish || '',
      concept_hi: bp.conceptBreakdownHi || '',
      concept_hg: bp.conceptBreakdownHinglish || '',
      real_facts: (bp.realFacts || []).join(' | '),
      hashtags: (bp.hashtags || []).join(' '),
      youtube_tags: (bp.youtubeTags || []).join(' | '),
      thumbnail_headline_hi: bp.thumbnailConcept?.headlineHi || '',
      thumbnail_headline_hg: bp.thumbnailConcept?.headlineHinglish || '',
      thumbnail_visual: bp.thumbnailConcept?.visualScene || '',
      thumbnail_prompt: bp.thumbnailConcept?.imagePrompt || '',
    },
  ];

  (bp.hooks || []).forEach((h, i) => {
    rows.push({
      script_key: scriptKey,
      row_type: 'hook',
      scene_index: i + 1,
      label: h.label,
      hook_mood: h.mood,
      narration_hi: h.spokenDevanagari || h.spokenLine,
      narration_hg: h.spokenHinglish || '',
      caption_hi: h.onScreenText,
      caption_hg: h.onScreenTextHinglish || '',
      highlights: (h.highlightWords || []).join(' | '),
    });
  });

  let csvCursorSec = 0;
  (bp.scenes || []).forEach((sc, i) => {
    const startSec = csvCursorSec;
    const endSec = startSec + Math.max(1, Math.round(sc.durationSec || 15));
    csvCursorSec = endSec;
    rows.push({
      script_key: scriptKey,
      row_type: 'scene',
      scene_index: i + 1,
      label: sc.label,
      role: sc.role,
      duration_sec: sc.durationSec,
      timestamp_range: formatTimestampRange(startSec, endSec),
      narration_hi: sc.narrationDevanagari || sc.narrationLine,
      narration_hg: sc.narrationHinglish || '',
      caption_hi: sc.onScreenCaption,
      caption_hg: sc.onScreenCaptionHinglish || '',
      highlights: (sc.captionHighlightWords || []).join(' | '),
      visual_cue: sc.visualCue || '',
      image_a: sc.imageAssetKey || '',
      crop_a: sc.cropPreset || 'full',
      prompt_a: sc.imagePrompt || sc.visualCue || '',
      image_b: sc.secondaryImageAssetKey || '',
      crop_b: sc.secondaryCropPreset || 'closeup_center',
      prompt_b: sc.secondaryImagePrompt || '',
      shot_type: sc.shotType,
      camera_motion: sc.cameraMotion,
      transition: sc.transition,
      characters: (sc.characters || []).join(' | '),
    });
  });

  return serializeCsvRecords(UNIFIED_CSV_HEADERS, rows);
}

function buildDemoSceneShots(params: {
  storyPrefix: string;
  sceneIdx: number;
  totalScenes: number;
  label: string;
  role: MBSceneBeat['role'];
  dur: number;
  cue: string;
  shotA: string;
  shotB: string;
  styleNote: string;
  overlays?: MBSceneOverlays;
}): {
  actId: string;
  beatIntent: NonNullable<MBSceneBeat['beatIntent']>;
  shots: MBSceneShotSpec[];
} {
  const actMap: Record<MBSceneBeat['role'], string> = {
    hook: 'act_1_hook',
    setup: 'act_2_setup',
    mystery: 'act_3_mechanics',
    twist: 'act_4_turning_point',
    reveal: 'act_5_impact',
    cta: 'act_6_lesson',
  };
  const actId = actMap[params.role] || 'act_2_setup';
  const dg = params.overlays?.dataGraphic;
  const beatIntent: NonNullable<MBSceneBeat['beatIntent']> =
    params.role === 'hook'
      ? 'SHOCK'
      : dg?.type === 'bar_compare'
        ? 'COMPARE'
        : dg
          ? 'MATH'
          : params.role === 'twist'
            ? 'MISTAKE'
            : params.role === 'cta'
              ? 'CTA'
              : 'STORY';

  const beatCount = Math.max(4, Math.min(6, Math.round(params.dur / 4.5)));
  const baseDur = Number((params.dur / beatCount).toFixed(1));
  const shots: MBSceneShotSpec[] = [];

  for (let b = 0; b < beatCount; b++) {
    const slot = String.fromCharCode(65 + b);
    const isCallbackBeat = params.sceneIdx === params.totalScenes - 2 && b === 0;
    const isGraphicBeat = Boolean(dg) && b === 1;
    const isRecurringLedgerBeat =
      !isGraphicBeat && params.role === 'mystery' && params.sceneIdx % 3 === 1 && b === 2;

    if (isCallbackBeat) {
      shots.push({
        slot,
        assetType: 'signature_anchor',
        targetDurationSec: baseDur,
        assetRef: `${params.storyPrefix}_opening_anchor`,
        reusePolicy: 'once_callback',
        onScreenDelta: `Callback framing uniting opening premise with "${params.label}"`,
        subjectTag: `${params.storyPrefix}_callback`,
      });
    } else if (isGraphicBeat && dg) {
      const graphicType: MBShotAssetType =
        dg.type === 'bar_compare'
          ? 'comparison_card'
          : dg.type === 'leverage_math'
            ? 'ledger_canvas'
            : 'data_card';
      shots.push({
        slot,
        assetType: graphicType,
        targetDurationSec: baseDur,
        reuseGroupId: `${params.storyPrefix}_ledger_${params.sceneIdx + 1}`,
        onScreenDelta: `${dg.title}${dg.highlightNote ? ` — ${dg.highlightNote}` : ''}`,
        reusePolicy: graphicType === 'ledger_canvas' ? 'cap_3_with_delta' : 'cap_2_with_delta',
        subjectTag: `graphic_${dg.type}`,
      });
    } else if (isRecurringLedgerBeat) {
      shots.push({
        slot,
        assetType: 'ledger_canvas',
        targetDurationSec: baseDur,
        reuseGroupId: `${params.storyPrefix}_core_balance_sheet`,
        onScreenDelta: `Scene ${params.sceneIdx + 1} updated row highlight: ${params.label}`,
        reusePolicy: 'cap_3_with_delta',
        subjectTag: 'core_balance_sheet_delta',
      });
    } else {
      const angleLabel =
        b === 0
          ? 'Wide atmospheric framing'
          : b === 1
            ? 'Close-up tactile detail'
            : b === 2
              ? 'Architectural mid-shot depth'
              : b === 3
                ? 'Foreground symbolic prop study'
                : 'Low-angle dramatic environmental silhouette';
      shots.push({
        slot,
        assetType: 'broll_ai',
        targetDurationSec: baseDur,
        imagePrompt: `Shot ${slot} (${angleLabel}) — ${params.cue} for "${params.label}". ${params.styleNote}, strictly zero text, no words, no letters, no logos.`,
        imageAssetKey: b % 2 === 0 ? params.shotA : params.shotB,
        reusePolicy: 'once',
        subjectTag: `${params.storyPrefix}_s${params.sceneIdx + 1}_${slot.toLowerCase()}`,
      });
    }
  }

  return { actId, beatIntent, shots };
}

/** Realistic 10-minute (24-scene, ~1,350-word) Lehman Brothers 2008 financial documentary blueprint used for Demo JSON & Demo CSV */
function build10MinDemoBlueprint(): MBScriptBlueprint {
  const actScenes: Array<{
    label: string;
    role: MBSceneBeat['role'];
    dur: number;
    hi: string;
    hg: string;
    capHi: string;
    capHg: string;
    cue: string;
    shot: MBShotType;
    motion: MBCameraMotion;
    trans: MBTransition;
    sfx?: MBSfxTrigger[];
    overlays?: MBSceneOverlays;
  }> = [
    {
      label: 'Cold Open — Midnight on Wall Street',
      role: 'hook',
      dur: 28,
      hi: 'सितंबर 2008 की एक बारिश भरी रविवार रात न्यूयॉर्क के एक शांत काँच के दफ़्तर में 158 साल पुराना वित्तीय साम्राज्य चुपचाप ढह रहा था। लीमन ब्रदर्स के पास उस रात 639 अरब डॉलर की संपत्ति काग़ज़ों पर दर्ज थी, सैकड़ों कार्यालय दुनिया भर में चल रहे थे, फिर भी सोमवार की सुबह बाज़ार खुलने से पहले वह दिवालिया हो चुका था।',
      hg: 'September 2008 ki ek baarish bhari Sunday raat New York ke ek shant glass office mein 158 saal purana financial empire chupchap gir raha tha. Lehman Brothers ke paas us raat 639 billion dollar ke assets papers par darj thay, duniya bhar mein offices chal rahe thay, phir bhi Monday market open se pehle woh bankrupt ho chuka tha.',
      capHi: '158 साल पुराना बैंक एक रात में कैसे डूबा?',
      capHg: '158 saal purana bank ek raat mein kaise dooba?',
      cue: 'Rainy Wall Street financial district dusk wide establishing shot',
      shot: 'establishing_wide',
      motion: 'slow_push',
      trans: 'fade',
      sfx: [
        { type: 'bass_drop', offsetSec: 0.4, gainDb: -10 },
        { type: 'ticker_tick', offsetSec: 12, gainDb: -18 },
      ],
      overlays: {
        lowerThirds: {
          title: 'Lehman Brothers Collapse',
          subtitle: 'New York • September 14–15, 2008',
          sourceTag: 'U.S. Bankruptcy Court SDNY',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'The Ripple Across Continents',
      role: 'hook',
      dur: 27,
      hi: 'यह सिर्फ़ एक अमेरिकी निवेश बैंक की विफलता या किसी एक बोर्डरूम की ग़लती नहीं थी। कुछ ही दिनों के भीतर टोक्यो से लंदन और मुंबई के शेयर बाज़ारों तक कर्ज़ की नसें जमने लगीं। कंपनियाँ रोज़मर्रा के वेतन देने के लिए भी नक़दी तरसने लगीं, और पूरी दुनिया ने 1929 की महामंदी के बाद का सबसे बड़ा आर्थिक झटका देखा।',
      hg: 'Yeh sirf ek American investment bank ka failure ya ek boardroom ki galti nahi thi. Kuch hi dino mein Tokyo se London aur Mumbai ke stock markets tak credit ki veins freeze hone lagi. Companies daily salary dene ke liye bhi cash ko tarasne lagi, aur poori duniya ne 1929 Depression ke baad sabse bada economic shock dekha.',
      capHi: 'टोक्यो से मुंबई तक कर्ज़ का बाज़ार जम गया',
      capHg: 'Tokyo se Mumbai tak credit market freeze ho gaya',
      cue: 'Global financial trading hall screens pulsing amber and red',
      shot: 'action_midshot',
      motion: 'pan_right',
      trans: 'dissolve',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -14 }],
    },
    {
      label: '1850 — Three Brothers From Bavaria',
      role: 'setup',
      dur: 25,
      hi: 'इस पतन को समझने के लिए हमें 1850 में जाना होगा, जब जर्मनी के बवेरिया से अमेरिका आए तीन प्रवासी भाइयों — हेनरी, इमैनुएल और मेयर लीमन — ने अलबामा के मोंटगोमरी शहर में एक छोटी सी दुकान खोली। पहले वे कपड़े और किराना बेचते थे, फिर किसानों के लिए कपास के व्यापार और दलाली की एक साधारण साझेदारी खड़ी की।',
      hg: 'Is collapse ko samajhne ke liye humein 1850 mein jaana hoga, jab Germany ke Bavaria se America aaye teen bhaiyon Henry, Emanuel aur Mayer Lehman ne Alabama ke Montgomery mein ek chhoti dukaan kholi. Pehle woh kapde aur dry goods bechte thay, phir kisanon ke liye cotton trade aur brokerage ki simple partnership banayi.',
      capHi: '1850 में कपास व्यापार से लीमन ब्रदर्स की शुरुआत',
      capHg: '1850 mein cotton trade se Lehman ki shuruat',
      cue: 'Archival 19th century cotton ledger and vintage brass scale',
      shot: 'artifact_detail',
      motion: 'drift_up',
      trans: 'fade',
      sfx: [{ type: 'paper_rustle', offsetSec: 1.5, gainDb: -16 }],
      overlays: {
        lowerThirds: {
          title: '1850 Foundation',
          subtitle: 'Montgomery, Alabama • Dry Goods & Cotton',
          sourceTag: 'Historical Archive',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'Rising Through Wars and Booms',
      role: 'setup',
      dur: 25,
      hi: 'आने वाले डेढ़ सौ वर्षों के भीतर वही व्यापार अमेरिका की नई रेल लाइनों, बड़े औद्योगिक कारखानों, रिटेल चेन और आधुनिक निवेश बैंकिंग की रीढ़ बन गया। गृहयुद्ध, 1929 की महामंदी, दो विश्व युद्ध और कई आर्थिक झटकों के बाद भी लीमन ब्रदर्स मज़बूती से खड़ा रहा और वॉल स्ट्रीट के सबसे भरोसेमंद नामों में गिना गया।',
      hg: 'Aane wale 150 saalon ke andar wahi business America ke railroads, bade industrial factories, retail chains aur modern investment banking ki backbone ban gaya. Civil War, 1929 Depression, do World Wars aur kai economic shocks ke baad bhi Lehman mazbooti se khada raha aur Wall Street ke top names mein gina gaya.',
      capHi: '1929 की महामंदी में भी नहीं टूटा लीमन ब्रदर्स',
      capHg: '1929 Great Depression mein bhi tike raha Lehman',
      cue: 'Historic obsidian stone bank columns glowing in warm dusk light',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
      sfx: [{ type: 'whoosh', offsetSec: 0.8, gainDb: -15 }],
    },
    {
      label: '2000s Real Estate Mania',
      role: 'setup',
      dur: 26,
      hi: 'लेकिन साल 2000 के डॉटकॉम बबल टूटने के बाद अमेरिका में ब्याज दरें ऐतिहासिक निचले स्तर पर आ गईं। सस्ते पैसे की इस बाढ़ में लाखों लोगों को बिना कड़े आय-प्रमाण या बड़ी शुरुआती नक़दी के घर खरीदने के कर्ज़ बाँटे जाने लगे। वॉल स्ट्रीट की भाषा में इन्हीं उच्च-जोखिम वाले कर्ज़ों को सबप्राइम मॉर्गेज कहा गया।',
      hg: 'Lekin saal 2000 ke dotcom bubble tootne ke baad America mein interest rates historic low par aa gayi. Saste paise ki is baadh mein lakhon logon ko bina strict income proof ya down payment ke home loans baante jaane lage. Wall Street ki bhasha mein inhi high-risk loans ko subprime mortgages kaha gaya.',
      capHi: 'सस्ते कर्ज़ और सबप्राइम मॉर्गेज की बाढ़',
      capHg: 'Cheap loans aur subprime mortgage boom',
      cue: 'Suburban skyline over warm golden twilight architectural horizon',
      shot: 'establishing_wide',
      motion: 'pan_left',
      trans: 'fade',
      sfx: [{ type: 'ticker_tick', offsetSec: 2, gainDb: -17 }],
    },
    {
      label: 'Wall Street Debt Machine',
      role: 'mystery',
      dur: 26,
      hi: 'ज़्यादातर बड़े बैंकों और रेटिंग एजेंसियों को यक़ीन था कि अमेरिका में घरों के दाम पूरे देश में एक साथ कभी नहीं गिरेंगे। इसी भरोसे पर लीमन ब्रदर्स ने हज़ारों छोटे-बड़े जोखिम भरे मॉर्गेज को बड़े वित्तीय बंडलों में पैक किया और उन्हें सुरक्षित रेटिंग दिलवाकर दुनिया भर के पेंशन फंडों व निवेशकों को बेचना शुरू कर दिया।',
      hg: 'Zyadatar bade banks aur rating agencies ko yakeen tha ki America mein ghar ke daam poore desh mein ek saath kabhi nahi girenge. Isi bharose par Lehman Brothers ne hazaron risky mortgages ko bade bundles mein pack kiya aur safe rating dilwakar duniya bhar ke pension funds aur investors ko bechna shuru kar diya.',
      capHi: 'जोखिम भरे कर्ज़ों को बंडलों में पैक किया गया',
      capHg: 'Risky loans ko bundles mein pack kiya gaya',
      cue: 'Clean dark archival diagram showing mortgage tranches layered',
      shot: 'artifact_detail',
      motion: 'zoom_in_punch',
      trans: 'fade',
      sfx: [{ type: 'paper_rustle', offsetSec: 1.2, gainDb: -15 }],
    },
    {
      label: '30x Leverage Explained Simply',
      role: 'mystery',
      dur: 26,
      hi: 'पर इस कहानी का असली ख़तरा लीवरेज यानी उधार की ताक़त में छिपा था। इसे आसान शब्दों में समझिए: कल्पना कीजिए आपके पास सिर्फ़ एक लाख रुपये की अपनी असली पूँजी है, लेकिन आपने किसी से उनतीस लाख रुपये उधार लेकर पूरे तीस लाख रुपये का एक बड़ा मकान खरीद लिया। यही तीस गुना लीवरेज का खेल था।',
      hg: 'Par is kahani ka asli khatra leverage yaani udhar ki taaqat mein chhipa tha. Ise simple words mein samajhiye: imagine kijiye aapke paas sirf 1 lakh rupaye ki apni poonji hai, par aapne 29 lakh udhar lekar poore 30 lakh ka makaan khareed liya. Yahi 30x leverage ka khel Lehman apne balance sheet par khel raha tha.',
      capHi: '1 लाख की पूँजी पर 30 लाख का उधार दाँव',
      capHg: '1 lakh capital par 30 lakh ka udhar daav',
      cue: 'Balanced scale graphic against deep slate boardroom backdrop',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'dissolve',
      sfx: [{ type: 'bass_drop', offsetSec: 2, gainDb: -13 }],
      overlays: {
        dataGraphic: {
          type: 'leverage_math',
          title: '30x Leverage Math',
          unit: '₹ Lakh',
          dataPoints: [
            { label: 'Own Capital', value: 1 },
            { label: 'Borrowed Debt', value: 29 },
            { label: 'Total Asset', value: 30 },
          ],
          highlightNote: '29:1 Debt-to-Equity Ratio',
        },
      },
    },
    {
      label: 'When 3.5% Wipes Out 100%',
      role: 'mystery',
      dur: 25,
      hi: 'अब इस गणित का दूसरा पहलू देखिए। अगर उस तीस लाख के मकान का दाम पाँच प्रतिशत बढ़ जाए, तो आपका मुनाफ़ा डेढ़ लाख रुपये यानी डेढ़ सौ प्रतिशत दिखता है। लेकिन यदि बाज़ार पलटे और दाम केवल साढ़े तीन प्रतिशत भी गिर जाए, तो आपकी अपनी पूरी एक लाख की असल पूँजी एक झटके में शून्य हो जाती है।',
      hg: 'Ab is ganit ka doosra pehlu dekhiye. Agar us 30 lakh ke ghar ka daam 5 percent badh jaaye, toh aapka profit 1.5 lakh yaani 150 percent dikhta hai. Lekin agar market palat jaaye aur daam sirf 3.5 percent bhi gir jaaye, toh aapki apni poori 1 lakh ki asli poonji ek jhatke mein zero ho jaati hai.',
      capHi: '3.5% गिरावट में पूरी असल पूँजी साफ़',
      capHg: '3.5% fall mein poori real equity zero',
      cue: 'Red market decline line sliding across dark trading glass',
      shot: 'dramatic_closeup',
      motion: 'pan_right',
      trans: 'fade',
      sfx: [{ type: 'bass_drop', offsetSec: 11, gainDb: -12 }],
      overlays: {
        dataGraphic: {
          type: 'bar_compare',
          title: 'Equity Swing at 30x Leverage',
          unit: '% Return',
          dataPoints: [
            { label: '+5% Asset Gain', value: 150 },
            { label: '-3.5% Asset Drop', value: -100 },
          ],
          highlightNote: '3.5% fall erases 100% equity',
        },
      },
    },
    {
      label: 'Short-Term Overnight Funding Trap',
      role: 'mystery',
      dur: 26,
      hi: 'इससे भी ज़्यादा ख़तरनाक एक और ढाँचागत कमज़ोरी थी। लीमन के अरबों डॉलर लंबे समय तक वाणिज्यिक इमारतों, ज़मीन और मुश्किल से बिकने वाले कर्ज़ बंडलों में फँसे थे। दूसरी तरफ़, इस विशाल मशीन को रोज़ चलाने के लिए उसे हर शाम रेपो बाज़ार से सिर्फ़ एक या दो दिन की अवधि वाले छोटे उधार पर निर्भर रहना पड़ता था।',
      hg: 'Isse bhi zyada khatarnak ek structural kamzori thi. Lehman ke billions lambe samay tak commercial buildings, land aur mushkil se bikne wale debt bundles mein phanse thay. Doosri taraf, is massive machine ko roz chalane ke liye har shaam repo market se sirf 1 ya 2 din ke short-term borrowing par depend rehna padta tha.',
      capHi: 'लंबी संपत्ति, लेकिन हर रात का उधार',
      capHg: 'Long-term assets par overnight borrowing',
      cue: 'Nighttime New York skyscraper glowing softly against dark sky',
      shot: 'hero_portrait',
      motion: 'drift_up',
      trans: 'dissolve',
      sfx: [{ type: 'ticker_tick', offsetSec: 1.5, gainDb: -17 }],
    },
    {
      label: 'Housing Bubbles Start Cracking',
      role: 'mystery',
      dur: 25,
      hi: '2007 के मध्य तक अमेरिका के कई राज्यों में मकानों की क़ीमतें फिसलने लगीं और लाखों कर्ज़दारों की मासिक किस्तें टूटने लगीं। अचानक जिन बंडलों को दुनिया भर के बैंक सुरक्षित सोना समझ रहे थे, कोई उनका सही मूल्य लगाने को तैयार नहीं था। एक के बाद एक सबप्राइम कर्ज़ देने वाली छोटी कंपनियाँ ताला लगाने लगीं और डर गहरा गया।',
      hg: '2007 ke mid tak America ke kai states mein ghar ki keematein phisalne lagi aur lakhon borrowers ki monthly EMIs tootne lagi. Achanak jin bundles ko global banks safe gold samajh rahe thay, koi unka sahi price lagane ko tayyar nahi tha. Ek ke baad ek subprime lenders band hone lage aur darr gehra ho gaya.',
      capHi: '2007 में किस्तें टूटीं और विश्वास डगमगाया',
      capHg: '2007 mein EMIs tooti aur bharosa hila',
      cue: 'Moody crisis lighting over quiet empty modern financial hall',
      shot: 'action_midshot',
      motion: 'pan_left',
      trans: 'fadeblack',
      sfx: [{ type: 'whoosh', offsetSec: 0.8, gainDb: -14 }],
    },
    {
      label: 'Bear Stearns — The Early Warning',
      role: 'twist',
      dur: 26,
      hi: 'मार्च 2008 में वॉल स्ट्रीट की सबसे पुरानी कंपनियों में से एक बेयर स्टर्न्स कुछ ही दिनों में नक़दी संकट की वजह से बिखर गई। आख़िरी पल में अमेरिकी सरकार और जेपी मॉर्गन की आपात मदद से उसे बेहद सस्ते दाम पर खरीदा गया। जैसे ही बेयर स्टर्न्स गिरी, बाज़ार के सट्टेबाज़ों और उधारदाताओं की नज़र तुरंत अगली कमज़ोर कड़ी लीमन पर टिक गई।',
      hg: 'March 2008 mein Wall Street ki sabse purani firms mein se ek Bear Stearns kuch hi dino mein cash crunch se bikhar gayi. Last moment par US government aur JPMorgan ki emergency madad se use behad saste daam par khareeda gaya. Jaise hi Bear Stearns giri, market ki nazar turant agli kamzor kadi Lehman par tik gayi.',
      capHi: 'मार्च 2008: बेयर स्टर्न्स के बाद अगला निशाना लीमन',
      capHg: 'March 2008: Bear Stearns ke baad target Lehman',
      cue: 'Executive boardroom table bathed in stark crimson emergency contrast',
      shot: 'duo_confrontation',
      motion: 'zoom_in_punch',
      trans: 'fadeblack',
      sfx: [{ type: 'bass_drop', offsetSec: 1, gainDb: -11 }],
      overlays: {
        lowerThirds: {
          title: 'March 2008: Bear Stearns',
          subtitle: 'Emergency JPMorgan Rescue Backed By Fed',
          sourceTag: 'Federal Reserve Record',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'Inside Repo 105',
      role: 'twist',
      dur: 27,
      hi: 'दिवालियापन के बाद न्यूयॉर्क अदालत के नियुक्त परीक्षक एंटन वालुकास की जाँच रिपोर्ट ने एक चौंकाने वाला हिसाब-किताब उजागर किया, जिसे रेपो 105 कहा गया। हर तिमाही के वित्तीय नतीजे सार्वजनिक होने से ठीक पहले लीमन अपने पचास अरब डॉलर तक के कर्ज़ और संपत्तियों को अस्थायी रूप से बिक्री दिखाकर बहीखाते से बाहर निकाल देता था।',
      hg: 'Bankruptcy ke baad US court ke examiner Anton Valukas ki report ne ek shocking accounting trick reveal ki, jise Repo 105 kaha gaya. Har quarter results public hone se theek pehle Lehman apne $50 billion tak ke debt aur assets ko temporarily sale dikhakar balance sheet se bahar nikaal deta tha.',
      capHi: 'तिमाही से ठीक पहले रेपो 105 का हिसाब-किताब',
      capHg: 'Quarter end par Repo 105 ka window dressing',
      cue: 'Macro shot of aged accounting ledger page under sharp desk light',
      shot: 'artifact_detail',
      motion: 'slow_push',
      trans: 'dissolve',
      sfx: [
        { type: 'paper_rustle', offsetSec: 1, gainDb: -14 },
        { type: 'bass_drop', offsetSec: 13, gainDb: -12 },
      ],
      overlays: {
        dataGraphic: {
          type: 'bar_compare',
          title: 'Repo 105 Quarter-End Shift',
          unit: '$ Billion',
          dataPoints: [
            { label: 'Shifted Debt Peak', value: 50 },
            { label: 'Reported Buffer', value: 45 },
          ],
          highlightNote: 'Valukas Report: Up to $50B temporarily removed',
        },
      },
    },
    {
      label: 'Window Dressing The Balance Sheet',
      role: 'twist',
      dur: 26,
      hi: 'इस अस्थायी सौदे के कारण जब तिमाही के आँकड़े छपते, तो निवेशकों और क्रेडिट एजेंसियों को लगता कि बैंक ने अपना उधार और जोखिम काफ़ी कम कर लिया है। लेकिन नतीजे जारी होने के कुछ ही दिनों बाद लीमन उसी संपत्ति को पहले से तय शर्त पर वापस खरीद लेता था, और असली कर्ज़ फिर बहीखाते पर लौट आता था।',
      hg: 'Is temporary deal ki wajah se jab quarterly figures chhapte, toh investors aur credit agencies ko lagta ki bank ne apna debt kaafi kam kar liya hai. Lekin results aane ke kuch hi dino baad Lehman unhi assets ko fixed terms par wapas khareed leta tha, aur asli karz phir books par laut aata tha.',
      capHi: 'बैलेंस शीट साफ दिखती रही, असली कर्ज़ छिपा रहा',
      capHg: 'Balance sheet clean dikhi par asli karz bana raha',
      cue: 'Archival ledger shadows sweeping across clean dark obsidian desk',
      shot: 'dramatic_closeup',
      motion: 'pan_right',
      trans: 'fade',
      sfx: [{ type: 'paper_rustle', offsetSec: 1.5, gainDb: -15 }],
    },
    {
      label: 'June 2008 Losses Mount',
      role: 'twist',
      dur: 25,
      hi: 'फिर आया जून 2008, जब लीमन ब्रदर्स को पहली बार 2.8 अरब डॉलर का भारी तिमाही नुकसान दर्ज करना पड़ा और मुख्य वित्तीय अधिकारी को पद छोड़ना पड़ा। शेयर की क़ीमत तेज़ी से टूटने लगी। दुनिया भर के अन्य बैंकों और बड़े मनी मार्केट फंडों ने घबराकर रातोंरात पैसा उधार देने के नियम सख़्त कर दिए और गारंटी की माँग बढ़ा दी।',
      hg: 'Phir aaya June 2008, jab Lehman Brothers ko pehli baar 2.8 billion dollar ka heavy quarterly loss report karna pada aur top CFO ko hatna pada. Share price tezi se girne lagi. Duniya bhar ke banks aur money market funds ne ghabrakar overnight lending tight kar di aur extra collateral maangna shuru kar diya.',
      capHi: '2.8 अरब डॉलर के घाटे से उधारदाताओं में घबराहट',
      capHg: '$2.8B quarterly loss se lenders mein darr',
      cue: 'Dark glass corporate towers reflecting storm clouds at twilight',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
      sfx: [{ type: 'ticker_tick', offsetSec: 2, gainDb: -16 }],
      overlays: {
        dataGraphic: {
          type: 'timeline_callout',
          title: 'June 2008 Shockwave',
          unit: '$ Billion',
          dataPoints: [{ label: 'Q2 2008 Net Loss', value: -2.8 }],
          highlightNote: 'First quarterly loss since going public',
        },
      },
    },
    {
      label: 'Desperate Search For A Buyer',
      role: 'twist',
      dur: 26,
      hi: 'साल 2008 की गर्मियों में लीमन के लंबे समय से सीईओ रहे रिचर्ड फ़ल्ड ने दक्षिण कोरिया के सरकारी बैंक, मध्य-पूर्व के निवेश फंडों और बड़े अमेरिकी बैंकों से लेकर वॉरेन बफेट तक दरवाज़ा खटखटाया। लेकिन जैसे-जैसे खरीदार बहीखाते में छिपी ज़मीन और मॉर्गेज संपत्तियों के संभावित नुकसान देखते, कोई भी पूरा जोखिम उठाने को तैयार नहीं हुआ।',
      hg: '2008 ki garmiyon mein CEO Richard Fuld ne South Korea Development Bank, Middle East funds aur bade American banks se lekar Warren Buffett tak baat ki. Par jaise-jaise buyers balance sheet mein phanse real estate aur mortgage losses dekhte, koi bhi poora risk uthane ko tayyar nahi hua.',
      capHi: 'बड़े खरीदारों ने बहीखाते देखकर हाथ खींचे',
      capHg: 'Bade buyers ne losses dekhkar haath kheench liye',
      cue: 'Silent glass executive corridor bathed in cool indigo twilight',
      shot: 'hero_portrait',
      motion: 'pan_left',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -14 }],
    },
    {
      label: 'September 12 Weekend At The Fed',
      role: 'reveal',
      dur: 27,
      hi: 'शुक्रवार 12 सितंबर की शाम न्यूयॉर्क फेडरल रिजर्व के ऐतिहासिक भवन में वॉल स्ट्रीट के सभी बड़े बैंकों के प्रमुखों को एक आपात बैठक के लिए बुलाया गया। अमेरिकी वित्त मंत्री हैंक पॉलसन और फेड अधिकारियों ने साफ़ चेतावनी दी कि सरकार इस बार करदाताओं के पैसे से बेलआउट नहीं देगी, और सोमवार सुबह टोक्यो बाज़ार खुलने से पहले केवल 48 घंटे हैं।',
      hg: 'Friday 12 September ki shaam New York Federal Reserve ki historic building mein Wall Street ke sabhi bade banks ke CEOs ko emergency meeting mein bulaya gaya. US Treasury Secretary Hank Paulson ne saaf keh diya ki is baar government bailout nahi degi, aur Monday morning Tokyo market open hone se pehle sirf 48 ghante bache hain.',
      capHi: 'शुक्रवार शाम फेड में 48 घंटे की आपात बैठक',
      capHg: 'Friday evening Fed mein 48-hour crisis meeting',
      cue: 'Vault pillars and marble corridors under dramatic spotlight',
      shot: 'duo_confrontation',
      motion: 'slow_push',
      trans: 'fadeblack',
      sfx: [{ type: 'gavel', offsetSec: 1.5, gainDb: -12 }],
      overlays: {
        lowerThirds: {
          title: 'NY Federal Reserve Summit',
          subtitle: 'Sept 12, 2008 • 48-Hour Countdown To Tokyo Open',
          sourceTag: 'Treasury & Fed Archives',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'Barclays Deal Collapses Over Legal Hurdle',
      role: 'reveal',
      dur: 26,
      hi: 'रविवार दोपहर जब बैंक ऑफ़ अमेरिका ने लीमन को छोड़कर मेरिल लिंच को खरीद लिया, तब एकमात्र उम्मीद ब्रिटिश बैंक बार्कलेज़ बची थी। पूरे दिन काग़ज़ात तैयार हुए, लेकिन ब्रिटिश वित्तीय नियामक संस्था ने बिना शेयरधारकों की मंज़ूरी के गारंटी देने से इनकार कर दिया। शाम होते-होते यह आख़िरी बचाव सौदा भी कानूनी बाधा में टूट गया।',
      hg: 'Sunday dopahar jab Bank of America ne Lehman ko chhodkar Merrill Lynch ko khareed liya, tab akeli umeed British bank Barclays bachi thi. Poore din papers tayyar hue, par UK regulator FSA ne shareholders ki vote ke bina guarantee dene se mana kar diya. Shaam hote-hote yeh aakhiri rescue deal bhi toot gayi.',
      capHi: 'आखिरी बार्कलेज़ सौदा कानूनी बाधा से टूटा',
      capHg: 'Aakhiri Barclays deal regulatory approval par tooti',
      cue: 'Dramatic dark shadow cutting across empty boardroom chair',
      shot: 'dramatic_closeup',
      motion: 'zoom_in_punch',
      trans: 'dissolve',
      sfx: [{ type: 'gavel', offsetSec: 10, gainDb: -12 }],
    },
    {
      label: 'Monday September 15 — Chapter 11',
      role: 'reveal',
      dur: 27,
      hi: 'अंततः सोमवार 15 सितंबर 2008 को तड़के 1 बजकर 45 मिनट पर लीमन ब्रदर्स ने अमेरिकी इतिहास का सबसे बड़ा दिवालियापन आवेदन यानी चैप्टर 11 दाख़िल कर दिया। दस्तावेज़ों में लगभग 639 अरब डॉलर की कुल संपत्ति और 619 अरब डॉलर के कर्ज़ दर्ज थे — एक ऐसा आँकड़ा जिसने पूरी वैश्विक वित्तीय प्रणाली की नींव हिला दी।',
      hg: 'Aakhirkaar Monday 15 September 2008 ko subah 1:45 AM par Lehman Brothers ne American history ki sabse badi Chapter 11 bankruptcy file kar di. Documents mein lagbhag 639 billion dollar ke assets aur 619 billion dollar ka debt darj tha — ek aisa aakda jisne poori global financial system ki neev hila di.',
      capHi: '15 सितंबर 2008: 639 अरब डॉलर का दिवालियापन',
      capHg: '15 Sept 2008: $639B historic bankruptcy filing',
      cue: 'Archival black-and-gold headline plate showing September 15 2008',
      shot: 'artifact_detail',
      motion: 'drift_up',
      trans: 'fadeblack',
      sfx: [
        { type: 'bass_drop', offsetSec: 0.6, gainDb: -10 },
        { type: 'gavel', offsetSec: 6, gainDb: -13 },
      ],
      overlays: {
        lowerThirds: {
          title: 'Chapter 11 Filing',
          subtitle: '1:45 AM EDT • September 15, 2008',
          sourceTag: 'SDNY Bankruptcy Court',
          startSec: 1,
          durationSec: 5,
        },
        dataGraphic: {
          type: 'bar_compare',
          title: 'Largest U.S. Bankruptcy',
          unit: '$ Billion',
          dataPoints: [
            { label: 'Total Assets', value: 639 },
            { label: 'Total Debt', value: 619 },
          ],
          highlightNote: 'Chapter 11 filed Sept 15, 2008',
        },
      },
    },
    {
      label: 'Boxes On The Sidewalk',
      role: 'reveal',
      dur: 25,
      hi: 'सूरज उगने के कुछ ही घंटों में दुनिया भर में पच्चीस हज़ार कर्मचारियों की नौकरियाँ और उनके जीवन की योजनाएँ अधर में लटक गईं। मीडिया कैमरों ने न्यूयॉर्क और लंदन में गत्ते के डिब्बों में अपनी निजी चीज़ें समेटकर दफ़्तर से बाहर निकलते बैंक कर्मियों की तस्वीरें दिखाईं, जो उस पूरे आर्थिक संकट का प्रतीक बन गईं।',
      hg: 'Suraj uggne ke kuch hi ghanton mein duniya bhar mein 25,000 employees ki jobs aur career plans hawa mein latak gaye. Media cameras ne New York aur London mein cardboard boxes mein apna saman lekar office se nikalte bankers ki tasveerein dikhayi, jo 2008 global crisis ka sabse emotional symbol ban gayi.',
      capHi: '25,000 कर्मचारियों का करियर एक सुबह थम गया',
      capHg: '25,000 employees ki duniya ek morning ruk gayi',
      cue: 'Calm street-level documentary perspective outside stone lobby',
      shot: 'action_midshot',
      motion: 'pan_right',
      trans: 'dissolve',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
      overlays: {
        dataGraphic: {
          type: 'timeline_callout',
          title: 'Global Workforce Impact',
          unit: 'Employees',
          dataPoints: [{ label: 'Jobs Impacted', value: 25000 }],
          highlightNote: 'New York, London & Tokyo offices',
        },
      },
    },
    {
      label: 'The Reserve Primary Fund Breaks The Buck',
      role: 'reveal',
      dur: 27,
      hi: 'असली सुनामी अगले ही दिन 16 सितंबर को आई, जब आम बचतकर्ताओं द्वारा नक़दी जितना सुरक्षित माने जाने वाले रिजर्व प्राइमरी मनी मार्केट फंड के पास लीमन के बॉन्ड निकले और उसके एक डॉलर वाले शेयर की क़ीमत गिरकर 97 सेंट पर आ गई। पूरी दुनिया के बैंकों ने एक-दूसरे को उधार देना बंद कर दिया और एआईजी तक को सरकार को बचाना पड़ा।',
      hg: 'Asli tsunami agle din 16 September ko aayi, jab cash jitna safe maane jaane wale Reserve Primary Money Market Fund ke paas Lehman ke bonds nikle aur uske $1 share ki value girkar 97 cents par aa gayi. Global banks ne ek-doosre ko loan dena band kar diya aur agle hi din AIG ko emergency rescue karna pada.',
      capHi: 'जब सबसे सुरक्षित नक़द फंड भी घाटे में गया',
      capHg: 'Jab sabse safe money fund bhi $1 se neeche gira',
      cue: 'Gold vault bars dimmed behind heavy shadow crisis lines',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'fade',
      sfx: [{ type: 'bass_drop', offsetSec: 1.5, gainDb: -11 }],
      overlays: {
        dataGraphic: {
          type: 'line_chart',
          title: 'Reserve Primary Fund NAV',
          unit: '$ USD',
          dataPoints: [
            { label: 'Par Value', value: 1.0 },
            { label: 'Sept 16, 2008', value: 0.97 },
          ],
          highlightNote: 'Broke the Buck ($1.00 -> $0.97)',
        },
      },
    },
    {
      label: 'Global Recession & India Impact',
      role: 'reveal',
      dur: 26,
      hi: 'इस झटके का असर सिर्फ़ वॉल स्ट्रीट या अमेरिका तक सीमित नहीं रहा। दुनिया भर में लाखों घर नीलाम हुए, बेरोज़गारी दशकों के शिखर पर पहुँची, विश्व व्यापार सिकुड़ गया और विदेशी संस्थागत निवेशकों के पैसा निकालने से भारतीय सेंसेक्स भी साल 2008 में अपने शीर्ष स्तर से लगभग साठ प्रतिशत नीचे फिसल गया।',
      hg: 'Is jhatke ka asar sirf Wall Street ya America tak seemit nahi raha. Duniya bhar mein lakhon ghar neelam hue, unemployment peak par pahunchi, global trade ruk gaya aur foreign investors ke paisa nikaalne se Indian Sensex bhi 2008 mein apne peak se lagbhag 60 percent neeche phisal gaya.',
      capHi: 'भारतीय सेंसेक्स भी अपने शीर्ष से 60% तक गिरा',
      capHg: 'Indian Sensex bhi apne peak se ~60% gira',
      cue: 'Mumbai skyline dusk mist mirroring Wall Street glass towers',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
      sfx: [{ type: 'ticker_tick', offsetSec: 2, gainDb: -17 }],
      overlays: {
        dataGraphic: {
          type: 'bar_compare',
          title: '2008 Indian Sensex Impact',
          unit: '% Index Level',
          dataPoints: [
            { label: '2008 Peak', value: 100 },
            { label: '2008 Trough', value: 40 },
          ],
          highlightNote: '~60% peak-to-trough decline',
        },
      },
    },
    {
      label: 'Rules Rewritten — Dodd-Frank & Capital',
      role: 'cta',
      dur: 25,
      hi: '2008 की इस तबाही के बाद अमेरिका और यूरोप से लेकर भारत के रिज़र्व बैंक तक ने बैंकिंग के नियम हमेशा के लिए बदल दिए। डॉड-फ्रैंक और बेसल-तीन जैसे कड़े कानून लागू हुए, बैंकों के लिए अनिवार्य नक़द पूँजी बढ़ाई गई, नियमित स्ट्रेस टेस्ट अनिवार्य किए गए और अत्यधिक लीवरेज की सीमाएँ कसी गईं।',
      hg: '2008 ki is tabahi ke baad America aur Europe se lekar RBI tak duniya bhar mein banking rules hamesha ke liye badal gaye. Dodd-Frank aur Basel III jaise strict laws aaye, banks ke liye mandatory cash reserve badhaya gaya, regular stress tests shuru hue aur extreme leverage limits tight ki gayi.',
      capHi: '2008 के बाद बैंकिंग के नियम हमेशा के लिए बदले',
      capHg: '2008 ke baad global banking rules badal gaye',
      cue: 'Clean architectural vault pillars illuminated by steady dawn light',
      shot: 'divine_reveal',
      motion: 'pan_left',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
      overlays: {
        lowerThirds: {
          title: 'Post-2008 Banking Reforms',
          subtitle: 'Dodd-Frank Act • Basel III Liquidity Standards',
          sourceTag: 'Global Regulatory Archive',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'Golden Rule For Every Investor',
      role: 'cta',
      dur: 26,
      hi: 'एक आम निवेशक, कारोबारी और परिवार के लिए इस इतिहास का सबसे बड़ा सबक बेहद साफ़ है: तेज़ी के दौर में काग़ज़ी मुनाफ़ा देखकर कभी भी अपनी क्षमता से ज़्यादा अंधा उधार मत लीजिए। क्योंकि अच्छे दिनों में लीवरेज आपको हीरो बनाता है, पर संकट के दिन सिर्फ़ असली नक़दी और कम क़र्ज़ ही आपको ज़िंदा रखते हैं।',
      hg: 'Ek aam investor, business owner aur parivar ke liye is itihas ka sabse bada sabak saaf hai: boom ke daur mein paper profit dekhkar kabhi apni capacity se zyada andha udhar mat lijiye. Kyunki achhe dino mein leverage hero banata hai, par crisis ke din sirf real cash aur low debt hi aapko zinda rakhte hain.',
      capHi: 'संकट के दिन सिर्फ़ असली नक़दी ही बचाती है',
      capHg: 'Crisis ke din sirf real cash hi aapko bachata hai',
      cue: 'Warm golden light balancing solid gold ledger frame',
      shot: 'hero_portrait',
      motion: 'slow_push',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -16 }],
    },
    {
      label: 'Closing Documentary Outro',
      role: 'cta',
      dur: 22,
      hi: 'याद रखिए, अर्थव्यवस्था में कोई भी बड़ा पतन एक दिन में पैदा नहीं होता — वह वर्षों की अनदेखी, गलत प्रोत्साहन और छिपे हुए क़र्ज़ के बाद बस एक रात में दुनिया को दिखाई देता है। ऐसे ही गहरे और तथ्यात्मक आर्थिक विश्लेषण के लिए Finance ki files को सब्सक्राइब ज़रूर करें।',
      hg: 'Yaad rakhiye, economy mein koi bhi bada collapse ek din mein paida nahi hota — woh saalon ki andekhi, galat incentives aur chhipe hue karz ke baad bas ek raat mein duniya ko dikhai deta hai. Aise hi factual financial documentaries ke liye Finance ki files ko subscribe zaroor karein.',
      capHi: 'सब्सक्राइब करें Finance ki files',
      capHg: 'Subscribe karein Finance ki files',
      cue: 'Calm wide archival hall with soft amber rim glow',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -16 }],
    },
  ];

  const demoAssetPairs: Array<[string, string]> = [
    ['fin_builtin_wallstreet_hall', 'fin_builtin_market_crash'],
    ['fin_builtin_market_crash', 'fin_builtin_modern_tower'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_wallstreet_hall', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_modern_tower', 'fin_builtin_currency_archive'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_market_crash'],
    ['fin_builtin_gold_vault', 'fin_builtin_currency_archive'],
    ['fin_builtin_market_crash', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_modern_tower', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_currency_archive', 'fin_builtin_market_crash'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_market_crash', 'fin_builtin_currency_archive'],
    ['fin_builtin_wallstreet_hall', 'fin_builtin_modern_tower'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_modern_tower'],
    ['fin_builtin_gold_vault', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_market_crash'],
    ['fin_builtin_currency_archive', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_modern_tower', 'fin_builtin_market_crash'],
    ['fin_builtin_gold_vault', 'fin_builtin_market_crash'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_market_crash'],
    ['fin_builtin_gold_vault', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_wallstreet_hall', 'fin_builtin_currency_archive'],
  ];

  const audioBed = buildDefaultAudioBedForTheme('crisis_crimson');
  const styleAnchor =
    'High-contrast financial documentary photography, 35mm Leica grain, deep obsidian charcoal and warm bullion amber rim lighting, strictly zero text, no logos, no watermark.';

  let cursor = 0;
  const scenes: MBSceneBeat[] = actScenes.map((s, idx) => {
    cursor += s.dur;
    const [shotA, shotB] = demoAssetPairs[idx % demoAssetPairs.length];
    const highlights = extractAutoHighlights(s.capHi);
    const roleMood = audioBed.moodArcs?.[s.role] || audioBed.moodArcs?.setup || 'archival_documentary_bed';
    const v2Plan = buildDemoSceneShots({
      storyPrefix: 'lehman_2008',
      sceneIdx: idx,
      totalScenes: actScenes.length,
      label: s.label,
      role: s.role,
      dur: s.dur,
      cue: s.cue,
      shotA,
      shotB,
      styleNote: styleAnchor,
      overlays: s.overlays,
    });
    const aiPrompts = v2Plan.shots
      .filter((sh) => requiresAiImageGeneration(sh) && Boolean(sh.imagePrompt))
      .map((sh) => sh.imagePrompt!);
    return {
      sceneIndex: idx + 1,
      actId: v2Plan.actId,
      beatIntent: v2Plan.beatIntent,
      label: s.label,
      role: s.role,
      hookShift: s.role === 'twist' || idx === 1,
      durationSec: s.dur,
      narrationLine: s.hi,
      narrationDevanagari: s.hi,
      narrationHinglish: s.hg,
      onScreenCaption: s.capHi,
      onScreenCaptionHinglish: s.capHg,
      captionHighlightWords: highlights,
      visualCue: s.cue,
      characters: ['wall_street', 'market_crash', 'central_bank'],
      shotType: s.shot,
      cameraMotion: s.motion,
      transition: s.trans,
      moodTheme: 'crisis_crimson',
      cropPreset: VALID_CROPS[idx % VALID_CROPS.length],
      imageAssetKey: shotA,
      secondaryImageAssetKey: shotB,
      secondaryCropPreset: VALID_CROPS[(idx + 2) % VALID_CROPS.length],
      imagePrompt: aiPrompts[0] || `Shot A (Primary frame) — ${s.cue}. ${styleAnchor}`,
      secondaryImagePrompt:
        aiPrompts[1] ||
        `Shot B (Cutaway detail) — Close-up secondary angle for "${s.label}": atmospheric financial architecture, dramatic shadow depth, editorial archive tone matching 2008 Wall Street crisis, clean frame, strictly zero text, no logos, no watermark.`,
      shots: v2Plan.shots,
      audioCues: {
        bgmMood: roleMood,
        sfxTriggers: s.sfx || [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
        emphasisWords: highlights,
      },
      overlays: s.overlays || {},
    };
  });

  const totalDurationSec = cursor;
  const chapters = buildChaptersFromScenes(scenes);
  const title = 'Lehman Brothers 2008: 158 साल पुराना बैंक एक रात में 639 अरब डॉलर के साथ कैसे डूबा?';
  const titleHinglish = 'Lehman Brothers 2008: 158 saal purana bank ek raat mein $639B ke saath kaise dooba?';
  const summary =
    'A complete 10-minute Hindi & Hinglish documentary examining 30x leverage, overnight repo funding, Repo 105 accounting, and the September 15, 2008 collapse.';
  const ctaHi = 'ऐसे ही तथ्यात्मक आर्थिक और बिज़नेस डॉक्यूमेंट्री के लिए Finance ki files को सब्सक्राइब करें।';
  const ctaHg = 'Aise hi factual financial documentaries ke liye Finance ki files ko subscribe karein.';

  const hooks: MBHookOption[] = [
    {
      index: 0,
      mood: 'strange',
      label: 'Primary Curiosity Cold Open',
      spokenLine: actScenes[0].hi,
      spokenDevanagari: actScenes[0].hi,
      spokenHinglish: actScenes[0].hg,
      onScreenText: '158 साल का बैंक 1 रात में डूबा',
      onScreenTextHinglish: '158-Year Bank Dead In 1 Night',
      highlightWords: ['158', '639', 'दिवालिया'],
    },
    {
      index: 1,
      mood: 'twist',
      label: 'Accounting Secret Hook',
      spokenLine:
        'तिमाही के नतीजे आने से ठीक पहले लीमन ब्रदर्स अपने अरबों डॉलर के कर्ज़ को काग़ज़ों से गायब दिखा देता था — लेकिन रेपो 105 नाम का वह खेल 15 सितंबर 2008 को खत्म हो गया।',
      spokenDevanagari:
        'तिमाही के नतीजे आने से ठीक पहले लीमन ब्रदर्स अपने अरबों डॉलर के कर्ज़ को काग़ज़ों से गायब दिखा देता था — लेकिन रेपो 105 नाम का वह खेल 15 सितंबर 2008 को खत्म हो गया।',
      spokenHinglish:
        'Quarter results se theek pehle Lehman Brothers apne billions ka debt papers se gayab dikha deta tha — par Repo 105 naam ka woh khel 15 September 2008 ko khatam ho gaya.',
      onScreenText: 'रेपो 105 का छिपा सच',
      onScreenTextHinglish: 'THE REPO 105 SECRET',
      highlightWords: ['रेपो', '105', '2008'],
    },
    {
      index: 2,
      mood: 'question',
      label: 'Everyday Leverage Question',
      spokenLine:
        'अगर आपके पास एक लाख रुपये हों और आप तीस लाख का उधार लेकर मकान खरीद लें, तो साढ़े तीन प्रतिशत गिरावट भी आपको दिवालिया बना देगी — यही 2008 में वॉल स्ट्रीट पर हुआ।',
      spokenDevanagari:
        'अगर आपके पास एक लाख रुपये हों और आप तीस लाख का उधार लेकर मकान खरीद लें, तो साढ़े तीन प्रतिशत गिरावट भी आपको दिवालिया बना देगी — यही 2008 में वॉल स्ट्रीट पर हुआ।',
      spokenHinglish:
        'Agar aapke paas 1 lakh hon aur aap 30 lakh ka loan lekar ghar khareed lein, toh 3.5% girawat bhi aapko bankrupt kar degi — yahi 2008 mein Wall Street par hua.',
      onScreenText: '30x उधार का ख़तरनाक गणित',
      onScreenTextHinglish: '30X LEVERAGE TRAP',
      highlightWords: ['तीस', 'लाख', '2008'],
    },
  ];

  const seo = buildMultiPlatformSeoPack({
    title,
    summary,
    epic: 'crises',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'U.S. Bankruptcy Court SDNY Anton Valukas Examiner Report (2010)',
    characters: ['wall_street', 'market_crash', 'central_bank'],
    hookLine: hooks[0].spokenLine,
    ctaLoopLine: ctaHi,
  });

  return {
    hookMode: 'replace_scene_1',
    audioBed,
    assetBudgetPolicy: {
      targetAvgBeatSec: 4.2,
      distinctAssetRatio: 0.6,
      maxBrollReuse: 2,
      maxCanvasReuse: 3,
      minReuseGapRatio: 0.2,
    },
    visualStyleAnchor: styleAnchor,
    title,
    titleHinglish,
    epic: 'crises',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'U.S. Bankruptcy Court SDNY Anton Valukas Examiner Report (2010)',
    language: 'hi',
    artStyle: 'cinematic_documentary',
    durationSec: 600,
    totalDurationSec,
    targetMinutes: 10,
    yearTag: '2008',
    aspectRatio: '16:9',
    hookMood: 'strange',
    selectedHookIndex: 0,
    themeId: 'crisis_crimson',
    characters: ['wall_street', 'market_crash', 'central_bank'],
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi:
      'लीवरेज (Leverage): कम पूँजी पर भारी उधार लेकर बड़ा दाँव लगाना। मुनाफ़ा कई गुना बढ़ता है, लेकिन मामूली गिरावट भी पूरी पूँजी समाप्त कर देती है।',
    conceptBreakdownHinglish:
      'Leverage: Kam apni poonji par heavy udhar lekar bada asset khareedna. Profit multiply hota hai, par chhoti girawat bhi poori equity khatam kar deti hai.',
    realFacts: [
      'Lehman Brothers was founded in 1850 in Montgomery, Alabama before expanding into global investment banking.',
      'On September 15, 2008, Lehman Brothers filed Chapter 11 bankruptcy listing roughly $639 billion in assets and $619 billion in debt.',
      'The 2010 court examiner report by Anton Valukas documented Repo 105 transactions used near quarter-ends.',
    ],
    chapters,
    compliance: {
      financialDisclaimerHi: DEFAULT_FINANCIAL_DISCLAIMER_HI,
      financialDisclaimerHinglish: DEFAULT_FINANCIAL_DISCLAIMER_HINGLISH,
      syntheticMediaDisclosure: true,
      alteredOrSyntheticLabel: 'AI-assisted visuals and narration',
    },
    thumbnailConcept: {
      visualScene: 'Dramatic Wall Street dusk architectural corridor with crimson ambient rim lighting',
      imagePrompt: 'Ultra-detailed high-contrast YouTube documentary thumbnail background photograph, towering glass Wall Street skyscraper facade reflected in rain-wet asphalt at storm dusk, deep charcoal negative space on left, moody crimson ambient reflection and dark silhouette of a lone financier on right, brass rim lighting, 35mm anamorphic lens, photorealistic editorial photography, strictly zero text, no words, no letters, no numbers, no logos.',
      headlineHi: '639 अरब डॉलर एक रात में कैसे डूबे?',
      headlineHinglish: '2008: $639B BANK COLLAPSE',
      emotionCue: 'strange',
      colorScheme: 'Deep charcoal black background, sharp crimson accent, warm brass rim light',
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${titleHinglish} | Finance ki files`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${summary}\n\n${ctaHg}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'curated_vault',
  };
}

function buildSecondDemoBlueprint(): MBScriptBlueprint {
  const actScenes: Array<{
    label: string;
    role: MBSceneBeat['role'];
    dur: number;
    hi: string;
    hg: string;
    capHi: string;
    capHg: string;
    cue: string;
    shot: MBShotType;
    motion: MBCameraMotion;
    trans: MBSceneBeat['transition'];
    sfx?: MBSfxTrigger[];
    overlays?: MBSceneOverlays;
  }> = [
    {
      label: 'April 1992 — Dalal Street Halt',
      role: 'hook',
      dur: 24,
      hi: 'अप्रैल उन्नीस सौ बानवे में मुंबई के दलाल स्ट्रीट पर सेंसेक्स चार हजार चार सौ के रिकॉर्ड शिखर पर झूम रहा था — लेकिन किसी को अंदाज़ा नहीं था कि बैंकों की तिजोरी से निकला एक काग़ज़ी पन्ना पूरे भारतीय बाज़ार को हिलाने वाला है।',
      hg: 'April 1992 mein Mumbai ke Dalal Street par Sensex 4,400 ke record peak par jhoom raha tha — par kisi ko andaza nahi tha ki banks ki vault se nikla ek kagazi slip poore Indian market ko hilane wala hai.',
      capHi: 'अप्रैल 1992: 4,400 पर झूमता सेंसेक्स',
      capHg: 'April 1992: Sensex 4,400 Peak',
      cue: 'Vintage Mumbai Dalal Street trading ring with glowing ticker board',
      shot: 'establishing_wide',
      motion: 'zoom_in_punch',
      trans: 'dissolve',
      sfx: [
        { type: 'bass_drop', offsetSec: 0.4, gainDb: -10 },
        { type: 'ticker_tick', offsetSec: 10, gainDb: -17 },
      ],
      overlays: {
        lowerThirds: {
          title: 'Dalal Street Peak',
          subtitle: 'Mumbai • April 1992 • Sensex 4,467',
          sourceTag: 'BSE Historical Archive',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'What Was SLR & Ready Forward Deal',
      role: 'setup',
      dur: 26,
      hi: 'उस दौर में भारत के हर सरकारी और निजी बैंक को अपनी जमा पूँजी का एक बड़ा हिस्सा सरकारी बॉन्ड में रखना अनिवार्य था जिसे एसएलआर कहा जाता था। बैंक आपस में पंद्रह दिन के लिए बॉन्ड गिरवी रखकर नक़दी उधार लेते थे, जिसे रेडी फॉरवर्ड डील कहते थे।',
      hg: 'Us daur mein Bharat ke har bank ko apni deposits ka ek bada hissa government bonds mein rakhna zaroori tha jise SLR kehte the. Banks aapas mein 15 din ke liye bonds girvi rakhkar cash udhar lete the, jise Ready Forward deal kaha jata tha.',
      capHi: 'बैंकों के बीच रेडी फॉरवर्ड बॉन्ड डील',
      capHg: 'Ready Forward Bond Deals',
      cue: 'Archive ledger desk showing Indian Treasury bond certificates and stamp seals',
      shot: 'artifact_detail',
      motion: 'slow_push',
      trans: 'smoothleft',
      sfx: [{ type: 'paper_rustle', offsetSec: 1.5, gainDb: -16 }],
    },
    {
      label: 'The Bank Receipt Loophole',
      role: 'mystery',
      dur: 27,
      hi: 'असली बॉन्ड के बजाय बैंक एक अस्थायी रसीद जारी करते थे — बैंक रिसीट या बीआर। काग़ज़ पर नियम यह था कि एक बैंक दूसरे बैंक को पैसा तभी देगा जब पीछे सरकारी प्रतिभूति मौजूद हो, लेकिन सत्यापन की प्रणाली पूरी तरह मैनुअल रजिस्टरों पर टिकी थी।',
      hg: 'Asli bonds ke bajay banks ek temporary receipt jaari karte the — Bank Receipt ya BR. Rules ke mutabik ek bank doosre ko paisa tabhi deta tha jab peeche government security ho, par verification system poori tarah manual registers par tika tha.',
      capHi: 'मैनुअल रजिस्टर और बैंक रिसीट का खेल',
      capHg: 'Manual Ledger & Bank Receipts',
      cue: 'Close-up of stamped Bank Receipt paper next to fountain pen and ledger book',
      shot: 'artifact_detail',
      motion: 'pan_right',
      trans: 'fade',
      sfx: [{ type: 'paper_rustle', offsetSec: 1.2, gainDb: -15 }],
      overlays: {
        lowerThirds: {
          title: 'Bank Receipt (BR) Loophole',
          subtitle: '15-Day Inter-Bank Receipt Without Instant SGL Check',
          sourceTag: 'RBI Archival Records',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'Brokers Step In As Intermediaries',
      role: 'setup',
      dur: 25,
      hi: 'दो बैंकों के बीच सौदा मिलाने के लिए दलाल मध्यस्थ बनते थे। लेकिन धीरे-धीरे बैंकों ने चेक सीधे दूसरे बैंक के नाम बनाने के बजाय ब्रोकर के व्यक्तिगत खाते में जमा करना शुरू कर दिया, और यहीं से बैंकिंग की नक़दी शेयर बाज़ार में मुड़ने लगी।',
      hg: 'Do banks ke beech deal milane ke liye brokers middlemen bante the. Par dheere-dheere banks ne cheque seedhe doosre bank ke naam banane ke bajay broker ke personal account mein jama karna shuru kar diya, aur yahin se banking cash stock market mein mudne laga.',
      capHi: 'बैंक का पैसा ब्रोकर के खाते में पहुँचा',
      capHg: 'Bank Cash Routed To Broker Accounts',
      cue: 'Corporate executive corridor with briefcases and telephone desk',
      shot: 'duo_confrontation',
      motion: 'pan_left',
      trans: 'wipeleft',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
    },
    {
      label: 'Fake Bank Receipts Without Backing',
      role: 'mystery',
      dur: 28,
      hi: 'जल्द ही कुछ छोटे निजी और सहकारी बैंकों ने बिना किसी असली सरकारी बॉन्ड के कोरी बैंक रिसीट जारी करना शुरू कर दिया। उधार की यह नक़दी पंद्रह दिन के लिए ब्रोकरों को मिल जाती थी, जिसे वे शेयर बाज़ार में चुनिंदा कंपनियों के शेयर खरीदने में झोंक देते थे।',
      hg: 'Jald hi kuch chhote banks ne bina kisi asli government bond ke blank Bank Receipts jaari karna shuru kar diya. Udhar ka yeh cash 15 din ke liye brokers ko mil jata tha, jise woh stock market mein chune hue shares khareedne mein laga dete the.',
      capHi: 'बिना बॉन्ड के कोरी बैंक रिसीट जारी हुईं',
      capHg: 'Unbacked Blank Bank Receipts',
      cue: 'Sovereign bullion vault doors cracked open with papers spilling across stone floor',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'dissolve',
      sfx: [{ type: 'paper_rustle', offsetSec: 1, gainDb: -15 }],
    },
    {
      label: 'Foreign Banks & Call Money Loop',
      role: 'setup',
      dur: 25,
      hi: 'कई विदेशी और घरेलू निजी बैंकों के ट्रेज़री विभाग भी कम अवधि के कॉल मनी बाज़ार से सस्ता पैसा उठाकर पंद्रह दिन के बॉन्ड सौदों में लगाने लगे। काग़ज़ पर यह सुरक्षित इंटर-बैंक लेन-देन दिखता था, लेकिन असल में यही नक़दी ब्रोकरों के माध्यम से सट्टेबाजी को ईंधन दे रही थी।',
      hg: 'Kai videshi aur private banks ke treasury desks bhi call money market se sasta paisa uthakar 15-day bond deals mein lagane lage. Kagaz par yeh safe inter-bank deal dikhti thi, par asal mein yahi cash brokers ke zariye speculation ko fuel de raha tha.',
      capHi: 'इंटर-बैंक कॉल मनी से सट्टे को ईंधन मिला',
      capHg: 'Call Money Fueled Stock Speculation',
      cue: 'Glass corporate banking floor illuminated with evening trading monitors',
      shot: 'establishing_wide',
      motion: 'pan_left',
      trans: 'dissolve',
      sfx: [{ type: 'ticker_tick', offsetSec: 2, gainDb: -17 }],
    },
    {
      label: '1991 Economic Liberalisation Spark',
      role: 'setup',
      dur: 25,
      hi: 'उन्नीस सौ इक्यानवे के आर्थिक सुधारों ने विदेशी और घरेलू निवेशकों में नया उत्साह भरा था। उद्योगों से लाइसेंस राज हट रहा था, कॉर्पोरेट मुनाफ़ा बढ़ने की उम्मीद थी, और हर शहर का मध्यवर्गीय परिवार पहली बार शेयर बाज़ार में पैसा लगाने को बेताब था।',
      hg: '1991 ke economic reforms ne investors mein naya utsah bhara tha. Industries se Licence Raj hat raha tha, corporate profits badhne ki ummeed thi, aur har shehar ka middle-class parivar pehli baar stock market mein paisa lagane ko betaab tha.',
      capHi: '1991 के सुधारों से बाज़ार में नया जोश',
      capHg: '1991 Reforms Ignited Investor Frenzy',
      cue: 'Mumbai skyline rising at golden dawn above coastal financial district',
      shot: 'establishing_wide',
      motion: 'drift_up',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
    },
    {
      label: 'Replacement Cost Theory Fuels Mania',
      role: 'mystery',
      dur: 27,
      hi: 'जब बैंकिंग प्रणाली के हज़ारों करोड़ रुपये एसीसी सीमेंट और अपोलो टायर्स जैसे शेयरों में लगे, तो कीमतें दो सौ रुपये से बढ़कर दस हजार के पार निकल गईं। ऊँचे दामों को सही ठहराने के लिए रिप्लेसमेंट कॉस्ट थ्योरी जैसी नई दलीलें दी जाने लगीं।',
      hg: 'Jab banking system ke hazaron crore rupaye ACC Cement jaise shares mein lage, toh prices 200 rupaye se badhkar 10,000 ke paar nikal gayi. High prices ko justify karne ke liye Replacement Cost Theory jaisi nayi daleelein di jaane lagi.',
      capHi: 'दो सौ का शेयर दस हज़ार के पार पहुँचा',
      capHg: 'Stocks Surged 50x Beyond Fundamentals',
      cue: 'Glass boardroom overlooking stock ticker screens flashing steep green climbs',
      shot: 'hero_portrait',
      motion: 'zoom_in_punch',
      trans: 'smoothleft',
      sfx: [{ type: 'ticker_tick', offsetSec: 2, gainDb: -16 }],
      overlays: {
        dataGraphic: {
          type: 'bar_compare',
          title: 'ACC Cement Rally (1991–92)',
          unit: '₹ Share Price',
          dataPoints: [
            { label: 'Pre-Boom', value: 200 },
            { label: '1992 Peak', value: 10000 },
          ],
          highlightNote: '50x jump detached from fundamentals',
        },
      },
    },
    {
      label: 'Public Sector Surplus Enters Market',
      role: 'setup',
      dur: 25,
      hi: 'कई सार्वजनिक क्षेत्र की कंपनियों ने भी अपने खाली पड़े खज़ाने को अधिक ब्याज पाने के लिए पोर्टफोलियो मैनेजमेंट स्कीमों में लगा दिया। बिना पारदर्शी ऑडिट के यह पैसा फिर उन्हीं ब्रोकरों के पास लौटा और तेजी की आग में घी डालता गया।',
      hg: 'Kai public sector companies ne bhi apne idle cash ko zyada return ke liye Portfolio Management Schemes mein laga diya. Bina transparent audit ke yeh paisa phir unhi brokers ke paas lauta aur rally ki aag mein ghee daalta gaya.',
      capHi: 'सरकारी कंपनियों की नक़दी भी बाज़ार में लगी',
      capHg: 'PSU Surplus Funds Joined The Rally',
      cue: 'Stacked archive ledgers beside gleaming steel vault corridors',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
    },
    {
      label: 'Retail Euphoria Across Small Towns',
      role: 'mystery',
      dur: 25,
      hi: 'मुंबई से लेकर अहमदाबाद, दिल्ली और छोटे कस्बों तक हर अख़बार और नुक्कड़ पर शेयर बाज़ार की चर्चा होने लगी। आम लोगों ने फिक्स्ड डिपॉज़िट तोड़कर, घर के गहने गिरवी रखकर और रिश्तेदारों से उधार लेकर आईपीओ व ऊँचे दाम के शेयर खरीदने शुरू कर दिए।',
      hg: 'Mumbai se lekar Ahmedabad, Delhi aur chhote shehron tak har jagah stock market ki charcha hone lagi. Aam logon ne FD tod kar, gehne girvi rakhkar aur udhar lekar IPOs aur high-price shares khareedna shuru kar diya.',
      capHi: 'आम परिवारों ने बचत और गहने बाज़ार में लगाए',
      capHg: 'Retail Savings Flooded Peak Market',
      cue: 'Crowded Indian urban market street beside vintage stock quote blackboard',
      shot: 'establishing_wide',
      motion: 'slow_push',
      trans: 'fade',
      sfx: [{ type: 'ticker_tick', offsetSec: 1.5, gainDb: -17 }],
    },
    {
      label: 'Sovereign Warning Signs Ignored',
      role: 'mystery',
      dur: 24,
      hi: 'सरकारी बॉन्ड के बाज़ार में एक साधारण दिन के मुकाबले दस गुना अधिक लेन-देन दिखने लगा था। लेकिन रिज़र्व बैंक की सालाना जाँच आने तक हर कोई इस बात से अनजान बना रहा कि एक ही बॉन्ड के बदले कई अलग-अलग बैंकों में रसीदें घूम रही हैं।',
      hg: 'Government bond market mein normal din ke mukable 10x zyada trading dikhne lagi thi. Par RBI ki annual inspection aane tak har koi anjaan bana raha ki ek hi bond ke badle kai alag banks mein receipts ghoom rahi hain.',
      capHi: 'एक ही बॉन्ड पर कई रसीदें घूम रही थीं',
      capHg: 'Multiple Receipts On Single Bonds',
      cue: 'Dimly lit financial archive hallway with stacked red inspection folders',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'fade',
      sfx: [{ type: 'paper_rustle', offsetSec: 1, gainDb: -15 }],
      overlays: {
        dataGraphic: {
          type: 'bar_compare',
          title: 'Bond Market Trading Surge',
          unit: 'x Daily Volume',
          dataPoints: [
            { label: 'Normal Volume', value: 1 },
            { label: '1991–92 Spike', value: 10 },
          ],
          highlightNote: '10x surge masked duplicate receipts',
        },
      },
    },
    {
      label: 'SBI Ledger Reconciliation Discovery',
      role: 'twist',
      dur: 27,
      hi: 'तभी अप्रैल उन्नीस सौ बानवे में स्टेट बैंक ऑफ इंडिया के आंतरिक खाते में छह सौ बाईस करोड़ रुपये का फ़र्क पकड़ा गया। जब पत्रकार सुचेता दलाल ने टाइम्स ऑफ इंडिया में इस रहस्य को उजागर किया, तो पूरे बैंकिंग तंत्र में भूचाल आ गया।',
      hg: 'Tabhi April 1992 mein State Bank of India ke internal accounts mein 622 crore rupaye ka difference pakda gaya. Jab journalist Sucheta Dalal ne Times of India mein is raaz ko expose kiya, toh poore banking system mein bhookamp aa gaya.',
      capHi: 'एसबीआई खाते में 622 करोड़ का फ़र्क मिला',
      capHg: 'SBI Ledger Gap Triggered Exposure',
      cue: 'Midnight newsroom press desk beside glowing archive newspaper headline mockup',
      shot: 'divine_reveal',
      motion: 'zoom_in_punch',
      trans: 'wipeleft',
      sfx: [
        { type: 'bass_drop', offsetSec: 0.8, gainDb: -10 },
        { type: 'paper_rustle', offsetSec: 8, gainDb: -14 },
      ],
      overlays: {
        lowerThirds: {
          title: 'SBI Ledger Gap Exposed',
          subtitle: 'April 1992 • ₹622 Crore Missing Reconciliation',
          sourceTag: 'Janakiraman Committee Report',
          startSec: 1,
          durationSec: 5,
        },
        dataGraphic: {
          type: 'timeline_callout',
          title: 'April 1992 Trigger',
          unit: '₹ Crore',
          dataPoints: [{ label: 'SBI Ledger Gap', value: 622 }],
          highlightNote: 'Unreconciled government bond account',
        },
      },
    },
    {
      label: 'National Housing Bank & Bank Of Karad',
      role: 'twist',
      dur: 26,
      hi: 'जाँच आगे बढ़ी तो नेशनल हाउसिंग बैंक से लेकर बैंक ऑफ कराड और मेट्रोपॉलिटन कोऑपरेटिव बैंक तक के नाम सामने आए। छोटे बैंकों ने अपनी पूँजी से दस गुना अधिक की नक़ली रसीदें जारी कर दी थीं, जिन्हें चुकाने के लिए उनके पास एक भी असली सरकारी बॉन्ड नहीं था।',
      hg: 'Jaanch aage badhi toh National Housing Bank se lekar Bank of Karad aur Metropolitan Cooperative Bank tak ke naam saamne aaye. Chhote banks ne apni capital se 10x zyada fake receipts jaari ki thin, jinke peeche ek bhi asli bond nahi tha.',
      capHi: 'पूँजी से दस गुना नक़ली बैंक रसीदें जारी हुईं',
      capHg: 'Fake Receipts 10x Bigger Than Bank Capital',
      cue: 'Sealed archive bank vault doors stamped with regulatory audit seals',
      shot: 'artifact_detail',
      motion: 'zoom_in_punch',
      trans: 'smoothleft',
      sfx: [{ type: 'gavel', offsetSec: 1.5, gainDb: -13 }],
      overlays: {
        dataGraphic: {
          type: 'bar_compare',
          title: 'Small Bank BR Over-Issuance',
          unit: 'x Capital',
          dataPoints: [
            { label: 'Bank Capital', value: 1 },
            { label: 'Unbacked BRs', value: 10 },
          ],
          highlightNote: 'Issued receipts exceeded equity by 10x',
        },
      },
    },
    {
      label: 'Liquidity Suddenly Freezes Overnight',
      role: 'twist',
      dur: 26,
      hi: 'खबर छपते ही बैंकों ने ब्रोकरों से पंद्रह दिन का उधार तुरंत वापस माँगना शुरू कर दिया। लेकिन सारा पैसा तो ऊँचे दाम के शेयरों में फँसा था — और जब एक साथ करोड़ों के शेयर बिकवाली पर आए, तो बाज़ार में खरीदार ही गायब हो गए।',
      hg: 'Khabar chhapte hi banks ne brokers se 15 din ka udhar turant wapas maangna shuru kar diya. Par saara paisa high-price shares mein phansa tha — aur jab ek saath croreon ke shares bikne aaye, toh market mein buyers hi gayab ho gaye.',
      capHi: 'उधार वापस माँगते ही बाज़ार में खरीदार गायब',
      capHg: 'Liquidity Froze As Banks Demanded Cash',
      cue: 'Chaotic trading floor bathed in crimson crisis light with falling quotes',
      shot: 'dramatic_closeup',
      motion: 'pan_right',
      trans: 'dissolve',
      sfx: [{ type: 'bass_drop', offsetSec: 1, gainDb: -12 }],
    },
    {
      label: 'BSE Settlement Freeze & Panic Selling',
      role: 'reveal',
      dur: 26,
      hi: 'बॉम्बे स्टॉक एक्सचेंज में निपटान चक्र रुक गए क्योंकि काग़ज़ी शेयर सर्टिफिकेट्स में दागी और बेदाग शेयरों की पहचान करना मुश्किल हो गया था। हफ़्तों तक बाज़ार बंद रहा और जब दोबारा खुला तो हर दिन लोअर सर्किट लगते चले गए।',
      hg: 'Bombay Stock Exchange mein settlement cycles ruk gaye kyunki paper share certificates mein tainted shares ki pehchan mushkil ho gayi. Hafton tak market band raha aur jab dobara khula toh har din lower circuits lagte chale gaye.',
      capHi: 'काग़ज़ी शेयर सर्टिफिकेट से सेटलमेंट अटका',
      capHg: 'Paper Shares Froze BSE Settlement',
      cue: 'Empty Dalal Street trading gallery bathed in dramatic dark amber shadow',
      shot: 'dramatic_closeup',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
      sfx: [{ type: 'ticker_tick', offsetSec: 2, gainDb: -16 }],
    },
    {
      label: 'Sensex Plunges Over 45 Percent',
      role: 'reveal',
      dur: 27,
      hi: 'कुछ ही महीनों में सेंसेक्स चार हजार चार सौ सिक्सटी सेवन के शिखर से गिरकर लगभग दो हजार पाँच सौ के नीचे आ गया। जिन छोटे निवेशकों ने घर के गहने बेचकर या उधार लेकर शेयर खरीदे थे, उनकी आधी जीवन भर की बचत धुएँ में उड़ गई।',
      hg: 'Kuch hi mahino mein Sensex 4,467 ke peak se girkar lagbhag 2,500 ke neeche aa gaya. Jin chhote investors ne ghar ke gehne bechkar ya udhar lekar shares khareede the, unki aadhi life savings dhuen mein ud gayi.',
      capHi: 'सेंसेक्स 4,467 से गिरकर 2,500 पर आया',
      capHg: 'Sensex Crashed Over 45 Percent',
      cue: 'Descending red market chart glowing across dark glass exchange atrium',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'fade',
      sfx: [{ type: 'bass_drop', offsetSec: 0.8, gainDb: -10 }],
      overlays: {
        dataGraphic: {
          type: 'line_chart',
          title: '1992 BSE Sensex Crash',
          unit: 'Index Pts',
          dataPoints: [
            { label: 'April 1992 Peak', value: 4467 },
            { label: 'Post-Crash Level', value: 2500 },
          ],
          highlightNote: '>44% crash wiped out leveraged retail wealth',
        },
      },
    },
    {
      label: 'Janakiraman Committee Audit Findings',
      role: 'reveal',
      dur: 26,
      hi: 'रिज़र्व बैंक द्वारा गठित जानकीरमन समिति की रिपोर्ट ने खुलासा किया कि इस घोटाले का कुल आकार चार हजार करोड़ रुपये से अधिक था। कई छोटे बैंक जैसे बैंक ऑफ कराड दिवालिया हो गए और बड़े विदेशी व सरकारी बैंकों पर भारी जुर्माना लगा।',
      hg: 'RBI dwara banayi gayi Janakiraman Committee report ne khulasa kiya ki is scam ka total size 4,000 crore rupaye se zyada tha. Kai chhote banks jaise Bank of Karad band ho gaye aur bade banks par heavy penalties lagi.',
      capHi: 'जानकीरमन समिति ने 4,000 करोड़ उजागर किए',
      capHg: 'Janakiraman Audit: ₹4,000 Cr Scandal',
      cue: 'Official central bank report dossier stamped on marble courtroom bench',
      shot: 'artifact_detail',
      motion: 'slow_push',
      trans: 'smoothleft',
      sfx: [{ type: 'gavel', offsetSec: 1.5, gainDb: -12 }],
      overlays: {
        lowerThirds: {
          title: 'Janakiraman Committee Audit',
          subtitle: 'RBI Investigation • 1992–1993',
          sourceTag: 'Reserve Bank of India',
          startSec: 1,
          durationSec: 5,
        },
        dataGraphic: {
          type: 'timeline_callout',
          title: 'Official Irregularity Estimate',
          unit: '₹ Crore',
          dataPoints: [{ label: 'Identified Gap', value: 4000 }],
          highlightNote: 'Exceeded ₹4,000 Crore across banks',
        },
      },
    },
    {
      label: 'Joint Parliamentary Committee Reforms',
      role: 'reveal',
      dur: 25,
      hi: 'संसद की संयुक्त संसदीय समिति ने महीनों की गवाही के बाद स्पष्ट कहा कि यह केवल एक व्यक्ति की चालाकी नहीं बल्कि बैंकिंग, नियामक और आंतरिक ऑडिट व्यवस्था की सामूहिक विफलता थी। इसी रिपोर्ट ने आधुनिक भारतीय नियामक ढाँचे की नींव रखी।',
      hg: 'Parliament ki Joint Parliamentary Committee ne mahino ki hearing ke baad saaf kaha ki yeh sirf ek insaan ki chaalaki nahi balki banking, regulator aur internal audit system ki failure thi. Isi report ne modern Indian regulatory system ki neev rakhi.',
      capHi: 'संसदीय जाँच ने पूरे बैंकिंग तंत्र को सुधारा',
      capHg: 'Parliamentary Audit Transformed Rules',
      cue: 'Grand stone legislative archive steps illuminated by crisp morning sun',
      shot: 'divine_reveal',
      motion: 'drift_up',
      trans: 'fade',
      sfx: [{ type: 'gavel', offsetSec: 1.2, gainDb: -14 }],
    },
    {
      label: 'SEBI Gets Statutory Enforcement Power',
      role: 'reveal',
      dur: 25,
      hi: 'इस झटके ने भारत के पूँजी बाज़ार को हमेशा के लिए बदल दिया। सेबी को तुरंत वैधानिक अधिकार दिए गए, काग़ज़ी शेयर सर्टिफिकेट खत्म करके इलेक्ट्रॉनिक डीमैट खाते लाए गए, और नेशनल स्टॉक एक्सचेंज की पारदर्शी स्क्रीन ट्रेडिंग शुरू हुई।',
      hg: 'Is jhatke ne Bharat ke capital market ko hamesha ke liye badal diya. SEBI ko turant legal powers mili, paper share certificates khatam karke electronic Demat accounts aaye, aur NSE ki transparent screen trading shuru hui.',
      capHi: 'सेबी को शक्ति और डीमैट युग की शुरुआत',
      capHg: 'Birth Of SEBI Powers & Demat Era',
      cue: 'Modern glowing Mumbai financial tower lit in confident emerald and gold twilight',
      shot: 'divine_reveal',
      motion: 'drift_up',
      trans: 'dissolve',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -14 }],
      overlays: {
        lowerThirds: {
          title: 'Capital Market Reforms',
          subtitle: 'SEBI Statutory Powers • Demat & NSE Screen Trading',
          sourceTag: 'JPC Findings 1993',
          startSec: 1,
          durationSec: 5,
        },
      },
    },
    {
      label: 'Electronic Clearing Replaces Paper BRs',
      role: 'cta',
      dur: 25,
      hi: 'सरकारी बॉन्ड के लेन-देन के लिए रिज़र्व बैंक ने इलेक्ट्रॉनिक सब्सिडियरी जनरल लेजर प्रणाली लागू की, जिससे कोई भी दोहरा या नक़ली बॉन्ड रसीद जारी न कर सके। पारदर्शी निपटान चक्र ने भारत को दुनिया के सबसे सुरक्षित सेटलमेंट बाज़ारों में खड़ा किया।',
      hg: 'Government bonds ke liye RBI ne electronic Subsidiary General Ledger system laagu kiya, taaki koi bhi fake ya duplicate bond receipt na bana sake. Transparent settlement cycles ne Bharat ko duniya ke sabse safe markets mein khada kiya.',
      capHi: 'नक़ली रसीदों पर डिजिटल लेजर से ताला लगा',
      capHg: 'Digital SGL Stopped Duplicate Receipts',
      cue: 'Clean architectural central bank pillars illuminated by warm dawn light',
      shot: 'establishing_wide',
      motion: 'pan_left',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
    },
    {
      label: 'Three Golden Lessons For Investors',
      role: 'cta',
      dur: 26,
      hi: 'हर निवेशक के लिए उन्नीस सौ बानवे का सबसे बड़ा सबक साफ़ है: जब भी बाज़ार में कोई चमत्कारी कहानी बिना कमाई के शेयरों को पचास गुना ऊपर ले जाए, तो रुककर पूछिए कि नक़दी कहाँ से आ रही है। उधार की तेज़ी हमेशा उतनी ही तेज़ी से ढहती है।',
      hg: 'Har investor ke liye 1992 ka sabse bada sabak saaf hai: jab bhi market mein koi story bina earnings ke shares ko 50x upar le jaaye, toh rukkar poochiye ki cash kahan se aa raha hai. Udhar ki rally hamesha utni hi tezi se girti hai.',
      capHi: 'उधार की तेज़ी हमेशा उतनी ही तेज़ी से गिरती है',
      capHg: 'Borrowed Rallies Always Unwind Fast',
      cue: 'Calm gold bullion scale balanced beside archival market chronicle',
      shot: 'hero_portrait',
      motion: 'slow_push',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -16 }],
    },
    {
      label: 'Subscribe For Factual Financial History',
      role: 'cta',
      dur: 22,
      hi: 'इतिहास के इन आर्थिक संकटों का अध्ययन हमें अगली लहर में भावनात्मक जाल से बचाता है। ऐसे ही शोधपरक और तथ्यात्मक बिज़नेस व मार्केट डॉक्यूमेंट्री के लिए Finance ki files को सब्सक्राइब करें और घंटी दबाना न भूलें।',
      hg: 'Itihas ke in economic crises ki study humein agli wave mein emotional trap se bachati hai. Aise hi well-researched business aur market documentaries ke liye Finance ki files ko subscribe zaroor karein.',
      capHi: 'सब्सक्राइब करें Finance ki files',
      capHg: 'Subscribe karein Finance ki files',
      cue: 'Wide Mumbai skyline silhouette transitioning into golden studio seal',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'fade',
      sfx: [{ type: 'whoosh', offsetSec: 1, gainDb: -16 }],
    },
  ];

  const assetPairs: Array<[string, string]> = [
    ['fin_builtin_mumbai_skyline', 'fin_builtin_market_crash'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_currency_archive', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_mumbai_skyline'],
    ['fin_builtin_gold_vault', 'fin_builtin_currency_archive'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_modern_tower'],
    ['fin_builtin_modern_tower', 'fin_builtin_market_crash'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_gold_vault'],
    ['fin_builtin_currency_archive', 'fin_builtin_market_crash'],
    ['fin_builtin_market_crash', 'fin_builtin_mumbai_skyline'],
    ['fin_builtin_market_crash', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_market_crash', 'fin_builtin_currency_archive'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_modern_tower'],
    ['fin_builtin_gold_vault', 'fin_builtin_currency_archive'],
    ['fin_builtin_gold_vault', 'fin_builtin_mumbai_skyline'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_modern_tower'],
  ];

  const audioBed = buildDefaultAudioBedForTheme('dalal_indigo');
  const styleAnchor =
    'Cinematic 1992 Indian financial documentary photography, 35mm archival film grain, midnight Mumbai indigo shadows and warm bullion brass rim glow, strictly zero text, no logos, no watermark.';

  let cursor = 0;
  const scenes: MBSceneBeat[] = actScenes.map((s, idx) => {
    cursor += s.dur;
    const [shotA, shotB] = assetPairs[idx % assetPairs.length];
    const highlights = extractAutoHighlights(s.capHi);
    const roleMood = audioBed.moodArcs?.[s.role] || audioBed.moodArcs?.setup || 'vintage_documentary_strings';
    const v2Plan = buildDemoSceneShots({
      storyPrefix: 'dalal_1992',
      sceneIdx: idx,
      totalScenes: actScenes.length,
      label: s.label,
      role: s.role,
      dur: s.dur,
      cue: s.cue,
      shotA,
      shotB,
      styleNote: styleAnchor,
      overlays: s.overlays,
    });
    const aiPrompts = v2Plan.shots
      .filter((sh) => requiresAiImageGeneration(sh) && Boolean(sh.imagePrompt))
      .map((sh) => sh.imagePrompt!);
    return {
      sceneIndex: idx + 1,
      actId: v2Plan.actId,
      beatIntent: v2Plan.beatIntent,
      label: s.label,
      role: s.role,
      hookShift: s.role === 'twist' || idx === 1,
      durationSec: s.dur,
      narrationLine: s.hi,
      narrationDevanagari: s.hi,
      narrationHinglish: s.hg,
      onScreenCaption: s.capHi,
      onScreenCaptionHinglish: s.capHg,
      captionHighlightWords: highlights,
      visualCue: s.cue,
      characters: ['indian_market', 'central_bank', 'market_crash'],
      shotType: s.shot,
      cameraMotion: s.motion,
      transition: s.trans,
      moodTheme: 'dalal_indigo',
      cropPreset: VALID_CROPS[idx % VALID_CROPS.length],
      imageAssetKey: shotA,
      secondaryImageAssetKey: shotB,
      secondaryCropPreset: VALID_CROPS[(idx + 2) % VALID_CROPS.length],
      imagePrompt: aiPrompts[0] || `Shot A (Primary frame) — ${s.cue}. ${styleAnchor}`,
      secondaryImagePrompt:
        aiPrompts[1] ||
        `Shot B (Cutaway detail) — Close-up secondary angle for "${s.label}": vintage 1992 Dalal Street archival texture, brass desk lamp light, dramatic shallow depth of field, clean frame, strictly zero text, no logos, no watermark.`,
      shots: v2Plan.shots,
      audioCues: {
        bgmMood: roleMood,
        sfxTriggers: s.sfx || [{ type: 'whoosh', offsetSec: 1, gainDb: -15 }],
        emphasisWords: highlights,
      },
      overlays: s.overlays || {},
    };
  });

  const totalDurationSec = cursor;
  const chapters = buildChaptersFromScenes(scenes);
  const title = '1992 Dalal Street Crisis: बैंक रिसीट के काग़ज़ ने 4,000 करोड़ का तूफ़ान कैसे खड़ा किया?';
  const titleHinglish = '1992 Dalal Street Crisis: Bank Receipt loophole ne ₹4,000 Crore ka storm kaise khada kiya?';
  const summary =
    'A factual Hindi & Hinglish documentary examining Ready Forward bond deals, unbacked Bank Receipts (BRs), the 1992 Sensex crash, Janakiraman Committee findings, and SEBI/Demat reforms.';
  const ctaHi = 'ऐसे ही तथ्यात्मक आर्थिक और बिज़नेस डॉक्यूमेंट्री के लिए Finance ki files को सब्सक्राइब करें।';
  const ctaHg = 'Aise hi factual financial documentaries ke liye Finance ki files ko subscribe karein.';

  const hooks: MBHookOption[] = [
    {
      index: 0,
      mood: 'strange',
      label: 'Bank Receipt Paper Cold Open',
      spokenLine: actScenes[0].hi,
      spokenDevanagari: actScenes[0].hi,
      spokenHinglish: actScenes[0].hg,
      onScreenText: 'एक काग़ज़ ने बाज़ार हिलाया',
      onScreenTextHinglish: '1992: ONE SLIP SHOOK DALAL STREET',
      highlightWords: ['1992', 'सेंसेक्स', 'दलाल'],
    },
    {
      index: 1,
      mood: 'twist',
      label: 'SBI 622 Crore Audit Twist',
      spokenLine:
        'अप्रैल उन्नीस सौ बानवे में एक सरकारी बैंक के रजिस्टर में छह सौ बाईस करोड़ रुपये का फ़र्क पकड़ा गया — और दो महीने में भारत का पूरा शेयर बाज़ार आधा रह गया।',
      spokenDevanagari:
        'अप्रैल उन्नीस सौ बानवे में एक सरकारी बैंक के रजिस्टर में छह सौ बाईस करोड़ रुपये का फ़र्क पकड़ा गया — और दो महीने में भारत का पूरा शेयर बाज़ार आधा रह गया।',
      spokenHinglish:
        'April 1992 mein ek sarkari bank ke register mein 622 crore ka difference pakda gaya — aur 2 mahine mein India ka poora stock market aadha reh gaya.',
      onScreenText: '622 करोड़ का गुमशुदा लेजर',
      onScreenTextHinglish: 'THE ₹622 CR LEDGER GAP',
      highlightWords: ['622', 'करोड़', 'बाज़ार'],
    },
  ];

  const seo = buildMultiPlatformSeoPack({
    title,
    summary,
    epic: 'india',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'RBI Janakiraman Committee Report & Joint Parliamentary Committee Findings (1992-1993)',
    characters: ['indian_market', 'central_bank', 'market_crash'],
    hookLine: hooks[0].spokenLine,
    ctaLoopLine: ctaHi,
  });

  return {
    hookMode: 'replace_scene_1',
    audioBed,
    assetBudgetPolicy: {
      targetAvgBeatSec: 4.2,
      distinctAssetRatio: 0.6,
      maxBrollReuse: 2,
      maxCanvasReuse: 3,
      minReuseGapRatio: 0.2,
    },
    visualStyleAnchor: styleAnchor,
    title,
    titleHinglish,
    epic: 'india',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'RBI Janakiraman Committee Report & Joint Parliamentary Committee Findings (1992-1993)',
    language: 'hi',
    artStyle: 'cinematic_documentary',
    durationSec: 540,
    totalDurationSec,
    targetMinutes: 9,
    yearTag: '1992',
    aspectRatio: '16:9',
    hookMood: 'strange',
    selectedHookIndex: 0,
    themeId: 'dalal_indigo',
    characters: ['indian_market', 'central_bank', 'market_crash'],
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi:
      'बैंक रिसीट (BR): बॉन्ड सौदों के बीच जारी अस्थायी रसीद। बिना असली सरकारी प्रतिभूति के रसीद जारी होने से उधार का पैसा शेयर बाज़ार में चला गया।',
    conceptBreakdownHinglish:
      'Bank Receipt (BR): Bond deals ke beech jaari temporary receipt. Bina asli government security ke blank receipts jaari hone se bank cash stock market mein gaya.',
    realFacts: [
      'In April 1992, the State Bank of India uncovered a ₹622 crore reconciliation discrepancy in government securities transactions.',
      'The RBI Janakiraman Committee documented irregularities exceeding ₹4,000 crore across Bank Receipts and Ready Forward deals.',
      'Following the crisis, SEBI gained statutory powers, NSE launched electronic trading, and India adopted Demat settlement.',
    ],
    chapters,
    compliance: {
      financialDisclaimerHi: DEFAULT_FINANCIAL_DISCLAIMER_HI,
      financialDisclaimerHinglish: DEFAULT_FINANCIAL_DISCLAIMER_HINGLISH,
      syntheticMediaDisclosure: true,
      alteredOrSyntheticLabel: 'AI-assisted visuals and narration',
    },
    thumbnailConcept: {
      visualScene: 'Vintage Mumbai Dalal Street stone architecture at moody indigo dusk with crimson ambient light',
      imagePrompt: 'Ultra-detailed high-contrast YouTube documentary thumbnail background photograph, vintage 1992 Mumbai Dalal Street sandstone colonnade at moody indigo dusk, deep uncluttered obsidian negative space on left, warm brass desk lamp illuminating gleaming gold coins and dark mahogany wood on right with dramatic crimson rim light reflection, 35mm documentary film grain, photorealistic editorial photography, strictly zero text, no words, no letters, no numbers, no logos.',
      headlineHi: '1992 में बाज़ार आधा क्यों हुआ?',
      headlineHinglish: '1992: ₹4,000 CR BANK RECEIPT CRISIS',
      emotionCue: 'strange',
      colorScheme: 'Deep indigo slate background, bullion gold accent, crimson crisis rim light',
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${titleHinglish} | Finance ki files`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${summary}\n\n${ctaHg}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'curated_vault',
  };
}

export function buildDemoJsonPackage(): string {
  const story1 = buildJsonBlueprintPayload(build10MinDemoBlueprint(), 'edge_neural_madhur', 'lehman_2008_story_1');
  const story2 = buildJsonBlueprintPayload(buildSecondDemoBlueprint(), 'edge_neural_madhur', 'dalal_street_1992_story_2');
  const bundle = {
    schemaVersion: DEMO_JSON_SCHEMA_VERSION,
    note: 'Multi-Story Documentary Batch (Schema v2.0). Replace or remove demo stories inside "stories" (up to 500 per file). Supports variable-length scene.shots[] mixing broll_ai, SVG ledger_canvas/data_card/comparison_card (with onScreenDelta on repeats), and signature_anchor callbacks, governed by assetBudgetPolicy & visualStyleAnchor.',
    stories: [story1, story2],
  };
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

export function buildDemoUnifiedCsv(): string {
  return exportBlueprintToCsv(build10MinDemoBlueprint(), 'lehman_2008_demo_10min', 'edge_neural_madhur');
}

export function buildDemoHooksCsv(): string {
  const headers = [
    'hook_mood',
    'epic',
    'label',
    'spoken_hi',
    'spoken_hg',
    'on_screen_text',
    'on_screen_text_hinglish',
    'highlight_words',
  ];
  const rows: Array<Record<string, unknown>> = [
    {
      hook_mood: 'question',
      epic: 'empires',
      label: 'Invisible Compounding Question',
      spoken_hi: 'आख़िर हर सौ में से नब्बे व्यवसायों के बंद होने के बाद भी कुछ परिवार तीन पीढ़ियों तक अपनी दौलत कैसे बचा लेते हैं?',
      spoken_hg: 'Aakhir har 100 mein se 90 businesses band hone ke baad bhi kuch families 3 generations tak apni wealth kaise bacha leti hain?',
      on_screen_text: '3 पीढ़ियों तक दौलत कैसे टिकती है?',
      on_screen_text_hinglish: '3 GENERATIONS WEALTH SECRET',
      highlight_words: 'तीन | पीढ़ियों | दौलत',
    },
    {
      hook_mood: 'twist',
      epic: 'crises',
      label: 'Quiet Balance Sheet Twist',
      spoken_hi: 'बड़ी कंपनियाँ अख़बार की सुर्ख़ियों में नहीं, बल्कि अपनी बैलेंस शीट के फ़ुटनोट में छिपे छोटे क़र्ज़ से टूटती हैं।',
      spoken_hg: 'Badi companies newspaper headlines mein nahi, balki apni balance sheet ke footnotes mein chhipe chhote debt se tootti hain.',
      on_screen_text: 'असली ख़तरा फ़ुटनोट में छिपा था',
      on_screen_text_hinglish: 'HIDDEN IN THE FOOTNOTES',
      highlight_words: 'बैलेंस | शीट | क़र्ज़',
    },
    {
      hook_mood: 'emotional',
      epic: 'india',
      label: 'Middle Class Savings Hook',
      spoken_hi: 'भारत में लाखों परिवार पूरी ज़िंदगी मेहनत से बचत करते हैं — फिर भी महंगाई चुपचाप उनकी आधी क्रय शक्ति क्यों खा जाती है?',
      spoken_hg: 'Bharat mein lakhon parivar poori zindagi mehnat se savings karte hain — phir bhi inflation chupchap unki aadhi purchasing power kyun kha jaata hai?',
      on_screen_text: 'बचत के बावजूद पैसा कम क्यों पड़ता है?',
      on_screen_text_hinglish: 'SAVINGS VS SILENT INFLATION',
      highlight_words: 'महंगाई | बचत | शक्ति',
    },
    {
      hook_mood: 'strange',
      epic: 'crises',
      label: '1971 Currency Turning Point',
      spoken_hi: '15 अगस्त 1971 की एक शाम दुनिया की हर काग़ज़ी मुद्रा का सोने से नाता हमेशा के लिए तोड़ दिया गया — और आधुनिक महंगाई का दौर वहीं से शुरू हुआ।',
      spoken_hg: '15 August 1971 ki ek shaam duniya ki har paper currency ka gold se rishta hamesha ke liye tod diya gaya — aur modern inflation wahin se shuru hui.',
      on_screen_text: '1971: जब सोना और पैसा अलग हुए',
      on_screen_text_hinglish: '1971: END OF GOLD STANDARD',
      highlight_words: '1971 | सोने | मुद्रा',
    },
    {
      hook_mood: 'enthusiastic',
      epic: 'india',
      label: 'Boring Business Moat',
      spoken_hi: 'चमकदार स्टार्टअप नहीं, बल्कि एक सादी भारतीय कंपनी ने बिना शोर मचाए चालीस साल में अपने निवेशकों के पैसे सौ गुना से अधिक बढ़ा दिए।',
      spoken_hg: 'Flashy startup nahi, balki ek simple Indian company ne bina shor machaye 40 saal mein apne investors ka paisa 100x se zyada badha diya.',
      on_screen_text: 'शांत व्यवसाय का 100x रहस्य',
      on_screen_text_hinglish: 'THE SILENT 100X MOAT',
      highlight_words: 'चालीस | सौ | गुना',
    },
    {
      hook_mood: 'connection',
      epic: 'empires',
      label: 'History Rhymes Connection',
      spoken_hi: '1720 का साउथ सी बबल हो या 2000 का डॉट-कॉम क्रैश — हर सदी में तकनीक बदलती है, लेकिन इंसान का लालच बिलकुल एक जैसा रहता है।',
      spoken_hg: '1720 ka South Sea Bubble ho ya 2000 ka Dot-Com Crash — har sadi mein technology badalti hai, par insaan ka greed bilkul ek jaisa rehta hai.',
      on_screen_text: '300 साल बाद भी वही लालच',
      on_screen_text_hinglish: '300 YEARS, SAME HUMAN GREED',
      highlight_words: '1720 | 2000 | लालच',
    },
  ];
  return serializeCsvRecords(headers, rows);
}
