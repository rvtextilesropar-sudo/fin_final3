import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { config } from '../config';
import type { AppDb } from '../db/app_db';
import {
  MB_HUD_VARIANTS,
  MB_MOOD_THEMES,
  isAssetSemanticallyAllowedForScene,
  matchAssetForScene,
  normalizeBrandMentions,
  normalizeCharacterId,
  sanitizeHighlightWords,
  splitCaptionIntoBeats,
  type MBCropPreset,
  type MBHudVariant,
  type MBNarrationStyleId,
  type MBRenderMode,
  type MBScriptBlueprint,
  type MBVideoAspectRatio,
  type MBVoiceId,
} from '../../shared/mbRahasyaTypes';
import {
  generateContactSheetJpg,
  inferHookMode,
  runPostRenderMp4QaGate,
  runPreRenderAutoQaGate,
  type CaptionBadgePolarityPair,
  type OverlayBoundingBox,
} from './mb_auto_qa_gate';
import { workerPool } from '../services/worker_pool_service';
import {
  alignCaptionBeatsToWordBoundaries,
  type EdgeWordBoundary,
} from '../../shared/mbVaultQuality';
import {
  CARD_ENTRY_PRESETS,
  buildCardEntryOverlayExpr,
  buildDocumentFilmGrainVignetteFilter,
  buildFastStaticFrameFilter,
  buildSmoothSubpixelKenBurnsFilter,
  buildStaticLoopFilter,
  computeDynamicVisualBeats,
  computeRenderJobProgress,
  computeSceneXfadeSchedule,
  mapToCinemaXfadeTransition,
  resolveRenderDimensions,
  type CardEntryPreset,
  type DynamicVisualLayerKind,
} from './mb_render_plan';
import {
  evaluateScriptImageReadiness,
  formatImagePendingRenderError,
} from '../../shared/storyImageReadiness';
import {
  createSilentStereoWav,
  masterVoiceToWav,
  mixFullVideoSoundtrack,
  probeAudioDurationSec,
  synthesizeMbSceneVoice,
  type VisualSyncedSfxEvent,
} from './mb_audio_engine';
import { verifyCustomTtsReadyForRender } from './maya_tts_client';
import {
  detectImageTextOnLeftPanel,
  getMbFramedPhotoWindow,
  listMbVisualAssets,
  renderMbAnimatedIconCalloutPng,
  renderMbArtBackdropPng,
  renderMbBoldTextBeatCardPng,
  renderMbBreakdownBackdropPng,
  renderMbCaptionBeatPng,
  renderMbChapterCardPng,
  renderMbChromeOverlayPng,
  renderMbCoverThumbnailPng,
  renderMbDataGraphicPng,
  renderMbEmberTilePng,
  renderMbLetterboxOverlayPng,
  renderMbLowerThirdPng,
  renderMbNumberPopInPng,
  renderMbOutroEndCardPng,
  renderMbPatternInterruptCardPng,
  renderMbScrimOverlayPng,
  renderMbSplitComparisonCardPng,
  renderMbTextureOverlayPng,
  resolveMbAssetDiskPath,
  selectOutroVariantMeta,
} from '../services/mb_visual_service';
import { applyAccentTrim, resolveSignatureBrandTheme } from '../../shared/brandThemeConfig';
import {
  buildCurrencyPolarityMap,
  classifyFinancialSentiment,
  detectSplitComparisonCard,
  extractBoldBeatHeadline,
  extractMoneyAndNumberEvents,
  lookupCurrencyPolarity,
  pickBeatVisualIcon,
  truncateOnWordBoundary,
} from '../../shared/scriptMotionGraphics';
import { isThumbnailPromptSafeTextFree } from '../../shared/docClassification';
import { pruneSupersededRendersForScript } from '../services/mb_script_cleanup';
import {
  DOC_RENDER_TEMPLATES,
  hashEpisodeSeedString,
  resolveDocRenderTemplate,
  selectBrandThemeVariantId,
  selectNextOpeningType,
  type DocRenderTemplate,
} from '../../shared/docRenderTemplates';
import {
  getChapterModeBeatRange,
  parseNarrativeBeatTags,
  planMidVideoPatternInterrupt,
  resolveBeatTagMotionOverride,
  resolveMotionProfile,
  resolveProfileXfadeTransition,
  resolveVisualChapterMode,
  stripNarrativeBeatTags,
  type NarrativeBeatTag,
  type PatternInterruptPlan,
  type VisualChapterMode,
} from '../../shared/motionProfiles';
import {
  ensureRenderManifestTable,
  getRenderManifestByJobId,
  loadActiveManifestHistory,
  scheduleEpisodeManifest,
  updateRenderManifestStatus,
  upsertRenderManifest,
} from './render_cooldown_scheduler';
import {
  SVG_RENDERED_ASSET_TYPES,
  allocateBeatAssetsForScene,
  auditVisualTimeline,
  formatAssetAuditMarkdown,
  getSceneEffectiveShots,
  requiresAiImageGeneration,
  type AssetAllocationAssetType,
  type BeatAllocationCandidate,
  type TimelineBeatInput,
} from '../../shared/assetAllocationPlanner';
import type { MBCameraMotion } from '../../shared/mbRahasyaTypes';

const execFileAsync = promisify(execFile);
const FFMPEG_EXEC_OPTS = { maxBuffer: 24 * 1024 * 1024, timeout: 900_000 };

async function runFfmpeg(args: string[], label: string): Promise<void> {
  try {
    await execFileAsync('ffmpeg', args, FFMPEG_EXEC_OPTS);
  } catch (err: unknown) {
    const e = err as { stderr?: string; killed?: boolean; signal?: string; code?: number | string; message?: string };
    const stderrTail = (e.stderr || '').trim().split(/\r?\n/).slice(-6).join(' | ');
    const reason = e.killed
      ? `timed out after ${Math.round(FFMPEG_EXEC_OPTS.timeout / 1000)}s`
      : e.signal
        ? `killed by signal ${e.signal}`
        : `exit ${e.code ?? 'error'}`;
    const detail = stderrTail || (e.message || 'unknown ffmpeg error').slice(-300);
    throw new Error(`FFmpeg ${label} failed (${reason}): ${detail}`);
  }
}

const DISTINCT_CROP_CYCLE: MBCropPreset[] = [
  'full',
  'closeup_top',
  'detail_zoom',
  'pan_frame_left',
  'pan_frame_right',
  'closeup_center',
];

const ALT_CAMERA_MOTION: Record<MBCameraMotion, MBCameraMotion> = {
  slow_push: 'pan_right',
  zoom_in_punch: 'pull_out_reveal',
  pull_out_reveal: 'slow_push',
  pan_left: 'zoom_in_punch',
  pan_right: 'drift_up',
  drift_up: 'pan_left',
};

function hasDistinctSpokenVsCaption(spoken: string, caption: string): boolean {
  const norm = (s: string) =>
    s
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  const a = norm(spoken);
  const b = norm(caption);
  if (!a) return false;
  if (!b) return true;
  return a !== b;
}

function escapeFfMeta(val: string): string {
  return String(val || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
}

function escapeFfMetaValue(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/=/g, '\\=')
    .replace(/;/g, '\\;')
    .replace(/#/g, '\\#')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 180);
}

export interface RenderMbVideoResult {
  renderJobId: string;
  outputPath: string;
  fileName: string;
  durationSec: number;
  sizeBytes: number;
  voiceProviderUsed: string;
  voiceName: string;
  fallbackUsed: boolean;
  warnings: string[];
  musicEnabled: boolean;
  sfxEnabled: boolean;
  sceneCount: number;
}

/**
 * Renders a broadcast-grade Finance ki files documentary MP4:
 * - Cosine-eased 2.5D Ken Burns parallax with multi-shot sub-beat pacing
 * - Global anti-repeat visual selection + crisp rounded readability captions
 * - Smooth 30fps time-based progress bar & non-black cinema transitions
 * - YouTube-recommended H.264 High@L4.1 (2 B-frames, closed GOP=15, ~8 Mbps, BT.709) + AAC-LC 384 kbps
 * - Single final delivery encode (outro card folded into final xfade graph)
 * - Native 1280x720 52-style thumbnail with previous-15 similarity rejection + synced .srt captions
 */
export async function renderMbRahasyaVideo(
  db: AppDb,
  params: {
    jobId?: string;
    scriptId: number;
    blueprint: MBScriptBlueprint;
    voiceProvider?: MBVoiceId;
    narrationStyle?: MBNarrationStyleId;
    customStylePrompt?: string;
    customVoicePath?: string | null;
    musicEnabled?: boolean;
    musicVolume?: number; // 0..1
    sfxEnabled?: boolean;
    brandWordmark?: string;
    brandHandle?: string;
    brandGroupId?: number | null;
    aspectRatio?: MBVideoAspectRatio;
    renderMode?: MBRenderMode;
    templateId?: string;
    thumbnailStyleId?: string;
    regenerateThumbnailOnRerender?: boolean;
  }
): Promise<RenderMbVideoResult> {
  fs.mkdirSync(config.generatedDir, { recursive: true });
  fs.mkdirSync(config.temporaryDir, { recursive: true });

  const jobId =
    params.jobId && /^[a-zA-Z0-9._-]+$/.test(params.jobId)
      ? params.jobId
      : `arth_vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const workDir = path.join(config.temporaryDir, jobId);
  fs.mkdirSync(workDir, { recursive: true });

  const aspectRatio: MBVideoAspectRatio = params.aspectRatio || params.blueprint.aspectRatio || '16:9';
  const renderMode: MBRenderMode =
    params.renderMode === 'fast'
      ? 'fast'
      : params.renderMode === 'cinema_720'
        ? 'cinema_720'
        : 'cinema';
  const isFastMode = renderMode === 'fast';
  const is720Cinema = renderMode === 'cinema_720';
  const isLandscape = aspectRatio !== '9:16';
  const pipeRes = undefined;
  const { width: outW, height: outH } = resolveRenderDimensions(renderMode, aspectRatio, pipeRes);

  const fps = 30;
  const targetBitrateMbps = isLandscape
    ? renderMode === 'cinema' && !is720Cinema
      ? 8
      : 4
    : renderMode === 'cinema' && !is720Cinema
      ? 7
      : 4;
  const preferredProvider: MBVoiceId = params.voiceProvider || 'edge_neural_madhur';
  let rateDeltaPct = 0;
  let pitchDeltaHz = 0;
  const pauseAfterHookMs: number | undefined = undefined;
  const musicEnabled = params.musicEnabled !== false;
  const musicVolume = typeof params.musicVolume === 'number' ? Math.max(0, Math.min(1, params.musicVolume)) : 0.22;
  const sfxEnabled = params.sfxEnabled !== false;

  const allAssets = await listMbVisualAssets(db);
  const assetKeySet = new Set(allAssets.map((a) => a.assetKey));
  const inputReadiness = evaluateScriptImageReadiness(params.blueprint, assetKeySet, {
    scriptId: params.scriptId,
  });
  if (!inputReadiness.canRenderVideo) {
    throw new Error(formatImagePendingRenderError(inputReadiness, params.blueprint.title));
  }

  // Zero-cost deterministic Pre-Render Auto QA Gate:
  // - Fixes Devanagari typos globally across title, hooks, CTA & scenes
  // - Syncs activeHook <-> Scene 0
  // - Strictly locks DB-verified paintings (zero render-time keyword hijacks!)
  // - Repairs a painting ONLY if missing, character-mismatched, or rejected by semantic/mood/river guards
  // - Rotates cropPreset only on consecutive identical (asset, crop) pairs
  const preQa = runPreRenderAutoQaGate(params.blueprint, allAssets, { scriptId: params.scriptId });
  const blueprint = preQa.blueprint;
  const matchedScenes = preQa.scenes;

  if (matchedScenes.length === 0) {
    throw new Error('Script has no scenes to render.');
  }

  // 30-template, 7 motion-profile, opening-layout, brand-trim, SFX-pack & BGM anti-repeat selection:
  // includes IN-FLIGHT reservations (QUEUED, RUNNING) + COMPLETED so bulk-queued jobs never collide.
  await ensureRenderManifestTable(db);
  const activeManifestHistory = await loadActiveManifestHistory(db, jobId, 40);
  let recentTemplateIds: string[] = activeManifestHistory.map((m) => m.templateId).filter(Boolean);
  let recentBgmTracks: string[] = activeManifestHistory
    .slice(0, 15)
    .map((m) => m.bgmTrackId)
    .filter((b) => Boolean(b) && b !== 'synthetic_ambient');
  let recentOpeningTypes: string[] = activeManifestHistory.slice(0, 12).map((m) => m.openingType).filter(Boolean);
  let recentBrandThemeIds: string[] = [];
  try {
    const recentRows = await db.all<{
      tid: string | null;
      bgm: string | null;
      otype: string | null;
      btheme: string | null;
    }>(
      `SELECT
         COALESCE(validation_report->>'renderTemplateId', input_manifest->>'renderTemplateId') AS tid,
         COALESCE(validation_report->>'bgmTrackFile', input_manifest->>'bgmTrackFile') AS bgm,
         COALESCE(validation_report->>'openingType', input_manifest->>'openingType') AS otype,
         COALESCE(validation_report->>'brandThemeId', input_manifest->>'brandThemeId') AS btheme
       FROM render_jobs
       WHERE job_type = 'mb_rahasya_video'
         AND status IN ('QUEUED', 'RUNNING', 'COMPLETED')
         AND job_id <> ?
       ORDER BY COALESCE(completed_at, started_at, created_at) DESC NULLS LAST, id DESC
       LIMIT 30`,
      jobId
    );
    if (recentTemplateIds.length === 0) {
      recentTemplateIds = recentRows.map((r) => String(r.tid || '')).filter(Boolean);
    }
    if (recentBgmTracks.length === 0) {
      recentBgmTracks = recentRows
        .slice(0, 15)
        .map((r) => String(r.bgm || ''))
        .filter((b) => Boolean(b) && b !== 'synthetic_ambient');
    }
    if (recentOpeningTypes.length === 0) {
      recentOpeningTypes = recentRows.slice(0, 12).map((r) => String(r.otype || '')).filter(Boolean);
    }
    recentBrandThemeIds = recentRows.slice(0, 4).map((r) => String(r.btheme || '')).filter(Boolean);
  } catch {
    recentBrandThemeIds = [];
  }

  // Parse inline narrative beat tags ([BEAT:SHOCK|MATH|COMPARE|MISTAKE]) across all scenes
  const sceneBeatTagsList: NarrativeBeatTag[][] = matchedScenes.map((s) => {
    const combined = `${s.narrationDevanagari || ''} ${s.narrationLine || ''} ${s.onScreenCaption || ''}`;
    return parseNarrativeBeatTags(combined).tags;
  });
  const episodeScriptTags = Array.from(new Set(sceneBeatTagsList.flat()));

  // Read available BGM files on disk so cooldown scheduler enforces a 15-video window when available
  let diskBgmFiles: string[] = [];
  try {
    if (config.audioBgmDir && fs.existsSync(config.audioBgmDir)) {
      diskBgmFiles = fs
        .readdirSync(config.audioBgmDir)
        .filter((f) => /\.(mp3|wav|m4a|ogg|flac)$/i.test(f))
        .sort();
    }
  } catch {
    diskBgmFiles = [];
  }

  const episodeKey = `${params.scriptId || jobId}:${blueprint.title}`;
  const episodeSeed = hashEpisodeSeedString(episodeKey);
  const sampleNarration = matchedScenes
    .slice(0, 3)
    .map((s) => stripNarrativeBeatTags(s.narrationDevanagari || s.narrationLine || s.onScreenCaption || ''))
    .join(' ');
  const existingReservation = await getRenderManifestByJobId(db, jobId);
  const originalTemplateSelectionMode =
    params.templateId === 'random'
      ? 'random'
      : params.templateId && params.templateId !== 'auto'
        ? 'manual'
        : 'auto';
  const templatePick = resolveDocRenderTemplate({
    requestedTemplateId: existingReservation?.templateId || params.templateId,
    recentTemplateIds,
    epic: blueprint.epic,
    pillar: blueprint.pillar,
    hookMood: blueprint.hooks?.[blueprint.selectedHookIndex ?? 0]?.mood,
    yearTag: blueprint.yearTag,
    title: blueprint.title,
    summary: blueprint.conceptBreakdownHi || blueprint.seoDescription?.slice(0, 220),
    sourceRef: blueprint.sourceRef,
    narrationSample: sampleNarration,
    episodeKey,
    randomIndexFn: (maxExclusive) => (maxExclusive > 1 ? crypto.randomInt(0, maxExclusive) : 0),
  });
  const effectiveTemplateSelectionMode = existingReservation?.templateId
    ? originalTemplateSelectionMode
    : templatePick.mode;
  const template: DocRenderTemplate = templatePick.template || DOC_RENDER_TEMPLATES[0];
  const openingPick = existingReservation?.openingType
    ? { openingType: existingReservation.openingType }
    : selectNextOpeningType({
        recentOpeningTypes,
        episodeKey,
        cooldownWindow: 10,
      });
  const manifestSchedule = scheduleEpisodeManifest({
    history: activeManifestHistory,
    storyId: String(params.scriptId || jobId),
    episodeKey,
    availableBgmTracks: diskBgmFiles,
    availableBrollKeys: allAssets.map((a) => a.assetKey).filter(Boolean),
    neededBrollCount: Math.min(6, matchedScenes.length),
    requestedTemplateId: existingReservation?.templateId || template.id,
    requestedMotionProfileId: existingReservation?.motionProfile || null,
    scriptTags: episodeScriptTags,
    randomIndexFn: (maxExclusive) => (maxExclusive > 1 ? crypto.randomInt(0, maxExclusive) : 0),
  });
  const activeMotionProfile = existingReservation?.motionProfile
    ? resolveMotionProfile(existingReservation.motionProfile)
    : manifestSchedule.motionProfile;
  const activeSfxPackId = existingReservation?.sfxPackId || manifestSchedule.sfxPackId;
  const activeAccentTrim = existingReservation?.accentTrim || manifestSchedule.accentTrim;
  const activeBgmTrackId =
    existingReservation?.bgmTrackId && existingReservation.bgmTrackId !== 'synthetic_ambient'
      ? existingReservation.bgmTrackId
      : manifestSchedule.bgmTrackId;
  const activeBrandThemeId = selectBrandThemeVariantId({
    recentBrandThemeIds,
    episodeKey,
  });
  const activeBrandTheme = applyAccentTrim(
    resolveSignatureBrandTheme(activeBrandThemeId),
    activeAccentTrim
  );
  // Subtle natural prosody offset per episode/motion profile so free Edge Neural Hindi delivery never sounds identical across 100-story batches
  const profileRateBias: Record<string, number> = {
    surgical_ledger: 2,
    documentary_drift: -2,
    high_tension_audit: 2,
    editorial_split: 0,
    minimalist_brief: -1,
    dossier_zoom: -1,
    contrast_pulse: 1,
  };
  const prosodyJitter = (episodeSeed % 3) - 1; // -1 | 0 | +1
  rateDeltaPct = Math.max(-3, Math.min(3, (profileRateBias[activeMotionProfile.id] ?? 0) + prosodyJitter));
  pitchDeltaHz = Math.max(-2, Math.min(2, ((episodeSeed >> 2) % 3) - 1 + (activeMotionProfile.id === 'high_tension_audit' ? -1 : 0)));
  const blockedBrollKeySet = new Set(manifestSchedule.blockedBrollKeys);
  const mergedRecentBgmTracks = Array.from(
    new Set([...manifestSchedule.blockedBgmTracks, ...recentBgmTracks])
  ).slice(0, 15);

  // Snap xfade duration to an exact integer frame count for zero-drift A/V sync in BOTH 1080p and 720p
  const xfadeFrames = Math.max(4, Math.round(fps * template.rhythm.xfadeDurationSec));
  const xfadeDur = xfadeFrames / fps;

  const hudVariant: MBHudVariant =
    template.headerStyle === 'archival_dossier' ||
    template.headerStyle === 'modern_terminal' ||
    template.headerStyle === 'editorial_minimal'
      ? template.headerStyle
      : template.headerStyle === 'bare_cinema'
        ? 'editorial_minimal'
        : template.headerStyle === 'newsroom_strip'
          ? 'modern_terminal'
          : MB_HUD_VARIANTS[episodeSeed % MB_HUD_VARIANTS.length];
  const epVignetteOpacity = template.colorGrade.vignetteOpacity;
  const epContrastSlope = template.colorGrade.contrastSlope;
  const epEmberFarAlpha = (0.14 + (episodeSeed % 4) * 0.04).toFixed(2);
  const epEmberNearAlpha = (0.08 + (episodeSeed % 3) * 0.04).toFixed(2);
  const ssmlEnabled = true;

  const rawHooks = blueprint.hooks || [];
  const safeHookIdx =
    rawHooks.length > 0
      ? Math.max(0, Math.min(rawHooks.length - 1, blueprint.selectedHookIndex ?? 0))
      : 0;
  const activeHook = rawHooks[safeHookIdx];
  const isHinglish = blueprint.language === 'hinglish';
  const captionTrack: 'hinglish' | 'hi_only' = isHinglish ? 'hinglish' : 'hi_only';
  const captionsUseHinglish = isHinglish;
  const pickSceneNarration = (scene: (typeof matchedScenes)[number], idx: number): string => {
    if (isHinglish) {
      if (idx === 0) {
        return normalizeBrandMentions(
          activeHook?.spokenHinglish ||
            scene.narrationHinglish ||
            activeHook?.spokenLine ||
            scene.narrationLine ||
            activeHook?.spokenDevanagari ||
            scene.narrationDevanagari ||
            scene.onScreenCaptionHinglish ||
            scene.onScreenCaption ||
            ''
        ).trim();
      }
      return normalizeBrandMentions(
        scene.narrationHinglish ||
          scene.narrationLine ||
          scene.narrationDevanagari ||
          scene.onScreenCaptionHinglish ||
          scene.onScreenCaption ||
          ''
      ).trim();
    }
    if (idx === 0) {
      return stripNarrativeBeatTags(
        normalizeBrandMentions(
          activeHook?.spokenDevanagari ||
            scene.narrationDevanagari ||
            activeHook?.spokenLine ||
            scene.narrationLine ||
            scene.onScreenCaption ||
            ''
        )
      ).trim();
    }
    return stripNarrativeBeatTags(
      normalizeBrandMentions(scene.narrationDevanagari || scene.narrationLine || scene.onScreenCaption || '')
    ).trim();
  };
  const pickSceneCaption = (scene: (typeof matchedScenes)[number], idx: number): string => {
    if (captionsUseHinglish) {
      if (idx === 0 && (activeHook?.onScreenTextHinglish || activeHook?.onScreenText)) {
        return stripNarrativeBeatTags(
          normalizeBrandMentions(activeHook.onScreenTextHinglish || activeHook.onScreenText || '')
        ).trim();
      }
      return stripNarrativeBeatTags(
        normalizeBrandMentions(scene.onScreenCaptionHinglish || scene.onScreenCaption || scene.narrationHinglish || scene.narrationLine || '')
      ).trim();
    }
    if (idx === 0 && activeHook?.onScreenText) {
      return stripNarrativeBeatTags(normalizeBrandMentions(activeHook.onScreenText)).trim();
    }
    return stripNarrativeBeatTags(normalizeBrandMentions(scene.onScreenCaption || scene.narrationLine || '')).trim();
  };
  const usedAssetKeysForQa = new Set<string>(
    matchedScenes
      .flatMap((s) => [
        s.imageAssetKey,
        s.secondaryImageAssetKey || '',
        ...(Array.isArray(s.shots) ? s.shots : []).map((sh) => sh.imageAssetKey || ''),
      ])
      .filter((k) => Boolean(k && !k.startsWith('fin_builtin_')))
  );

  const manifestJson = JSON.stringify({
    scriptId: params.scriptId,
    title: blueprint.title,
    epic: blueprint.epic,
    pillar: blueprint.pillar,
    hookMood: blueprint.hookMood,
    voiceProvider: preferredProvider,
    narrationStyle: params.narrationStyle || 'epic_mystery',
    brandGroupId: params.brandGroupId ?? null,
    aspectRatio,
    renderMode,
    width: outW,
    height: outH,
    selectedHookIndex: safeHookIdx,
    requestedTemplateId: params.templateId || 'auto',
    renderTemplateId: template.id,
    renderTemplateName: template.name,
    templateSelectionMode: effectiveTemplateSelectionMode,
    motionProfile: activeMotionProfile.id,
    sfxPackId: activeSfxPackId,
    accentTrim: activeAccentTrim,
    openingType: openingPick.openingType,
    brandThemeId: activeBrandTheme.id,
    bgmTrackFile: activeBgmTrackId,
    beatTagsDetected: episodeScriptTags,
    customStylePrompt: params.customStylePrompt,
    musicEnabled,
    musicVolume: params.musicVolume,
    sfxEnabled,
    brandWordmark: params.brandWordmark,
    brandHandle: params.brandHandle,
    preRenderQaFixes: preQa.fixes.length,
    estimatedDurationSec: preQa.estimatedDurationSec,
  });

  await db.run(
    `INSERT INTO render_jobs (
       job_id, job_type, status, progress, format, theme, input_manifest,
       brand_group_id, generation_source, generation_reason, started_at
     ) VALUES (?, 'mb_rahasya_video', 'RUNNING', 5, ?, ?, ?::jsonb, ?, 'arth_rahasya_studio', ?, NOW())
     ON CONFLICT (job_id) DO UPDATE SET
       status = 'RUNNING',
       progress = GREATEST(render_jobs.progress, 5),
       format = EXCLUDED.format,
       theme = EXCLUDED.theme,
       input_manifest = EXCLUDED.input_manifest,
       started_at = COALESCE(render_jobs.started_at, NOW()),
       error_message = NULL`,
    jobId,
    isLandscape ? 'landscape' : 'vertical',
    blueprint.themeId,
    manifestJson,
    params.brandGroupId ?? null,
    `Finance ki files: ${blueprint.title}`
  );
  // Reserve in-flight anti-repeat manifest record immediately so concurrent bulk jobs never collide
  await upsertRenderManifest(db, {
    jobId,
    storyId: String(params.scriptId || jobId),
    status: 'RUNNING',
    motionProfile: activeMotionProfile.id,
    templateId: template.id,
    openingType: openingPick.openingType,
    bgmTrackId: activeBgmTrackId,
    sfxPackId: activeSfxPackId,
    accentTrim: activeAccentTrim,
    brollAssetKeys: Array.from(usedAssetKeysForQa),
  });

  const warnings: string[] = [...preQa.warnings];
  let voiceProviderUsed = preferredProvider as string;
  let voiceName = preferredProvider === 'edge_neural_swara' ? 'hi-IN-SwaraNeural' : 'hi-IN-MadhurNeural';
  let fallbackUsed = false;

  const useCustomVoice = Boolean(params.customVoicePath && fs.existsSync(params.customVoicePath));
  const clipPaths: string[] = [];
  const chromePaths: string[] = [];
  const sceneSfxEvents: VisualSyncedSfxEvent[][] = matchedScenes.map(() => []);
  const sceneOverlayBoxes: OverlayBoundingBox[][] = matchedScenes.map(() => []);
  const sceneCaptionPolarityPairs: CaptionBadgePolarityPair[][] = matchedScenes.map(() => []);
  let dynamicPacingBeatsCount = 0;
  let numberPopOverlaysCount = 0;
  let splitComparisonCardsCount = 0;
  const sceneVoiceDurations: number[] = [];
  const sceneTailPads: number[] = [];
  const sceneWordBoundaries: Array<{ boundaries: EdgeWordBoundary[]; leadingTrimSec: number }> = [];
  const sceneStarts: Array<{
    startSec: number;
    durationSec?: number;
    role: (typeof matchedScenes)[number]['role'];
    hookShift: boolean;
    audioCues?: (typeof matchedScenes)[number]['audioCues'];
  }> = [];
  const secondaryAssetsUsed = new Set<string>(usedAssetKeysForQa);

  try {
    // 1. Prepare continuous narration voice track (custom upload OR free Edge Hindi Neural)
    const continuousVoiceWav = path.join(workDir, 'voice_full.wav');
    let totalVoiceDur = 0;

    if (useCustomVoice && params.customVoicePath) {
      await masterVoiceToWav(params.customVoicePath, continuousVoiceWav);
      totalVoiceDur = (await probeAudioDurationSec(continuousVoiceWav)) || 30;
      voiceProviderUsed = 'custom_upload';
      voiceName = path.basename(params.customVoicePath);

      const weightSum = matchedScenes.reduce((acc, s) => acc + Math.max(3, s.durationSec || 7), 0);
      for (let i = 0; i < matchedScenes.length; i++) {
        const share = Math.max(3, matchedScenes[i].durationSec || 7) / weightSum;
        const baseDur = Math.max(2.2, totalVoiceDur * share);
        sceneVoiceDurations.push(baseDur);
        sceneTailPads.push(i === matchedScenes.length - 1 ? 0.24 : 0);
      }
      await db.run(`UPDATE render_jobs SET progress = 25 WHERE job_id = ?`, jobId);
    } else {
      const preRenderTtsCheck = await verifyCustomTtsReadyForRender(db, preferredProvider);
      if (!preRenderTtsCheck.ok && !preRenderTtsCheck.fallbackAllowed) {
        throw new Error(
          preRenderTtsCheck.error ||
            'Custom Hindi TTS API health check failed. Video render stopped because fallback to default voice is disabled.'
        );
      }

      const voiceSegments: string[] = [];
      let lockedEdgeVoice: 'hi-IN-MadhurNeural' | 'hi-IN-SwaraNeural' =
        preferredProvider === 'edge_neural_swara' ? 'hi-IN-SwaraNeural' : 'hi-IN-MadhurNeural';
      let skipMaya2ForJob = !preRenderTtsCheck.ok && preRenderTtsCheck.fallbackAllowed;
      if (skipMaya2ForJob && preRenderTtsCheck.warning) {
        fallbackUsed = true;
        warnings.push(preRenderTtsCheck.warning);
      }

      const synthBatchSize = isFastMode && preferredProvider !== 'maya2_tts' ? 3 : 1;
      const seenProviders = new Set<string>();
      for (let startIdx = 0; startIdx < matchedScenes.length; startIdx += synthBatchSize) {
        const endIdx = Math.min(matchedScenes.length, startIdx + synthBatchSize);
        const batchIndices = Array.from({ length: endIdx - startIdx }, (_, k) => startIdx + k);

        const batchResults = await Promise.all(
          batchIndices.map(async (i) => {
            const scene = matchedScenes[i];
            const spokenText = pickSceneNarration(scene, i);

            const synth = await synthesizeMbSceneVoice({
              text: spokenText,
              preferredProvider,
              role: scene.role,
              narrationStyle: params.narrationStyle,
              customStylePrompt: params.customStylePrompt,
              rateDeltaPct,
              pitchDeltaHz,
              ssmlEnabled,
              emphasisWords: scene.audioCues?.emphasisWords,
              episodeSeed,
              workDir,
              fileStem: `vox_${i}`,
              lockEdgeVoice: lockedEdgeVoice,
              allowGenderSwitch: false,
              skipMaya2: skipMaya2ForJob,
            });

            const isLastScene = i === matchedScenes.length - 1;
            const nextScene = !isLastScene ? matchedScenes[i + 1] : null;
            const beforeMajorBeat = nextScene?.role === 'twist' || nextScene?.role === 'reveal' || nextScene?.role === 'cta';
            const customHookPauseSec =
              i === 0 && typeof pauseAfterHookMs === 'number' && Number.isFinite(pauseAfterHookMs)
                ? Math.max(0.3, Math.min(2.2, pauseAfterHookMs / 1000))
                : null;
            const tailPadSec = isLastScene
              ? isFastMode
                ? 0.65
                : 1.0
              : Math.max(
                  xfadeDur + 0.16,
                  customHookPauseSec !== null
                    ? customHookPauseSec
                    : i === 0 || scene.role === 'reveal' || scene.role === 'twist' || beforeMajorBeat
                      ? isFastMode
                        ? 0.55
                        : 0.9
                      : Math.max(xfadeDur + 0.32, isFastMode ? 0.48 : 0.68)
                );
            const padWav = path.join(workDir, `pad_${i}.wav`);
            await createSilentStereoWav(padWav, tailPadSec);
            return { i, synth, tailPadSec, padWav };
          })
        );

        for (const { synth, tailPadSec, padWav } of batchResults) {
          if (synth.maya2Unavailable) skipMaya2ForJob = true;
          if (!lockedEdgeVoice && (synth.voiceName === 'hi-IN-MadhurNeural' || synth.voiceName === 'hi-IN-SwaraNeural')) {
            lockedEdgeVoice = synth.voiceName;
          }

          seenProviders.add(synth.providerUsed);
          voiceProviderUsed = synth.providerUsed;
          voiceName = synth.voiceName;
          if (synth.fallbackUsed) fallbackUsed = true;
          const synthWarnings = synth.warnings && synth.warnings.length > 0 ? synth.warnings : synth.warning ? [synth.warning] : [];
          for (const w of synthWarnings) {
            if (w && !warnings.includes(w)) warnings.push(w);
          }

          voiceSegments.push(synth.wavPath, padWav);
          sceneVoiceDurations.push(Math.max(1.5, synth.durationSec));
          sceneTailPads.push(tailPadSec);
          sceneWordBoundaries.push({
            boundaries: synth.wordBoundaries || [],
            leadingTrimSec: synth.leadingTrimSec || 0,
          });
        }

        const prog = computeRenderJobProgress('voice', endIdx, matchedScenes.length);
        await db.run(`UPDATE render_jobs SET progress = ? WHERE job_id = ?`, prog, jobId);
      }
      if (seenProviders.has('google_tts_fallback') && seenProviders.size > 1) {
        voiceProviderUsed = `${voiceProviderUsed}+google_tts_fallback`;
      } else if (seenProviders.has('silent_fallback')) {
        voiceProviderUsed = 'silent_fallback';
      }

      const voxConcatTxt = path.join(workDir, 'vox_concat.txt');
      fs.writeFileSync(
        voxConcatTxt,
        voiceSegments.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
        'utf-8'
      );
      await runFfmpeg(
        [
          '-y',
          '-v',
          'error',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          voxConcatTxt,
          '-c:a',
          'pcm_s16le',
          continuousVoiceWav,
        ],
        'voice_concat'
      );
      totalVoiceDur =
        (await probeAudioDurationSec(continuousVoiceWav)) ||
        sceneVoiceDurations.reduce((acc, d, idx) => acc + d + (sceneTailPads[idx] || 0), 0);
    }

    const xfadeSchedule = computeSceneXfadeSchedule({
      voiceDurationsSec: sceneVoiceDurations,
      tailPadsSec: sceneTailPads,
      xfadeDur,
      minClipDurSec: 2.2,
      fps,
    });

    // 2. Generate shared template atmospheric/texture/letterbox/scrim overlays for BOTH 1080p & 720p
    const theme = MB_MOOD_THEMES[params.blueprint.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
    const useEmbers = !isFastMode && template.useEmberParticles;
    const useTexture = template.textureMode !== 'none';
    const useLetterbox = template.frameMode === 'letterbox_239';
    const embersFarPath = path.join(workDir, 'embers_far.png');
    const embersNearPath = path.join(workDir, 'embers_near.png');
    const texturePath = path.join(workDir, 'texture.png');
    const letterboxPath = path.join(workDir, 'letterbox.png');
    const scrimPath = path.join(workDir, 'scrim.png');

    const sharedTasks: Promise<void>[] = [
      renderMbScrimOverlayPng(outW, outH).then((buf) => fs.writeFileSync(scrimPath, buf)),
    ];
    if (useTexture) {
      sharedTasks.push(
        renderMbTextureOverlayPng(outW, outH, template.textureMode, template.colorGrade.highlightColor, episodeSeed).then(
          (buf) => fs.writeFileSync(texturePath, buf)
        )
      );
    }
    if (useLetterbox) {
      sharedTasks.push(
        renderMbLetterboxOverlayPng(outW, outH).then((buf) => fs.writeFileSync(letterboxPath, buf))
      );
    }
    if (useEmbers) {
      sharedTasks.push(
        renderMbEmberTilePng(outW, outH, template.colorGrade.accentColor || theme.particleColor, 11, 'far').then((buf) =>
          fs.writeFileSync(embersFarPath, buf)
        ),
        renderMbEmberTilePng(outW, outH, template.colorGrade.highlightColor || theme.highlightColor, 29, 'near').then(
          (buf) => fs.writeFileSync(embersNearPath, buf)
        )
      );
    }
    await Promise.all(sharedTasks);

    // 3. Pre-resolve primary, secondary & full v2 multi-shot visual assets deterministically
    interface PreparedSceneShotVisual {
      slot: string;
      assetType: AssetAllocationAssetType;
      assetKey: string;
      filePath: string | null;
      cropPreset: MBCropPreset;
      reuseGroupId?: string;
      onScreenDelta?: string;
    }
    interface PreparedSceneAssets {
      primaryPath: string | null;
      primaryAssetKey: string;
      secondaryPath: string | null;
      secondaryCrop: MBCropPreset;
      secondaryAssetKey: string;
      resolvedShots: PreparedSceneShotVisual[];
    }
    const usedPrimaryPaths = new Set<string>();
    const usedShotPaths = new Set<string>();
    const resolvedKeyToFilePath = new Map<string, string>();
    let firstStoryHookShot: { assetKey: string; filePath: string } | null = null;
    const preparedSceneAssets: PreparedSceneAssets[] = [];
    let builtinAssetScenes = 0;
    let customAssetScenes = 0;

    const resolveNonBuiltinDiskAsset = async (
      token?: number | string | null
    ): Promise<Awaited<ReturnType<typeof resolveMbAssetDiskPath>>> => {
      if (token === null || token === undefined || token === '') return null;
      const res = await resolveMbAssetDiskPath(db, token);
      if (!res || res.record.assetKey.startsWith('fin_builtin_')) return null;
      return res;
    };

    for (let i = 0; i < matchedScenes.length; i++) {
      const scene = matchedScenes[i];
      const sched = xfadeSchedule.items[i];
      const dur = sched.clipDurSec;
      const spokenSpan = Math.max(0.8, sceneVoiceDurations[i] || dur);
      const sceneTheme = scene.moodTheme || params.blueprint.themeId;
      const sceneNumPadded = String(i + 1).padStart(2, '0');

      const sceneOwnAssets = allAssets
        .filter(
          (a) =>
            Boolean(params.scriptId) &&
            a.scriptId === params.scriptId &&
            a.sceneIndex === i + 1 &&
            !a.assetKey.startsWith('fin_builtin_') &&
            String(a.imageSlot || '').trim().toUpperCase() !== 'THUMB'
        )
        .sort(
          (a, b) =>
            String(a.imageSlot || 'Z').localeCompare(String(b.imageSlot || 'Z')) || a.id - b.id
        );

      const hasExplicitShots = Array.isArray(scene.shots) && scene.shots.length > 0;
      const resolvedShots: PreparedSceneShotVisual[] = [];

      if (hasExplicitShots) {
        const effectiveShots = getSceneEffectiveShots(scene);
        for (let sIdx = 0; sIdx < effectiveShots.length; sIdx++) {
          const sh = effectiveShots[sIdx];
          if (requiresAiImageGeneration(sh)) {
            const expectedKey = params.scriptId
              ? `fin_gen_s${params.scriptId}_sc${sceneNumPadded}_${sh.slot.toLowerCase()}`
              : '';
            const slotAssetCand = sceneOwnAssets.find(
              (a) => String(a.imageSlot || '').trim().toUpperCase() === sh.slot
            );
            const shotRes =
              (await resolveNonBuiltinDiskAsset(sh.imageAssetId)) ||
              (await resolveNonBuiltinDiskAsset(sh.imageAssetKey)) ||
              (expectedKey ? await resolveNonBuiltinDiskAsset(expectedKey) : null) ||
              (slotAssetCand ? await resolveNonBuiltinDiskAsset(slotAssetCand.id) : null) ||
              (sh.slot === 'A'
                ? (await resolveNonBuiltinDiskAsset(scene.imageAssetId)) ||
                  (await resolveNonBuiltinDiskAsset(scene.imageAssetKey))
                : sh.slot === 'B'
                  ? (await resolveNonBuiltinDiskAsset(scene.secondaryImageAssetId)) ||
                    (await resolveNonBuiltinDiskAsset(scene.secondaryImageAssetKey))
                  : null);

            if (shotRes) {
              resolvedKeyToFilePath.set(shotRes.record.assetKey, shotRes.filePath);
              if (!firstStoryHookShot) {
                firstStoryHookShot = { assetKey: shotRes.record.assetKey, filePath: shotRes.filePath };
              }
              const defaultCrop =
                sh.slot === 'A'
                  ? scene.cropPreset || 'full'
                  : sh.slot === 'B'
                    ? scene.secondaryCropPreset ||
                      DISTINCT_CROP_CYCLE.find((c) => c !== scene.cropPreset) ||
                      'closeup_top'
                    : DISTINCT_CROP_CYCLE[(i + sIdx) % DISTINCT_CROP_CYCLE.length];
              resolvedShots.push({
                slot: sh.slot,
                assetType: sh.assetType,
                assetKey: shotRes.record.assetKey,
                filePath: shotRes.filePath,
                cropPreset: defaultCrop,
                reuseGroupId: sh.reuseGroupId,
                onScreenDelta: sh.onScreenDelta,
              });
            }
          } else if (sh.assetType === 'signature_anchor') {
            const refRes = sh.assetRef ? await resolveNonBuiltinDiskAsset(sh.assetRef) : null;
            const refPath =
              refRes?.filePath ||
              (sh.assetRef ? resolvedKeyToFilePath.get(sh.assetRef) : undefined) ||
              firstStoryHookShot?.filePath ||
              null;
            if (refPath) {
              resolvedShots.push({
                slot: sh.slot,
                assetType: 'signature_anchor',
                assetKey:
                  refRes?.record.assetKey ||
                  sh.assetRef ||
                  firstStoryHookShot?.assetKey ||
                  `anchor_s${i + 1}`,
                filePath: refPath,
                cropPreset: scene.cropPreset || 'full',
                reuseGroupId: sh.reuseGroupId || sh.assetRef || firstStoryHookShot?.assetKey,
                onScreenDelta: sh.onScreenDelta,
              });
            }
          } else {
            // SVG-rendered beat (`ledger_canvas`, `data_card`, `comparison_card`)
            resolvedShots.push({
              slot: sh.slot,
              assetType: sh.assetType,
              assetKey: sh.reuseGroupId || `${sh.assetType}_s${i + 1}_${sh.slot.toLowerCase()}`,
              filePath: null,
              cropPreset: scene.cropPreset || 'full',
              reuseGroupId: sh.reuseGroupId,
              onScreenDelta: sh.onScreenDelta,
            });
          }
        }
      }

      let assetResolved =
        (await resolveNonBuiltinDiskAsset(scene.imageAssetId)) ||
        (await resolveNonBuiltinDiskAsset(scene.imageAssetKey));

      if (!assetResolved) {
        const firstAiShot = resolvedShots.find((s) => Boolean(s.filePath));
        if (firstAiShot?.assetKey) {
          assetResolved = await resolveNonBuiltinDiskAsset(firstAiShot.assetKey);
        }
      }
      if (!assetResolved) {
        assetResolved =
          (await resolveNonBuiltinDiskAsset(scene.secondaryImageAssetId)) ||
          (await resolveNonBuiltinDiskAsset(scene.secondaryImageAssetKey));
      }
      if (!assetResolved) {
        for (const ownCand of sceneOwnAssets) {
          const ownRes = await resolveNonBuiltinDiskAsset(ownCand.id);
          if (ownRes) {
            assetResolved = ownRes;
            break;
          }
        }
      }

      const firstShotWithPath = resolvedShots.find((s) => Boolean(s.filePath)) || null;
      const hasAnySvgCanvasShot = resolvedShots.some(
        (s) => s.filePath === null && SVG_RENDERED_ASSET_TYPES.has(s.assetType)
      );

      if (!assetResolved && !firstShotWithPath && !hasAnySvgCanvasShot) {
        throw new Error(
          `No custom/Flux visual image available on disk for scene ${i + 1}. Generate scene images first.`
        );
      }

      if (assetResolved) {
        const isPrimaryGenerated = Boolean(
          assetResolved.record.scriptId || assetResolved.record.assetKey.startsWith('fin_gen_')
        );
        if (!isPrimaryGenerated && usedPrimaryPaths.has(assetResolved.filePath)) {
          let picked = false;
          const freshCandidates = allAssets
            .filter((a) => a.assetKey !== scene.imageAssetKey && !secondaryAssetsUsed.has(a.assetKey))
            .sort(
              (a, b) =>
                Number(blockedBrollKeySet.has(a.assetKey)) - Number(blockedBrollKeySet.has(b.assetKey))
            );
          for (const cand of freshCandidates) {
            const candResolved = await resolveNonBuiltinDiskAsset(cand.id);
            if (candResolved && !usedPrimaryPaths.has(candResolved.filePath) && !usedShotPaths.has(candResolved.filePath)) {
              assetResolved = candResolved;
              secondaryAssetsUsed.add(cand.assetKey);
              picked = true;
              break;
            }
          }
          if (!picked) {
            for (const cand of allAssets) {
              if (cand.assetKey === scene.imageAssetKey) continue;
              const candResolved = await resolveNonBuiltinDiskAsset(cand.id);
              if (candResolved && !usedPrimaryPaths.has(candResolved.filePath)) {
                assetResolved = candResolved;
                picked = true;
                break;
              }
            }
          }
        }
      }

      const resolvedPrimaryPath = assetResolved?.filePath || firstShotWithPath?.filePath || null;
      const resolvedPrimaryKey =
        assetResolved?.record.assetKey ||
        firstShotWithPath?.assetKey ||
        resolvedShots[0]?.assetKey ||
        `scene_${i + 1}_a`;

      if (resolvedPrimaryPath) {
        usedPrimaryPaths.add(resolvedPrimaryPath);
        usedShotPaths.add(resolvedPrimaryPath);
        resolvedKeyToFilePath.set(resolvedPrimaryKey, resolvedPrimaryPath);
        if (!firstStoryHookShot) {
          firstStoryHookShot = { assetKey: resolvedPrimaryKey, filePath: resolvedPrimaryPath };
        }
      }
      if (assetResolved?.record.assetKey.startsWith('fin_builtin_')) builtinAssetScenes++;
      else customAssetScenes++;

      // Priority 1: Distinct PNG from v2 resolvedShots[] or Explicit Shot B (secondaryImageAssetId / Key)
      let secondaryAssetPath: string | null = null;
      let secondaryCrop: MBCropPreset =
        scene.secondaryCropPreset ||
        DISTINCT_CROP_CYCLE.find((c) => c !== scene.cropPreset) ||
        'closeup_top';
      let secondaryAssetKey = scene.secondaryImageAssetKey || `scene_${i + 1}_b`;

      const v2DistinctSecondaryShot = resolvedShots.find(
        (s) => s.filePath && s.filePath !== resolvedPrimaryPath
      );
      if (v2DistinctSecondaryShot?.filePath) {
        secondaryAssetPath = v2DistinctSecondaryShot.filePath;
        secondaryCrop = v2DistinctSecondaryShot.cropPreset;
        secondaryAssetKey = v2DistinctSecondaryShot.assetKey;
        usedShotPaths.add(secondaryAssetPath);
      } else {
        const isPrimaryCustom = Boolean(
          !assetResolved ||
            assetResolved.record.scriptId ||
            !assetResolved.record.assetKey.startsWith('fin_builtin_')
        );
        const explicitSecondary =
          (await resolveNonBuiltinDiskAsset(scene.secondaryImageAssetId)) ||
          (await resolveNonBuiltinDiskAsset(scene.secondaryImageAssetKey));
        const isExplicitSecondaryGenerated = Boolean(
          explicitSecondary &&
            (explicitSecondary.record.scriptId ||
              explicitSecondary.record.assetKey.startsWith('fin_gen_') ||
              !explicitSecondary.record.assetKey.startsWith('fin_builtin_'))
        );
        if (
          explicitSecondary &&
          explicitSecondary.filePath !== resolvedPrimaryPath &&
          (!isPrimaryCustom || isExplicitSecondaryGenerated) &&
          (isExplicitSecondaryGenerated || !usedShotPaths.has(explicitSecondary.filePath))
        ) {
          secondaryAssetPath = explicitSecondary.filePath;
          secondaryAssetKey = explicitSecondary.record.assetKey;
          usedShotPaths.add(explicitSecondary.filePath);
        } else if (resolvedPrimaryPath) {
          // Priority 2: Auto sub-beat visual split from vault using ONLY unused distinct assets
          const shouldSplitVisual = spokenSpan > 6.0 && dur >= 6.8;
          if (shouldSplitVisual) {
            const spokenLineForScene = pickSceneNarration(scene, i);
            const sceneCombinedText = `${spokenLineForScene} ${scene.onScreenCaption || ''}`.trim();
            const primaryHero = (scene.characters || [])
              .map((c) => normalizeCharacterId(c) || c.trim().toLowerCase())
              .find(Boolean);
            const subPool = allAssets.filter((a) => {
              if (a.assetKey === resolvedPrimaryKey) return false;
              if (secondaryAssetsUsed.has(a.assetKey)) return false;
              if (isPrimaryCustom && a.assetKey.startsWith('fin_builtin_')) return false;
              if (assetResolved?.record.scriptId && a.scriptId && a.scriptId !== assetResolved.record.scriptId) {
                return false;
              }
              if (!isAssetSemanticallyAllowedForScene(a, primaryHero ? [primaryHero] : [], sceneCombinedText, blueprint.epic)) {
                return false;
              }
              if (!primaryHero) return true;
              const assetChars = a.characters.map((c) => normalizeCharacterId(c) || c.trim().toLowerCase());
              return assetChars.includes(primaryHero);
            });
            const altMatch =
              subPool.length > 0
                ? matchAssetForScene(
                    {
                      characters: primaryHero ? [primaryHero] : [],
                      epic: blueprint.epic,
                      moodTheme: sceneTheme,
                      shotType: scene.shotType,
                      sceneIndex: i + 1,
                      previousAssetKey: resolvedPrimaryKey,
                      previousCropPreset: scene.cropPreset,
                      usedAssetKeys: secondaryAssetsUsed,
                      textContext: sceneCombinedText,
                    },
                    subPool
                  )
                : null;
            if (altMatch && !altMatch.isFallback && altMatch.score >= 0) {
              const altResolved = await resolveNonBuiltinDiskAsset(altMatch.asset.id);
              if (
                altResolved &&
                altResolved.filePath !== resolvedPrimaryPath &&
                !usedShotPaths.has(altResolved.filePath)
              ) {
                secondaryAssetPath = altResolved.filePath;
                secondaryAssetKey = altResolved.record.assetKey;
                secondaryCrop = altMatch.cropPreset;
                secondaryAssetsUsed.add(altMatch.asset.assetKey);
                usedShotPaths.add(altResolved.filePath);
              }
            }
          }
        }
      }

      for (const sh of resolvedShots) {
        if (sh.filePath) {
          usedShotPaths.add(sh.filePath);
          resolvedKeyToFilePath.set(sh.assetKey, sh.filePath);
        }
      }

      preparedSceneAssets.push({
        primaryPath: resolvedPrimaryPath,
        primaryAssetKey: resolvedPrimaryKey,
        secondaryPath: dur >= 3.6 ? secondaryAssetPath : null,
        secondaryCrop,
        secondaryAssetKey,
        resolvedShots,
      });
      sceneStarts.push({
        startSec: sched.voiceStartGlobalSec,
        durationSec: sched.clipDurSec,
        role: scene.role,
        hookShift: scene.hookShift,
        audioCues: scene.audioCues,
      });
    }

    // Track visual chapter modes (hook / story / breakdown) and plan mid-video pattern-interrupt reset
    const sceneChapterModes: VisualChapterMode[] = matchedScenes.map((s, idx) => {
      const sched = xfadeSchedule.items[idx];
      const textCombined = `${pickSceneNarration(s, idx)} ${pickSceneCaption(s, idx)}`;
      const hasNumbers = /(?:₹|rs\.?|%|लाख|करोड़|हज़ार|\b\d{2,}\b)/i.test(textCombined);
      const hasComp = /(?:vs\.?|बनाम|तुलना|comparison)/i.test(textCombined);
      return resolveVisualChapterMode({
        sceneIndex: idx,
        sceneStartGlobalSec: sched.voiceStartGlobalSec,
        sceneRole: s.role,
        tags: sceneBeatTagsList[idx],
        hasNumbers,
        hasComparison: hasComp,
      });
    });
    const patternInterruptPlan: PatternInterruptPlan | null = planMidVideoPatternInterrupt({
      scenes: matchedScenes.map((s, idx) => ({
        sceneIndex: idx,
        startGlobalSec: xfadeSchedule.items[idx].voiceStartGlobalSec,
        durationSec: xfadeSchedule.items[idx].clipDurSec,
        role: s.role,
        caption: pickSceneCaption(s, idx) || pickSceneNarration(s, idx),
        tags: sceneBeatTagsList[idx],
      })),
      totalDurationSec: xfadeSchedule.totalVisualDurSec,
    });
    const patternInterruptCardPath = path.join(workDir, 'pattern_interrupt_card.png');
    if (patternInterruptPlan) {
      const piBuf = await renderMbPatternInterruptCardPng({
        headline: patternInterruptPlan.headline,
        tag: patternInterruptPlan.tag,
        brandTheme: activeBrandTheme,
        width: outW,
        height: outH,
      });
      fs.writeFileSync(patternInterruptCardPath, piBuf);
    }

    const episodeTimelineBeats: TimelineBeatInput[][] = matchedScenes.map(() => []);
    const episodeAllocationUsage = new Map<string, { count: number; lastEndSec: number; lastActId: string }>();

    const renderSceneClip = async (i: number): Promise<string> => {
      const scene = matchedScenes[i];
      const sched = xfadeSchedule.items[i];
      const prep = preparedSceneAssets[i];
      const spokenLineForScene = pickSceneNarration(scene, i);
      const shortCaption = pickSceneCaption(scene, i);

      const displayCaption = spokenLineForScene || shortCaption;
      const captionDiffers = hasDistinctSpokenVsCaption(spokenLineForScene, shortCaption);
      const useExpandedBeats = captionDiffers || displayCaption.split(/\s+/).filter(Boolean).length > 5;
      const baseHighlights =
        i === 0 && activeHook?.highlightWords?.length
          ? activeHook.highlightWords
          : scene.captionHighlightWords || [];
      const highlightWords = sanitizeHighlightWords([
        ...baseHighlights,
        ...(scene.audioCues?.emphasisWords || []),
      ]);
      // Keep Hindi videos strictly Devanagari (no leaked English sub-captions underneath).
      const bilingualSubLine: string | undefined = captionTrack === 'hi_only' ? undefined : undefined;

      const dur = sched.clipDurSec;
      const isFirstScene = i === 0;
      const isLastScene = i === matchedScenes.length - 1;
      const spokenSpan = Math.max(0.8, sceneVoiceDurations[i] || dur);
      const sceneTheme = scene.moodTheme || blueprint.themeId;
      const isHook = isFirstScene || scene.role === 'hook';
      const isHeroAccent = isHook || scene.role === 'reveal' || scene.role === 'twist';

      const sceneFrames = Math.max(fps * 2, Math.round(dur * fps));
      const loopTail = buildStaticLoopFilter(sceneFrames, fps);
      const textStart = sched.textStartSec;
      const textEnd = sched.textEndSec;
      // On the final scene, exit overlays and captions at least 0.42s before textEnd so they clear cleanly
      // before the 0.35s crossfade into the Outro / CTA End Card (prevents subtitle-over-disclaimer overlap).
      const sceneTailCutoff = isLastScene
        ? Math.max(textStart + 0.4, Math.min(textEnd, textEnd - 0.42))
        : textEnd;
      const beatCursorStart = textStart;
      const rawCapWindowEnd = Math.max(beatCursorStart + 0.5, textStart + spokenSpan + 0.25);
      const capWindowEnd = Math.min(
        sceneTailCutoff,
        sceneTailCutoff - rawCapWindowEnd <= 0.85 ? sceneTailCutoff : rawCapWindowEnd
      );
      const wbMeta = sceneWordBoundaries[i];

      const useSplitVisual = Boolean(prep.secondaryPath);
      const secondaryAssetPath = prep.secondaryPath;
      const secondaryCrop = prep.secondaryCrop;

      // Dynamic Pacing (2.8–5.0s non-metronomic rule): align cuts near punctuation/word-boundary pauses when available
      const anchorSecHints: number[] = [];
      if (wbMeta?.boundaries && wbMeta.boundaries.length > 2) {
        const trimLead = wbMeta.leadingTrimSec || 0;
        for (let bi = 1; bi < wbMeta.boundaries.length; bi++) {
          const prev = wbMeta.boundaries[bi - 1];
          const cur = wbMeta.boundaries[bi];
          const prevEndsClause = /[।,?!:;—–-]/.test(prev.text || '');
          const gap = cur.offsetSec - (prev.offsetSec + prev.durationSec);
          if (prevEndsClause || gap >= 0.14) {
            const localT = Math.max(0.5, textStart + cur.offsetSec - trimLead);
            if (localT > 1.8 && localT < dur - 1.5) anchorSecHints.push(localT);
          }
        }
      }
      const sceneTags = sceneBeatTagsList[i] || [];
      const primaryTagOverride = sceneTags[0] ? resolveBeatTagMotionOverride(sceneTags[0]) : null;
      const chapterMode: VisualChapterMode = sceneChapterModes[i] || 'story';
      const chapterBeatRange = getChapterModeBeatRange(chapterMode, activeMotionProfile);
      const openingFirstBeatKind: DynamicVisualLayerKind =
        i === 0
          ? (() => {
              switch (openingPick.openingType) {
                case 'shock_stat_punch':
                case 'metric_counter_open':
                case 'contrast_ledger_open':
                  return 'icon_chart_beat';
                case 'zoom_reveal_hook':
                case 'split_tension_hook':
                case 'archival_flash_cut':
                  return 'broll_zoom';
                case 'headline_dossier':
                case 'question_spotlight':
                case 'newsroom_alert_open':
                case 'whisper_thesis_open':
                  return 'bold_text_card';
                case 'timeline_stamp':
                case 'cold_open_broll':
                default:
                  return 'broll_primary';
              }
            })()
          : 'broll_primary';
      const openingBeatMaxSec =
        i === 0 && (openingPick.openingType === 'archival_flash_cut' || openingPick.openingType === 'newsroom_alert_open' || openingPick.openingType === 'shock_stat_punch')
          ? Math.max(2.0, Math.min(chapterBeatRange.maxSec, 3.4))
          : i === 0 && (openingPick.openingType === 'whisper_thesis_open' || openingPick.openingType === 'timeline_stamp')
            ? Math.min(5.2, chapterBeatRange.maxSec + 0.5)
            : chapterBeatRange.maxSec;
      const dynamicBeats = computeDynamicVisualBeats({
        totalFrames: sceneFrames,
        fps,
        maxHoldSec: openingBeatMaxSec,
        minBeatSec: chapterBeatRange.minSec,
        hasSecondaryAsset: useSplitVisual,
        preferTextCard: !isFastMode,
        seed: episodeSeed + i * 17,
        anchorSecHints,
        openingFirstBeatKind,
        profileBeatRange: {
          minSec: activeMotionProfile.beatMinSec,
          maxSec: activeMotionProfile.beatMaxSec,
        },
        chapterMode,
        desiredShotCount: prep.resolvedShots.length >= 2 ? prep.resolvedShots.length : undefined,
      });
      dynamicPacingBeatsCount += dynamicBeats.length;
      const useMultiBeatBroll = dynamicBeats.length >= 2;
      const zoomAltCrop: MBCropPreset =
        scene.cropPreset === 'detail_zoom'
          ? 'closeup_center'
          : scene.cropPreset === 'closeup_center'
            ? 'detail_zoom'
            : 'detail_zoom';

      const artPath = path.join(workDir, `art_${i}.png`);
      const artBPath = path.join(workDir, `art_${i}_b.png`);
      const artZoomPath = path.join(workDir, `art_${i}_z.png`);
      const chromePath = path.join(workDir, `chrome_${i}.png`);
      const ltPath = path.join(workDir, `lt_${i}.png`);
      const dgPath = path.join(workDir, `dg_${i}.png`);
      const chapPath = path.join(workDir, `chap_${i}.png`);
      const hasLowerThird = Boolean(scene.overlays?.lowerThirds?.title);
      const hasDataGraphic = Boolean(scene.overlays?.dataGraphic?.dataPoints?.length);
      const hasChapterCard = template.showChapterIntroCard && i > 0 && dur >= 9.0;

      // Script Data & Motion Graphics Detection (Rupee pop-ins + split comparisons)
      const overlayFloorSec = textStart + (hasChapterCard ? 1.60 : 0.12);
      const rawNumberEvents = extractMoneyAndNumberEvents({
        text: spokenLineForScene,
        spokenStartSec: textStart,
        spokenEndSec: Math.max(textStart + 0.8, capWindowEnd),
        wordBoundaries: wbMeta?.boundaries,
        leadingTrimSec: wbMeta?.leadingTrimSec,
        maxEventsPerScene: 4,
        isHindi: !isHinglish,
      });
      // P0 #1: precompute scene-level currency polarity map so inline captions match pop-in badges 1:1
      const currencyPolarityMap = buildCurrencyPolarityMap(rawNumberEvents);
      const localPolarityPairs: CaptionBadgePolarityPair[] = rawNumberEvents.map((ev) => ({
        sceneIndex: i,
        token: ev.displayValue,
        badgeSentiment: ev.sentiment,
        captionSentiment:
          lookupCurrencyPolarity(ev.displayValue, currencyPolarityMap) ??
          classifyFinancialSentiment(spokenLineForScene, ev.displayValue),
      }));
      sceneCaptionPolarityPairs[i] = localPolarityPairs;
      const splitComparison =
        !hasDataGraphic && dur >= 3.2 && sceneTailCutoff - overlayFloorSec >= 2.2
          ? detectSplitComparisonCard({
              scene,
              text: spokenLineForScene,
              startSec: Math.max(overlayFloorSec, textStart + 0.35),
              endSec: Math.max(overlayFloorSec + 1.5, sceneTailCutoff),
              numberEvents: rawNumberEvents,
              isHindi: !isHinglish,
            })
          : null;
      const cmpStartSec = splitComparison
        ? Math.max(overlayFloorSec, Math.min(sceneTailCutoff - 1.8, splitComparison.startSec))
        : 0;
      const cmpEndSec = splitComparison
        ? Math.min(sceneTailCutoff, cmpStartSec + splitComparison.durationSec)
        : 0;

      const visibleNumberEvents = rawNumberEvents.filter((ev) => {
        const s = Math.max(overlayFloorSec, ev.triggerSec);
        if (s >= sceneTailCutoff - 0.55) return false;
        if (splitComparison && s + ev.durationSec > cmpStartSec && s < cmpEndSec) {
          return false;
        }
        return true;
      });
      numberPopOverlaysCount += visibleNumberEvents.length;
      if (splitComparison) splitComparisonCardsCount++;

      // Emit subtle timeline SFX synced to analytical comparison cards & profit/loss numbers
      // (No whoosh on every intra-scene B-roll image cut — prevents repetitive audio fatigue.)
      const localSfx: VisualSyncedSfxEvent[] = [];
      const toGlobalSec = (tLocal: number) =>
        Math.max(0, sched.voiceStartGlobalSec + (tLocal - textStart));
      if (splitComparison) {
        localSfx.push({
          type: 'paper_rustle',
          timeSec: Number(toGlobalSec(cmpStartSec).toFixed(3)),
          gainDb: -24,
        });
        if (splitComparison.right.sentiment === 'profit' || splitComparison.left.sentiment === 'profit') {
          localSfx.push({
            type: 'profit_chime',
            timeSec: Number(toGlobalSec(cmpStartSec + 0.14).toFixed(3)),
            gainDb: -15,
          });
        } else if (splitComparison.left.sentiment === 'loss' || splitComparison.right.sentiment === 'loss') {
          localSfx.push({
            type: 'loss_thud',
            timeSec: Number(toGlobalSec(cmpStartSec + 0.14).toFixed(3)),
            gainDb: -14,
          });
        }
      }
      for (const ev of rawNumberEvents) {
        const s = Math.max(overlayFloorSec, ev.triggerSec);
        if (s >= sceneTailCutoff - 0.4) continue;
        localSfx.push({
          type: 'number_pop',
          timeSec: Number(toGlobalSec(s).toFixed(3)),
          gainDb: -13,
        });
        if (ev.sentiment === 'profit') {
          localSfx.push({
            type: 'profit_chime',
            timeSec: Number(toGlobalSec(s + 0.06).toFixed(3)),
            gainDb: -15,
          });
        } else if (ev.sentiment === 'loss') {
          localSfx.push({
            type: 'loss_thud',
            timeSec: Number(toGlobalSec(s + 0.06).toFixed(3)),
            gainDb: -14,
          });
        }
      }

      const dynamicMaxBeats = Math.max(useExpandedBeats ? 14 : 6, Math.min(64, Math.ceil(spokenSpan / 2.2) + 2));
      const captionBeats = splitCaptionIntoBeats(displayCaption, isLandscape ? 7 : 5, dynamicMaxBeats);
      const effectiveBeats = captionBeats.length > 0 ? captionBeats : [displayCaption || ' '];
      const realFacts = Array.isArray(blueprint.realFacts) ? blueprint.realFacts : [];
      const candidateFact =
        isLandscape && realFacts.length > 0 && i >= 1 && i <= realFacts.length && scene.role !== 'cta'
          ? realFacts[(i - 1) % realFacts.length]
          : undefined;
      const factHasHindiOrHinglish = (s: string) =>
        /[\u0900-\u097F]/.test(s) ||
        /\b(?:ka|ki|ke|ko|mein|me|par|se|hai|hain|nahi|nahin|aur|bhi|rupaye|karz|byaaj|munafa|nuksan|bachat|kharch|saal|mahine|din|log|aap|yeh|woh)\b/i.test(
          s
        );
      const factCallout =
        !hasLowerThird && candidateFact && factHasHindiOrHinglish(candidateFact)
          ? candidateFact
          : undefined;

      const framedWindow = getMbFramedPhotoWindow(template.frameMode, outW, outH);
      const useLockedWindowMotion = Boolean(framedWindow) && !isFastMode;
      const winAPath = path.join(workDir, `win_${i}_a.png`);
      const winBPath = path.join(workDir, `win_${i}_b.png`);
      const winZoomPath = path.join(workDir, `win_${i}_z.png`);
      const oversampleVal = isFastMode ? 1.0 : isLandscape ? 1.12 : 1.18;
      const bgOversample = useLockedWindowMotion ? 1.0 : oversampleVal;

      // Extract concise per-scene takeaway & headline stat for editorial split cards
      const sceneStatMatch = (spokenLineForScene || shortCaption || '').match(
        /(₹[\d,]+(?:\s*(?:करोड़|लाख|हज़ार))?|[\d]+(?:\.[\d]+)?%|\b(?:18|19|20)\d{2}\b|\$[\d,]+(?:\s*(?:B|M|billion|million))?)/iu
      );
      const rawLtSub = scene.overlays?.lowerThirds?.subtitle?.trim() || '';
      const usableLtSub =
        rawLtSub && !/^(?:source|स्रोत)\s*:/i.test(rawLtSub) && !/\b(?:archive|report|filing)\b/i.test(rawLtSub)
          ? rawLtSub
          : '';
      const sceneHighlightStat =
        usableLtSub ||
        (sceneStatMatch ? sceneStatMatch[1].trim() : undefined);
      const sceneTakeawayRaw =
        factCallout ||
        (scene.onScreenCaption && scene.onScreenCaption.trim().length > 10 ? scene.onScreenCaption.trim() : '') ||
        spokenLineForScene.split(/[।!?]/)[0]?.trim() ||
        '';
      const sceneTakeaway = truncateOnWordBoundary(sceneTakeawayRaw, 125) || undefined;

      // Select bold text cards / icon callout beats synced to 3–5s pacing switches
      const layerCards: Array<{
        kind: 'bold_text_card' | 'icon_chart_beat';
        startSec: number;
        endSec: number;
        headline: string;
        statLabel?: string;
        sentiment: 'profit' | 'loss' | 'neutral';
        icon: ReturnType<typeof pickBeatVisualIcon>;
      }> = [];
      if (useMultiBeatBroll) {
        for (const db of dynamicBeats) {
          if (db.beatIndex === 0) continue;
          if (db.layerKind !== 'bold_text_card' && db.layerKind !== 'icon_chart_beat') continue;
          const bStart = Math.max(overlayFloorSec, db.startFrame / fps);
          const bEnd = Math.min(sceneTailCutoff - 0.15, db.endFrame / fps);
          if (bEnd - bStart < 1.6) continue;
          if (splitComparison && bStart < cmpEndSec && bEnd > cmpStartSec) continue;
          const overlappingNum = visibleNumberEvents.find(
            (ev) => bStart < ev.triggerSec + ev.durationSec && bEnd > ev.triggerSec
          );
          // P0 #3: skip BOTH bold_text_card AND icon_chart_beat when a numeric pop-in badge is active
          // so left icon callout never collides with or duplicates a simultaneous numeric badge.
          if (overlappingNum) continue;
          const headline = extractBoldBeatHeadline(
            spokenLineForScene,
            shortCaption,
            db.beatIndex,
            dynamicBeats.length
          );
          const statLabel = sceneHighlightStat;
          const sent = classifyFinancialSentiment(headline, statLabel || '');
          const icon = pickBeatVisualIcon(headline, sent, scene.role, db.beatIndex);
          layerCards.push({
            kind: db.layerKind,
            startSec: Number(bStart.toFixed(3)),
            endSec: Number(bEnd.toFixed(3)),
            headline,
            statLabel,
            sentiment: sent,
            icon,
          });
        }
      }
      sceneSfxEvents[i] = localSfx;

      // Track non-caption overlay bounding boxes for P2 automated collision auditing
      const localBoxes: OverlayBoundingBox[] = [];
      if (splitComparison && cmpEndSec - cmpStartSec >= 0.8) {
        localBoxes.push({
          id: `s${i}_cmp`,
          kind: 'split_comparison',
          startSec: toGlobalSec(cmpStartSec),
          endSec: toGlobalSec(cmpEndSec),
          x: Math.round(outW * 0.08),
          y: Math.round(outH * 0.18),
          w: Math.round(outW * 0.84),
          h: Math.round(outH * 0.44),
        });
      }
      const isSplitFrame =
        isLandscape &&
        (template.frameMode === 'split_frame_left' || template.frameMode === 'split_frame_right');
      const resolveNumPopCorner = (ni: number): 'top_left' | 'top_right' => {
        if (template.frameMode === 'split_frame_left' && isLandscape) return 'top_left';
        if (template.frameMode === 'split_frame_right' && isLandscape) return 'top_right';
        return hasDataGraphic && template.dataGraphicPosition === 'top_right'
          ? 'top_left'
          : ni % 2 === 0
            ? 'top_right'
            : 'top_left';
      };
      visibleNumberEvents.forEach((ev, ni) => {
        const pos = resolveNumPopCorner(ni);
        const cardW = Math.round(outW * (isLandscape ? 0.25 : 0.62));
        const cardH = Math.round(outH * (isLandscape ? 0.17 : 0.13));
        const marginX = Math.round(outW * 0.042);
        const cardX = pos === 'top_left' ? marginX : outW - marginX - cardW;
        const cardY = Math.round(outH * (isLandscape ? 0.165 : 0.155));
        const s = Math.max(overlayFloorSec, ev.triggerSec);
        const e = Math.min(sceneTailCutoff - 0.1, s + ev.durationSec);
        if (e > s + 0.1) {
          localBoxes.push({
            id: `s${i}_num_${ni}`,
            kind: 'number_pop',
            startSec: toGlobalSec(s),
            endSec: toGlobalSec(e),
            x: cardX,
            y: cardY,
            w: cardW,
            h: cardH,
          });
        }
      });
      if (isSplitFrame) {
        const colW = Math.round(outW * 0.312);
        const colH = Math.round(outH * 0.585);
        const colY = Math.round(outH * 0.180);
        const padXSplit = Math.round(outW * 0.042);
        const colX = template.frameMode === 'split_frame_left' ? outW - padXSplit - colW : padXSplit;
        localBoxes.push({
          id: `s${i}_split_col`,
          kind: 'data_graphic',
          startSec: toGlobalSec(textStart + 0.05),
          endSec: toGlobalSec(Math.max(textStart + 0.2, textEnd - 0.05)),
          x: colX,
          y: colY,
          w: colW,
          h: colH,
        });
      }
      layerCards.forEach((lc, li) => {
        if (lc.kind === 'bold_text_card') {
          const splitWin = isSplitFrame ? getMbFramedPhotoWindow(template.frameMode, outW, outH) : null;
          const boxW = splitWin
            ? Math.round(splitWin.w * 0.90)
            : Math.round(outW * (isLandscape ? 0.64 : 0.86));
          const boxH = Math.round(outH * 0.28);
          localBoxes.push({
            id: `s${i}_lcard_${li}`,
            kind: lc.kind,
            startSec: toGlobalSec(lc.startSec),
            endSec: toGlobalSec(lc.endSec),
            x: splitWin ? Math.round(splitWin.x + (splitWin.w - boxW) / 2) : Math.round((outW - boxW) / 2),
            y: splitWin ? Math.round(splitWin.y + (splitWin.h - boxH) / 2) : Math.round(outH * (isLandscape ? 0.24 : 0.25)),
            w: boxW,
            h: boxH,
          });
        } else {
          const cardW = Math.round(outW * (isLandscape ? 0.36 : 0.82));
          const cardH = Math.round(outH * (isLandscape ? 0.175 : 0.155));
          const splitWin = isSplitFrame ? getMbFramedPhotoWindow(template.frameMode, outW, outH) : null;
          localBoxes.push({
            id: `s${i}_lcard_${li}`,
            kind: lc.kind,
            startSec: toGlobalSec(lc.startSec),
            endSec: toGlobalSec(lc.endSec),
            x: splitWin ? splitWin.x + 12 : isLandscape ? Math.round(outW * 0.042) : Math.round((outW - cardW) / 2),
            y: Math.round(outH * (isLandscape ? 0.185 : 0.165)),
            w: cardW,
            h: cardH,
          });
        }
      });
      sceneOverlayBoxes[i] = localBoxes;

      // Use dark ledger grid only on explicit side-by-side split-comparison scenes so Breakdown
      // scenes with charts/numbers keep crisp moving B-roll cuts (preventing >15s static-frame holds).
      const useBreakdownBackdrop =
        chapterMode === 'breakdown' && Boolean(splitComparison);
      const breakdownLabel = scene.label || (isHinglish ? 'LEDGER BREAKDOWN' : 'गणित विश्लेषण');
      const useExplicitMultiShotMode =
        prep.resolvedShots.length >= 2 ||
        prep.primaryPath === null ||
        prep.resolvedShots.some((s) => s.filePath === null);

      const multiSlotPlan = useExplicitMultiShotMode
        ? prep.resolvedShots.length > 0
          ? prep.resolvedShots
          : [
              {
                slot: 'A',
                assetType: 'ledger_canvas' as AssetAllocationAssetType,
                assetKey: prep.primaryAssetKey,
                filePath: prep.primaryPath,
                cropPreset: scene.cropPreset || ('full' as MBCropPreset),
                onScreenDelta: breakdownLabel,
              },
            ]
        : [];
      const multiSlotArtPaths: string[] = multiSlotPlan.map((_, sIdx) =>
        path.join(workDir, `art_${i}_slot_${sIdx}.png`)
      );
      const multiSlotWinPaths: string[] = multiSlotPlan.map((_, sIdx) =>
        path.join(workDir, `win_${i}_slot_${sIdx}.png`)
      );
      const multiSlotArtPromiseIndices: number[] = [];
      const multiSlotWinPromiseIndices: number[] = [];

      const renderPromises: Promise<Buffer>[] = [
        renderMbChromeOverlayPng({
          sceneIndex: i,
          role: scene.role,
          epic: params.blueprint.epic,
          pillar: params.blueprint.pillar,
          themeId: sceneTheme,
          sceneCount: matchedScenes.length,
          language: params.blueprint.language || 'hi',
          sourceType: params.blueprint.sourceType,
          sourceRef: params.blueprint.sourceRef,
          yearTag: params.blueprint.yearTag,
          sceneLabel: scene.label,
          factCallout,
          sceneTakeaway,
          sceneHighlightStat,
          overlays: scene.overlays,
          width: outW,
          height: outH,
          brandWordmark: params.brandWordmark,
          brandHandle: params.brandHandle,
          includeScrims: false,
          includeProgressBar: false,
          excludeLowerThird: hasLowerThird,
          excludeDataGraphic: hasDataGraphic,
          hudVariant,
          template,
          episodeSeed,
        }),
      ];
      let artAPromiseIdx = -1;
      if (!useExplicitMultiShotMode) {
        artAPromiseIdx = renderPromises.length;
        renderPromises.push(
          useBreakdownBackdrop || !prep.primaryPath
            ? renderMbBreakdownBackdropPng({
                brandTheme: activeBrandTheme,
                width: outW,
                height: outH,
                label: breakdownLabel,
              })
            : renderMbArtBackdropPng({
                assetPath: prep.primaryPath,
                cropPreset: scene.cropPreset,
                moodTheme: sceneTheme,
                width: outW,
                height: outH,
                oversample: bgOversample,
                vignetteOpacity: epVignetteOpacity,
                contrastSlope: epContrastSlope,
                template,
                includeLetterboxBars: false,
              })
        );
      }
      let artBPromiseIdx = -1;
      let artZoomPromiseIdx = -1;
      let winAPromiseIdx = -1;
      let winBPromiseIdx = -1;
      let winZoomPromiseIdx = -1;

      if (useExplicitMultiShotMode) {
        for (let sIdx = 0; sIdx < multiSlotPlan.length; sIdx++) {
          const sl = multiSlotPlan[sIdx];
          const slCanvas = sl.filePath === null || (useBreakdownBackdrop && SVG_RENDERED_ASSET_TYPES.has(sl.assetType));
          multiSlotArtPromiseIndices.push(renderPromises.length);
          renderPromises.push(
            slCanvas || !sl.filePath
              ? renderMbBreakdownBackdropPng({
                  brandTheme: activeBrandTheme,
                  width: outW,
                  height: outH,
                  label: sl.onScreenDelta || breakdownLabel,
                  subLabel: scene.label || breakdownLabel,
                  assetType: sl.assetType,
                })
              : renderMbArtBackdropPng({
                  assetPath: sl.filePath,
                  cropPreset: sl.cropPreset,
                  moodTheme: sceneTheme,
                  width: outW,
                  height: outH,
                  oversample: bgOversample,
                  vignetteOpacity: epVignetteOpacity,
                  contrastSlope: epContrastSlope,
                  template,
                  includeLetterboxBars: false,
                })
          );
          if (useLockedWindowMotion && framedWindow) {
            multiSlotWinPromiseIndices.push(renderPromises.length);
            renderPromises.push(
              slCanvas || !sl.filePath
                ? renderMbBreakdownBackdropPng({
                    brandTheme: activeBrandTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    label: sl.onScreenDelta || breakdownLabel,
                    subLabel: scene.label || breakdownLabel,
                    assetType: sl.assetType,
                  })
                : renderMbArtBackdropPng({
                    assetPath: sl.filePath,
                    cropPreset: sl.cropPreset,
                    moodTheme: sceneTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    oversample: oversampleVal,
                    vignetteOpacity: epVignetteOpacity,
                    contrastSlope: epContrastSlope,
                    template,
                    photoOnly: true,
                  })
            );
          }
        }
        // If only 1 explicit slot and multi-beat is active, prepare zoom alt
        if (multiSlotPlan.length === 1 && useMultiBeatBroll) {
          artZoomPromiseIdx = renderPromises.length;
          const singleSlot = multiSlotPlan[0];
          renderPromises.push(
            !singleSlot.filePath
              ? renderMbBreakdownBackdropPng({
                  brandTheme: activeBrandTheme,
                  width: outW,
                  height: outH,
                  label: singleSlot.onScreenDelta || breakdownLabel,
                  subLabel: scene.label || breakdownLabel,
                  assetType: singleSlot.assetType,
                })
              : renderMbArtBackdropPng({
                  assetPath: singleSlot.filePath,
                  cropPreset: zoomAltCrop,
                  moodTheme: sceneTheme,
                  width: outW,
                  height: outH,
                  oversample: bgOversample,
                  vignetteOpacity: epVignetteOpacity,
                  contrastSlope: epContrastSlope,
                  template,
                  includeLetterboxBars: false,
                })
          );
          if (useLockedWindowMotion && framedWindow) {
            winZoomPromiseIdx = renderPromises.length;
            renderPromises.push(
              !singleSlot.filePath
                ? renderMbBreakdownBackdropPng({
                    brandTheme: activeBrandTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    label: singleSlot.onScreenDelta || breakdownLabel,
                    subLabel: scene.label || breakdownLabel,
                    assetType: singleSlot.assetType,
                  })
                : renderMbArtBackdropPng({
                    assetPath: singleSlot.filePath,
                    cropPreset: zoomAltCrop,
                    moodTheme: sceneTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    oversample: oversampleVal,
                    vignetteOpacity: epVignetteOpacity,
                    contrastSlope: epContrastSlope,
                    template,
                    photoOnly: true,
                  })
            );
          }
        }
      } else {
        if (useSplitVisual && secondaryAssetPath) {
          artBPromiseIdx = renderPromises.length;
          renderPromises.push(
            useBreakdownBackdrop
              ? renderMbBreakdownBackdropPng({
                  brandTheme: activeBrandTheme,
                  width: outW,
                  height: outH,
                  label: breakdownLabel,
                })
              : renderMbArtBackdropPng({
                  assetPath: secondaryAssetPath,
                  cropPreset: secondaryCrop,
                  moodTheme: sceneTheme,
                  width: outW,
                  height: outH,
                  oversample: bgOversample,
                  vignetteOpacity: epVignetteOpacity,
                  contrastSlope: epContrastSlope,
                  template,
                  includeLetterboxBars: false,
                })
          );
        }
        if (!useSplitVisual && useMultiBeatBroll && prep.primaryPath) {
          artZoomPromiseIdx = renderPromises.length;
          renderPromises.push(
            useBreakdownBackdrop
              ? renderMbBreakdownBackdropPng({
                  brandTheme: activeBrandTheme,
                  width: outW,
                  height: outH,
                  label: breakdownLabel,
                })
              : renderMbArtBackdropPng({
                  assetPath: prep.primaryPath,
                  cropPreset: zoomAltCrop,
                  moodTheme: sceneTheme,
                  width: outW,
                  height: outH,
                  oversample: bgOversample,
                  vignetteOpacity: epVignetteOpacity,
                  contrastSlope: epContrastSlope,
                  template,
                  includeLetterboxBars: false,
                })
          );
        }
        if (useLockedWindowMotion && framedWindow && prep.primaryPath) {
          winAPromiseIdx = renderPromises.length;
          renderPromises.push(
            useBreakdownBackdrop
              ? renderMbBreakdownBackdropPng({
                  brandTheme: activeBrandTheme,
                  width: framedWindow.w,
                  height: framedWindow.h,
                  label: breakdownLabel,
                })
              : renderMbArtBackdropPng({
                  assetPath: prep.primaryPath,
                  cropPreset: scene.cropPreset,
                  moodTheme: sceneTheme,
                  width: framedWindow.w,
                  height: framedWindow.h,
                  oversample: oversampleVal,
                  vignetteOpacity: epVignetteOpacity,
                  contrastSlope: epContrastSlope,
                  template,
                  photoOnly: true,
                })
          );
          if (useSplitVisual && secondaryAssetPath) {
            winBPromiseIdx = renderPromises.length;
            renderPromises.push(
              useBreakdownBackdrop
                ? renderMbBreakdownBackdropPng({
                    brandTheme: activeBrandTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    label: breakdownLabel,
                  })
                : renderMbArtBackdropPng({
                    assetPath: secondaryAssetPath,
                    cropPreset: secondaryCrop,
                    moodTheme: sceneTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    oversample: oversampleVal,
                    vignetteOpacity: epVignetteOpacity,
                    contrastSlope: epContrastSlope,
                    template,
                    photoOnly: true,
                  })
            );
          } else if (useMultiBeatBroll) {
            winZoomPromiseIdx = renderPromises.length;
            renderPromises.push(
              useBreakdownBackdrop
                ? renderMbBreakdownBackdropPng({
                    brandTheme: activeBrandTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    label: breakdownLabel,
                  })
                : renderMbArtBackdropPng({
                    assetPath: prep.primaryPath,
                    cropPreset: zoomAltCrop,
                    moodTheme: sceneTheme,
                    width: framedWindow.w,
                    height: framedWindow.h,
                    oversample: oversampleVal,
                    vignetteOpacity: epVignetteOpacity,
                    contrastSlope: epContrastSlope,
                    template,
                    photoOnly: true,
                  })
            );
          }
        }
      }
      const useBeatDataCard =
        useMultiBeatBroll &&
        dynamicBeats.length >= 3 &&
        !useExplicitMultiShotMode &&
        !isFastMode;
      const dataCardLabel = sceneHighlightStat
        ? `${scene.label || 'मुख्य आँकड़ा'} — ${sceneHighlightStat}`
        : scene.label || breakdownLabel;
      const ledgerCardLabel = factCallout || sceneTakeaway || breakdownLabel;
      const useBeatLedgerCard =
        useBeatDataCard &&
        dynamicBeats.length >= 5 &&
        Boolean(ledgerCardLabel) &&
        ledgerCardLabel.trim().toLowerCase() !== dataCardLabel.trim().toLowerCase();
      const artDataPath = path.join(workDir, `art_${i}_data.png`);
      const winDataPath = path.join(workDir, `win_${i}_data.png`);
      const artLedgerPath = path.join(workDir, `art_${i}_ledger.png`);
      const winLedgerPath = path.join(workDir, `win_${i}_ledger.png`);
      let artDataPromiseIdx = -1;
      let winDataPromiseIdx = -1;
      let artLedgerPromiseIdx = -1;
      let winLedgerPromiseIdx = -1;
      if (useBeatDataCard) {
        const useGridOnlyBg = Boolean(useLockedWindowMotion && framedWindow);
        artDataPromiseIdx = renderPromises.length;
        renderPromises.push(
          renderMbBreakdownBackdropPng({
            brandTheme: activeBrandTheme,
            width: outW,
            height: outH,
            label: useGridOnlyBg ? '' : dataCardLabel,
            subLabel: useGridOnlyBg ? '' : (scene.label || ''),
            assetType: 'data_card',
          })
        );
        if (useLockedWindowMotion && framedWindow) {
          winDataPromiseIdx = renderPromises.length;
          renderPromises.push(
            renderMbBreakdownBackdropPng({
              brandTheme: activeBrandTheme,
              width: framedWindow.w,
              height: framedWindow.h,
              label: dataCardLabel,
              subLabel: scene.label || '',
              assetType: 'data_card',
            })
          );
        }
      }
      if (useBeatLedgerCard) {
        const useGridOnlyBg = Boolean(useLockedWindowMotion && framedWindow);
        artLedgerPromiseIdx = renderPromises.length;
        renderPromises.push(
          renderMbBreakdownBackdropPng({
            brandTheme: activeBrandTheme,
            width: outW,
            height: outH,
            label: useGridOnlyBg ? '' : ledgerCardLabel,
            subLabel: useGridOnlyBg ? '' : (sceneHighlightStat || scene.label || ''),
            assetType: 'ledger_canvas',
          })
        );
        if (useLockedWindowMotion && framedWindow) {
          winLedgerPromiseIdx = renderPromises.length;
          renderPromises.push(
            renderMbBreakdownBackdropPng({
              brandTheme: activeBrandTheme,
              width: framedWindow.w,
              height: framedWindow.h,
              label: ledgerCardLabel,
              subLabel: sceneHighlightStat || scene.label || '',
              assetType: 'ledger_canvas',
            })
          );
        }
      }
      let ltPromiseIdx = -1;
      if (hasLowerThird && scene.overlays?.lowerThirds) {
        ltPromiseIdx = renderPromises.length;
        renderPromises.push(
          renderMbLowerThirdPng({
            lowerThird: scene.overlays.lowerThirds,
            themeId: sceneTheme,
            hudVariant,
            template,
            width: outW,
            height: outH,
          })
        );
      }
      const resolvedDataGraphicPos: 'top_right' | 'top_left' | 'bottom_right' =
        isSplitFrame && template.frameMode === 'split_frame_left'
          ? 'top_left'
          : isSplitFrame && template.frameMode === 'split_frame_right'
            ? 'top_right'
            : template.dataGraphicPosition;
      let dgPromiseIdx = -1;
      if (hasDataGraphic && scene.overlays?.dataGraphic) {
        dgPromiseIdx = renderPromises.length;
        renderPromises.push(
          renderMbDataGraphicPng({
            dataGraphic: scene.overlays.dataGraphic,
            themeId: sceneTheme,
            template,
            position: resolvedDataGraphicPos,
            width: outW,
            height: outH,
          })
        );
      }
      let chapPromiseIdx = -1;
      if (hasChapterCard) {
        chapPromiseIdx = renderPromises.length;
        renderPromises.push(
          renderMbChapterCardPng({
            chapterNum: i + 1,
            label: blueprint.chapters?.[i] || scene.label || `Part ${i + 1}`,
            yearTag: params.blueprint.yearTag,
            language: params.blueprint.language || 'hi',
            role: scene.role,
            themeId: sceneTheme,
            template,
            width: outW,
            height: outH,
          })
        );
      }
      let splitCmpPromiseIdx = -1;
      const splitCmpPath = path.join(workDir, `cmp_${i}.png`);
      if (splitComparison) {
        splitCmpPromiseIdx = renderPromises.length;
        renderPromises.push(
          renderMbSplitComparisonCardPng({
            card: splitComparison,
            brandTheme: activeBrandTheme,
            width: outW,
            height: outH,
          })
        );
      }
      const numPopPromiseStart = renderPromises.length;
      const numPopPaths: string[] = [];
      visibleNumberEvents.forEach((ev, ni) => {
        const defaultPos = resolveNumPopCorner(ni);
        numPopPaths.push(path.join(workDir, `num_${i}_${ni}.png`));
        renderPromises.push(
          renderMbNumberPopInPng({
            event: ev,
            brandTheme: activeBrandTheme,
            position: defaultPos,
            width: outW,
            height: outH,
          })
        );
      });
      const layerCardPromiseStart = renderPromises.length;
      const layerCardPaths: string[] = [];
      layerCards.forEach((lc, li) => {
        layerCardPaths.push(path.join(workDir, `lcard_${i}_${li}.png`));
        if (lc.kind === 'bold_text_card') {
          renderPromises.push(
            renderMbBoldTextBeatCardPng({
              headline: lc.headline,
              subLabel: scene.label || (isHinglish ? 'KEY INSIGHT' : 'मुख्य बिंदु'),
              highlightWords,
              brandTheme: activeBrandTheme,
              frameMode: template.frameMode,
              width: outW,
              height: outH,
            })
          );
        } else {
          renderPromises.push(
            renderMbAnimatedIconCalloutPng({
              icon: lc.icon,
              headline: lc.headline,
              statLabel: lc.statLabel,
              sentiment: lc.sentiment,
              brandTheme: activeBrandTheme,
              width: outW,
              height: outH,
            })
          );
        }
      });

      const beatStartPromiseIdx = renderPromises.length;
      effectiveBeats.forEach((beatText, bi) => {
        renderPromises.push(
          renderMbCaptionBeatPng({
            text: beatText,
            secondarySubCaption: bi === 0 ? bilingualSubLine : undefined,
            highlightWords: highlightWords || [],
            themeId: sceneTheme,
            isHook,
            captionStyle: template.captionStyle,
            frameMode: template.frameMode,
            accentColor: template.colorGrade.accentColor,
            highlightColor: template.colorGrade.highlightColor,
            brandTheme: activeBrandTheme,
            currencyPolarityMap,
            fullContextText: spokenLineForScene,
            width: outW,
            height: outH,
          })
        );
      });

      const renderedBuffers = await Promise.all(renderPromises);
      fs.writeFileSync(chromePath, renderedBuffers[0]);
      if (artAPromiseIdx >= 0) fs.writeFileSync(artPath, renderedBuffers[artAPromiseIdx]);
      multiSlotArtPromiseIndices.forEach((pIdx, sIdx) => {
        fs.writeFileSync(multiSlotArtPaths[sIdx], renderedBuffers[pIdx]);
      });
      multiSlotWinPromiseIndices.forEach((pIdx, sIdx) => {
        fs.writeFileSync(multiSlotWinPaths[sIdx], renderedBuffers[pIdx]);
      });
      if (artBPromiseIdx >= 0) fs.writeFileSync(artBPath, renderedBuffers[artBPromiseIdx]);
      if (artZoomPromiseIdx >= 0) fs.writeFileSync(artZoomPath, renderedBuffers[artZoomPromiseIdx]);
      if (winAPromiseIdx >= 0) fs.writeFileSync(winAPath, renderedBuffers[winAPromiseIdx]);
      if (winBPromiseIdx >= 0) fs.writeFileSync(winBPath, renderedBuffers[winBPromiseIdx]);
      if (winZoomPromiseIdx >= 0) fs.writeFileSync(winZoomPath, renderedBuffers[winZoomPromiseIdx]);
      if (artDataPromiseIdx >= 0) fs.writeFileSync(artDataPath, renderedBuffers[artDataPromiseIdx]);
      if (winDataPromiseIdx >= 0) fs.writeFileSync(winDataPath, renderedBuffers[winDataPromiseIdx]);
      if (artLedgerPromiseIdx >= 0) fs.writeFileSync(artLedgerPath, renderedBuffers[artLedgerPromiseIdx]);
      if (winLedgerPromiseIdx >= 0) fs.writeFileSync(winLedgerPath, renderedBuffers[winLedgerPromiseIdx]);
      if (ltPromiseIdx >= 0) fs.writeFileSync(ltPath, renderedBuffers[ltPromiseIdx]);
      if (dgPromiseIdx >= 0) fs.writeFileSync(dgPath, renderedBuffers[dgPromiseIdx]);
      if (chapPromiseIdx >= 0) fs.writeFileSync(chapPath, renderedBuffers[chapPromiseIdx]);
      if (splitCmpPromiseIdx >= 0) fs.writeFileSync(splitCmpPath, renderedBuffers[splitCmpPromiseIdx]);
      numPopPaths.forEach((np, ni) => fs.writeFileSync(np, renderedBuffers[numPopPromiseStart + ni]));
      layerCardPaths.forEach((lp, li) => fs.writeFileSync(lp, renderedBuffers[layerCardPromiseStart + li]));

      const beatPaths: string[] = [];
      renderedBuffers.slice(beatStartPromiseIdx).forEach((buf, bi) => {
        const bp = path.join(workDir, `cap_${i}_${bi}.png`);
        fs.writeFileSync(bp, buf);
        beatPaths.push(bp);
      });

      const clipPath = path.join(workDir, `clip_${i}.mp4`);

      const sceneInputs: string[] = [];
      let nextInputIdx = 0;
      const pushInput = (p: string): number => {
        sceneInputs.push('-framerate', String(fps), '-i', p);
        return nextInputIdx++;
      };

      const artIdx = artAPromiseIdx >= 0 ? pushInput(artPath) : -1;
      const emFarIdx = useEmbers ? pushInput(embersFarPath) : -1;
      const emNearIdx = useEmbers ? pushInput(embersNearPath) : -1;
      const texIdx = useTexture ? pushInput(texturePath) : -1;
      const scrimIdx = pushInput(scrimPath);
      const lbIdx = useLetterbox ? pushInput(letterboxPath) : -1;
      // For split_frame templates with an opaque editorial sidebar, composite chrome UNDER motion-graphic overlays
      // inside the scene clip so pop-ins, comparison cards, and bold text cards are never occluded behind the sidebar.
      const chromeInSceneIdx = isSplitFrame ? pushInput(chromePath) : -1;
      chromePaths[i] = isSplitFrame ? '' : chromePath;
      const multiSlotArtInputIndices = multiSlotArtPromiseIndices.map((_, sIdx) =>
        pushInput(multiSlotArtPaths[sIdx])
      );
      const multiSlotWinInputIndices = multiSlotWinPromiseIndices.map((_, sIdx) =>
        pushInput(multiSlotWinPaths[sIdx])
      );
      const artBIdx = artBPromiseIdx >= 0 ? pushInput(artBPath) : -1;
      const artZoomIdx = artZoomPromiseIdx >= 0 ? pushInput(artZoomPath) : -1;
      const winAIdx = winAPromiseIdx >= 0 ? pushInput(winAPath) : -1;
      const winBIdx = winBPromiseIdx >= 0 ? pushInput(winBPath) : -1;
      const winZoomIdx = winZoomPromiseIdx >= 0 ? pushInput(winZoomPath) : -1;
      const artDataIdx = artDataPromiseIdx >= 0 ? pushInput(artDataPath) : -1;
      const winDataIdx = winDataPromiseIdx >= 0 ? pushInput(winDataPath) : -1;
      const artLedgerIdx = artLedgerPromiseIdx >= 0 ? pushInput(artLedgerPath) : -1;
      const winLedgerIdx = winLedgerPromiseIdx >= 0 ? pushInput(winLedgerPath) : -1;
      const dgIdx = hasDataGraphic ? pushInput(dgPath) : -1;
      const ltIdx = hasLowerThird ? pushInput(ltPath) : -1;
      const splitCmpIdx = splitCmpPromiseIdx >= 0 ? pushInput(splitCmpPath) : -1;
      const numPopInputIndices = numPopPaths.map((np) => pushInput(np));
      const layerCardInputIndices = layerCardPaths.map((lp) => pushInput(lp));
      const beatInputIndices = beatPaths.map((bp) => pushInput(bp));
      const chapIdx = hasChapterCard ? pushInput(chapPath) : -1;

      const filterParts: string[] = [];
      const motionPool = template.rhythm.motionPool;
      const profileCamPool = activeMotionProfile.preferredCameraMotions;
      const primaryMotion: MBCameraMotion =
        primaryTagOverride?.cameraMotion ||
        profileCamPool[(episodeSeed + i) % profileCamPool.length] ||
        (motionPool && motionPool.length > 0
          ? motionPool[(episodeSeed + i) % motionPool.length]
          : scene.cameraMotion);
      const altMotion = ALT_CAMERA_MOTION[primaryMotion] || 'pan_right';
      const beatMotionCycle: MBCameraMotion[] = [
        primaryMotion,
        altMotion,
        profileCamPool[(i + 1) % profileCamPool.length] || 'zoom_in_punch',
        'pan_left',
        'drift_up',
      ];
      const profileShotOpts = {
        easingPreset: activeMotionProfile.kenBurnsEasing,
        amplitudeScale: activeMotionProfile.kenBurnsAmplitudeScale,
        zoomTarget: activeMotionProfile.kenBurnsZoomTarget,
        tiltEnabled: activeMotionProfile.hasTilt,
        profileId: activeMotionProfile.id,
      };
      const profileCardPreset: CardEntryPreset =
        primaryTagOverride?.cardPreset || activeMotionProfile.cardEntryPreset;
      const splitRatio = Math.max(0.30, Math.min(0.70, template.rhythm.shotBSplitRatio || 0.50));

      // Helper to safely split reused FFmpeg single-image inputs across multi-beat segments
      const buildMultiBeatStreamPads = (srcByBeat: number[], prefix: string): string[] => {
        const counts = new Map<number, number>();
        for (const s of srcByBeat) counts.set(s, (counts.get(s) || 0) + 1);
        const emitted = new Map<number, string[]>();
        for (const [srcIdx, cnt] of counts.entries()) {
          if (cnt === 1) {
            emitted.set(srcIdx, [`[${srcIdx}:v]`]);
          } else {
            const pads = Array.from({ length: cnt }, (_, k) => `[${prefix}_sp_${srcIdx}_${k}]`);
            filterParts.push(`[${srcIdx}:v]split=${cnt}${pads.join('')}`);
            emitted.set(srcIdx, pads);
          }
        }
        const cursors = new Map<number, number>();
        return srcByBeat.map((srcIdx) => {
          const cur = cursors.get(srcIdx) || 0;
          cursors.set(srcIdx, cur + 1);
          return emitted.get(srcIdx)![cur];
        });
      };

      const sceneActId = scene.actId || `act_${Math.floor(i / 2) + 1}`;
      const primaryAssetId = prep.primaryAssetKey || `scene_${i + 1}_a`;
      const secondaryAssetId = prep.secondaryAssetKey || `scene_${i + 1}_b`;
      const sceneTimelineRows: TimelineBeatInput[] = [];
      const cardBackdropWindows: Array<{ startSec: number; endSec: number }> = [];
      const toBeatGlobalSec = (localFrame: number) => sched.voiceStartGlobalSec + localFrame / fps;

      if (useExplicitMultiShotMode && multiSlotArtInputIndices.length > 0) {
        const bgStreamByWinStream = new Map<number, number>();
        const multiCandidates: BeatAllocationCandidate[] = multiSlotPlan.map((sl, sIdx) => {
          const artStream = multiSlotArtInputIndices[sIdx];
          const winStream =
            useLockedWindowMotion && framedWindow && multiSlotWinInputIndices[sIdx] !== undefined
              ? multiSlotWinInputIndices[sIdx]
              : artStream;
          bgStreamByWinStream.set(winStream, artStream);
          return {
            id: sl.assetKey,
            assetType: sl.assetType,
            streamIndex: useLockedWindowMotion && framedWindow ? winStream : artStream,
            reuseGroupId: sl.reuseGroupId || sl.assetKey,
            onScreenDelta: sl.onScreenDelta,
            isPrimary: sIdx === 0,
          };
        });
        if (multiCandidates.length === 1 && artZoomIdx >= 0) {
          const zStream =
            useLockedWindowMotion && framedWindow && winZoomIdx >= 0 ? winZoomIdx : artZoomIdx;
          const zBg = artZoomIdx;
          bgStreamByWinStream.set(zStream, zBg);
          multiCandidates.push({
            id: multiCandidates[0].id,
            assetType: multiCandidates[0].assetType,
            streamIndex: zStream,
            reuseGroupId: multiCandidates[0].reuseGroupId,
            onScreenDelta: multiCandidates[0].onScreenDelta,
          });
        }

        const effectiveBeatDefs =
          dynamicBeats.length >= 2
            ? dynamicBeats
            : [
                {
                  beatIndex: 0,
                  startFrame: 0,
                  endFrame: sceneFrames,
                  frames: sceneFrames,
                  durSec: dur,
                  layerKind: 'broll_primary' as DynamicVisualLayerKind,
                },
              ];

        const allocated = allocateBeatAssetsForScene({
          beatCount: effectiveBeatDefs.length,
          beatStartTimesSec: effectiveBeatDefs.map((b) => toBeatGlobalSec(b.startFrame)),
          beatDurationsSec: effectiveBeatDefs.map((b) => b.frames / fps),
          sceneIndex: i + 1,
          actId: sceneActId,
          candidates: multiCandidates,
          runtimeSec: xfadeSchedule.totalVisualDurSec,
          priorUsage: episodeAllocationUsage,
          lastAssetId: null,
          policy: blueprint.assetBudgetPolicy,
        });

        effectiveBeatDefs.forEach((db, bi) => {
          const chosen = allocated[bi] || multiCandidates[0];
          sceneTimelineRows.push({
            sceneIndex: i + 1,
            actId: sceneActId,
            startSec: toBeatGlobalSec(db.startFrame),
            durationSec: db.frames / fps,
            assetId: chosen.id,
            assetType: chosen.assetType,
            cropOrZoomOnly:
              multiSlotPlan.length === 1 &&
              bi > 0 &&
              chosen.streamIndex === (useLockedWindowMotion && framedWindow ? winZoomIdx : artZoomIdx),
            onScreenDelta: chosen.onScreenDelta || (chosen.assetType === 'ledger_canvas' ? scene.label || `Scene ${i + 1} breakdown` : undefined),
          });
        });

        if (useLockedWindowMotion && framedWindow && multiSlotWinInputIndices.length > 0) {
          const winSrcs = allocated.map((a) => a.streamIndex);
          const winPads = buildMultiBeatStreamPads(winSrcs, 'mswin');
          const bgSrcs = winSrcs.map((ws) => bgStreamByWinStream.get(ws) ?? multiSlotArtInputIndices[0]);
          const bgPads = buildMultiBeatStreamPads(bgSrcs, 'msbg');
          if (effectiveBeatDefs.length === 1) {
            const mw = buildSmoothSubpixelKenBurnsFilter(
              primaryMotion,
              dur,
              fps,
              { width: framedWindow.w, height: framedWindow.h },
              { shotIndex: i, seed: episodeSeed, ...profileShotOpts }
            );
            const mbg = buildFastStaticFrameFilter(dur, fps, { width: outW, height: outH });
            filterParts.push(
              `${bgPads[0]}${mbg},format=yuv420p[locked_bg]`,
              `${winPads[0]}${mw},format=yuv420p[win_kb]`,
              `[locked_bg][win_kb]overlay=x=${framedWindow.x}:y=${framedWindow.y}:shortest=1[scene_kb_raw]`
            );
          } else {
            const winSegLabels: string[] = [];
            const bgSegLabels: string[] = [];
            effectiveBeatDefs.forEach((db, bi) => {
              const bDur = db.frames / fps;
              const bMotion = beatMotionCycle[bi % beatMotionCycle.length];
              const mw = buildSmoothSubpixelKenBurnsFilter(
                bMotion,
                bDur,
                fps,
                { width: framedWindow.w, height: framedWindow.h },
                { shotIndex: i * 5 + bi, seed: episodeSeed, ...profileShotOpts }
              );
              const mbg = buildFastStaticFrameFilter(bDur, fps, { width: outW, height: outH });
              const wl = `[msw_${bi}]`;
              const bl = `[msb_${bi}]`;
              filterParts.push(
                `${winPads[bi]}${mw},format=yuv420p${wl}`,
                `${bgPads[bi]}${mbg},format=yuv420p${bl}`
              );
              winSegLabels.push(wl);
              bgSegLabels.push(bl);
            });
            filterParts.push(
              `${bgSegLabels.join('')}concat=n=${bgSegLabels.length}:v=1:a=0,settb=1/${fps},fps=${fps}[locked_bg]`,
              `${winSegLabels.join('')}concat=n=${winSegLabels.length}:v=1:a=0,settb=1/${fps},fps=${fps}[win_kb]`,
              `[locked_bg][win_kb]overlay=x=${framedWindow.x}:y=${framedWindow.y}:shortest=1[scene_kb_raw]`
            );
          }
        } else {
          const beatSrcs = allocated.map((a) => a.streamIndex);
          const beatPads = buildMultiBeatStreamPads(beatSrcs, 'msart');
          if (effectiveBeatDefs.length === 1) {
            const mf = isFastMode
              ? buildFastStaticFrameFilter(dur, fps, { width: outW, height: outH })
              : buildSmoothSubpixelKenBurnsFilter(
                  primaryMotion,
                  dur,
                  fps,
                  { width: outW, height: outH },
                  { shotIndex: i, seed: episodeSeed, ...profileShotOpts }
                );
            filterParts.push(`${beatPads[0]}${mf},format=yuv420p[scene_kb_raw]`);
          } else {
            const segLabels: string[] = [];
            effectiveBeatDefs.forEach((db, bi) => {
              const bDur = db.frames / fps;
              const bMotion = beatMotionCycle[bi % beatMotionCycle.length];
              const mf = isFastMode
                ? buildFastStaticFrameFilter(bDur, fps, { width: outW, height: outH })
                : buildSmoothSubpixelKenBurnsFilter(
                    bMotion,
                    bDur,
                    fps,
                    { width: outW, height: outH },
                    { shotIndex: i * 5 + bi, seed: episodeSeed, ...profileShotOpts }
                  );
              const sl = `[msseg_${bi}]`;
              filterParts.push(`${beatPads[bi]}${mf},format=yuv420p${sl}`);
              segLabels.push(sl);
            });
            filterParts.push(
              `${segLabels.join('')}concat=n=${segLabels.length}:v=1:a=0,settb=1/${fps},fps=${fps}[scene_kb_raw]`
            );
          }
        }
      } else if (useLockedWindowMotion && framedWindow && winAIdx >= 0) {
        const lockedBgFilter = buildFastStaticFrameFilter(dur, fps, { width: outW, height: outH });
        if (useMultiBeatBroll && (winBIdx >= 0 || winZoomIdx >= 0)) {
          const altWinIdx = winBIdx >= 0 ? winBIdx : winZoomIdx;
          const bgAltIdx = useSplitVisual && artBIdx >= 0 ? artBIdx : artZoomIdx >= 0 ? artZoomIdx : artIdx;
          const isZoomFallback = winBIdx < 0;
          const winCandidates: BeatAllocationCandidate[] = [
            { id: primaryAssetId, assetType: useBreakdownBackdrop ? 'ledger_canvas' : 'broll_ai', streamIndex: winAIdx, isPrimary: true },
            {
              id: isZoomFallback ? primaryAssetId : secondaryAssetId,
              assetType: useBreakdownBackdrop ? 'ledger_canvas' : 'broll_ai',
              streamIndex: altWinIdx,
              reuseGroupId: isZoomFallback ? primaryAssetId : secondaryAssetId,
            },
            ...(winDataIdx >= 0
              ? [
                  {
                    id: `scene_${i + 1}_data_card`,
                    assetType: 'data_card' as AssetAllocationAssetType,
                    streamIndex: winDataIdx,
                    reuseGroupId: `scene_${i + 1}_data_card`,
                    onScreenDelta: dataCardLabel,
                  },
                ]
              : []),
            ...(winLedgerIdx >= 0
              ? [
                  {
                    id: `scene_${i + 1}_ledger_card`,
                    assetType: 'ledger_canvas' as AssetAllocationAssetType,
                    streamIndex: winLedgerIdx,
                    reuseGroupId: `scene_${i + 1}_ledger_card`,
                    onScreenDelta: ledgerCardLabel,
                  },
                ]
              : []),
          ];
          const allocated = allocateBeatAssetsForScene({
            beatCount: dynamicBeats.length,
            beatStartTimesSec: dynamicBeats.map((b) => toBeatGlobalSec(b.startFrame)),
            beatDurationsSec: dynamicBeats.map((b) => b.frames / fps),
            sceneIndex: i + 1,
            actId: sceneActId,
            candidates: winCandidates,
            runtimeSec: xfadeSchedule.totalVisualDurSec,
            priorUsage: episodeAllocationUsage,
            lastAssetId: null,
            policy: blueprint.assetBudgetPolicy,
          });
          const winSrcs = allocated.map((a) => a.streamIndex);
          const winPads = buildMultiBeatStreamPads(winSrcs, 'mwin');
          const bgSrcs = allocated.map((a) =>
            a.streamIndex === winAIdx
              ? artIdx
              : a.streamIndex === winDataIdx && artDataIdx >= 0
                ? artDataIdx
                : a.streamIndex === winLedgerIdx && artLedgerIdx >= 0
                  ? artLedgerIdx
                  : bgAltIdx
          );
          const bgPads = buildMultiBeatStreamPads(bgSrcs, 'mbg');
          dynamicBeats.forEach((db, bi) => {
            const chosen = allocated[bi] || winCandidates[0];
            if (SVG_RENDERED_ASSET_TYPES.has(chosen.assetType)) {
              cardBackdropWindows.push({ startSec: db.startFrame / fps, endSec: db.endFrame / fps });
            }
            sceneTimelineRows.push({
              sceneIndex: i + 1,
              actId: sceneActId,
              startSec: toBeatGlobalSec(db.startFrame),
              durationSec: db.frames / fps,
              assetId: chosen.id,
              assetType: chosen.assetType,
              cropOrZoomOnly: isZoomFallback && chosen.streamIndex === altWinIdx,
              onScreenDelta:
                chosen.onScreenDelta ||
                (useBreakdownBackdrop ? scene.label || `Scene ${i + 1} breakdown` : undefined),
            });
          });

          const winSegLabels: string[] = [];
          const bgSegLabels: string[] = [];
          dynamicBeats.forEach((db, bi) => {
            const bDur = db.frames / fps;
            const bMotion = beatMotionCycle[bi % beatMotionCycle.length];
            const mw = buildSmoothSubpixelKenBurnsFilter(
              bMotion,
              bDur,
              fps,
              { width: framedWindow.w, height: framedWindow.h },
              { shotIndex: i * 5 + bi, seed: episodeSeed, ...profileShotOpts }
            );
            const mbg = buildFastStaticFrameFilter(bDur, fps, { width: outW, height: outH });
            const wl = `[wseg_${bi}]`;
            const bl = `[bgseg_${bi}]`;
            filterParts.push(
              `${winPads[bi]}${mw},format=yuv420p${wl}`,
              `${bgPads[bi]}${mbg},format=yuv420p${bl}`
            );
            winSegLabels.push(wl);
            bgSegLabels.push(bl);
          });
          filterParts.push(
            `${bgSegLabels.join('')}concat=n=${bgSegLabels.length}:v=1:a=0,settb=1/${fps},fps=${fps}[locked_bg]`,
            `${winSegLabels.join('')}concat=n=${winSegLabels.length}:v=1:a=0,settb=1/${fps},fps=${fps}[win_kb]`,
            `[locked_bg][win_kb]overlay=x=${framedWindow.x}:y=${framedWindow.y}:shortest=1[scene_kb_raw]`
          );
        } else if (useSplitVisual && winBIdx >= 0 && artBIdx >= 0) {
          const subXfadeFrames = Math.max(4, Math.min(18, Math.round(fps * template.rhythm.xfadeDurationSec)));
          const subXfade = subXfadeFrames / fps;
          const shotAFrames = Math.max(subXfadeFrames + fps, Math.round(sceneFrames * splitRatio + subXfadeFrames * 0.5));
          const shotBFrames = Math.max(subXfadeFrames + fps, sceneFrames - shotAFrames + subXfadeFrames);
          const shotADur = shotAFrames / fps;
          const shotBDur = shotBFrames / fps;
          const shotBOffset = (shotAFrames - subXfadeFrames) / fps;
          const motionWinA = buildSmoothSubpixelKenBurnsFilter(
            primaryMotion,
            shotADur,
            fps,
            { width: framedWindow.w, height: framedWindow.h },
            { shotIndex: i * 2, seed: episodeSeed, ...profileShotOpts }
          );
          const motionWinB = buildSmoothSubpixelKenBurnsFilter(
            altMotion,
            shotBDur,
            fps,
            { width: framedWindow.w, height: framedWindow.h },
            { shotIndex: i * 2 + 1, seed: episodeSeed, ...profileShotOpts }
          );
          const subTrans =
            template.rhythm.transitionPool[(episodeSeed + i + 1) % template.rhythm.transitionPool.length] || 'fade';
          const bgAFilter = buildFastStaticFrameFilter(shotADur, fps, { width: outW, height: outH });
          const bgBFilter = buildFastStaticFrameFilter(shotBDur, fps, { width: outW, height: outH });
          filterParts.push(
            `[${artIdx}:v]${bgAFilter},format=yuv420p[bg_a]`,
            `[${artBIdx}:v]${bgBFilter},format=yuv420p[bg_b]`,
            `[bg_a][bg_b]xfade=transition=fade:duration=${subXfade.toFixed(6)}:offset=${shotBOffset.toFixed(6)},settb=1/${fps},fps=${fps}[locked_bg]`,
            `[${winAIdx}:v]${motionWinA},format=yuv420p[win_a]`,
            `[${winBIdx}:v]${motionWinB},format=yuv420p[win_b]`,
            `[win_a][win_b]xfade=transition=${subTrans}:duration=${subXfade.toFixed(6)}:offset=${shotBOffset.toFixed(6)},settb=1/${fps},fps=${fps}[win_kb]`,
            `[locked_bg][win_kb]overlay=x=${framedWindow.x}:y=${framedWindow.y}:shortest=1[scene_kb_raw]`
          );
        } else {
          const motionWin = buildSmoothSubpixelKenBurnsFilter(
            primaryMotion,
            dur,
            fps,
            { width: framedWindow.w, height: framedWindow.h },
            { shotIndex: i, seed: episodeSeed, ...profileShotOpts }
          );
          filterParts.push(
            `[${artIdx}:v]${lockedBgFilter},format=yuv420p[locked_bg]`,
            `[${winAIdx}:v]${motionWin},format=yuv420p[win_kb]`,
            `[locked_bg][win_kb]overlay=x=${framedWindow.x}:y=${framedWindow.y}:shortest=1[scene_kb_raw]`
          );
        }
      } else if (useMultiBeatBroll) {
        const hasDistinctB = useSplitVisual && artBIdx >= 0;
        const altArtIdx = hasDistinctB ? artBIdx : artZoomIdx >= 0 ? artZoomIdx : artIdx;
        const isZoomFallback = !hasDistinctB;
        const brollCandidates: BeatAllocationCandidate[] = [
          {
            id: primaryAssetId,
            assetType: useBreakdownBackdrop ? 'ledger_canvas' : 'broll_ai',
            streamIndex: artIdx,
            isPrimary: true,
          },
          {
            id: isZoomFallback ? primaryAssetId : secondaryAssetId,
            assetType: useBreakdownBackdrop ? 'ledger_canvas' : 'broll_ai',
            streamIndex: altArtIdx,
            reuseGroupId: isZoomFallback ? primaryAssetId : secondaryAssetId,
          },
          ...(artDataIdx >= 0
            ? [
                {
                  id: `scene_${i + 1}_data_card`,
                  assetType: 'data_card' as AssetAllocationAssetType,
                  streamIndex: artDataIdx,
                  reuseGroupId: `scene_${i + 1}_data_card`,
                  onScreenDelta: dataCardLabel,
                },
              ]
            : []),
          ...(artLedgerIdx >= 0
            ? [
                {
                  id: `scene_${i + 1}_ledger_card`,
                  assetType: 'ledger_canvas' as AssetAllocationAssetType,
                  streamIndex: artLedgerIdx,
                  reuseGroupId: `scene_${i + 1}_ledger_card`,
                  onScreenDelta: ledgerCardLabel,
                },
              ]
            : []),
        ];
        const allocated = allocateBeatAssetsForScene({
          beatCount: dynamicBeats.length,
          beatStartTimesSec: dynamicBeats.map((b) => toBeatGlobalSec(b.startFrame)),
          beatDurationsSec: dynamicBeats.map((b) => b.frames / fps),
          sceneIndex: i + 1,
          actId: sceneActId,
          candidates: brollCandidates,
          runtimeSec: xfadeSchedule.totalVisualDurSec,
          priorUsage: episodeAllocationUsage,
          lastAssetId: null,
          policy: blueprint.assetBudgetPolicy,
        });
        const beatSrcs = allocated.map((a) => a.streamIndex);
        const beatPads = buildMultiBeatStreamPads(beatSrcs, 'mbroll');
        dynamicBeats.forEach((db, bi) => {
          const chosen = allocated[bi] || brollCandidates[0];
          if (SVG_RENDERED_ASSET_TYPES.has(chosen.assetType)) {
            cardBackdropWindows.push({ startSec: db.startFrame / fps, endSec: db.endFrame / fps });
          }
          sceneTimelineRows.push({
            sceneIndex: i + 1,
            actId: sceneActId,
            startSec: toBeatGlobalSec(db.startFrame),
            durationSec: db.frames / fps,
            assetId: chosen.id,
            assetType: chosen.assetType,
            cropOrZoomOnly: isZoomFallback && chosen.streamIndex === altArtIdx,
            onScreenDelta:
              chosen.onScreenDelta ||
              (useBreakdownBackdrop ? scene.label || `Scene ${i + 1} breakdown` : undefined),
          });
        });
        const segLabels: string[] = [];
        dynamicBeats.forEach((db, bi) => {
          const bDur = db.frames / fps;
          const bMotion = beatMotionCycle[bi % beatMotionCycle.length];
          const mf = isFastMode
            ? buildFastStaticFrameFilter(bDur, fps, { width: outW, height: outH })
            : buildSmoothSubpixelKenBurnsFilter(
                bMotion,
                bDur,
                fps,
                { width: outW, height: outH },
                { shotIndex: i * 5 + bi, seed: episodeSeed, ...profileShotOpts }
              );
          const sl = `[bseg_${bi}]`;
          filterParts.push(`${beatPads[bi]}${mf},format=yuv420p${sl}`);
          segLabels.push(sl);
        });
        filterParts.push(
          `${segLabels.join('')}concat=n=${segLabels.length}:v=1:a=0,settb=1/${fps},fps=${fps}[scene_kb_raw]`
        );
      } else if (useSplitVisual && artBIdx >= 0) {
        const subXfadeFrames = Math.max(4, Math.min(18, Math.round(fps * template.rhythm.xfadeDurationSec)));
        const subXfade = subXfadeFrames / fps;
        const shotAFrames = Math.max(subXfadeFrames + fps, Math.round(sceneFrames * splitRatio + subXfadeFrames * 0.5));
        const shotBFrames = Math.max(subXfadeFrames + fps, sceneFrames - shotAFrames + subXfadeFrames);
        const shotADur = shotAFrames / fps;
        const shotBDur = shotBFrames / fps;
        const shotBOffset = (shotAFrames - subXfadeFrames) / fps;
        const motionA = isFastMode
          ? buildFastStaticFrameFilter(shotADur, fps, { width: outW, height: outH })
          : buildSmoothSubpixelKenBurnsFilter(
              primaryMotion,
              shotADur,
              fps,
              { width: outW, height: outH },
              { shotIndex: i * 2, seed: episodeSeed, ...profileShotOpts }
            );
        const motionB = isFastMode
          ? buildFastStaticFrameFilter(shotBDur, fps, { width: outW, height: outH })
          : buildSmoothSubpixelKenBurnsFilter(
              altMotion,
              shotBDur,
              fps,
              { width: outW, height: outH },
              { shotIndex: i * 2 + 1, seed: episodeSeed, ...profileShotOpts }
            );
        const subTrans =
          template.rhythm.transitionPool[(episodeSeed + i + 1) % template.rhythm.transitionPool.length] || 'fade';

        filterParts.push(
          `[${artIdx}:v]${motionA},format=yuv420p[shot_a]`,
          `[${artBIdx}:v]${motionB},format=yuv420p[shot_b]`,
          `[shot_a][shot_b]xfade=transition=${subTrans}:duration=${subXfade.toFixed(6)}:offset=${shotBOffset.toFixed(6)},settb=1/${fps},fps=${fps}[scene_kb_raw]`
        );
      } else {
        const motion = isFastMode
          ? buildFastStaticFrameFilter(dur, fps, { width: outW, height: outH })
          : buildSmoothSubpixelKenBurnsFilter(
              primaryMotion,
              dur,
              fps,
              { width: outW, height: outH },
              { shotIndex: i, seed: episodeSeed, ...profileShotOpts }
            );
        filterParts.push(`[${artIdx}:v]${motion},format=yuv420p[scene_kb_raw]`);
      }

      if (sceneTimelineRows.length === 0) {
        if (useSplitVisual && artBIdx >= 0) {
          const shotADur = dur * splitRatio;
          const shotBDur = Math.max(0.5, dur - shotADur);
          sceneTimelineRows.push(
            {
              sceneIndex: i + 1,
              actId: sceneActId,
              startSec: sched.voiceStartGlobalSec,
              durationSec: shotADur,
              assetId: primaryAssetId,
              assetType: useBreakdownBackdrop ? 'ledger_canvas' : 'broll_ai',
            },
            {
              sceneIndex: i + 1,
              actId: sceneActId,
              startSec: sched.voiceStartGlobalSec + shotADur,
              durationSec: shotBDur,
              assetId: secondaryAssetId,
              assetType: useBreakdownBackdrop ? 'ledger_canvas' : 'broll_ai',
            }
          );
        } else {
          sceneTimelineRows.push({
            sceneIndex: i + 1,
            actId: sceneActId,
            startSec: sched.voiceStartGlobalSec,
            durationSec: dur,
            assetId: primaryAssetId,
            assetType: useBreakdownBackdrop ? 'ledger_canvas' : 'broll_ai',
          });
        }
      }
      episodeTimelineBeats[i] = sceneTimelineRows;

      // Documentary depth pass: lightweight subtle film grain (3–5% opacity) + soft radial vignette.
      // Avoid double-vignetting photo backdrops (renderMbArtBackdropPng already applies calibrated vignette).
      const grainPct = isFastMode ? 0 : Math.max(3, Math.min(5, Math.round(template.colorGrade.grainStrength || 3.5)));
      const depthFilter = isFastMode
        ? 'null'
        : buildDocumentFilmGrainVignetteFilter({
            grainOpacityPct: grainPct,
            vignetteEnabled: useBreakdownBackdrop,
            vignetteAngleRad: 0.56,
          });
      filterParts.push(`[scene_kb_raw]${depthFilter}[scene_kb]`);

      let baseLabel = '[scene_kb]';
      if (useEmbers && emFarIdx >= 0 && emNearIdx >= 0) {
        filterParts.push(
          `[${emFarIdx}:v]format=yuva420p,colorchannelmixer=aa=${epEmberFarAlpha},${loopTail}[em_far]`,
          `${baseLabel}[em_far]overlay=0:0:shortest=1[with_far]`,
          `[${emNearIdx}:v]format=yuva420p,colorchannelmixer=aa=${epEmberNearAlpha},${loopTail}[em_near]`,
          `[with_far][em_near]overlay=0:0:shortest=1[with_near]`
        );
        baseLabel = '[with_near]';
      }
      if (useTexture && texIdx >= 0) {
        const texAlpha =
          template.textureMode === 'warm_leak'
            ? isHeroAccent ? '0.32' : '0.18'
            : template.textureMode === 'halftone_grid'
              ? '0.88'
              : '0.78';
        filterParts.push(
          `[${texIdx}:v]format=yuva420p,colorchannelmixer=aa=${texAlpha},${loopTail}[tex_ov]`,
          `${baseLabel}[tex_ov]overlay=0:0:shortest=1[with_tex]`
        );
        baseLabel = '[with_tex]';
      }
      filterParts.push(
        `[${scrimIdx}:v]format=yuva420p,${loopTail}[scrim]`,
        `${baseLabel}[scrim]overlay=0:0:shortest=1[with_scrim]`
      );
      baseLabel = '[with_scrim]';

      if (useLetterbox && lbIdx >= 0) {
        filterParts.push(
          `[${lbIdx}:v]format=yuva420p,${loopTail}[lb_ov]`,
          `${baseLabel}[lb_ov]overlay=0:0:shortest=1[with_lb]`
        );
        baseLabel = '[with_lb]';
      }

      if (chromeInSceneIdx >= 0) {
        filterParts.push(
          `[${chromeInSceneIdx}:v]format=yuva420p,${loopTail}[chrome_in_sc]`,
          `${baseLabel}[chrome_in_sc]overlay=0:0:shortest=1[with_chrome_sc]`
        );
        baseLabel = '[with_chrome_sc]';
      }

      // Non-split persistent HUD chrome is composited AFTER xfade in the final join pass so chapter badges
      // hard-swap cleanly without overlapping double text during transitions.
      let currentLabel = baseLabel;

      // Directional card/pop-in entry presets (cubic ease-out from_left / from_right / from_bottom / scale_pop)
      if (hasDataGraphic && dgIdx >= 0) {
        const dgStart = Math.min(Math.max(textStart, sceneTailCutoff - 1.2), textStart + (hasChapterCard ? 1.7 : 0.45));
        const dgDurTarget = Math.max(2.5, Math.min(9, template.dataGraphicDurationSec || 6.5));
        const firstCardStart = cardBackdropWindows.length > 0
          ? Math.min(...cardBackdropWindows.map((cw) => cw.startSec))
          : Infinity;
        const dgEnd = Math.min(
          sceneTailCutoff,
          dgStart + dgDurTarget,
          Number.isFinite(firstCardStart) ? Math.max(dgStart + 2.2, firstCardStart - 0.12) : Infinity
        );
        const dgDur = Math.max(0.6, dgEnd - dgStart);
        const dgFrames = Math.max(2, Math.round(dgDur * fps) + 2);
        const dgExpr = buildCardEntryOverlayExpr({
          preset: resolvedDataGraphicPos === 'top_left' ? 'from_left' : 'from_right',
          startSec: dgStart,
          endSec: dgEnd,
          width: outW,
          height: outH,
          entryDurSec: 0.28,
          exitDurSec: 0.22,
        });
        filterParts.push(
          `[${dgIdx}:v]format=yuva420p,${buildStaticLoopFilter(dgFrames, fps)},fade=t=in:st=0:d=0.18:alpha=1,fade=t=out:st=${Math.max(0.2, dgDur - 0.22).toFixed(2)}:d=0.20:alpha=1,setpts=PTS+${dgStart.toFixed(3)}/TB[ov_dg]`,
          `${currentLabel}[ov_dg]overlay=x='${dgExpr.xExpr}':y='${dgExpr.yExpr}':eval=frame:enable='between(t,${dgStart.toFixed(3)},${dgEnd.toFixed(3)})':eof_action=pass[with_dg]`
        );
        currentLabel = '[with_dg]';
      }

      if (hasLowerThird && ltIdx >= 0 && scene.overlays?.lowerThirds) {
        const ltSpec = scene.overlays.lowerThirds;
        const reqStart = Math.max(hasChapterCard ? 1.65 : 0, Number(ltSpec.startSec ?? 0));
        const reqDur = Math.max(1.2, Math.min(12, Number(ltSpec.durationSec ?? template.lowerThirdDurationSec ?? 5.5)));
        const ltStart = Math.min(Math.max(textStart, sceneTailCutoff - 0.8), textStart + reqStart);
        const ltEnd = Math.min(sceneTailCutoff, ltStart + reqDur);
        const ltDur = Math.max(0.5, ltEnd - ltStart);
        const ltFrames = Math.max(2, Math.round(ltDur * fps) + 2);
        const ltExpr = buildCardEntryOverlayExpr({
          preset: 'from_left',
          startSec: ltStart,
          endSec: ltEnd,
          width: outW,
          height: outH,
          entryDurSec: 0.28,
          exitDurSec: 0.22,
        });
        filterParts.push(
          `[${ltIdx}:v]format=yuva420p,${buildStaticLoopFilter(ltFrames, fps)},fade=t=in:st=0:d=0.16:alpha=1,fade=t=out:st=${Math.max(0.18, ltDur - 0.18).toFixed(2)}:d=0.16:alpha=1,setpts=PTS+${ltStart.toFixed(3)}/TB[ov_lt]`,
          `${currentLabel}[ov_lt]overlay=x='${ltExpr.xExpr}':y='${ltExpr.yExpr}':eval=frame:enable='between(t,${ltStart.toFixed(3)},${ltEnd.toFixed(3)})':eof_action=pass[with_lt]`
        );
        currentLabel = '[with_lt]';
      }

      // 3–5s Dynamic Beat Cards (Bold Text Cards & Animated Icon Callouts) with rotating entry presets
      layerCardInputIndices.forEach((lcIdx, li) => {
        const lc = layerCards[li];
        const overlapsCardBackdrop = cardBackdropWindows.some(
          (cw) => lc.startSec < cw.endSec - 0.1 && lc.endSec > cw.startSec + 0.1
        );
        if (overlapsCardBackdrop) return;
        const lcDur = Math.max(0.8, lc.endSec - lc.startSec);
        const lcFrames = Math.max(2, Math.round(lcDur * fps) + 2);
        const lcPreset =
          lc.kind === 'icon_chart_beat'
            ? (activeMotionProfile.stampScaleIn ? 'stamp_slam' : 'from_left')
            : li === 0
              ? profileCardPreset
              : CARD_ENTRY_PRESETS[(episodeSeed + i + li) % CARD_ENTRY_PRESETS.length];
        const lcExpr = buildCardEntryOverlayExpr({
          preset: lcPreset,
          startSec: lc.startSec,
          endSec: lc.endSec,
          width: outW,
          height: outH,
          entryDurSec: activeMotionProfile.cardEntryDurSec,
          exitDurSec: 0.18,
        });
        filterParts.push(
          `[${lcIdx}:v]format=yuva420p,${buildStaticLoopFilter(lcFrames, fps)},fade=t=in:st=0:d=${lcExpr.alphaFadeInSec.toFixed(2)}:alpha=1,fade=t=out:st=${Math.max(0.18, lcDur - 0.18).toFixed(2)}:d=${lcExpr.alphaFadeOutSec.toFixed(2)}:alpha=1,setpts=PTS+${lc.startSec.toFixed(3)}/TB[ov_lc_${li}]`,
          `${currentLabel}[ov_lc_${li}]overlay=x='${lcExpr.xExpr}':y='${lcExpr.yExpr}':eval=frame:enable='between(t,${lc.startSec.toFixed(3)},${lc.endSec.toFixed(3)})':eof_action=pass[with_lc_${li}]`
        );
        currentLabel = `[with_lc_${li}]`;
      });

      // Split-Screen Comparison Card (e.g., Revenue vs. Real Profit)
      if (splitComparison && splitCmpIdx >= 0 && cmpEndSec - cmpStartSec >= 0.8) {
        const cmpDur = cmpEndSec - cmpStartSec;
        const cmpFrames = Math.max(2, Math.round(cmpDur * fps) + 2);
        const cmpExpr = buildCardEntryOverlayExpr({
          preset: activeMotionProfile.id === 'editorial_split' ? 'dual_slide' : profileCardPreset,
          startSec: cmpStartSec,
          endSec: cmpEndSec,
          width: outW,
          height: outH,
          entryDurSec: activeMotionProfile.cardEntryDurSec,
          exitDurSec: 0.20,
        });
        filterParts.push(
          `[${splitCmpIdx}:v]format=yuva420p,${buildStaticLoopFilter(cmpFrames, fps)},fade=t=in:st=0:d=${cmpExpr.alphaFadeInSec.toFixed(2)}:alpha=1,fade=t=out:st=${Math.max(0.2, cmpDur - 0.2).toFixed(2)}:d=${cmpExpr.alphaFadeOutSec.toFixed(2)}:alpha=1,setpts=PTS+${cmpStartSec.toFixed(3)}/TB[ov_cmp]`,
          `${currentLabel}[ov_cmp]overlay=x='${cmpExpr.xExpr}':y='${cmpExpr.yExpr}':eval=frame:enable='between(t,${cmpStartSec.toFixed(3)},${cmpEndSec.toFixed(3)})':eof_action=pass[with_cmp]`
        );
        currentLabel = '[with_cmp]';
      }

      // Auto-detected Monetary & Percentage Pop-In Overlays (Green Profit / Red Cost / Gold Key Figures)
      numPopInputIndices.forEach((npIdx, ni) => {
        const ev = visibleNumberEvents[ni];
        const npStart = Math.max(overlayFloorSec, ev.triggerSec);
        const npEnd = Math.min(sceneTailCutoff - 0.1, npStart + ev.durationSec);
        const npDur = Math.max(0.5, npEnd - npStart);
        const npFrames = Math.max(2, Math.round(npDur * fps) + 2);
        const npPos = resolveNumPopCorner(ni);
        const npPreset: CardEntryPreset = activeMotionProfile.stampScaleIn
          ? 'stamp_slam'
          : activeMotionProfile.elasticMicroPop
            ? 'elastic_pop'
            : ni % 2 === 0
              ? (npPos === 'top_left' ? 'from_left' : 'from_right')
              : 'scale_pop';
        const npExpr = buildCardEntryOverlayExpr({
          preset: npPreset,
          startSec: npStart,
          endSec: npEnd,
          width: outW,
          height: outH,
          entryDurSec: activeMotionProfile.cardEntryDurSec,
          exitDurSec: 0.16,
        });
        filterParts.push(
          `[${npIdx}:v]format=yuva420p,${buildStaticLoopFilter(npFrames, fps)},fade=t=in:st=0:d=${npExpr.alphaFadeInSec.toFixed(2)}:alpha=1,fade=t=out:st=${Math.max(0.14, npDur - 0.16).toFixed(2)}:d=${npExpr.alphaFadeOutSec.toFixed(2)}:alpha=1,setpts=PTS+${npStart.toFixed(3)}/TB[ov_np_${ni}]`,
          `${currentLabel}[ov_np_${ni}]overlay=x='${npExpr.xExpr}':y='${npExpr.yExpr}':eval=frame:enable='between(t,${npStart.toFixed(3)},${npEnd.toFixed(3)})':eof_action=pass[with_np_${ni}]`
        );
        currentLabel = `[with_np_${ni}]`;
      });

      const capShowStart = hasChapterCard ? textStart + 1.40 : beatCursorStart;
      const beatTimings = alignCaptionBeatsToWordBoundaries(
        effectiveBeats,
        wbMeta?.boundaries,
        beatCursorStart,
        capWindowEnd,
        wbMeta?.leadingTrimSec || 0
      );

      let prevBeatEndFrame = -1;
      let renderedBeatCount = 0;
      const windowEndFrame = Math.max(1, Math.round(capWindowEnd * fps));
      beatInputIndices.forEach((inputIdx, bi) => {
        const isLastBeat = bi === beatInputIndices.length - 1;
        const timing = beatTimings[bi] || { startSec: beatCursorStart, endSec: capWindowEnd };
        const rawEndSec = isLastBeat
          ? capWindowEnd
          : beatTimings[bi + 1]?.startSec && beatTimings[bi + 1].startSec > timing.startSec + 0.2
            ? beatTimings[bi + 1].startSec
            : timing.endSec;
        // Skip earlier beats that finish completely before the opaque chapter card exits; never drop the final beat
        if (hasChapterCard && !isLastBeat && rawEndSec <= capShowStart + 0.12) {
          return;
        }
        const effectiveStartSec = renderedBeatCount === 0 ? capShowStart : Math.max(capShowStart, timing.startSec);
        const startFrame = prevBeatEndFrame >= 0
          ? prevBeatEndFrame
          : Math.max(0, Math.round(effectiveStartSec * fps));
        const rawEndFrame = isLastBeat
          ? windowEndFrame
          : Math.round(rawEndSec * fps);
        const endFrame = isLastBeat
          ? Math.max(startFrame + Math.ceil(0.2 * fps), windowEndFrame)
          : Math.max(startFrame + Math.ceil(0.2 * fps), Math.min(windowEndFrame, rawEndFrame));
        prevBeatEndFrame = endFrame;
        const bStart = startFrame / fps;
        const bEnd = endFrame / fps;
        const bDur = Math.max(0.2, bEnd - bStart);
        const bFrames = Math.max(2, endFrame - startFrame + 2);
        // Only softly fade the very first appearance of a scene caption and the final exit;
        // zero fade-to-alpha-0 dips between consecutive beats prevents blank caption frames.
        const isFirstRendered = renderedBeatCount === 0;
        const fadeIn = isFirstRendered && !isFirstScene ? Math.min(0.08, bDur * 0.15) : 0;
        const fadeOut = isLastBeat ? Math.min(0.08, bDur * 0.12) : 0;
        const ovLbl = `[ov_cap_${bi}]`;
        const isFinalOverlay = isLastBeat && !hasChapterCard;
        const nextLbl = isFinalOverlay ? '[outv]' : `[with_cap_${bi}]`;
        const fadeChain = [
          ...(fadeIn > 0 ? [`fade=t=in:st=0:d=${fadeIn.toFixed(3)}:alpha=1`] : []),
          ...(fadeOut > 0 ? [`fade=t=out:st=${Math.max(0.04, bDur - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}:alpha=1`] : []),
        ];
        // For intermediate beats, end window at exact bEnd so next beat takes over on the very next frame with zero gap.
        // Suppress caption display during the mid-video Pattern-Interrupt stark card window so text never collides.
        const enableEnd = isLastBeat ? Math.max(bStart + 0.05, bEnd) : Math.max(bStart + 0.05, bEnd - 0.0005);
        const piSuppressExpr =
          patternInterruptPlan && patternInterruptPlan.sceneIndex === i
            ? `*not(between(t,${Math.max(0, patternInterruptPlan.startGlobalSec - sched.voiceStartGlobalSec + textStart).toFixed(3)},${Math.max(0, patternInterruptPlan.endGlobalSec - sched.voiceStartGlobalSec + textStart).toFixed(3)}))`
            : '';
        // Suppress bottom caption box during centered bold_text_card windows so viewers never see duplicate sentences.
        const boldCardSuppressExpr = layerCards
          .filter((lc) => lc.kind === 'bold_text_card' && lc.endSec > lc.startSec + 0.1)
          .map((lc) => `*not(between(t,${Math.max(0, lc.startSec - 0.05).toFixed(3)},${(lc.endSec + 0.05).toFixed(3)}))`)
          .join('');

        filterParts.push(
          `[${inputIdx}:v]format=yuva420p,${buildStaticLoopFilter(bFrames, fps)}${fadeChain.length ? `,${fadeChain.join(',')}` : ''},setpts=PTS+${bStart.toFixed(6)}/TB${ovLbl}`,
          `${currentLabel}${ovLbl}overlay=0:0:enable='between(t,${Math.max(0, bStart - 0.0005).toFixed(6)},${enableEnd.toFixed(6)})${piSuppressExpr}${boldCardSuppressExpr}':eof_action=pass${isFinalOverlay ? ',format=yuv420p' : ''}${nextLbl}`
        );
        currentLabel = nextLbl;
        renderedBeatCount++;
      });

      if (hasChapterCard && chapIdx >= 0) {
        const cStart = textStart;
        const cDur = 1.55;
        const cEnd = Math.min(textEnd, cStart + cDur);
        const cFrames = Math.max(2, Math.round(Math.max(0.6, cEnd - cStart) * fps) + 2);
        filterParts.push(
          `[${chapIdx}:v]format=yuva420p,${buildStaticLoopFilter(cFrames, fps)},fade=t=in:st=0:d=0.14:alpha=1,fade=t=out:st=${Math.max(0.2, cEnd - cStart - 0.24).toFixed(2)}:d=0.22:alpha=1,setpts=PTS+${cStart.toFixed(3)}/TB[ov_chap]`,
          `${currentLabel}[ov_chap]overlay=0:0:enable='between(t,${cStart.toFixed(3)},${cEnd.toFixed(3)})':eof_action=pass,format=yuv420p[outv]`
        );
      }

      await runFfmpeg(
        [
          '-y',
          '-v',
          'error',
          '-threads',
          isFastMode ? '2' : '0',
          ...sceneInputs,
          '-filter_complex',
          filterParts.join(';'),
          '-map',
          '[outv]',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          isFastMode ? '21' : '12',
          '-bf',
          '0',
          '-x264-params',
          isFastMode ? 'weightp=0:no-scenecut=1' : 'weightp=0',
          ...(isFastMode ? ['-profile:v', 'main', '-level', '4.1', '-maxrate', '3500k', '-bufsize', '7M'] : []),
          '-pix_fmt',
          'yuv420p',
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-color_range',
          'tv',
          '-r',
          String(fps),
          '-vsync',
          'cfr',
          '-t',
          (sceneFrames / fps).toFixed(6),
          '-an',
          clipPath,
        ],
        `scene_${i + 1}`
      );

      for (const tmpImg of [
        artPath,
        artBPath,
        artZoomPath,
        winAPath,
        winBPath,
        winZoomPath,
        ...multiSlotArtPaths,
        ...multiSlotWinPaths,
        ...(hasLowerThird ? [ltPath] : []),
        ...(hasDataGraphic ? [dgPath] : []),
        ...(hasChapterCard ? [chapPath] : []),
        ...(splitCmpPromiseIdx >= 0 ? [splitCmpPath] : []),
        ...numPopPaths,
        ...layerCardPaths,
        ...beatPaths,
      ]) {
        try {
          if (fs.existsSync(tmpImg)) fs.unlinkSync(tmpImg);
        } catch {
          // ignore per-scene cleanup error
        }
      }

      return clipPath;
    };

    const sceneConcurrency = isFastMode || is720Cinema ? 2 : 1;
    let scenesDone = 0;
    for (let startIdx = 0; startIdx < matchedScenes.length; startIdx += sceneConcurrency) {
      const endIdx = Math.min(matchedScenes.length, startIdx + sceneConcurrency);
      const batchIndices = Array.from({ length: endIdx - startIdx }, (_, k) => startIdx + k);
      const paths = await Promise.all(batchIndices.map((idx) => renderSceneClip(idx)));
      clipPaths.push(...paths);
      scenesDone = endIdx;
      const prog = computeRenderJobProgress('scene', scenesDone, matchedScenes.length);
      await db.run(`UPDATE render_jobs SET progress = ? WHERE job_id = ?`, prog, jobId);
    }

    // 4. Chain template-driven FFmpeg xfade transitions + progress bar style in BOTH 1080p & 720p.
    //    For long documentaries (>10 clips), pre-merge in batches of 10 so FFmpeg stays well within container RAM.
    const videoOnlyPath = path.join(workDir, 'video_composited.mp4');
    const estTotalDur = Math.max(2, xfadeSchedule.totalVisualDurSec);
    const hexColor = (activeBrandTheme.primaryAccent || template.colorGrade.highlightColor || theme.highlightColor || '#FBBF24').replace('#', '0x');
    const progBarStyle = template.progressBarStyle;
    const progBarH = progBarStyle === 'bottom_thin'
      ? Math.max(3, Math.round(outH * 0.004))
      : Math.max(3, Math.round(outH * 0.0042));
    const progBarY = progBarStyle === 'bottom_thin' ? outH - progBarH : 0;

    const runXfadeChainBatch = async (
      clips: string[],
      transitions: string[],
      durationsSec: number[],
      outFile: string,
      batchLabel: string,
      withProgressBar: boolean
    ): Promise<void> => {
      const renderBar = withProgressBar && progBarStyle !== 'none';
      const validHudEntries = withProgressBar
        ? chromePaths
            .map((p, idx) => ({ path: p, idx }))
            .filter((e) => Boolean(e.path && fs.existsSync(e.path)))
        : [];
      const renderPiOverlay =
        withProgressBar && patternInterruptPlan !== null && fs.existsSync(patternInterruptCardPath);
      const joinInputs = [
        ...clips.flatMap((p) => ['-i', p]),
        ...validHudEntries.flatMap((e) => ['-i', e.path]),
        ...(renderPiOverlay ? ['-framerate', String(fps), '-i', patternInterruptCardPath] : []),
        ...(renderBar
          ? [
              '-f', 'lavfi', '-i', `color=c=black@0.35:s=${outW}x${progBarH}:r=${fps}:d=${(estTotalDur + 2).toFixed(2)},format=rgba`,
              '-f', 'lavfi', '-i', `color=c=${hexColor}@0.96:s=${outW}x${progBarH}:r=${fps}:d=${(estTotalDur + 2).toFixed(2)},format=rgba`,
            ]
          : []),
      ];
      const joinParts: string[] = [];
      let joinedLabel = '[0:v]';
      let accDur = durationsSec[0];

      if (clips.length > 1) {
        for (let i = 1; i < clips.length; i++) {
          const rawTrans = transitions[i] || 'fade';
          const trans = rawTrans === 'dissolve' || rawTrans === 'fadegrays' ? 'fade' : rawTrans;
          const outLabel = i === clips.length - 1 ? '[vjoined]' : `[v${i}]`;
          const rawOffset = Math.max(0.1, accDur - xfadeDur);
          const offset = Math.round(rawOffset * fps) / fps;
          joinParts.push(
            `${joinedLabel}[${i}:v]xfade=transition=${trans}:duration=${xfadeDur.toFixed(6)}:offset=${offset.toFixed(6)}${outLabel}`
          );
          joinedLabel = outLabel;
          accDur = offset + Math.round(durationsSec[i] * fps) / fps;
        }
      }

      // Compute exact outro start so the final scene HUD never leaks over the outro end card
      const scenesOnlyDurSec =
        clips.length > clipPaths.length
          ? Math.max(0.5, accDur - durationsSec[clips.length - 1])
          : accDur;

      // Composite persistent HUD chrome cleanly AFTER xfade with hard-swapped non-overlapping windows
      if (validHudEntries.length > 0) {
        validHudEntries.forEach((entry, hudPos) => {
          const inIdx = clips.length + hudPos;
          const schedItem = xfadeSchedule.items[entry.idx];
          const nextItem = xfadeSchedule.items[entry.idx + 1];
          const startSec = entry.idx === 0 ? 0 : Math.max(0, schedItem?.voiceStartGlobalSec ?? 0);
          const endSec = nextItem
            ? Math.max(startSec + 0.1, nextItem.voiceStartGlobalSec - 0.002)
            : Math.max(startSec + 0.1, scenesOnlyDurSec - 0.02);
          const outLbl = `[vhud_${hudPos}]`;
          joinParts.push(
            `${joinedLabel}[${inIdx}:v]overlay=0:0:enable='between(t,${startSec.toFixed(3)},${endSec.toFixed(3)})':eof_action=repeat${outLbl}`
          );
          joinedLabel = outLbl;
        });
      }

      // Composite mid-video Pattern-Interrupt Beat stark card (1.2–1.5s visual breathing room)
      if (renderPiOverlay && patternInterruptPlan) {
        const piInIdx = clips.length + validHudEntries.length;
        const piFrames = Math.max(2, Math.round(patternInterruptPlan.durationSec * fps) + 2);
        const piStart = patternInterruptPlan.startGlobalSec;
        const piEnd = patternInterruptPlan.endGlobalSec;
        joinParts.push(
          `[${piInIdx}:v]format=yuva420p,${buildStaticLoopFilter(piFrames, fps)},fade=t=in:st=0:d=0.12:alpha=1,fade=t=out:st=${Math.max(0.15, patternInterruptPlan.durationSec - 0.16).toFixed(2)}:d=0.15:alpha=1,setpts=PTS+${piStart.toFixed(3)}/TB[ov_pi]`,
          `${joinedLabel}[ov_pi]overlay=0:0:enable='between(t,${piStart.toFixed(3)},${piEnd.toFixed(3)})':eof_action=pass[v_pi]`
        );
        joinedLabel = '[v_pi]';
      }

      if (renderBar) {
        const trackIdx = clips.length + validHudEntries.length + (renderPiOverlay ? 1 : 0);
        const fillIdx = trackIdx + 1;
        joinParts.push(
          `${joinedLabel}[${trackIdx}:v]overlay=0:${progBarY}:shortest=1[v_track]`,
          `[v_track][${fillIdx}:v]overlay=x='-${outW}+${outW}*min(1,t/${estTotalDur.toFixed(3)})':y=${progBarY}:shortest=1,setsar=1,format=yuv420p[vfinal]`
        );
      } else {
        joinParts.push(`${joinedLabel}setsar=1,format=yuv420p[vfinal]`);
      }

      const isFinalPass = withProgressBar;
      await runFfmpeg(
        [
          '-y',
          '-v',
          'error',
          '-threads',
          '0',
          ...joinInputs,
          '-filter_complex',
          joinParts.join(';'),
          '-map',
          '[vfinal]',
          '-c:v',
          'libx264',
          '-preset',
          isFinalPass && renderMode === 'cinema' ? 'medium' : 'veryfast',
          '-crf',
          isFastMode ? '21' : isFinalPass ? (is720Cinema ? '19' : '18') : '12',
          ...(isFinalPass
            ? [
                '-profile:v',
                'high',
                '-level',
                '4.1',
                '-coder',
                '1',
                '-bf',
                '2',
                '-g',
                String(Math.max(12, Math.round(fps / 2))),
                '-keyint_min',
                String(Math.max(12, Math.round(fps / 2))),
                '-sc_threshold',
                '0',
                '-flags',
                '+cgop',
                '-b:v',
                `${targetBitrateMbps}M`,
                '-maxrate',
                `${targetBitrateMbps + 2}M`,
                '-bufsize',
                `${(targetBitrateMbps + 2) * 2}M`,
              ]
            : ['-bf', '0', '-x264-params', 'weightp=0']),
          '-pix_fmt',
          'yuv420p',
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-color_range',
          'tv',
          '-r',
          String(fps),
          '-vsync',
          'cfr',
          outFile,
        ],
        batchLabel
      );
    };

    const clipDurations = xfadeSchedule.items.map((it) => it.clipDurSec);
    const tPool = template.rhythm.transitionPool;
    const clipTransitions = matchedScenes.map((sc, idx) => {
      if (idx === 1) {
        // Wire distinct scene-0 → scene-1 exit transition matching openingType
        const openingExitMap: Record<string, string> = {
          cold_open_broll: 'fade',
          shock_stat_punch: 'fadeblack',
          headline_dossier: 'smoothright',
          question_spotlight: 'circleopen',
          timeline_stamp: 'wiperight',
          split_tension_hook: 'horzopen',
          archival_flash_cut: 'fadewhite',
          contrast_ledger_open: 'wipeleft',
          newsroom_alert_open: 'smoothleft',
          zoom_reveal_hook: 'smoothup',
          metric_counter_open: 'slideup',
          whisper_thesis_open: 'fade',
        };
        if (openingExitMap[openingPick.openingType]) {
          return openingExitMap[openingPick.openingType];
        }
      }
      if (template.rhythm.hardCutOnTwists && (sc.role === 'twist' || sc.role === 'reveal')) {
        return idx % 2 === 0 ? 'fadeblack' : 'wipeleft';
      }
      // Wire episode motion profile transitionMode / wipeAlternate directly into FFmpeg xfade
      if (activeMotionProfile.wipeAlternate || activeMotionProfile.transitionMode) {
        return resolveProfileXfadeTransition(activeMotionProfile, idx, episodeSeed);
      }
      if (tPool && tPool.length > 0) {
        return tPool[(episodeSeed + idx) % tPool.length];
      }
      return mapToCinemaXfadeTransition(sc.transition, sc.hookShift, idx);
    });

    // Build varied 2.6s–3.8s Outro / CTA End Card BEFORE xfade_join so it folds into the single final
    // H.264 High@L4.1 delivery pass (eliminates an entire full-length video re-encode!).
    const outroDurSec = Number((2.6 + (episodeSeed % 7) * 0.2).toFixed(2));
    const outroMeta = selectOutroVariantMeta(episodeSeed, isHinglish ? 'hinglish' : 'hi');
    let outroApplied = false;
    let outroClipPath: string | null = null;
    try {
      const outroPngBuf = await renderMbOutroEndCardPng({
        ctaLine:
          (isHinglish ? blueprint.ctaLoopLineHinglish : blueprint.ctaLoopLine) ||
          blueprint.ctaLoopLine ||
          blueprint.ctaLoopLineHinglish ||
          '',
        disclaimer:
          (isHinglish
            ? blueprint.compliance?.financialDisclaimerHinglish
            : blueprint.compliance?.financialDisclaimerHi) ||
          blueprint.compliance?.financialDisclaimerHi ||
          blueprint.compliance?.financialDisclaimerHinglish ||
          '',
        brandWordmark: params.brandWordmark,
        brandHandle: params.brandHandle,
        epic: blueprint.epic,
        themeId: blueprint.themeId,
        language: blueprint.language || 'hi',
        episodeSeed,
        variant: outroMeta.variant,
        width: outW,
        height: outH,
      });
      const outroPngPath = path.join(workDir, 'outro_card.png');
      const outroMp4 = path.join(workDir, 'outro_card.mp4');
      fs.writeFileSync(outroPngPath, outroPngBuf);
      await runFfmpeg(
        [
          '-y',
          '-v',
          'error',
          '-loop',
          '1',
          '-framerate',
          String(fps),
          '-t',
          outroDurSec.toFixed(2),
          '-i',
          outroPngPath,
          '-vf',
          `fade=t=out:st=${(outroDurSec - 0.45).toFixed(2)}:d=0.45,setsar=1,format=yuv420p`,
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '10',
          '-bf',
          '0',
          '-pix_fmt',
          'yuv420p',
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-color_range',
          'tv',
          '-r',
          String(fps),
          '-vsync',
          'cfr',
          '-an',
          outroMp4,
        ],
        'outro_card_clip'
      );
      if (fs.existsSync(outroMp4) && fs.statSync(outroMp4).size > 5_000) {
        outroClipPath = outroMp4;
        outroApplied = true;
      }
      try { fs.unlinkSync(outroPngPath); } catch { /* ignore */ }
    } catch {
      warnings.push('outro_end_card_skipped');
    }

    const joinClips = outroClipPath ? [...clipPaths, outroClipPath] : clipPaths;
    const joinDurs = outroClipPath ? [...clipDurations, outroDurSec] : clipDurations;
    const joinTrans = outroClipPath ? [...clipTransitions, 'fade'] : clipTransitions;

    if (joinClips.length <= 10) {
      await runXfadeChainBatch(joinClips, joinTrans, joinDurs, videoOnlyPath, 'xfade_join', true);
    } else {
      const BATCH_SIZE = 10;
      const batchFiles: string[] = [];
      const batchDurations: number[] = [];
      const batchTransitions: string[] = [];

      for (let startIdx = 0; startIdx < joinClips.length; startIdx += BATCH_SIZE) {
        const endIdx = Math.min(joinClips.length, startIdx + BATCH_SIZE);
        const subClips = joinClips.slice(startIdx, endIdx);
        const subTrans = joinTrans.slice(startIdx, endIdx);
        const subDurs = joinDurs.slice(startIdx, endIdx);

        if (subClips.length === 1) {
          batchFiles.push(subClips[0]);
          batchDurations.push(subDurs[0]);
        } else {
          const bPath = path.join(workDir, `batch_${batchFiles.length}.mp4`);
          await runXfadeChainBatch(subClips, subTrans, subDurs, bPath, `xfade_batch_${batchFiles.length + 1}`, false);
          batchFiles.push(bPath);
          const probedBatchDur = await probeAudioDurationSec(bPath);
          const snappedEst =
            subDurs.reduce((a, b) => a + Math.round(b * fps) / fps, 0) -
            (Math.round(xfadeDur * fps) / fps) * (subClips.length - 1);
          batchDurations.push(probedBatchDur && probedBatchDur > 0.5 ? probedBatchDur : snappedEst);
        }
        batchTransitions.push(subTrans[0] || 'fade');
      }

      await runXfadeChainBatch(batchFiles, batchTransitions, batchDurations, videoOnlyPath, 'xfade_join_final', true);
    }
    if (outroClipPath) {
      try { fs.unlinkSync(outroClipPath); } catch { /* ignore */ }
    }

    await db.run(`UPDATE render_jobs SET progress = ? WHERE job_id = ?`, computeRenderJobProgress('mux'), jobId);

    const visualDuration = (await probeAudioDurationSec(videoOnlyPath)) || Math.max(totalVoiceDur, xfadeSchedule.totalVisualDurSec);

    // Export dedicated high-CTR 1280x720 cover thumbnail (hero artwork + bold hook headline)
    const coverFileName = `${jobId}_cover.jpg`;
    const coverAbsPath = path.join(config.generatedDir, coverFileName);
    const heroScene = matchedScenes[0];
    let thumbConcept = blueprint.thumbnailConcept;
    const rawHeadline = (
      isHinglish
        ? thumbConcept?.headlineHinglish || activeHook?.onScreenTextHinglish || activeHook?.onScreenText || blueprint.title
        : thumbConcept?.headlineHi || activeHook?.onScreenText || blueprint.title
    ).trim();

    let requestedStyleForCover: string | undefined =
      params.thumbnailStyleId && params.thumbnailStyleId !== 'auto'
        ? params.thumbnailStyleId
        : thumbConcept?.preferredStyleId && thumbConcept.preferredStyleId !== 'auto'
          ? thumbConcept.preferredStyleId
          : undefined;

    let shouldRotateNewThumb = false;
    if (isLandscape) {
      try {
        const priorThumbRow = await db
          .get<{ cnt: number }>(
            `SELECT COUNT(*)::int AS cnt FROM thumbnail_history WHERE script_id = ?`,
            params.scriptId
          )
          .catch(() => ({ cnt: 0 }));
        const isRerender = Number(priorThumbRow?.cnt || 0) > 0;
        shouldRotateNewThumb =
          params.regenerateThumbnailOnRerender !== false && (isRerender || params.regenerateThumbnailOnRerender === true);

        if (shouldRotateNewThumb) {
          const { pickNextDistinctThumbnailStyle } = await import('../services/thumbnail_compositor');
          // Always pass undefined for requestedStyleId when rotating on re-render so stale preferredStyleId
          // or previously saved styles cannot lock the cover onto the exact same thumbnail.
          const nextStyle = await pickNextDistinctThumbnailStyle(db, {
            scriptId: params.scriptId,
            headline: rawHeadline,
            title: blueprint.title,
            epic: blueprint.epic,
            pillar: blueprint.pillar,
            hookMood: activeHook?.mood || blueprint.hookMood,
            seedSalt: `${jobId}:${Date.now()}`,
            requestedStyleId: undefined,
          });
          requestedStyleForCover = nextStyle.id;

          try {
            const { getEffectiveFluxKleinConfig } = await import('../engines/flux_klein_client');
            const fluxCfg = await getEffectiveFluxKleinConfig(db);
            if (fluxCfg.url?.trim()) {
              const { generateScriptThumbnailNow } = await import('../services/mb_image_batch_service');
              const freshThumb = await generateScriptThumbnailNow(db, params.scriptId, {
                styleId: nextStyle.id,
                aspectRatio,
              });
              thumbConcept = freshThumb.blueprint.thumbnailConcept || thumbConcept;
            }
          } catch {
            warnings.push('rerender_flux_thumbnail_skipped_used_local_or_existing');
          }
        }
      } catch {
        // non-fatal: fall through to standard cover composition
      }
    }

    const dedicatedThumbCandidate =
      (thumbConcept?.imageAssetId ? await resolveMbAssetDiskPath(db, thumbConcept.imageAssetId) : null) ||
      (thumbConcept?.imageAssetKey ? await resolveMbAssetDiskPath(db, thumbConcept.imageAssetKey) : null) ||
      (await resolveMbAssetDiskPath(db, `fin_gen_s${params.scriptId}_thumb`));
    // Guard against double-text collisions on covers: reject both unsafe prompt wording
    // AND actual baked-text pixel patterns detected on the left half of landscape thumbnails.
    let dedicatedThumbResolved: typeof dedicatedThumbCandidate = null;
    if (dedicatedThumbCandidate) {
      const thumbMeta = await db
        .get<{ prompt_text?: string | null }>(
          `SELECT prompt_text FROM mb_visual_assets WHERE asset_key = ? LIMIT 1`,
          thumbConcept?.imageAssetKey || `fin_gen_s${params.scriptId}_thumb`
        )
        .catch(() => null);
      const pTxt = String(thumbMeta?.prompt_text || thumbConcept?.imagePrompt || '');
      const promptSafe = isThumbnailPromptSafeTextFree(pTxt);
      if (!promptSafe) {
        warnings.push('cover_thumbnail_text_guard_used_clean_scene');
      } else {
        const pixelCheck = outW > outH ? await detectImageTextOnLeftPanel(dedicatedThumbCandidate.filePath) : { likelyHasBakedText: false, edgeDensity: 0, strongRows: 0 };
        if (pixelCheck.likelyHasBakedText) {
          warnings.push(`cover_baked_text_detected_used_clean_scene:rows_${pixelCheck.strongRows}_edge_${pixelCheck.edgeDensity}`);
        } else {
          dedicatedThumbResolved = dedicatedThumbCandidate;
        }
      }
    }
    const firstPreparedImg = preparedSceneAssets.find((p) => Boolean(p.primaryPath));
    const heroAssetResolved =
      dedicatedThumbResolved ||
      (heroScene?.imageAssetId ? await resolveMbAssetDiskPath(db, heroScene.imageAssetId) : null) ||
      (heroScene?.imageAssetKey ? await resolveMbAssetDiskPath(db, heroScene.imageAssetKey) : null) ||
      (firstPreparedImg?.primaryAssetKey
        ? await resolveMbAssetDiskPath(db, firstPreparedImg.primaryAssetKey)
        : null) ||
      (allAssets[0] ? await resolveMbAssetDiskPath(db, allAssets[0].id) : null);

    let coverCreated = false;
    let thumbnailStyleIdUsed: string | null = null;
    let thumbnailApproved: boolean | null = null;
    if (heroAssetResolved) {
      const headline = rawHeadline;

      if (isLandscape) {
        // Use the 52-style native 1280x720 compositor with automatic previous-15 similarity rejection
        try {
          const { generateDiverseThumbnailWithHistory } = await import('../services/thumbnail_compositor');
          const tRes = await generateDiverseThumbnailWithHistory(db, {
            scriptId: params.scriptId,
            jobId,
            assetPath: heroAssetResolved.filePath,
            headline,
            title: blueprint.title,
            epic: blueprint.epic,
            pillar: blueprint.pillar,
            hookMood: activeHook?.mood || blueprint.hookMood,
            yearTag: blueprint.yearTag,
            language: isHinglish ? 'hinglish' : 'hi',
            outPath: coverAbsPath,
            requestedStyleId: requestedStyleForCover,
            maxAttempts: shouldRotateNewThumb ? 8 : (requestedStyleForCover ? 1 : 6),
            isAiScene: Boolean(dedicatedThumbResolved),
            seedSalt: `${jobId}:${Date.now()}`,
          });
          thumbnailStyleIdUsed = tRes.style.id;
          thumbnailApproved = tRes.approved;
          for (const tw of tRes.warnings) {
            if (!warnings.includes(tw)) warnings.push(`thumbnail:${tw}`);
          }
          coverCreated = fs.existsSync(coverAbsPath);
        } catch {
          coverCreated = false;
        }
      }

      if (!coverCreated) {
        try {
          const coverBuf = await renderMbCoverThumbnailPng({
            assetPath: heroAssetResolved.filePath,
            headline,
            highlightWords: activeHook?.highlightWords || heroScene?.captionHighlightWords || [],
            epic: blueprint.epic,
            sourceType: blueprint.sourceType,
            sourceRef: blueprint.sourceRef,
            yearTag: blueprint.yearTag,
            colorScheme: thumbConcept?.colorScheme,
            themeId: heroScene?.moodTheme || blueprint.themeId,
            cropPreset: dedicatedThumbResolved ? 'full' : (heroScene?.cropPreset || 'full'),
            language: params.blueprint.language || 'hi',
            brandWordmark: params.brandWordmark,
            brandHandle: params.brandHandle,
            layoutVariant: template.thumbnailVariant,
            episodeSeed: `${params.scriptId || jobId}:${blueprint.title}`,
            width: isLandscape ? 1280 : outW,
            height: isLandscape ? 720 : outH,
          });
          fs.writeFileSync(coverAbsPath, coverBuf);
          coverCreated = true;
        } catch {
          coverCreated = false;
        }
      }
    }
    if (!coverCreated) {
      await runFfmpeg(
        ['-y', '-v', 'error', '-ss', '0.8', '-i', videoOnlyPath, '-frames:v', '1', '-q:v', '2', coverAbsPath],
        'cover_extract'
      ).catch(() => undefined);
    }

    // 5. Mix full unbroken soundtrack: voice + sidechain-ducked (-24..-28 dB) underscore + visual-synced SFX
    const finalAudioWav = path.join(workDir, 'soundtrack_master.wav');
    const allVisualSfxEvents = sceneSfxEvents.flat();
    const audioMixMeta = await mixFullVideoSoundtrack({
      totalDurationSec: visualDuration,
      voiceWavPath: continuousVoiceWav,
      themeId: blueprint.themeId,
      audioBed: blueprint.audioBed,
      sceneStartsSec: sceneStarts,
      sfxEvents: allVisualSfxEvents,
      musicEnabled,
      musicVolume,
      sfxEnabled,
      episodeSeed: `${params.scriptId || jobId}:${blueprint.title}`,
      bgmDir: config.audioBgmDir,
      sfxDir: config.audioSfxDir,
      sfxPackId: activeSfxPackId,
      preferredBgmTrackFile: activeBgmTrackId,
      recentBgmTracks: mergedRecentBgmTracks,
      patternInterruptWindow: patternInterruptPlan
        ? {
            startSec: patternInterruptPlan.startGlobalSec,
            endSec: patternInterruptPlan.endGlobalSec,
            dipFactor: 0.45,
          }
        : null,
      workDir,
      outWavPath: finalAudioWav,
    });

    // Build FFMETADATA1 chapters file AND persist exact rendered chapter markers in validation_report
    // so YouTube descriptions stay 100% synced with actual audio start times.
    const chaptersMetaPath = path.join(workDir, 'chapters_ffmeta.txt');
    const renderedChapters: Array<{
      index: number;
      startSec: number;
      endSec: number;
      timestamp: string;
      title: string;
      line: string;
    }> = [];
    const formatTs = (sec: number): string => {
      const safe = Math.max(0, Math.floor(sec));
      const h = Math.floor(safe / 3600);
      const m = Math.floor((safe % 3600) / 60);
      const s = safe % 60;
      const p = (n: number) => String(n).padStart(2, '0');
      return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
    };
    const chapterMetaLines: string[] = [
      ';FFMETADATA1',
      `title=${escapeFfMetaValue(blueprint.title)}`,
      `artist=${escapeFfMetaValue(params.brandWordmark || 'Finance ki files')}`,
      `comment=${escapeFfMetaValue(`${blueprint.epic} | ${blueprint.sourceRef || ''}`)}`,
    ];
    for (let ci = 0; ci < matchedScenes.length; ci++) {
      const rawStartSec = ci === 0 ? 0 : Math.max(0, xfadeSchedule.items[ci].voiceStartGlobalSec);
      const startMs = Math.max(0, Math.round(rawStartSec * 1000));
      const nextStartMs =
        ci + 1 < matchedScenes.length
          ? Math.round(xfadeSchedule.items[ci + 1].voiceStartGlobalSec * 1000)
          : Math.round(visualDuration * 1000);
      const endMs = Math.max(startMs + 200, nextStartMs);
      const rawChapTitle = (blueprint.chapters?.[ci] || matchedScenes[ci].label || `Chapter ${ci + 1}`)
        .replace(/^(?:\d{1,2}:)?\d{1,2}:\d{2}\s*[-–—]?\s*/, '')
        .trim();
      const safeChapTitle = rawChapTitle || `Chapter ${ci + 1}`;
      const ts = formatTs(rawStartSec);
      renderedChapters.push({
        index: ci,
        startSec: Number((startMs / 1000).toFixed(3)),
        endSec: Number((endMs / 1000).toFixed(3)),
        timestamp: ts,
        title: safeChapTitle,
        line: `${ts} ${safeChapTitle}`,
      });
      chapterMetaLines.push(
        '[CHAPTER]',
        'TIMEBASE=1/1000',
        `START=${startMs}`,
        `END=${endMs}`,
        `title=${escapeFfMetaValue(safeChapTitle)}`
      );
    }
    const { autoMergeShortChapters } = await import('../services/publish_gate');
    const validMergedChapters = autoMergeShortChapters(renderedChapters, 10);
    const isoLang3 = 'hin';

    // Write accurate synced .srt closed-caption file alongside the MP4
    const srtFileName = `${jobId}.srt`;
    const srtAbsPath = path.join(config.generatedDir, srtFileName);
    const formatSrtTime = (sec: number): string => {
      const safe = Math.max(0, sec);
      const hrs = Math.floor(safe / 3600);
      const mins = Math.floor((safe % 3600) / 60);
      const secs = Math.floor(safe % 60);
      const ms = Math.round((safe - Math.floor(safe)) * 1000);
      const p2 = (n: number) => String(n).padStart(2, '0');
      const p3 = (n: number) => String(n).padStart(3, '0');
      return `${p2(hrs)}:${p2(mins)}:${p2(secs)},${p3(ms)}`;
    };
    try {
      const srtCues: string[] = [];
      let cueIdx = 1;
      for (let si = 0; si < matchedScenes.length; si++) {
        const scene = matchedScenes[si];
        const schedItem = xfadeSchedule.items[si];
        const spokenLine = pickSceneNarration(scene, si) || pickSceneCaption(scene, si);
        if (!spokenLine.trim()) continue;
        const beats = splitCaptionIntoBeats(spokenLine, isLandscape ? 8 : 5, 64);
        const effBeats = beats.length > 0 ? beats : [spokenLine.trim()];
        const wb = sceneWordBoundaries[si];
        const aligned = alignCaptionBeatsToWordBoundaries(
          effBeats,
          wb?.boundaries || [],
          wb?.leadingTrimSec || 0,
          Math.max(1.2, sceneVoiceDurations[si] || schedItem.clipDurSec),
          0
        );
        const globalBase = schedItem.voiceStartGlobalSec;
        for (let bi = 0; bi < effBeats.length; bi++) {
          const win = aligned[bi];
          const startS = globalBase + (win ? win.startSec : (bi / effBeats.length) * sceneVoiceDurations[si]);
          const endS = globalBase + (win ? win.endSec : ((bi + 1) / effBeats.length) * sceneVoiceDurations[si]);
          srtCues.push(
            `${cueIdx++}\n${formatSrtTime(startS)} --> ${formatSrtTime(Math.max(startS + 0.4, endS))}\n${effBeats[bi].trim()}\n`
          );
        }
      }
      if (srtCues.length > 0) {
        fs.writeFileSync(srtAbsPath, srtCues.join('\n'), 'utf-8');
      }
    } catch {
      warnings.push('srt_export_skipped');
    }

    fs.writeFileSync(chaptersMetaPath, chapterMetaLines.join('\n') + '\n', 'utf-8');

    // 6. Mux final broadcast-quality MP4 with exact A/V sync, AAC-LC 384k, language tag, chapters & cover JPG
    const fileName = `${jobId}.mp4`;
    const outAbsPath = path.join(config.generatedDir, fileName);
    const hasCoverForEmbed = fs.existsSync(coverAbsPath);
    const metaInputIdx = hasCoverForEmbed ? 3 : 2;
    const baseMuxArgs = [
      '-y',
      '-v',
      'error',
      '-threads',
      '2',
      '-i',
      videoOnlyPath,
      '-i',
      finalAudioWav,
      ...(hasCoverForEmbed ? ['-i', coverAbsPath] : []),
      '-i',
      chaptersMetaPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      ...(hasCoverForEmbed ? ['-map', '2:v:0'] : []),
      '-map_metadata',
      String(metaInputIdx),
      '-map_chapters',
      String(metaInputIdx),
      '-c:v:0',
      'copy',
      ...(hasCoverForEmbed ? ['-c:v:1', 'copy', '-disposition:v:1', 'attached_pic'] : []),
      '-c:a',
      'aac',
      '-b:a',
      '384k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-t',
      visualDuration.toFixed(3),
      '-metadata',
      `title=${escapeFfMeta(blueprint.title)}`,
      '-metadata',
      `artist=${escapeFfMeta(params.brandWordmark || 'Finance ki files')}`,
      '-metadata',
      `comment=${escapeFfMeta(`${blueprint.epic} | ${blueprint.sourceRef || ''}`)}`,
      '-metadata:s:a:0',
      `language=${isoLang3}`,
      '-metadata:s:d:0',
      `language=${isoLang3}`,
      '-movflags',
      '+faststart',
      outAbsPath,
    ];
    try {
      await runFfmpeg(baseMuxArgs, 'final_mux');
    } catch (muxErr) {
      if (!hasCoverForEmbed) throw muxErr;
      // Fallback safely without attached_pic if container rejected MJPEG stream
      await runFfmpeg(
        [
          '-y', '-v', 'error', '-threads', '2',
          '-i', videoOnlyPath, '-i', finalAudioWav, '-i', chaptersMetaPath,
          '-map', '0:v:0', '-map', '1:a:0',
          '-map_metadata', '2', '-map_chapters', '2',
          '-c:v', 'copy', '-af', 'apad', '-c:a', 'aac', '-b:a', '384k', '-ar', '48000', '-ac', '2',
          '-t', visualDuration.toFixed(3),
          '-metadata', `title=${escapeFfMeta(blueprint.title)}`,
          '-metadata', `artist=${escapeFfMeta(params.brandWordmark || 'Finance ki files')}`,
          '-metadata', `comment=${escapeFfMeta(`${blueprint.epic} | ${blueprint.sourceRef || ''}`)}`,
          '-metadata:s:a:0', `language=${isoLang3}`,
          '-movflags', '+faststart',
          outAbsPath,
        ],
        'final_mux_fallback'
      );
    }

    const stat = fs.statSync(outAbsPath);
    const contactSheetFileName = `${jobId}_contact.jpg`;
    const contactSheetAbsPath = path.join(config.generatedDir, contactSheetFileName);
    const contactSheetCreated = !isFastMode
      ? await generateContactSheetJpg(outAbsPath, contactSheetAbsPath, { cols: 4, rows: 3, width: outW })
      : false;

    const flatTimelineBeats = episodeTimelineBeats.flat().sort((a, b) => a.startSec - b.startSec);
    const assetAudit = auditVisualTimeline(
      flatTimelineBeats,
      xfadeSchedule.totalVisualDurSec,
      blueprint.assetBudgetPolicy
    );
    const assetAuditMarkdown = formatAssetAuditMarkdown(assetAudit);

    const qaGate = await runPostRenderMp4QaGate(
      outAbsPath,
      { width: outW, height: outH },
      {
        fastCheck: isFastMode,
        duckedBgmMeanDb: audioMixMeta.duckedBgmMeanDb ?? null,
        duckedBgmMaxDb: audioMixMeta.duckedBgmMaxDb ?? null,
        overlayBoxes: sceneOverlayBoxes.flat(),
        captionBadgePairs: sceneCaptionPolarityPairs.flat(),
        outroDurationSec: outroApplied ? outroDurSec : 0,
        contactSheetPath: contactSheetCreated ? contactSheetAbsPath : null,
        contactSheetCols: 4,
        contactSheetRows: 3,
        assetAudit,
        thumbnailApproved,
      }
    );
    for (const w of qaGate.warnings) {
      if (w && !warnings.includes(w)) warnings.push(w);
    }
    if (!qaGate.passed) {
      throw new Error(`Post-render Auto QA Gate failed: ${qaGate.blockers.join(' | ')}`);
    }
    const probe = qaGate.metrics;
    const totalDuration = probe.containerDurationSec || (await probeAudioDurationSec(outAbsPath));

    const avgSceneDurationSec = clipPaths.length > 0 ? Number((totalDuration / clipPaths.length).toFixed(1)) : 0;
    const isFreeFallbackTts = /^(edge_neural|google_tts)/i.test(String(voiceProviderUsed || ''));
    const policyRisks: string[] = [];
    if (builtinAssetScenes > 0) {
      policyRisks.push(
        `${builtinAssetScenes}/${clipPaths.length} scenes used built-in stock images (fin_builtin_*). Generate unique Flux images to avoid YouTube repetitious-content flags.`
      );
    }
    if (isFastMode) {
      policyRisks.push('Rendered in fast static-frame mode. Use standard/cinematic mode with motion before uploading to YouTube.');
    }
    if (avgSceneDurationSec > 20) {
      policyRisks.push(`Average scene duration is ${avgSceneDurationSec}s (>20s). Add more visual beats or sub-scenes to boost retention.`);
    }
    if (isFreeFallbackTts && !useCustomVoice) {
      policyRisks.push(`Voice used free backup TTS (${voiceProviderUsed}) instead of your custom TTS API or uploaded voiceover.`);
    }
    for (const r of policyRisks) {
      if (!warnings.includes(r)) warnings.push(r);
    }

    await db.run(
      `UPDATE render_jobs
       SET status = 'COMPLETED',
           progress = 100,
           output_path = ?,
           validation_report = ?::jsonb,
           completed_at = NOW()
       WHERE job_id = ?`,
      outAbsPath,
      JSON.stringify({
        scriptId: params.scriptId,
        durationSec: totalDuration,
        videoDurationSec: probe.videoDurationSec,
        audioDurationSec: probe.audioDurationSec,
        avSyncDeltaSec: probe.avSyncDeltaSec,
        audioStreams: probe.audioStreams,
        sizeBytes: stat.size,
        sceneCount: clipPaths.length,
        voiceProviderUsed,
        voiceName,
        fallbackUsed,
        warnings,
        musicEnabled,
        sfxEnabled,
        renderMode,
        width: probe.width,
        height: probe.height,
        resolution: `${probe.width}x${probe.height}`,
        outputResolution: `${probe.width}x${probe.height}`,
        renderTemplateId: template.id,
        renderTemplateName: template.name,
        templateSelectionMode: effectiveTemplateSelectionMode,
        templateMatchScore: templatePick.matchScore,
        templateMatchReason: templatePick.matchReason,
        captionStyle: template.captionStyle,
        frameMode: template.frameMode,
        textureMode: template.textureMode,
        headerStyle: template.headerStyle,
        progressBarStyle: template.progressBarStyle,
        thumbnailVariant: template.thumbnailVariant,
        templatePoolReset: templatePick.poolReset,
        templateSkippedCount: templatePick.skippedCount,
        bgmTrackFile: audioMixMeta.bgmTrackFile,
        bgmStartOffsetSec: audioMixMeta.bgmStartOffsetSec,
        bgmToneProfile: audioMixMeta.bgmToneProfile,
        duckedBgmMeanDb: audioMixMeta.duckedBgmMeanDb ?? null,
        duckedBgmMaxDb: audioMixMeta.duckedBgmMaxDb ?? null,
        sfxMixedCount: audioMixMeta.sfxMixedCount ?? 0,
        sfxVariantsUsed: audioMixMeta.sfxVariantsUsed ?? 0,
        openingType: openingPick.openingType,
        brandThemeId: activeBrandTheme.id,
        motionProfile: activeMotionProfile.id,
        sfxPackId: activeSfxPackId,
        accentTrim: activeAccentTrim,
        chapterModes: sceneChapterModes,
        beatTagsDetected: episodeScriptTags,
        patternInterrupt: patternInterruptPlan,
        filmGrainVignetteApplied: !isFastMode,
        dynamicPacingBeats: dynamicPacingBeatsCount,
        numberPopOverlays: numberPopOverlaysCount,
        splitComparisonCards: splitComparisonCardsCount,
        maxStaticHoldSec: probe.maxStaticHoldSec ?? null,
        overlayCollisions: probe.overlayCollisions ?? 0,
        captionPolarityMismatches: probe.captionPolarityMismatches ?? 0,
        contactSheetDuplicateClusters: probe.contactSheetDuplicateClusters ?? [],
        assetAudit,
        assetAuditMarkdown,
        outroVariant: outroMeta.variant,
        outroDurationSec: outroApplied ? outroDurSec : 0,
        outroCtaLabel: outroMeta.ctaButtonLabel,
        outroDisclaimerVariant: outroMeta.disclaimerIndex,
        fps,
        coverFileName: fs.existsSync(coverAbsPath) ? coverFileName : null,
        contactSheetFileName: contactSheetCreated ? contactSheetFileName : null,
        srtFileName: fs.existsSync(srtAbsPath) ? srtFileName : null,
        thumbnailStyleId: thumbnailStyleIdUsed,
        codec: probe.videoCodec
          ? `${probe.videoCodec} (${probe.videoProfile || 'High'}, BT.709)`
          : 'h264 (High, BT.709)',
        audioCodec: probe.audioCodec ? `${probe.audioCodec} 48kHz stereo (target 384k)` : 'aac 48kHz stereo (target 384k)',
        youtubePolicyAudit: {
          monetizationReady: policyRisks.length === 0,
          riskLevel: policyRisks.length >= 2 ? 'high' : policyRisks.length === 1 ? 'medium' : 'low',
          builtinAssetScenes,
          customAssetScenes,
          avgSceneDurationSec,
          isFastStaticMode: isFastMode,
          usedFreeFallbackTts: isFreeFallbackTts && !useCustomVoice,
          risks: policyRisks,
        },
        renderedChapters: validMergedChapters.length >= 3 ? validMergedChapters : renderedChapters,
        preRenderQa: {
          fixes: preQa.fixes,
          warnings: preQa.warnings,
          blockers: preQa.blockers,
          estimatedDurationSec: preQa.estimatedDurationSec,
          recommendedDurationBucket: preQa.recommendedDurationBucket,
        },
        qaGate,
      }),
      jobId
    );

    await updateRenderManifestStatus(db, jobId, 'COMPLETED', {
      bgmTrackId: audioMixMeta.bgmTrackFile || activeBgmTrackId,
      brollAssetKeys: Array.from(usedAssetKeysForQa),
    });

    await db.run(
      `UPDATE mb_scripts
       SET video_path = ?, render_job_id = ?, status = 'rendered', updated_at = NOW()
       WHERE id = ?`,
      outAbsPath,
      jobId,
      params.scriptId
    );

    const fileHash = crypto.createHash('sha256').update(`${jobId}:${stat.size}:${stat.mtimeMs}`).digest('hex');
    await db
      .run(
        `INSERT INTO media_assets (asset_type, title, file_path, file_hash, metadata)
         VALUES ('video_mp4', ?, ?, ?, ?::jsonb)`,
        params.blueprint.title,
        outAbsPath,
        fileHash,
        JSON.stringify({
          jobId,
          scriptId: params.scriptId,
          source: 'arth_rahasya_studio',
          aspectRatio,
          width: outW,
          height: outH,
          sizeBytes: stat.size,
          validation: {
            width: outW,
            height: outH,
            durationSec: totalDuration,
            fileSizeBytes: stat.size,
          },
        })
      )
      .catch(() => undefined);

    // Keep disk usage bounded across hundreds of videos by pruning older superseded renders for this script
    await pruneSupersededRendersForScript(db, params.scriptId).catch(() => undefined);

    return {
      renderJobId: jobId,
      outputPath: outAbsPath,
      fileName,
      durationSec: totalDuration,
      sizeBytes: stat.size,
      voiceProviderUsed,
      voiceName,
      fallbackUsed,
      warnings,
      musicEnabled,
      sfxEnabled,
      sceneCount: clipPaths.length,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await updateRenderManifestStatus(db, jobId, 'FAILED');
    await db.run(
      `UPDATE render_jobs SET status = 'FAILED', error_message = ?, completed_at = NOW() WHERE job_id = ?`,
      msg.slice(0, 800),
      jobId
    );
    throw err;
    } finally {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
}

/**
 * Ensures production-scale indexes exist on documentary tables so lookups remain fast at 1,000+ stories.
 */
export async function ensureMbScaleIndexes(db: AppDb): Promise<void> {
  const stmts = [
    `CREATE INDEX IF NOT EXISTS idx_mb_scripts_story_id ON mb_scripts (story_id)`,
    `CREATE INDEX IF NOT EXISTS idx_mb_scripts_updated_at ON mb_scripts (updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_mb_visual_assets_script_id ON mb_visual_assets (script_id)`,
    `CREATE INDEX IF NOT EXISTS idx_render_jobs_type_status ON render_jobs (job_type, status, id DESC)`,
    `ALTER TABLE render_jobs ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE render_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 2`,
    `ALTER TABLE render_jobs ADD COLUMN IF NOT EXISTS lease_owner TEXT`,
    `ALTER TABLE render_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ`,
  ];
  for (const sql of stmts) {
    try {
      await db.exec(sql);
    } catch {
      // non-fatal if table not initialized yet
    }
  }
  await ensureRenderManifestTable(db);
}

/**
 * Recovers queued & interrupted mb_rahasya_video jobs on server boot so large multi-story
 * render batches resume seamlessly across restarts instead of losing queued work.
 */
export async function recoverMbRahasyaRenderJobsOnBoot(db: AppDb): Promise<number> {
  await ensureMbScaleIndexes(db);

  // Mark jobs that already exhausted max attempts as FAILED
  await db.run(
    `UPDATE render_jobs
     SET status = 'FAILED',
         error_message = 'Interrupted by server restart after max recovery attempts — safe to re-render.',
         completed_at = COALESCE(completed_at, NOW())
     WHERE job_type = 'mb_rahasya_video'
       AND status IN ('PENDING', 'QUEUED', 'RUNNING')
       AND COALESCE(attempts, 0) >= COALESCE(max_attempts, 2)`
  );

  // Reset attempt-eligible interrupted RUNNING/PENDING jobs back to QUEUED
  await db.run(
    `UPDATE render_jobs
     SET status = 'QUEUED',
         progress = 2,
         error_message = NULL,
         locked_until = NULL
     WHERE job_type = 'mb_rahasya_video'
       AND status IN ('PENDING', 'RUNNING')
       AND COALESCE(attempts, 0) < COALESCE(max_attempts, 2)`
  );

  const pendingRows = await db.all<{
    job_id: string;
    input_manifest: string;
    brand_group_id: number | null;
  }>(
    `SELECT job_id, input_manifest, brand_group_id
     FROM render_jobs
     WHERE job_type = 'mb_rahasya_video'
       AND status = 'QUEUED'
     ORDER BY id ASC
     LIMIT 250`
  );

  let requeued = 0;
  for (const r of pendingRows) {
    let manifest: Record<string, unknown> = {};
    try {
      manifest =
        typeof r.input_manifest === 'string'
          ? (JSON.parse(r.input_manifest) as Record<string, unknown>)
          : ((r.input_manifest as Record<string, unknown>) || {});
    } catch {
      manifest = {};
    }

    const scriptId = Number(manifest.scriptId || 0);
    if (!Number.isInteger(scriptId) || scriptId <= 0) {
      await db.run(
        `UPDATE render_jobs SET status = 'FAILED', error_message = 'Missing scriptId in manifest.', completed_at = NOW() WHERE job_id = ?`,
        r.job_id
      );
      continue;
    }

    const scriptRow = await db.get<Record<string, unknown>>(
      `SELECT id, title, epic, pillar, hook_mood, selected_hook_index, theme_id, voice_provider, audio_path, script_json
       FROM mb_scripts WHERE id = ? LIMIT 1`,
      scriptId
    );
    if (!scriptRow) {
      await db.run(
        `UPDATE render_jobs SET status = 'FAILED', error_message = 'Source script deleted before render recovery.', completed_at = NOW() WHERE job_id = ?`,
        r.job_id
      );
      continue;
    }

    let rawBlueprint: MBScriptBlueprint;
    try {
      rawBlueprint =
        typeof scriptRow.script_json === 'string'
          ? (JSON.parse(scriptRow.script_json) as MBScriptBlueprint)
          : (scriptRow.script_json as MBScriptBlueprint);
    } catch {
      rawBlueprint = { scenes: [] } as unknown as MBScriptBlueprint;
    }

    const rawHooks = rawBlueprint.hooks || [];
    const requestedHook =
      typeof manifest.selectedHookIndex === 'number'
        ? manifest.selectedHookIndex
        : Number(scriptRow.selected_hook_index ?? rawBlueprint.selectedHookIndex ?? 0);
    const safeHookIdx =
      rawHooks.length > 0 ? Math.max(0, Math.min(rawHooks.length - 1, requestedHook)) : 0;
    const activeHook = rawHooks[safeHookIdx];
    const shouldReplaceScene1 = inferHookMode(rawBlueprint) !== 'prepend';
    const aspectRatio: MBVideoAspectRatio =
      manifest.aspectRatio === '9:16' || rawBlueprint.aspectRatio === '9:16' ? '9:16' : '16:9';
    const renderMode: MBRenderMode =
      manifest.renderMode === 'fast'
        ? 'fast'
        : manifest.renderMode === 'cinema_720'
          ? 'cinema_720'
          : 'cinema';

    const renderBlueprint: MBScriptBlueprint = {
      ...rawBlueprint,
      aspectRatio,
      selectedHookIndex: safeHookIdx,
      hookMood: activeHook?.mood || rawBlueprint.hookMood || String(scriptRow.hook_mood || ''),
      scenes: (rawBlueprint.scenes || []).map((s, idx) =>
        idx === 0 && activeHook && shouldReplaceScene1
          ? {
              ...s,
              narrationLine: activeHook.spokenLine || s.narrationLine,
              narrationDevanagari: activeHook.spokenDevanagari || activeHook.spokenLine || s.narrationDevanagari,
              narrationHinglish: activeHook.spokenHinglish || s.narrationHinglish,
              onScreenCaption: activeHook.onScreenText || s.onScreenCaption,
              onScreenCaptionHinglish: activeHook.onScreenTextHinglish || s.onScreenCaptionHinglish,
              captionHighlightWords: activeHook.highlightWords?.length
                ? activeHook.highlightWords
                : s.captionHighlightWords,
            }
          : s
      ),
    };

    const customVoicePath =
      scriptRow.audio_path && fs.existsSync(String(scriptRow.audio_path)) ? String(scriptRow.audio_path) : null;
    const voiceProvider = (manifest.voiceProvider || scriptRow.voice_provider || 'edge_neural_madhur') as MBVoiceId;
    const templateId = String(manifest.requestedTemplateId || 'auto');

    await db.run(
      `UPDATE render_jobs SET attempts = COALESCE(attempts, 0) + 1 WHERE job_id = ?`,
      r.job_id
    );

    requeued += 1;
    const jobId = r.job_id;
    void workerPool
      .runInLane('render', async () => {
        await renderMbRahasyaVideo(db, {
          jobId,
          scriptId,
          blueprint: renderBlueprint,
          aspectRatio,
          renderMode,
          templateId,
          voiceProvider,
          narrationStyle: (manifest.narrationStyle as MBNarrationStyleId | undefined) || 'epic_mystery',
          customStylePrompt: typeof manifest.customStylePrompt === 'string' ? manifest.customStylePrompt : undefined,
          customVoicePath,
          musicEnabled: typeof manifest.musicEnabled === 'boolean' ? manifest.musicEnabled : undefined,
          musicVolume: typeof manifest.musicVolume === 'number' ? manifest.musicVolume : undefined,
          sfxEnabled: typeof manifest.sfxEnabled === 'boolean' ? manifest.sfxEnabled : undefined,
          brandWordmark: typeof manifest.brandWordmark === 'string' ? manifest.brandWordmark : undefined,
          brandHandle: typeof manifest.brandHandle === 'string' ? manifest.brandHandle : undefined,
          brandGroupId:
            typeof manifest.brandGroupId === 'number'
              ? manifest.brandGroupId
              : r.brand_group_id ?? undefined,
        });
      })
      .catch(async (err) => {
        try {
          await db.run(
            `UPDATE render_jobs
             SET status = 'FAILED',
                 error_message = COALESCE(error_message, ?),
                 completed_at = COALESCE(completed_at, NOW())
             WHERE job_id = ? AND status IN ('PENDING', 'QUEUED', 'RUNNING', 'RETRYING')`,
            (err instanceof Error ? err.message : 'Recovered render job failed.').slice(0, 800),
            jobId
          );
        } catch {
          // ignore
        }
      });
  }

  return requeued;
}
