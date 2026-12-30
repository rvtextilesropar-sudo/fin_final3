import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AppDb } from '../db/app_db';
import { DOC_RENDER_TEMPLATE_MAP } from '../../shared/docRenderTemplates';
import type { MBScriptBlueprint } from '../../shared/mbRahasyaTypes';

export interface MbPatternAlert {
  id: string;
  severity: 'high' | 'medium' | 'low';
  dimension: 'audio' | 'outro' | 'visual_assets' | 'template' | 'prompts' | 'pacing' | 'metadata';
  title: string;
  detail: string;
  recommendation: string;
}

export interface MbDistributionBucket {
  key: string;
  count: number;
  sharePct: number;
}

export interface MbScannedVideoItem {
  scriptId: number;
  jobId: string | null;
  title: string;
  epic: string;
  pillar: string;
  durationSec: number;
  sceneCount: number;
  renderTemplateId: string;
  frameMode: string;
  captionStyle: string;
  headerStyle: string;
  bgmTrackFile: string;
  bgmStartOffsetSec: number | null;
  bgmToneProfile: string;
  outroVariant: string;
  outroDurationSec: number | null;
  voiceProvider: string;
  ctaLine: string;
  statusLabel: 'rendered' | 'draft';
  warningsCount: number;
}

export interface MbUniquenessReport {
  scannedAt: string;
  totalScripts: number;
  totalRenderedVideos: number;
  divergenceScore: number; // 0-100 (100 = highest uniqueness)
  riskLevel: 'low' | 'medium' | 'high';
  dimensions: {
    templateSpread: {
      unique: number;
      total: number;
      score: number;
      distribution: MbDistributionBucket[];
    };
    frameModeSpread: {
      unique: number;
      total: number;
      distribution: MbDistributionBucket[];
    };
    captionStyleSpread: {
      unique: number;
      total: number;
      distribution: MbDistributionBucket[];
    };
    bgmSpread: {
      unique: number;
      total: number;
      score: number;
      topSharePct: number;
      topTrack: string | null;
      uniqueStartOffsets: number;
      distribution: MbDistributionBucket[];
    };
    outroSpread: {
      uniqueVariants: number;
      uniqueDurations: number;
      minDurationSec: number | null;
      maxDurationSec: number | null;
      score: number;
      distribution: MbDistributionBucket[];
    };
    visualUniqueness: {
      totalSceneAssetsChecked: number;
      uniqueAssetHashes: number;
      duplicateAssetFiles: number;
      builtinFallbackCount: number;
      duplicatePromptCount: number;
      score: number;
    };
    voiceAndPacing: {
      uniqueVoiceProviders: number;
      uniqueCtaCount: number;
      sceneDurationMinSec: number | null;
      sceneDurationMaxSec: number | null;
      score: number;
    };
  };
  alerts: MbPatternAlert[];
  videos: MbScannedVideoItem[];
}

export interface ScannerInputScript {
  scriptId: number;
  title: string;
  epic: string;
  pillar: string;
  voiceProvider: string;
  blueprint: MBScriptBlueprint;
  renderJobId: string | null;
  report: Record<string, unknown> | null;
}

export interface ScannerInputAssetHash {
  assetKey: string;
  sha256: string | null;
  isBuiltin: boolean;
}

function buildDistribution(values: string[]): MbDistributionBucket[] {
  const clean = values.map((v) => v.trim()).filter(Boolean);
  if (clean.length === 0) return [];
  const counts = new Map<string, number>();
  for (const v of clean) {
    counts.set(v, (counts.get(v) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => ({
      key,
      count,
      sharePct: Math.round((count / clean.length) * 100),
    }));
}

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function parseJsonObj<T>(val: unknown, fallback: T): T {
  if (val && typeof val === 'object') return val as T;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function computePatternDivergenceReport(params: {
  scripts: ScannerInputScript[];
  assetHashes: ScannerInputAssetHash[];
  scannedAt?: string;
}): MbUniquenessReport {
  const { scripts, assetHashes } = params;
  const alerts: MbPatternAlert[] = [];

  const videos: MbScannedVideoItem[] = scripts.map((sc) => {
    const rpt = sc.report || {};
    const bpExtra = sc.blueprint as unknown as Record<string, unknown>;
    const templateId = String(rpt.renderTemplateId || bpExtra?.renderTemplateId || 'unassigned');
    const tmplDef = DOC_RENDER_TEMPLATE_MAP[templateId];
    const frameMode = String(rpt.frameMode || tmplDef?.frameMode || 'unknown');
    const captionStyle = String(rpt.captionStyle || tmplDef?.captionStyle || 'unknown');
    const headerStyle = String(rpt.headerStyle || tmplDef?.headerStyle || 'unknown');
    const bgmTrackFile = String(rpt.bgmTrackFile || (rpt.musicEnabled === false ? 'disabled' : 'legacy_untracked'));
    const bgmStartOffsetSec =
      typeof rpt.bgmStartOffsetSec === 'number' && Number.isFinite(rpt.bgmStartOffsetSec)
        ? Number(rpt.bgmStartOffsetSec)
        : null;
    const bgmToneProfile = String(rpt.bgmToneProfile || 'standard');
    const outroVariant = String(rpt.outroVariant || (sc.renderJobId ? 'classic_vault' : 'pending'));
    const outroDurationSec =
      typeof rpt.outroDurationSec === 'number' && Number.isFinite(rpt.outroDurationSec)
        ? Number(rpt.outroDurationSec)
        : sc.renderJobId
          ? 3.2
          : null;
    const durationSec = typeof rpt.durationSec === 'number' ? Number(rpt.durationSec) : 0;
    const sceneCount =
      typeof rpt.sceneCount === 'number' ? Number(rpt.sceneCount) : sc.blueprint.scenes?.length || 0;
    const voiceProvider = String(rpt.voiceProviderUsed || sc.voiceProvider || 'unknown');
    const warningsCount = Array.isArray(rpt.warnings) ? rpt.warnings.length : 0;
    const ctaLine = String(sc.blueprint.ctaLoopLine || sc.blueprint.ctaLoopLineHinglish || '').trim();

    return {
      scriptId: sc.scriptId,
      jobId: sc.renderJobId,
      title: sc.title,
      epic: sc.epic,
      pillar: sc.pillar,
      durationSec,
      sceneCount,
      renderTemplateId: templateId,
      frameMode,
      captionStyle,
      headerStyle,
      bgmTrackFile,
      bgmStartOffsetSec,
      bgmToneProfile,
      outroVariant,
      outroDurationSec,
      voiceProvider,
      ctaLine,
      statusLabel: sc.renderJobId && rpt && Object.keys(rpt).length > 0 ? 'rendered' : 'draft',
      warningsCount,
    };
  });

  const renderedVideos = videos.filter((v) => v.statusLabel === 'rendered');
  const analysisSet = renderedVideos.length > 0 ? renderedVideos : videos;
  const n = Math.max(1, analysisSet.length);

  // 1. Template, frame mode & caption distribution
  const templateDist = buildDistribution(analysisSet.map((v) => v.renderTemplateId).filter((t) => t !== 'unassigned'));
  const frameModeDist = buildDistribution(analysisSet.map((v) => v.frameMode).filter((t) => t !== 'unknown'));
  const captionStyleDist = buildDistribution(analysisSet.map((v) => v.captionStyle).filter((t) => t !== 'unknown'));

  const expectedTemplateUnique = Math.min(analysisSet.length, 12);
  const templateRatio = expectedTemplateUnique > 0 ? Math.min(1, templateDist.length / expectedTemplateUnique) : 1;
  const frameDiversityBonus = Math.min(1, frameModeDist.length / Math.min(analysisSet.length, 4));
  const captionDiversityBonus = Math.min(1, captionStyleDist.length / Math.min(analysisSet.length, 5));
  const templateScore =
    renderedVideos.length === 0
      ? 100
      : clamp100(templateRatio * 65 + frameDiversityBonus * 20 + captionDiversityBonus * 15);

  if (renderedVideos.length >= 3 && templateDist.length < Math.min(renderedVideos.length, 3)) {
    alerts.push({
      id: 'template_clustering',
      severity: 'medium',
      dimension: 'template',
      title: 'Render Template Clustering',
      detail: `Only ${templateDist.length} visual templates used across ${renderedVideos.length} rendered videos.`,
      recommendation: 'Set template selector to Auto-Rotate or diversify template selection across renders.',
    });
  }

  // 2. BGM track clustering & start-offset entropy
  const bgmValues = renderedVideos
    .map((v) => v.bgmTrackFile)
    .filter((b) => b && b !== 'disabled');
  const bgmDist = buildDistribution(bgmValues);
  const topBgm = bgmDist[0] || null;
  const knownOffsets = renderedVideos
    .map((v) => v.bgmStartOffsetSec)
    .filter((o): o is number => o !== null);
  const uniqueOffsets = new Set(knownOffsets.map((o) => o.toFixed(2))).size;

  let bgmScore = 100;
  if (renderedVideos.length >= 2) {
    const legacyUntrackedCount = renderedVideos.filter((v) => v.bgmTrackFile === 'legacy_untracked').length;
    if (legacyUntrackedCount === renderedVideos.length) {
      bgmScore = 50;
      alerts.push({
        id: 'bgm_untracked_legacy',
        severity: 'medium',
        dimension: 'audio',
        title: 'BGM Fingerprint Tracking Missing on Legacy Renders',
        detail: `${legacyUntrackedCount} videos were rendered before per-episode BGM tracking & start-offset seek were enabled.`,
        recommendation: 'Re-render videos to apply anti-repeat BGM track selection, seek offsets, and acoustic profile tilt.',
      });
    } else {
      const topShare = topBgm ? topBgm.sharePct : 0;
      const trackCoverage = Math.min(1, bgmDist.filter((d) => d.key !== 'legacy_untracked').length / Math.min(bgmValues.length, 5));
      const offsetSpread = knownOffsets.length > 0 ? Math.min(1, uniqueOffsets / Math.min(knownOffsets.length, 6)) : 0;
      const clusterPenalty = topShare > 40 ? ((topShare - 40) / 60) * 45 : 0;
      bgmScore = clamp100(trackCoverage * 55 + offsetSpread * 45 - clusterPenalty);

      if (topBgm && bgmValues.length >= 4 && topBgm.sharePct >= 50) {
        alerts.push({
          id: 'bgm_track_dominance',
          severity: 'high',
          dimension: 'audio',
          title: 'Single BGM Track Dominance',
          detail: `"${topBgm.key}" appears in ${topBgm.count}/${bgmValues.length} renders (${topBgm.sharePct}%), creating a repeatable audio pattern.`,
          recommendation: 'Re-render affected videos using diversified top-N BGM rotation and per-episode start offsets.',
        });
      } else if (renderedVideos.length >= 3 && uniqueOffsets <= 1) {
        alerts.push({
          id: 'bgm_static_start',
          severity: 'medium',
          dimension: 'audio',
          title: 'Uniform BGM Start Timestamp',
          detail: 'All rendered videos begin their background music at 0.00s, producing matching opening audio waveforms.',
          recommendation: 'Re-render with deterministic per-episode BGM seek offsets enabled.',
        });
      }
    }
  }

  // 3. Outro end-card layout & duration variation
  const outroDist = buildDistribution(renderedVideos.map((v) => v.outroVariant).filter((v) => v !== 'pending'));
  const outroDurations = renderedVideos
    .map((v) => v.outroDurationSec)
    .filter((d): d is number => d !== null && d > 0);
  const uniqueOutroDurations = new Set(outroDurations.map((d) => d.toFixed(2))).size;
  const minOutroDur = outroDurations.length > 0 ? Math.min(...outroDurations) : null;
  const maxOutroDur = outroDurations.length > 0 ? Math.max(...outroDurations) : null;

  let outroScore = 100;
  if (renderedVideos.length >= 2) {
    const layoutRatio = Math.min(1, outroDist.length / Math.min(renderedVideos.length, 5));
    const durRatio = Math.min(1, uniqueOutroDurations / Math.min(renderedVideos.length, 4));
    outroScore = clamp100(layoutRatio * 60 + durRatio * 40);

    if (outroDist.length === 1 && uniqueOutroDurations <= 1) {
      alerts.push({
        id: 'identical_outro_card',
        severity: 'high',
        dimension: 'outro',
        title: 'Identical Outro End Card Across All Videos',
        detail: `All ${renderedVideos.length} videos use the same outro layout ("${outroDist[0]?.key || 'classic_vault'}") at a fixed ${(minOutroDur ?? 3.2).toFixed(2)}s duration.`,
        recommendation: 'Re-render episodes so the 5 outro layouts, 5 Hindi CTA phrasings, and 2.6s–3.8s durations rotate cleanly.',
      });
    } else if (outroDist.length < Math.min(renderedVideos.length, 3)) {
      alerts.push({
        id: 'low_outro_variance',
        severity: 'medium',
        dimension: 'outro',
        title: 'Limited Outro Layout Diversity',
        detail: `Only ${outroDist.length} outro layout variant(s) detected across ${renderedVideos.length} videos.`,
        recommendation: 'Re-render remaining legacy episodes to pick up all 5 diversified outro compositions.',
      });
    }
  }

  // 4. Visual assets (physical duplicate PNG hashes, builtin fallbacks, Shot B fallback prompt repeats)
  const validHashes = assetHashes.filter((a) => Boolean(a.sha256)).map((a) => a.sha256 as string);
  const uniqueHashes = new Set(validHashes).size;
  const duplicateAssetFiles = Math.max(0, validHashes.length - uniqueHashes);

  let builtinFallbackCount = 0;
  const shotBPromptCounts = new Map<string, number>();
  for (const sc of scripts) {
    const thumbKey = String(sc.blueprint.thumbnailConcept?.imageAssetKey || '');
    if (thumbKey.startsWith('fin_builtin_')) builtinFallbackCount++;
    for (const beat of sc.blueprint.scenes || []) {
      if ((beat.imageAssetKey || '').startsWith('fin_builtin_')) builtinFallbackCount++;
      if ((beat.secondaryImageAssetKey || '').startsWith('fin_builtin_')) builtinFallbackCount++;
      const pB = String(beat.secondaryImagePrompt || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pB.length >= 24) {
        shotBPromptCounts.set(pB, (shotBPromptCounts.get(pB) || 0) + 1);
      }
    }
  }
  const duplicatePromptCount = Array.from(shotBPromptCounts.values()).reduce(
    (sum, cnt) => (cnt > 1 ? sum + (cnt - 1) : sum),
    0
  );

  const visualPenalty = duplicateAssetFiles * 12 + builtinFallbackCount * 10 + duplicatePromptCount * 4;
  const visualScore = clamp100(100 - visualPenalty);

  if (duplicateAssetFiles > 0) {
    alerts.push({
      id: 'duplicate_image_hashes',
      severity: 'high',
      dimension: 'visual_assets',
      title: 'Duplicate PNG Image Bytes Detected',
      detail: `${duplicateAssetFiles} generated asset(s) share an identical SHA-256 checksum across scenes/stories.`,
      recommendation: 'Regenerate duplicate image slots so every scene Shot A/B is byte-unique.',
    });
  }
  if (builtinFallbackCount > 0) {
    alerts.push({
      id: 'builtin_stock_placeholders',
      severity: 'high',
      dimension: 'visual_assets',
      title: 'Built-in Stock Placeholder Assets Still Used',
      detail: `${builtinFallbackCount} scene/thumbnail slot(s) still reference fin_builtin_* placeholders.`,
      recommendation: 'Run custom image generation for pending scripts before publishing.',
    });
  }
  if (duplicatePromptCount > 0) {
    alerts.push({
      id: 'shot_b_prompt_overlap',
      severity: 'low',
      dimension: 'prompts',
      title: 'Shot B Cutaway Prompt Overlap Across Scripts',
      detail: `${duplicatePromptCount} scene Shot B prompt(s) share identical phrasing across stories (visual pixels are still distinct).`,
      recommendation: 'Expanded 45-archetype Shot B pool prevents this on future image generation runs.',
    });
  }

  // 5. Voice, CTA & Pacing Spread
  const uniqueVoiceProviders = new Set(analysisSet.map((v) => v.voiceProvider)).size;
  const uniqueCtaCount = new Set(scripts.map((s) => (s.blueprint.ctaLoopLine || '').trim().toLowerCase()).filter(Boolean)).size;
  const avgSceneDurs = renderedVideos
    .filter((v) => v.durationSec > 0 && v.sceneCount > 0)
    .map((v) => Number((v.durationSec / v.sceneCount).toFixed(2)));
  const minSceneDur = avgSceneDurs.length > 0 ? Math.min(...avgSceneDurs) : null;
  const maxSceneDur = avgSceneDurs.length > 0 ? Math.max(...avgSceneDurs) : null;
  const ctaRatio = scripts.length > 0 ? Math.min(1, uniqueCtaCount / scripts.length) : 1;
  const pacingSpread =
    minSceneDur !== null && maxSceneDur !== null ? Math.min(1, (maxSceneDur - minSceneDur) / 3.0) : 0.7;
  const voiceAndPacingScore = clamp100(ctaRatio * 65 + pacingSpread * 25 + (uniqueVoiceProviders >= 2 ? 10 : 5));

  if (scripts.length >= 3 && ctaRatio < 0.75) {
    alerts.push({
      id: 'cta_line_repetition',
      severity: 'medium',
      dimension: 'metadata',
      title: 'Repeated Outro CTA Copy',
      detail: `Only ${uniqueCtaCount} unique CTA lines found across ${scripts.length} stories.`,
      recommendation: 'Customize ctaLoopLine per episode so spoken & displayed endings vary cleanly.',
    });
  }

  // Weighted composite Divergence Score (0-100)
  const divergenceScore = clamp100(
    templateScore * 0.25 +
      bgmScore * 0.25 +
      outroScore * 0.15 +
      visualScore * 0.25 +
      voiceAndPacingScore * 0.10
  );

  const hasHigh = alerts.some((a) => a.severity === 'high');
  const hasMedium = alerts.some((a) => a.severity === 'medium');
  const riskLevel: 'low' | 'medium' | 'high' =
    hasHigh || divergenceScore < 65 ? 'high' : hasMedium || divergenceScore < 85 ? 'medium' : 'low';

  // Ensure alerts ordered high -> medium -> low
  const sevOrder: Record<MbPatternAlert['severity'], number> = { high: 0, medium: 1, low: 2 };
  alerts.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

  return {
    scannedAt: params.scannedAt || new Date().toISOString(),
    totalScripts: scripts.length,
    totalRenderedVideos: renderedVideos.length,
    divergenceScore,
    riskLevel,
    dimensions: {
      templateSpread: {
        unique: templateDist.length,
        total: analysisSet.length,
        score: templateScore,
        distribution: templateDist,
      },
      frameModeSpread: {
        unique: frameModeDist.length,
        total: analysisSet.length,
        distribution: frameModeDist,
      },
      captionStyleSpread: {
        unique: captionStyleDist.length,
        total: analysisSet.length,
        distribution: captionStyleDist,
      },
      bgmSpread: {
        unique: bgmDist.length,
        total: bgmValues.length,
        score: bgmScore,
        topSharePct: topBgm ? topBgm.sharePct : 0,
        topTrack: topBgm ? topBgm.key : null,
        uniqueStartOffsets: uniqueOffsets,
        distribution: bgmDist,
      },
      outroSpread: {
        uniqueVariants: outroDist.length,
        uniqueDurations: uniqueOutroDurations,
        minDurationSec: minOutroDur,
        maxDurationSec: maxOutroDur,
        score: outroScore,
        distribution: outroDist,
      },
      visualUniqueness: {
        totalSceneAssetsChecked: validHashes.length,
        uniqueAssetHashes: uniqueHashes,
        duplicateAssetFiles,
        builtinFallbackCount,
        duplicatePromptCount,
        score: visualScore,
      },
      voiceAndPacing: {
        uniqueVoiceProviders,
        uniqueCtaCount,
        sceneDurationMinSec: minSceneDur,
        sceneDurationMaxSec: maxSceneDur,
        score: voiceAndPacingScore,
      },
    },
    alerts,
    videos: videos.sort((a, b) => a.scriptId - b.scriptId),
  };
}

export async function generateMbUniquenessReport(db: AppDb): Promise<MbUniquenessReport> {
  const scriptRows = await db.all<Record<string, unknown>>(
    `SELECT id, title, epic, pillar, voice_provider, script_json, render_job_id
     FROM mb_scripts
     ORDER BY id ASC
     LIMIT 500`
  );

  const jobRows = await db.all<Record<string, unknown>>(
    `SELECT job_id, validation_report, input_manifest, completed_at
     FROM render_jobs
     WHERE job_type = 'mb_rahasya_video' AND status = 'COMPLETED'
     ORDER BY id DESC
     LIMIT 500`
  );

  const jobByJobId = new Map<string, Record<string, unknown>>();
  const latestJobByScriptId = new Map<number, { jobId: string; report: Record<string, unknown> }>();
  for (const jr of jobRows) {
    const jid = String(jr.job_id || '');
    const rpt = parseJsonObj<Record<string, unknown>>(jr.validation_report, {});
    const manifest = parseJsonObj<Record<string, unknown>>(jr.input_manifest, {});
    const sid = Number(rpt.scriptId || manifest.scriptId || 0);
    if (jid) jobByJobId.set(jid, rpt);
    if (sid > 0 && !latestJobByScriptId.has(sid)) {
      latestJobByScriptId.set(sid, { jobId: jid, report: rpt });
    }
  }

  const assetRows = await db.all<Record<string, unknown>>(
    `SELECT asset_key, file_path
     FROM mb_visual_assets
     ORDER BY id DESC
     LIMIT 5000`
  );

  const assetHashes: ScannerInputAssetHash[] = [];
  const cwd = process.cwd();
  for (const ar of assetRows) {
    const key = String(ar.asset_key || '');
    const rawPath = String(ar.file_path || '');
    if (!key) continue;
    const isBuiltin = key.startsWith('fin_builtin_');
    if (isBuiltin || !rawPath) {
      assetHashes.push({ assetKey: key, sha256: null, isBuiltin });
      continue;
    }
    const abs = path.isAbsolute(rawPath) ? path.resolve(rawPath) : path.resolve(cwd, rawPath);
    if (!fs.existsSync(abs)) {
      assetHashes.push({ assetKey: key, sha256: null, isBuiltin: false });
      continue;
    }
    try {
      const buf = fs.readFileSync(abs);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      assetHashes.push({ assetKey: key, sha256, isBuiltin: false });
    } catch {
      assetHashes.push({ assetKey: key, sha256: null, isBuiltin: false });
    }
  }

  const scripts: ScannerInputScript[] = scriptRows.map((sr) => {
    const scriptId = Number(sr.id);
    const linkedJobId = sr.render_job_id ? String(sr.render_job_id) : null;
    const latestFromTable = latestJobByScriptId.get(scriptId);
    const effectiveJobId = linkedJobId || latestFromTable?.jobId || null;
    const report =
      (linkedJobId ? jobByJobId.get(linkedJobId) : undefined) ||
      latestFromTable?.report ||
      null;
    const blueprint = parseJsonObj<MBScriptBlueprint>(sr.script_json, { scenes: [] } as unknown as MBScriptBlueprint);

    return {
      scriptId,
      title: String(sr.title || blueprint.title || `Story ${scriptId}`),
      epic: String(sr.epic || blueprint.epic || 'empires'),
      pillar: String(sr.pillar || blueprint.pillar || 'hidden_money_truths'),
      voiceProvider: String(sr.voice_provider || 'edge_neural_madhur'),
      blueprint,
      renderJobId: effectiveJobId,
      report,
    };
  });

  return computePatternDivergenceReport({ scripts, assetHashes });
}
