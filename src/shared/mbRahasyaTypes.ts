import { MB_EXTRA_CHARACTERS } from './mbExtraCharacters';
import type { StoryImageReadinessReport } from './storyImageReadiness';

export type MBEpic = 'empires' | 'crises' | 'india';

export type MBPillar =
  | 'billionaire_stories'
  | 'corporate_empires'
  | 'wealth_and_power'
  | 'money_psychology'
  | 'middle_class_money'
  | 'startups_entrepreneurs'
  | 'scams_and_frauds'
  | 'market_crashes'
  | 'banking_and_currency'
  | 'generational_wealth'
  | 'corporate_wars'
  | 'rags_to_riches'
  | 'india_finance'
  | 'financial_history'
  | 'hidden_money_truths';

export type MBHookMood =
  | 'emotional'
  | 'enthusiastic'
  | 'strange'
  | 'question'
  | 'twist'
  | 'connection';

export type MBDurationSec = 60 | 90 | 120 | 420 | 480 | 540 | 600 | 660 | 720 | 900 | 1080 | 1200;

export type MBVideoAspectRatio = '16:9' | '9:16';

export type MBRenderMode = 'fast' | 'cinema' | 'cinema_720';

export type MBSourceType =
  | 'public_filing'
  | 'historical_archive'
  | 'central_bank_record'
  | 'investigative_report';

export type MBShotType =
  | 'establishing_wide'
  | 'hero_portrait'
  | 'dramatic_closeup'
  | 'duo_confrontation'
  | 'action_midshot'
  | 'divine_reveal'
  | 'artifact_detail';

export type MBCameraMotion =
  | 'zoom_in_punch'
  | 'slow_push'
  | 'pull_out_reveal'
  | 'pan_left'
  | 'pan_right'
  | 'drift_up';

export type MBTransition = 'fade' | 'fadeblack' | 'dissolve' | 'wipeleft' | 'smoothleft';

export type MBHudVariant =
  | 'editorial_minimal'
  | 'archival_dossier'
  | 'modern_terminal'
  | 'classic_cinema';

export const MB_HUD_VARIANTS: MBHudVariant[] = [
  'editorial_minimal',
  'archival_dossier',
  'modern_terminal',
  'classic_cinema',
];

export type MBCropPreset =
  | 'full'
  | 'closeup_top'
  | 'closeup_center'
  | 'closeup_left'
  | 'closeup_right'
  | 'detail_zoom'
  | 'pan_frame_left'
  | 'pan_frame_right';

export type MBMoodThemeId =
  | 'wallstreet_obsidian'
  | 'bullion_amber'
  | 'crisis_crimson'
  | 'reserve_emerald'
  | 'dalal_indigo'
  | 'archive_slate';

export type MBVoiceId =
  | 'maya2_tts'
  | 'gemini_narration_charon'
  | 'gemini_narration_fenrir'
  | 'gemini_narration_orus'
  | 'gemini_narration_kore'
  | 'gemini_narration_aoede'
  | 'gemini_narration_lite'
  | 'edge_neural_madhur'
  | 'edge_neural_swara'
  | 'google_tts'
  | 'mithi_v2_flash';

export type MBNarrationStyleId =
  | 'epic_mystery'
  | 'emotional_storyteller'
  | 'intense_thriller'
  | 'calm_scholar'
  | 'dramatic_trailer';

export interface MBNarrationStyleSpec {
  id: MBNarrationStyleId;
  label: string;
  shortHint: string;
  baseDirection: string;
}

export const MB_NARRATION_STYLES: MBNarrationStyleSpec[] = [
  {
    id: 'epic_mystery',
    label: 'Investigative Documentary',
    shortHint: 'Measured authority, suspense pauses, journalistic gravity',
    baseDirection:
      'Deep, calm, authoritative financial documentary narrator speaking natural Devanagari Hindi or crisp Indian Hinglish. Rich clarity, measured pauses before major figures and twists, Bloomberg/ColdFusion documentary tone.',
  },
  {
    id: 'emotional_storyteller',
    label: 'Human Story Narrator',
    shortHint: 'Warm empathy for founder struggles and middle-class stories',
    baseDirection:
      'Deeply empathetic documentary storyteller speaking natural Hindi or Hinglish with genuine warmth on struggle, sacrifice, and turning points.',
  },
  {
    id: 'intense_thriller',
    label: 'Crisis & Scam Thriller',
    shortHint: 'Sharp pacing, urgent countdown energy, high tension',
    baseDirection:
      'Gripping investigative thriller host narrating market crashes and financial frauds with sharp contrast between whispered reveals and crisp factual punch.',
  },
  {
    id: 'calm_scholar',
    label: 'Economics Explainer',
    shortHint: 'Crystal-clear breakdown of complex finance concepts',
    baseDirection:
      'Calm, trustworthy economics professor explaining banking, inflation, debt, and monetary systems clearly in accessible Hindi/Hinglish with zero jargon.',
  },
  {
    id: 'dramatic_trailer',
    label: 'Cinematic Cold Open',
    shortHint: 'High-scale documentary intro for first 45 seconds',
    baseDirection:
      'Commanding cinematic documentary narrator delivering a high-stakes cold open with deliberate silence beats and grounded factual gravity.',
  },
];

export const MB_NARRATION_STYLE_MAP: Record<MBNarrationStyleId, MBNarrationStyleSpec> = Object.fromEntries(
  MB_NARRATION_STYLES.map((s) => [s.id, s])
) as Record<MBNarrationStyleId, MBNarrationStyleSpec>;

export interface MBVoiceCatalogItem {
  id: MBVoiceId;
  label: string;
  hint: string;
  engine: 'maya2_tts' | 'gemini_tts' | 'gemini_lite_tts' | 'edge_neural' | 'google_tts';
  geminiVoice?: 'Charon' | 'Fenrir' | 'Orus' | 'Kore' | 'Aoede' | 'Puck' | 'Zephyr';
  isHumanNarration: boolean;
}

export const MB_VOICE_CATALOG: MBVoiceCatalogItem[] = [
  {
    id: 'maya2_tts',
    label: 'Custom TTS API (Primary)',
    hint: 'Your configured TTS endpoint with automatic Neural backup',
    engine: 'maya2_tts',
    isHumanNarration: true,
  },
  {
    id: 'edge_neural_madhur',
    label: 'Madhur Neural Hindi (Deep Male · Backup)',
    hint: 'No API key needed · hi-IN-MadhurNeural · Free backup voice',
    engine: 'edge_neural',
    isHumanNarration: false,
  },
  {
    id: 'edge_neural_swara',
    label: 'Swara Neural Hindi (Female · Backup)',
    hint: 'No API key needed · hi-IN-SwaraNeural · Free backup voice',
    engine: 'edge_neural',
    isHumanNarration: false,
  },
  {
    id: 'google_tts',
    label: 'Google Hindi TTS (Emergency Backup)',
    hint: 'Lightweight backup voice',
    engine: 'google_tts',
    isHumanNarration: false,
  },
];

export const MB_VOICE_CATALOG_MAP: Record<string, MBVoiceCatalogItem> = Object.fromEntries(
  MB_VOICE_CATALOG.map((v) => [v.id, v])
);

export const MB_ZERO_AI_VOICE_CATALOG: MBVoiceCatalogItem[] = MB_VOICE_CATALOG;

export function isGeminiNarrationVoice(voiceId: MBVoiceId | string | undefined): boolean {
  return Boolean(voiceId && String(voiceId).startsWith('gemini_narration_'));
}

export function isMaya2Voice(voiceId: MBVoiceId | string | undefined): boolean {
  return voiceId === 'maya2_tts' || voiceId === 'mithi_v2_flash';
}

function cleanCaptionBeatEdges(beat: string): string {
  return beat
    .replace(/^[\s—–\-.,;:]+/, '')
    .replace(/[\s—–\-,:;]+$/, '')
    .trim();
}

const HIGHLIGHT_STOP_WORDS = new Set([
  'में', 'से', 'के', 'की', 'का', 'को', 'पर', 'ने', 'और', 'या', 'तो', 'कि', 'भी', 'ही',
  'जो', 'यह', 'वह', 'इस', 'उस', 'एक', 'जब', 'तब', 'क्यों', 'अगर', 'यदि', 'लेकिन', 'मगर',
  'है', 'हैं', 'था', 'थी', 'थे', 'हो', 'हुआ', 'हुई', 'हुए', 'गया', 'गई', 'गए', 'किया',
  'तक', 'द्वारा', 'लिए', 'साथ', 'बिना', 'बाद', 'पहले', 'नीचे', 'ऊपर', 'वाला', 'वाली', 'वाले',
  'in', 'of', 'to', 'for', 'and', 'or', 'the', 'a', 'an', 'with', 'by', 'from', 'on', 'at', 'is', 'was', 'are', 'were',
]);

export function sanitizeHighlightWords(words: string[] | undefined): string[] {
  if (!Array.isArray(words)) return [];
  return Array.from(
    new Set(
      words
        .map((w) => String(w || '').replace(/^[\s.,;:!?—–\-'"“”‘’()[\]{}]+|[\s.,;:!?—–\-'"“”‘’()[\]{}]+$/g, '').trim())
        .filter((w) => {
          if (!/[\p{L}\p{N}]/u.test(w)) return false;
          const lower = w.toLowerCase();
          if (HIGHLIGHT_STOP_WORDS.has(lower)) return false;
          if (/^\d+$/.test(lower)) return true;
          return w.length >= 2;
        })
    )
  );
}

const DANGLING_HINDI_END_WORDS = new Set([
  'में', 'से', 'के', 'की', 'का', 'को', 'पर', 'ने', 'और', 'या', 'तो', 'कि', 'भी', 'ही',
  'जो', 'यह', 'वह', 'इस', 'उस', 'एक', 'जब', 'तब', 'क्यों', 'अगर', 'यदि', 'लेकिन', 'मगर',
  'परंतु', 'जबकि', 'क्योंकि', 'तक', 'द्वारा', 'लिए', 'साथ', 'बिना', 'बाद', 'पहले', 'नीचे', 'ऊपर',
  'in', 'of', 'to', 'for', 'and', 'or', 'the', 'a', 'an', 'with', 'by', 'from', 'on', 'at', 'is', 'was',
]);

export function normalizeBrandMentions(text: string): string {
  return String(text || '')
    .replace(/\bFinancial\s+Documentary\s+Studio\b/gi, 'Finance ki files')
    .replace(/\bArth\s+Rahasya\b/gi, 'Finance ki files')
    .replace(/अर्थ\s+रहस्य/g, 'Finance ki files');
}

const PROTECTED_PHRASES: Array<[RegExp, string]> = [
  [/Finance\s+ki\s+files/gi, 'Finance\u00A0ki\u00A0files'],
  [/अर्थ\s+रहस्य/g, 'अर्थ\u00A0रहस्य'],
  [/फ़ूड\s+कोर्ट/g, 'फ़ूड\u00A0कोर्ट'],
  [/फूड\s+कोर्ट/g, 'फूड\u00A0कोर्ट'],
  [/सरल\s+शब्दों\s+में/g, 'सरल\u00A0शब्दों\u00A0में'],
  [/कॉस्ट\s+शिफ्टिंग/g, 'कॉस्ट\u00A0शिफ्टिंग'],
  [/बैंक\s+ऑफ़\s+इंग्लैंड/g, 'बैंक\u00A0ऑफ़\u00A0इंग्लैंड'],
  [/बैंक\s+ऑफ़\s+इंडिया/g, 'बैंक\u00A0ऑफ़\u00A0इंडिया'],
  [/भारतीय\s+रिज़र्व\s+बैंक/g, 'भारतीय\u00A0रिज़र्व\u00A0बैंक'],
  [/केंद्रीय\s+बैंक/g, 'केंद्रीय\u00A0बैंक'],
  [/बैंक\s+रसीद/g, 'बैंक\u00A0रसीद'],
  [/शेयर\s+बाज़ार/g, 'शेयर\u00A0बाज़ार'],
  [/स्टॉक\s+मार्केट/g, 'स्टॉक\u00A0मार्केट'],
  [/म्यूचुअल\s+फंड/g, 'म्यूचुअल\u00A0फंड'],
  [/सब्सक्राइब\s+करें/g, 'सब्सक्राइब\u00A0करें'],
  [/के\s+डर\s+से/g, 'के\u00A0डर\u00A0से'],
  [/के\s+लिए/g, 'के\u00A0लिए'],
  [/\bWall\s+Street\b/gi, 'Wall\u00A0Street'],
  [/\bFederal\s+Reserve\b/gi, 'Federal\u00A0Reserve'],
  [/\bReserve\s+Bank\b/gi, 'Reserve\u00A0Bank'],
  [/\bcost\s+shifting\b/gi, 'cost\u00A0shifting'],
  [/\bfood\s+court\b/gi, 'food\u00A0court'],
  [/\bIKEA\s+Store\b/gi, 'IKEA\u00A0Store'],
];

const NUMERIC_UNIT_GROUP_RE =
  /([₹$€£]?\d[\d.,]*)\s+(करोड़|लाख|अरब|खरब|हज़ार|हजार|मिलियन|बिलियन|ट्रिलियन|प्रतिशत|घंटे|घंटों|दिन|साल|सालों|billion|million|trillion|crore|lakh|percent|hours?|days?|years?)(?:\s+(डॉलर|रुपये|रुपए|dollars?|rupees?))?/gi;

function protectCaptionPhrases(text: string): string {
  let out = text;
  for (const [re, replacement] of PROTECTED_PHRASES) {
    out = out.replace(re, replacement);
  }
  out = out.replace(NUMERIC_UNIT_GROUP_RE, (_m, num: string, unit: string, curr?: string) =>
    curr ? `${num}\u00A0${unit}\u00A0${curr}` : `${num}\u00A0${unit}`
  );
  return out;
}

function unprotectCaptionPhrases(text: string): string {
  return text.replace(/\u00A0/g, ' ');
}

function cleanWordForEdgeCheck(word: string): string {
  return unprotectCaptionPhrases(word)
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    .toLowerCase()
    .trim();
}

const HINDI_POSTPOSITIONS = new Set([
  'में', 'से', 'के', 'की', 'का', 'को', 'पर', 'ने', 'तक', 'लिए', 'द्वारा', 'है', 'हैं', 'था', 'थी', 'थे', 'हो', 'ही', 'भी',
]);

const HINDI_MODIFIERS_KEEP_WITH_NEXT = new Set([
  'एक', 'दो', 'तीन', 'चार', 'पाँच', 'पांच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह',
  'चौदह', 'पंद्रह', 'बीस', 'तीस', 'चालीस', 'पचास', 'सौ', 'हज़ार', 'हजार', 'लाख', 'करोड़', 'अरब',
  'ऐसे', 'ऐसी', 'ऐसा', 'इस', 'उस', 'इन', 'उन', 'यह', 'वह', 'ये', 'वे', 'कई', 'कुछ', 'सभी', 'हर',
  'अपने', 'अपनी', 'अपना', 'उनके', 'उनकी', 'उनका', 'इसके', 'इसकी', 'इसका', 'तेज़ी', 'तेजी',
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'every', 'some', 'many', 'such', 'one', 'two', 'three',
]);

const CLAUSE_BREAK_BEFORE_WORDS = new Set([
  'लेकिन', 'परंतु', 'मगर', 'क्योंकि', 'जिससे', 'जबकि', 'ताकि', 'हालांकि', 'हालाँकि', 'अतः', 'इसलिए',
  'बल्कि', 'तथापि', 'फिर', 'और', 'तो', 'या', 'कि',
]);

function splitLongClauseByConjunction(clause: string, maxWordsPerBeat: number): string[] {
  const rawTokens = clause.split(/ +/).filter(Boolean);
  if (rawTokens.length <= maxWordsPerBeat + 1) return [clause];

  const segments: string[] = [];
  let start = 0;
  for (let i = 3; i < rawTokens.length - 2; i++) {
    const clean = cleanWordForEdgeCheck(rawTokens[i]);
    if (!CLAUSE_BREAK_BEFORE_WORDS.has(clean)) continue;
    const isStrongBreak =
      clean !== 'और' && clean !== 'तो' && clean !== 'या' && clean !== 'कि';
    // Break on strong conjunctions (>=3 words left & right), or on softer 'और/तो/कि/या' when clause is long
    if (isStrongBreak || (i - start >= Math.max(3, maxWordsPerBeat - 2) && rawTokens.length - i >= 3)) {
      segments.push(rawTokens.slice(start, i).join(' '));
      start = i;
    }
  }
  segments.push(rawTokens.slice(start).join(' '));
  return segments.map((s) => s.trim()).filter(Boolean);
}

function chunkClauseTokens(tokens: string[], maxWordsPerBeat: number): string[] {
  if (tokens.length === 0) return [];
  if (tokens.length <= maxWordsPerBeat + 1) {
    return [unprotectCaptionPhrases(tokens.join(' '))];
  }
  const chunks: string[] = [];
  let start = 0;
  while (start < tokens.length) {
    const remaining = tokens.length - start;
    if (remaining <= maxWordsPerBeat + 1) {
      chunks.push(unprotectCaptionPhrases(tokens.slice(start).join(' ')));
      break;
    }
    let end = Math.min(tokens.length - 1, start + maxWordsPerBeat);
    // Avoid starting the next chunk with a Hindi postposition or connector ("के लिए", "में", "को")
    const nextClean = cleanWordForEdgeCheck(tokens[end] || '');
    const nextFirstWord = cleanWordForEdgeCheck(unprotectCaptionPhrases(tokens[end] || '').split(' ')[0] || '');
    if (
      (HINDI_POSTPOSITIONS.has(nextClean) || HINDI_POSTPOSITIONS.has(nextFirstWord)) &&
      end + 1 < tokens.length
    ) {
      end += 1;
      if (tokens.length - end === 1) {
        end = tokens.length;
      }
    }
    // Avoid ending the current chunk on a dangling conjunction, preposition, postposition, or determiner/number modifier
    let lastClean = cleanWordForEdgeCheck(tokens[end - 1] || '');
    let safety = 0;
    while (
      safety < 2 &&
      end < tokens.length &&
      end - start > 2 &&
      (DANGLING_HINDI_END_WORDS.has(lastClean) ||
        HINDI_POSTPOSITIONS.has(lastClean) ||
        HINDI_MODIFIERS_KEEP_WITH_NEXT.has(lastClean))
    ) {
      end -= 1;
      lastClean = cleanWordForEdgeCheck(tokens[end - 1] || '');
      safety++;
    }
    // Avoid splitting off a trailing adverb/verb pair like "तेज़ी से सिमट" -> prefer clean phrase boundary
    if (end < tokens.length && cleanWordForEdgeCheck(tokens[end - 1] || '') === 'से' && end - 2 >= start && cleanWordForEdgeCheck(tokens[end - 2] || '') === 'तेज़ी') {
      if (end + 1 <= tokens.length && tokens.length - (end + 1) !== 1) {
        end += 1;
      }
    }
    // Never leave a lonely 1-word tail at the end of a clause
    if (tokens.length - end === 1 && end - start >= 2) {
      end -= 1;
    }
    chunks.push(unprotectCaptionPhrases(tokens.slice(start, end).join(' ')));
    start = end;
  }
  return chunks;
}

export function splitCaptionIntoBeats(text: string, maxWordsPerBeat = 5, maxBeats = 6): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const limitBeats = Math.max(1, Math.min(80, Math.round(maxBeats)));
  const protectedText = protectCaptionPhrases(cleaned);

  // First split strictly along natural Hindi/English sentence & punctuation clause boundaries
  const rawClauseParts = protectedText
    .split(/(?<=[।!?—–:;])\s+|\s+[—–]\s+|(?<=,)\s+/)
    .map((p) => cleanCaptionBeatEdges(p))
    .filter(Boolean);

  // Then split long clauses cleanly before Hindi conjunctions (लेकिन, जिससे, क्योंकि, और, तो, कि)
  const clauseParts = rawClauseParts.flatMap((part) =>
    splitLongClauseByConjunction(part, Math.max(3, maxWordsPerBeat))
  );

  const beats: string[] = [];
  for (const clause of clauseParts) {
    const tokens = clause.split(/ +/).filter(Boolean);
    const subChunks = chunkClauseTokens(tokens, Math.max(3, maxWordsPerBeat));
    beats.push(...subChunks);
  }

  // Merge any tiny 1-3 word orphan fragment OR postposition-starting short orphan tail into its neighbor
  for (let i = beats.length - 1; i >= 0; i--) {
    const words = beats[i].split(/\s+/).filter(Boolean);
    const firstClean = cleanWordForEdgeCheck(words[0] || '');
    const neighborLen =
      i > 0
        ? beats[i - 1].split(/\s+/).filter(Boolean).length
        : i + 1 < beats.length
          ? beats[i + 1].split(/\s+/).filter(Boolean).length
          : 0;
    const isShortOrphan =
      words.length === 1 ||
      (i > 0 && words.length <= 4 && HINDI_POSTPOSITIONS.has(firstClean)) ||
      (words.length <= 2 && neighborLen + words.length <= maxWordsPerBeat + 5) ||
      (words.length === 3 && neighborLen + words.length <= maxWordsPerBeat + 3);
    if (isShortOrphan && beats.length > 1) {
      if (i > 0) {
        beats[i - 1] = `${beats[i - 1]} ${beats[i]}`.trim();
        beats.splice(i, 1);
      } else {
        beats[1] = `${beats[0]} ${beats[1]}`.trim();
        beats.splice(0, 1);
      }
    }
  }

  // If still above maxBeats, merge the shortest adjacent pairs until within limit
  while (beats.length > limitBeats && beats.length >= 2) {
    let bestIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < beats.length - 1; i++) {
      const len = beats[i].split(/\s+/).length + beats[i + 1].split(/\s+/).length;
      if (len < bestScore) {
        bestScore = len;
        bestIdx = i;
      }
    }
    beats[bestIdx] = `${beats[bestIdx]} ${beats[bestIdx + 1]}`.trim();
    beats.splice(bestIdx + 1, 1);
  }

  return beats.map((b) => cleanCaptionBeatEdges(b)).filter(Boolean);
}

export interface MBMoodTheme {
  id: MBMoodThemeId;
  label: string;
  description: string;
  epicFit: MBEpic[];
  primaryColor: string;
  accentColor: string;
  textColor: string;
  highlightColor: string;
  badgeBg: string;
  badgeText: string;
  overlayTopRgba: string;
  overlayBottomRgba: string;
  vignetteColor: string;
  particleColor: string;
  tintRgb: { r: number; g: number; b: number };
  tintAlpha: number;
}

export interface MBCharacterProfile {
  id: string;
  name: string;
  hindiName: string;
  epic: MBEpic;
  epithet: string;
  visualSignature: string;
  attire: string;
  signatureProps: string;
  palette: string[];
  aliases: string[];
  preferredBuiltinPrefixes: string[];
}

export interface MBHookOption {
  index: number;
  mood: MBHookMood;
  label: string;
  spokenLine: string;
  spokenDevanagari?: string;
  spokenHinglish?: string;
  onScreenText: string;
  onScreenTextHinglish?: string;
  highlightWords: string[];
}

export type MBHookMode = 'prepend' | 'replace_scene_1';

export type MBSfxType = 'whoosh' | 'ticker_tick' | 'bass_drop' | 'gavel' | 'paper_rustle';

export interface MBSfxTrigger {
  type: MBSfxType | string;
  offsetSec: number;
  gainDb?: number;
}

export interface MBSceneAudioCues {
  bgmMood?: string;
  sfxTriggers?: MBSfxTrigger[];
  emphasisWords?: string[];
}

export interface MBLowerThirdOverlay {
  title: string;
  subtitle?: string;
  sourceTag?: string;
  startSec?: number;
  durationSec?: number;
}

export interface MBDataGraphicPoint {
  label: string;
  value: number;
}

export interface MBDataGraphicOverlay {
  type: 'line_chart' | 'bar_compare' | 'leverage_math' | 'timeline_callout';
  title: string;
  dataPoints: MBDataGraphicPoint[];
  unit?: string;
  highlightNote?: string;
}

export interface MBSceneOverlays {
  lowerThirds?: MBLowerThirdOverlay;
  dataGraphic?: MBDataGraphicOverlay;
}

export interface MBAudioBedConfig {
  targetLoudnessLufs?: number;
  truePeakMaxDbtp?: number;
  bgmDbUnderVoice?: number;
  moodArcs?: Partial<Record<MBSceneBeat['role'], string>>;
}

export interface MBComplianceConfig {
  financialDisclaimerHi?: string;
  financialDisclaimerHinglish?: string;
  syntheticMediaDisclosure?: boolean;
  alteredOrSyntheticLabel?: string;
}

export type MBShotAssetType =
  | 'broll_ai'
  | 'ledger_canvas'
  | 'data_card'
  | 'comparison_card'
  | 'signature_anchor';

export type MBShotReusePolicy =
  | 'once'
  | 'cap_2_cross_act'
  | 'cap_2_with_delta'
  | 'cap_3_with_delta'
  | 'once_callback';

export interface MBSceneShotSpec {
  slot: string;
  assetType: MBShotAssetType;
  targetDurationSec?: number;
  imagePrompt?: string;
  imageAssetKey?: string;
  imageAssetId?: number | null;
  assetRef?: string;
  reuseGroupId?: string;
  onScreenDelta?: string;
  reusePolicy?: MBShotReusePolicy;
  subjectTag?: string;
}

export interface MBAssetBudgetPolicy {
  targetAvgBeatSec?: number;
  distinctAssetRatio?: number;
  maxBrollReuse?: number;
  maxCanvasReuse?: number;
  minReuseGapRatio?: number;
  signatureAnchorAssetKey?: string;
}

export interface MBSceneBeat {
  sceneIndex: number;
  actId?: string;
  beatIntent?: 'SHOCK' | 'MATH' | 'COMPARE' | 'MISTAKE' | 'STORY' | 'CTA';
  label: string;
  role: 'hook' | 'setup' | 'mystery' | 'reveal' | 'twist' | 'cta';
  hookShift: boolean;
  durationSec: number;
  narrationLine: string;
  narrationDevanagari?: string;
  narrationHinglish?: string;
  onScreenCaption: string;
  onScreenCaptionHinglish?: string;
  captionHighlightWords: string[];
  visualCue?: string;
  characters: string[];
  shotType: MBShotType;
  cameraMotion: MBCameraMotion;
  transition: MBTransition;
  moodTheme: MBMoodThemeId;
  cropPreset: MBCropPreset;
  imageAssetKey: string;
  imageAssetId?: number | null;
  imageTitle?: string;
  secondaryImageAssetKey?: string;
  secondaryImageAssetId?: number | null;
  secondaryImageTitle?: string;
  secondaryCropPreset?: MBCropPreset;
  imagePrompt: string;
  secondaryImagePrompt?: string;
  shots?: MBSceneShotSpec[];
  audioCues?: MBSceneAudioCues;
  overlays?: MBSceneOverlays;
}

export interface MBThumbnailConcept {
  visualScene: string;
  imagePrompt?: string;
  imageAssetKey?: string;
  imageAssetId?: number | null;
  preferredStyleId?: string;
  headlineHi: string;
  headlineHinglish: string;
  emotionCue: string;
  colorScheme: string;
}

export interface MBPlatformSeoEntry {
  youtube: {
    title: string;
    description: string;
    tags: string[];
    hashtags: string[];
  };
  instagram: {
    caption: string;
    hashtags: string[];
  };
  facebook: {
    title: string;
    description: string;
    hashtags: string[];
  };
  twitter: {
    text: string;
    hashtags: string[];
  };
}

export interface MBScriptBlueprint {
  hookMode?: MBHookMode;
  audioBed?: MBAudioBedConfig;
  assetBudgetPolicy?: MBAssetBudgetPolicy;
  visualStyleAnchor?: string;
  totalDurationSec?: number;
  chapters?: string[];
  compliance?: MBComplianceConfig;
  title: string;
  titleHinglish?: string;
  epic: MBEpic;
  pillar: MBPillar;
  sourceType: MBSourceType;
  sourceRef: string;
  language: 'hi' | 'hinglish';
  artStyle: 'cinematic_documentary';
  durationSec: MBDurationSec;
  aspectRatio?: MBVideoAspectRatio;
  targetMinutes?: number;
  yearTag?: string;
  hookMood: MBHookMood;
  selectedHookIndex: number;
  themeId: MBMoodThemeId;
  characters: string[];
  hooks: MBHookOption[];
  ctaLoopLine: string;
  ctaLoopLineHinglish?: string;
  conceptBreakdownHi?: string;
  conceptBreakdownHinglish?: string;
  realFacts?: string[];
  thumbnailConcept?: MBThumbnailConcept;
  seoTitle: string;
  seoTitleHinglish?: string;
  seoDescription: string;
  seoDescriptionHinglish?: string;
  hashtags: string[];
  youtubeTags?: string[];
  socialSeo?: MBPlatformSeoEntry;
  expandedScriptHi?: string;
  expandedScriptHinglish?: string;
  scenes: MBSceneBeat[];
  generator: 'gemini-helium' | 'curated_vault';
}

export interface MBVisualAssetRecord {
  id: number;
  assetKey: string;
  title: string;
  epic: MBEpic;
  characters: string[];
  moodTags: string[];
  shotType: MBShotType;
  source: 'builtin' | 'uploaded';
  mimeType: string;
  width: number;
  height: number;
  imageUrl: string;
  scriptId?: number | null;
  storyId?: number | null;
  sceneIndex?: number | null;
  imageSlot?: string | null;
  promptText?: string | null;
  createdAt: string;
}

export interface MBStoryRecord {
  id: number;
  storyKey: string;
  epic: MBEpic;
  pillar: MBPillar;
  sourceType: MBSourceType;
  sourceRef: string;
  title: string;
  summary: string;
  characters: string[];
  defaultHookMood: MBHookMood;
  defaultTheme: MBMoodThemeId;
  script: MBScriptBlueprint;
  status: 'ready' | 'used';
  linkedScriptId?: number | null;
  linkedRenderJobId?: string | null;
  videoAvailable?: boolean;
  imageReadiness?: StoryImageReadinessReport;
  createdAt: string;
  updatedAt: string;
}

export interface MBScriptRecord {
  id: number;
  storyId: number | null;
  title: string;
  epic: MBEpic;
  pillar: MBPillar;
  hookMood: MBHookMood;
  selectedHookIndex: number;
  durationSec: MBDurationSec;
  themeId: MBMoodThemeId;
  voiceProvider: MBVoiceId;
  script: MBScriptBlueprint;
  renderJobId: string | null;
  videoAvailable: boolean;
  imageReadiness?: StoryImageReadinessReport;
  customVoiceAvailable?: boolean;
  customVoiceName?: string | null;
  status: 'draft' | 'rendered';
  createdAt: string;
  updatedAt: string;
}

export const MB_BRAND_DEFAULTS = {
  name: 'Finance ki files',
  wordmark: 'FINANCE KI FILES',
  handle: 'Finance ki files',
  website: '',
  tagline: 'Money, Power & History',
  ctaSubscribeLabel: 'SUBSCRIBE',
  ctaSubscribeSub: 'Har hafte nayi documentary',
  hashtags: ['#FinanceKiFiles', '#FinancialDocumentary', '#MoneyPsychology', '#BusinessHistory', '#IndianEconomy'],
} as const;

export const MB_EPIC_LABELS: Record<MBEpic, string> = {
  empires: 'Empires & Billionaires',
  crises: 'Scams, Crashes & Systems',
  india: 'India & Middle Class',
};

export const MB_EPIC_LABELS_HI: Record<MBEpic, string> = {
  empires: 'साम्राज्य और अरबपति',
  crises: 'घोटाले, संकट और सिस्टम',
  india: 'भारत और मध्यम वर्ग',
};

export const MB_PILLAR_LABELS: Record<MBPillar, string> = {
  billionaire_stories: 'Billionaire Rise & Fall',
  corporate_empires: 'Corporate Empires',
  wealth_and_power: 'Wealth & Power',
  money_psychology: 'Money Psychology',
  middle_class_money: 'Middle-Class Struggles',
  startups_entrepreneurs: 'Startups & Founders',
  scams_and_frauds: 'Scams & Frauds',
  market_crashes: 'Market Crashes',
  banking_and_currency: 'Banks & Currencies',
  generational_wealth: 'Generational Wealth',
  corporate_wars: 'Corporate Wars',
  rags_to_riches: 'Zero to Wealth',
  india_finance: 'India Finance Stories',
  financial_history: 'Financial History',
  hidden_money_truths: 'Hidden Money Truths',
};

export const MB_PILLAR_LABELS_HI: Record<MBPillar, string> = {
  billionaire_stories: 'अरबपतियों का उत्थान और पतन',
  corporate_empires: 'बड़ी कंपनियों का उदय और अंत',
  wealth_and_power: 'पैसा, दौलत और सत्ता',
  money_psychology: 'पैसे का मनोविज्ञान',
  middle_class_money: 'मध्यम वर्ग और पैसे का संघर्ष',
  startups_entrepreneurs: 'स्टार्टअप और उद्यमिता',
  scams_and_frauds: 'वित्तीय घोटाले और रहस्य',
  market_crashes: 'शेयर बाज़ार क्रैश और संकट',
  banking_and_currency: 'बैंक, मुद्रा और ग्लोबल सिस्टम',
  generational_wealth: 'पीढ़ीगत दौलत और अमीर परिवार',
  corporate_wars: 'कॉर्पोरेट युद्ध और बड़े फ़ैसले',
  rags_to_riches: 'शून्य से शिखर तक',
  india_finance: 'भारत की आर्थिक कहानियाँ',
  financial_history: 'ऐतिहासिक आर्थिक घटनाएँ',
  hidden_money_truths: 'पैसे, बैंक और क़र्ज़ का सच',
};

export const MB_ROLE_LABELS_HI: Record<MBSceneBeat['role'], string> = {
  hook: 'ओपनिंग हुक',
  setup: 'पृष्ठभूमि',
  mystery: 'असली खेल',
  twist: 'टर्निंग पॉइंट',
  reveal: 'बड़ा खुलासा',
  cta: 'मुख्य सबक',
};

export const MB_HOOK_MOOD_META: Record<MBHookMood, { label: string; hint: string; example: string }> = {
  emotional: {
    label: 'Human Stakes',
    hint: 'Personal sacrifice, family pressure, middle-class pain, or regret',
    example: 'Ek hi raat mein lakhon parivaron ki zindagi bhar ki kamai khatam ho gayi...',
  },
  enthusiastic: {
    label: 'Bold Breakthrough',
    hint: 'Against-all-odds rise, audacious bet, historic victory',
    example: 'Sirf 10,000 rupaye se shuru hui ek chhoti company ne poora market hila diya!',
  },
  strange: {
    label: 'Hidden Mystery',
    hint: 'Counterintuitive anomaly, secret deal, or unexplained collapse',
    example: 'Duniya ke sabse bade audit firms ko 190 crore euro gayab hone ki bhanak tak nahi lagi...',
  },
  question: {
    label: 'Curiosity Question',
    hint: 'Sharp open loop viewers cannot click away from',
    example: 'Aakhir duniya ki sabse badi mobile company Nokia sirf 5 saal mein kaise gayab ho gayi?',
  },
  twist: {
    label: 'System Reality',
    hint: 'Exposes a common money myth with hard historical evidence',
    example: 'Aapko lagta hai bank mein rakha paisa surakshit badh raha hai? Inflation ka ganit dekh lijiye...',
  },
  connection: {
    label: 'Historical Parallel',
    hint: 'Links a classic crisis to today’s wallets and economy',
    example: '1991 mein Bharat ne apna sona London kyun girvi rakha — aur aaj usi faisle se aapki naukri kaise judi hai?',
  },
};

export const MB_SOURCE_LABELS: Record<MBSourceType, string> = {
  public_filing: 'Public Filings & Annual Reports',
  historical_archive: 'Historical Economic Archives',
  central_bank_record: 'Central Bank & RBI Records',
  investigative_report: 'Regulatory & Market Records',
};

export const MB_SOURCE_LABELS_HI: Record<MBSourceType, string> = {
  public_filing: 'पब्लिक फाइलिंग और रिपोर्ट',
  historical_archive: 'ऐतिहासिक आर्थिक दस्तावेज़',
  central_bank_record: 'केंद्रीय बैंक और RBI रिकॉर्ड',
  investigative_report: 'नियामक और बाज़ार रिकॉर्ड',
};

export function formatSourceBadgeHi(sourceType?: MBSourceType, sourceRef?: string): string {
  const ref = (sourceRef || '').trim();
  if (ref) return `स्रोत: ${ref}`;
  if (sourceType && MB_SOURCE_LABELS_HI[sourceType]) {
    return `स्रोत: ${MB_SOURCE_LABELS_HI[sourceType]}`;
  }
  return 'स्रोत: सार्वजनिक आर्थिक रिकॉर्ड';
}

const SOURCE_TRAILING_STOP_RE =
  /[\s,&;|/\-–—]+(?:and|of|on|the|for|in|by|with|at|to|from|a|an|working|group|financial|markets|president'?s|commission|committee|report'?s?)?[\s,&;|/\-–—]*$/i;

function shortenSourceSegment(raw: string): string {
  let s = raw
    .replace(/\s*\((?:18|19|20)\d{2}(?:\s*[-–—]\s*(?:18|19|20)\d{2})?(?:\s+[A-Za-z]+)?\)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  // Normalize verbose institutional names cleanly
  if (/\bFederal\s+Reserve\s+History\b/i.test(s)) return 'Federal Reserve History';
  if (/\bFederal\s+Reserve\b/i.test(s) && s.length > 26) return 'Federal Reserve';
  if (/\bPresident'?s\s+Working\s+Group\b/i.test(s)) return '';
  if (/\bGovernment\s+Accountability\s+Office\b|\bGAO\b/i.test(s)) return 'GAO';
  if (/\bSecurities\s+and\s+Exchange\s+Commission\b|\bSEC\b/i.test(s) && s.length > 26) return 'SEC';
  if (/\bReserve\s+Bank\s+of\s+India\b/i.test(s) && s.length > 26) return 'RBI';
  if (/\bJoint\s+Parliamentary\s+Committee\b/i.test(s)) return 'JPC Report';
  if (/\bSEBI\b/i.test(s) && s.length > 26) return 'SEBI';
  if (/\bIMF\b/i.test(s) && s.length > 26) return 'IMF';
  if (/\bBank\s+of\s+England\b/i.test(s) && s.length > 26) return 'Bank of England';
  // Strip trailing punctuation/connectors cleanly
  s = s.replace(/[&,\-–—;:|/]+$/g, '').trim();
  return s;
}

export function formatCompactSourceLabel(
  sourceType?: MBSourceType,
  sourceRef?: string,
  isHindi = true,
  maxLen = 40
): string {
  const badgeRaw = isHindi ? formatSourceBadgeHi(sourceType, sourceRef) : (sourceRef || '').trim();
  const compactRaw = badgeRaw
    .replace(/^स्रोत:\s*/u, '')
    .replace(/\s*\((?:18|19|20)\d{2}(?:\s*[-–—]\s*(?:18|19|20)\d{2})?(?:\s+[A-Za-z]+)?\)\s*$/, '')
    .trim();
  if (!compactRaw) return '';
  if (compactRaw.length <= maxLen && !/\bPresident'?s\b/i.test(compactRaw)) {
    return compactRaw.replace(/[&,\-–—]+$/g, '').trim();
  }

  const rawParts = compactRaw
    .split(/\s*(?:\/|\||;|\s&\s|\sand\s)\s*/i)
    .map((p) => shortenSourceSegment(p))
    .filter(Boolean);

  const uniqueParts: string[] = [];
  const seen = new Set<string>();
  for (const part of rawParts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueParts.push(part);
    }
  }

  const stripDanglingParen = (val: string) =>
    val.includes('(') && !val.includes(')')
      ? val.replace(/\s*\([^)]*$/, '').trim()
      : val.trim();

  if (uniqueParts.length >= 2) {
    const cleanFirst = stripDanglingParen(uniqueParts[0]);
    const cleanSecond = stripDanglingParen(uniqueParts[1]);
    // Do not combine if splitting happened inside an unclosed parenthesis
    const splitInsideParen = uniqueParts[0].includes('(') && !uniqueParts[0].includes(')');
    if (!splitInsideParen && cleanFirst && cleanSecond) {
      const combined = `${cleanFirst} & ${cleanSecond}`;
      if (combined.length <= maxLen) return combined;
      const compactFirst = cleanFirst.replace(/\s+(History|Report|Archives?|Records?|Filing|Filings)$/i, '').trim();
      const combinedCompact = `${compactFirst} & ${cleanSecond}`;
      if (combinedCompact.length <= maxLen) return combinedCompact;
    }
    if (cleanFirst && cleanFirst.length <= maxLen) return cleanFirst;
  } else if (uniqueParts.length === 1) {
    const cleanOnly = stripDanglingParen(uniqueParts[0]);
    if (cleanOnly && cleanOnly.length <= maxLen) return cleanOnly;
  }

  const candidate = stripDanglingParen(uniqueParts[0] || compactRaw);
  if (candidate.length <= maxLen) return candidate;
  const withoutTrailingParen = candidate.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (withoutTrailingParen && withoutTrailingParen.length <= maxLen) {
    return withoutTrailingParen.replace(/[&,\-–—:]+$/g, '').trim();
  }
  let cut = stripDanglingParen(candidate.slice(0, maxLen).replace(/\s+\S*$/, '').trim());
  for (let i = 0; i < 3; i++) {
    const stripped = cut.replace(SOURCE_TRAILING_STOP_RE, '').trim();
    if (!stripped || stripped === cut) break;
    cut = stripped;
  }
  return stripDanglingParen(cut) || stripDanglingParen(candidate.slice(0, maxLen).trim());
}

export const MB_DURATION_TARGETS: Record<MBDurationSec, { wordsMin: number; wordsMax: number; scenes: number; label: string }> = {
  60: { wordsMin: 130, wordsMax: 165, scenes: 6, label: '60 sec Short' },
  90: { wordsMin: 195, wordsMax: 245, scenes: 6, label: '90 sec Reel' },
  120: { wordsMin: 260, wordsMax: 330, scenes: 6, label: '2 min Summary' },
  420: { wordsMin: 950, wordsMax: 1150, scenes: 20, label: '7 min Documentary' },
  480: { wordsMin: 1080, wordsMax: 1300, scenes: 22, label: '8 min Documentary' },
  540: { wordsMin: 1220, wordsMax: 1460, scenes: 24, label: '9 min Documentary' },
  600: { wordsMin: 1350, wordsMax: 1620, scenes: 26, label: '10 min Documentary' },
  660: { wordsMin: 1480, wordsMax: 1780, scenes: 28, label: '11 min Documentary' },
  720: { wordsMin: 1650, wordsMax: 1950, scenes: 30, label: '12 min Documentary' },
  900: { wordsMin: 2050, wordsMax: 2400, scenes: 36, label: '15 min Documentary' },
  1080: { wordsMin: 2450, wordsMax: 2800, scenes: 42, label: '18 min Documentary' },
  1200: { wordsMin: 2750, wordsMax: 3200, scenes: 48, label: '20 min Documentary' },
};

export const MB_MOOD_THEMES: Record<MBMoodThemeId, MBMoodTheme> = {
  wallstreet_obsidian: {
    id: 'wallstreet_obsidian',
    label: 'Wall Street Obsidian',
    description: 'Deep slate navy, brushed gold accents & editorial clarity',
    epicFit: ['empires', 'crises'],
    primaryColor: '#0B1120',
    accentColor: '#D4A041',
    textColor: '#F8FAFC',
    highlightColor: '#FCD34D',
    badgeBg: 'rgba(15, 23, 42, 0.88)',
    badgeText: '#FEF3C7',
    overlayTopRgba: 'rgba(11, 17, 32, 0.72)',
    overlayBottomRgba: 'rgba(11, 17, 32, 0.94)',
    vignetteColor: 'rgba(7, 11, 20, 0.72)',
    particleColor: '#FDE68A',
    tintRgb: { r: 22, g: 38, b: 68 },
    tintAlpha: 0.16,
  },
  bullion_amber: {
    id: 'bullion_amber',
    label: 'Bullion Reserve',
    description: 'Dark charcoal vault tone with matte gold highlights',
    epicFit: ['empires', 'india'],
    primaryColor: '#14120E',
    accentColor: '#C6922B',
    textColor: '#FAF7F0',
    highlightColor: '#FBBF24',
    badgeBg: 'rgba(120, 82, 16, 0.86)',
    badgeText: '#FFFBEB',
    overlayTopRgba: 'rgba(20, 18, 14, 0.68)',
    overlayBottomRgba: 'rgba(14, 12, 9, 0.93)',
    vignetteColor: 'rgba(12, 10, 7, 0.66)',
    particleColor: '#FDE68A',
    tintRgb: { r: 168, g: 120, b: 36 },
    tintAlpha: 0.12,
  },
  crisis_crimson: {
    id: 'crisis_crimson',
    label: 'Crisis Broadsheet',
    description: 'Charcoal graphite & deep crimson for crashes and frauds',
    epicFit: ['crises'],
    primaryColor: '#140D0E',
    accentColor: '#DC2626',
    textColor: '#FEF2F2',
    highlightColor: '#FCA5A5',
    badgeBg: 'rgba(153, 27, 27, 0.88)',
    badgeText: '#FEF2F2',
    overlayTopRgba: 'rgba(20, 13, 14, 0.76)',
    overlayBottomRgba: 'rgba(14, 9, 10, 0.95)',
    vignetteColor: 'rgba(18, 7, 9, 0.74)',
    particleColor: '#F87171',
    tintRgb: { r: 145, g: 28, b: 32 },
    tintAlpha: 0.15,
  },
  reserve_emerald: {
    id: 'reserve_emerald',
    label: 'Reserve Emerald',
    description: 'Institutional green-slate & crisp ivory for banking and wealth',
    epicFit: ['empires', 'india'],
    primaryColor: '#0A1614',
    accentColor: '#10B981',
    textColor: '#ECFDF5',
    highlightColor: '#6EE7B7',
    badgeBg: 'rgba(6, 95, 70, 0.86)',
    badgeText: '#ECFDF5',
    overlayTopRgba: 'rgba(10, 22, 20, 0.72)',
    overlayBottomRgba: 'rgba(7, 16, 14, 0.94)',
    vignetteColor: 'rgba(6, 15, 13, 0.68)',
    particleColor: '#A7F3D0',
    tintRgb: { r: 15, g: 92, b: 72 },
    tintAlpha: 0.14,
  },
  dalal_indigo: {
    id: 'dalal_indigo',
    label: 'Dalal Street Dusk',
    description: 'Midnight Mumbai indigo paired with warm tungsten amber',
    epicFit: ['india'],
    primaryColor: '#0D152A',
    accentColor: '#F59E0B',
    textColor: '#F8FAFC',
    highlightColor: '#FCD34D',
    badgeBg: 'rgba(30, 58, 138, 0.86)',
    badgeText: '#EFF6FF',
    overlayTopRgba: 'rgba(13, 21, 42, 0.70)',
    overlayBottomRgba: 'rgba(9, 15, 30, 0.94)',
    vignetteColor: 'rgba(8, 13, 26, 0.68)',
    particleColor: '#FDE68A',
    tintRgb: { r: 28, g: 58, b: 120 },
    tintAlpha: 0.14,
  },
  archive_slate: {
    id: 'archive_slate',
    label: 'Archive Monograph',
    description: 'Warm archival slate, aged ledger paper & antique brass',
    epicFit: ['crises', 'empires', 'india'],
    primaryColor: '#16181D',
    accentColor: '#B89B5E',
    textColor: '#F5F3EE',
    highlightColor: '#E5CE95',
    badgeBg: 'rgba(51, 65, 85, 0.88)',
    badgeText: '#F8FAFC',
    overlayTopRgba: 'rgba(22, 24, 29, 0.70)',
    overlayBottomRgba: 'rgba(15, 17, 21, 0.93)',
    vignetteColor: 'rgba(14, 15, 18, 0.66)',
    particleColor: '#E2D4B7',
    tintRgb: { r: 78, g: 72, b: 62 },
    tintAlpha: 0.12,
  },
};

export const MB_MOOD_THEME_LIST: MBMoodTheme[] = Object.values(MB_MOOD_THEMES);

export const MB_CROP_PRESETS: Record<MBCropPreset, { label: string; gravityX: number; gravityY: number; zoom: number }> = {
  full: { label: 'Full Documentary Frame', gravityX: 0.5, gravityY: 0.45, zoom: 1.0 },
  closeup_top: { label: 'Architectural Focus', gravityX: 0.5, gravityY: 0.22, zoom: 1.24 },
  closeup_center: { label: 'Center Focal Subject', gravityX: 0.5, gravityY: 0.46, zoom: 1.22 },
  closeup_left: { label: 'Left Framing', gravityX: 0.25, gravityY: 0.40, zoom: 1.22 },
  closeup_right: { label: 'Right Framing', gravityX: 0.75, gravityY: 0.40, zoom: 1.22 },
  detail_zoom: { label: 'Ledger / Detail Macro', gravityX: 0.5, gravityY: 0.60, zoom: 1.28 },
  pan_frame_left: { label: 'Wide Left Pan', gravityX: 0.24, gravityY: 0.45, zoom: 1.18 },
  pan_frame_right: { label: 'Wide Right Pan', gravityX: 0.76, gravityY: 0.45, zoom: 1.18 },
};

export const MB_CHARACTER_BIBLE: MBCharacterProfile[] = [...MB_EXTRA_CHARACTERS];

export const MB_CHARACTER_MAP: Record<string, MBCharacterProfile> = Object.fromEntries(
  MB_CHARACTER_BIBLE.map((c) => [c.id, c])
);

export function normalizeCharacterId(raw: string): string | null {
  const token = raw.trim().toLowerCase();
  if (!token) return null;
  if (MB_CHARACTER_MAP[token]) return token;
  for (const profile of MB_CHARACTER_BIBLE) {
    if (profile.name.toLowerCase() === token || profile.hindiName === raw.trim()) return profile.id;
    if (profile.aliases.some((alias) => token === alias || token.includes(alias))) {
      return profile.id;
    }
  }
  return null;
}

export function extractCharactersFromText(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const profile of MB_CHARACTER_BIBLE) {
    const matched =
      lower.includes(profile.id) ||
      lower.includes(profile.name.toLowerCase()) ||
      profile.aliases.some((a) => new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower));
    if (matched && !found.includes(profile.id)) {
      found.push(profile.id);
    }
  }
  return found.length > 0 ? found : ['wall_street'];
}

export function buildCharacterStyleLock(subjectIds: string[]): string {
  const resolved = subjectIds
    .map((id) => MB_CHARACTER_MAP[id])
    .filter((x): x is MBCharacterProfile => Boolean(x));
  if (resolved.length === 0) {
    return 'Style: high-contrast cinematic financial documentary photography, Leica 35mm film grain, moody slate obsidian and warm amber brass lighting, clean lower third for subtitles, no text, no logos, no watermarks.';
  }
  const desc = resolved
    .map((c) => `${c.name} (${c.visualSignature}; props: ${c.signatureProps})`)
    .join(' | ');
  return `Subjects: ${desc}. Style: premium investigative financial documentary frame, dramatic chiaroscuro lighting, rich realistic textures, no readable text, no logos, no watermarks.`;
}

const SHOT_CROP_ROTATION: Record<MBShotType, MBCropPreset[]> = {
  establishing_wide: ['full', 'pan_frame_left', 'pan_frame_right'],
  hero_portrait: ['closeup_center', 'full', 'closeup_top'],
  dramatic_closeup: ['closeup_top', 'closeup_center', 'detail_zoom'],
  duo_confrontation: ['full', 'closeup_left', 'closeup_right'],
  action_midshot: ['closeup_center', 'pan_frame_right', 'pan_frame_left'],
  divine_reveal: ['full', 'closeup_top', 'closeup_center'],
  artifact_detail: ['detail_zoom', 'closeup_center', 'closeup_right'],
};

const ALL_CROPS: MBCropPreset[] = [
  'full',
  'closeup_top',
  'closeup_left',
  'closeup_center',
  'closeup_right',
  'detail_zoom',
  'pan_frame_left',
  'pan_frame_right',
];

export interface VisualMatchInput {
  characters: string[];
  epic: MBEpic;
  moodTheme: MBMoodThemeId;
  shotType: MBShotType;
  sceneIndex: number;
  previousAssetKey?: string;
  previousCropPreset?: MBCropPreset;
  usedAssetKeys?: Set<string>;
  textContext?: string;
}

export interface VisualMatchResult {
  asset: MBVisualAssetRecord;
  cropPreset: MBCropPreset;
  score: number;
  isFallback?: boolean;
}

export function normalizeHindiTypos(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

export function isRiverSaraswatiContext(_text: string): boolean {
  return false;
}

export function estimateHindiSpeechDurationSec(
  scenes: Array<{ narrationLine?: string; narrationDevanagari?: string; narrationHinglish?: string; onScreenCaption?: string }>
): number {
  if (!scenes || scenes.length === 0) return 0;
  let words = 0;
  for (const sc of scenes) {
    const txt = (sc.narrationDevanagari || sc.narrationLine || sc.narrationHinglish || sc.onScreenCaption || '').trim();
    if (!txt) continue;
    words += txt
      .replace(/[।!?,.;:()[\]{}"'“”‘’—–-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean).length;
  }
  return Math.round(((words / 2.35) + scenes.length * 0.45) * 10) / 10;
}

export const estimateScenesDurationSec = estimateHindiSpeechDurationSec;

export function roundDurationBucket(estSec: number): MBDurationSec {
  if (estSec < 75) return 60;
  if (estSec < 105) return 90;
  if (estSec < 360) return 120;
  if (estSec < 450) return 420;
  if (estSec < 510) return 480;
  if (estSec < 570) return 540;
  if (estSec < 630) return 600;
  if (estSec < 690) return 660;
  if (estSec < 810) return 720;
  if (estSec < 990) return 900;
  if (estSec < 1140) return 1080;
  return 1200;
}

const INDIA_CONTEXT_RE = /\b(india|indian|bharat|mumbai|bombay|dalal|rbi|sebi|sensex|nifty|rupee|rupees|crore|lakh|delhi|kolkata|bengaluru|bangalore|chennai|hyderabad|tata|reliance|ambani|adani|harshad|ketan|satyam|kingfisher|yes\s*bank|il&fs|sbi|lic|infosys|wipro|zomato|paytm|byju|flipkart|hdfc|icici|nbfc|demonetization|notebandi|1991\s*crisis|indian_market)\b|भारत|भारतीय|मुंबई|दलाल\s*स्ट्रीट|आरबीआई|रिज़र्व\s*बैंक|सेबी|सेंसेक्स|निफ़्टी|निफ्टी|रुपय|करोड़|लाख|दिल्ली|टाटा|रिलायंस|अंबानी|अडानी|हर्षद|सत्यम|नोटबंदी|मध्यम\s*वर्ग/iu;

export function isAssetSemanticallyAllowedForScene(
  asset: Pick<MBVisualAssetRecord, 'assetKey' | 'scriptId'>,
  targetChars: string[],
  textContext = '',
  epic?: MBEpic
): boolean {
  if (asset.scriptId || asset.assetKey.startsWith('fin_gen_')) {
    return true;
  }
  const joined = `${targetChars.join(' ')} ${textContext}`;
  if (asset.assetKey === 'fin_builtin_mumbai_skyline') {
    if (epic === 'india') return true;
    if (targetChars.some((c) => c === 'indian_market')) return true;
    return INDIA_CONTEXT_RE.test(joined);
  }
  // Never leak vintage 1920s ticker/rotary-phone/gold-vault stock images into modern tech/fintech/AI/banking crisis scenes
  const MODERN_TECH_OR_BANK_RE = /\b(nokia|iphone|android|smartphone|symbian|apple|microsoft|google|meta|tesla|startup|fintech|software|svb|silicon\s*valley|digital|upi|paytm|saas|app)\b|स्मार्टफ़ोन|नोकिया|आईफ़ोन|ऐंड्रॉयड|सॉफ्टवेयर|स्टार्टअप|सिलिकॉन\s*वैली|बैंक\s*रन/iu;
  if (
    MODERN_TECH_OR_BANK_RE.test(joined) &&
    (asset.assetKey === 'fin_builtin_market_crash' ||
      asset.assetKey === 'fin_builtin_wallstreet_hall' ||
      asset.assetKey === 'fin_builtin_gold_vault')
  ) {
    return false;
  }
  return true;
}

export function matchAssetForScene(
  input: VisualMatchInput,
  assets: MBVisualAssetRecord[]
): VisualMatchResult | null {
  if (assets.length === 0) return null;
  const targetChars = Array.from(
    new Set(
      input.characters
        .map((c) => normalizeCharacterId(c) || c.trim().toLowerCase())
        .filter(Boolean)
    )
  );

  const allowedAssets = assets.filter((a) =>
    isAssetSemanticallyAllowedForScene(a, targetChars, input.textContext || '', input.epic)
  );
  const pool = allowedAssets.length > 0 ? allowedAssets : assets;

  const scored = pool.map((asset) => {
    const assetChars = asset.characters.map((c) => normalizeCharacterId(c) || c.toLowerCase());
    let charHits = 0;
    for (const tc of targetChars) {
      if (assetChars.includes(tc)) charHits += 1;
    }
    let score = charHits * 100;
    if (asset.epic === input.epic) score += 45;
    if (asset.shotType === input.shotType) score += 20;
    if (asset.moodTags.includes(input.moodTheme)) score += 16;
    // Strong zero-repeat preference so 6-scene documentaries show 6 unique visuals whenever available
    if (input.usedAssetKeys && input.usedAssetKeys.has(asset.assetKey)) score -= 420;
    if (input.previousAssetKey && asset.assetKey === input.previousAssetKey) score -= 600;
    return { asset, score, charHits };
  });

  scored.sort((a, b) => b.score - a.score || a.asset.assetKey.localeCompare(b.asset.assetKey));
  const chosenEntry = scored[0];
  const preferredCrops = SHOT_CROP_ROTATION[input.shotType] || ALL_CROPS;
  let cropPreset: MBCropPreset = preferredCrops[input.sceneIndex % preferredCrops.length] || 'full';
  if (input.previousAssetKey === chosenEntry.asset.assetKey && input.previousCropPreset === cropPreset) {
    cropPreset = preferredCrops.find((c) => c !== input.previousCropPreset) || ALL_CROPS[0];
  }
  return {
    asset: chosenEntry.asset,
    cropPreset,
    score: chosenEntry.score,
    isFallback: chosenEntry.charHits === 0,
  };
}

export function resolveVisualAssetByToken(
  token: string | number | null | undefined,
  assets: MBVisualAssetRecord[]
): MBVisualAssetRecord | undefined {
  if (token === null || token === undefined || token === '') return undefined;
  if (typeof token === 'number') {
    return assets.find((a) => a.id === token);
  }
  const raw = String(token).trim();
  if (!raw) return undefined;
  if (/^\d+$/.test(raw)) {
    const byId = assets.find((a) => a.id === Number(raw));
    if (byId) return byId;
  }
  const exactKey = assets.find((a) => a.assetKey === raw);
  if (exactKey) return exactKey;

  const stripExt = (s: string) =>
    s
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  const normRaw = stripExt(raw);
  return assets.find((a) => {
    const normTitle = stripExt(a.title);
    const normKey = stripExt(a.assetKey);
    return normTitle === normRaw || normKey === normRaw;
  });
}

export function applyVisualMatchingToScenes(
  scenes: MBSceneBeat[],
  epic: MBEpic,
  assets: MBVisualAssetRecord[],
  options?: { preserveAssigned?: boolean }
): MBSceneBeat[] {
  const preserveAssigned = options?.preserveAssigned !== false;
  const usedAssetKeys = new Set<string>();
  let prevAssetKey: string | undefined;
  let prevCrop: MBCropPreset | undefined;

  return scenes.map((scene, idx) => {
    const textContext = `${scene.onScreenCaption || ''} ${scene.narrationDevanagari || ''} ${scene.narrationLine || ''}`.trim();
    let primaryAsset: MBVisualAssetRecord | undefined;
    let primaryCrop: MBCropPreset = scene.cropPreset || 'full';

    if (preserveAssigned) {
      const pinned =
        resolveVisualAssetByToken(scene.imageAssetKey, assets) ||
        resolveVisualAssetByToken(scene.imageAssetId, assets);
      if (pinned) {
        primaryAsset = pinned;
      }
    }

    if (!primaryAsset) {
      const match = matchAssetForScene(
        {
          characters: scene.characters,
          epic,
          moodTheme: scene.moodTheme,
          shotType: scene.shotType,
          sceneIndex: idx,
          previousAssetKey: prevAssetKey,
          previousCropPreset: prevCrop,
          usedAssetKeys,
          textContext,
        },
        assets
      );
      if (match) {
        primaryAsset = match.asset;
        primaryCrop = match.cropPreset;
      }
    }

    if (!primaryAsset) return scene;

    usedAssetKeys.add(primaryAsset.assetKey);
    prevAssetKey = primaryAsset.assetKey;
    prevCrop = primaryCrop;

    // Resolve or preserve Shot B cleanly; never contaminate custom/story primary scenes with fin_builtin_* stock B-roll
    const isPrimaryCustom = Boolean(
      primaryAsset.scriptId ||
        primaryAsset.assetKey.startsWith('fin_gen_') ||
        !primaryAsset.assetKey.startsWith('fin_builtin_')
    );
    let secondaryAsset: MBVisualAssetRecord | undefined;
    if (preserveAssigned) {
      const pinnedB =
        resolveVisualAssetByToken(scene.secondaryImageAssetKey, assets) ||
        resolveVisualAssetByToken(scene.secondaryImageAssetId, assets);
      if (pinnedB && pinnedB.assetKey !== primaryAsset.assetKey) {
        if (!isPrimaryCustom || !pinnedB.assetKey.startsWith('fin_builtin_')) {
          secondaryAsset = pinnedB;
        }
      }
    }
    if (!secondaryAsset && assets.length > 1) {
      const secondaryPool = assets.filter((a) => {
        if (a.assetKey === primaryAsset!.assetKey) return false;
        if (isPrimaryCustom && a.assetKey.startsWith('fin_builtin_')) return false;
        if (primaryAsset!.scriptId && a.scriptId && a.scriptId !== primaryAsset!.scriptId) return false;
        return true;
      });
      const bMatch =
        secondaryPool.length > 0
          ? matchAssetForScene(
              {
                characters: scene.characters,
                epic,
                moodTheme: scene.moodTheme,
                shotType: scene.shotType === 'establishing_wide' ? 'dramatic_closeup' : 'artifact_detail',
                sceneIndex: idx + 1,
                previousAssetKey: primaryAsset.assetKey,
                previousCropPreset: primaryCrop,
                usedAssetKeys,
                textContext,
              },
              secondaryPool
            )
          : null;
      if (bMatch && !bMatch.isFallback) {
        secondaryAsset = bMatch.asset;
      }
    }

    return {
      ...scene,
      imageAssetKey: primaryAsset.assetKey,
      imageAssetId: primaryAsset.id,
      imageTitle: primaryAsset.title,
      cropPreset: primaryCrop,
      ...(secondaryAsset
        ? {
            secondaryImageAssetKey: secondaryAsset.assetKey,
            secondaryImageAssetId: secondaryAsset.id,
            secondaryImageTitle: secondaryAsset.title,
            secondaryCropPreset:
              scene.secondaryCropPreset ||
              (primaryCrop === 'full' ? 'closeup_center' : 'full'),
          }
        : {}),
    };
  });
}

export function pickThemeForEpicAndMood(epic: MBEpic, mood: MBHookMood): MBMoodThemeId {
  if (epic === 'india') return mood === 'strange' || mood === 'twist' ? 'archive_slate' : 'dalal_indigo';
  if (epic === 'crises') return mood === 'emotional' || mood === 'twist' ? 'crisis_crimson' : 'wallstreet_obsidian';
  if (mood === 'connection' || mood === 'question') return 'reserve_emerald';
  return 'bullion_amber';
}

export function buildSceneImagePrompt(
  scene: Pick<MBSceneBeat, 'imagePrompt' | 'visualCue' | 'narrationLine' | 'onScreenCaption' | 'characters' | 'shotType' | 'moodTheme'>,
  epic: MBEpic,
  opts?: { visualStylePrompt?: string; musicEra?: string }
): string {
  const base = (scene.imagePrompt || scene.visualCue || scene.onScreenCaption || scene.narrationLine || '').trim();
  const customStyle = (opts?.visualStylePrompt || '').trim();
  if (customStyle) {
    const hasCustomInBase = base.toLowerCase().includes(customStyle.slice(0, 24).toLowerCase());
    const styled = hasCustomInBase ? base : `${base}. Visual style: ${customStyle}`;
    return /no text/i.test(styled) ? styled : `${styled}, no text, no logos, no watermarks.`;
  }
  const themeLabel = MB_MOOD_THEMES[scene.moodTheme]?.label || 'Wall Street Obsidian';
  const world =
    epic === 'india'
      ? 'Indian financial district, corporate towers, Mumbai twilight aesthetic'
      : epic === 'crises'
        ? 'investigative financial crisis archive, central bank vault, moody trading desk'
        : 'global corporate boardroom, neoclassical financial exchange, institutional power';
  const eraHint = opts?.musicEra ? ` Era tone: ${opts.musicEra.replace(/_/g, ' ')}.` : '';
  const photoTones = [
    '35mm anamorphic tungsten cinema photography, shallow depth of field, rich shadow detail, subtle film grain',
    'Archival Leica photojournalism, crisp natural window light, candid editorial framing, authentic documentary texture',
    'High-contrast institutional magazine photography, architectural symmetry, moody atmospheric lighting, razor-sharp focus',
    'Investigative documentary film still, moody directional key light, muted cinematic color palette, natural analog grain',
  ];
  const seedStr = `${epic}:${scene.moodTheme || ''}:${base.slice(0, 80)}`;
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const chosenTone = photoTones[hash % photoTones.length];
  return `${base}. Setting: ${world}, color tone ${themeLabel}.${eraHint} ${chosenTone}, no text, no logos, no watermarks.`;
}

export function buildCandidateVideoFileNames(jobId: string, storedPath?: string | null): string[] {
  const safeJob = /^[a-zA-Z0-9._-]+$/.test(jobId) ? `${jobId}.mp4` : null;
  const names: string[] = [];
  if (storedPath) {
    const base = storedPath.split(/[\\/]/).pop()?.trim();
    if (base && base.toLowerCase().endsWith('.mp4') && /^[a-zA-Z0-9._-]+$/.test(base)) {
      names.push(base);
    }
  }
  if (safeJob && !names.includes(safeJob)) names.push(safeJob);
  return names;
}

export function hasRenderableVideo(
  script: Pick<MBScriptRecord, 'renderJobId' | 'videoAvailable'> | null | undefined
): boolean {
  return Boolean(script?.renderJobId && script?.videoAvailable);
}

export function defaultStudioRightTab(
  script: Pick<MBScriptRecord, 'renderJobId' | 'videoAvailable'> | null | undefined
): 'video' | 'storyboard' {
  return hasRenderableVideo(script) ? 'video' : 'storyboard';
}

export function safeWordTrim(text: string, maxChars: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean || maxChars <= 0) return '';
  if (clean.length <= maxChars) return clean;
  const rough = clean.slice(0, maxChars);
  const lastSpace = rough.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxChars * 0.45) ? rough.slice(0, lastSpace) : rough;
  return cut.replace(/[\s—–\-:;,|।]+$/u, '').trim();
}

export function formatYouTubeShortsTitle(rawTitle: string, isVertical = false): string {
  const clean = (rawTitle || '').replace(/\s+/g, ' ').trim() || 'Finance ki files';
  if (!isVertical) return safeWordTrim(clean, 100) || clean.slice(0, 100);
  const suffix = ' #Shorts';
  if (/#shorts\b/i.test(clean)) return safeWordTrim(clean, 100);
  const body = safeWordTrim(clean, 100 - suffix.length);
  return body ? `${body}${suffix}` : 'Finance ki files #Shorts';
}

const SEO_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'after', 'before',
  'when', 'what', 'how', 'why', 'who', 'was', 'were', 'are', 'has', 'have', 'had', 'not',
  'but', 'all', 'its', 'his', 'her', 'their', 'our', 'your', 'about', 'only', 'just',
  'aur', 'hai', 'hain', 'tha', 'thi', 'the', 'kya', 'kaise', 'kyun', 'kisne', 'jab', 'tab',
  'ek', 'mein', 'par', 'se', 'ko', 'ka', 'ki', 'ke', 'ne', 'bhi', 'nahi', 'liye', 'wala',
  'wali', 'hue', 'hua', 'hui', 'gaya', 'gayi', 'gaye', 'kar', 'karke', 'kaise', 'yeh', 'woh',
  'apne', 'apna', 'apni', 'peeche', 'baad', 'pehle', 'sabse', 'bada', 'badi', 'bade', 'sach',
  'kahani', 'story', 'case', 'study', 'hindi', 'hinglish', 'finance', 'financial', 'money',
  'documentary', 'analysis', 'episode', 'full', 'true', 'real', 'video',
  'beats', 'double', 'using', 'without', 'relying', 'system', 'systems', 'options', 'studies',
  'patterns', 'archive', 'history', 'explained', 'clearly', 'practical', 'youtube', 'policy',
  'safe', 'education', 'educational', 'generic', 'imported', 'research', 'source', 'rule',
]);

function extractTopicKeywords(parts: Array<string | undefined>): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    const words = part
      .replace(/[_/\\|—–\-:,.;!?()[\]"'“”‘’]+/g, ' ')
      .split(/\s+/)
      .map((w) => w.replace(/^#+/, '').trim())
      .filter((w) => w.length >= 3);
    for (const w of words) {
      if (!/^[A-Za-z0-9]+$/.test(w)) continue;
      const lower = w.toLowerCase();
      if (SEO_STOPWORDS.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      found.push(w);
      if (found.length >= 12) return found;
    }
  }
  return found;
}

function toCamelHashtag(raw: string): string {
  const clean = raw
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return clean.length >= 3 ? `#${clean.slice(0, 28)}` : '';
}

const GENERIC_SEO_ENTITY_RE = /^(generic|archive history|archive|history|imported research archive)$/i;

export function buildMultiPlatformSeoPack(params: {
  title: string;
  titleHinglish?: string;
  summary?: string;
  yearTag?: string;
  epic: MBEpic;
  pillar: MBPillar;
  sourceType?: MBSourceType;
  sourceRef?: string;
  characters?: string[];
  hookLine?: string;
  ctaLoopLine?: string;
  hashtags?: string[];
}): {
  seoTitle: string;
  seoDescription: string;
  hashtags: string[];
  youtubeTags: string[];
  socialSeo: MBPlatformSeoEntry;
} {
  const cleanTitle = (params.title || '').replace(/\s+/g, ' ').trim();
  const seoTitle = safeWordTrim(cleanTitle, 92) || 'Finance ki files';
  const summary = (params.summary || params.hookLine || cleanTitle).replace(/\s+/g, ' ').trim();
  const sourceBadge = formatSourceBadgeHi(params.sourceType, params.sourceRef);
  const pillarEn = MB_PILLAR_LABELS[params.pillar] || 'Financial Documentary';
  const epicEn = MB_EPIC_LABELS[params.epic] || 'Finance';

  const entityTerms = (params.characters || [])
    .map((c) => c.replace(/[_-]+/g, ' ').trim())
    .filter((c) => c.length >= 3 && !GENERIC_SEO_ENTITY_RE.test(c));
  const topicWords = extractTopicKeywords([
    params.titleHinglish,
    params.summary,
    params.yearTag,
    params.sourceRef,
    ...entityTerms,
  ]);
  const entityTags = entityTerms
    .map((e) => e.replace(/\s+/g, ' ').trim())
    .slice(0, 4);
  const entityHashtags = entityTerms.map(toCamelHashtag).filter(Boolean).slice(0, 2);
  const yearMatch = (params.yearTag || params.summary || '').match(/\b(18|19|20)\d{2}\b/);
  const yearHashtag = yearMatch ? `#${yearMatch[0]}` : '';
  const pillarTag = `#${pillarEn.replace(/[^a-zA-Z0-9]/g, '').slice(0, 26)}`;

  const cleanedIncomingHashtags = (params.hashtags || []).filter(
    (h) => !/^#(archivehistory|archive_history)$/i.test(h.trim())
  );

  const baseTags = Array.from(
    new Set([
      ...cleanedIncomingHashtags,
      '#FinanceKiFiles',
      ...entityHashtags,
      pillarTag,
      ...(yearHashtag ? [yearHashtag] : []),
      ...(topicWords.slice(0, 2).map((w) => toCamelHashtag(w)).filter(Boolean)),
      '#HindiDocumentary',
    ])
  ).slice(0, 8);

  const ytTags = Array.from(
    new Set([
      'Finance ki files',
      ...entityTags,
      ...(entityTags[0] ? [`${entityTags[0]} story`, `${entityTags[0]} hindi`] : []),
      ...(yearMatch ? [`${topicWords[0] || pillarEn} ${yearMatch[0]}`] : []),
      ...topicWords.slice(0, 4),
      pillarEn,
      epicEn,
      'hindi financial documentary',
      'case study hindi',
    ].map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.length >= 3))
  ).slice(0, 15);

  const description = [
    summary,
    '',
    sourceBadge,
    '',
    params.ctaLoopLine || 'ऐसे ही गहरे आर्थिक विश्लेषण और बिज़नेस डॉक्यूमेंट्री के लिए Finance ki files को सब्सक्राइब करें।',
    '',
    baseTags.join(' '),
  ].join('\n');

  return {
    seoTitle,
    seoDescription: description,
    hashtags: baseTags,
    youtubeTags: ytTags,
    socialSeo: {
      youtube: {
        title: seoTitle,
        description,
        tags: ytTags,
        hashtags: baseTags,
      },
      instagram: {
        caption: `${summary}\n\n${sourceBadge}`,
        hashtags: baseTags.slice(0, 6),
      },
      facebook: {
        title: seoTitle,
        description,
        hashtags: baseTags.slice(0, 5),
      },
      twitter: {
        text: safeWordTrim(`${cleanTitle} — ${summary}`, 240),
        hashtags: baseTags.slice(0, 3),
      },
    },
  };
}
