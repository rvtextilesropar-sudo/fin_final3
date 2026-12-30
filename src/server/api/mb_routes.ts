import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { getAppDb } from '../db/database';
import { isUniqueConstraintError } from '../db/app_db';
import { type AuthedRequest } from '../core/security';
import {
  MB_BRAND_DEFAULTS,
  MB_CHARACTER_BIBLE,
  MB_MOOD_THEME_LIST,
  applyVisualMatchingToScenes,
  buildCharacterStyleLock,
  buildMultiPlatformSeoPack,
  estimateHindiSpeechDurationSec,
  extractCharactersFromText,
  formatYouTubeShortsTitle,
  normalizeCharacterId,
  pickThemeForEpicAndMood,
  roundDurationBucket,
  type MBDurationSec,
  type MBEpic,
  type MBHookMood,
  type MBMoodThemeId,
  type MBPillar,
  type MBScriptBlueprint,
  type MBScriptRecord,
  type MBShotType,
  type MBSourceType,
  type MBStoryRecord,
  type MBVoiceId,
} from '../../shared/mbRahasyaTypes';
import { stripAnyDisclaimer } from '../../shared/legalDisclaimer';
import {
  formatCompliantPostCopy,
  listPublicSocialAccounts,
  PLATFORM_POLICIES,
  publishVideoToPlatform,
  resolvePlatformCredentials,
  type SocialPlatform,
} from '../engines/social_publisher';
import {
  computeStaggeredIstSlot,
  deleteBrandVideoJob,
  getAutopilotConfig,
  getNowIstParts,
  listSocialProfiles,
  publishSocialQueueItemNow,
} from '../services/autopilot_service';
import {
  appendChaptersBlock,
  buildPlatformPublishPreviews,
  resolvePublishMetadataByJobOrScript,
} from '../services/publish_metadata_resolver';
import {
  computeCharacterPaintingCoverage,
  validateMbStory,
  type EdgeWordBoundary,
} from '../../shared/mbVaultQuality';
import {
  deleteUploadedMbVisualAsset,
  listMbVisualAssets,
  renderMbSceneFramePng,
  resolveMbAssetDiskPath,
  saveUploadedMbVisualAsset,
} from '../services/mb_visual_service';
import {
  classifyEpicAndPillar,
  sanitizeImagePromptNoText,
} from '../../shared/docClassification';
import { deleteScriptWithAssets } from '../services/mb_script_cleanup';
import { generateMbUniquenessReport } from '../services/mb_pattern_scanner';
import {
  cancelAllActiveImageGenJobs,
  cancelImageGenJob,
  clearFinishedImageGenJobs,
  enqueueScriptImageGenJob,
  generateScriptThumbnailNow,
  getImageGenJob,
  listImageGenJobs,
  removeImageGenJob,
  retryImageGenJob,
} from '../services/mb_image_batch_service';
import { renderMbRahasyaVideo } from '../engines/mb_video_renderer';
import { inferHookMode, runPreRenderAutoQaGate } from '../engines/mb_auto_qa_gate';
import { getEffectiveFluxKleinConfig } from '../engines/flux_klein_client';
import { sanitizeHttpErrorStatus } from '../engines/mb_render_plan';
import {
  ensureRenderManifestTable,
  loadActiveManifestHistory,
  scheduleEpisodeManifest,
  upsertRenderManifest,
} from '../engines/render_cooldown_scheduler';
import { parseNarrativeBeatTags } from '../../shared/motionProfiles';
import { syncOrphanScriptsToVault } from '../services/mb_story_seed';
import {
  evaluateScriptImageReadiness,
  formatImagePendingRenderError,
} from '../../shared/storyImageReadiness';
import { resolveRenderJobMp4Path } from '../services/video_file_resolver';
import { masterVoiceToWav, synthesizeMbSceneVoice } from '../engines/mb_audio_engine';
import {
  DEFAULT_MAYA_TTS_VOICE,
  getEffectiveCustomTtsConfig,
  probeCustomTtsHealth,
  saveCustomTtsConfig,
  synthesizeViaCustomTtsApi,
  verifyCustomTtsReadyForRender,
} from '../engines/maya_tts_client';
import { generateMbCarouselDeck } from '../engines/mb_carousel_engine';
import { workerPool } from '../services/worker_pool_service';
import { MB_DESIGN_CATALOG } from '../../shared/mbDesignsCatalog';
import { buildMultiSceneBlueprintFromExpanded } from '../services/mb_gemini_service';
import {
  DOC_RENDER_TEMPLATES,
  DOC_RENDER_TEMPLATE_MAP,
  matchDocRenderTemplatesForStory,
} from '../../shared/docRenderTemplates';
import {
  buildDemoHooksCsv,
  buildDemoJsonPackage,
  buildDemoUnifiedCsv,
  parseDocumentaryImportInput,
  type DocumentaryImportOptions,
} from '../../shared/documentaryImportExport';

const epicEnum = z.enum(['empires', 'crises', 'india']);
const pillarEnum = z.enum([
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
]);
const hookMoodEnum = z.enum([
  'emotional',
  'enthusiastic',
  'strange',
  'question',
  'twist',
  'connection',
]);
const sourceTypeEnum = z.enum([
  'public_filing',
  'central_bank_record',
  'historical_archive',
  'investigative_report',
]);
const themeEnum = z.enum([
  'wallstreet_obsidian',
  'bullion_amber',
  'crisis_crimson',
  'reserve_emerald',
  'dalal_indigo',
  'archive_slate',
]);
const shotTypeEnum = z.enum([
  'establishing_wide',
  'hero_portrait',
  'dramatic_closeup',
  'duo_confrontation',
  'action_midshot',
  'divine_reveal',
  'artifact_detail',
]);
const voiceEnum = z.enum([
  'maya2_tts',
  'gemini_narration_charon',
  'gemini_narration_fenrir',
  'gemini_narration_orus',
  'gemini_narration_kore',
  'gemini_narration_aoede',
  'gemini_narration_lite',
  'edge_neural_madhur',
  'edge_neural_swara',
  'google_tts',
  'mithi_v2_flash',
]);
const narrationStyleEnum = z.enum([
  'epic_mystery',
  'emotional_storyteller',
  'intense_thriller',
  'calm_scholar',
  'dramatic_trailer',
]);

function parseJsonObject<T>(val: unknown, fallback: T): T {
  if (val && typeof val === 'object' && !Array.isArray(val)) return val as T;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function parseJsonArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((x) => String(x));
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function rowToStoryRecord(row: Record<string, unknown>): MBStoryRecord {
  const script = parseJsonObject<MBScriptBlueprint>(row.script_json, {} as MBScriptBlueprint);
  return {
    id: Number(row.id),
    storyKey: String(row.story_key || ''),
    epic: (row.epic || 'empires') as MBEpic,
    pillar: (row.pillar || 'billionaire_stories') as MBPillar,
    sourceType: (row.source_type || 'historical_archive') as MBSourceType,
    sourceRef: String(row.source_ref || ''),
    title: String(row.title || ''),
    summary: String(row.summary || ''),
    characters: parseJsonArray(row.characters_json),
    defaultHookMood: (row.default_hook_mood || 'question') as MBHookMood,
    defaultTheme: (row.default_theme || 'wallstreet_obsidian') as MBMoodThemeId,
    script,
    status: row.status === 'used' ? 'used' : 'ready',
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function rowToScriptRecord(row: Record<string, unknown>): MBScriptRecord {
  const videoPath = row.video_path ? String(row.video_path) : null;
  const audioPath = row.audio_path ? String(row.audio_path) : null;
  const renderJobId = row.render_job_id ? String(row.render_job_id) : null;
  const customVoiceAvailable = Boolean(audioPath && fs.existsSync(audioPath));
  const resolvedVideoExists = Boolean(
    renderJobId &&
      ((videoPath && fs.existsSync(videoPath)) ||
        (/^[a-zA-Z0-9._-]+$/.test(renderJobId) &&
          fs.existsSync(path.join(config.generatedDir, `${renderJobId}.mp4`))))
  );
  return {
    id: Number(row.id),
    storyId: row.story_id ? Number(row.story_id) : null,
    title: String(row.title || ''),
    epic: (row.epic || 'empires') as MBEpic,
    pillar: (row.pillar || 'billionaire_stories') as MBPillar,
    hookMood: (row.hook_mood || 'question') as MBHookMood,
    selectedHookIndex: Number(row.selected_hook_index || 0),
    durationSec: (Number(row.duration_sec || 900) as MBDurationSec),
    themeId: (row.theme_id || 'wallstreet_obsidian') as MBMoodThemeId,
    voiceProvider: (row.voice_provider || 'edge_neural_madhur') as MBVoiceId,
    script: parseJsonObject<MBScriptBlueprint>(row.script_json, {} as MBScriptBlueprint),
    renderJobId,
    videoAvailable: resolvedVideoExists,
    customVoiceAvailable,
    customVoiceName: customVoiceAvailable && audioPath ? path.basename(audioPath) : null,
    status: row.status === 'rendered' || resolvedVideoExists ? 'rendered' : 'draft',
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

async function getMbBrandMeta() {
  const db = getAppDb();
  const brand = await db.get<{
    id: number;
    name: string;
    brand_wordmark: string | null;
    handle_label: string | null;
    website_label: string | null;
    cta_tagline: string | null;
    voice_provider: string | null;
  }>(
    `SELECT id, name, brand_wordmark, handle_label, website_label, cta_tagline, voice_provider
     FROM brand_groups ORDER BY id ASC LIMIT 1`
  );
  return {
    id: brand ? Number(brand.id) : null,
    name: brand?.name || MB_BRAND_DEFAULTS.name,
    wordmark: brand?.brand_wordmark || MB_BRAND_DEFAULTS.wordmark,
    handle: brand?.handle_label || MB_BRAND_DEFAULTS.handle,
    website: brand?.website_label || MB_BRAND_DEFAULTS.website,
    tagline: brand?.cta_tagline || MB_BRAND_DEFAULTS.tagline,
    voiceProvider: (brand?.voice_provider || 'edge_neural_madhur') as MBVoiceId,
  };
}

export function createMbRahasyaRouter(): Router {
  const router = Router();

  // ---------------- OVERVIEW ----------------
  router.get('/overview', async (_req, res) => {
    const db = getAppDb();
    await syncOrphanScriptsToVault(db);
    const [brand, storiesCountRow, assets, scriptsRows, ttsCfg, coverageRows] = await Promise.all([
      getMbBrandMeta(),
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM mb_stories`),
      listMbVisualAssets(db),
      db.all<Record<string, unknown>>(`SELECT * FROM mb_scripts ORDER BY updated_at DESC LIMIT 100`),
      getEffectiveCustomTtsConfig(db),
      db.all<{ characters_json: unknown; script_json: unknown }>(`SELECT characters_json, script_json FROM mb_stories`),
    ]);
    const assetKeySet = new Set(assets.map((a) => a.assetKey));

    const covStories = coverageRows.map((r) => {
      const bp = parseJsonObject<MBScriptBlueprint>(r.script_json, {} as MBScriptBlueprint);
      return {
        characters: parseJsonArray(r.characters_json),
        scenes: (bp.scenes || []).map((sc) => ({ characters: sc.characters || [] })),
      };
    });
    const coverage = computeCharacterPaintingCoverage(MB_CHARACTER_BIBLE, covStories, assets);

    res.json({
      brand,
      geminiConfigured: false,
      zeroAiMode: true,
      paintingCoverage: {
        totalCharacters: coverage.totalCharacters,
        dedicatedCount: coverage.dedicatedCount,
        missingCount: coverage.missingCount,
        missingByEpic: coverage.missingByEpic,
      },
      maya2Tts: {
        url: ttsCfg.url,
        hasApiKey: ttsCfg.hasApiKey,
        maskedKeyHint: ttsCfg.maskedKeyHint,
      },
      stats: {
        stories: Number(storiesCountRow?.c || 0),
        visualAssets: assets.length,
        scripts: scriptsRows.length,
        renderedVideos: scriptsRows.filter((r) => r.status === 'rendered').length,
      },
      characters: MB_CHARACTER_BIBLE,
      themes: MB_MOOD_THEME_LIST,
      assets,
      recentScripts: scriptsRows.map((r) => {
        const rec = rowToScriptRecord(r);
        return { ...rec, imageReadiness: evaluateScriptImageReadiness(rec.script, assetKeySet, { scriptId: rec.id }) };
      }),
    });
  });

  // ---------------- CHARACTER PAINTING COVERAGE AUDIT (ZERO-AI) ----------------
  router.get('/assets/coverage', async (_req, res) => {
    const db = getAppDb();
    const [assets, storyRows] = await Promise.all([
      listMbVisualAssets(db),
      db.all<{ characters_json: unknown; script_json: unknown }>(`SELECT characters_json, script_json FROM mb_stories`),
    ]);
    const stories = storyRows.map((r) => {
      const bp = parseJsonObject<MBScriptBlueprint>(r.script_json, {} as MBScriptBlueprint);
      return {
        characters: parseJsonArray(r.characters_json),
        scenes: (bp.scenes || []).map((sc) => ({ characters: sc.characters || [] })),
      };
    });
    res.json(computeCharacterPaintingCoverage(MB_CHARACTER_BIBLE, stories, assets));
  });

  // ---------------- CUSTOM TTS API CONFIG & LIVE TEST (HINDI TTS API) ----------------
  router.get('/tts-config', async (_req, res) => {
    const db = getAppDb();
    const cfg = await getEffectiveCustomTtsConfig(db);
    const configured = Boolean(cfg.url && (cfg.apiMode !== 'generate' || cfg.hasApiKey));
    const health = await probeCustomTtsHealth(cfg.url, cfg.apiKey, 4500, cfg.apiMode);
    res.json({
      url: cfg.url,
      hasApiKey: cfg.hasApiKey,
      maskedKeyHint: cfg.maskedKeyHint,
      apiMode: cfg.apiMode,
      allowFallbackToDefault: cfg.allowFallbackToDefault,
      configured,
      source: cfg.source,
      health,
    });
  });

  router.get('/tts-config/health', async (_req, res) => {
    const db = getAppDb();
    const cfg = await getEffectiveCustomTtsConfig(db);
    const configured = Boolean(cfg.url && (cfg.apiMode !== 'generate' || cfg.hasApiKey));
    const health = await probeCustomTtsHealth(cfg.url, cfg.apiKey, 5000, cfg.apiMode);
    const ready = configured && health.ok;
    res.status(ready ? 200 : 424).json({
      ok: ready,
      configured,
      allowFallbackToDefault: cfg.allowFallbackToDefault,
      apiMode: cfg.apiMode,
      hasApiKey: cfg.hasApiKey,
      health,
    });
  });

  router.patch('/tts-config', async (req, res) => {
    const schema = z.object({
      url: z.string().max(400).optional(),
      apiKey: z.string().max(400).optional(),
      clearApiKey: z.boolean().optional(),
      apiMode: z.enum(['generate', 'v1_tts']).optional(),
      allowFallbackToDefault: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid TTS API configuration payload.' });
      return;
    }
    const db = getAppDb();
    try {
      const cfg = await saveCustomTtsConfig(db, parsed.data);
      const configured = Boolean(cfg.url && (cfg.apiMode !== 'generate' || cfg.hasApiKey));
      const health = await probeCustomTtsHealth(cfg.url, cfg.apiKey, 4500, cfg.apiMode);
      res.json({
        url: cfg.url,
        hasApiKey: cfg.hasApiKey,
        maskedKeyHint: cfg.maskedKeyHint,
        apiMode: cfg.apiMode,
        allowFallbackToDefault: cfg.allowFallbackToDefault,
        configured,
        source: cfg.source,
        health,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not save TTS API settings.' });
    }
  });

  router.post('/tts-config/test', async (req, res) => {
    const schema = z.object({
      text: z.string().min(1).max(1200).default('नमस्ते, Finance ki files में आपका स्वागत है।'),
      lang: z.enum(['hi', 'en']).default('hi'),
      voice: z.string().max(120).optional(),
      normalize: z.boolean().optional(),
      url: z.string().max(400).optional(),
      apiKey: z.string().max(400).optional(),
      apiMode: z.enum(['generate', 'v1_tts']).optional(),
      allowFallback: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter text (1-1200 chars) to test the TTS API.' });
      return;
    }
    const db = getAppDb();
    const saved = await getEffectiveCustomTtsConfig(db);
    const targetUrl = (parsed.data.url || '').trim() || saved.url;
    const targetKey = (parsed.data.apiKey || '').trim() || saved.apiKey;
    const targetMode = parsed.data.apiMode || saved.apiMode;
    const allowFallback = parsed.data.allowFallback ?? saved.allowFallbackToDefault;
    const targetVoice = (parsed.data.voice || '').trim() || DEFAULT_MAYA_TTS_VOICE;
    const targetNormalize = parsed.data.normalize ?? true;

    if (!targetUrl) {
      res.status(424).json({
        error: 'TTS API URL is not configured. Enter your API URL and save settings first.',
        fallbackAllowed: allowFallback,
      });
      return;
    }

    const tmpDir = path.join(config.temporaryDir, `maya2_test_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const rawWav = path.join(tmpDir, 'raw.wav');
      const masteredWav = path.join(tmpDir, 'mastered.wav');
      const out = await synthesizeViaCustomTtsApi({
        baseUrl: targetUrl,
        apiKey: targetKey,
        apiMode: targetMode,
        text: parsed.data.text,
        lang: parsed.data.lang,
        voice: targetVoice,
        normalize: targetNormalize,
        outWavPath: rawWav,
      });
      await masterVoiceToWav(rawWav, masteredWav);
      const buf = fs.readFileSync(masteredWav);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-Voice-Provider', 'maya2_tts');
      res.setHeader(
        'X-Voice-Name',
        targetMode === 'generate' ? out.serviceName : `${out.serviceName} (${out.voiceUsed})`
      );
      res.setHeader('X-Voice-Fallback', '0');
      res.setHeader('X-Upstream-Bytes', String(out.byteLength));
      res.setHeader('X-Voice-Endpoint', out.endpoint);
      res.setHeader('Cache-Control', 'no-store');
      res.send(buf);
    } catch (mayaErr) {
      const rawStatus = (mayaErr as Error & { statusCode?: number }).statusCode;
      const errMsg = mayaErr instanceof Error ? mayaErr.message : 'Custom Hindi TTS API unavailable.';

      if (!allowFallback) {
        const statusCode = rawStatus === 401 || rawStatus === 403 ? rawStatus : 424;
        res.status(statusCode).json({
          error: `${errMsg} (Stopped because fallback to default voice is disabled in Settings → Voice.)`,
          upstreamUrl: targetUrl,
          fallbackAllowed: false,
        });
        return;
      }

      try {
        const fallback = await synthesizeMbSceneVoice({
          text: parsed.data.text,
          preferredProvider: 'edge_neural_madhur',
          role: 'hook',
          workDir: tmpDir,
          fileStem: 'maya_fallback',
        });
        const buf = fs.readFileSync(fallback.wavPath);
        const safeWarn = errMsg.replace(/[\r\n]+/g, ' ').slice(0, 180);
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-Voice-Provider', fallback.providerUsed);
        res.setHeader('X-Voice-Name', fallback.voiceName);
        res.setHeader('X-Voice-Fallback', '1');
        res.setHeader('X-Voice-Warning', safeWarn);
        res.setHeader('Cache-Control', 'no-store');
        res.send(buf);
      } catch (fallbackErr) {
        const statusCode = sanitizeHttpErrorStatus((fallbackErr as Error & { statusCode?: number }).statusCode || 424);
        res.status(statusCode).json({
          error: fallbackErr instanceof Error ? fallbackErr.message : 'Custom TTS API and default free TTS fallback failed.',
          upstreamUrl: targetUrl,
          fallbackAllowed: true,
        });
      }
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  // ---------------- STORY VAULT (SQL FILTERING + PAGINATION FOR 2,400+ STORIES) ----------------
  router.get('/stories', async (req, res) => {
    const db = getAppDb();
    await syncOrphanScriptsToVault(db);
    const epic = typeof req.query.epic === 'string' ? req.query.epic : 'all';
    const pillar = typeof req.query.pillar === 'string' ? req.query.pillar : 'all';
    const character = typeof req.query.character === 'string' ? req.query.character : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limitRaw = Number(req.query.limit ?? 500);
    const offsetRaw = Number(req.query.offset ?? 0);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(500, Math.floor(limitRaw)) : 500;
    const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;

    const where: string[] = [];
    const params: unknown[] = [];

    if (epic !== 'all') {
      where.push(`epic = ?`);
      params.push(epic);
    }
    if (pillar !== 'all') {
      where.push(`pillar = ?`);
      params.push(pillar);
    }
    if (character !== 'all') {
      const norm = normalizeCharacterId(character) || character.toLowerCase();
      where.push(`characters_json @> ?::jsonb`);
      params.push(JSON.stringify([norm]));
    }
    if (q) {
      where.push(`(LOWER(title) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(source_ref) LIKE ? OR LOWER(script_json::text) LIKE ?)`);
      const like = `%${q.toLowerCase()}%`;
      params.push(like, like, like, like);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const [countRow, rows, assets, scriptRows] = await Promise.all([
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM mb_stories ${whereSql}`, ...params),
      db.all<Record<string, unknown>>(
        `SELECT * FROM mb_stories ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
        ...params,
        limit,
        offset
      ),
      listMbVisualAssets(db),
      db.all<Record<string, unknown>>(`SELECT * FROM mb_scripts ORDER BY updated_at DESC, id DESC`),
    ]);
    const total = Number(countRow?.c || 0);
    const assetKeySet = new Set(assets.map((a) => a.assetKey));
    const latestScriptByStoryId = new Map<number, MBScriptRecord>();
    for (const sr of scriptRows) {
      const rec = rowToScriptRecord(sr);
      if (rec.storyId && !latestScriptByStoryId.has(rec.storyId)) {
        latestScriptByStoryId.set(rec.storyId, rec);
      }
    }

    const stories = rows.map((row) => {
      const story = rowToStoryRecord(row);
      const linked = latestScriptByStoryId.get(story.id);
      const readinessSource = linked ? linked.script : story.script;
      return {
        ...story,
        linkedScriptId: linked?.id ?? null,
        linkedRenderJobId: linked?.renderJobId ?? null,
        videoAvailable: linked?.videoAvailable ?? false,
        imageReadiness: evaluateScriptImageReadiness(readinessSource, assetKeySet, { scriptId: linked?.id ?? null }),
      };
    });

    res.json({
      stories,
      total,
      limit,
      offset,
      hasMore: offset + stories.length < total,
    });
  });

  // ---------------- DETERMINISTIC VAULT QUALITY VALIDATOR (ZERO-AI) ----------------
  router.get('/stories/validate', async (_req, res) => {
    const db = getAppDb();
    const [assets, rows] = await Promise.all([
      listMbVisualAssets(db),
      db.all<Record<string, unknown>>(`SELECT * FROM mb_stories ORDER BY id ASC`),
    ]);
    const validAssetKeys = new Set(assets.map((a) => a.assetKey));
    const seenKeys = new Set<string>();
    const seenTitles = new Set<string>();
    let duplicateKeys = 0;
    let duplicateTitles = 0;
    let inRange60To120 = 0;
    let shortUnder60 = 0;
    let longOver120 = 0;
    let totalErrors = 0;
    const issueCounts: Record<string, number> = {};
    const flagged: Array<{ storyKey: string; title: string; estimatedSec: number; wordCount: number; errorCount: number; issues: unknown[] }> = [];

    for (const r of rows) {
      const s = rowToStoryRecord(r);
      if (seenKeys.has(s.storyKey)) duplicateKeys += 1;
      seenKeys.add(s.storyKey);
      const t = s.title.trim();
      if (seenTitles.has(t)) duplicateTitles += 1;
      seenTitles.add(t);

      const rep = validateMbStory(
        {
          storyKey: s.storyKey,
          title: s.title,
          epic: s.epic,
          sourceRef: s.sourceRef,
          characters: s.characters,
          ctaLoopLine: s.script?.ctaLoopLine,
          defaultHookMood: s.defaultHookMood,
          hooks: s.script?.hooks,
          scenes: (s.script?.scenes || []).map((sc) => ({
            role: sc.role,
            narrationLine: sc.narrationLine,
            narrationDevanagari: sc.narrationDevanagari,
            characters: sc.characters,
            imageAssetKey: sc.imageAssetKey,
          })),
        },
        validAssetKeys
      );
      if (rep.durationStatus === 'in_range_60_120s') inRange60To120 += 1;
      else if (rep.durationStatus === 'short_under_60s') shortUnder60 += 1;
      else longOver120 += 1;

      totalErrors += rep.errorCount;
      for (const iss of rep.issues) {
        issueCounts[iss.code] = (issueCounts[iss.code] || 0) + 1;
      }
      if (rep.errorCount > 0 && flagged.length < 100) {
        flagged.push({
          storyKey: rep.storyKey,
          title: rep.title,
          estimatedSec: rep.estimatedSec,
          wordCount: rep.wordCount,
          errorCount: rep.errorCount,
          issues: rep.issues,
        });
      }
    }

    res.json({
      totalStories: rows.length,
      duplicateKeys,
      duplicateTitles,
      inRange60To120,
      shortUnder60,
      longOver120,
      totalErrors,
      issueCounts,
      flaggedSample: flagged,
    });
  });

  router.get('/stories/:id', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid story ID.' });
      return;
    }
    const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_stories WHERE id = ? LIMIT 1`, id);
    if (!row) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    res.json({ story: rowToStoryRecord(row) });
  });

  router.patch('/stories/:id', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid story ID.' });
      return;
    }
    const existingRow = await db.get<Record<string, unknown>>(`SELECT * FROM mb_stories WHERE id = ? LIMIT 1`, id);
    if (!existingRow) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    const existing = rowToStoryRecord(existingRow);

    const schema = z.object({
      title: z.string().min(2).max(200).optional(),
      summary: z.string().min(2).max(1200).optional(),
      epic: epicEnum.optional(),
      pillar: pillarEnum.optional(),
      sourceType: sourceTypeEnum.optional(),
      sourceRef: z.string().max(240).optional(),
      characters: z.array(z.string()).optional(),
      defaultHookMood: hookMoodEnum.optional(),
      defaultTheme: themeEnum.optional(),
      script: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid story update.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const nextScript: MBScriptBlueprint = d.script
      ? (d.script as unknown as MBScriptBlueprint)
      : { ...existing.script };

    const nextTitle = d.title ?? nextScript.title ?? existing.title;
    const nextSummary = d.summary ?? existing.summary;
    const nextEpic = d.epic ?? nextScript.epic ?? existing.epic;
    const nextPillar = d.pillar ?? nextScript.pillar ?? existing.pillar;
    const nextSourceType = d.sourceType ?? nextScript.sourceType ?? existing.sourceType;
    const nextSourceRef = d.sourceRef ?? nextScript.sourceRef ?? existing.sourceRef;
    const nextHookMood = d.defaultHookMood ?? nextScript.hookMood ?? existing.defaultHookMood;
    const nextTheme = d.defaultTheme ?? nextScript.themeId ?? existing.defaultTheme;
    const nextCharacters = d.characters ?? nextScript.characters ?? existing.characters;

    const mergedScript: MBScriptBlueprint = {
      ...nextScript,
      title: nextTitle,
      epic: nextEpic,
      pillar: nextPillar,
      sourceType: nextSourceType,
      sourceRef: nextSourceRef,
      hookMood: nextHookMood,
      themeId: nextTheme,
      characters: nextCharacters,
    };

    await db.run(
      `UPDATE mb_stories
       SET title = ?, summary = ?, epic = ?, pillar = ?, source_type = ?, source_ref = ?,
           characters_json = ?::jsonb, default_hook_mood = ?, default_theme = ?,
           script_json = ?::jsonb, updated_at = NOW()
       WHERE id = ?`,
      nextTitle,
      nextSummary,
      nextEpic,
      nextPillar,
      nextSourceType,
      nextSourceRef,
      JSON.stringify(nextCharacters),
      nextHookMood,
      nextTheme,
      JSON.stringify(mergedScript),
      id
    );
    const updatedRow = await db.get<Record<string, unknown>>(`SELECT * FROM mb_stories WHERE id = ? LIMIT 1`, id);
    res.json({ story: updatedRow ? rowToStoryRecord(updatedRow) : existing });
  });

  router.post('/stories', async (req, res) => {
    const schema = z.object({
      title: z.string().min(4).max(180),
      summary: z.string().min(6).max(600),
      epic: epicEnum.default('empires'),
      pillar: pillarEnum.default('billionaire_stories'),
      sourceType: sourceTypeEnum.default('historical_archive'),
      sourceRef: z.string().max(180).default(''),
      characters: z.array(z.string()).default([]),
      defaultHookMood: hookMoodEnum.default('question'),
      defaultTheme: themeEnum.optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid story fields.', details: parsed.error.flatten() });
      return;
    }

    const db = getAppDb();
    const d = parsed.data;
    const chars = Array.from(
      new Set([
        ...d.characters.map((c) => normalizeCharacterId(c) || c.toLowerCase()).filter(Boolean),
        ...extractCharactersFromText(`${d.title} ${d.summary}`),
      ])
    );
    const themeId = d.defaultTheme || pickThemeForEpicAndMood(d.epic, d.defaultHookMood);
    const storyKey = `fin_custom_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const blueprint: MBScriptBlueprint = {
      title: d.title,
      titleHinglish: d.title,
      epic: d.epic,
      pillar: d.pillar,
      sourceType: d.sourceType,
      sourceRef: d.sourceRef || 'Historical Financial Archive',
      language: 'hi',
      artStyle: 'cinematic_documentary',
      durationSec: 900,
      targetMinutes: 15,
      hookMood: d.defaultHookMood,
      selectedHookIndex: 0,
      themeId,
      characters: chars.length > 0 ? chars : ['wall_street'],
      hooks: [
        {
          index: 0,
          mood: d.defaultHookMood,
          label: 'Opening Hook',
          spokenLine: `${d.title} — इसके पीछे का असली आर्थिक सच जानकर आप हैरान रह जाएंगे।`,
          spokenDevanagari: `${d.title} — इसके पीछे का असली आर्थिक सच जानकर आप हैरान रह जाएंगे।`,
          spokenHinglish: `${d.title} — iske peeche ka asal arthik sach jaankar aap hairan reh jayenge.`,
          onScreenText: d.title,
          onScreenTextHinglish: d.title,
          highlightWords: d.title.split(/\s+/).slice(0, 2),
        },
      ],
      ctaLoopLine: 'ऐसे ही तथ्यात्मक आर्थिक डॉक्यूमेंट्री के लिए सब्सक्राइब करें Finance ki files!',
      ctaLoopLineHinglish: 'Aise hi factual financial documentaries ke liye subscribe karein Finance ki files!',
      seoTitle: `${d.title} | Finance ki files`,
      seoDescription: d.summary,
      hashtags: [...MB_BRAND_DEFAULTS.hashtags],
      scenes: [
        {
          sceneIndex: 0,
          label: 'Hook',
          role: 'hook',
          hookShift: true,
          durationSec: 12,
          narrationLine: `${d.title} — इसके पीछे का असली सच सुनकर आप दंग रह जाएंगे!`,
          narrationDevanagari: `${d.title} — इसके पीछे का असली सच सुनकर आप दंग रह जाएंगे!`,
          onScreenCaption: d.title,
          captionHighlightWords: d.title.split(/\s+/).slice(0, 2),
          characters: chars,
          shotType: 'hero_portrait',
          cameraMotion: 'zoom_in_punch',
          transition: 'fadeblack',
          moodTheme: themeId,
          cropPreset: 'closeup_top',
          imageAssetKey: '',
          imagePrompt: `${d.title}. ${buildCharacterStyleLock(chars)}`,
        },
        {
          sceneIndex: 1,
          label: 'Story',
          role: 'setup',
          hookShift: false,
          durationSec: 16,
          narrationLine: d.summary,
          narrationDevanagari: d.summary,
          onScreenCaption: d.summary.slice(0, 72),
          captionHighlightWords: [],
          characters: chars,
          shotType: 'establishing_wide',
          cameraMotion: 'slow_push',
          transition: 'dissolve',
          moodTheme: themeId,
          cropPreset: 'full',
          imageAssetKey: '',
          imagePrompt: `${d.summary}. ${buildCharacterStyleLock(chars)}`,
        },
        {
          sceneIndex: 2,
          label: 'CTA',
          role: 'cta',
          hookShift: false,
          durationSec: 8,
          narrationLine: 'ऐसे ही तथ्यात्मक आर्थिक डॉक्यूमेंट्री के लिए सब्सक्राइब करें Finance ki files!',
          narrationDevanagari: 'ऐसे ही तथ्यात्मक आर्थिक डॉक्यूमेंट्री के लिए सब्सक्राइब करें Finance ki files!',
          onScreenCaption: 'सब्सक्राइब करें Finance ki files',
          captionHighlightWords: ['Finance', 'files'],
          characters: chars.length > 0 ? chars : ['wall_street'],
          shotType: 'establishing_wide',
          cameraMotion: 'drift_up',
          transition: 'fade',
          moodTheme: themeId,
          cropPreset: 'pan_frame_right',
          imageAssetKey: 'fin_builtin_wallstreet_hall',
          imagePrompt: `Wide cinematic documentary closing frame. ${buildCharacterStyleLock(chars)}`,
        },
      ],
      generator: 'curated_vault',
    };

    const inserted = await db.get<{ id: number }>(
      `INSERT INTO mb_stories (
         story_key, epic, pillar, source_type, source_ref, title, summary,
         characters_json, default_hook_mood, default_theme, script_json, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?::jsonb, 'ready')
       RETURNING id`,
      storyKey,
      d.epic,
      d.pillar,
      d.sourceType,
      d.sourceRef,
      d.title,
      d.summary,
      JSON.stringify(chars),
      d.defaultHookMood,
      themeId,
      JSON.stringify(blueprint)
    );
    const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_stories WHERE id = ?`, inserted!.id);
    res.status(201).json({ story: rowToStoryRecord(row!) });
  });

  // ---------------- CHARACTER & SCENE VISUAL VAULT ----------------
  router.get('/assets', async (req, res) => {
    const db = getAppDb();
    const character = typeof req.query.character === 'string' ? req.query.character : undefined;
    const assets = await listMbVisualAssets(db, character);
    res.json({ assets });
  });

  router.get('/assets/:id/image', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid asset ID.' });
      return;
    }
    const resolved = await resolveMbAssetDiskPath(db, id);
    if (!resolved) {
      res.status(404).json({ error: 'Visual asset not found.' });
      return;
    }
    res.setHeader('Content-Type', resolved.mimeType);
    res.setHeader('Cache-Control', 'private, no-cache, must-revalidate');
    res.sendFile(resolved.filePath);
  });

  router.post('/assets/upload', async (req, res) => {
    const schema = z.object({
      title: z.string().min(2).max(120),
      epic: epicEnum.default('empires'),
      characters: z.array(z.string()).min(1, 'Tag at least one finance domain.'),
      moodTags: z.array(themeEnum).default(['wallstreet_obsidian']),
      shotType: shotTypeEnum.default('hero_portrait'),
      dataUrl: z.string().min(100),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid upload payload.', details: parsed.error.flatten() });
      return;
    }
    try {
      const db = getAppDb();
      const asset = await saveUploadedMbVisualAsset(db, parsed.data);
      res.status(201).json({ asset });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed.' });
    }
  });

  router.post('/assets/upload-batch', async (req, res) => {
    const itemSchema = z.object({
      title: z.string().min(1).max(120),
      epic: epicEnum.default('empires'),
      characters: z.array(z.string()).min(1).default(['wall_street']),
      moodTags: z.array(themeEnum).default(['wallstreet_obsidian']),
      shotType: shotTypeEnum.default('establishing_wide'),
      dataUrl: z.string().min(100),
    });
    const schema = z.object({
      items: z.array(itemSchema).min(1).max(20),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid batch upload payload.', details: parsed.error.flatten() });
      return;
    }

    const db = getAppDb();
    const uploaded: Awaited<ReturnType<typeof saveUploadedMbVisualAsset>>[] = [];
    const errors: string[] = [];

    for (const item of parsed.data.items) {
      try {
        const asset = await saveUploadedMbVisualAsset(db, item);
        uploaded.push(asset);
      } catch (err) {
        errors.push(`${item.title}: ${err instanceof Error ? err.message : 'Upload failed'}`);
      }
    }

    if (uploaded.length === 0) {
      res.status(400).json({ error: errors[0] || 'All batch image uploads failed.', errors });
      return;
    }
    res.status(201).json({ uploaded, errors });
  });

  router.delete('/assets/:id', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid asset ID.' });
      return;
    }
    try {
      const deleted = await deleteUploadedMbVisualAsset(db, id);
      if (!deleted) {
        res.status(404).json({ error: 'Asset not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cannot delete asset.' });
    }
  });

  // ---------------- SCRIPTS & GENERATION ----------------
  router.get('/scripts', async (req, res) => {
    const db = getAppDb();
    const limitRaw = Number(req.query.limit ?? 500);
    const offsetRaw = Number(req.query.offset ?? 0);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(1000, Math.floor(limitRaw)) : 500;
    const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;
    const [countRow, rows, assets] = await Promise.all([
      db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM mb_scripts`),
      db.all<Record<string, unknown>>(
        `SELECT * FROM mb_scripts ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`,
        limit,
        offset
      ),
      listMbVisualAssets(db),
    ]);
    const total = Number(countRow?.c || 0);
    const assetKeySet = new Set(assets.map((a) => a.assetKey));
    const scripts = rows.map((r) => {
      const rec = rowToScriptRecord(r);
      return {
        ...rec,
        imageReadiness: evaluateScriptImageReadiness(rec.script, assetKeySet, { scriptId: rec.id }),
      };
    });
    res.json({ scripts, total, limit, offset, hasMore: offset + scripts.length < total });
  });

  router.get('/scripts/:id', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!row) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const assets = await listMbVisualAssets(db);
    const assetKeySet = new Set(assets.map((a) => a.assetKey));
    const rec = rowToScriptRecord(row);
    res.json({
      script: {
        ...rec,
        imageReadiness: evaluateScriptImageReadiness(rec.script, assetKeySet, { scriptId: rec.id }),
      },
    });
  });

  router.post('/scripts/from-story', async (req, res) => {
    const schema = z.object({
      storyId: z.number().int().positive(),
      voiceProvider: voiceEnum.optional(),
      hookMood: hookMoodEnum.optional(),
      themeId: themeEnum.optional(),
      forceNew: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid story selection.' });
      return;
    }
    const db = getAppDb();
    const storyRow = await db.get<Record<string, unknown>>(
      `SELECT * FROM mb_stories WHERE id = ? LIMIT 1`,
      parsed.data.storyId
    );
    if (!storyRow) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    const story = rowToStoryRecord(storyRow);
    const assets = await listMbVisualAssets(db);
    const assetKeySet = new Set(assets.map((a) => a.assetKey));
    const brand = await getMbBrandMeta();

    // Reuse existing script for this story unless forceNew=true so generated Flux images & video state stay attached
    if (!parsed.data.forceNew) {
      const existingScriptRow = await db.get<Record<string, unknown>>(
        `SELECT * FROM mb_scripts WHERE story_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1`,
        story.id
      );
      if (existingScriptRow) {
        const existingRec = rowToScriptRecord(existingScriptRow);
        const hooks = existingRec.script.hooks || [];
        const requestedHookIdx = parsed.data.hookMood
          ? hooks.findIndex((h) => h.mood === parsed.data.hookMood)
          : -1;
        const nextHookIdx = requestedHookIdx >= 0 ? requestedHookIdx : existingRec.selectedHookIndex || 0;
        const nextThemeId = parsed.data.themeId || existingRec.themeId;
        const nextVoice = parsed.data.voiceProvider || existingRec.voiceProvider;

        const needsUpdate =
          Boolean(parsed.data.themeId && parsed.data.themeId !== existingRec.themeId) ||
          Boolean(parsed.data.voiceProvider && parsed.data.voiceProvider !== existingRec.voiceProvider) ||
          (requestedHookIdx >= 0 && requestedHookIdx !== existingRec.selectedHookIndex);

        if (needsUpdate) {
          const chosenHook = hooks[nextHookIdx] || hooks[0];
          const shouldSyncScene1 =
            requestedHookIdx >= 0 && inferHookMode(existingRec.script) !== 'prepend';
          const updatedBlueprint: MBScriptBlueprint = {
            ...existingRec.script,
            themeId: nextThemeId,
            hookMood: chosenHook?.mood || existingRec.hookMood,
            selectedHookIndex: nextHookIdx,
            scenes: (existingRec.script.scenes || []).map((s, idx) => ({
              ...s,
              moodTheme: parsed.data.themeId ? nextThemeId : s.moodTheme,
              ...(idx === 0 && chosenHook && shouldSyncScene1
                ? {
                    narrationLine: chosenHook.spokenLine,
                    narrationDevanagari: chosenHook.spokenDevanagari || chosenHook.spokenLine,
                    onScreenCaption: chosenHook.onScreenText,
                    captionHighlightWords: chosenHook.highlightWords,
                  }
                : {}),
            })),
          };
          await db.run(
            `UPDATE mb_scripts
             SET selected_hook_index = ?, hook_mood = ?, theme_id = ?, voice_provider = ?,
                 script_json = ?::jsonb, updated_at = NOW()
             WHERE id = ?`,
            nextHookIdx,
            updatedBlueprint.hookMood,
            nextThemeId,
            nextVoice,
            JSON.stringify(updatedBlueprint),
            existingRec.id
          );
          const refreshed = await db.get<Record<string, unknown>>(
            `SELECT * FROM mb_scripts WHERE id = ?`,
            existingRec.id
          );
          const refreshedRec = rowToScriptRecord(refreshed!);
          res.json({
            script: {
              ...refreshedRec,
              imageReadiness: evaluateScriptImageReadiness(refreshedRec.script, assetKeySet, { scriptId: refreshedRec.id }),
            },
            reused: true,
          });
          return;
        }

        res.json({
          script: {
            ...existingRec,
            imageReadiness: evaluateScriptImageReadiness(existingRec.script, assetKeySet, { scriptId: existingRec.id }),
          },
          reused: true,
        });
        return;
      }
    }

    const themeId = parsed.data.themeId || story.defaultTheme;
    const hookIdx = parsed.data.hookMood
      ? Math.max(0, story.script.hooks.findIndex((h) => h.mood === parsed.data.hookMood))
      : story.script.selectedHookIndex || 0;

    const chosenHook = story.script.hooks?.[hookIdx] || story.script.hooks?.[0];
    const shouldReplaceScene1OnCreate = inferHookMode(story.script) !== 'prepend';

    const matchedScenes = applyVisualMatchingToScenes(
      story.script.scenes.map((s, idx) => ({
        ...s,
        moodTheme: themeId,
        narrationLine:
          idx === 0 && chosenHook && shouldReplaceScene1OnCreate ? chosenHook.spokenLine : s.narrationLine,
        narrationDevanagari:
          idx === 0 && chosenHook && shouldReplaceScene1OnCreate
            ? chosenHook.spokenDevanagari || chosenHook.spokenLine
            : s.narrationDevanagari,
        onScreenCaption:
          idx === 0 && chosenHook && shouldReplaceScene1OnCreate ? chosenHook.onScreenText : s.onScreenCaption,
        captionHighlightWords:
          idx === 0 && chosenHook && shouldReplaceScene1OnCreate ? chosenHook.highlightWords : s.captionHighlightWords,
      })),
      story.epic,
      assets.filter((a) => !a.assetKey.startsWith('fin_gen_s') && !a.scriptId)
    );

    const seoPack = buildMultiPlatformSeoPack({
      title: story.script.title || story.title,
      summary: story.summary,
      epic: story.epic,
      pillar: story.pillar,
      sourceType: story.sourceType,
      sourceRef: story.sourceRef,
      characters: story.characters,
      hookLine: chosenHook?.spokenLine,
      ctaLoopLine: story.script.ctaLoopLine,
      hashtags: story.script.hashtags,
    });

    const blueprint: MBScriptBlueprint = {
      ...story.script,
      themeId,
      hookMood: chosenHook?.mood || parsed.data.hookMood || story.defaultHookMood,
      selectedHookIndex: hookIdx,
      seoTitle: story.script.seoTitle || seoPack.seoTitle,
      seoDescription: story.script.seoDescription || seoPack.seoDescription,
      hashtags: story.script.hashtags?.length ? story.script.hashtags : seoPack.hashtags,
      youtubeTags: story.script.youtubeTags?.length ? story.script.youtubeTags : seoPack.youtubeTags,
      socialSeo: story.script.socialSeo || seoPack.socialSeo,
      scenes: matchedScenes,
    };

    const inserted = await db.get<{ id: number }>(
      `INSERT INTO mb_scripts (
         story_id, title, epic, pillar, hook_mood, selected_hook_index,
         duration_sec, theme_id, voice_provider, script_json, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, 'draft')
       RETURNING id`,
      story.id,
      blueprint.title,
      blueprint.epic,
      blueprint.pillar,
      blueprint.hookMood,
      blueprint.selectedHookIndex,
      blueprint.durationSec,
      blueprint.themeId,
      parsed.data.voiceProvider ||
        brand.voiceProvider ||
        'edge_neural_madhur',
      JSON.stringify(blueprint)
    );

    const saved = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ?`, inserted!.id);
    const savedRec = rowToScriptRecord(saved!);
    res.status(201).json({
      script: {
        ...savedRec,
        imageReadiness: evaluateScriptImageReadiness(savedRec.script, assetKeySet, { scriptId: savedRec.id }),
      },
    });
  });

  router.post('/scripts/generate', (_req, res) => {
    res.status(410).json({
      error:
        'Gemini script generation is disabled for Finance ki files. Import your own script via JSON/CSV or use the Story Vault, then narrate with your custom TTS API and generate visuals with your custom Flux image API.',
    });
  });

  router.post('/scripts/expand-documentary', (_req, res) => {
    res.status(410).json({
      error:
        'Gemini script expansion is disabled for Finance ki files. Upload your full script via JSON/CSV import and render with your custom TTS and image APIs.',
    });
  });

  // Convert an expanded full-length documentary into a multi-scene render-ready Studio draft
  router.post('/scripts/from-expanded', async (req, res) => {
    const schema = z.object({
      storyId: z.number().int().positive(),
      expanded: z.object({
        title: z.string(),
        language: z.enum(['hi', 'hinglish']),
        targetMinutes: z.number().int().min(5).max(20),
        estimatedWordCount: z.number().int().nonnegative(),
        fullNarrationScript: z.string(),
        chapters: z
          .array(
            z.object({
              chapterNumber: z.number(),
              heading: z.string(),
              timestampRange: z.string(),
              narration: z.string(),
              visualCue: z.string(),
            })
          )
          .min(1),
      }),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid expanded script payload.' });
      return;
    }
    const db = getAppDb();
    const storyRow = await db.get<Record<string, unknown>>(
      `SELECT * FROM mb_stories WHERE id = ? LIMIT 1`,
      parsed.data.storyId
    );
    if (!storyRow) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    const story = rowToStoryRecord(storyRow);
    const assets = await listMbVisualAssets(db);
    const brand = await getMbBrandMeta();

    const expandedBlueprint = buildMultiSceneBlueprintFromExpanded(story.script, parsed.data.expanded);
    const nonForeignAssets = assets.filter((a) => !a.assetKey.startsWith('fin_gen_s') && !a.scriptId);
    const matchedScenes = applyVisualMatchingToScenes(expandedBlueprint.scenes, story.epic, nonForeignAssets);
    const finalBlueprint: MBScriptBlueprint = {
      ...expandedBlueprint,
      scenes: matchedScenes,
    };

    const inserted = await db.get<{ id: number }>(
      `INSERT INTO mb_scripts (
         story_id, title, epic, pillar, hook_mood, selected_hook_index,
         duration_sec, theme_id, voice_provider, script_json, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, 'draft')
       RETURNING id`,
      story.id,
      finalBlueprint.title,
      finalBlueprint.epic,
      finalBlueprint.pillar,
      finalBlueprint.hookMood,
      finalBlueprint.selectedHookIndex || 0,
      finalBlueprint.durationSec,
      finalBlueprint.themeId,
      brand.voiceProvider || 'edge_neural_madhur',
      JSON.stringify(finalBlueprint)
    );
    const saved = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ?`, inserted!.id);
    res.status(201).json({ script: rowToScriptRecord(saved!) });
  });

  // Gemini expansion disabled — Finance ki files uses user-provided scripts, custom TTS API, and custom Flux image API.
  router.post('/scripts/:id/expand', (_req, res) => {
    res.status(410).json({
      error:
        'Gemini script expansion is disabled for Finance ki files. Edit or import your full script directly via JSON/CSV.',
    });
  });

  // ---------------- PROFESSIONAL JSON / CSV IMPORT & DEMO TEMPLATES ----------------
  router.get('/import/demo/:kind', (req, res) => {
    const kind = String(req.params.kind || '').toLowerCase();
    if (kind === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="financial_documentary_multi_story_demo.json"');
      res.send(buildDemoJsonPackage());
      return;
    }
    if (kind === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="financial_documentary_demo_10min.csv"');
      res.send(buildDemoUnifiedCsv());
      return;
    }
    if (kind === 'hooks-csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="financial_hooks_demo.csv"');
      res.send(buildDemoHooksCsv());
      return;
    }
    res.status(404).json({ error: 'Unknown demo template type. Use json, csv, or hooks-csv.' });
  });

  const importOptionsSchema = z.object({
    rawText: z.string().min(2).max(25 * 1024 * 1024),
    formatHint: z.enum(['auto', 'json', 'csv']).default('auto'),
    fallbackTitle: z.string().max(220).optional(),
    fallbackEpic: epicEnum.optional(),
    fallbackPillar: pillarEnum.optional(),
    fallbackTheme: themeEnum.optional(),
    fallbackVoice: voiceEnum.optional(),
    fallbackLanguage: z.enum(['hi', 'hinglish']).optional(),
    fallbackAspectRatio: z.enum(['16:9', '9:16']).optional(),
  });

  router.post('/import/preview', (req, res) => {
    const parsed = importOptionsSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid import payload.', details: parsed.error.flatten() });
      return;
    }
    try {
      const opts: DocumentaryImportOptions = {
        formatHint: parsed.data.formatHint,
        fallbackTitle: parsed.data.fallbackTitle,
        fallbackEpic: parsed.data.fallbackEpic,
        fallbackPillar: parsed.data.fallbackPillar,
        fallbackTheme: parsed.data.fallbackTheme,
        fallbackVoice: parsed.data.fallbackVoice,
        fallbackLanguage: parsed.data.fallbackLanguage,
        fallbackAspectRatio: parsed.data.fallbackAspectRatio,
      };
      const preview = parseDocumentaryImportInput(parsed.data.rawText, opts);
      res.json({ preview });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to parse import file.' });
    }
  });

  router.post('/import/commit', async (req, res) => {
    const commitSchema = importOptionsSchema.extend({
      saveToStudio: z.boolean().default(true),
      saveToVault: z.boolean().default(true),
      saveHooksToLibrary: z.boolean().default(true),
    });
    const parsed = commitSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid import commit request.', details: parsed.error.flatten() });
      return;
    }

    let preview;
    try {
      preview = parseDocumentaryImportInput(parsed.data.rawText, parsed.data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid JSON or CSV content.' });
      return;
    }

    const blockingIssues = preview.issues.filter(
      (issue) =>
        issue.severity === 'error' &&
        (parsed.data.saveToStudio ||
          parsed.data.saveToVault ||
          issue.code === 'batch_size_exceeded' ||
          issue.code === 'invalid_story_object')
    );
    if (blockingIssues.length > 0) {
      const sample = blockingIssues
        .slice(0, 5)
        .map((i) => i.message)
        .join(' | ');
      const extra = blockingIssues.length > 5 ? ` (+${blockingIssues.length - 5} more error(s))` : '';
      res.status(400).json({
        error: `Import blocked by ${blockingIssues.length} validation error(s): ${sample}${extra}`,
        issues: preview.issues,
        errorCount: preview.errorCount,
        warningCount: preview.warningCount,
        duplicateTitlesInBatch: preview.duplicateTitlesInBatch,
      });
      return;
    }

    if (parsed.data.saveToStudio || parsed.data.saveToVault) {
      const emptyScripts = preview.scripts.filter((s) => s.sceneCount === 0);
      if (emptyScripts.length > 0) {
        res.status(400).json({
          error: `Cannot import empty script(s) with 0 scenes: ${emptyScripts
            .map((s) => `"${s.title}"`)
            .join(', ')}. Add at least 1 scene per script before importing.`,
          issues: preview.issues,
          errorCount: preview.errorCount,
          warningCount: preview.warningCount,
          duplicateTitlesInBatch: preview.duplicateTitlesInBatch,
        });
        return;
      }
    }

    const db = getAppDb();
    const brand = await getMbBrandMeta();

    const { importedScripts, importedStories, skippedDuplicates, importedHooksCount } =
      await db.transaction(async (tx) => {
        const txScripts: MBScriptRecord[] = [];
        const txStories: MBStoryRecord[] = [];
        const txSkipped: Array<{ title: string; reason: string }> = [];
        let txHooksCount = 0;

        const existingHookRows = parsed.data.saveHooksToLibrary
          ? await tx.all<{ text: string }>(`SELECT text FROM phrases WHERE phrase_key LIKE 'FIN_%'`)
          : [];
        const existingHookTexts = new Set(existingHookRows.map((r) => r.text.trim().toLowerCase()));

        const insertHookIfNew = async (hook: {
          mood: MBHookMood;
          epic: MBEpic;
          spokenDevanagari: string;
          spokenHinglish: string;
        }) => {
          const primaryText = (hook.spokenDevanagari || hook.spokenHinglish || '').trim();
          if (primaryText.length < 8) return;
          if (existingHookTexts.has(primaryText.toLowerCase())) return;
          existingHookTexts.add(primaryText.toLowerCase());
          const phraseKey = `FIN_IMP_${Date.now()}_${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          const sentiment =
            hook.mood === 'strange'
              ? 'cautious'
              : hook.mood === 'question' || hook.mood === 'twist'
                ? 'neutral'
                : 'positive';
          await tx.run(
            `INSERT INTO phrases (
               phrase_key, language, category, sentiment, text, tags, cooldown_days, is_active, brand_group_id
             ) VALUES (?, 'hi', ?, ?, ?, ?::jsonb, 14, TRUE, ?)`,
            phraseKey,
            `fin_hook_${hook.mood}`,
            sentiment,
            primaryText,
            JSON.stringify([hook.epic, hook.mood, 'financial_documentary', 'imported', (hook.spokenHinglish || '').trim()]),
            brand.id
          );
          txHooksCount++;
        };

        const existingScriptRows = await tx.all<{ id: number; title: string }>(
          `SELECT id, title FROM mb_scripts`
        );
        const existingTitleSet = new Set(
          existingScriptRows.map((r) => String(r.title || '').trim().toLowerCase().replace(/\s+/g, ' '))
        );
        const existingStoryRows = await tx.all<{ id: number; title: string }>(
          `SELECT id, title FROM mb_stories`
        );
        const existingStoryTitleMap = new Map<string, number>();
        for (const r of existingStoryRows) {
          existingStoryTitleMap.set(String(r.title || '').trim().toLowerCase().replace(/\s+/g, ' '), Number(r.id));
        }

        for (const item of preview.scripts) {
          const normTitle = String(item.blueprint.title || item.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
          if (parsed.data.saveToStudio && existingTitleSet.has(normTitle)) {
            txSkipped.push({ title: item.title, reason: 'A story with this exact title already exists in Studio.' });
            continue;
          }
          // Keep freshly imported scenes strictly isolated with empty asset keys so the batch generator creates
          // dedicated Flux images for this exact story instead of borrowing other stories' fin_gen_s* assets.
          const cleanScenes = item.blueprint.scenes.map((sc) => ({
            ...sc,
            imageAssetKey: '',
            imageAssetId: null,
            secondaryImageAssetKey: '',
            secondaryImageAssetId: null,
          }));
          const classified = classifyEpicAndPillar({
            title: item.blueprint.title || item.title,
            summary: item.summary,
            scenes: cleanScenes,
            currentEpic: item.blueprint.epic,
            currentPillar: item.blueprint.pillar,
          });
          const estSec = estimateHindiSpeechDurationSec(cleanScenes);
          const autoBucket = roundDurationBucket(estSec);
          const titlesToStrip = [
            item.blueprint.title,
            item.blueprint.titleHinglish,
            item.blueprint.thumbnailConcept?.headlineHi,
            item.blueprint.thumbnailConcept?.headlineHinglish,
          ].filter((t): t is string => Boolean(t && t.trim()));
          const cleanedThumbPrompt = item.blueprint.thumbnailConcept?.imagePrompt
            ? sanitizeImagePromptNoText(item.blueprint.thumbnailConcept.imagePrompt, titlesToStrip)
            : undefined;
          const ensuredThumbPrompt = cleanedThumbPrompt
            ? /zero text|no text/i.test(cleanedThumbPrompt)
              ? cleanedThumbPrompt
              : `${cleanedThumbPrompt}. Strictly zero text, no words, no letters, no logos.`
            : undefined;
          const sanitizedThumbConcept = item.blueprint.thumbnailConcept
            ? {
                ...item.blueprint.thumbnailConcept,
                imageAssetKey: '',
                imageAssetId: null,
                colorScheme: sanitizeImagePromptNoText(
                  item.blueprint.thumbnailConcept.colorScheme || 'Obsidian slate background, warm bullion gold accent',
                  titlesToStrip
                ),
                imagePrompt: ensuredThumbPrompt,
              }
            : undefined;
          const blueprint: MBScriptBlueprint = {
            ...item.blueprint,
            epic: classified.epic,
            pillar: classified.pillar,
            durationSec: autoBucket,
            scenes: cleanScenes,
            thumbnailConcept: sanitizedThumbConcept,
          };
          let createdStoryId: number | null = existingStoryTitleMap.get(normTitle) ?? null;
          if (parsed.data.saveToVault && !createdStoryId) {
            const storyKey = `fin_imp_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
            const insertedStory = await tx.get<Record<string, unknown>>(
              `INSERT INTO mb_stories (
                 story_key, epic, pillar, source_type, source_ref, title, summary,
                 characters_json, default_hook_mood, default_theme, script_json, status
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?::jsonb, 'ready')
               RETURNING *`,
              storyKey,
              classified.epic,
              classified.pillar,
              blueprint.sourceType,
              blueprint.sourceRef,
              item.title,
              item.summary,
              JSON.stringify(blueprint.characters || ['wall_street']),
              blueprint.hookMood,
              blueprint.themeId,
              JSON.stringify(blueprint)
            );
            if (insertedStory) {
              createdStoryId = Number(insertedStory.id);
              existingStoryTitleMap.set(normTitle, createdStoryId);
              txStories.push(rowToStoryRecord(insertedStory));
            }
          }
          if (parsed.data.saveToStudio) {
            const insertedScript = await tx.get<Record<string, unknown>>(
              `INSERT INTO mb_scripts (
                 story_id, title, epic, pillar, hook_mood, selected_hook_index,
                 duration_sec, theme_id, voice_provider, script_json, status
               ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?::jsonb, 'draft')
               RETURNING *`,
              createdStoryId,
              blueprint.title,
              blueprint.epic,
              blueprint.pillar,
              blueprint.hookMood,
              blueprint.durationSec,
              blueprint.themeId,
              item.voiceProvider || brand.voiceProvider || 'edge_neural_madhur',
              JSON.stringify(blueprint)
            );
            existingTitleSet.add(normTitle);
            if (insertedScript) txScripts.push(rowToScriptRecord(insertedScript));
          }

          if (parsed.data.saveHooksToLibrary) {
            for (const h of blueprint.hooks || []) {
              await insertHookIfNew({
                mood: h.mood,
                epic: classified.epic,
                spokenDevanagari: h.spokenDevanagari || h.spokenLine,
                spokenHinglish: h.spokenHinglish || '',
              });
            }
          }
        }

        if (parsed.data.saveHooksToLibrary) {
          for (const h of preview.standaloneHooks) {
            await insertHookIfNew(h);
          }
        }

        return {
          importedScripts: txScripts,
          importedStories: txStories,
          skippedDuplicates: txSkipped,
          importedHooksCount: txHooksCount,
        };
      });

    const duplicateWarnings = skippedDuplicates.map(
      (d) => `Skipped duplicate story "${d.title}": ${d.reason}`
    );
    res.status(201).json({
      detectedFormat: preview.detectedFormat,
      detectedLayout: preview.detectedLayout,
      importedScripts,
      importedStories,
      skippedDuplicates,
      importedHooksCount,
      warnings: [...preview.warnings, ...duplicateWarnings],
      issues: preview.issues,
      errorCount: preview.errorCount,
      warningCount: preview.warningCount,
      duplicateTitlesInBatch: preview.duplicateTitlesInBatch,
    });
  });

  router.patch('/scripts/:id', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const existingRow = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!existingRow) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const existing = rowToScriptRecord(existingRow);

    const schema = z.object({
      title: z.string().min(2).max(200).optional(),
      selectedHookIndex: z.number().int().min(0).max(5).optional(),
      themeId: themeEnum.optional(),
      voiceProvider: voiceEnum.optional(),
      script: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid script update.' });
      return;
    }

    let nextBlueprint: MBScriptBlueprint = parsed.data.script
      ? (parsed.data.script as unknown as MBScriptBlueprint)
      : { ...existing.script };

    const nextHookIndex = parsed.data.selectedHookIndex ?? nextBlueprint.selectedHookIndex ?? 0;
    const nextThemeId = parsed.data.themeId ?? nextBlueprint.themeId;

    // Sync hook 0 narration/Devanagari/caption cleanly whenever hook selector changes or active hook is edited
    const rawHooks = nextBlueprint.hooks || [];
    const safeHookIndex = rawHooks.length > 0 ? Math.max(0, Math.min(rawHooks.length - 1, nextHookIndex)) : 0;
    const shouldSyncHook =
      parsed.data.selectedHookIndex !== undefined ||
      (parsed.data.script !== undefined && rawHooks[safeHookIndex] !== undefined);
    if (shouldSyncHook && rawHooks[safeHookIndex] && nextBlueprint.scenes?.[0]) {
      const chosen = rawHooks[safeHookIndex];
      const hookChanged = parsed.data.selectedHookIndex !== undefined;
      nextBlueprint = {
        ...nextBlueprint,
        selectedHookIndex: safeHookIndex,
        hookMood: chosen.mood,
        scenes: nextBlueprint.scenes.map((s, idx) =>
          idx === 0
            ? {
                ...s,
                narrationLine: hookChanged ? chosen.spokenLine : s.narrationLine || chosen.spokenLine,
                narrationDevanagari: hookChanged
                  ? chosen.spokenDevanagari || chosen.spokenLine
                  : s.narrationDevanagari || chosen.spokenDevanagari || chosen.spokenLine,
                onScreenCaption: hookChanged ? chosen.onScreenText : s.onScreenCaption || chosen.onScreenText,
                captionHighlightWords: hookChanged
                  ? chosen.highlightWords
                  : s.captionHighlightWords?.length
                    ? s.captionHighlightWords
                    : chosen.highlightWords,
                hookShift: hookChanged ? true : s.hookShift,
              }
            : s
        ),
      };
    }

    if (parsed.data.themeId) {
      nextBlueprint = {
        ...nextBlueprint,
        themeId: parsed.data.themeId,
        scenes: nextBlueprint.scenes.map((s) => ({ ...s, moodTheme: parsed.data.themeId! })),
      };
    }

    const nextTitle = parsed.data.title || nextBlueprint.title || existing.title;
    const nextVoice = parsed.data.voiceProvider || existing.voiceProvider;
    const nextEpic = nextBlueprint.epic || existing.epic;
    const nextPillar = nextBlueprint.pillar || existing.pillar;
    const nextDuration = nextBlueprint.durationSec || existing.durationSec;

    await db.run(
      `UPDATE mb_scripts
       SET title = ?, epic = ?, pillar = ?, duration_sec = ?,
           selected_hook_index = ?, hook_mood = ?, theme_id = ?, voice_provider = ?,
           script_json = ?::jsonb, updated_at = NOW()
       WHERE id = ?`,
      nextTitle,
      nextEpic,
      nextPillar,
      nextDuration,
      nextBlueprint.selectedHookIndex,
      nextBlueprint.hookMood,
      nextThemeId,
      nextVoice,
      JSON.stringify({ ...nextBlueprint, title: nextTitle, epic: nextEpic, pillar: nextPillar, themeId: nextThemeId, durationSec: nextDuration }),
      id
    );

    const updated = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ?`, id);
    res.json({ script: rowToScriptRecord(updated!) });
  });

  router.post('/scripts/:id/auto-assign-dual-images', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const existingRow = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!existingRow) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const existing = rowToScriptRecord(existingRow);

    const schema = z.object({
      assetIds: z.array(z.number().int().positive()).max(200).optional(),
      preferUploadedOnly: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    const opts = parsed.success ? parsed.data : {};

    const allAssets = await listMbVisualAssets(db);
    if (allAssets.length === 0) {
      res.status(400).json({ error: 'Visual Vault has no assets to assign.' });
      return;
    }

    // By default, strictly scope auto-assign to THIS script's own assets — never borrow fin_gen_s* from other stories
    const ownPrefix = `fin_gen_s${id}_`;
    let pool = allAssets.filter((a) => a.scriptId === id || a.assetKey.startsWith(ownPrefix));
    if (opts.assetIds && opts.assetIds.length > 0) {
      const idOrder = new Map(opts.assetIds.map((aid, idx) => [aid, idx]));
      const filtered = allAssets
        .filter((a) => idOrder.has(a.id))
        .sort((a, b) => (idOrder.get(a.id) ?? 0) - (idOrder.get(b.id) ?? 0));
      if (filtered.length > 0) pool = filtered;
    } else if (opts.preferUploadedOnly && pool.length === 0) {
      pool = allAssets.filter(
        (a) => a.source === 'uploaded' && !a.assetKey.startsWith('fin_gen_s') && (!a.scriptId || a.scriptId === id)
      );
    }
    if (pool.length === 0) {
      res.status(400).json({
        error: `No images belong to this story yet (Script #${id}). Generate images for this story first, or select specific assets.`,
      });
      return;
    }

    // Match explicit naming conventions like "01_a", "scene_1_a", "s01a", "1b", "scene_1_b"
    const findNamedShot = (sceneNum: number, shot: 'a' | 'b') => {
      const numPatterns = [
        new RegExp(`^(?:scene|sc|s)?0*${sceneNum}[_\\s-]*${shot}(?:\\b|\\.|_|$)`, 'i'),
        new RegExp(`(?:scene|sc)[_\\s-]*0*${sceneNum}[_\\s-]*(?:shot[_\\s-]*)?${shot === 'a' ? '(?:a|1)' : '(?:b|2)'}(?:\\b|\\.|_|$)`, 'i'),
      ];
      return pool.find((a) => numPatterns.some((re) => re.test(a.title.trim())));
    };

    const nextScenes = existing.script.scenes.map((sc, idx) => {
      const sceneNum = idx + 1;
      const namedA = findNamedShot(sceneNum, 'a');
      const fallbackA = pool[(idx * 2) % pool.length];
      const shotA = namedA || fallbackA;

      const namedB = findNamedShot(sceneNum, 'b');
      let shotB = namedB || pool[(idx * 2 + 1) % pool.length];
      if (shotB.assetKey === shotA.assetKey) {
        shotB =
          pool.find((a) => a.assetKey !== shotA.assetKey) ||
          allAssets.find((a) => a.assetKey !== shotA.assetKey) ||
          shotA;
      }

      return {
        ...sc,
        imageAssetKey: shotA.assetKey,
        imageAssetId: shotA.id,
        imageTitle: shotA.title,
        secondaryImageAssetKey: shotB.assetKey,
        secondaryImageAssetId: shotB.id,
        secondaryImageTitle: shotB.title,
        secondaryCropPreset: sc.secondaryCropPreset || (sc.cropPreset === 'full' ? 'closeup_center' : 'full'),
      };
    });

    const nextBlueprint: MBScriptBlueprint = {
      ...existing.script,
      scenes: nextScenes,
    };

    await db.run(
      `UPDATE mb_scripts SET script_json = ?::jsonb, updated_at = NOW() WHERE id = ?`,
      JSON.stringify(nextBlueprint),
      id
    );
    const updated = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ?`, id);
    res.json({
      script: rowToScriptRecord(updated!),
      assignedScenes: nextScenes.length,
      poolSize: pool.length,
    });
  });

  router.delete('/scripts/:id', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const cleanup = await deleteScriptWithAssets(db, id);
    res.json({ ok: true, cleanup });
  });

  // ---------------- LIVE SERVER-RENDERED SCENE FRAME PREVIEW ----------------
  router.get('/scripts/:id/scene/:index/preview.png', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const index = Number(req.params.index);
    const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!row) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const scriptRec = rowToScriptRecord(row);
    const scene = scriptRec.script.scenes?.[index];
    if (!scene) {
      res.status(404).json({ error: 'Scene not found.' });
      return;
    }
    const brand = await getMbBrandMeta();
    const resolved =
      (scene.imageAssetId ? await resolveMbAssetDiskPath(db, scene.imageAssetId) : null) ||
      (scene.imageAssetKey ? await resolveMbAssetDiskPath(db, scene.imageAssetKey) : null);

    if (!resolved) {
      res.status(404).json({ error: 'Scene artwork missing.' });
      return;
    }

    const rawHooks = scriptRec.script.hooks || [];
    const safeHookIdx =
      rawHooks.length > 0
        ? Math.max(0, Math.min(rawHooks.length - 1, scriptRec.selectedHookIndex ?? scriptRec.script.selectedHookIndex ?? 0))
        : 0;
    const activeHook = rawHooks[safeHookIdx];
    const previewScene =
      index === 0 && activeHook
        ? {
            ...scene,
            narrationLine: activeHook.spokenLine || scene.narrationLine,
            narrationDevanagari: activeHook.spokenDevanagari || activeHook.spokenLine || scene.narrationDevanagari,
            onScreenCaption: activeHook.onScreenText || scene.onScreenCaption,
            captionHighlightWords: activeHook.highlightWords?.length
              ? activeHook.highlightWords
              : scene.captionHighlightWords,
          }
        : scene;

    try {
      const png = await renderMbSceneFramePng({
        scene: previewScene,
        assetPath: resolved.filePath,
        epic: scriptRec.epic,
        pillar: scriptRec.pillar,
        themeId: scriptRec.themeId,
        sceneCount: scriptRec.script.scenes.length,
        language: scriptRec.script.language || 'hi',
        sourceType: scriptRec.script.sourceType,
        sourceRef: scriptRec.script.sourceRef,
        width: 540,
        height: 960,
        brandWordmark: brand.wordmark,
        brandHandle: brand.handle,
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-store');
      res.send(png);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Preview render failed.' });
    }
  });

  // ---------------- CUSTOM VOICEOVER UPLOAD & AUDITION ----------------
  router.post('/scripts/:id/upload-voice', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const existingRow = await db.get<Record<string, unknown>>(`SELECT id, audio_path FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!existingRow) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }

    const schema = z.object({
      dataUrl: z.string().min(40).max(22_000_000),
      fileName: z.string().min(1).max(160).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid voiceover audio upload (max 15 MB).' });
      return;
    }

    const match = parsed.data.dataUrl.match(/^data:audio\/(mpeg|mp3|wav|x-wav|mp4|m4a|x-m4a|ogg|webm);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      res.status(400).json({ error: 'Supported voiceover formats: MP3, WAV, M4A, OGG, or WebM audio.' });
      return;
    }
    const rawSubtype = match[1].toLowerCase();
    const ext =
      rawSubtype === 'mpeg' || rawSubtype === 'mp3'
        ? '.mp3'
        : rawSubtype.includes('wav')
          ? '.wav'
          : rawSubtype.includes('m4a') || rawSubtype === 'mp4'
            ? '.m4a'
            : rawSubtype === 'ogg'
              ? '.ogg'
              : '.webm';
    const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buf.length < 1024 || buf.length > 16 * 1024 * 1024) {
      res.status(400).json({ error: 'Voiceover file must be between 1 KB and 15 MB.' });
      return;
    }

    const voiceDir = path.join(config.storageDir, 'mb_voices');
    fs.mkdirSync(voiceDir, { recursive: true });
    const safeName = `mb_voice_s${id}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}${ext}`;
    const outAbs = path.join(voiceDir, safeName);
    fs.writeFileSync(outAbs, buf);

    // Clean up previous custom voice if it was inside mb_voices
    const prev = existingRow.audio_path ? String(existingRow.audio_path) : '';
    if (prev && path.resolve(prev).startsWith(path.resolve(voiceDir) + path.sep) && fs.existsSync(prev)) {
      try { fs.unlinkSync(prev); } catch { /* ignore */ }
    }

    await db.run(`UPDATE mb_scripts SET audio_path = ?, updated_at = NOW() WHERE id = ?`, outAbs, id);
    const updated = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ?`, id);
    res.json({ script: rowToScriptRecord(updated!) });
  });

  router.delete('/scripts/:id/custom-voice', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const row = await db.get<{ audio_path: string | null }>(`SELECT audio_path FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!row) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const voiceDir = path.resolve(config.storageDir, 'mb_voices');
    if (row.audio_path && path.resolve(row.audio_path).startsWith(voiceDir + path.sep) && fs.existsSync(row.audio_path)) {
      try { fs.unlinkSync(row.audio_path); } catch { /* ignore */ }
    }
    await db.run(`UPDATE mb_scripts SET audio_path = NULL, updated_at = NOW() WHERE id = ?`, id);
    const updated = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ?`, id);
    res.json({ script: rowToScriptRecord(updated!) });
  });

  router.post('/scripts/:id/preview-voice', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!row) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const scriptRec = rowToScriptRecord(row);
    const bodySchema = z.object({
      voiceProvider: voiceEnum.optional(),
      narrationStyle: narrationStyleEnum.optional(),
      customStylePrompt: z.string().max(400).optional(),
    });
    const parsedBody = bodySchema.safeParse(req.body || {});
    const opts = parsedBody.success ? parsedBody.data : {};
    const voiceProvider = (opts.voiceProvider as MBVoiceId) || scriptRec.voiceProvider;
    const activeHook = scriptRec.script.hooks?.[scriptRec.selectedHookIndex] || scriptRec.script.hooks?.[0];
    const scene0 = scriptRec.script.scenes?.[0];
    const sampleText = (
      activeHook?.spokenDevanagari ||
      scene0?.narrationDevanagari ||
      activeHook?.spokenLine ||
      scene0?.narrationLine ||
      scriptRec.title
    ).trim();

    const tmpDir = path.join(config.temporaryDir, `mb_prev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const synth = await synthesizeMbSceneVoice({
        text: sampleText,
        preferredProvider: voiceProvider,
        role: 'hook',
        narrationStyle: opts.narrationStyle,
        customStylePrompt: opts.customStylePrompt,
        workDir: tmpDir,
        fileStem: 'preview',
      });
      const wavBuf = fs.readFileSync(synth.wavPath);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-Voice-Provider', synth.providerUsed);
      res.setHeader('X-Voice-Name', synth.voiceName);
      res.setHeader('X-Voice-Fallback', synth.fallbackUsed ? '1' : '0');
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuf);
    } catch (err) {
      const statusCode = sanitizeHttpErrorStatus((err as Error & { statusCode?: number }).statusCode || 500);
      res.status(statusCode).json({ error: err instanceof Error ? err.message : 'Voice preview failed.' });
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  // ---------------- VOICE HOOK & SCENE TIMELINE PROBE (ZERO-AI EDGE TTS) ----------------
  router.post('/alignment/probe', async (req, res) => {
    const bodySchema = z.object({
      scriptId: z.number().int().positive().optional(),
      storyId: z.number().int().positive().optional(),
      hookIndex: z.number().int().min(0).max(5).optional(),
      voiceProvider: voiceEnum.optional(),
      scope: z.enum(['hook', 'full']).default('hook'),
      narrationStyle: narrationStyleEnum.optional(),
      overrideTexts: z
        .array(
          z.object({
            sceneIndex: z.number().int().min(0).max(14),
            text: z.string().max(1200),
          })
        )
        .optional(),
    });
    const parsedBody = bodySchema.safeParse(req.body || {});
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Invalid voice alignment probe request.' });
      return;
    }
    const opts = parsedBody.data;
    if (!opts.scriptId && !opts.storyId) {
      res.status(400).json({ error: 'Either scriptId or storyId is required to probe audio timing.' });
      return;
    }

    const db = getAppDb();
    let blueprint: MBScriptBlueprint | null = null;
    let defaultVoice: MBVoiceId = 'edge_neural_madhur';
    let selectedHookIdx = opts.hookIndex ?? 0;

    if (opts.scriptId) {
      const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, opts.scriptId);
      if (!row) {
        res.status(404).json({ error: 'Script not found.' });
        return;
      }
      const scriptRec = rowToScriptRecord(row);
      blueprint = scriptRec.script;
      defaultVoice = scriptRec.voiceProvider;
      if (opts.hookIndex === undefined) selectedHookIdx = scriptRec.selectedHookIndex;
    } else if (opts.storyId) {
      const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_stories WHERE id = ? LIMIT 1`, opts.storyId);
      if (!row) {
        res.status(404).json({ error: 'Story not found.' });
        return;
      }
      const storyRec = rowToStoryRecord(row);
      blueprint = storyRec.script;
      if (opts.hookIndex === undefined) selectedHookIdx = storyRec.script.selectedHookIndex || 0;
    }

    const scenes = blueprint?.scenes || [];
    if (scenes.length === 0) {
      res.status(400).json({ error: 'Target script has no scenes to probe.' });
      return;
    }

    const overrideMap = new Map<number, string>(
      (opts.overrideTexts || []).map((o) => [o.sceneIndex, o.text])
    );
    const activeHook =
      blueprint?.hooks?.[Math.max(0, Math.min((blueprint.hooks?.length || 1) - 1, selectedHookIdx))] ||
      blueprint?.hooks?.[0];
    const voiceProvider = (opts.voiceProvider as MBVoiceId) || defaultVoice;
    const indicesToProbe = opts.scope === 'full' ? scenes.slice(0, 12).map((_s, idx) => idx) : [0];

    const tmpDir = path.join(config.temporaryDir, `mb_align_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const measured: Array<{
        sceneIndex: number;
        measuredDurationSec: number;
        leadingTrimSec: number;
        wordBoundaries: EdgeWordBoundary[];
        voiceName: string;
      }> = [];
      let voiceProviderUsed = String(voiceProvider);
      let voiceName = String(voiceProvider);
      let fallbackUsed = false;
      let hookAudioDataUrl: string | null = null;

      for (const sIdx of indicesToProbe) {
        const sc = scenes[sIdx];
        const fallbackText =
          sIdx === 0
            ? activeHook?.spokenDevanagari ||
              sc.narrationDevanagari ||
              activeHook?.spokenLine ||
              sc.narrationLine ||
              blueprint?.title ||
              ''
            : sc.narrationDevanagari || sc.narrationLine || sc.onScreenCaption || '';
        const textToSynth = (overrideMap.get(sIdx) || fallbackText).trim();

        const synth = await synthesizeMbSceneVoice({
          text: textToSynth,
          preferredProvider: voiceProvider,
          role: sc.role,
          narrationStyle: opts.narrationStyle || 'epic_mystery',
          workDir: tmpDir,
          fileStem: `align_s${sIdx}`,
          skipMaya2: true,
          skipFallbackCheck: true,
        });

        voiceProviderUsed = synth.providerUsed;
        voiceName = synth.voiceName;
        if (synth.fallbackUsed) fallbackUsed = true;

        if (sIdx === 0 && fs.existsSync(synth.wavPath)) {
          const wavBuf = fs.readFileSync(synth.wavPath);
          hookAudioDataUrl = `data:audio/wav;base64,${wavBuf.toString('base64')}`;
        }

        measured.push({
          sceneIndex: sIdx,
          measuredDurationSec: Number((synth.durationSec || 0).toFixed(2)),
          leadingTrimSec: Number((synth.leadingTrimSec || 0).toFixed(3)),
          wordBoundaries: synth.wordBoundaries || [],
          voiceName: synth.voiceName,
        });
      }

      res.json({
        scope: opts.scope,
        voiceProviderUsed,
        voiceName,
        fallbackUsed,
        hookAudioDataUrl,
        scenes: measured,
      });
    } catch (err) {
      const statusCode = sanitizeHttpErrorStatus((err as Error & { statusCode?: number }).statusCode || 500);
      res.status(statusCode).json({ error: err instanceof Error ? err.message : 'Voice alignment probe failed.' });
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  // ---------------- RENDER MP4 VIDEO (16:9 YouTube default or 9:16 Short) ----------------
  const renderOptsSchema = z.object({
    voiceProvider: voiceEnum.optional(),
    narrationStyle: narrationStyleEnum.optional(),
    customStylePrompt: z.string().max(400).optional(),
    musicEnabled: z.boolean().optional(),
    musicVolume: z.number().min(0).max(1).optional(),
    sfxEnabled: z.boolean().optional(),
    aspectRatio: z.enum(['16:9', '9:16']).optional(),
    renderMode: z.enum(['fast', 'cinema', 'cinema_720']).optional(),
    templateId: z.string().trim().max(80).optional(),
    thumbnailStyleId: z.string().trim().max(80).optional(),
    regenerateThumbnailOnRerender: z.boolean().optional(),
  });

  async function queueScriptRenderJob(
    db: ReturnType<typeof getAppDb>,
    row: Record<string, unknown>,
    opts: z.infer<typeof renderOptsSchema>,
    brand: Awaited<ReturnType<typeof getMbBrandMeta>>
  ): Promise<{ jobId: string; scriptId: number; title: string; status: 'QUEUED' }> {
    const id = Number(row.id);
    const scriptRec = rowToScriptRecord(row);

    const existingActive = await db.get<{ job_id: string; status: string }>(
      `SELECT job_id, status FROM render_jobs
       WHERE job_type = 'mb_rahasya_video'
         AND status IN ('PENDING', 'QUEUED', 'RUNNING')
         AND input_manifest->>'scriptId' = ?
       ORDER BY id DESC LIMIT 1`,
      String(id)
    );
    if (existingActive?.job_id) {
      return {
        jobId: existingActive.job_id,
        scriptId: id,
        title: scriptRec.title,
        status: 'QUEUED',
      };
    }

    const aspectRatio = opts.aspectRatio || scriptRec.script.aspectRatio || '16:9';
    const renderMode = opts.renderMode || 'cinema';
    const isLandscape = aspectRatio !== '9:16';
    const customVoicePath = row.audio_path && fs.existsSync(String(row.audio_path)) ? String(row.audio_path) : null;
    const voiceProvider = opts.voiceProvider || scriptRec.voiceProvider;

    const rawHooks = scriptRec.script.hooks || [];
    const safeHookIdx =
      rawHooks.length > 0
        ? Math.max(0, Math.min(rawHooks.length - 1, scriptRec.selectedHookIndex ?? scriptRec.script.selectedHookIndex ?? 0))
        : 0;
    const activeHook = rawHooks[safeHookIdx];
    const shouldReplaceScene1 = inferHookMode(scriptRec.script) !== 'prepend';
    const renderBlueprint: MBScriptBlueprint = {
      ...scriptRec.script,
      selectedHookIndex: safeHookIdx,
      hookMood: activeHook?.mood || scriptRec.script.hookMood || scriptRec.hookMood,
      scenes: scriptRec.script.scenes.map((s, idx) =>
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

    const jobId = `arth_vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    // Reserve deterministic anti-repeat cooldown slot AT ENQUEUE TIME so concurrent/bulk 100-story
    // queues never race or collide on template, motion profile, opening type, SFX pack, or BGM track.
    await ensureRenderManifestTable(db);
    const activeManifestHistory = await loadActiveManifestHistory(db, jobId, 40);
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
    const scriptTags = Array.from(
      new Set(
        renderBlueprint.scenes.flatMap((s) =>
          parseNarrativeBeatTags(
            `${s.narrationDevanagari || ''} ${s.narrationLine || ''} ${s.onScreenCaption || ''}`
          ).tags
        )
      )
    );
    const reserved = scheduleEpisodeManifest({
      history: activeManifestHistory,
      storyId: String(id),
      episodeKey: `${id}:${renderBlueprint.title || scriptRec.title}`,
      availableBgmTracks: diskBgmFiles,
      requestedTemplateId: opts.templateId || 'auto',
      scriptTags,
    });
    const brollKeys = renderBlueprint.scenes.map((s) => s.imageAssetKey).filter(Boolean) as string[];
    await upsertRenderManifest(db, {
      jobId,
      storyId: String(id),
      status: 'QUEUED',
      motionProfile: reserved.motionProfile.id,
      templateId: reserved.template.id,
      openingType: reserved.openingType,
      bgmTrackId: reserved.bgmTrackId,
      sfxPackId: reserved.sfxPackId,
      accentTrim: reserved.accentTrim,
      brollAssetKeys: brollKeys,
    });

    const manifestJson = JSON.stringify({
      scriptId: id,
      title: renderBlueprint.title || scriptRec.title,
      epic: renderBlueprint.epic || scriptRec.epic,
      pillar: renderBlueprint.pillar || scriptRec.pillar,
      hookMood: renderBlueprint.hookMood || scriptRec.hookMood,
      selectedHookIndex: safeHookIdx,
      aspectRatio,
      renderMode,
      requestedTemplateId: opts.templateId || 'auto',
      renderTemplateId: reserved.template.id,
      motionProfile: reserved.motionProfile.id,
      openingType: reserved.openingType,
      bgmTrackFile: reserved.bgmTrackId,
      sfxPackId: reserved.sfxPackId,
      accentTrim: reserved.accentTrim,
      voiceProvider,
      narrationStyle: opts.narrationStyle || 'epic_mystery',
      customStylePrompt: opts.customStylePrompt,
      musicEnabled: opts.musicEnabled,
      musicVolume: opts.musicVolume,
      sfxEnabled: opts.sfxEnabled,
      brandWordmark: brand.wordmark,
      brandHandle: brand.handle,
      brandGroupId: brand.id ?? null,
    });

    await db.run(
      `INSERT INTO render_jobs (
         job_id, job_type, status, progress, format, theme, input_manifest,
         brand_group_id, generation_source, generation_reason, started_at
       ) VALUES (?, 'mb_rahasya_video', 'QUEUED', 2, ?, ?, ?::jsonb, ?, 'arth_rahasya_studio', ?, NOW())`,
      jobId,
      isLandscape ? 'landscape' : 'vertical',
      renderBlueprint.themeId || scriptRec.themeId,
      manifestJson,
      brand.id ?? null,
      `Finance ki files: ${scriptRec.title}`
    );

    void workerPool
      .runInLane('render', async () => {
        await renderMbRahasyaVideo(db, {
          jobId,
          scriptId: id,
          blueprint: { ...renderBlueprint, aspectRatio },
          aspectRatio,
          renderMode,
          templateId: opts.templateId || 'auto',
          thumbnailStyleId: opts.thumbnailStyleId,
          regenerateThumbnailOnRerender: opts.regenerateThumbnailOnRerender,
          voiceProvider,
          narrationStyle: opts.narrationStyle,
          customStylePrompt: opts.customStylePrompt,
          customVoicePath,
          musicEnabled: opts.musicEnabled,
          musicVolume: opts.musicVolume,
          sfxEnabled: opts.sfxEnabled,
          brandWordmark: brand.wordmark,
          brandHandle: brand.handle,
          brandGroupId: brand.id,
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
            (err instanceof Error ? err.message : 'Video rendering failed.').slice(0, 800),
            jobId
          );
        } catch {
          // ignore fallback status write
        }
      });

    return {
      jobId,
      scriptId: id,
      title: scriptRec.title,
      status: 'QUEUED',
    };
  }

  router.post('/scripts/:id/render-video', async (req, res) => {
    const db = getAppDb();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script ID.' });
      return;
    }
    const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!row) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const parsedBody = renderOptsSchema.safeParse(req.body || {});
    const opts = parsedBody.success ? parsedBody.data : {};
    if (opts.templateId && opts.templateId !== 'auto' && opts.templateId !== 'random' && !DOC_RENDER_TEMPLATE_MAP[opts.templateId]) {
      res.status(400).json({ error: `Unknown render template "${opts.templateId}".` });
      return;
    }

    const rec = rowToScriptRecord(row);
    // Unconditional strict image-readiness gate: pending / placeholder stories cannot render video
    const allAssets = await listMbVisualAssets(db);
    const assetKeySet = new Set(allAssets.map((a) => a.assetKey));
    const readiness = evaluateScriptImageReadiness(rec.script, assetKeySet, { scriptId: id });
    if (!readiness.canRenderVideo) {
      res.status(422).json({
        error: formatImagePendingRenderError(readiness, rec.title),
        imagesPending: true,
        imageReadiness: readiness,
      });
      return;
    }
    // Pre-render Hindi TTS API health gate (skip only when an uploaded custom voice file exists)
    const hasCustomVoice = Boolean(row.audio_path && fs.existsSync(String(row.audio_path)));
    if (!hasCustomVoice) {
      const effectiveVoiceProvider = opts.voiceProvider || rec.voiceProvider;
      const ttsCheck = await verifyCustomTtsReadyForRender(db, effectiveVoiceProvider);
      if (!ttsCheck.ok && !ttsCheck.fallbackAllowed) {
        res.status(424).json({
          error: ttsCheck.error || 'Hindi TTS API is not responding. Video render stopped because fallback is disabled.',
          ttsCheckFailed: true,
          fallbackAllowed: false,
          health: ttsCheck.health,
        });
        return;
      }
    }

    const brand = await getMbBrandMeta();
    const queued = await queueScriptRenderJob(db, row, opts, brand);

    res.status(202).json({
      queued: true,
      jobId: queued.jobId,
      scriptId: queued.scriptId,
      status: queued.status,
      progress: 2,
    });
  });

  // ---------------- BULK RENDER QUEUE (MULTIPLE IMPORTED STORIES) ----------------
  router.post('/scripts/bulk-render', async (req, res) => {
    const bulkSchema = renderOptsSchema.extend({
      scriptIds: z.array(z.number().int().positive()).min(1).max(250),
    });
    const parsed = bulkSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide between 1 and 250 valid script IDs to queue.', details: parsed.error.flatten() });
      return;
    }

    const uniqueIds = Array.from(new Set(parsed.data.scriptIds));
    const db = getAppDb();
    const brand = await getMbBrandMeta();
    const { scriptIds: _omit, ...renderOpts } = parsed.data;
    if (renderOpts.templateId && renderOpts.templateId !== 'auto' && renderOpts.templateId !== 'random' && !DOC_RENDER_TEMPLATE_MAP[renderOpts.templateId]) {
      res.status(400).json({ error: `Unknown render template "${renderOpts.templateId}".` });
      return;
    }

    const placeholders = uniqueIds.map(() => '?').join(', ');
    const [rows, allAssets] = await Promise.all([
      db.all<Record<string, unknown>>(
        `SELECT * FROM mb_scripts WHERE id IN (${placeholders})`,
        ...uniqueIds
      ),
      listMbVisualAssets(db),
    ]);
    const byId = new Map<number, Record<string, unknown>>(rows.map((r) => [Number(r.id), r]));
    const assetKeySet = new Set(allAssets.map((a) => a.assetKey));

    // Block bulk render if any selected script still has pending / placeholder images
    const pendingScripts: Array<{ scriptId: number; title: string; missingCount: number; message: string }> = [];
    for (const sid of uniqueIds) {
      const row = byId.get(sid);
      if (!row) continue;
      const rec = rowToScriptRecord(row);
      const readiness = evaluateScriptImageReadiness(rec.script, assetKeySet, { scriptId: sid });
      if (!readiness.canRenderVideo) {
        pendingScripts.push({
          scriptId: sid,
          title: rec.title,
          missingCount: readiness.pendingShots,
          message: formatImagePendingRenderError(readiness, rec.title),
        });
      }
    }
    if (pendingScripts.length > 0) {
      res.status(422).json({
        error:
          pendingScripts.length === 1
            ? pendingScripts[0].message
            : `${pendingScripts.length} selected stories still have pending images (${pendingScripts.map((p) => `"${p.title}"`).join(', ')}). Generate all scene images first before rendering.`,
        imagesPending: true,
        pendingScripts,
      });
      return;
    }

    // Pre-render TTS health check once per distinct voice provider needed across the batch
    const providersToCheck = new Set<string>();
    for (const sid of uniqueIds) {
      const row = byId.get(sid);
      if (!row) continue;
      const hasCustomVoice = Boolean(row.audio_path && fs.existsSync(String(row.audio_path)));
      if (!hasCustomVoice) {
        const vp = renderOpts.voiceProvider || rowToScriptRecord(row).voiceProvider;
        if (vp) providersToCheck.add(vp);
      }
    }
    for (const vp of providersToCheck) {
      const ttsCheck = await verifyCustomTtsReadyForRender(db, vp);
      if (!ttsCheck.ok && !ttsCheck.fallbackAllowed) {
        res.status(424).json({
          error: ttsCheck.error || 'Hindi TTS API is not responding. Bulk render stopped because fallback is disabled.',
          ttsCheckFailed: true,
          fallbackAllowed: false,
          health: ttsCheck.health,
        });
        return;
      }
    }

    const jobs: Array<{ jobId: string; scriptId: number; title: string; status: 'QUEUED' }> = [];
    const skipped: Array<{ scriptId: number; reason: string }> = [];

    for (const sid of uniqueIds) {
      const row = byId.get(sid);
      if (!row) {
        skipped.push({ scriptId: sid, reason: 'Script not found.' });
        continue;
      }
      const queued = await queueScriptRenderJob(db, row, renderOpts, brand);
      jobs.push(queued);
    }

    if (jobs.length === 0) {
      res.status(404).json({ error: 'None of the requested scripts were found.', skipped });
      return;
    }

    res.status(202).json({
      queued: true,
      queuedCount: jobs.length,
      jobs,
      skipped,
    });
  });

  // ---------------- BATCH KAGGLE GPU IMAGE GENERATION (2 SHOTS PER SCENE + THUMBNAIL) ----------------
  const imageGenOptsSchema = z.object({
    overwriteExisting: z.boolean().optional(),
    includeThumbnail: z.boolean().optional(),
    aspectRatio: z.enum(['16:9', '9:16']).optional(),
    width: z.number().int().min(256).max(1536).optional(),
    height: z.number().int().min(256).max(1536).optional(),
    steps: z.number().int().min(1).max(50).optional(),
    cfg: z.number().min(0.5).max(20).optional(),
    sampler: z.enum(['euler', 'dpmpp_2m', 'heun', 'ddim', 'uni_pc']).optional(),
    scheduler: z.enum(['simple', 'karras', 'exponential', 'sgm_uniform', 'normal', 'beta']).optional(),
    stylePreset: z.string().max(120).optional(),
    negativePrompt: z.string().max(1000).optional(),
  });

  router.post('/scripts/bulk-generate-images', async (req, res) => {
    const bulkSchema = imageGenOptsSchema.extend({
      scriptIds: z.array(z.number().int().positive()).min(1).max(250),
    });
    const parsed = bulkSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide between 1 and 250 valid script IDs.', details: parsed.error.flatten() });
      return;
    }

    const db = getAppDb();
    const uniqueIds = Array.from(new Set(parsed.data.scriptIds));
    const userId = (req as AuthedRequest).user?.id ?? null;
    const { scriptIds: _omit, ...genOpts } = parsed.data;

    const jobs = [];
    const skipped: Array<{ scriptId: number; reason: string }> = [];
    for (const sid of uniqueIds) {
      try {
        const job = await enqueueScriptImageGenJob(db, sid, { ...genOpts, userId });
        jobs.push(job);
      } catch (err) {
        skipped.push({
          scriptId: sid,
          reason: err instanceof Error ? err.message : 'Unable to queue image generation.',
        });
      }
    }

    if (jobs.length === 0) {
      res.status(400).json({ error: skipped[0]?.reason || 'No scripts could be queued for image generation.', skipped });
      return;
    }

    res.status(202).json({
      queued: true,
      queuedCount: jobs.length,
      jobs,
      skipped,
    });
  });

  router.post('/scripts/:id/generate-images', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script ID.' });
      return;
    }
    const parsed = imageGenOptsSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid image generation options.', details: parsed.error.flatten() });
      return;
    }
    try {
      const db = getAppDb();
      const job = await enqueueScriptImageGenJob(db, id, {
        ...parsed.data,
        userId: (req as AuthedRequest).user?.id ?? null,
      });
      res.status(202).json({ queued: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start batch image generation.';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  // ---------------- DEDICATED STORY THUMBNAIL GENERATION & STREAMING ----------------
  const thumbGenSchema = imageGenOptsSchema.extend({
    prompt: z.string().max(2000).optional(),
    styleId: z.string().trim().max(80).optional(),
  });

  router.post('/scripts/:id/thumbnail-prompt-preview', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script ID.' });
      return;
    }
    try {
      const db = getAppDb();
      const row = await db.get<Record<string, unknown>>(
        `SELECT id, title, script_json FROM mb_scripts WHERE id = ? LIMIT 1`,
        id
      );
      if (!row) {
        res.status(404).json({ error: 'Script not found.' });
        return;
      }
      const bp =
        typeof row.script_json === 'string'
          ? (JSON.parse(row.script_json) as MBScriptBlueprint)
          : (row.script_json as MBScriptBlueprint);
      const requestedStyleId =
        typeof req.body?.styleId === 'string' && req.body.styleId.trim() ? req.body.styleId.trim() : undefined;
      const customScene =
        typeof req.body?.customScene === 'string' && req.body.customScene.trim()
          ? req.body.customScene.trim()
          : undefined;
      const { THUMBNAIL_STYLE_MAP } = await import('../../shared/thumbnailStyles52');
      const { buildArtDirectedThumbnailPrompt } = await import('../services/thumbnail_art_direction');
      const style = requestedStyleId && requestedStyleId !== 'auto' ? THUMBNAIL_STYLE_MAP[requestedStyleId] || null : null;
      const built = buildArtDirectedThumbnailPrompt({
        blueprint: bp,
        style,
        customSceneOverride: customScene,
      });
      res.json({
        styleId: style?.id || 'auto',
        styleName: style?.name || 'Auto Rotate',
        prompt: built.prompt,
        source: built.source,
        negativeSpaceZone: built.negativeSpaceZone,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to build thumbnail prompt preview.' });
    }
  });

  router.post('/scripts/:id/generate-thumbnail', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script ID.' });
      return;
    }
    const parsed = thumbGenSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid thumbnail generation options.', details: parsed.error.flatten() });
      return;
    }
    try {
      const db = getAppDb();
      const result = await generateScriptThumbnailNow(db, id, {
        ...parsed.data,
        userId: (req as AuthedRequest).user?.id ?? null,
      });
      const updatedRow = await db.get<Record<string, unknown>>(
        `SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`,
        id
      );
      res.json({
        ok: true,
        thumbnail: {
          assetId: result.assetId,
          assetKey: result.assetKey,
          imageUrl: result.imageUrl,
          filePath: result.filePath,
          promptUsed: result.promptUsed,
          width: result.width,
          height: result.height,
        },
        script: updatedRow ? rowToScriptRecord(updatedRow) : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate thumbnail image.';
      if (msg.toLowerCase().includes('not found')) {
        res.status(404).json({ error: msg });
        return;
      }
      // Return 424 Failed Dependency when upstream Kaggle GPU API fails so JSON error bodies stay intact
      res.status(424).json({ error: msg });
    }
  });

  router.get('/scripts/:id/thumbnail', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script ID.' });
      return;
    }
    const db = getAppDb();
    const row = await db.get<Record<string, unknown>>(
      `SELECT id, script_json, render_job_id FROM mb_scripts WHERE id = ? LIMIT 1`,
      id
    );
    if (!row) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    let bp: Partial<MBScriptBlueprint> = {};
    try {
      bp = JSON.parse(String(row.script_json || '{}')) as Partial<MBScriptBlueprint>;
    } catch {
      bp = {};
    }
    const thumbConcept = bp.thumbnailConcept;
    const resolved =
      (thumbConcept?.imageAssetId ? await resolveMbAssetDiskPath(db, thumbConcept.imageAssetId) : null) ||
      (thumbConcept?.imageAssetKey ? await resolveMbAssetDiskPath(db, thumbConcept.imageAssetKey) : null) ||
      (await resolveMbAssetDiskPath(db, `fin_gen_s${id}_thumb`));
    if (resolved && fs.existsSync(resolved.filePath)) {
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.sendFile(path.resolve(resolved.filePath));
      return;
    }

    // Fallback to the latest rendered video cover image or draft script cover if present
    const renderJobId = String(row.render_job_id || '').trim();
    const candidates: string[] = [];
    if (renderJobId && /^[a-zA-Z0-9._-]+$/.test(renderJobId)) {
      candidates.push(path.resolve(config.generatedDir, `${renderJobId}_cover.jpg`));
    }
    candidates.push(path.resolve(config.generatedDir, `script_${id}_cover.jpg`));
    const safeRoot = path.resolve(config.generatedDir) + path.sep;
    for (const coverPath of candidates) {
      if (coverPath.startsWith(safeRoot) && fs.existsSync(coverPath)) {
        res.setHeader('Cache-Control', 'private, no-cache, must-revalidate');
        res.sendFile(coverPath);
        return;
      }
    }

    res.status(404).json({ error: 'No thumbnail generated for this script yet.' });
  });

  router.get('/image-gen-jobs', async (req, res) => {
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 250)));
    const jobs = await listImageGenJobs(getAppDb(), limit);
    res.json({ jobs });
  });

  router.post('/image-gen-jobs/cancel-all', async (_req, res) => {
    const cancelledCount = await cancelAllActiveImageGenJobs(getAppDb());
    res.json({ cancelledCount });
  });

  router.post('/image-gen-jobs/clear-finished', async (_req, res) => {
    const removedCount = await clearFinishedImageGenJobs(getAppDb());
    res.json({ removedCount });
  });

  router.get('/image-gen-jobs/:jobId', async (req, res) => {
    const job = await getImageGenJob(getAppDb(), String(req.params.jobId || ''));
    if (!job) {
      res.status(404).json({ error: 'Image generation job not found.' });
      return;
    }
    res.json({ job });
  });

  router.post('/image-gen-jobs/:jobId/cancel', async (req, res) => {
    const job = await cancelImageGenJob(getAppDb(), String(req.params.jobId || ''));
    if (!job) {
      res.status(404).json({ error: 'Image generation job not found.' });
      return;
    }
    res.json({ job });
  });

  router.post('/image-gen-jobs/:jobId/retry', async (req, res) => {
    try {
      const db = getAppDb();
      const job = await retryImageGenJob(
        db,
        String(req.params.jobId || ''),
        (req as AuthedRequest).user?.id ?? null
      );
      res.status(202).json({ queued: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to retry image generation job.';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  router.delete('/image-gen-jobs/:jobId', async (req, res) => {
    const ok = await removeImageGenJob(getAppDb(), String(req.params.jobId || ''));
    if (!ok) {
      res.status(404).json({ error: 'Image generation job not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  router.get('/render-templates', async (req, res) => {
    const db = getAppDb();
    const usageMap = new Map<string, { renderCount: number; lastUsedAt: string | null }>();
    try {
      const rows = await db.all<{ tid: string; cnt: number | string; last_used: string | null }>(
        `SELECT validation_report->>'renderTemplateId' AS tid,
                COUNT(*)::int AS cnt,
                MAX(completed_at)::text AS last_used
         FROM render_jobs
         WHERE job_type = 'mb_rahasya_video'
           AND status = 'COMPLETED'
           AND validation_report->>'renderTemplateId' IS NOT NULL
         GROUP BY validation_report->>'renderTemplateId'`
      );
      for (const r of rows) {
        if (r.tid) {
          usageMap.set(String(r.tid), {
            renderCount: Number(r.cnt || 0),
            lastUsedAt: r.last_used ? String(r.last_used) : null,
          });
        }
      }
    } catch {
      // ignore usage query error on fresh db
    }

    const scriptIdParam = Number(req.query.scriptId || 0);
    let matchMap = new Map<string, { score: number; matchReason: string; isTopMatch: boolean }>();
    if (scriptIdParam > 0) {
      try {
        const sRow = await db.get<{
          epic: string;
          pillar: string;
          hook_mood: string;
          title: string;
          script_json: unknown;
        }>(
          `SELECT epic, pillar, hook_mood, title, script_json FROM mb_scripts WHERE id = ? LIMIT 1`,
          scriptIdParam
        );
        if (sRow) {
          const sj = parseJsonObject<Record<string, unknown>>(sRow.script_json, {});
          const scenes = Array.isArray(sj.scenes) ? (sj.scenes as Array<Record<string, unknown>>) : [];
          const narrationSample = scenes
            .slice(0, 3)
            .map((sc) => String(sc.narrationDevanagari || sc.narrationLine || sc.onScreenCaption || ''))
            .join(' ');
          const ranked = matchDocRenderTemplatesForStory({
            epic: sRow.epic as MBEpic,
            pillar: sRow.pillar as MBPillar,
            hookMood: sRow.hook_mood || undefined,
            yearTag: sj.yearTag ? String(sj.yearTag) : undefined,
            title: sRow.title,
            summary: sj.summary
              ? String(sj.summary)
              : sj.conceptBreakdownHi
                ? String(sj.conceptBreakdownHi)
                : sj.seoDescription
                  ? String(sj.seoDescription).slice(0, 220)
                  : undefined,
            sourceRef: sj.sourceRef ? String(sj.sourceRef) : undefined,
            narrationSample,
          });
          matchMap = new Map(
            ranked.map((r) => [
              r.template.id,
              { score: r.score, matchReason: r.matchReason, isTopMatch: r.isTopMatch },
            ])
          );
        }
      } catch {
        // ignore match lookup errors
      }
    }

    const templates = DOC_RENDER_TEMPLATES.map((t, index) => {
      const u = usageMap.get(t.id);
      const m = matchMap.get(t.id);
      return {
        index: index + 1,
        ...t,
        renderCount: u?.renderCount ?? 0,
        lastUsedAt: u?.lastUsedAt ?? null,
        matchScore: m?.score ?? null,
        matchReason: m?.matchReason ?? null,
        isTopMatch: m?.isTopMatch ?? false,
      };
    });
    res.json({ total: templates.length, templates });
  });

  router.get('/render-jobs', async (req, res) => {
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 250)));
    const db = getAppDb();
    const rows = await db.all<Record<string, unknown>>(
      `SELECT job_id, status, progress, error_message, input_manifest, validation_report, output_path, started_at, completed_at
       FROM render_jobs
       WHERE job_type = 'mb_rahasya_video'
       ORDER BY id DESC
       LIMIT ?`,
      limit
    );
    const jobs = rows.map((r) => {
      const manifest = parseJsonObject<Record<string, unknown>>(r.input_manifest, {});
      const report = parseJsonObject<Record<string, unknown> | null>(r.validation_report, null);
      return {
        jobId: String(r.job_id),
        scriptId: Number(manifest.scriptId || 0) || null,
        title: String(manifest.title || ''),
        renderMode: String(report?.renderMode || manifest.renderMode || 'cinema'),
        aspectRatio: String(manifest.aspectRatio || '16:9'),
        requestedTemplateId: manifest.requestedTemplateId ? String(manifest.requestedTemplateId) : 'auto',
        renderTemplateId: report?.renderTemplateId ? String(report.renderTemplateId) : null,
        renderTemplateName: report?.renderTemplateName ? String(report.renderTemplateName) : null,
        templateSelectionMode: report?.templateSelectionMode ? String(report.templateSelectionMode) : null,
        templateMatchScore: typeof report?.templateMatchScore === 'number' ? report.templateMatchScore : null,
        templateMatchReason: report?.templateMatchReason ? String(report.templateMatchReason) : null,
        voiceProvider: manifest.voiceProvider ? String(manifest.voiceProvider) : null,
        voiceProviderUsed: report?.voiceProviderUsed ? String(report.voiceProviderUsed) : null,
        voiceName: report?.voiceName ? String(report.voiceName) : null,
        fallbackUsed: Boolean(report?.fallbackUsed),
        status: String(r.status),
        progress: Number(r.progress || 0),
        errorMessage: r.error_message ? String(r.error_message) : null,
        startedAt: r.started_at ? String(r.started_at) : null,
        completedAt: r.completed_at ? String(r.completed_at) : null,
      };
    });
    res.json({ jobs });
  });

  router.get('/render-jobs/:jobId', async (req, res) => {
    const db = getAppDb();
    const jobId = String(req.params.jobId || '').trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    const row = await db.get<Record<string, unknown>>(
      `SELECT job_id, status, progress, error_message, validation_report, input_manifest, output_path
       FROM render_jobs
       WHERE job_id = ?
       LIMIT 1`,
      jobId
    );
    if (!row) {
      res.status(404).json({ error: 'Render job not found.' });
      return;
    }
    const manifest = parseJsonObject<Record<string, unknown>>(row.input_manifest, {});
    const report = parseJsonObject<Record<string, unknown> | null>(row.validation_report, null);
    const scriptId = Number(manifest.scriptId || 0);
    let script: MBScriptRecord | null = null;
    if (scriptId > 0) {
      const sRow = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, scriptId);
      if (sRow) script = rowToScriptRecord(sRow);
    }

    res.json({
      job: {
        jobId: String(row.job_id),
        status: String(row.status),
        progress: Number(row.progress || 0),
        errorMessage: row.error_message ? String(row.error_message) : null,
        report,
        scriptId: scriptId || null,
      },
      script,
    });
  });

  // ---------------- COVER THUMBNAIL JPG DOWNLOAD ----------------
  router.get('/render-jobs/:jobId/cover.jpg', async (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    const genDir = path.resolve(config.generatedDir);
    const coverAbs = path.resolve(genDir, `${jobId}_cover.jpg`);
    if (!coverAbs.startsWith(genDir + path.sep) || !fs.existsSync(coverAbs)) {
      res.status(404).json({ error: 'Cover thumbnail not found for this render job.' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    if (req.query.download === '1' || req.query.download === 'true') {
      res.setHeader('Content-Disposition', `attachment; filename="${jobId}_cover.jpg"`);
    }
    res.setHeader('Cache-Control', 'private, no-cache, must-revalidate');
    res.sendFile(coverAbs);
  });

  // ---------------- RENDER JOB VIDEO STREAM FALLBACK ----------------
  router.get('/render-jobs/:jobId/video', async (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    const db = getAppDb();
    const safePath = await resolveRenderJobMp4Path(db, config.generatedDir, jobId);
    if (!safePath) {
      res.status(404).json({ error: 'Rendered MP4 file not found for this job.' });
      return;
    }

    const stat = fs.statSync(safePath);
    const fileSize = stat.size;
    const maxChunk = 4 * 1024 * 1024;
    const download = req.query.download === '1' || req.query.download === 'true';
    const rawName = path.basename(safePath);

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${rawName.replace(/[^\x20-\x7E]/g, '_')}"`
    );

    const rangeHeader = req.headers.range;
    if (rangeHeader && typeof rangeHeader === 'string' && fileSize > 0) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const start = match[1] === '' ? Math.max(0, fileSize - Number(match[2])) : Number(match[1]);
      const requestedEnd = match[2] === '' ? fileSize - 1 : Number(match[2]);
      const end =
        match[1] === '' && match[2] !== ''
          ? fileSize - 1
          : Math.min(fileSize - 1, requestedEnd, start + maxChunk - 1);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= fileSize || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      const stream = fs.createReadStream(safePath, { start, end });
      res.on('close', () => {
        if (!res.writableEnded) stream.destroy();
      });
      stream.pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(fileSize));
    const stream = fs.createReadStream(safePath);
    res.on('close', () => {
      if (!res.writableEnded) stream.destroy();
    });
    stream.pipe(res);
  });

  // ---------------- DELETE RENDERED VIDEO (KEEP SCRIPT DRAFT) ----------------
  router.delete('/render-jobs/:jobId', async (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(jobId)) {
      res.status(400).json({ error: 'Invalid render job ID.' });
      return;
    }
    const db = getAppDb();
    const existing = await db.get<{ job_id: string; status: string }>(
      `SELECT job_id, status FROM render_jobs WHERE job_id = ? LIMIT 1`,
      jobId
    );
    if (!existing) {
      // Also clear any dangling reference on mb_scripts so the UI recovers cleanly
      await db.run(
        `UPDATE mb_scripts SET render_job_id = NULL, video_path = NULL, status = 'draft' WHERE render_job_id = ?`,
        jobId
      );
      res.status(404).json({ error: 'Rendered video job not found.' });
      return;
    }
    if (existing.status === 'RUNNING') {
      res.status(409).json({ error: 'Cannot delete a video while it is actively rendering.' });
      return;
    }

    const result = await deleteBrandVideoJob(db, jobId);

    // Clean up companion cover thumbnail safely inside generatedDir
    const genDir = path.resolve(config.generatedDir);
    const coverAbs = path.resolve(genDir, `${jobId}_cover.jpg`);
    if (coverAbs.startsWith(genDir + path.sep) && fs.existsSync(coverAbs)) {
      try {
        fs.rmSync(coverAbs, { force: true });
      } catch {
        // ignore cover cleanup failure
      }
    }

    await db.run(
      `UPDATE mb_scripts SET render_job_id = NULL, video_path = NULL, status = 'draft' WHERE render_job_id = ?`,
      jobId
    );

    res.json({
      deleted: result.deleted,
      jobId,
      deletedQueueItems: result.deletedQueueItems,
    });
  });

  // ---------------- MULTI-PLATFORM SOCIAL STATUS & PUBLISH ----------------
  router.get('/social-status', async (_req, res) => {
    const db = getAppDb();
    const [profiles, publicAccounts] = await Promise.all([
      listSocialProfiles(db),
      listPublicSocialAccounts(db),
    ]);

    const appUrl = config.appUrl || '';
    const publicHttpsReady = Boolean(
      appUrl &&
        appUrl.startsWith('https://') &&
        !appUrl.includes('localhost') &&
        !appUrl.includes('127.0.0.1')
    );

    const platforms: SocialPlatform[] = ['youtube', 'instagram', 'facebook', 'twitter'];
    const statusList = platforms.map((platform) => {
      const activeProfile =
        profiles.find(
          (p) => p.platform === platform && p.isEnabled && p.configured && !p.isPausedByHealth && !p.policyPaused
        ) ||
        profiles.find((p) => p.platform === platform && p.configured) ||
        null;
      const pubAcc = publicAccounts.find((a) => a.platform === platform) || null;
      const configured = Boolean(activeProfile?.configured || pubAcc?.configured);
      const enabled = Boolean(activeProfile?.isEnabled || pubAcc?.isEnabled);
      const requiresPublicHttpsUrl = PLATFORM_POLICIES[platform].requiresPublicHttpsUrl;

      return {
        platform,
        configured,
        enabled,
        readyForLive: configured && (!requiresPublicHttpsUrl || publicHttpsReady),
        source: activeProfile ? 'profile' : pubAcc?.source || 'none',
        accountId: activeProfile?.id ?? null,
        accountLabel: activeProfile?.accountLabel || pubAcc?.accountLabel || `${platform.toUpperCase()} Channel`,
        handle: activeProfile?.handle || pubAcc?.maskedHint || '',
        requiresPublicHttpsUrl,
        publicUrlReady: !requiresPublicHttpsUrl || publicHttpsReady,
      };
    });

    res.json({
      appUrl,
      publicHttpsReady,
      platforms: statusList,
    });
  });

  router.get('/scripts/:id/publish-preview', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script ID.' });
      return;
    }
    try {
      const db = getAppDb();
      const rawPlatforms = typeof req.query.platforms === 'string' ? req.query.platforms : '';
      const validSet = new Set<SocialPlatform>(['youtube', 'instagram', 'facebook', 'twitter']);
      const requested = rawPlatforms
        .split(',')
        .map((p) => p.trim().toLowerCase() as SocialPlatform)
        .filter((p) => validSet.has(p));
      const out = await buildPlatformPublishPreviews(db, {
        scriptId: id,
        platforms: requested.length ? requested : ['youtube', 'instagram', 'facebook'],
      });
      res.json({
        scriptId: id,
        renderJobId: out.ctx.jobId || null,
        title: out.ctx.title,
        format: out.ctx.format,
        aspectRatio: out.ctx.aspectRatio,
        language: out.ctx.language,
        defaultLanguage: out.ctx.defaultLanguage,
        sourceRef: out.ctx.sourceRef,
        syntheticMediaDisclosure: out.ctx.syntheticMediaDisclosure,
        syntheticMediaLockedReason: out.ctx.syntheticMediaLockedReason,
        chapters: out.ctx.chapters,
        appUrl: out.appUrl,
        publicHttpsReady: out.publicHttpsReady,
        previews: out.previews,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build publish preview.';
      res.status(msg === 'Script not found.' ? 404 : 500).json({ error: msg });
    }
  });

  router.post('/scripts/:id/publish', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script ID.' });
      return;
    }

    const platformOverrideSchema = z
      .object({
        title: z.string().max(200).optional(),
        caption: z.string().max(5000).optional(),
        hashtags: z.string().max(600).optional(),
        tags: z.array(z.string().max(60)).max(20).optional(),
      })
      .optional();

    const bodySchema = z.object({
      platforms: z.array(z.enum(['youtube', 'instagram', 'facebook', 'twitter'])).min(1).max(4),
      mode: z.enum(['dry_run', 'queue', 'publish_now']).default('dry_run'),
      overrides: z
        .object({
          youtube: platformOverrideSchema,
          instagram: platformOverrideSchema,
          facebook: platformOverrideSchema,
          twitter: platformOverrideSchema,
        })
        .optional(),
    });

    const parsed = bodySchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid publish request.', details: parsed.error.flatten() });
      return;
    }

    const db = getAppDb();
    const row = await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, id);
    if (!row) {
      res.status(404).json({ error: 'Script not found.' });
      return;
    }
    const scriptRec = rowToScriptRecord(row);
    const bp = scriptRec.script;

    const fallbackPack = buildMultiPlatformSeoPack({
      title: bp.title || scriptRec.title,
      summary: bp.seoDescription || bp.hooks?.[scriptRec.selectedHookIndex]?.spokenLine || scriptRec.title,
      epic: scriptRec.epic,
      pillar: scriptRec.pillar,
      sourceType: bp.sourceType,
      sourceRef: bp.sourceRef,
      characters: bp.characters,
      hookLine: bp.hooks?.[scriptRec.selectedHookIndex]?.spokenLine,
      ctaLoopLine: bp.ctaLoopLine,
      hashtags: bp.hashtags,
    });
    const seo = bp.socialSeo || fallbackPack.socialSeo;

    const mp4Path =
      row.video_path && fs.existsSync(String(row.video_path))
        ? String(row.video_path)
        : scriptRec.renderJobId && /^[a-zA-Z0-9._-]+$/.test(scriptRec.renderJobId)
          ? path.join(config.generatedDir, `${scriptRec.renderJobId}.mp4`)
          : '';
    const mp4Ready = Boolean(mp4Path && fs.existsSync(mp4Path));

    if (parsed.data.mode !== 'dry_run' && (!mp4Ready || !scriptRec.renderJobId)) {
      res.status(400).json({ error: 'Render the MP4 video first before queueing or publishing.' });
      return;
    }

    const [profiles, publicAccounts, brand] = await Promise.all([
      listSocialProfiles(db),
      listPublicSocialAccounts(db),
      getMbBrandMeta(),
    ]);
    const auto = await getAutopilotConfig(db);
    const { dateIst } = getNowIstParts();
    const appUrl = config.appUrl || '';
    const publicHttpsReady = Boolean(
      appUrl &&
        appUrl.startsWith('https://') &&
        !appUrl.includes('localhost') &&
        !appUrl.includes('127.0.0.1')
    );

    const results: Array<{
      platform: SocialPlatform;
      ok: boolean;
      mode: 'dry_run' | 'queue' | 'publish_now';
      status: string;
      message: string;
      title?: string;
      formattedText?: string;
      hashtagsUsed?: string[];
      youtubeTags?: string[];
      chaptersSource?: 'rendered_actual' | 'blueprint_estimate' | 'none';
      chaptersYoutubeValid?: boolean;
      chaptersValidationNote?: string;
      containsSyntheticMedia?: boolean;
      thumbnailIncluded?: boolean;
      privacyStatus?: string | null;
      remotePostId?: string | null;
      remoteUrl?: string | null;
      queueId?: number | null;
    }> = [];

    const resolvedMeta = await resolvePublishMetadataByJobOrScript(db, {
      scriptId: id,
      jobId: scriptRec.renderJobId || undefined,
    }).catch(() => null);

    const isVertical = bp.aspectRatio === '9:16';
    const scriptFormat: 'vertical' | 'landscape' = isVertical ? 'vertical' : 'landscape';
    // Policy-locked: studio generates AI-assisted visuals and/or synthetic narration.
    const synthDisclosure = true;
    const isHinglishMeta = bp.language === 'hinglish';
    const episodeCustomDisclaimer =
      resolvedMeta?.customDisclaimer ||
      (
        (isHinglishMeta ? bp.compliance?.financialDisclaimerHinglish : bp.compliance?.financialDisclaimerHi) ||
        bp.compliance?.financialDisclaimerHinglish ||
        bp.compliance?.financialDisclaimerHi ||
        ''
      ).trim() ||
      undefined;
    const episodeAlteredLabel =
      resolvedMeta?.alteredOrSyntheticLabel ||
      bp.compliance?.alteredOrSyntheticLabel?.trim() ||
      undefined;

    for (const platform of Array.from(new Set(parsed.data.platforms))) {
      const ov = parsed.data.overrides?.[platform];
      let rawTitle = bp.seoTitle || scriptRec.title;
      let rawBody = bp.seoDescription || scriptRec.title;
      let rawHashtags = (bp.hashtags || []).join(' ');
      let rawYtTags = resolvedMeta?.youtubeTags?.length
        ? resolvedMeta.youtubeTags
        : bp.youtubeTags || seo.youtube.tags || [];

      if (platform === 'youtube') {
        rawTitle = formatYouTubeShortsTitle(ov?.title || seo.youtube.title || rawTitle, isVertical);
        rawBody = stripAnyDisclaimer(ov?.caption || seo.youtube.description || rawBody);
        const chapterLines =
          resolvedMeta?.chapters.lines.length
            ? resolvedMeta.chapters.lines
            : Array.isArray(bp.chapters)
              ? bp.chapters
              : [];
        if (chapterLines.length > 0) {
          rawBody = appendChaptersBlock(rawBody, chapterLines);
        }
        rawHashtags = ov?.hashtags || seo.youtube.hashtags.join(' ') || rawHashtags;
        rawYtTags = ov?.tags?.length ? ov.tags : rawYtTags;
      } else if (platform === 'instagram') {
        rawTitle = bp.seoTitle || scriptRec.title;
        rawBody = stripAnyDisclaimer(ov?.caption || seo.instagram.caption || rawBody);
        rawHashtags = ov?.hashtags || seo.instagram.hashtags.join(' ') || rawHashtags;
      } else if (platform === 'facebook') {
        rawTitle = ov?.title || seo.facebook.title || rawTitle;
        rawBody = stripAnyDisclaimer(ov?.caption || seo.facebook.description || rawBody);
        rawHashtags = ov?.hashtags || seo.facebook.hashtags.join(' ') || rawHashtags;
      } else if (platform === 'twitter') {
        rawTitle = bp.seoTitle || scriptRec.title;
        rawBody = stripAnyDisclaimer(ov?.caption || seo.twitter.text || rawBody);
        rawHashtags = ov?.hashtags || seo.twitter.hashtags.join(' ') || rawHashtags;
      }

      const formatted = formatCompliantPostCopy({
        platform,
        caption: rawBody,
        hashtags: rawHashtags,
        disclaimerVariant: 'finance',
        containsSyntheticMedia: synthDisclosure,
        customDisclaimer: episodeCustomDisclaimer,
        alteredOrSyntheticLabel: episodeAlteredLabel,
      });

      const activeProfile =
        profiles.find(
          (p) => p.platform === platform && p.isEnabled && p.configured && !p.isPausedByHealth && !p.policyPaused
        ) ||
        profiles.find((p) => p.platform === platform && p.configured) ||
        null;
      const resolvedCreds = await resolvePlatformCredentials(db, platform);
      const pubAcc = publicAccounts.find((a) => a.platform === platform);
      const hasAnyCreds = Boolean(activeProfile?.configured || resolvedCreds.creds || pubAcc?.configured);

      if (parsed.data.mode === 'dry_run') {
        const missingHttps = PLATFORM_POLICIES[platform].requiresPublicHttpsUrl && !publicHttpsReady;
        const warnings: string[] = [];
        if (!mp4Ready) warnings.push('MP4 not rendered yet');
        if (!hasAnyCreds) warnings.push('Credentials not connected');
        if (missingHttps) warnings.push('Instagram Reels requires a public HTTPS APP_URL');

        const ytPrivacyRaw =
          resolvedCreds.creds?.privacyStatus || process.env.YOUTUBE_PRIVACY_STATUS || 'public';
        const ytPrivacy =
          ytPrivacyRaw === 'unlisted' || ytPrivacyRaw === 'private' ? ytPrivacyRaw : 'public';

        results.push({
          platform,
          ok: mp4Ready && hasAnyCreds && !missingHttps,
          mode: 'dry_run',
          status: warnings.length === 0 ? 'READY' : 'NEEDS_SETUP',
          message:
            warnings.length === 0
              ? `Ready (${formatted.text.length}/${PLATFORM_POLICIES[platform].maxCaptionLength} chars · ${formatted.hashtagsUsed.length} hashtags · AI disclosure locked ON)`
              : warnings.join(' · '),
          title: rawTitle,
          formattedText: formatted.text,
          hashtagsUsed: formatted.hashtagsUsed,
          youtubeTags: platform === 'youtube' ? rawYtTags : undefined,
          chaptersSource: platform === 'youtube' ? resolvedMeta?.chapters.source || 'none' : undefined,
          chaptersYoutubeValid: platform === 'youtube' ? Boolean(resolvedMeta?.chapters.youtubeValid) : undefined,
          chaptersValidationNote: platform === 'youtube' ? resolvedMeta?.chapters.validationNote : undefined,
          containsSyntheticMedia: true,
          thumbnailIncluded: platform === 'youtube' ? Boolean(resolvedMeta?.thumbnailWithinYtLimit) : undefined,
          privacyStatus: platform === 'youtube' ? ytPrivacy : null,
        });
        continue;
      }

      if (!hasAnyCreds) {
        results.push({
          platform,
          ok: false,
          mode: parsed.data.mode,
          status: 'NOT_CONFIGURED',
          message: `Connect ${platform.toUpperCase()} credentials in Social Accounts or Test Posting first.`,
        });
        continue;
      }

      if (PLATFORM_POLICIES[platform].requiresPublicHttpsUrl && !publicHttpsReady) {
        results.push({
          platform,
          ok: false,
          mode: parsed.data.mode,
          status: 'NEEDS_PUBLIC_URL',
          message: 'Instagram Reels API requires a public HTTPS APP_URL so Meta servers can pull the MP4.',
        });
        continue;
      }

      // If user has a configured profile row in social_account_profiles, enqueue into social_publish_queue
      if (activeProfile) {
        const contentHash = crypto
          .createHash('sha256')
          .update(`mb:${id}:${scriptRec.renderJobId}:${platform}:${activeProfile.id}:${dateIst}`)
          .digest('hex')
          .slice(0, 24);
        const idempotencyKey = `mb_${id}_${activeProfile.id}_${platform}_${dateIst}`;

        const dayRow = await db.get<{ c: number }>(
          `SELECT COUNT(*) AS c FROM social_publish_queue WHERE account_id = ? AND scheduled_date_ist = ?`,
          activeProfile.id,
          dateIst
        );
        const dayQueued = Number(dayRow?.c || 0);
        const slot = computeStaggeredIstSlot({
          dateIst,
          windowStartIst: activeProfile.windowStartIst || auto.windowStartIst,
          windowEndIst: activeProfile.windowEndIst || auto.windowEndIst,
          slotIndex: dayQueued,
          totalSlots: Math.max(1, activeProfile.dailyCap),
          minIntervalMinutes: activeProfile.minIntervalMinutes,
          jitterMinutes: activeProfile.jitterMinutes,
          seedKey: idempotencyKey,
        });

        let queueId: number | null = null;
        try {
          const inserted = await db.get<{ id: number }>(
            `INSERT INTO social_publish_queue (
               job_id, account_id, brand_group_id, platform, content_type, zodiac_or_number,
               title, caption, hashtags, media_path, media_type, media_paths_json, format,
               language_scope, content_hash, approval_status, dry_run,
               scheduled_date_ist, scheduled_for_utc, idempotency_key, status
             ) VALUES (?, ?, ?, ?, 'knowledge', ?, ?, ?, ?, ?, 'video', ?, ?, ?, ?, 'approved', ?, ?, ?, ?, 'SCHEDULED')
             RETURNING id`,
            scriptRec.renderJobId!,
            activeProfile.id,
            brand.id ?? activeProfile.brandGroupId ?? null,
            platform,
            scriptRec.epic,
            rawTitle,
            rawBody,
            rawHashtags,
            mp4Path,
            JSON.stringify([mp4Path]),
            scriptFormat,
            isHinglishMeta ? 'en' : 'hi',
            contentHash,
            parsed.data.mode === 'publish_now' ? false : Boolean(auto.dryRun),
            dateIst,
            slot.utcIso,
            idempotencyKey
          );
          queueId = inserted ? Number(inserted.id) : null;
        } catch (err) {
          if (isUniqueConstraintError(err)) {
            const existingQ = await db.get<{ id: number; status: string; remote_url: string | null }>(
              `SELECT id, status, remote_url FROM social_publish_queue WHERE idempotency_key = ? LIMIT 1`,
              idempotencyKey
            );
            queueId = existingQ ? Number(existingQ.id) : null;
            if (existingQ?.status === 'PUBLISHED') {
              results.push({
                platform,
                ok: true,
                mode: parsed.data.mode,
                status: 'PUBLISHED',
                message: 'Already published today.',
                remoteUrl: existingQ.remote_url,
                queueId,
              });
              continue;
            }
          } else {
            throw err;
          }
        }

        if (parsed.data.mode === 'queue' || !queueId) {
          results.push({
            platform,
            ok: Boolean(queueId),
            mode: 'queue',
            status: 'SCHEDULED',
            message: `Queued for ${activeProfile.accountLabel} at ${slot.istTime} IST`,
            title: rawTitle,
            queueId,
          });
          continue;
        }

        try {
          const pubOut = await publishSocialQueueItemNow(db, queueId);
          results.push({
            platform,
            ok: pubOut.ok,
            mode: 'publish_now',
            status: pubOut.status,
            message: pubOut.errorMessage || (pubOut.ok ? 'Published successfully!' : `Ended with status ${pubOut.status}`),
            title: rawTitle,
            remoteUrl: pubOut.remoteUrl,
            queueId,
          });
        } catch (err) {
          results.push({
            platform,
            ok: false,
            mode: 'publish_now',
            status: 'FAILED',
            message: err instanceof Error ? err.message : 'Publish failed.',
            queueId,
          });
        }
        continue;
      }

      // Direct upload fallback when credentials exist in social_accounts / environment variables without a profile row
      if (parsed.data.mode === 'queue') {
        const directContentHash = crypto
          .createHash('sha256')
          .update(`mb-direct:${id}:${scriptRec.renderJobId}:${platform}:${dateIst}`)
          .digest('hex')
          .slice(0, 24);
        const directIdemp = `mb_direct_${id}_${platform}_${dateIst}`;
        try {
          const inserted = await db.get<{ id: number }>(
            `INSERT INTO social_publish_queue (
               job_id, account_id, brand_group_id, platform, content_type, zodiac_or_number,
               title, caption, hashtags, media_path, media_type, media_paths_json, format,
               language_scope, content_hash, approval_status, dry_run,
               scheduled_date_ist, scheduled_for_utc, idempotency_key, status
             ) VALUES (?, NULL, ?, ?, 'knowledge', ?, ?, ?, ?, ?, 'video', ?, ?, ?, ?, 'approved', ?, ?, ?, ?, 'SCHEDULED')
             RETURNING id`,
            scriptRec.renderJobId!,
            brand.id ?? null,
            platform,
            scriptRec.epic,
            rawTitle,
            rawBody,
            rawHashtags,
            mp4Path,
            JSON.stringify([mp4Path]),
            scriptFormat,
            isHinglishMeta ? 'en' : 'hi',
            directContentHash,
            Boolean(auto.dryRun),
            dateIst,
            new Date(Date.now() + 5 * 60 * 1000).toISOString(),
            directIdemp
          );
          results.push({
            platform,
            ok: Boolean(inserted?.id),
            mode: 'queue',
            status: 'SCHEDULED',
            message: `Queued in queue table (#${inserted?.id}). Add a Social Account Profile for automated staggered workers.`,
            queueId: inserted ? Number(inserted.id) : null,
          });
        } catch (err) {
          results.push({
            platform,
            ok: false,
            mode: 'queue',
            status: 'FAILED',
            message: err instanceof Error ? err.message : 'Queue insert failed.',
          });
        }
        continue;
      }

      try {
        const candidateCoverPath = path.resolve(config.generatedDir, `${scriptRec.renderJobId}_cover.jpg`);
        const thumbnailPath =
          platform === 'youtube'
            ? resolvedMeta?.thumbnailPath ||
              (candidateCoverPath.startsWith(path.resolve(config.generatedDir) + path.sep) &&
              fs.existsSync(candidateCoverPath)
                ? candidateCoverPath
                : null)
            : null;
        const directRes = await publishVideoToPlatform(db, {
          platform,
          jobId: scriptRec.renderJobId!,
          title: rawTitle,
          caption: rawBody,
          hashtags: rawHashtags,
          mediaPath: mp4Path,
          thumbnailPath,
          format: scriptFormat,
          disclaimerVariant: 'finance',
          containsSyntheticMedia: true,
          customDisclaimer: episodeCustomDisclaimer,
          alteredOrSyntheticLabel: episodeAlteredLabel,
          youtubeTags: platform === 'youtube' ? rawYtTags : undefined,
          youtubeCategoryId: resolvedMeta?.youtubeCategoryId || '27',
          defaultLanguage: resolvedMeta?.defaultLanguage || (isHinglishMeta ? 'en' : 'hi'),
        });
        results.push({
          platform,
          ok: true,
          mode: 'publish_now',
          status: 'PUBLISHED',
          message: directRes.thumbnailWarning
            ? `Published! Thumbnail notice: ${directRes.thumbnailWarning}`
            : directRes.thumbnailUploaded
              ? 'Published with custom thumbnail!'
              : 'Published directly to platform!',
          title: rawTitle,
          remotePostId: directRes.remotePostId,
          remoteUrl: directRes.remoteUrl,
        });
      } catch (err) {
        results.push({
          platform,
          ok: false,
          mode: 'publish_now',
          status: 'FAILED',
          message: err instanceof Error ? err.message : 'Direct publish failed.',
        });
      }
    }

    res.json({
      scriptId: id,
      renderJobId: scriptRec.renderJobId,
      mode: parsed.data.mode,
      results,
    });
  });

  // ---------------- DESIGNS CATALOG (36 FINANCE KI FILES DESIGNS) ----------------
  router.get('/designs', async (req, res) => {
    const db = getAppDb();
    const epic = typeof req.query.epic === 'string' ? req.query.epic : 'all';
    const rows = await db.all<{
      design_key: string;
      template_id: string;
      display_name: string;
      deity_key: string;
      is_light_theme: boolean;
      is_active: boolean;
    }>(`SELECT design_key, template_id, display_name, deity_key, is_light_theme, is_active FROM brand_designs WHERE template_id LIKE 'fin_%' ORDER BY design_key ASC`);

    const metaMap = new Map(MB_DESIGN_CATALOG.map((d) => [d.templateId, d]));
    let designs = rows.map((r) => {
      const meta = metaMap.get(r.template_id);
      return {
        designKey: r.design_key,
        templateId: r.template_id,
        displayName: r.display_name,
        epic: (meta?.epic || r.deity_key || 'empires') as MBEpic,
        themeId: (meta?.themeId || 'wallstreet_obsidian') as MBMoodThemeId,
        layoutStyle: meta?.layoutStyle || 'full_bleed_cinematic',
        preferredCharacters: meta?.preferredCharacters || ['wall_street', 'central_bank'],
        description: meta?.description || '',
        isLightTheme: Boolean(r.is_light_theme),
        isActive: Boolean(r.is_active),
      };
    });
    if (epic !== 'all') designs = designs.filter((d) => d.epic === epic);
    res.json({ designs });
  });

  router.patch('/designs/:templateId/toggle', async (req, res) => {
    const db = getAppDb();
    const templateId = req.params.templateId;
    const isActive = Boolean(req.body?.isActive);
    await db.run(
      `UPDATE brand_designs SET is_active = ?, updated_at = NOW() WHERE template_id = ?`,
      isActive,
      templateId
    );
    res.json({ ok: true, templateId, isActive });
  });

  // ---------------- HINDI / HINGLISH HOOKS BANK (50 FINANCE KI FILES HOOKS) ----------------
  router.get('/hooks', async (req, res) => {
    const db = getAppDb();
    const mood = typeof req.query.mood === 'string' ? req.query.mood : 'all';
    const epic = typeof req.query.epic === 'string' ? req.query.epic : 'all';
    const rows = await db.all<{
      id: number;
      phrase_key: string;
      category: string;
      sentiment: string;
      text: string;
      tags: unknown;
      is_active: boolean;
    }>(`SELECT id, phrase_key, category, sentiment, text, tags, is_active FROM phrases WHERE phrase_key LIKE 'FIN_%' ORDER BY id DESC`);

    let hooks = rows.map((r) => {
      const tags = parseJsonArray(r.tags);
      const moodKey = r.category.replace('fin_hook_', '') || tags[1] || 'question';
      const epicKey = tags[0] || 'empires';
      return {
        id: Number(r.id),
        phraseKey: r.phrase_key,
        mood: moodKey as MBHookMood,
        epic: epicKey as MBEpic,
        text: r.text,
        textHinglish: tags[4] || '',
        isActive: Boolean(r.is_active),
      };
    });
    if (mood !== 'all') hooks = hooks.filter((h) => h.mood === mood);
    if (epic !== 'all') hooks = hooks.filter((h) => h.epic === epic);
    res.json({ hooks });
  });

  router.post('/hooks', async (req, res) => {
    const schema = z.object({
      text: z.string().min(8).max(400),
      textHinglish: z.string().max(400).optional(),
      epic: epicEnum.default('empires'),
      mood: hookMoodEnum.default('question'),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Hook text must be at least 8 characters.' });
      return;
    }
    const db = getAppDb();
    const brand = await getMbBrandMeta();
    const phraseKey = `FIN_CUSTOM_${Date.now()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const sentiment =
      parsed.data.mood === 'strange'
        ? 'cautious'
        : parsed.data.mood === 'question' || parsed.data.mood === 'twist'
          ? 'neutral'
          : 'positive';
    const inserted = await db.get<{ id: number }>(
      `INSERT INTO phrases (
         phrase_key, language, category, sentiment, text, tags, cooldown_days, is_active, brand_group_id
       ) VALUES (?, 'hi', ?, ?, ?, ?::jsonb, 14, TRUE, ?)
       RETURNING id`,
      phraseKey,
      `fin_hook_${parsed.data.mood}`,
      sentiment,
      parsed.data.text.trim(),
      JSON.stringify([parsed.data.epic, parsed.data.mood, 'arth_rahasya', 'hindi', (parsed.data.textHinglish || '').trim()]),
      brand.id
    );
    res.status(201).json({
      hook: {
        id: Number(inserted!.id),
        phraseKey,
        epic: parsed.data.epic,
        mood: parsed.data.mood,
        text: parsed.data.text.trim(),
        textHinglish: (parsed.data.textHinglish || '').trim(),
        isActive: true,
      },
    });
  });

  router.delete('/hooks/:id', async (req, res) => {
    const db = getAppDb();
    await db.run(`DELETE FROM phrases WHERE id = ? AND phrase_key LIKE 'FIN_%'`, Number(req.params.id));
    res.json({ ok: true });
  });

  // ---------------- MB RAHASYA CAROUSELS & SINGLE IMAGES ----------------
  router.get('/carousels', async (_req, res) => {
    const db = getAppDb();
    const rows = await db.all<Record<string, unknown>>(
      `SELECT deck_key, media_type, sign_or_number, format, template_theme, title, caption, hashtags, slide_count, created_at
       FROM image_carousels WHERE deck_key LIKE 'mb_%' ORDER BY created_at DESC LIMIT 20`
    );
    res.json({
      carousels: rows.map((r) => ({
        deckKey: String(r.deck_key),
        mediaType: String(r.media_type),
        epic: String(r.sign_or_number),
        format: String(r.format),
        themeId: String(r.template_theme),
        title: String(r.title),
        caption: String(r.caption || ''),
        hashtags: String(r.hashtags || ''),
        slideCount: Number(r.slide_count || 1),
        createdAt: String(r.created_at || ''),
      })),
    });
  });

  router.post('/carousels/generate', async (req, res) => {
    const schema = z.object({
      storyId: z.number().int().positive().optional(),
      epic: epicEnum.optional(),
      hookMood: hookMoodEnum.optional(),
      themeId: themeEnum.optional(),
      format: z.enum(['4:5', '1:1', '16:9']).default('4:5'),
      singleImage: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid carousel parameters.' });
      return;
    }
    try {
      const db = getAppDb();
      const brand = await getMbBrandMeta();
      const deck = await generateMbCarouselDeck(db, {
        ...parsed.data,
        brandGroupId: brand.id,
      });
      res.status(201).json({ deck });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Carousel generation failed.' });
    }
  });

  // ---------------- VIDEO UNIQUENESS & PATTERN SCANNER ----------------
  router.get('/uniqueness-report', async (_req, res) => {
    try {
      const db = getAppDb();
      const report = await generateMbUniquenessReport(db);
      res.json({ report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Pattern scan failed.' });
    }
  });

  // ---------------- 52-STYLE THUMBNAILS & PREVIOUS-15 HISTORY ----------------
  const findDefaultPreviewAssetPath = (): string | null => {
    const candidates = [
      path.resolve(config.storageDir, 'mb_assets/story_2/thumbnail_9140e3.png'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    const fluxDir = path.resolve(config.storageDir, 'flux_generated');
    if (fs.existsSync(fluxDir)) {
      const files = fs
        .readdirSync(fluxDir)
        .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
        .sort();
      if (files.length > 0) return path.join(fluxDir, files[0]);
    }
    return null;
  };

  router.get('/thumbnails/styles', async (_req, res) => {
    try {
      const db = getAppDb();
      const { THUMBNAIL_STYLES_52, THUMBNAIL_PALETTES, THUMBNAIL_HISTORY_RULES } = await import(
        '../../shared/thumbnailStyles52'
      );
      const { getDisabledThumbnailStyleIds } = await import('../services/thumbnail_similarity');
      const {
        FLAGSHIP_STYLE_IDS,
        buildArtDirectedThumbnailPrompt,
        getArtDirectionForStyle,
        isFlagshipStyle,
      } = await import('../services/thumbnail_art_direction');
      const disabledStyleIds = await getDisabledThumbnailStyleIds(db);
      const disabledSet = new Set(disabledStyleIds);
      const sampleBlueprint = {
        title: '1992 Securities Scandal: How ₹4,000 Crore Moved Through Paper Receipts',
        titleHinglish: '1992 Securities Scandal: ₹4,000 Crore Ka Kaagzi Khel',
        thumbnailConcept: {
          headlineHi: '₹4,000 करोड़ का कागज़ी खेल',
          headlineHinglish: '4000 CRORE KA KHEL',
          visualScene:
            'Dramatic 1990s Mumbai financial district banker surrounded by archival bank receipts and moody trading hall lighting',
        },
      } as MBScriptBlueprint;
      const styles = THUMBNAIL_STYLES_52.map((s) => {
        const flagship = isFlagshipStyle(s.id);
        const artDir = getArtDirectionForStyle(s);
        const promptMeta = buildArtDirectedThumbnailPrompt({ blueprint: sampleBlueprint, style: s });
        return {
          ...s,
          disabled: disabledSet.has(s.id),
          isFlagship: flagship,
          renderEngine: flagship ? 'hybrid_flagship' : 'vector_52',
          competitorBenchmark: artDir.competitorBenchmark,
          negativeSpaceZone: artDir.negativeSpaceZone,
          samplePrompt: promptMeta.prompt,
        };
      });
      res.json({
        styles,
        disabledStyleIds,
        flagshipStyleIds: [...FLAGSHIP_STYLE_IDS],
        flagshipCount: FLAGSHIP_STYLE_IDS.length,
        enabledCount: styles.filter((s) => !s.disabled).length,
        disabledCount: disabledStyleIds.length,
        palettes: Object.values(THUMBNAIL_PALETTES),
        rules: THUMBNAIL_HISTORY_RULES,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load thumbnail styles.' });
    }
  });

  router.get('/thumbnails/preview/:styleId.jpg', async (req, res) => {
    try {
      const styleId = String(req.params.styleId || '').trim();
      const { THUMBNAIL_STYLE_MAP } = await import('../../shared/thumbnailStyles52');
      if (!THUMBNAIL_STYLE_MAP[styleId]) {
        res.status(404).json({ error: 'Thumbnail style not found.' });
        return;
      }
      const headline =
        typeof req.query.headline === 'string' && req.query.headline.trim()
          ? req.query.headline.trim().slice(0, 80)
          : '₹4,000 करोड़ का कागज़ी खेल';
      const yearTag =
        typeof req.query.year === 'string' && req.query.year.trim()
          ? req.query.year.trim().slice(0, 12)
          : '1991-1992';
      const requestedMode = req.query.mode === 'local' ? 'local' : 'ai';
      const forceRefresh = req.query.refresh === '1';

      const { getFlagshipPreviewAssetPath, isFlagshipStyle } = await import('../services/thumbnail_art_direction');
      const flagshipAsset = isFlagshipStyle(styleId) && requestedMode === 'ai'
        ? getFlagshipPreviewAssetPath(styleId)
        : null;
      const isAiScene = Boolean(flagshipAsset);
      const effectiveMode = isFlagshipStyle(styleId) ? (isAiScene ? 'ai' : 'local') : 'vector';

      const cacheDir = path.resolve(config.temporaryDir, 'thumb_style_previews_v4');
      fs.mkdirSync(cacheDir, { recursive: true });
      const cacheKey = crypto
        .createHash('sha1')
        .update(`${styleId}|${effectiveMode}|${headline}|${yearTag}`)
        .digest('hex')
        .slice(0, 16);
      const cacheFile = path.join(cacheDir, `${styleId}_${effectiveMode}_${cacheKey}.jpg`);

      if (!forceRefresh && fs.existsSync(cacheFile)) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.setHeader('X-Thumbnail-Render-Mode', isAiScene ? 'ai_scene' : effectiveMode === 'local' ? 'local_textured' : 'vector_52');
        res.send(fs.readFileSync(cacheFile));
        return;
      }

      const fallbackFlagshipPhoto = isFlagshipStyle(styleId)
        ? getFlagshipPreviewAssetPath('e29_noir_rain_glow')
        : null;
      const assetPath = flagshipAsset || findDefaultPreviewAssetPath() || fallbackFlagshipPhoto;
      if (!assetPath) {
        res.status(404).json({ error: 'No sample image available for thumbnail preview.' });
        return;
      }

      const { renderThumbnailWithStyle52 } = await import('../services/thumbnail_compositor');
      const rendered = await renderThumbnailWithStyle52({
        assetPath,
        headline,
        styleId,
        yearTag,
        isAiScene,
      });
      fs.writeFileSync(cacheFile, rendered.jpegBuffer);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('X-Thumbnail-Render-Mode', rendered.renderMode);
      res.send(rendered.jpegBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Preview render failed.' });
    }
  });

  router.delete('/thumbnails/styles/:styleId', async (req, res) => {
    try {
      const styleId = String(req.params.styleId || '').trim();
      const { THUMBNAIL_STYLE_MAP } = await import('../../shared/thumbnailStyles52');
      if (!THUMBNAIL_STYLE_MAP[styleId]) {
        res.status(404).json({ error: 'Thumbnail style not found.' });
        return;
      }
      const db = getAppDb();
      const { getDisabledThumbnailStyleIds, saveDisabledThumbnailStyleIds } = await import(
        '../services/thumbnail_similarity'
      );
      const current = await getDisabledThumbnailStyleIds(db);
      const updated = await saveDisabledThumbnailStyleIds(db, [...current, styleId]);
      res.json({ deleted: styleId, disabledStyleIds: updated, disabledCount: updated.length });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete thumbnail style.' });
    }
  });

  router.post('/thumbnails/styles/:styleId/restore', async (req, res) => {
    try {
      const styleId = String(req.params.styleId || '').trim();
      const db = getAppDb();
      const { getDisabledThumbnailStyleIds, saveDisabledThumbnailStyleIds } = await import(
        '../services/thumbnail_similarity'
      );
      const current = await getDisabledThumbnailStyleIds(db);
      const updated = await saveDisabledThumbnailStyleIds(
        db,
        current.filter((id) => id !== styleId)
      );
      res.json({ restored: styleId, disabledStyleIds: updated, disabledCount: updated.length });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to restore thumbnail style.' });
    }
  });

  router.get('/thumbnails/history', async (req, res) => {
    try {
      const db = getAppDb();
      const limit = Math.max(1, Math.min(30, Number(req.query.limit || 15)));
      const { getRecentThumbnailHistory } = await import('../services/thumbnail_similarity');
      const items = await getRecentThumbnailHistory(db, limit);
      res.json({
        items: items.map((it) => ({
          ...it,
          coverUrl: it.jobId ? `/api/v1/mb/render-jobs/${encodeURIComponent(it.jobId)}/cover.jpg` : null,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load thumbnail history.' });
    }
  });

  router.delete('/thumbnails/history/:historyId', async (req, res) => {
    const historyId = Number(req.params.historyId);
    if (!Number.isInteger(historyId) || historyId <= 0) {
      res.status(400).json({ error: 'Invalid history id.' });
      return;
    }
    try {
      const db = getAppDb();
      const { deleteThumbnailHistoryItem } = await import('../services/thumbnail_similarity');
      const deleted = await deleteThumbnailHistoryItem(db, historyId);
      if (!deleted) {
        res.status(404).json({ error: 'Thumbnail history entry not found.' });
        return;
      }
      res.json({ deleted: historyId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete thumbnail entry.' });
    }
  });

  router.post('/scripts/:id/thumbnails/regenerate', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid script id.' });
      return;
    }
    const styleId = typeof req.body?.styleId === 'string' && req.body.styleId.trim() ? req.body.styleId.trim() : undefined;
    try {
      const db = getAppDb();
      const scriptRow = await db.get<Record<string, unknown>>(
        `SELECT id, title, epic, pillar, hook_mood, render_job_id, script_json FROM mb_scripts WHERE id = ? LIMIT 1`,
        id
      );
      if (!scriptRow) {
        res.status(404).json({ error: 'Script not found.' });
        return;
      }
      const bp =
        typeof scriptRow.script_json === 'string'
          ? (JSON.parse(scriptRow.script_json) as MBScriptBlueprint)
          : (scriptRow.script_json as MBScriptBlueprint);
      const existingRenderJobId = typeof scriptRow.render_job_id === 'string' ? scriptRow.render_job_id.trim() : '';
      const rawJobId = existingRenderJobId || `script_${id}`;
      const isHinglish = bp?.language === 'hinglish';
      const activeHook = bp?.hooks?.[bp.selectedHookIndex ?? 0];
      const headline = (
        isHinglish
          ? bp?.thumbnailConcept?.headlineHinglish || activeHook?.onScreenTextHinglish || bp?.title
          : bp?.thumbnailConcept?.headlineHi || activeHook?.onScreenText || bp?.title
      || '').trim();

      const dedicatedThumb =
        (bp?.thumbnailConcept?.imageAssetId
          ? await resolveMbAssetDiskPath(db, bp.thumbnailConcept.imageAssetId)
          : null) ||
        (bp?.thumbnailConcept?.imageAssetKey
          ? await resolveMbAssetDiskPath(db, bp.thumbnailConcept.imageAssetKey)
          : null) ||
        (await resolveMbAssetDiskPath(db, `fin_gen_s${id}_thumb`));

      let sceneThumb: Awaited<ReturnType<typeof resolveMbAssetDiskPath>> = null;
      if (!dedicatedThumb && Array.isArray(bp?.scenes)) {
        for (const sc of bp.scenes) {
          if (sc?.imageAssetId) {
            sceneThumb = await resolveMbAssetDiskPath(db, sc.imageAssetId);
            if (sceneThumb) break;
          }
          if (sc?.imageAssetKey) {
            sceneThumb = await resolveMbAssetDiskPath(db, sc.imageAssetKey);
            if (sceneThumb) break;
          }
        }
      }
      if (!dedicatedThumb && !sceneThumb) {
        const allAssets = await listMbVisualAssets(db);
        if (allAssets[0]) {
          sceneThumb = await resolveMbAssetDiskPath(db, allAssets[0].id);
        }
      }
      const thumbCandidate = dedicatedThumb || sceneThumb;

      if (!thumbCandidate) {
        res.status(400).json({ error: 'No visual asset found on disk to compose thumbnail. Generate or upload an image first.' });
        return;
      }

      const safeJobId = /^[a-zA-Z0-9._-]+$/.test(rawJobId) ? rawJobId : `script_${id}`;
      const coverAbsPath = path.resolve(config.generatedDir, `${safeJobId}_cover.jpg`);
      fs.mkdirSync(path.dirname(coverAbsPath), { recursive: true });
      const { generateDiverseThumbnailWithHistory } = await import('../services/thumbnail_compositor');
      const result = await generateDiverseThumbnailWithHistory(db, {
        scriptId: id,
        jobId: safeJobId,
        assetPath: thumbCandidate.filePath,
        headline,
        title: String(bp?.title || scriptRow.title || ''),
        epic: String(bp?.epic || scriptRow.epic || ''),
        pillar: String(bp?.pillar || scriptRow.pillar || ''),
        hookMood: String(activeHook?.mood || scriptRow.hook_mood || ''),
        yearTag: bp?.yearTag,
        language: isHinglish ? 'hinglish' : 'hi',
        outPath: coverAbsPath,
        requestedStyleId: styleId,
        maxAttempts: styleId ? 1 : 5,
        isAiScene: Boolean(dedicatedThumb),
        seedSalt: String(Date.now()),
      });

      const updatedBp: MBScriptBlueprint = {
        ...bp,
        thumbnailConcept: {
          visualScene: bp?.thumbnailConcept?.visualScene || `Editorial documentary thumbnail for ${bp?.titleHinglish || bp?.title || ''}`,
          headlineHi: bp?.thumbnailConcept?.headlineHi || headline,
          headlineHinglish: bp?.thumbnailConcept?.headlineHinglish || headline,
          emotionCue: bp?.thumbnailConcept?.emotionCue || bp?.hookMood || 'question',
          colorScheme: bp?.thumbnailConcept?.colorScheme || 'Obsidian slate background, warm bullion gold accent',
          ...bp?.thumbnailConcept,
          preferredStyleId: result.style.id,
        },
      };
      await db.run(
        `UPDATE mb_scripts SET script_json = ?::jsonb, updated_at = NOW() WHERE id = ?`,
        JSON.stringify(updatedBp),
        id
      ).catch(() => undefined);

      res.json({
        approved: result.approved,
        attemptsUsed: result.attemptsUsed,
        style: result.style,
        palette: result.palette,
        shortHeadline: result.shortHeadline,
        sizeBytes: result.jpegBuffer.length,
        contrastRatio: result.contrastRatio,
        mobileLegibilityScore: result.mobileLegibilityScore,
        occlusionRisk: result.occlusionRisk,
        similarity: result.similarity,
        warnings: result.warnings,
        historyRecordId: result.historyRecordId,
        renderMode: result.renderMode,
        coverUrl: existingRenderJobId
          ? `/api/v1/mb/render-jobs/${encodeURIComponent(safeJobId)}/cover.jpg?t=${Date.now()}`
          : `/api/v1/mb/scripts/${id}/thumbnail?t=${Date.now()}`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Thumbnail regeneration failed.' });
    }
  });

  return router;
}
