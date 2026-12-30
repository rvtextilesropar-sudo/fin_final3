import type { MBSceneBeat, MBScriptBlueprint } from './mbRahasyaTypes';
import { getSceneEffectiveShots, requiresAiImageGeneration } from './assetAllocationPlanner';

export type StoryImageReadinessStatus = 'ready' | 'partial' | 'pending';

export interface StoryImageReadinessOptions {
  scriptId?: number | null;
  requireThumbnail?: boolean;
}

export interface StoryImageReadinessReport {
  status: StoryImageReadinessStatus;
  totalScenes: number;
  totalShots: number;
  readyShots: number;
  pendingShots: number;
  readyScenes: number;
  pendingSceneNumbers: number[];
  foreignShotCount: number;
  duplicateShotCount: number;
  hasThumbnailGenerated: boolean;
  summaryLabel: string;
  shortLabel: string;
  canRenderVideo: boolean;
}

const STORY_GEN_KEY_RE = /^fin_gen_s(\d+)_/i;

export function getGeneratedAssetOwnerScriptId(assetKey: string | null | undefined): number | null {
  const key = String(assetKey || '').trim();
  const m = key.match(STORY_GEN_KEY_RE);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function isForeignStoryAssetKey(
  assetKey: string | null | undefined,
  scriptId?: number | null
): boolean {
  if (!scriptId || scriptId <= 0) return false;
  const ownerId = getGeneratedAssetOwnerScriptId(assetKey);
  return ownerId !== null && ownerId !== scriptId;
}

export function isCustomGeneratedShotKey(
  assetKey: string | null | undefined,
  availableAssetKeys?: ReadonlySet<string> | null,
  options?: StoryImageReadinessOptions
): boolean {
  const key = String(assetKey || '').trim();
  if (!key) return false;
  if (key.startsWith('fin_builtin_')) return false;
  if (isForeignStoryAssetKey(key, options?.scriptId)) return false;
  if (availableAssetKeys && availableAssetKeys.size > 0 && !availableAssetKeys.has(key)) {
    return false;
  }
  return true;
}

export function isSceneDualShotReady(
  scene: Pick<MBSceneBeat, 'imageAssetKey' | 'secondaryImageAssetKey'>,
  availableAssetKeys?: ReadonlySet<string> | null,
  options?: StoryImageReadinessOptions
): { shotAReady: boolean; shotBReady: boolean; readyCount: number } {
  const keyA = String(scene.imageAssetKey || '').trim();
  const keyB = String(scene.secondaryImageAssetKey || '').trim();
  const shotAReady = isCustomGeneratedShotKey(keyA, availableAssetKeys, options);
  const shotBReady = Boolean(keyB && keyB !== keyA && isCustomGeneratedShotKey(keyB, availableAssetKeys, options));
  return {
    shotAReady,
    shotBReady,
    readyCount: (shotAReady ? 1 : 0) + (shotBReady ? 1 : 0),
  };
}

export function evaluateScriptImageReadiness(
  blueprint: Pick<MBScriptBlueprint, 'scenes' | 'thumbnailConcept'> | null | undefined,
  availableAssetKeys?: ReadonlySet<string> | null,
  options?: StoryImageReadinessOptions
): StoryImageReadinessReport {
  const scenes = Array.isArray(blueprint?.scenes) ? blueprint.scenes : [];
  const totalScenes = scenes.length;
  let totalShots = 0;
  let readyShots = 0;
  let readyScenes = 0;
  let foreignShotCount = 0;
  let duplicateShotCount = 0;
  const pendingSceneNumbers: number[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const hasCustomShots = Array.isArray(sc.shots) && sc.shots.length > 0;

    if (hasCustomShots) {
      const effectiveShots = getSceneEffectiveShots(sc);
      const aiShots = effectiveShots.filter((sh) => requiresAiImageGeneration(sh));
      if (aiShots.length === 0) {
        readyScenes += 1;
        continue;
      }
      totalShots += aiShots.length;
      let sceneAllReady = true;
      for (const sh of aiShots) {
        const key = String(sh.imageAssetKey || '').trim();
        if (key && isForeignStoryAssetKey(key, options?.scriptId)) foreignShotCount += 1;
        const valid = isCustomGeneratedShotKey(key, availableAssetKeys, options);
        const dup = valid && seenKeys.has(key);
        if (dup) duplicateShotCount += 1;
        if (valid && !dup) {
          seenKeys.add(key);
          readyShots += 1;
        } else {
          sceneAllReady = false;
        }
      }
      if (sceneAllReady) readyScenes += 1;
      else pendingSceneNumbers.push(i + 1);
      continue;
    }

    // Derive expected shots from the same effective-shot planner used by batch image generation
    const effectiveShots = getSceneEffectiveShots(sc);
    const aiShots = effectiveShots.filter((sh) => requiresAiImageGeneration(sh));
    if (aiShots.length === 0) {
      readyScenes += 1;
      continue;
    }

    totalShots += aiShots.length;
    let sceneAllReady = true;
    const keyA = String(sc.imageAssetKey || '').trim();
    const keyB = String(sc.secondaryImageAssetKey || '').trim();

    for (const sh of aiShots) {
      const key = String(sh.imageAssetKey || '').trim();
      if (key && isForeignStoryAssetKey(key, options?.scriptId)) foreignShotCount += 1;
      const valid = isCustomGeneratedShotKey(key, availableAssetKeys, options);
      const isIntraSceneDup = sh.slot === 'B' && Boolean(key && key === keyA);
      const dup = Boolean(key && (isIntraSceneDup || (valid && seenKeys.has(key))));
      if (dup) duplicateShotCount += 1;
      if (valid && !dup) {
        seenKeys.add(key);
        readyShots += 1;
      } else {
        sceneAllReady = false;
      }
    }
    // Also detect explicit invalid Shot B referencing the same key as Shot A even if skipped above
    if (!aiShots.some((s) => s.slot === 'B') && keyB && keyB === keyA) {
      duplicateShotCount += 1;
    }
    if (sceneAllReady) {
      readyScenes += 1;
    } else {
      pendingSceneNumbers.push(i + 1);
    }
  }

  const pendingShots = Math.max(0, totalShots - readyShots);
  const thumbKey = String(blueprint?.thumbnailConcept?.imageAssetKey || '').trim();
  const hasThumbnailGenerated = isCustomGeneratedShotKey(thumbKey, availableAssetKeys, options);

  const status: StoryImageReadinessStatus =
    totalShots > 0 && pendingShots === 0
      ? 'ready'
      : readyShots > 0
        ? 'partial'
        : 'pending';

  const issueNote =
    foreignShotCount > 0
      ? ` · ${foreignShotCount} cross-story`
      : duplicateShotCount > 0
        ? ` · ${duplicateShotCount} duplicate`
        : '';

  const thumbMissingNote =
    status === 'ready' && !hasThumbnailGenerated ? ' · thumbnail missing' : '';

  const summaryLabel =
    totalShots === 0
      ? 'No scenes yet'
      : status === 'ready'
        ? `Images Ready (${readyShots}/${totalShots}${thumbMissingNote})`
        : status === 'partial'
          ? `Images Pending (${readyShots}/${totalShots} generated · ${pendingShots} missing${issueNote})`
          : `Images Pending (0/${totalShots}${issueNote})`;

  const shortLabel =
    totalShots === 0
      ? 'No scenes'
      : status === 'ready'
        ? `Images Ready · ${readyShots}/${totalShots}`
        : `Images Pending · ${readyShots}/${totalShots}`;

  const thumbnailOk = !options?.requireThumbnail || hasThumbnailGenerated;

  return {
    status,
    totalScenes,
    totalShots,
    readyShots,
    pendingShots,
    readyScenes,
    pendingSceneNumbers,
    foreignShotCount,
    duplicateShotCount,
    hasThumbnailGenerated,
    summaryLabel,
    shortLabel,
    canRenderVideo: totalShots > 0 && pendingShots === 0 && foreignShotCount === 0 && thumbnailOk,
  };
}

export function formatImagePendingRenderError(
  readiness: Pick<
    StoryImageReadinessReport,
    'totalShots' | 'readyShots' | 'pendingShots' | 'pendingSceneNumbers' | 'foreignShotCount' | 'duplicateShotCount'
  >,
  storyTitle?: string
): string {
  if (readiness.totalShots === 0) {
    return 'Cannot render video: this story has 0 scenes. Add scenes and generate all scene images first.';
  }
  const scenePreview =
    readiness.pendingSceneNumbers.length > 0
      ? ` (Scenes ${readiness.pendingSceneNumbers.slice(0, 6).join(', ')}${readiness.pendingSceneNumbers.length > 6 ? ', ...' : ''})`
      : '';
  const extraParts: string[] = [];
  if (readiness.foreignShotCount > 0) {
    extraParts.push(`${readiness.foreignShotCount} belong to another story`);
  }
  if (readiness.duplicateShotCount > 0) {
    extraParts.push(`${readiness.duplicateShotCount} duplicate shots`);
  }
  const extra = extraParts.length > 0 ? ` [${extraParts.join(', ')}]` : '';
  const prefix = storyTitle ? `"${storyTitle}": ` : '';
  return `${prefix}Cannot render video while images are pending — ${readiness.pendingShots} of ${readiness.totalShots} scene images are missing${scenePreview}${extra}. Generate all images first before rendering.`;
}
