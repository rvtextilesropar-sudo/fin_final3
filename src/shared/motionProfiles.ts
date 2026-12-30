import type { MBCameraMotion } from './mbRahasyaTypes';

export type MotionProfileId =
  | 'surgical_ledger'
  | 'documentary_drift'
  | 'high_tension_audit'
  | 'editorial_split'
  | 'minimalist_brief'
  | 'dossier_zoom'
  | 'contrast_pulse';

export type MotionCardPreset =
  | 'from_left'
  | 'from_right'
  | 'from_bottom'
  | 'scale_pop'
  | 'stamp_slam'
  | 'mask_wipe'
  | 'dual_slide'
  | 'elastic_pop';

export type MotionKenBurnsEasing =
  | 'sine_glide'
  | 'cubic_ease'
  | 'quad_in_out'
  | 'linear_drift'
  | 'expo_settle';

export type SfxPackId =
  | 'ledger_crisp'
  | 'cinema_sub'
  | 'newsroom_pulse'
  | 'minimal_soft'
  | 'archival_paper'
  | 'vault_tension';

export type NarrativeBeatTag = 'SHOCK' | 'MATH' | 'COMPARE' | 'MISTAKE';

export type VisualChapterMode = 'hook' | 'story' | 'breakdown';

export interface MotionProfileSpec {
  id: MotionProfileId;
  name: string;
  description: string;
  intentTags: NarrativeBeatTag[];
  beatMinSec: number;
  beatMaxSec: number;
  cardEntryPreset: MotionCardPreset;
  cardEntryDurSec: number;
  kenBurnsEasing: MotionKenBurnsEasing;
  kenBurnsZoomTarget: number;
  kenBurnsAmplitudeScale: number;
  transitionMode: 'hard_stop' | 'cross_dissolve' | 'punch_cut' | 'dual_slide' | 'mask_wipe' | 'compound_zoom' | 'alternate_wipe';
  hasTilt: boolean;
  stampScaleIn: boolean;
  elasticMicroPop: boolean;
  wipeAlternate: boolean;
  preferredCameraMotions: MBCameraMotion[];
  sfxPackId: SfxPackId;
}

export const SFX_PACK_IDS: readonly SfxPackId[] = [
  'ledger_crisp',
  'cinema_sub',
  'newsroom_pulse',
  'minimal_soft',
  'archival_paper',
  'vault_tension',
];

export const MOTION_PROFILE_IDS: readonly MotionProfileId[] = [
  'surgical_ledger',
  'documentary_drift',
  'high_tension_audit',
  'editorial_split',
  'minimalist_brief',
  'dossier_zoom',
  'contrast_pulse',
];

export const MOTION_PROFILES: Record<MotionProfileId, MotionProfileSpec> = {
  surgical_ledger: {
    id: 'surgical_ledger',
    name: 'Surgical Ledger',
    description: 'Math/margins: crisp horizontal slide + hard stop, linear slow push-in (1.03x), snappy 2.8–3.8s beats.',
    intentTags: ['MATH'],
    beatMinSec: 2.8,
    beatMaxSec: 3.8,
    cardEntryPreset: 'from_left',
    cardEntryDurSec: 0.18,
    kenBurnsEasing: 'linear_drift',
    kenBurnsZoomTarget: 1.03,
    kenBurnsAmplitudeScale: 0.72,
    transitionMode: 'hard_stop',
    hasTilt: false,
    stampScaleIn: false,
    elasticMicroPop: false,
    wipeAlternate: false,
    preferredCameraMotions: ['slow_push', 'pan_right', 'slow_push', 'pan_left'],
    sfxPackId: 'ledger_crisp',
  },
  documentary_drift: {
    id: 'documentary_drift',
    name: 'Documentary Drift',
    description: 'Case studies: soft vertical float + cross-dissolve, smooth bezier parallax/pan, measured 4.0–5.0s beats.',
    intentTags: [],
    beatMinSec: 4.0,
    beatMaxSec: 5.0,
    cardEntryPreset: 'from_bottom',
    cardEntryDurSec: 0.30,
    kenBurnsEasing: 'cubic_ease',
    kenBurnsZoomTarget: 1.075,
    kenBurnsAmplitudeScale: 1.05,
    transitionMode: 'cross_dissolve',
    hasTilt: false,
    stampScaleIn: false,
    elasticMicroPop: false,
    wipeAlternate: false,
    preferredCameraMotions: ['drift_up', 'pan_right', 'slow_push', 'pan_left'],
    sfxPackId: 'cinema_sub',
  },
  high_tension_audit: {
    id: 'high_tension_audit',
    name: 'High-Tension Audit',
    description: 'Failures/scams: stamp/slam scale-in (1.15x -> 1.0x), quick zoom-in punch on loss/mistake lines, fast-to-slow contrast.',
    intentTags: ['SHOCK', 'MISTAKE'],
    beatMinSec: 2.6,
    beatMaxSec: 4.4,
    cardEntryPreset: 'stamp_slam',
    cardEntryDurSec: 0.16,
    kenBurnsEasing: 'expo_settle',
    kenBurnsZoomTarget: 1.12,
    kenBurnsAmplitudeScale: 1.25,
    transitionMode: 'punch_cut',
    hasTilt: false,
    stampScaleIn: true,
    elasticMicroPop: false,
    wipeAlternate: false,
    preferredCameraMotions: ['zoom_in_punch', 'pull_out_reveal', 'zoom_in_punch', 'pan_left'],
    sfxPackId: 'vault_tension',
  },
  editorial_split: {
    id: 'editorial_split',
    name: 'Editorial Split',
    description: 'Comparisons/debates: opposing left/right dual slide, subtle zoom-out, rhythmic 3.5–4.5s beats.',
    intentTags: ['COMPARE'],
    beatMinSec: 3.5,
    beatMaxSec: 4.5,
    cardEntryPreset: 'dual_slide',
    cardEntryDurSec: 0.24,
    kenBurnsEasing: 'quad_in_out',
    kenBurnsZoomTarget: 1.06,
    kenBurnsAmplitudeScale: 0.96,
    transitionMode: 'dual_slide',
    hasTilt: false,
    stampScaleIn: false,
    elasticMicroPop: false,
    wipeAlternate: false,
    preferredCameraMotions: ['pull_out_reveal', 'pan_left', 'pan_right', 'pull_out_reveal'],
    sfxPackId: 'newsroom_pulse',
  },
  minimalist_brief: {
    id: 'minimalist_brief',
    name: 'Minimalist Brief',
    description: 'Rules/steps: clean mask wipe + fade, ultra-subtle drift, steady 3.8–4.8s beats.',
    intentTags: [],
    beatMinSec: 3.8,
    beatMaxSec: 4.8,
    cardEntryPreset: 'mask_wipe',
    cardEntryDurSec: 0.26,
    kenBurnsEasing: 'sine_glide',
    kenBurnsZoomTarget: 1.035,
    kenBurnsAmplitudeScale: 0.68,
    transitionMode: 'mask_wipe',
    hasTilt: false,
    stampScaleIn: false,
    elasticMicroPop: false,
    wipeAlternate: false,
    preferredCameraMotions: ['slow_push', 'drift_up', 'slow_push', 'pan_right'],
    sfxPackId: 'minimal_soft',
  },
  dossier_zoom: {
    id: 'dossier_zoom',
    name: 'Dossier Zoom',
    description: 'Investigations/timelines: slow compound push-in + subtle tilt, corner-anchored card reveals, 3.2–4.4s beats.',
    intentTags: ['SHOCK', 'MATH'],
    beatMinSec: 3.2,
    beatMaxSec: 4.4,
    cardEntryPreset: 'from_right',
    cardEntryDurSec: 0.22,
    kenBurnsEasing: 'cubic_ease',
    kenBurnsZoomTarget: 1.09,
    kenBurnsAmplitudeScale: 1.08,
    transitionMode: 'compound_zoom',
    hasTilt: true,
    stampScaleIn: false,
    elasticMicroPop: false,
    wipeAlternate: false,
    preferredCameraMotions: ['slow_push', 'zoom_in_punch', 'drift_up', 'pan_left'],
    sfxPackId: 'archival_paper',
  },
  contrast_pulse: {
    id: 'contrast_pulse',
    name: 'Contrast Pulse',
    description: 'Profit vs. trap reveals: elastic micro-pop on key figures, alternating horizontal/vertical wipes, 3.0–4.2s beats.',
    intentTags: ['COMPARE', 'MISTAKE'],
    beatMinSec: 3.0,
    beatMaxSec: 4.2,
    cardEntryPreset: 'elastic_pop',
    cardEntryDurSec: 0.20,
    kenBurnsEasing: 'quad_in_out',
    kenBurnsZoomTarget: 1.08,
    kenBurnsAmplitudeScale: 1.12,
    transitionMode: 'alternate_wipe',
    hasTilt: false,
    stampScaleIn: false,
    elasticMicroPop: true,
    wipeAlternate: true,
    preferredCameraMotions: ['zoom_in_punch', 'pan_right', 'pull_out_reveal', 'drift_up'],
    sfxPackId: 'newsroom_pulse',
  },
};

function hashKey(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function resolveMotionProfile(id?: string | null): MotionProfileSpec {
  if (id && id in MOTION_PROFILES) {
    return MOTION_PROFILES[id as MotionProfileId];
  }
  return MOTION_PROFILES.documentary_drift;
}

export function resolveProfileXfadeTransition(
  profile: MotionProfileSpec,
  sceneIndex: number,
  seed = 0
): string {
  const idx = Math.abs(Math.round(sceneIndex + seed));
  if (profile.wipeAlternate || profile.transitionMode === 'alternate_wipe') {
    const cycle = ['wipeleft', 'wipeup', 'wiperight', 'wipedown'];
    return cycle[idx % cycle.length];
  }
  switch (profile.transitionMode) {
    case 'hard_stop':
      return idx % 2 === 0 ? 'fade' : 'fadeblack';
    case 'cross_dissolve':
      return idx % 2 === 0 ? 'fade' : 'smoothleft';
    case 'punch_cut':
      return idx % 2 === 0 ? 'fadeblack' : 'wipeleft';
    case 'dual_slide':
      return idx % 2 === 0 ? 'slideleft' : 'slideright';
    case 'mask_wipe':
      return idx % 2 === 0 ? 'wiperight' : 'wipeleft';
    case 'compound_zoom':
      return idx % 2 === 0 ? 'circleopen' : 'fade';
    default:
      return 'fade';
  }
}

export function selectNextMotionProfile(params: {
  recentMotionProfiles: string[];
  episodeKey: string;
  cooldownWindow?: number;
  scriptTags?: NarrativeBeatTag[];
  requestedProfileId?: string | null;
}): { profile: MotionProfileSpec; poolReset: boolean; skippedCount: number } {
  if (params.requestedProfileId && params.requestedProfileId in MOTION_PROFILES) {
    return {
      profile: MOTION_PROFILES[params.requestedProfileId as MotionProfileId],
      poolReset: false,
      skippedCount: 0,
    };
  }

  // Clamp cooldown window strictly to [1, MOTION_PROFILE_IDS.length - 1]; default 4.
  const requestedWindow = Math.round(params.cooldownWindow ?? 4);
  const windowSize = Math.max(1, Math.min(MOTION_PROFILE_IDS.length - 1, requestedWindow));
  const recentBlocked = new Set(
    params.recentMotionProfiles.slice(0, windowSize).filter(Boolean)
  );

  let candidates = MOTION_PROFILE_IDS.filter((id) => !recentBlocked.has(id));
  let poolReset = false;
  if (candidates.length === 0) {
    const mostRecent = params.recentMotionProfiles[0];
    candidates = MOTION_PROFILE_IDS.filter((id) => id !== mostRecent);
    poolReset = true;
  }

  const tagSet = new Set(params.scriptTags || []);
  const seed = hashKey(`${params.episodeKey}:motion_profile`);
  if (tagSet.size > 0) {
    const scored = candidates.map((id) => {
      const spec = MOTION_PROFILES[id];
      const matchCount = spec.intentTags.filter((t) => tagSet.has(t)).length;
      return { id, matchCount, tie: hashKey(`${params.episodeKey}:${id}`) };
    });
    const maxScore = Math.max(...scored.map((s) => s.matchCount));
    if (maxScore > 0) {
      const best = scored
        .filter((s) => s.matchCount === maxScore)
        .sort((a, b) => a.tie - b.tie);
      return {
        profile: MOTION_PROFILES[best[0].id],
        poolReset,
        skippedCount: recentBlocked.size,
      };
    }
  }

  const chosenId = candidates[seed % candidates.length];
  return {
    profile: MOTION_PROFILES[chosenId],
    poolReset,
    skippedCount: recentBlocked.size,
  };
}

export function selectNextSfxPackId(params: {
  recentSfxPackIds: string[];
  episodeKey: string;
  preferredPackId?: SfxPackId;
  cooldownWindow?: number;
}): SfxPackId {
  const windowSize = Math.max(1, Math.min(SFX_PACK_IDS.length - 1, Math.round(params.cooldownWindow ?? 3)));
  const blocked = new Set(params.recentSfxPackIds.slice(0, windowSize).filter(Boolean));
  if (params.preferredPackId && !blocked.has(params.preferredPackId)) {
    return params.preferredPackId;
  }
  const available = SFX_PACK_IDS.filter((id) => !blocked.has(id));
  const pool = available.length > 0 ? available : SFX_PACK_IDS;
  return pool[hashKey(`${params.episodeKey}:sfx_pack`) % pool.length];
}

// ---------------------------------------------------------------------------
// Narrative Beat Tags: [BEAT:SHOCK], [BEAT:MATH], [BEAT:COMPARE], [BEAT:MISTAKE]
// ---------------------------------------------------------------------------

const BEAT_TAG_RE = /\[BEAT:(SHOCK|MATH|COMPARE|MISTAKE)\]/gi;

export interface ParsedNarrativeBeatTags {
  cleanText: string;
  tags: NarrativeBeatTag[];
  primaryTag: NarrativeBeatTag | null;
  tagPositions: Array<{ tag: NarrativeBeatTag; charIndex: number }>;
}

export function stripNarrativeBeatTags(text: string): string {
  return String(text || '')
    .replace(BEAT_TAG_RE, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,।.?!:;])/g, '$1')
    .trim();
}

export function parseNarrativeBeatTags(text: string): ParsedNarrativeBeatTags {
  const raw = String(text || '');
  const tagPositions: Array<{ tag: NarrativeBeatTag; charIndex: number }> = [];
  const seen = new Set<NarrativeBeatTag>();
  const tags: NarrativeBeatTag[] = [];

  BEAT_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BEAT_TAG_RE.exec(raw)) !== null) {
    const tag = match[1].toUpperCase() as NarrativeBeatTag;
    tagPositions.push({ tag, charIndex: match.index });
    if (!seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }

  return {
    cleanText: stripNarrativeBeatTags(raw),
    tags,
    primaryTag: tags[0] ?? null,
    tagPositions,
  };
}

export interface BeatTagMotionOverride {
  cardPreset: MotionCardPreset;
  cameraMotion: MBCameraMotion;
  preferredChapterMode?: VisualChapterMode;
  sfxHint: 'bass_drop' | 'number_pop' | 'whoosh' | 'loss_thud';
  stampScaleIn: boolean;
  triggersPatternInterrupt: boolean;
}

export function resolveBeatTagMotionOverride(tag: NarrativeBeatTag): BeatTagMotionOverride {
  switch (tag) {
    case 'SHOCK':
      return {
        cardPreset: 'stamp_slam',
        cameraMotion: 'zoom_in_punch',
        preferredChapterMode: 'story',
        sfxHint: 'bass_drop',
        stampScaleIn: true,
        triggersPatternInterrupt: true,
      };
    case 'MISTAKE':
      return {
        cardPreset: 'stamp_slam',
        cameraMotion: 'zoom_in_punch',
        preferredChapterMode: 'breakdown',
        sfxHint: 'loss_thud',
        stampScaleIn: true,
        triggersPatternInterrupt: true,
      };
    case 'MATH':
      return {
        cardPreset: 'from_left',
        cameraMotion: 'slow_push',
        preferredChapterMode: 'breakdown',
        sfxHint: 'number_pop',
        stampScaleIn: false,
        triggersPatternInterrupt: false,
      };
    case 'COMPARE':
      return {
        cardPreset: 'dual_slide',
        cameraMotion: 'pull_out_reveal',
        preferredChapterMode: 'breakdown',
        sfxHint: 'whoosh',
        stampScaleIn: false,
        triggersPatternInterrupt: false,
      };
  }
}

// ---------------------------------------------------------------------------
// Visual Chapter Resets: Hook Mode (0:00-0:30), Story Mode, Breakdown Mode
// ---------------------------------------------------------------------------

export function resolveVisualChapterMode(params: {
  sceneIndex: number;
  sceneStartGlobalSec: number;
  sceneRole?: string;
  tags?: NarrativeBeatTag[];
  hasNumbers?: boolean;
  hasComparison?: boolean;
}): VisualChapterMode {
  const tags = params.tags || [];
  // Hook Mode governs the opening 0:00–0:30 window for high retention with snappy 2.5–3.5s cuts
  if (params.sceneIndex === 0 || params.sceneStartGlobalSec < 30 || params.sceneRole === 'hook') {
    return 'hook';
  }
  if (tags.includes('MATH') || tags.includes('COMPARE') || params.hasComparison || params.hasNumbers) {
    return 'breakdown';
  }
  return 'story';
}

export function getChapterModeBeatRange(
  mode: VisualChapterMode,
  profile: MotionProfileSpec
): { minSec: number; maxSec: number } {
  if (mode === 'hook') {
    return { minSec: 2.5, maxSec: 3.5 };
  }
  if (mode === 'breakdown') {
    return {
      minSec: Math.max(2.6, Math.min(profile.beatMinSec, 3.2)),
      maxSec: Math.max(3.6, Math.min(profile.beatMaxSec, 4.4)),
    };
  }
  return {
    minSec: Math.max(2.8, profile.beatMinSec),
    maxSec: Math.min(5.0, profile.beatMaxSec),
  };
}

// ---------------------------------------------------------------------------
// Mid-Video Pattern-Interrupt Beat (40–50% mark OR [BEAT:MISTAKE]/[BEAT:SHOCK])
// ---------------------------------------------------------------------------

export interface PatternInterruptPlan {
  sceneIndex: number;
  startGlobalSec: number;
  endGlobalSec: number;
  durationSec: number;
  headline: string;
  tag: 'MISTAKE' | 'SHOCK' | 'PIVOT';
  bgmDipDb: number;
  source: 'beat_tag' | 'midpoint';
}

/**
 * Truncates text safely at grapheme & word boundaries so Devanagari matras/conjuncts
 * and words are never cut mid-character.
 */
export function truncateWordSafe(
  raw: string,
  maxChars: number,
  options?: { ellipsis?: boolean }
): string {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  const limit = Math.max(4, Math.floor(maxChars));
  if (!s || s.length <= limit) return s;

  const useEllipsis = options?.ellipsis !== false;
  const targetLen = useEllipsis ? Math.max(2, limit - 1) : limit;

  const SegmenterCtor = (Intl as unknown as {
    Segmenter?: new (locale?: string, opts?: { granularity: 'grapheme' }) => {
      segment(input: string): Iterable<{ segment: string }>;
    };
  }).Segmenter;

  const units = SegmenterCtor
    ? Array.from(new SegmenterCtor('hi', { granularity: 'grapheme' }).segment(s), (x) => x.segment)
    : Array.from(s);

  let prefix = '';
  for (const unit of units) {
    if ((prefix + unit).length > targetLen) break;
    prefix += unit;
  }

  const lastSpace = prefix.lastIndexOf(' ');
  const nextCharAfterPrefix = s[prefix.length] || '';
  const cutMidWord = nextCharAfterPrefix !== '' && !/[\s।,.;:!?\-–—]/.test(nextCharAfterPrefix);
  const snapped =
    cutMidWord && lastSpace >= Math.floor(targetLen * 0.45)
      ? prefix.slice(0, lastSpace)
      : prefix;

  const cleaned = snapped.replace(/[\s,;:।\-–—]+$/g, '').trim();
  if (!cleaned) return s.slice(0, limit);
  return useEllipsis && cleaned.length < s.length ? `${cleaned}…` : cleaned;
}

export function planMidVideoPatternInterrupt(params: {
  scenes: Array<{
    sceneIndex: number;
    startGlobalSec: number;
    durationSec: number;
    role?: string;
    caption: string;
    tags?: NarrativeBeatTag[];
  }>;
  totalDurationSec: number;
}): PatternInterruptPlan | null {
  const { scenes, totalDurationSec } = params;
  if (!scenes.length || totalDurationSec < 18) return null;

  const midLow = totalDurationSec * 0.35;
  const midHigh = totalDurationSec * 0.65;
  const targetMid = totalDurationSec * 0.45;

  // Priority 1: explicit [BEAT:MISTAKE] or [BEAT:SHOCK] inside the middle window (skip scene 0)
  const taggedCandidates = scenes.filter(
    (s) =>
      s.sceneIndex > 0 &&
      s.durationSec >= 2.2 &&
      (s.tags?.includes('MISTAKE') || s.tags?.includes('SHOCK')) &&
      s.startGlobalSec >= midLow * 0.6 &&
      s.startGlobalSec <= midHigh * 1.1
  );

  let chosen = taggedCandidates.sort(
    (a, b) => Math.abs(a.startGlobalSec - targetMid) - Math.abs(b.startGlobalSec - targetMid)
  )[0];
  let source: PatternInterruptPlan['source'] = 'beat_tag';

  // Priority 2: any non-hook scene closest to 40–50% midpoint
  if (!chosen) {
    source = 'midpoint';
    const eligible = scenes.filter((s) => s.sceneIndex > 0 && s.durationSec >= 2.4 && s.role !== 'cta');
    if (eligible.length === 0) return null;
    chosen = eligible.sort(
      (a, b) => Math.abs(a.startGlobalSec - targetMid) - Math.abs(b.startGlobalSec - targetMid)
    )[0];
  }

  // Visual breathing room strictly inside 1.2–1.5s
  const durSec = Math.max(1.2, Math.min(1.5, Number(Math.min(1.38, chosen.durationSec * 0.42).toFixed(2))));
  const startGlobalSec = Number(
    Math.max(chosen.startGlobalSec + 0.15, Math.min(totalDurationSec - durSec - 1.0, chosen.startGlobalSec + 0.25)).toFixed(3)
  );
  const tag: PatternInterruptPlan['tag'] = chosen.tags?.includes('MISTAKE')
    ? 'MISTAKE'
    : chosen.tags?.includes('SHOCK')
      ? 'SHOCK'
      : 'PIVOT';

  const cleanHeadline = truncateWordSafe(
    stripNarrativeBeatTags(chosen.caption || '')
      .split(/[।!?.]/)[0]
      .trim(),
    76,
    { ellipsis: false }
  );

  return {
    sceneIndex: chosen.sceneIndex,
    startGlobalSec,
    endGlobalSec: Number((startGlobalSec + durSec).toFixed(3)),
    durationSec: durSec,
    headline:
      cleanHeadline ||
      (tag === 'MISTAKE'
        ? 'यहीं होती है सबसे बड़ी गलती!'
        : tag === 'SHOCK'
          ? 'असली सच यहाँ बदलता है।'
          : 'ज़रा रुककर असली गणित देखिए।'),
    tag,
    bgmDipDb: -6,
    source,
  };
}
