import type { MBSceneBeat, MBScriptBlueprint } from './mbRahasyaTypes';

export type AssetAllocationAssetType =
  | 'broll_ai'
  | 'ledger_canvas'
  | 'data_card'
  | 'comparison_card'
  | 'signature_anchor';

export type AssetReusePolicy =
  | 'once'
  | 'cap_2_cross_act'
  | 'cap_2_with_delta'
  | 'cap_3_with_delta'
  | 'once_callback';

export type AuditStatus = 'Safe' | 'Warning' | 'Avoid';

export interface AssetBudgetPolicy {
  targetAvgBeatSec?: number;
  distinctAssetRatio?: number;
  maxBrollReuse?: number;
  maxCanvasReuse?: number;
  minReuseGapRatio?: number;
  signatureAnchorAssetKey?: string;
}

export interface NormalizedSceneShotSpec {
  slot: string;
  assetType: AssetAllocationAssetType;
  targetDurationSec?: number;
  imagePrompt?: string;
  imageAssetKey?: string;
  imageAssetId?: number | null;
  assetRef?: string;
  reuseGroupId?: string;
  onScreenDelta?: string;
  reusePolicy: AssetReusePolicy;
  subjectTag?: string;
}

export interface EpisodeAssetBudget {
  runtimeSec: number;
  runtimeMinutes: number;
  targetAvgBeatSec: number;
  estimatedBeatsMin: number;
  estimatedBeatsMax: number;
  estimatedBeatsTarget: number;
  distinctAssetTargetMin: number;
  distinctAssetTargetMax: number;
  distinctAssetRatio: number;
  brollReuseCap: number;
  canvasReuseCap: number;
  signatureAnchorCallbackCap: number;
  safeGapMinSec: number;
  safeGapMaxSec: number;
  warningGapMinSec: number;
  avoidGapMaxSec: number;
  recommendedBrollCount: number;
  recommendedCanvasCardCount: number;
  policyLabel: string;
}

export interface TimelineBeatInput {
  beatNumber?: number;
  sceneIndex: number;
  actId?: string;
  startSec: number;
  durationSec: number;
  assetId: string;
  assetType: AssetAllocationAssetType;
  reuseGroupId?: string;
  onScreenDelta?: string;
  cropOrZoomOnly?: boolean;
  notes?: string;
}

export interface TimelineAuditRow {
  beatNumber: number;
  sceneIndex: number;
  actId: string;
  timestamp: string;
  startSec: number;
  durationSec: number;
  assetId: string;
  assetType: AssetAllocationAssetType;
  holdStatus: AuditStatus;
  gapStatus: AuditStatus;
  reuseStatus: AuditStatus;
  overallStatus: AuditStatus;
  reuseCountSoFar: number;
  gapSinceLastUseSec: number | null;
  onScreenDelta: string;
  notes: string;
}

export interface AssetSwapRecommendation {
  beatNumber: number;
  sceneIndex: number;
  timestamp: string;
  assetId: string;
  assetType: AssetAllocationAssetType;
  severity: 'Warning' | 'Avoid';
  reason: string;
  recommendation: string;
}

export interface EpisodeAssetAuditReport {
  budget: EpisodeAssetBudget;
  rows: TimelineAuditRow[];
  swapRecommendations: AssetSwapRecommendation[];
  summary: {
    totalBeats: number;
    distinctAssets: number;
    distinctRatio: number;
    safeBeats: number;
    warningBeats: number;
    avoidBeats: number;
    holdAvoidCount: number;
    holdWarningCount: number;
    reuseViolations: number;
    gapViolations: number;
    backToBackRepeats: number;
    missingDeltaCanvasRepeats: number;
    motionOnlyRescuesFlagged: number;
    maxSingleHoldSec: number;
    maxReuseCount: number;
    minReuseGapSec: number | null;
    meetsDistinctTarget: boolean;
  };
  warnings: string[];
  blockers: string[];
}

export const SVG_RENDERED_ASSET_TYPES = new Set<AssetAllocationAssetType>([
  'ledger_canvas',
  'data_card',
  'comparison_card',
]);

export function requiresAiImageGeneration(shot: {
  assetType: AssetAllocationAssetType;
  assetRef?: string | null;
}): boolean {
  if (SVG_RENDERED_ASSET_TYPES.has(shot.assetType)) return false;
  if (shot.assetType === 'signature_anchor' && String(shot.assetRef || '').trim().length > 0) {
    return false;
  }
  return true;
}

export function formatMmSs(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Computes runtime-scaled visual beat count, distinct asset target (55–65%),
 * active reuse caps, and gap thresholds for a Hindi finance documentary video.
 */
export function computeEpisodeAssetBudget(
  runtimeSec: number,
  policy?: AssetBudgetPolicy | null
): EpisodeAssetBudget {
  const safeRuntime = Math.max(30, Number.isFinite(runtimeSec) ? runtimeSec : 300);
  const runtimeMinutes = Number((safeRuntime / 60).toFixed(2));
  const targetAvgBeatSec = Math.max(
    3.0,
    Math.min(5.0, Number(policy?.targetAvgBeatSec ?? 4.0))
  );
  const estimatedBeatsMin = Math.max(1, Math.floor(safeRuntime / 4.5));
  const estimatedBeatsMax = Math.max(estimatedBeatsMin, Math.ceil(safeRuntime / 3.8));
  const estimatedBeatsTarget = Math.max(1, Math.round(safeRuntime / targetAvgBeatSec));

  const distinctAssetRatio = Math.max(
    0.55,
    Math.min(0.65, Number(policy?.distinctAssetRatio ?? 0.6))
  );
  const distinctAssetTargetMin = Math.max(1, Math.round(estimatedBeatsTarget * 0.55));
  const distinctAssetTargetMax = Math.max(
    distinctAssetTargetMin,
    Math.round(estimatedBeatsTarget * 0.65)
  );

  let defaultBrollCap = 2;
  let defaultCanvasCap = 3;
  let policyLabel = '<=6 min (cap 2× B-roll, 3× updated canvas)';
  if (safeRuntime > 6 * 60 && safeRuntime <= 10.5 * 60) {
    defaultBrollCap = 2;
    defaultCanvasCap = 3;
    policyLabel = '7–10 min (1–2× target, 3× updated canvas only)';
  } else if (safeRuntime > 10.5 * 60) {
    defaultBrollCap = 2;
    defaultCanvasCap = 3;
    policyLabel = '11–15+ min (1–2× B-roll, up to 3× recurring canvas/anchor across acts)';
  }

  const brollReuseCap = Math.max(
    1,
    Math.min(2, Math.round(policy?.maxBrollReuse ?? defaultBrollCap))
  );
  const canvasReuseCap = Math.max(
    2,
    Math.min(3, Math.round(policy?.maxCanvasReuse ?? defaultCanvasCap))
  );

  const safeGapRatio = Math.max(0.2, Math.min(0.3, Number(policy?.minReuseGapRatio ?? 0.2)));
  const safeGapMinSec = Number(Math.max(15, safeRuntime * safeGapRatio).toFixed(1));
  const safeGapMaxSec = Number(Math.max(safeGapMinSec, safeRuntime * 0.3).toFixed(1));
  const warningGapMinSec = Number(Math.max(10, safeRuntime * 0.08).toFixed(1));
  const avoidGapMaxSec = Number(Math.min(30, safeRuntime * 0.16).toFixed(1));

  const targetMidDistinct = Math.round((distinctAssetTargetMin + distinctAssetTargetMax) / 2);
  const recommendedBrollCount = Math.max(1, Math.round(targetMidDistinct * 0.63));
  const recommendedCanvasCardCount = Math.max(0, targetMidDistinct - recommendedBrollCount);

  return {
    runtimeSec: Number(safeRuntime.toFixed(1)),
    runtimeMinutes,
    targetAvgBeatSec,
    estimatedBeatsMin,
    estimatedBeatsMax,
    estimatedBeatsTarget,
    distinctAssetTargetMin,
    distinctAssetTargetMax,
    distinctAssetRatio,
    brollReuseCap,
    canvasReuseCap,
    signatureAnchorCallbackCap: 1,
    safeGapMinSec,
    safeGapMaxSec,
    warningGapMinSec,
    avoidGapMaxSec,
    recommendedBrollCount,
    recommendedCanvasCardCount,
    policyLabel,
  };
}

export function evaluateSingleHoldStatus(durationSec: number): AuditStatus {
  if (!Number.isFinite(durationSec) || durationSec <= 5.05) return 'Safe';
  if (durationSec <= 8.05) return 'Warning';
  return 'Avoid';
}

export function evaluateReuseGapStatus(
  gapSec: number | null,
  budget: EpisodeAssetBudget
): AuditStatus {
  if (gapSec === null) return 'Safe';
  if (gapSec <= Math.max(budget.avoidGapMaxSec, 0) || gapSec < 30 && budget.runtimeSec >= 180) {
    return 'Avoid';
  }
  if (gapSec <= 0.1) return 'Avoid';
  if (gapSec >= budget.safeGapMinSec) return 'Safe';
  if (gapSec >= budget.warningGapMinSec) return 'Warning';
  return 'Avoid';
}

function worstStatus(a: AuditStatus, b: AuditStatus, c: AuditStatus): AuditStatus {
  if (a === 'Avoid' || b === 'Avoid' || c === 'Avoid') return 'Avoid';
  if (a === 'Warning' || b === 'Warning' || c === 'Warning') return 'Warning';
  return 'Safe';
}

function defaultPolicyForAssetType(assetType: AssetAllocationAssetType): AssetReusePolicy {
  switch (assetType) {
    case 'ledger_canvas':
      return 'cap_3_with_delta';
    case 'data_card':
    case 'comparison_card':
      return 'cap_2_with_delta';
    case 'signature_anchor':
      return 'once_callback';
    case 'broll_ai':
    default:
      return 'cap_2_cross_act';
  }
}

/**
 * Normalizes a scene's visual shots array. If `scene.shots` is omitted, gracefully
 * derives slots A and B from legacy `imageAssetKey` / `secondaryImageAssetKey`.
 */
export function getSceneEffectiveShots(
  scene: Partial<MBSceneBeat>
): NormalizedSceneShotSpec[] {
  const customShots = (scene as { shots?: unknown }).shots;
  if (Array.isArray(customShots) && customShots.length > 0) {
    return customShots.map((raw, idx) => {
      const s = (raw || {}) as Record<string, unknown>;
      const rawType = String(s.assetType || 'broll_ai').trim();
      const assetType: AssetAllocationAssetType =
        rawType === 'ledger_canvas' ||
        rawType === 'data_card' ||
        rawType === 'comparison_card' ||
        rawType === 'signature_anchor'
          ? rawType
          : 'broll_ai';
      const rawPolicy = String(s.reusePolicy || '').trim();
      const reusePolicy: AssetReusePolicy =
        rawPolicy === 'once' ||
        rawPolicy === 'cap_2_cross_act' ||
        rawPolicy === 'cap_2_with_delta' ||
        rawPolicy === 'cap_3_with_delta' ||
        rawPolicy === 'once_callback'
          ? rawPolicy
          : defaultPolicyForAssetType(assetType);
      const slot = String(s.slot || String.fromCharCode(65 + idx)).trim().toUpperCase();
      return {
        slot,
        assetType,
        targetDurationSec:
          typeof s.targetDurationSec === 'number' && Number.isFinite(s.targetDurationSec)
            ? s.targetDurationSec
            : undefined,
        imagePrompt: typeof s.imagePrompt === 'string' ? s.imagePrompt : undefined,
        imageAssetKey: typeof s.imageAssetKey === 'string' ? s.imageAssetKey : undefined,
        imageAssetId:
          typeof s.imageAssetId === 'number' && Number.isFinite(s.imageAssetId)
            ? s.imageAssetId
            : null,
        assetRef: typeof s.assetRef === 'string' ? s.assetRef : undefined,
        reuseGroupId: typeof s.reuseGroupId === 'string' ? s.reuseGroupId : undefined,
        onScreenDelta: typeof s.onScreenDelta === 'string' ? s.onScreenDelta : undefined,
        reusePolicy,
        subjectTag: typeof s.subjectTag === 'string' ? s.subjectTag : undefined,
      };
    });
  }

  // Backward-compatible fallback for existing A/B scripts
  const legacy: NormalizedSceneShotSpec[] = [
    {
      slot: 'A',
      assetType: 'broll_ai',
      imagePrompt: scene.imagePrompt,
      imageAssetKey: scene.imageAssetKey,
      imageAssetId: scene.imageAssetId ?? null,
      reusePolicy: 'cap_2_cross_act',
    },
  ];
  if (scene.secondaryImageAssetKey || scene.secondaryImagePrompt) {
    legacy.push({
      slot: 'B',
      assetType: 'broll_ai',
      imagePrompt: scene.secondaryImagePrompt,
      imageAssetKey: scene.secondaryImageAssetKey,
      imageAssetId: scene.secondaryImageAssetId ?? null,
      reusePolicy: 'cap_2_cross_act',
    });
  }
  return legacy;
}

export function buildBlueprintPreGenAssetSummary(
  blueprint: Pick<MBScriptBlueprint, 'durationSec' | 'scenes' | 'assetBudgetPolicy'>
): {
  budget: EpisodeAssetBudget;
  totalConfiguredShots: number;
  aiShotsRequired: number;
  svgCanvasCardBeats: number;
  callbackShots: number;
  distinctAiPromptsOrKeys: number;
  shortfallNote: string | null;
} {
  const scenes = Array.isArray(blueprint.scenes) ? blueprint.scenes : [];
  const totalSceneSec = scenes.reduce(
    (sum, s) => sum + (Number.isFinite(s.durationSec) && s.durationSec > 0 ? s.durationSec : 0),
    0
  );
  const runtimeSec = totalSceneSec > 0 ? totalSceneSec : Number(blueprint.durationSec || 300);
  const budget = computeEpisodeAssetBudget(runtimeSec, blueprint.assetBudgetPolicy);

  let totalConfiguredShots = 0;
  let aiShotsRequired = 0;
  let svgCanvasCardBeats = 0;
  let callbackShots = 0;
  const distinctKeys = new Set<string>();

  scenes.forEach((sc, i) => {
    const shots = getSceneEffectiveShots(sc);
    for (const sh of shots) {
      totalConfiguredShots++;
      if (SVG_RENDERED_ASSET_TYPES.has(sh.assetType)) {
        svgCanvasCardBeats++;
        distinctKeys.add(sh.reuseGroupId || `svg_s${i + 1}_${sh.slot}`);
      } else if (sh.assetType === 'signature_anchor' && sh.assetRef) {
        callbackShots++;
      } else {
        aiShotsRequired++;
        distinctKeys.add(sh.imageAssetKey || `ai_s${i + 1}_${sh.slot}`);
      }
    }
  });

  const shortfall = budget.distinctAssetTargetMin - distinctKeys.size;
  const shortfallNote =
    shortfall > 0
      ? `Runtime ${budget.runtimeMinutes}m -> ~${budget.estimatedBeatsTarget} beats -> target ${budget.distinctAssetTargetMin}-${budget.distinctAssetTargetMax} distinct visuals (currently ${distinctKeys.size}; add ~${shortfall} more B-roll shots or convert beats to updated ledger/chart cards).`
      : null;

  return {
    budget,
    totalConfiguredShots,
    aiShotsRequired,
    svgCanvasCardBeats,
    callbackShots,
    distinctAiPromptsOrKeys: distinctKeys.size,
    shortfallNote,
  };
}

/**
 * Budget-aware beat asset allocator replacing blind `bi % 2` ping-ponging inside a scene.
 * Prioritizes:
 *   1. Distinct scene shots (A, B, C, D...) that have not yet been used back-to-back.
 *   2. Non-B-roll visual resets (`data_card`, `ledger_canvas`, `comparison_card`) so B-roll isn't ping-ponged.
 *   3. Cross-act eligible fallback assets respecting runtime gap & reuse caps.
 */
export interface BeatAllocationCandidate {
  id: string;
  assetType: AssetAllocationAssetType;
  streamIndex: number; // FFmpeg input index (>=0 for PNG/image, -1 for SVG/card beat)
  reuseGroupId?: string;
  onScreenDelta?: string;
  isPrimary?: boolean;
}

export function allocateBeatAssetsForScene(params: {
  beatCount: number;
  beatStartTimesSec: number[];
  beatDurationsSec: number[];
  sceneIndex: number;
  actId: string;
  candidates: BeatAllocationCandidate[];
  runtimeSec: number;
  priorUsage: Map<string, { count: number; lastEndSec: number; lastActId: string }>;
  lastAssetId: string | null;
  policy?: AssetBudgetPolicy | null;
}): BeatAllocationCandidate[] {
  const budget = computeEpisodeAssetBudget(params.runtimeSec, params.policy);
  const pool = params.candidates;
  if (pool.length === 0) return [];

  const chosen: BeatAllocationCandidate[] = [];
  let prevId = params.lastAssetId;

  for (let bi = 0; bi < params.beatCount; bi++) {
    const startSec = params.beatStartTimesSec[bi] ?? 0;
    const durSec = params.beatDurationsSec[bi] ?? 4.0;

    // Score each candidate: strongly prefer unused, non-back-to-back, cap-compliant assets
    let best = pool[0];
    let bestScore = -Infinity;

    for (let ci = 0; ci < pool.length; ci++) {
      const cand = pool[ci];
      const key = cand.reuseGroupId || cand.id;
      const prev = params.priorUsage.get(key);
      const count = prev?.count ?? 0;
      const gapSec = prev ? Math.max(0, startSec - prev.lastEndSec) : null;
      const cap =
        cand.assetType === 'ledger_canvas'
          ? budget.canvasReuseCap
          : cand.assetType === 'signature_anchor'
            ? budget.signatureAnchorCallbackCap + 1
            : budget.brollReuseCap;

      let score = 0;
      if (cand.id === prevId || key === prevId) {
        score -= 500; // hard penalty for back-to-back repeat
      }
      if (count === 0) {
        score += 120; // fresh asset strongly preferred
      } else if (count < cap) {
        score += 20 - count * 15;
      } else {
        score -= 200 + (count - cap) * 50; // exceeded episode cap
      }

      if (gapSec !== null) {
        if (gapSec >= budget.safeGapMinSec) {
          score += 55;
        } else if (gapSec >= budget.warningGapMinSec) {
          score += 10;
        } else {
          score -= 80;
        }
      }

      if (prev && prev.lastActId !== params.actId) {
        score += 18; // reward cross-act spacing
      }

      // On multi-beat scenes with limited B-roll, interleave clean card/canvas resets at beat >= 2 (1x each)
      if (SVG_RENDERED_ASSET_TYPES.has(cand.assetType)) {
        if (bi >= 2 && count === 0) {
          score += 42;
        } else if (bi < 2) {
          score -= 140;
        } else if (count >= 1) {
          score -= 160;
        }
      }

      // Keep beat 0 biased toward primary shot when fresh
      if (bi === 0 && cand.isPrimary && count === 0) {
        score += 25;
      }

      // Deterministic tie-breaker to preserve natural order
      score -= ci * 0.01;

      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    const bestKey = best.reuseGroupId || best.id;
    const prevRec = params.priorUsage.get(bestKey);
    params.priorUsage.set(bestKey, {
      count: (prevRec?.count ?? 0) + 1,
      lastEndSec: startSec + durSec,
      lastActId: params.actId,
    });
    prevId = bestKey;
    chosen.push(best);
  }

  return chosen;
}

/**
 * Full two-layer visual timeline auditor:
 * - Single-stretch hold limits (Safe 3.0–5.0s, Warning 5.5–8.0s, Avoid 10s+)
 * - Episode-wide reuse cap & time-gap enforcement (Safe >=20–30%, Warning 8–16%, Avoid <30s/back-to-back)
 * - Explicitly flags crop/zoom-only reuse as non-distinct
 * - Requires onScreenDelta on reused ledger/data/comparison canvases
 */
export function auditVisualTimeline(
  beats: TimelineBeatInput[],
  runtimeSec: number,
  policy?: AssetBudgetPolicy | null
): EpisodeAssetAuditReport {
  const computedRuntime =
    runtimeSec > 0
      ? runtimeSec
      : beats.reduce((max, b) => Math.max(max, b.startSec + b.durationSec), 0);
  const budget = computeEpisodeAssetBudget(computedRuntime, policy);

  const usageMap = new Map<
    string,
    { count: number; lastEndSec: number; lastDeltaSet: Set<string>; lastActId: string }
  >();
  const rows: TimelineAuditRow[] = [];
  const swapRecommendations: AssetSwapRecommendation[] = [];

  let safeBeats = 0;
  let warningBeats = 0;
  let avoidBeats = 0;
  let holdAvoidCount = 0;
  let holdWarningCount = 0;
  let reuseViolations = 0;
  let gapViolations = 0;
  let backToBackRepeats = 0;
  let missingDeltaCanvasRepeats = 0;
  let motionOnlyRescuesFlagged = 0;
  let maxSingleHoldSec = 0;
  let maxReuseCount = 0;
  let minReuseGapSec: number | null = null;
  let previousKey = '';

  beats.forEach((b, idx) => {
    const beatNumber = b.beatNumber ?? idx + 1;
    const actId = b.actId || `scene_${b.sceneIndex}`;
    const canonicalKey = (b.reuseGroupId || b.assetId || `unknown_${idx}`).trim();
    const deltaText = String(b.onScreenDelta || '').trim();
    const durSec = Number(Math.max(0, b.durationSec).toFixed(2));
    if (durSec > maxSingleHoldSec) maxSingleHoldSec = durSec;

    const prior = usageMap.get(canonicalKey);
    const reuseCountSoFar = (prior?.count ?? 0) + 1;
    if (reuseCountSoFar > maxReuseCount) maxReuseCount = reuseCountSoFar;

    const gapSinceLastUseSec =
      prior !== undefined ? Number(Math.max(0, b.startSec - prior.lastEndSec).toFixed(1)) : null;
    if (gapSinceLastUseSec !== null) {
      if (minReuseGapSec === null || gapSinceLastUseSec < minReuseGapSec) {
        minReuseGapSec = gapSinceLastUseSec;
      }
    }

    const holdStatus = evaluateSingleHoldStatus(durSec);
    if (holdStatus === 'Avoid') holdAvoidCount++;
    else if (holdStatus === 'Warning') holdWarningCount++;

    const isBackToBack = Boolean(previousKey && previousKey === canonicalKey);
    if (isBackToBack) backToBackRepeats++;

    let gapStatus: AuditStatus = 'Safe';
    if (isBackToBack) {
      gapStatus = 'Avoid';
      gapViolations++;
    } else if (gapSinceLastUseSec !== null) {
      gapStatus = evaluateReuseGapStatus(gapSinceLastUseSec, budget);
      if (gapStatus === 'Avoid') gapViolations++;
    }

    let reuseStatus: AuditStatus = 'Safe';
    const reasons: string[] = [];
    let recommendation = '';

    if (b.cropOrZoomOnly && prior) {
      motionOnlyRescuesFlagged++;
      reuseStatus = 'Avoid';
      reasons.push('Re-crop/zoom of the same image does not count as a distinct shot.');
      recommendation = 'Replace with a fresh B-roll asset or an updated ledger/chart card beat.';
    }

    const cap =
      b.assetType === 'ledger_canvas'
        ? budget.canvasReuseCap
        : b.assetType === 'signature_anchor'
          ? budget.signatureAnchorCallbackCap + 1 // initial appearance + at most 1 callback
          : budget.brollReuseCap;

    if (reuseCountSoFar > cap) {
      reuseStatus = 'Avoid';
      reuseViolations++;
      reasons.push(
        `${b.assetType} reused ${reuseCountSoFar}× (exceeds runtime cap of ${cap}×).`
      );
      recommendation =
        recommendation ||
        `Swap beat #${beatNumber} (${canonicalKey}) for a fresh AI B-roll shot or a distinct comparison/data card.`;
    }

    if (
      prior &&
      (b.assetType === 'ledger_canvas' ||
        b.assetType === 'data_card' ||
        b.assetType === 'comparison_card')
    ) {
      const normalizedDelta = deltaText.toLowerCase();
      if (!normalizedDelta || prior.lastDeltaSet.has(normalizedDelta)) {
        missingDeltaCanvasRepeats++;
        reuseStatus = 'Avoid';
        reasons.push(
          `Reused ${b.assetType} without updated figures/callouts (identical slide repeat).`
        );
        recommendation =
          recommendation ||
          'Update highlighted numbers, callout label, or switch to a different chart type.';
      }
    }

    if (holdStatus === 'Avoid') {
      reasons.push(`Single-stretch hold ${durSec}s exceeds 8.0s limit (risk of viewer drop-off).`);
      recommendation =
        recommendation || 'Split into 2–3 beats of 3.5–4.5s using a fresh B-roll shot or data card.';
    } else if (holdStatus === 'Warning') {
      reasons.push(`Single-stretch hold ${durSec}s is in 5.5–8.0s warning zone.`);
      recommendation =
        recommendation || 'Add a secondary cutaway or chart callout at ~4.0s unless strong motion is intentional.';
    }

    if (isBackToBack) {
      reasons.push(`Back-to-back repeat of ${canonicalKey} (gap ${gapSinceLastUseSec ?? 0}s).`);
      recommendation =
        recommendation || 'Insert at least one distinct B-roll scene or clean text/chart beat between repeats.';
    } else if (gapStatus === 'Avoid' && gapSinceLastUseSec !== null) {
      reasons.push(
        `Short reuse gap ${gapSinceLastUseSec}s (< safe ${budget.safeGapMinSec}s / <30s floor).`
      );
      recommendation =
        recommendation || `Delay reuse of ${canonicalKey} by >=${budget.safeGapMinSec}s or swap to a fresh asset.`;
    } else if (gapStatus === 'Warning' && gapSinceLastUseSec !== null) {
      reasons.push(
        `Moderate reuse gap ${gapSinceLastUseSec}s (safe target >=${budget.safeGapMinSec}s).`
      );
      recommendation =
        recommendation || 'Prefer spacing this callback across a later act if another asset is available.';
    }

    const overallStatus = worstStatus(holdStatus, gapStatus, reuseStatus);
    if (overallStatus === 'Avoid') avoidBeats++;
    else if (overallStatus === 'Warning') warningBeats++;
    else safeBeats++;

    const timestamp = formatMmSs(b.startSec);
    if (reasons.length > 0 && (overallStatus === 'Warning' || overallStatus === 'Avoid')) {
      swapRecommendations.push({
        beatNumber,
        sceneIndex: b.sceneIndex,
        timestamp,
        assetId: canonicalKey,
        assetType: b.assetType,
        severity: overallStatus === 'Avoid' ? 'Avoid' : 'Warning',
        reason: reasons.join(' '),
        recommendation,
      });
    }

    const deltaSet = prior?.lastDeltaSet ?? new Set<string>();
    if (deltaText) deltaSet.add(deltaText.toLowerCase());
    usageMap.set(canonicalKey, {
      count: reuseCountSoFar,
      lastEndSec: b.startSec + durSec,
      lastDeltaSet: deltaSet,
      lastActId: actId,
    });
    previousKey = canonicalKey;

    rows.push({
      beatNumber,
      sceneIndex: b.sceneIndex,
      actId,
      timestamp,
      startSec: Number(b.startSec.toFixed(2)),
      durationSec: durSec,
      assetId: canonicalKey,
      assetType: b.assetType,
      holdStatus,
      gapStatus,
      reuseStatus,
      overallStatus,
      reuseCountSoFar,
      gapSinceLastUseSec,
      onScreenDelta: deltaText || (reuseCountSoFar === 1 ? 'Initial appearance' : 'Unchanged'),
      notes: b.notes || (reasons.length > 0 ? reasons[0] : 'Clean pacing & unique beat'),
    });
  });

  const distinctAssets = usageMap.size;
  const distinctRatio =
    beats.length > 0 ? Number((distinctAssets / beats.length).toFixed(2)) : 0;
  const meetsDistinctTarget = distinctAssets >= budget.distinctAssetTargetMin;

  const warnings: string[] = [];
  const blockers: string[] = [];
  if (holdAvoidCount > 0) {
    blockers.push(`${holdAvoidCount} beat(s) hold >8.0s (max ${maxSingleHoldSec.toFixed(1)}s).`);
  } else if (holdWarningCount > 0) {
    warnings.push(`${holdWarningCount} beat(s) are in the 5.5–8.0s hold warning zone.`);
  }
  if (backToBackRepeats > 0) {
    warnings.push(`${backToBackRepeats} back-to-back asset repeat(s) detected.`);
  }
  if (reuseViolations > 0) {
    warnings.push(`${reuseViolations} asset reuse cap violation(s) (max reuse ${maxReuseCount}×).`);
  }
  if (missingDeltaCanvasRepeats > 0) {
    warnings.push(`${missingDeltaCanvasRepeats} reused canvas/card beat(s) lacked updated figures/callouts.`);
  }
  if (motionOnlyRescuesFlagged > 0) {
    warnings.push(`${motionOnlyRescuesFlagged} beat(s) tried to reuse the same image via crop/zoom only.`);
  }
  if (beats.length >= 6 && !meetsDistinctTarget) {
    warnings.push(
      `Distinct assets ${distinctAssets}/${beats.length} (${Math.round(distinctRatio * 100)}%) is below target ${budget.distinctAssetTargetMin}–${budget.distinctAssetTargetMax} (55–65%).`
    );
  }

  return {
    budget,
    rows,
    swapRecommendations,
    summary: {
      totalBeats: beats.length,
      distinctAssets,
      distinctRatio,
      safeBeats,
      warningBeats,
      avoidBeats,
      holdAvoidCount,
      holdWarningCount,
      reuseViolations,
      gapViolations,
      backToBackRepeats,
      missingDeltaCanvasRepeats,
      motionOnlyRescuesFlagged,
      maxSingleHoldSec,
      maxReuseCount,
      minReuseGapSec,
      meetsDistinctTarget,
    },
    warnings,
    blockers,
  };
}

/**
 * Formats the audit report into the 3-section human-readable layout:
 *   1. Budget calculation block
 *   2. Scene-by-scene timeline table
 *   3. Swap recommendations
 */
export function formatAssetAuditMarkdown(report: EpisodeAssetAuditReport): string {
  const b = report.budget;
  const lines: string[] = [
    '### 1. Episode Asset Budget',
    `- Runtime: ${b.runtimeMinutes} min (${b.runtimeSec}s)`,
    `- Estimated beats (~${b.targetAvgBeatSec}s avg): ${b.estimatedBeatsMin}–${b.estimatedBeatsMax} (target ${b.estimatedBeatsTarget})`,
    `- Distinct asset target (55–65%): ${b.distinctAssetTargetMin}–${b.distinctAssetTargetMax} (rec. ${b.recommendedBrollCount} B-roll/AI + ${b.recommendedCanvasCardCount} canvas/card beats)`,
    `- Active reuse cap: ${b.policyLabel} (safe gap >=${b.safeGapMinSec}s)`,
    '',
    '### 2. Visual Timeline Audit',
    '| Beat # | Timestamp | Duration (s) | Asset ID | Asset Type | Hold Status | Reuse Count | Gap Since Last (s) | On-Screen Delta / Notes |',
    '|---|---|---|---|---|---|---|---|---|',
  ];

  for (const r of report.rows) {
    lines.push(
      `| ${r.beatNumber} | ${r.timestamp} | ${r.durationSec.toFixed(1)} | ${r.assetId} | ${r.assetType} | ${r.holdStatus} | ${r.reuseCountSoFar}× | ${r.gapSinceLastUseSec === null ? '—' : r.gapSinceLastUseSec.toFixed(1)} | ${r.onScreenDelta} — ${r.notes} |`
    );
  }

  lines.push('', '### 3. Swap Recommendations');
  if (report.swapRecommendations.length === 0) {
    lines.push('- None — all beats satisfy hold, reuse cap, and gap rules.');
  } else {
    for (const s of report.swapRecommendations) {
      lines.push(
        `- **Beat #${s.beatNumber} (${s.timestamp}) · ${s.severity} · ${s.assetId}**: ${s.reason} -> *${s.recommendation}*`
      );
    }
  }
  return lines.join('\n');
}
