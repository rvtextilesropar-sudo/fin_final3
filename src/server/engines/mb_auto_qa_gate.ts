import { execFile } from 'child_process';
import fs from 'fs';
import { promisify } from 'util';
import {
  buildMultiPlatformSeoPack,
  estimateHindiSpeechDurationSec,
  isAssetSemanticallyAllowedForScene,
  matchAssetForScene,
  normalizeBrandMentions,
  normalizeCharacterId,
  normalizeHindiTypos,
  pickThemeForEpicAndMood,
  resolveVisualAssetByToken,
  roundDurationBucket,
  sanitizeHighlightWords,
  splitCaptionIntoBeats,
  type MBCropPreset,
  type MBDurationSec,
  type MBHookOption,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBVisualAssetRecord,
} from '../../shared/mbRahasyaTypes';
import sharp from 'sharp';
import { classifyEpicAndPillar, isThumbnailPromptSafeTextFree } from '../../shared/docClassification';
import {
  getSceneEffectiveShots,
  requiresAiImageGeneration,
  type EpisodeAssetAuditReport,
} from '../../shared/assetAllocationPlanner';
import { computeThumbnailFingerprint, hexHammingDistance64 } from '../services/thumbnail_similarity';

const execFileAsync = promisify(execFile);

const DISTINCT_CROP_CYCLE: MBCropPreset[] = [
  'full',
  'closeup_top',
  'detail_zoom',
  'pan_frame_left',
  'pan_frame_right',
  'closeup_center',
];

export interface PreRenderAutoQaResult {
  blueprint: MBScriptBlueprint;
  scenes: MBSceneBeat[];
  fixes: string[];
  warnings: string[];
  blockers: string[];
  missingRequiredAssets: string[];
  estimatedDurationSec: number;
  recommendedDurationBucket: MBDurationSec;
}

export interface PostRenderMp4Metrics {
  width: number;
  height: number;
  videoCodec: string;
  videoProfile: string;
  audioCodec: string;
  audioStreams: number;
  videoDurationSec: number;
  audioDurationSec: number;
  containerDurationSec: number;
  avSyncDeltaSec: number;
  sizeBytes: number;
  integratedLufs: number | null;
  truePeakDbtp: number | null;
  maxSilenceSec: number;
  silenceCount: number;
  maxBlackSec: number;
  blackCount: number;
  maxStaticHoldSec?: number | null;
  duckedBgmMeanDb?: number | null;
  duckedBgmMaxDb?: number | null;
  overlayCollisions?: number;
  captionPolarityMismatches?: number;
  contactSheetPath?: string | null;
  contactSheetDuplicateClusters?: Array<{ tileIndices: number[]; count: number; recommendation: string }>;
  assetAuditSummary?: EpisodeAssetAuditReport['summary'] | null;
}

export interface ContactSheetTileAuditResult {
  totalTiles: number;
  maxClusterCount: number;
  flaggedClusters: Array<{ tileIndices: number[]; count: number; recommendation: string }>;
  warnings: string[];
}

export interface OverlayBoundingBox {
  id: string;
  kind: string;
  startSec: number;
  endSec: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OverlayCollisionPair {
  aId: string;
  bId: string;
  overlapStartSec: number;
  overlapEndSec: number;
  overlapAreaPx: number;
}

export interface CaptionBadgePolarityPair {
  sceneIndex: number;
  token: string;
  badgeSentiment: 'profit' | 'loss' | 'neutral';
  captionSentiment: 'profit' | 'loss' | 'neutral';
}

export interface PostRenderMp4QaResult {
  passed: boolean;
  blockers: string[];
  warnings: string[];
  metrics: PostRenderMp4Metrics;
}

function normWordsForParity(s: string): string {
  return (s || '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fixOptionalText(
  value: string | undefined,
  label: string,
  fixes: string[]
): string | undefined {
  if (typeof value !== 'string' || !value) return value;
  const normalized = normalizeBrandMentions(normalizeHindiTypos(value));
  if (normalized !== value) {
    fixes.push(`typo_fixed:${label}`);
  }
  return normalized;
}

/**
 * Zero-cost deterministic Pre-Render Auto QA Gate for financial documentaries.
 *
 * Architectural guarantee:
 * - WYSIWYG lock: respects DB-verified story-generated scenes and flags mismatches without silent regex hijacks.
 * - Normalizes Devanagari typos across title, hooks, CTA, and scenes.
 * - Syncs activeHook <-> Scene 0.
 * - Enforces financial-documentary policy checks: source citation, unverified numeric claims,
 *   risky financial-advice phrasing, and locked syntheticMediaDisclosure = true.
 * - Rotates cropPreset only on consecutive identical (asset, crop) pairs.
 * - Computes honest Hindi narration duration estimate & checks subtitle beat word parity.
 */
export function inferHookMode(
  blueprint: Pick<MBScriptBlueprint, 'hookMode' | 'hooks' | 'selectedHookIndex' | 'scenes'>
): 'replace_scene_1' | 'prepend' {
  if (blueprint.hookMode === 'prepend' || blueprint.hookMode === 'replace_scene_1') {
    return blueprint.hookMode;
  }
  const scenes = blueprint.scenes || [];
  const firstScene = scenes[0];
  if (!firstScene) return 'replace_scene_1';
  if (firstScene.role === 'hook') return 'replace_scene_1';
  const rawHooks = blueprint.hooks || [];
  const idx = rawHooks.length > 0 ? Math.max(0, Math.min(rawHooks.length - 1, blueprint.selectedHookIndex ?? 0)) : 0;
  const activeHook = rawHooks[idx];
  if (!activeHook) return 'replace_scene_1';

  const hookWords = normWordsForParity(activeHook.spokenDevanagari || activeHook.spokenLine).split(/\s+/).filter(Boolean);
  const sceneWords = normWordsForParity(firstScene.narrationDevanagari || firstScene.narrationLine).split(/\s+/).filter(Boolean);
  if (hookWords.length > 0 && sceneWords.length > 0) {
    const hookSet = new Set(hookWords);
    const overlap = sceneWords.filter((w) => hookSet.has(w)).length / Math.min(hookWords.length, sceneWords.length);
    if (overlap >= 0.5) return 'replace_scene_1';
  }
  return 'prepend';
}

export function runPreRenderAutoQaGate(
  inputBlueprint: MBScriptBlueprint,
  assets: MBVisualAssetRecord[],
  options?: { scriptId?: number | null }
): PreRenderAutoQaResult {
  const fixes: string[] = [];
  const warnings: string[] = [];
  const blockers: string[] = [];
  const missingRequiredAssets: string[] = [];
  const allowBuiltinFallback = false;
  const scriptId = options?.scriptId ?? null;
  const isForeignKey = (key?: string | null): boolean => {
    if (!scriptId || !key) return false;
    const m = key.trim().match(/^fin_gen_s(\d+)_/i);
    return Boolean(m && Number(m[1]) !== scriptId);
  };
  const candidateAssetPool = assets.filter(
    (a) => !a.assetKey.startsWith('fin_builtin_') && !isForeignKey(a.assetKey)
  );
  const assetsByKey = new Map<string, MBVisualAssetRecord>(assets.map((a) => [a.assetKey, a]));
  const assetsById = new Map<number, MBVisualAssetRecord>(assets.map((a) => [a.id, a]));

  const nextTitle = fixOptionalText(inputBlueprint.title, 'title', fixes) || inputBlueprint.title;
  const nextCta = fixOptionalText(inputBlueprint.ctaLoopLine, 'ctaLoopLine', fixes) || inputBlueprint.ctaLoopLine;

  const nextHooks: MBHookOption[] = (inputBlueprint.hooks || []).map((h, idx) => ({
    ...h,
    spokenLine: fixOptionalText(h.spokenLine, `hook_${idx}_spoken`, fixes) || h.spokenLine,
    spokenDevanagari: fixOptionalText(h.spokenDevanagari, `hook_${idx}_dev`, fixes),
    onScreenText: fixOptionalText(h.onScreenText, `hook_${idx}_text`, fixes) || h.onScreenText,
    highlightWords: sanitizeHighlightWords((h.highlightWords || []).map((w) => normalizeHindiTypos(w))),
  }));

  const safeHookIdx =
    nextHooks.length > 0
      ? Math.max(0, Math.min(nextHooks.length - 1, inputBlueprint.selectedHookIndex ?? 0))
      : 0;
  const activeHook = nextHooks[safeHookIdx];
  const hookMode = inferHookMode({
    ...inputBlueprint,
    hooks: nextHooks,
    selectedHookIndex: safeHookIdx,
  });

  const sourceScenes: MBSceneBeat[] = [...(inputBlueprint.scenes || [])];
  if (hookMode === 'prepend' && activeHook && sourceScenes.length > 0) {
    const hookNorm = normWordsForParity(activeHook.spokenDevanagari || activeHook.spokenLine);
    const firstNorm = normWordsForParity(sourceScenes[0].narrationDevanagari || sourceScenes[0].narrationLine);
    if (hookNorm && hookNorm !== firstNorm) {
      const refScene = sourceScenes[0];
      sourceScenes.unshift({
        ...refScene,
        sceneIndex: 0,
        label: activeHook.label || 'Opening Hook',
        role: 'hook',
        hookShift: false,
        durationSec: Math.max(6, Math.min(25, Math.round(hookNorm.split(/\s+/).length / 2.3))),
        narrationLine: activeHook.spokenLine,
        narrationDevanagari: activeHook.spokenDevanagari || activeHook.spokenLine,
        narrationHinglish: activeHook.spokenHinglish || refScene.narrationHinglish,
        onScreenCaption: activeHook.onScreenText || refScene.onScreenCaption,
        onScreenCaptionHinglish: activeHook.onScreenTextHinglish || refScene.onScreenCaptionHinglish,
        captionHighlightWords: activeHook.highlightWords?.length
          ? sanitizeHighlightWords(activeHook.highlightWords)
          : refScene.captionHighlightWords,
      });
      fixes.push(`hook_prepended:${safeHookIdx}`);
    }
  }

  const lockedScenes: MBSceneBeat[] = [];
  const usedKeys = new Set<string>();
  const usedSecondaryKeys = new Set<string>();

  for (let idx = 0; idx < sourceScenes.length; idx++) {
    const rawScene = sourceScenes[idx];
    const baseNarration = fixOptionalText(rawScene.narrationLine, `scene_${idx}_narration`, fixes) || rawScene.narrationLine;
    const baseDev = fixOptionalText(rawScene.narrationDevanagari, `scene_${idx}_dev`, fixes);
    const baseCaption = fixOptionalText(rawScene.onScreenCaption, `scene_${idx}_caption`, fixes) || rawScene.onScreenCaption;

    const shouldSyncHookToScene0 = idx === 0 && Boolean(activeHook?.spokenLine);
    const syncedNarration =
      shouldSyncHookToScene0 && activeHook?.spokenLine ? activeHook.spokenLine.trim() : baseNarration;
    const syncedDev =
      shouldSyncHookToScene0 && (activeHook?.spokenDevanagari || activeHook?.spokenLine)
        ? (activeHook.spokenDevanagari || activeHook.spokenLine).trim()
        : baseDev || syncedNarration;
    const syncedCaption =
      shouldSyncHookToScene0 && activeHook?.onScreenText ? activeHook.onScreenText.trim() : baseCaption;
    const syncedHighlights =
      shouldSyncHookToScene0 && activeHook?.highlightWords?.length
        ? sanitizeHighlightWords(activeHook.highlightWords)
        : sanitizeHighlightWords((rawScene.captionHighlightWords || []).map((w) => normalizeHindiTypos(w)));

    const taggedChars = Array.from(
      new Set(
        (rawScene.characters || [])
          .map((c) => normalizeCharacterId(c) || c.trim().toLowerCase())
          .filter(Boolean)
      )
    );
    const combinedText = `${syncedCaption || ''} ${syncedDev || ''} ${syncedNarration || ''}`.trim();

    const pickNonBuiltinOwnAsset = (
      key?: string | null,
      id?: number | null
    ): MBVisualAssetRecord | undefined => {
      const candidate =
        (key ? assetsByKey.get(key) : undefined) ||
        (id ? assetsById.get(id) : undefined);
      if (!candidate) return undefined;
      if (!allowBuiltinFallback && candidate.assetKey.startsWith('fin_builtin_')) return undefined;
      if (isForeignKey(candidate.assetKey)) return undefined;
      return candidate;
    };

    const sceneNumPadded = String(idx + 1).padStart(2, '0');
    const sceneOwnAssets = candidateAssetPool
      .filter(
        (a) =>
          Boolean(scriptId) &&
          a.scriptId === scriptId &&
          a.sceneIndex === idx + 1 &&
          String(a.imageSlot || '').trim().toUpperCase() !== 'THUMB'
      )
      .sort(
        (a, b) =>
          String(a.imageSlot || 'Z').localeCompare(String(b.imageSlot || 'Z')) || a.id - b.id
      );

    const hasCustomShots = Array.isArray(rawScene.shots) && rawScene.shots.length > 0;
    const effectiveShots = hasCustomShots ? getSceneEffectiveShots(rawScene) : [];
    const aiShotList = effectiveShots.filter((sh) => requiresAiImageGeneration(sh));
    const sceneIsCanvasOnly = hasCustomShots && aiShotList.length === 0;
    const resolvedShotAssetsBySlot = new Map<string, MBVisualAssetRecord>();

    if (hasCustomShots) {
      for (const sh of effectiveShots) {
        if (requiresAiImageGeneration(sh)) {
          const expectedSlotKey = scriptId
            ? `fin_gen_s${scriptId}_sc${sceneNumPadded}_${sh.slot.toLowerCase()}`
            : '';
          const shotAsset =
            pickNonBuiltinOwnAsset(sh.imageAssetKey, sh.imageAssetId) ||
            (expectedSlotKey ? pickNonBuiltinOwnAsset(expectedSlotKey, null) : undefined) ||
            sceneOwnAssets.find(
              (a) => String(a.imageSlot || '').trim().toUpperCase() === sh.slot
            ) ||
            (sh.slot === 'A'
              ? pickNonBuiltinOwnAsset(rawScene.imageAssetKey, rawScene.imageAssetId)
              : sh.slot === 'B'
                ? pickNonBuiltinOwnAsset(rawScene.secondaryImageAssetKey, rawScene.secondaryImageAssetId)
                : undefined);
          if (shotAsset) {
            resolvedShotAssetsBySlot.set(sh.slot, shotAsset);
          }
        } else if (sh.assetType === 'signature_anchor' && sh.assetRef) {
          const refAsset = pickNonBuiltinOwnAsset(sh.assetRef, null);
          if (refAsset) {
            resolvedShotAssetsBySlot.set(sh.slot, refAsset);
          }
        }
      }
    }

    let resolvedAsset =
      (rawScene.imageAssetKey ? assetsByKey.get(rawScene.imageAssetKey) : undefined) ||
      (rawScene.imageAssetId ? assetsById.get(rawScene.imageAssetId) : undefined);

    if (!allowBuiltinFallback && resolvedAsset?.assetKey.startsWith('fin_builtin_')) {
      resolvedAsset = undefined;
    }
    if (resolvedAsset && isForeignKey(resolvedAsset.assetKey)) {
      warnings.push(`foreign_story_asset_blocked:scene_${idx}:${resolvedAsset.assetKey}`);
      resolvedAsset = undefined;
    }
    if (!resolvedAsset) {
      const firstShotResolved = effectiveShots
        .map((sh) => resolvedShotAssetsBySlot.get(sh.slot))
        .find((a): a is MBVisualAssetRecord => Boolean(a));
      resolvedAsset =
        firstShotResolved ||
        pickNonBuiltinOwnAsset(rawScene.secondaryImageAssetKey, rawScene.secondaryImageAssetId) ||
        sceneOwnAssets[0];
    }
    if (resolvedAsset && usedKeys.has(resolvedAsset.assetKey)) {
      warnings.push(`duplicate_asset_in_episode:scene_${idx}:${resolvedAsset.assetKey}`);
    }

    const isExplicitlyAssigned = Boolean(
      resolvedAsset &&
        (rawScene.imageAssetId ||
          (rawScene.imageAssetKey && rawScene.imageAssetKey.trim() !== '') ||
          resolvedShotAssetsBySlot.size > 0 ||
          sceneOwnAssets.length > 0)
    );
    const isStoryGenerated = Boolean(
      resolvedAsset && (resolvedAsset.scriptId || resolvedAsset.assetKey.startsWith('fin_gen_'))
    );

    const hasCharMatch = Boolean(
      resolvedAsset &&
        (isStoryGenerated ||
          isExplicitlyAssigned ||
          taggedChars.length === 0 ||
          resolvedAsset.characters.some((c) =>
            taggedChars.includes(normalizeCharacterId(c) || c.trim().toLowerCase())
          ))
    );
    const strictSemanticOk = Boolean(
      resolvedAsset &&
        isAssetSemanticallyAllowedForScene(resolvedAsset, taggedChars, combinedText, inputBlueprint.epic)
    );
    if (resolvedAsset && isExplicitlyAssigned && !isStoryGenerated && !strictSemanticOk) {
      warnings.push(`semantic_review_recommended:scene_${idx}:${resolvedAsset.assetKey}`);
    }
    const isSemanticOk = Boolean(
      resolvedAsset && (isStoryGenerated || isExplicitlyAssigned || strictSemanticOk)
    );
    const hasUnusedAllowedAsset = candidateAssetPool.some(
      (a) =>
        !usedKeys.has(a.assetKey) &&
        isAssetSemanticallyAllowedForScene(a, taggedChars, combinedText, inputBlueprint.epic)
    );
    const isDuplicateAsset = Boolean(
      resolvedAsset &&
        !isStoryGenerated &&
        !isExplicitlyAssigned &&
        usedKeys.has(resolvedAsset.assetKey) &&
        hasUnusedAllowedAsset
    );

    let nextCrop: MBCropPreset = rawScene.cropPreset || 'full';

    if (!sceneIsCanvasOnly && (!resolvedAsset || !hasCharMatch || !isSemanticOk || isDuplicateAsset)) {
      const reason = !resolvedAsset
        ? 'missing_asset'
        : !isSemanticOk
          ? 'semantic_guard_blocked'
          : isDuplicateAsset
            ? 'duplicate_asset_avoided'
            : 'character_mismatch';

      const prevKey = idx > 0 ? lockedScenes[idx - 1]?.imageAssetKey : undefined;
      const prevCrop = idx > 0 ? lockedScenes[idx - 1]?.cropPreset : undefined;

      const candidateChars = taggedChars.length > 0 ? taggedChars : inputBlueprint.characters || [];
      const strictPool = candidateAssetPool.filter((a) => {
        if (!isAssetSemanticallyAllowedForScene(a, candidateChars, combinedText, inputBlueprint.epic)) return false;
        if (usedKeys.has(a.assetKey) && hasUnusedAllowedAsset) return false;
        return true;
      });
      const fallbackPool =
        strictPool.length > 0
          ? strictPool
          : candidateAssetPool.filter((a) =>
              isAssetSemanticallyAllowedForScene(a, candidateChars, combinedText, inputBlueprint.epic)
            );

      const matched =
        fallbackPool.length > 0
          ? matchAssetForScene(
              {
                characters: candidateChars,
                epic: inputBlueprint.epic,
                moodTheme: rawScene.moodTheme || inputBlueprint.themeId,
                shotType: rawScene.shotType,
                sceneIndex: idx,
                previousAssetKey: prevKey,
                previousCropPreset: prevCrop,
                usedAssetKeys: usedKeys,
                textContext: combinedText,
              },
              fallbackPool
            )
          : null;

      if (!allowBuiltinFallback) {
        // Strict mode: never substitute fin_builtin_* assets when episode expects unique/custom visuals
        const reqLabel = `Scene ${idx + 1} (${rawScene.imageAssetKey || 'pending Flux generation'})`;
        missingRequiredAssets.push(reqLabel);
        warnings.push(`missing_flux_asset:scene_${idx}`);
        resolvedAsset = undefined;
      } else if (matched && matched.score > -200) {
        resolvedAsset = matched.asset;
        nextCrop = matched.cropPreset;
        fixes.push(`scene_${idx}_repaired:${reason}:${rawScene.imageAssetKey || 'none'}->${resolvedAsset.assetKey}`);
      } else if (fallbackPool.length > 0) {
        resolvedAsset = matched?.asset || fallbackPool[0];
        nextCrop = matched?.cropPreset || nextCrop;
        fixes.push(`scene_${idx}_repaired:${reason}:${rawScene.imageAssetKey || 'none'}->${resolvedAsset.assetKey}`);
      } else {
        warnings.push(`scene_${idx}_no_valid_asset`);
      }
    }

    // Prevent consecutive identical (asset, crop) framing without swapping away the verified hero
    if (idx > 0 && resolvedAsset) {
      const prev = lockedScenes[idx - 1];
      if (prev && prev.imageAssetKey === resolvedAsset.assetKey && (prev.cropPreset || 'full') === nextCrop) {
        const altCrop =
          DISTINCT_CROP_CYCLE.find((c) => c !== prev.cropPreset) ||
          (idx % 2 === 0 ? 'closeup_top' : 'pan_frame_right');
        nextCrop = altCrop;
        fixes.push(`scene_${idx}_crop_rotated:${resolvedAsset.assetKey}:${altCrop}`);
      }
    }

    // Subtitle beat sanity check (word parity & dangling/short beat warning)
    const captionToSplit = (syncedDev || syncedNarration || syncedCaption || '').trim();
    if (captionToSplit) {
      const beats = splitCaptionIntoBeats(captionToSplit, 4, 14);
      const origNorm = normWordsForParity(captionToSplit);
      const beatNorm = normWordsForParity(beats.join(' '));
      if (origNorm !== beatNorm) {
        warnings.push(`scene_${idx}_caption_word_parity_mismatch`);
      }
    }

    if (resolvedAsset?.assetKey) usedKeys.add(resolvedAsset.assetKey);

    const isPrimaryCustom = Boolean(
      resolvedAsset && (resolvedAsset.scriptId || !resolvedAsset.assetKey.startsWith('fin_builtin_'))
    );
    let secondaryAsset =
      resolveVisualAssetByToken(rawScene.secondaryImageAssetKey, assets) ||
      resolveVisualAssetByToken(rawScene.secondaryImageAssetId, assets);
    if (!allowBuiltinFallback && secondaryAsset?.assetKey.startsWith('fin_builtin_')) {
      secondaryAsset = undefined;
    }
    if (secondaryAsset && isForeignKey(secondaryAsset.assetKey)) {
      warnings.push(`foreign_story_asset_blocked:scene_${idx}_b:${secondaryAsset.assetKey}`);
      secondaryAsset = undefined;
    }
    if (isPrimaryCustom && secondaryAsset?.assetKey.startsWith('fin_builtin_')) {
      secondaryAsset = undefined;
    }
    if (secondaryAsset && resolvedAsset && secondaryAsset.assetKey === resolvedAsset.assetKey) {
      secondaryAsset = undefined;
    }
    if (!secondaryAsset && hasCustomShots) {
      secondaryAsset =
        effectiveShots
          .map((sh) => resolvedShotAssetsBySlot.get(sh.slot))
          .find((a): a is MBVisualAssetRecord => Boolean(a && a.assetKey !== resolvedAsset?.assetKey)) ||
        sceneOwnAssets.find((a) => a.assetKey !== resolvedAsset?.assetKey);
    } else if (!secondaryAsset && sceneOwnAssets.length > 0) {
      secondaryAsset = sceneOwnAssets.find((a) => a.assetKey !== resolvedAsset?.assetKey);
    }
    const isSecondaryStoryGenerated = Boolean(
      secondaryAsset && (secondaryAsset.scriptId || secondaryAsset.assetKey.startsWith('fin_gen_'))
    );
    // Avoid repeating the same built-in stock Shot B across multiple scenes
    if (
      secondaryAsset &&
      !isSecondaryStoryGenerated &&
      (usedSecondaryKeys.has(secondaryAsset.assetKey) || usedKeys.has(secondaryAsset.assetKey))
    ) {
      const altSecondary = candidateAssetPool.find(
        (a) =>
          a.assetKey !== resolvedAsset?.assetKey &&
          (!isPrimaryCustom || !a.assetKey.startsWith('fin_builtin_')) &&
          (!resolvedAsset?.scriptId || !a.scriptId || a.scriptId === resolvedAsset.scriptId) &&
          !usedSecondaryKeys.has(a.assetKey) &&
          !usedKeys.has(a.assetKey) &&
          isAssetSemanticallyAllowedForScene(a, taggedChars, combinedText, inputBlueprint.epic)
      );
      if (altSecondary) {
        fixes.push(`scene_${idx}_secondary_deduped:${secondaryAsset.assetKey}->${altSecondary.assetKey}`);
        secondaryAsset = altSecondary;
      } else {
        fixes.push(`scene_${idx}_secondary_duplicate_removed:${secondaryAsset.assetKey}`);
        secondaryAsset = undefined;
      }
    }
    if (secondaryAsset?.assetKey) {
      usedSecondaryKeys.add(secondaryAsset.assetKey);
    }

    let safeTransition = rawScene.transition;
    if (safeTransition === 'dissolve') {
      safeTransition = 'fade';
      fixes.push(`scene_${idx}_transition_sanitized:dissolve->fade`);
    }

    const syncedRawShots =
      Array.isArray(rawScene.shots) && rawScene.shots.length > 0
        ? rawScene.shots.map((sh, sIdx) => {
            const normSlot = String(sh?.slot || String.fromCharCode(65 + sIdx)).trim().toUpperCase();
            const resolvedForSlot = resolvedShotAssetsBySlot.get(normSlot);
            if (!resolvedForSlot || sh.assetType === 'signature_anchor') return sh;
            return {
              ...sh,
              imageAssetKey: resolvedForSlot.assetKey,
              imageAssetId: resolvedForSlot.id,
            };
          })
        : rawScene.shots;

    lockedScenes.push({
      ...rawScene,
      sceneIndex: idx,
      transition: safeTransition,
      narrationLine: syncedNarration,
      narrationDevanagari: syncedDev,
      onScreenCaption: syncedCaption,
      captionHighlightWords: syncedHighlights,
      characters: taggedChars.length > 0 ? taggedChars : rawScene.characters,
      cropPreset: nextCrop,
      imageAssetKey: resolvedAsset?.assetKey || rawScene.imageAssetKey,
      imageAssetId: resolvedAsset ? resolvedAsset.id : rawScene.imageAssetId,
      imageTitle: resolvedAsset ? resolvedAsset.title : rawScene.imageTitle,
      ...(syncedRawShots ? { shots: syncedRawShots } : {}),
      ...(secondaryAsset
        ? {
            secondaryImageAssetKey: secondaryAsset.assetKey,
            secondaryImageAssetId: secondaryAsset.id,
            secondaryImageTitle: secondaryAsset.title,
            secondaryCropPreset:
              rawScene.secondaryCropPreset ||
              (nextCrop === 'full' ? 'closeup_center' : 'full'),
          }
        : {}),
    });
  }

  const estimatedDurationSec = estimateHindiSpeechDurationSec(lockedScenes);
  const recommendedDurationBucket = roundDurationBucket(estimatedDurationSec);
  if (inputBlueprint.durationSec && Math.abs(inputBlueprint.durationSec - estimatedDurationSec) > 12) {
    warnings.push(
      `duration_label_mismatch:labeled_${inputBlueprint.durationSec}s_est_${estimatedDurationSec}s`
    );
  }
  const classCheck = classifyEpicAndPillar({
    title: nextTitle,
    summary: inputBlueprint.conceptBreakdownHi || inputBlueprint.conceptBreakdownHinglish || '',
    scenes: lockedScenes,
    currentEpic: inputBlueprint.epic,
    currentPillar: inputBlueprint.pillar,
  });
  let nextEpic = inputBlueprint.epic;
  let nextPillar = inputBlueprint.pillar;
  let nextThemeId = inputBlueprint.themeId;
  let nextHashtags = inputBlueprint.hashtags;
  let nextYoutubeTags = inputBlueprint.youtubeTags;
  let nextSeoTitle = fixOptionalText(inputBlueprint.seoTitle, 'seoTitle', fixes) || inputBlueprint.seoTitle;
  let nextSeoDescription = fixOptionalText(inputBlueprint.seoDescription, 'seoDescription', fixes) || inputBlueprint.seoDescription;
  let nextSocialSeo = inputBlueprint.socialSeo
    ? {
        youtube: {
          ...inputBlueprint.socialSeo.youtube,
          title: fixOptionalText(inputBlueprint.socialSeo.youtube.title, 'seo_yt_title', fixes) || inputBlueprint.socialSeo.youtube.title,
          description: fixOptionalText(inputBlueprint.socialSeo.youtube.description, 'seo_yt_desc', fixes) || inputBlueprint.socialSeo.youtube.description,
        },
        instagram: {
          ...inputBlueprint.socialSeo.instagram,
          caption: fixOptionalText(inputBlueprint.socialSeo.instagram.caption, 'seo_ig_caption', fixes) || inputBlueprint.socialSeo.instagram.caption,
        },
        facebook: {
          ...inputBlueprint.socialSeo.facebook,
          title: fixOptionalText(inputBlueprint.socialSeo.facebook.title, 'seo_fb_title', fixes) || inputBlueprint.socialSeo.facebook.title,
          description: fixOptionalText(inputBlueprint.socialSeo.facebook.description, 'seo_fb_desc', fixes) || inputBlueprint.socialSeo.facebook.description,
        },
        twitter: {
          ...inputBlueprint.socialSeo.twitter,
          text: fixOptionalText(inputBlueprint.socialSeo.twitter.text, 'seo_tw_text', fixes) || inputBlueprint.socialSeo.twitter.text,
        },
      }
    : inputBlueprint.socialSeo;

  if (classCheck.changed) {
    warnings.push(
      `epic_pillar_mismatch:current_${inputBlueprint.epic}_${inputBlueprint.pillar}_suggested_${classCheck.epic}_${classCheck.pillar}`
    );
    nextEpic = classCheck.epic;
    nextPillar = classCheck.pillar;
    fixes.push(`reclassified_epic_pillar:${inputBlueprint.epic}/${inputBlueprint.pillar}->${nextEpic}/${nextPillar}`);
    if (inputBlueprint.epic === 'crises' && nextEpic !== 'crises' && inputBlueprint.themeId === 'crisis_crimson') {
      nextThemeId = pickThemeForEpicAndMood(nextEpic, inputBlueprint.hookMood || 'question');
      fixes.push(`updated_theme_for_epic:${inputBlueprint.themeId}->${nextThemeId}`);
    }
    const staleCrisisTags = /^#(marketcrashes|scamscrashes|scamsandfrauds|bankingandcurrency|archivehistory|archive_history)$/i;
    const preservedTags = (inputBlueprint.hashtags || []).filter((t) => !staleCrisisTags.test(t.trim()));
    const rebuiltSeo = buildMultiPlatformSeoPack({
      title: nextTitle,
      titleHinglish: inputBlueprint.titleHinglish,
      summary: inputBlueprint.seoDescription?.split('\n')[0] || inputBlueprint.conceptBreakdownHi,
      yearTag: inputBlueprint.yearTag,
      epic: nextEpic,
      pillar: nextPillar,
      sourceType: inputBlueprint.sourceType,
      sourceRef: inputBlueprint.sourceRef,
      characters: inputBlueprint.characters,
      hookLine: nextHooks[safeHookIdx]?.spokenLine,
      ctaLoopLine: nextCta,
      hashtags: preservedTags,
    });
    nextHashtags = rebuiltSeo.hashtags;
    nextYoutubeTags = rebuiltSeo.youtubeTags;
    nextSeoTitle = rebuiltSeo.seoTitle;
    nextSeoDescription = rebuiltSeo.seoDescription;
    nextSocialSeo = rebuiltSeo.socialSeo;
  }
  if (
    inputBlueprint.thumbnailConcept?.imagePrompt &&
    !isThumbnailPromptSafeTextFree(inputBlueprint.thumbnailConcept.imagePrompt)
  ) {
    warnings.push('thumbnail_prompt_has_text_directives');
  }
  if (!nextCta || nextCta.trim().length < 6) {
    warnings.push('missing_outro_cta_line');
  }

  // Financial-documentary compliance & accuracy QA checks
  const hasSourceRef = Boolean(String(inputBlueprint.sourceRef || '').trim());
  if (!hasSourceRef) {
    warnings.push('missing_source_citation');
  }

  const allDocText = [
    nextTitle,
    nextCta,
    ...nextHooks.map((h) => `${h.spokenDevanagari || ''} ${h.spokenLine || ''}`),
    ...lockedScenes.map((s) => `${s.narrationDevanagari || ''} ${s.narrationLine || ''} ${s.onScreenCaption || ''}`),
  ].join(' ');

  const FINANCIAL_FIGURE_RE =
    /(?:₹|\$|€|£|%|करोड़|लाख|अरब|खरब|\bcrores?\b|\blakhs?\b|\bbillion\b|\bmillion\b|\btrillion\b)/i;
  if (!hasSourceRef && FINANCIAL_FIGURE_RE.test(allDocText)) {
    warnings.push('unverified_financial_figures');
    blockers.push('unverified_financial_figures: Add a verified sourceRef citation for numeric financial claims.');
  }

  const RISKY_ADVICE_RE =
    /(?:guaranteed\s+returns?|risk[\s-]*free\s+returns?|double\s+your\s+money|sure[\s-]*shot\s+(?:profit|multibagger|return)|buy\s+now|sell\s+now|financial\s+tip|stock\s+tip|पक्का\s*मुनाफा|गारंटीड\s*रिटर्न|अभी\s*खरीदें|तुरंत\s*खरीदें|पैसा\s*दोगुना|शेयर\s*खरीदें|निवेश\s*करें)/i;
  if (RISKY_ADVICE_RE.test(allDocText)) {
    warnings.push('risky_financial_advice_phrasing');
    blockers.push('risky_financial_advice_phrasing: Remove buy/sell/guaranteed-return phrasing before publishing.');
  }

  const prevCompliance = inputBlueprint.compliance;
  if (prevCompliance?.syntheticMediaDisclosure === false) {
    warnings.push('locked_synthetic_disclosure_enforced');
    fixes.push('compliance_synthetic_disclosure_locked:false->true');
  }
  const nextCompliance = {
    financialDisclaimerHi:
      prevCompliance?.financialDisclaimerHi ||
      'यह वीडियो केवल शैक्षिक और ऐतिहासिक जानकारी के लिए है। यह कोई निवेश सलाह नहीं है।',
    financialDisclaimerHinglish:
      prevCompliance?.financialDisclaimerHinglish ||
      'Yeh video sirf educational aur historical jaankari ke liye hai. Yeh koi investment advice nahi hai.',
    alteredOrSyntheticLabel:
      prevCompliance?.alteredOrSyntheticLabel ||
      'AI-assisted visuals and synthetic voice narration for educational presentation.',
    syntheticMediaDisclosure: true,
  };

  const nextBlueprint: MBScriptBlueprint = {
    ...inputBlueprint,
    title: nextTitle,
    epic: nextEpic,
    pillar: nextPillar,
    themeId: nextThemeId,
    ctaLoopLine: nextCta,
    hashtags: nextHashtags,
    youtubeTags: nextYoutubeTags,
    seoTitle: nextSeoTitle,
    seoDescription: nextSeoDescription,
    socialSeo: nextSocialSeo,
    hooks: nextHooks,
    selectedHookIndex: safeHookIdx,
    scenes: lockedScenes,
    compliance: nextCompliance,
  };

  return {
    blueprint: nextBlueprint,
    scenes: lockedScenes,
    fixes,
    warnings,
    blockers,
    missingRequiredAssets,
    estimatedDurationSec,
    recommendedDurationBucket,
  };
}

/**
 * Pure parser for FFmpeg ebur128 + silencedetect stderr output (exported for unit tests).
 */
export function parseAudioAnalysisStderr(stderr: string): {
  integratedLufs: number | null;
  truePeakDbtp: number | null;
  maxSilenceSec: number;
  silenceCount: number;
} {
  let integratedLufs: number | null = null;
  let truePeakDbtp: number | null = null;

  // Match summary section after "Integrated loudness:" / "True peak:"
  const lufsMatches = [...stderr.matchAll(/\bI:\s*(-?\d+(?:\.\d+)?)\s*LUFS/gi)];
  if (lufsMatches.length > 0) {
    integratedLufs = Number(lufsMatches[lufsMatches.length - 1][1]);
  }
  const peakMatches = [...stderr.matchAll(/\bPeak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/gi)];
  if (peakMatches.length > 0) {
    truePeakDbtp = Number(peakMatches[peakMatches.length - 1][1]);
  }

  const silences = [...stderr.matchAll(/silence_duration:\s*(\d+(?:\.\d+)?)/gi)].map((m) => Number(m[1]));
  const maxSilenceSec = silences.length > 0 ? Math.round(Math.max(...silences) * 1000) / 1000 : 0;

  return {
    integratedLufs: Number.isFinite(integratedLufs as number) ? integratedLufs : null,
    truePeakDbtp: Number.isFinite(truePeakDbtp as number) ? truePeakDbtp : null,
    maxSilenceSec,
    silenceCount: silences.length,
  };
}

/**
 * Pure parser for FFmpeg blackdetect stderr output (exported for unit tests).
 */
export function parseBlackDetectStderr(stderr: string): {
  maxBlackSec: number;
  blackCount: number;
} {
  const blacks = [...stderr.matchAll(/black_duration:\s*(\d+(?:\.\d+)?)/gi)].map((m) => Number(m[1]));
  const maxBlackSec = blacks.length > 0 ? Math.round(Math.max(...blacks) * 1000) / 1000 : 0;
  return {
    maxBlackSec,
    blackCount: blacks.length,
  };
}

/**
 * Detects simultaneous bounding-box overlaps between non-caption overlays on the video canvas.
 */
export function checkOverlayCollisions(boxes: OverlayBoundingBox[]): OverlayCollisionPair[] {
  const collisions: OverlayCollisionPair[] = [];
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    if (a.w <= 0 || a.h <= 0 || a.endSec <= a.startSec) continue;
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      if (b.w <= 0 || b.h <= 0 || b.endSec <= b.startSec) continue;
      const tStart = Math.max(a.startSec, b.startSec);
      const tEnd = Math.min(a.endSec, b.endSec);
      if (tEnd - tStart < 0.08) continue;
      const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ix > 4 && iy > 4) {
        collisions.push({
          aId: a.id,
          bId: b.id,
          overlapStartSec: Number(tStart.toFixed(3)),
          overlapEndSec: Number(tEnd.toFixed(3)),
          overlapAreaPx: Math.round(ix * iy),
        });
      }
    }
  }
  return collisions;
}

/**
 * Verifies 1:1 polarity parity between pop-in financial badges and inline caption tokens.
 */
export function checkCaptionBadgePolarityParity(
  pairs: CaptionBadgePolarityPair[]
): CaptionBadgePolarityPair[] {
  return pairs.filter((p) => p.badgeSentiment !== p.captionSentiment);
}

/**
 * Parses FFmpeg showinfo `pts_time:` timestamps produced by `select='gt(scene,0.03)',showinfo`.
 */
export function parseSceneChangeTimestamps(stderr: string): number[] {
  const times = [...String(stderr || '').matchAll(/pts_time:\s*(\d+(?:\.\d+)?)/gi)]
    .map((m) => Number(m[1]))
    .filter((t) => Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b);
  return times;
}

/**
 * Computes maximum static-frame hold duration across the video body (excluding trailing outro end card).
 */
export function computeMaxStaticHoldSec(
  changeTimestamps: number[],
  totalDurationSec: number,
  outroDurationSec = 0
): number {
  const bodyEnd = Math.max(1.0, totalDurationSec - Math.max(0, outroDurationSec));
  const points = [0, ...changeTimestamps.filter((t) => t > 0 && t < bodyEnd), bodyEnd];
  let maxGap = 0;
  for (let i = 1; i < points.length; i++) {
    const gap = points[i] - points[i - 1];
    if (gap > maxGap) maxGap = gap;
  }
  return Number(maxGap.toFixed(2));
}

/**
 * Generates a compact visual batch-audit contact sheet JPG (default 4×3 grid) using FFmpeg tile=.
 */
export async function generateContactSheetJpg(
  mp4Path: string,
  outJpgPath: string,
  opts?: { cols?: number; rows?: number; width?: number; tileWidth?: number; tileHeight?: number }
): Promise<boolean> {
  if (!mp4Path || !fs.existsSync(mp4Path)) return false;
  const cols = Math.max(2, Math.min(6, Math.round(opts?.cols ?? 4)));
  const rows = Math.max(2, Math.min(6, Math.round(opts?.rows ?? 3)));
  const totalSlots = cols * rows;
  const tileW = Math.max(160, Math.round(opts?.tileWidth ?? Math.round((opts?.width ?? 1920) / cols)));
  const tileH = Math.max(90, Math.round(opts?.tileHeight ?? Math.round((tileW * 9) / 16)));
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mp4Path],
      { timeout: 15_000 }
    );
    const dur = Math.max(1, Number(stdout.trim()) || 1);
    const fpsSample = (totalSlots / dur).toFixed(5);
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-v',
        'error',
        '-i',
        mp4Path,
        '-vf',
        `fps=${fpsSample},scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#0B1612,tile=${cols}x${rows}:padding=6:margin=6:color=#0B1612`,
        '-frames:v',
        '1',
        '-q:v',
        '3',
        outJpgPath,
      ],
      { timeout: 90_000 }
    );
    return fs.existsSync(outJpgPath) && fs.statSync(outJpgPath).size > 2_000;
  } catch {
    return false;
  }
}

/**
 * Audits a rendered 4×3 (or cols×rows) contact-sheet JPG using 64-bit dHash clustering.
 * Flags any frame silhouette appearing more than twice in the grid and suggests swapping
 * one occurrence for a fresh B-roll shot or a clean chart/text beat.
 */
export async function auditContactSheetTiles(
  contactSheetPath: string,
  opts?: { cols?: number; rows?: number; paddingPx?: number; hammingThreshold?: number }
): Promise<ContactSheetTileAuditResult> {
  if (!contactSheetPath || !fs.existsSync(contactSheetPath)) {
    return { totalTiles: 0, maxClusterCount: 0, flaggedClusters: [], warnings: [] };
  }
  const cols = Math.max(2, Math.min(6, Math.round(opts?.cols ?? 4)));
  const rows = Math.max(2, Math.min(6, Math.round(opts?.rows ?? 3)));
  const pad = Math.max(0, Math.round(opts?.paddingPx ?? 6));
  const threshold = Math.max(4, Math.min(18, Math.round(opts?.hammingThreshold ?? 10)));

  try {
    const meta = await sharp(contactSheetPath).metadata();
    const imgW = meta.width ?? 0;
    const imgH = meta.height ?? 0;
    if (imgW < cols * 40 || imgH < rows * 30) {
      return { totalTiles: 0, maxClusterCount: 0, flaggedClusters: [], warnings: [] };
    }
    const cellW = Math.floor((imgW - pad * (cols + 1)) / cols);
    const cellH = Math.floor((imgH - pad * (rows + 1)) / rows);
    if (cellW < 32 || cellH < 24) {
      return { totalTiles: 0, maxClusterCount: 0, flaggedClusters: [], warnings: [] };
    }

    const dhashes: string[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const left = pad + c * (cellW + pad);
        const top = pad + r * (cellH + pad);
        const tileBuf = await sharp(contactSheetPath)
          .extract({ left, top, width: cellW, height: cellH })
          .png()
          .toBuffer();
        const fp = await computeThumbnailFingerprint(tileBuf);
        dhashes.push(fp.dhash64);
      }
    }

    const visited = new Set<number>();
    const flaggedClusters: ContactSheetTileAuditResult['flaggedClusters'] = [];
    let maxClusterCount = dhashes.length > 0 ? 1 : 0;

    for (let i = 0; i < dhashes.length; i++) {
      if (visited.has(i)) continue;
      const group = [i + 1]; // 1-indexed tile numbers
      visited.add(i);
      for (let j = i + 1; j < dhashes.length; j++) {
        if (visited.has(j)) continue;
        if (hexHammingDistance64(dhashes[i], dhashes[j]) <= threshold) {
          group.push(j + 1);
          visited.add(j);
        }
      }
      if (group.length > maxClusterCount) maxClusterCount = group.length;
      if (group.length > 2) {
        flaggedClusters.push({
          tileIndices: group,
          count: group.length,
          recommendation: `Frame silhouette appears ${group.length}× in ${cols}×${rows} contact sheet (tiles ${group.join(', ')}) — swap one occurrence for a fresh B-roll shot or a clean chart/text beat.`,
        });
      }
    }

    return {
      totalTiles: dhashes.length,
      maxClusterCount,
      flaggedClusters,
      warnings: flaggedClusters.map((c) => c.recommendation),
    };
  } catch {
    return { totalTiles: 0, maxClusterCount: 0, flaggedClusters: [], warnings: [] };
  }
}

/**
 * Zero-cost automated Post-Render MP4 QA Gate.
 * Checks dimensions, codec, audio stream presence, A/V sync drift, loudness (LUFS / true peak),
 * unintended silence gaps, black frames, plus extended P2 checks: static hold (>5.5s),
 * ducked BGM dB band (-24..-28 dB), overlay bounding-box collisions, caption/badge polarity parity,
 * 4×3 contact-sheet silhouette repeat detection, and two-layer asset allocation audit.
 */
export async function runPostRenderMp4QaGate(
  mp4Path: string,
  expectedDimensions?: { width: number; height: number },
  options?: {
    fastCheck?: boolean;
    duckedBgmMeanDb?: number | null;
    duckedBgmMaxDb?: number | null;
    overlayBoxes?: OverlayBoundingBox[];
    captionBadgePairs?: CaptionBadgePolarityPair[];
    outroDurationSec?: number;
    contactSheetPath?: string | null;
    contactSheetCols?: number;
    contactSheetRows?: number;
    assetAudit?: EpisodeAssetAuditReport | null;
    thumbnailApproved?: boolean | null;
  }
): Promise<PostRenderMp4QaResult> {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const fastCheck = Boolean(options?.fastCheck);

  if (!mp4Path || !fs.existsSync(mp4Path)) {
    return {
      passed: false,
      blockers: ['Rendered MP4 file does not exist on disk.'],
      warnings,
      metrics: {
        width: 0,
        height: 0,
        videoCodec: '',
        videoProfile: '',
        audioCodec: '',
        audioStreams: 0,
        videoDurationSec: 0,
        audioDurationSec: 0,
        containerDurationSec: 0,
        avSyncDeltaSec: 0,
        sizeBytes: 0,
        integratedLufs: null,
        truePeakDbtp: null,
        maxSilenceSec: 0,
        silenceCount: 0,
        maxBlackSec: 0,
        blackCount: 0,
        maxStaticHoldSec: null,
        duckedBgmMeanDb: options?.duckedBgmMeanDb ?? null,
        duckedBgmMaxDb: options?.duckedBgmMaxDb ?? null,
        overlayCollisions: 0,
        captionPolarityMismatches: 0,
        contactSheetPath: options?.contactSheetPath ?? null,
      },
    };
  }

  const stat = fs.statSync(mp4Path);
  const { stdout: probeStdout } = await execFileAsync(
    'ffprobe',
    ['-v', 'error', '-show_streams', '-show_format', '-print_format', 'json', mp4Path],
    { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 }
  );
  const parsed = JSON.parse(probeStdout || '{}') as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      profile?: string;
      width?: number;
      height?: number;
      duration?: string;
      disposition?: { attached_pic?: number };
    }>;
    format?: { duration?: string };
  };
  const streams = parsed.streams || [];
  const vStream = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const aStreams = streams.filter((s) => s.codec_type === 'audio');
  const aStream = aStreams[0];

  const width = Number(vStream?.width || 0);
  const height = Number(vStream?.height || 0);
  const videoCodec = String(vStream?.codec_name || '');
  const videoProfile = String(vStream?.profile || '');
  const audioCodec = String(aStream?.codec_name || '');
  const audioStreams = aStreams.length;
  const videoDurationSec = Number(vStream?.duration || parsed.format?.duration || 0) || 0;
  const audioDurationSec = Number(aStream?.duration || parsed.format?.duration || 0) || 0;
  const containerDurationSec = Number(parsed.format?.duration || Math.max(videoDurationSec, audioDurationSec)) || 0;
  const avSyncDeltaSec =
    videoDurationSec > 0 && audioDurationSec > 0
      ? Math.round(Math.abs(videoDurationSec - audioDurationSec) * 1000) / 1000
      : 0;

  const validPair = expectedDimensions
    ? width === expectedDimensions.width && height === expectedDimensions.height
    : (width === 1920 && height === 1080) || (width === 1080 && height === 1920);
  if (!validPair) {
    const expLabel = expectedDimensions
      ? `${expectedDimensions.width}x${expectedDimensions.height}`
      : '1920x1080 or 1080x1920';
    blockers.push(`Unexpected MP4 dimensions (${width}x${height}, expected ${expLabel}).`);
  }
  if (!videoCodec) {
    blockers.push('Rendered MP4 is missing a valid video stream.');
  }
  if (audioStreams < 1) {
    blockers.push('Rendered MP4 is missing its audio stream.');
  }
  if (containerDurationSec < 2.0) {
    blockers.push(`Rendered MP4 duration is too short (${containerDurationSec.toFixed(2)}s).`);
  }
  if (stat.size < 50_000) {
    blockers.push(`Rendered MP4 file size is abnormally small (${stat.size} bytes).`);
  }
  if (avSyncDeltaSec > 0.25) {
    blockers.push(`Severe A/V sync drift detected (${avSyncDeltaSec.toFixed(3)}s > 0.250s).`);
  } else if (avSyncDeltaSec > 0.08) {
    warnings.push(`Minor A/V duration delta detected: ${avSyncDeltaSec.toFixed(3)}s`);
  }
  const approxBitrateKbps = containerDurationSec > 0 ? Math.round((stat.size * 8) / containerDurationSec / 1000) : 0;
  if (approxBitrateKbps > 0 && approxBitrateKbps < 600) {
    warnings.push(`Low output bitrate detected (${approxBitrateKbps} kbps) — video may look soft.`);
  } else if (approxBitrateKbps > 10_000) {
    warnings.push(`High output bitrate detected (${approxBitrateKbps} kbps) — file size may be bloated.`);
  }

  let audioStats = {
    integratedLufs: null as number | null,
    truePeakDbtp: null as number | null,
    maxSilenceSec: 0,
    silenceCount: 0,
  };
  if (audioStreams >= 1) {
    try {
      const { stderr } = await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-nostats',
          '-i', mp4Path,
          '-vn',
          '-af', 'ebur128=peak=true,silencedetect=noise=-38dB:d=0.6',
          '-f', 'null',
          '-',
        ],
        { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 }
      );
      audioStats = parseAudioAnalysisStderr(stderr || '');
    } catch (err: unknown) {
      const stderr = String((err as { stderr?: string })?.stderr || '');
      if (stderr) audioStats = parseAudioAnalysisStderr(stderr);
    }

    if (audioStats.integratedLufs !== null && (audioStats.integratedLufs < -20 || audioStats.integratedLufs > -10)) {
      warnings.push(`Integrated loudness ${audioStats.integratedLufs.toFixed(1)} LUFS outside ideal [-20, -10] range.`);
    }
    if (audioStats.truePeakDbtp !== null && audioStats.truePeakDbtp > -0.3) {
      warnings.push(`Audio true peak ${audioStats.truePeakDbtp.toFixed(2)} dBFS approaches clipping.`);
    }
    if (audioStats.maxSilenceSec >= 2.0) {
      blockers.push(`Long silence gap detected (${audioStats.maxSilenceSec.toFixed(2)}s >= 2.00s).`);
    } else if (audioStats.maxSilenceSec >= 1.2) {
      warnings.push(`Silence gap detected (${audioStats.maxSilenceSec.toFixed(2)}s).`);
    }
  }

  let blackStats = { maxBlackSec: 0, blackCount: 0 };
  if (!fastCheck) {
    try {
      const { stderr } = await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-nostats',
          '-i', mp4Path,
          '-vf', 'blackdetect=d=0.5:pix_th=0.10',
          '-an',
          '-f', 'null',
          '-',
        ],
        { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 }
      );
      blackStats = parseBlackDetectStderr(stderr || '');
    } catch (err: unknown) {
      const stderr = String((err as { stderr?: string })?.stderr || '');
      if (stderr) blackStats = parseBlackDetectStderr(stderr);
    }

    if (blackStats.maxBlackSec >= 0.8) {
      blockers.push(`Black frame segment detected (${blackStats.maxBlackSec.toFixed(2)}s >= 0.80s).`);
    } else if (blackStats.maxBlackSec >= 0.5) {
      warnings.push(`Brief dark/black segment detected (${blackStats.maxBlackSec.toFixed(2)}s).`);
    }
  }

  // Extended P2 QA Check (a): max static-frame hold (>5.5s) via scene change timestamps
  let maxStaticHoldSec: number | null = null;
  if (!fastCheck && containerDurationSec > 4.0) {
    try {
      const { stderr: scErr } = await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-nostats',
          '-i', mp4Path,
          '-vf', "select='gt(scene,0.03)',showinfo",
          '-an',
          '-f', 'null',
          '-',
        ],
        { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 }
      );
      const timestamps = parseSceneChangeTimestamps(scErr || '');
      maxStaticHoldSec = computeMaxStaticHoldSec(timestamps, containerDurationSec, options?.outroDurationSec ?? 0);
    } catch (err: unknown) {
      const stderr = String((err as { stderr?: string })?.stderr || '');
      if (stderr) {
        const timestamps = parseSceneChangeTimestamps(stderr);
        maxStaticHoldSec = computeMaxStaticHoldSec(timestamps, containerDurationSec, options?.outroDurationSec ?? 0);
      }
    }
    if (maxStaticHoldSec !== null && maxStaticHoldSec > 15) {
      blockers.push(`Extreme static-frame hold exceeded 15s limit (${maxStaticHoldSec.toFixed(2)}s).`);
    } else if (maxStaticHoldSec !== null && maxStaticHoldSec > 5.5) {
      warnings.push(`Static-frame hold exceeded 5.5s target (${maxStaticHoldSec.toFixed(2)}s).`);
    }
  }
  if (options?.thumbnailApproved === false) {
    warnings.push('Thumbnail heuristic check flagged duplicate similarity or contrast; allowed as non-blocking.');
  }

  // Extended P2 QA Check (b): ducked BGM dB band (-24 to -28 dB)
  const duckedBgmMeanDb = options?.duckedBgmMeanDb ?? null;
  const duckedBgmMaxDb = options?.duckedBgmMaxDb ?? null;
  if (duckedBgmMeanDb !== null && (duckedBgmMeanDb > -23.5 || duckedBgmMeanDb < -28.5)) {
    warnings.push(
      `Ducked BGM mean loudness ${duckedBgmMeanDb.toFixed(1)} dB is outside -24 to -28 dB target band.`
    );
  }

  // Extended P2 QA Check (c): simultaneous overlay bounding-box collision detection
  const overlayCollisionPairs = options?.overlayBoxes ? checkOverlayCollisions(options.overlayBoxes) : [];
  if (overlayCollisionPairs.length > 0) {
    const sample = overlayCollisionPairs[0];
    warnings.push(
      `Overlay bounding-box collision detected (${overlayCollisionPairs.length} pair(s); e.g. ${sample.aId} vs ${sample.bId} @ ${sample.overlapStartSec}s).`
    );
  }

  // Extended P2 QA Check (d): caption inline token vs pop-in badge polarity parity
  const polarityMismatches = options?.captionBadgePairs
    ? checkCaptionBadgePolarityParity(options.captionBadgePairs)
    : [];
  if (polarityMismatches.length > 0) {
    const sample = polarityMismatches[0];
    warnings.push(
      `Caption/badge polarity mismatch detected (${polarityMismatches.length}; e.g. scene ${sample.sceneIndex} "${sample.token}" badge=${sample.badgeSentiment} caption=${sample.captionSentiment}).`
    );
  }

  // Extended QA Check (e): 4×3 contact-sheet silhouette repeat check (>2× same frame)
  const contactSheetAudit = options?.contactSheetPath
    ? await auditContactSheetTiles(options.contactSheetPath, {
        cols: options.contactSheetCols ?? 4,
        rows: options.contactSheetRows ?? 3,
      })
    : { totalTiles: 0, maxClusterCount: 0, flaggedClusters: [], warnings: [] };
  for (const cw of contactSheetAudit.warnings) {
    warnings.push(cw);
  }

  // Extended QA Check (f): two-layer asset allocation & hold/reuse audit warnings
  if (options?.assetAudit) {
    for (const aw of options.assetAudit.warnings) {
      warnings.push(aw);
    }
  }

  return {
    passed: blockers.length === 0,
    blockers,
    warnings,
    metrics: {
      width,
      height,
      videoCodec,
      videoProfile,
      audioCodec,
      audioStreams,
      videoDurationSec,
      audioDurationSec,
      containerDurationSec,
      avSyncDeltaSec,
      sizeBytes: stat.size,
      ...audioStats,
      ...blackStats,
      maxStaticHoldSec,
      duckedBgmMeanDb,
      duckedBgmMaxDb,
      overlayCollisions: overlayCollisionPairs.length,
      captionPolarityMismatches: polarityMismatches.length,
      contactSheetPath: options?.contactSheetPath ?? null,
      contactSheetDuplicateClusters: contactSheetAudit.flaggedClusters,
      assetAuditSummary: options?.assetAudit?.summary ?? null,
    },
  };
}
