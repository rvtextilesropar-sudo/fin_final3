import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from '../config';
import type { AppDb } from '../db/app_db';
import {
  generateFluxKleinPng,
  getEffectiveFluxKleinConfig,
  type FluxSamplerMode,
  type FluxSchedulerMode,
} from '../engines/flux_klein_client';
import {
  buildSceneImagePrompt,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBVideoAspectRatio,
} from '../../shared/mbRahasyaTypes';
import { ensureMbVisualAssetRelations, resolveMbAssetDiskPath } from './mb_visual_service';
import {
  hasErrorPronePropPrompt,
  inferConsistentProtagonist,
  sanitizeImagePromptNoText,
  selectDiverseShotBArchetype,
} from '../../shared/docClassification';
import type { ThumbnailStyleSpec } from '../../shared/thumbnailStyles52';
import { buildArtDirectedThumbnailPrompt } from './thumbnail_art_direction';
import { getSceneEffectiveShots, requiresAiImageGeneration } from '../../shared/assetAllocationPlanner';
import { isForeignStoryAssetKey } from '../../shared/storyImageReadiness';

export type MbImageGenJobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED'
  | 'CANCELLED';

export interface MbImageGenOptions {
  overwriteExisting?: boolean;
  includeThumbnail?: boolean;
  aspectRatio?: MBVideoAspectRatio;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  sampler?: FluxSamplerMode;
  scheduler?: FluxSchedulerMode;
  stylePreset?: string;
  negativePrompt?: string;
  userId?: number | null;
}

export interface MbImageGenJob {
  jobId: string;
  scriptId: number;
  storyId: number | null;
  title: string;
  status: MbImageGenJobStatus;
  totalImages: number;
  completedImages: number;
  failedImages: number;
  skippedImages: number;
  currentScene: number | null;
  currentSlot: string | null;
  folderPath: string;
  options: Omit<MbImageGenOptions, 'userId'>;
  errors: string[];
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}

const DEFAULT_NEGATIVE_PROMPT =
  'text, words, letters, numbers, typography, headline, title text, stamp, seal text, engraved lettering, dial numbers, handwritten ledger text, newspaper text, written ledger, spreadsheet, accounting book, scribbled paper, hand holding pen, deformed stylus, watermark, logo, signature, caption, subtitle, blurry, out of focus, low resolution, jpeg artifacts, pixelation, deformed anatomy, extra fingers, extra limbs, distorted face, cartoon, anime, comic, 3d cgi plastic skin, oversaturated neon, overexposed highlights';

const WORKER_INSTANCE_ID = `imgw_${process.pid}_${crypto.randomBytes(2).toString('hex')}`;
const cancelledJobs = new Set<string>();
const jobQueue: Array<{ db: AppDb; jobId: string; opts: MbImageGenOptions }> = [];
let workerActive = false;
let tableEnsured = false;

export async function ensureImageGenJobsTable(db: AppDb): Promise<void> {
  if (tableEnsured) return;
  await db.exec(`
    CREATE TABLE IF NOT EXISTS mb_image_gen_jobs (
      job_id TEXT PRIMARY KEY,
      script_id BIGINT NOT NULL REFERENCES mb_scripts(id) ON DELETE CASCADE,
      story_id BIGINT REFERENCES mb_stories(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'QUEUED',
      total_images INTEGER NOT NULL DEFAULT 0,
      completed_images INTEGER NOT NULL DEFAULT 0,
      failed_images INTEGER NOT NULL DEFAULT 0,
      skipped_images INTEGER NOT NULL DEFAULT 0,
      current_scene INTEGER,
      current_slot TEXT,
      folder_path TEXT NOT NULL DEFAULT '',
      options_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      errors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      lease_owner TEXT,
      lease_expires_at TIMESTAMPTZ,
      next_retry_at TIMESTAMPTZ,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      started_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_mb_image_gen_jobs_status ON mb_image_gen_jobs (status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_mb_image_gen_jobs_script ON mb_image_gen_jobs (script_id, created_at DESC);
  `);
  // Non-breaking migrations for existing installations
  for (const colSql of [
    `ALTER TABLE mb_image_gen_jobs ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE mb_image_gen_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3`,
    `ALTER TABLE mb_image_gen_jobs ADD COLUMN IF NOT EXISTS lease_owner TEXT`,
    `ALTER TABLE mb_image_gen_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ`,
    `ALTER TABLE mb_image_gen_jobs ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ`,
  ]) {
    await db.exec(colSql).catch(() => undefined);
  }
  tableEnsured = true;
}

function toIsoStringOrNull(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const s = String(val);
  return s || null;
}

function rowToImageGenJob(row: Record<string, unknown>): MbImageGenJob {
  const slotRaw = row.current_slot ? String(row.current_slot).toUpperCase() : null;
  const currentSlot: MbImageGenJob['currentSlot'] =
    slotRaw && /^[A-Z0-9_]{1,8}$/.test(slotRaw) ? slotRaw : null;
  const rawErrors = parseJsonObject<unknown>(row.errors_json, []);
  const errors = Array.isArray(rawErrors) ? rawErrors.map((e) => String(e)) : [];
  const options = parseJsonObject<Omit<MbImageGenOptions, 'userId'>>(row.options_json, {});
  return {
    jobId: String(row.job_id),
    scriptId: Number(row.script_id),
    storyId: row.story_id != null ? Number(row.story_id) : null,
    title: String(row.title || `Script #${row.script_id}`),
    status: String(row.status || 'QUEUED') as MbImageGenJobStatus,
    totalImages: Number(row.total_images || 0),
    completedImages: Number(row.completed_images || 0),
    failedImages: Number(row.failed_images || 0),
    skippedImages: Number(row.skipped_images || 0),
    currentScene: row.current_scene != null ? Number(row.current_scene) : null,
    currentSlot,
    folderPath: String(row.folder_path || ''),
    options,
    errors,
    createdAt: toIsoStringOrNull(row.created_at) || nowIso(),
    startedAt: toIsoStringOrNull(row.started_at),
    completedAt: toIsoStringOrNull(row.completed_at),
    updatedAt: toIsoStringOrNull(row.updated_at) || nowIso(),
  };
}

async function persistImageGenJob(db: AppDb, job: MbImageGenJob): Promise<void> {
  await ensureImageGenJobsTable(db);
  await db.run(
    `UPDATE mb_image_gen_jobs
     SET status = ?,
         total_images = ?,
         completed_images = ?,
         failed_images = ?,
         skipped_images = ?,
         current_scene = ?,
         current_slot = ?,
         options_json = ?::jsonb,
         errors_json = ?::jsonb,
         started_at = ?,
         completed_at = ?,
         updated_at = NOW()
     WHERE job_id = ?`,
    job.status,
    job.totalImages,
    job.completedImages,
    job.failedImages,
    job.skippedImages,
    job.currentScene,
    job.currentSlot,
    JSON.stringify(job.options || {}),
    JSON.stringify(job.errors || []),
    job.startedAt,
    job.completedAt,
    job.jobId
  );
}

async function generateFluxWithRetry(
  db: AppDb,
  req: Parameters<typeof generateFluxKleinPng>[1],
  userId?: number
): ReturnType<typeof generateFluxKleinPng> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await generateFluxKleinPng(db, req, userId);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt === 1 || isFatalEndpointError(msg) || msg.toLowerCase().includes('not configured')) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Image generation failed.');
}

function pad2(n: number): string {
  return String(Math.max(1, Math.round(n))).padStart(2, '0');
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseJsonObject<T>(val: unknown, fallback: T): T {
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

function buildFallbackSecondaryPrompt(
  scene: MBSceneBeat,
  epic: MBScriptBlueprint['epic'],
  opts?: { visualStylePrompt?: string; musicEra?: string; sceneIndex?: number; episodeSeed?: string | number }
): string {
  const archetype = selectDiverseShotBArchetype(scene, opts?.sceneIndex ?? scene.sceneIndex ?? 0, epic, opts?.episodeSeed);
  const styleDirective =
    opts?.visualStylePrompt?.trim() ||
    '35mm documentary editorial photography, natural directional lighting, shallow depth of field';
  return `Secondary cutaway establishing shot for documentary beat: ${archetype}. Visual style: ${styleDirective}. No hands holding pens, no written ledgers, no spreadsheets, no documents with text, no glowing screens, no UI charts, no readable keypads, no plaques, strictly zero text, zero letters, zero numbers, zero stamps, zero logos, zero watermark.`;
}

export function buildThumbnailImagePrompt(
  blueprint: MBScriptBlueprint,
  style?: ThumbnailStyleSpec | null,
  customSceneOverride?: string
): string {
  // Uses Option C Hybrid dynamic Art-Direction Prompt Engine (removes hardcoded dark-left-half lock)
  return buildArtDirectedThumbnailPrompt({
    blueprint,
    style: style ?? null,
    customSceneOverride,
  }).prompt;
}

function isFatalEndpointError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed') ||
    lower.includes('unreachable') ||
    lower.includes('http 401') ||
    lower.includes('http 403') ||
    lower.includes('http 404') ||
    lower.includes('http 502') ||
    lower.includes('http 503') ||
    lower.includes('unauthorized') ||
    lower.includes('aborted') ||
    lower.includes('refusing') ||
    lower.includes('gradio') && lower.includes('not running')
  );
}

async function trimJobHistory(db: AppDb): Promise<void> {
  await db.run(
    `DELETE FROM mb_image_gen_jobs
     WHERE status NOT IN ('QUEUED', 'RUNNING')
       AND job_id NOT IN (
         SELECT job_id FROM mb_image_gen_jobs
         ORDER BY created_at DESC
         LIMIT 500
       )`
  );
}

export async function listImageGenJobs(db: AppDb, limit = 250): Promise<MbImageGenJob[]> {
  await ensureImageGenJobsTable(db);
  const safeLimit = Math.max(1, Math.min(500, limit));
  const rows = await db.all<Record<string, unknown>>(
    `SELECT * FROM mb_image_gen_jobs ORDER BY created_at DESC LIMIT ?`,
    safeLimit
  );
  return rows.map(rowToImageGenJob);
}

export async function getImageGenJob(db: AppDb, jobId: string): Promise<MbImageGenJob | null> {
  await ensureImageGenJobsTable(db);
  const row = await db.get<Record<string, unknown>>(
    `SELECT * FROM mb_image_gen_jobs WHERE job_id = ? LIMIT 1`,
    jobId
  );
  return row ? rowToImageGenJob(row) : null;
}

export async function cancelImageGenJob(db: AppDb, jobId: string): Promise<MbImageGenJob | null> {
  await ensureImageGenJobsTable(db);
  const job = await getImageGenJob(db, jobId);
  if (!job) return null;
  if (job.status === 'QUEUED') {
    job.status = 'CANCELLED';
    job.completedAt = nowIso();
    job.updatedAt = job.completedAt;
    cancelledJobs.add(jobId);
    await persistImageGenJob(db, job);
    return job;
  }
  if (job.status === 'RUNNING') {
    cancelledJobs.add(jobId);
    job.updatedAt = nowIso();
    await persistImageGenJob(db, job);
  }
  return job;
}

export async function cancelAllActiveImageGenJobs(db: AppDb): Promise<number> {
  await ensureImageGenJobsTable(db);
  const activeRows = await db.all<Record<string, unknown>>(
    `SELECT * FROM mb_image_gen_jobs WHERE status IN ('QUEUED', 'RUNNING')`
  );
  let count = 0;
  for (const r of activeRows) {
    await cancelImageGenJob(db, String(r.job_id));
    count += 1;
  }
  return count;
}

export async function clearFinishedImageGenJobs(db: AppDb): Promise<number> {
  await ensureImageGenJobsTable(db);
  const res = await db.run(
    `DELETE FROM mb_image_gen_jobs WHERE status NOT IN ('QUEUED', 'RUNNING')`
  );
  cancelledJobs.clear();
  return Number((res as { changes?: number } | undefined)?.changes || 0);
}

export async function removeImageGenJob(db: AppDb, jobId: string): Promise<boolean> {
  await ensureImageGenJobsTable(db);
  const job = await getImageGenJob(db, jobId);
  if (!job) return false;
  if (job.status === 'QUEUED' || job.status === 'RUNNING') {
    await cancelImageGenJob(db, jobId);
    return true;
  }
  await db.run(`DELETE FROM mb_image_gen_jobs WHERE job_id = ?`, jobId);
  cancelledJobs.delete(jobId);
  return true;
}

export async function retryImageGenJob(
  db: AppDb,
  jobId: string,
  userId?: number | null
): Promise<MbImageGenJob> {
  await ensureImageGenJobsTable(db);
  const prev = await getImageGenJob(db, jobId);
  if (!prev) {
    throw new Error('Image generation job not found.');
  }
  return enqueueScriptImageGenJob(db, prev.scriptId, {
    ...prev.options,
    overwriteExisting: false,
    userId: userId ?? null,
  });
}

export async function recoverImageGenJobsOnBoot(db: AppDb): Promise<{
  interrupted: number;
  requeued: number;
}> {
  await ensureImageGenJobsTable(db);
  // Automatically re-queue interrupted RUNNING jobs (up to max_attempts) while keeping already-saved scenes
  const runningRows = await db.all<Record<string, unknown>>(
    `SELECT * FROM mb_image_gen_jobs WHERE status = 'RUNNING'`
  );
  let requeued = 0;
  for (const r of runningRows) {
    const job = rowToImageGenJob(r);
    const attempts = Number(r.attempts || 0) + 1;
    const maxAttempts = Math.max(1, Number(r.max_attempts || 3));
    job.currentScene = null;
    job.currentSlot = null;
    job.updatedAt = nowIso();
    if (attempts <= maxAttempts) {
      job.status = 'QUEUED';
      if (job.errors.length < 20) {
        job.errors.push(`Server restarted mid-batch — auto-resuming attempt ${attempts}/${maxAttempts} (existing PNGs preserved).`);
      }
      await db.run(
        `UPDATE mb_image_gen_jobs
         SET status = 'QUEUED', attempts = ?, lease_owner = NULL, lease_expires_at = NULL,
             current_scene = NULL, current_slot = NULL, errors_json = ?::jsonb, updated_at = NOW()
         WHERE job_id = ?`,
        attempts,
        JSON.stringify(job.errors),
        job.jobId
      );
    } else {
      job.status = job.completedImages > 0 ? 'PARTIAL' : 'FAILED';
      if (job.errors.length < 20) {
        job.errors.push('Exceeded max auto-resume attempts after restarts — click Retry Missing to resume.');
      }
      job.completedAt = nowIso();
      await persistImageGenJob(db, job);
      await db.run(`UPDATE mb_image_gen_jobs SET lease_owner = NULL, lease_expires_at = NULL WHERE job_id = ?`, job.jobId);
    }
  }

  // Resume all QUEUED jobs automatically in creation order
  const queuedRows = await db.all<Record<string, unknown>>(
    `SELECT * FROM mb_image_gen_jobs WHERE status = 'QUEUED' ORDER BY created_at ASC`
  );
  for (const r of queuedRows) {
    const job = rowToImageGenJob(r);
    if (!jobQueue.some((q) => q.jobId === job.jobId)) {
      jobQueue.push({
        db,
        jobId: job.jobId,
        opts: { ...job.options, overwriteExisting: false, userId: r.created_by != null ? Number(r.created_by) : null },
      });
      requeued += 1;
    }
  }
  if (requeued > 0) {
    void drainQueue();
  }
  return { interrupted: runningRows.length, requeued };
}

export async function enqueueScriptImageGenJob(
  db: AppDb,
  scriptId: number,
  opts: MbImageGenOptions = {}
): Promise<MbImageGenJob> {
  await ensureMbVisualAssetRelations(db);
  await ensureImageGenJobsTable(db);

  const row = await db.get<Record<string, unknown>>(
    `SELECT id, story_id, title, script_json FROM mb_scripts WHERE id = ? LIMIT 1`,
    scriptId
  );
  if (!row) {
    throw new Error(`Script ${scriptId} not found.`);
  }
  const blueprint = parseJsonObject<MBScriptBlueprint>(row.script_json, { scenes: [] } as unknown as MBScriptBlueprint);
  const scenes = Array.isArray(blueprint.scenes) ? blueprint.scenes : [];
  if (scenes.length === 0) {
    throw new Error('This script has no scenes to generate images for.');
  }

  // If a job is already queued or running for the same script in DB, return it instead of duplicating GPU work
  const existingRow = await db.get<Record<string, unknown>>(
    `SELECT * FROM mb_image_gen_jobs
     WHERE script_id = ? AND status IN ('QUEUED', 'RUNNING')
     ORDER BY created_at DESC LIMIT 1`,
    scriptId
  );
  if (existingRow) {
    return rowToImageGenJob(existingRow);
  }

  const jobId = `imgbatch_${scriptId}_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const folderAbs = path.resolve(config.mbAssetsDir, `story_${scriptId}`);
  const folderRel = path.relative(process.cwd(), folderAbs).replace(/\\/g, '/');
  const ts = nowIso();

  const includeThumbnail = opts.includeThumbnail !== false;
  const cleanOpts: Omit<MbImageGenOptions, 'userId'> = {
    overwriteExisting: Boolean(opts.overwriteExisting),
    includeThumbnail,
    aspectRatio: opts.aspectRatio,
    steps: opts.steps,
    cfg: opts.cfg,
    stylePreset: opts.stylePreset,
    negativePrompt: opts.negativePrompt,
  };
  const job: MbImageGenJob = {
    jobId,
    scriptId,
    storyId: row.story_id != null ? Number(row.story_id) : null,
    title: String(row.title || blueprint.title || `Script #${scriptId}`),
    status: 'QUEUED',
    totalImages:
      scenes.reduce(
        (sum, sc) => sum + getSceneEffectiveShots(sc).filter((sh) => requiresAiImageGeneration(sh)).length,
        0
      ) + (includeThumbnail ? 1 : 0),
    completedImages: 0,
    failedImages: 0,
    skippedImages: 0,
    currentScene: null,
    currentSlot: null,
    folderPath: folderRel,
    options: cleanOpts,
    errors: [],
    createdAt: ts,
    startedAt: null,
    completedAt: null,
    updatedAt: ts,
  };

  await db.run(
    `INSERT INTO mb_image_gen_jobs (
       job_id, script_id, story_id, title, status,
       total_images, completed_images, failed_images, skipped_images,
       current_scene, current_slot, folder_path, options_json, errors_json,
       created_by, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 'QUEUED', ?, 0, 0, 0, NULL, NULL, ?, ?::jsonb, '[]'::jsonb, ?, NOW(), NOW())`,
    job.jobId,
    job.scriptId,
    job.storyId,
    job.title,
    job.totalImages,
    job.folderPath,
    JSON.stringify(cleanOpts),
    opts.userId ?? null
  );
  await trimJobHistory(db);

  jobQueue.push({ db, jobId, opts });
  void drainQueue();
  return job;
}

async function drainQueue(): Promise<void> {
  if (workerActive) return;
  workerActive = true;
  try {
    while (jobQueue.length > 0) {
      const next = jobQueue.shift()!;
      const job = await getImageGenJob(next.db, next.jobId);
      if (!job || job.status === 'CANCELLED' || cancelledJobs.has(next.jobId)) {
        cancelledJobs.delete(next.jobId);
        continue;
      }
      await runSingleJob(next.db, job, next.opts);
      cancelledJobs.delete(next.jobId);
    }
  } finally {
    workerActive = false;
  }
}

async function persistScriptBlueprint(
  db: AppDb,
  scriptId: number,
  storyId: number | null,
  blueprint: MBScriptBlueprint
): Promise<void> {
  const jsonStr = JSON.stringify(blueprint);
  await db.run(
    `UPDATE mb_scripts SET script_json = ?::jsonb, updated_at = NOW() WHERE id = ?`,
    jsonStr,
    scriptId
  );
  if (storyId) {
    await db.run(
      `UPDATE mb_stories SET script_json = ?::jsonb, updated_at = NOW() WHERE id = ?`,
      jsonStr,
      storyId
    );
  }
}

async function copyFluxOutputAndUpsertAsset(params: {
  db: AppDb;
  fluxImageId: number;
  scriptId: number;
  storyId: number | null;
  sceneIndex: number;
  imageSlot: string;
  expectedKey: string;
  fileStem: string;
  assetTitle: string;
  epic: MBScriptBlueprint['epic'];
  characters: string[];
  moodTags: string[];
  shotType: string;
  width: number;
  height: number;
  promptText: string;
}): Promise<{ assetId: number | null; assetKey: string; relPath: string; title: string; width: number; height: number }> {
  const { db } = params;
  const baseAssetsDir = path.resolve(config.mbAssetsDir);
  const storyDirAbs = path.resolve(baseAssetsDir, `story_${params.scriptId}`);
  if (!storyDirAbs.startsWith(baseAssetsDir + path.sep)) {
    throw new Error('Invalid destination folder for story assets.');
  }
  fs.mkdirSync(storyDirAbs, { recursive: true });

  const fluxRow = await db.get<{ file_path: string }>(
    `SELECT file_path FROM flux_generated_images WHERE id = ? LIMIT 1`,
    params.fluxImageId
  );
  if (!fluxRow?.file_path) {
    throw new Error('Generated image file path missing from Flux registry.');
  }
  const srcAbs = path.isAbsolute(fluxRow.file_path)
    ? path.resolve(fluxRow.file_path)
    : path.resolve(process.cwd(), fluxRow.file_path);
  const fluxBase = path.resolve(config.fluxGeneratedDir);
  if (!srcAbs.startsWith(fluxBase + path.sep) || !fs.existsSync(srcAbs)) {
    throw new Error('Generated image file could not be located on disk.');
  }

  const oldAsset = await db.get<{ id: number; file_path: string }>(
    `SELECT id, file_path FROM mb_visual_assets WHERE asset_key = ? LIMIT 1`,
    params.expectedKey
  );
  if (oldAsset?.file_path) {
    const oldAbs = path.isAbsolute(oldAsset.file_path)
      ? path.resolve(oldAsset.file_path)
      : path.resolve(process.cwd(), oldAsset.file_path);
    if (oldAbs.startsWith(baseAssetsDir + path.sep) && fs.existsSync(oldAbs)) {
      try {
        fs.unlinkSync(oldAbs);
      } catch {
        // non-fatal cleanup
      }
    }
  }

  const hash = crypto.randomBytes(3).toString('hex');
  const fileName = `${params.fileStem}_${hash}.png`;
  const destAbs = path.resolve(storyDirAbs, fileName);
  if (!destAbs.startsWith(storyDirAbs + path.sep)) {
    throw new Error('Invalid destination image filename.');
  }
  try {
    // Prefer hardlink to eliminate duplicate 2-3MB PNG storage between flux_generated/ and mb_assets/
    fs.linkSync(srcAbs, destAbs);
  } catch {
    fs.copyFileSync(srcAbs, destAbs);
  }
  const relPath = path.relative(process.cwd(), destAbs).replace(/\\/g, '/');

  const savedRow = await db.get<{ id: number }>(
    `INSERT INTO mb_visual_assets (
       asset_key, title, epic, characters_json, mood_tags_json, shot_type,
       file_path, mime_type, source, width, height,
       script_id, story_id, scene_index, image_slot, prompt_text
     ) VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, 'image/png', 'uploaded', ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (asset_key) DO UPDATE SET
       title = EXCLUDED.title,
       epic = EXCLUDED.epic,
       characters_json = EXCLUDED.characters_json,
       mood_tags_json = EXCLUDED.mood_tags_json,
       shot_type = EXCLUDED.shot_type,
       file_path = EXCLUDED.file_path,
       mime_type = EXCLUDED.mime_type,
       source = 'uploaded',
       width = EXCLUDED.width,
       height = EXCLUDED.height,
       script_id = EXCLUDED.script_id,
       story_id = EXCLUDED.story_id,
       scene_index = EXCLUDED.scene_index,
       image_slot = EXCLUDED.image_slot,
       prompt_text = EXCLUDED.prompt_text
     RETURNING id`,
    params.expectedKey,
    params.assetTitle,
    params.epic,
    JSON.stringify(params.characters),
    JSON.stringify(params.moodTags),
    params.shotType,
    relPath,
    params.width,
    params.height,
    params.scriptId,
    params.storyId,
    params.sceneIndex,
    params.imageSlot,
    params.promptText
  );

  return {
    assetId: savedRow?.id ? Number(savedRow.id) : null,
    assetKey: params.expectedKey,
    relPath,
    title: params.assetTitle,
    width: params.width,
    height: params.height,
  };
}

export interface GenerateScriptThumbnailResult {
  assetId: number | null;
  assetKey: string;
  imageUrl: string;
  filePath: string;
  promptUsed: string;
  width: number;
  height: number;
  blueprint: MBScriptBlueprint;
}

export async function generateScriptThumbnailNow(
  db: AppDb,
  scriptId: number,
  opts: MbImageGenOptions & { prompt?: string; styleId?: string } = {}
): Promise<GenerateScriptThumbnailResult> {
  await ensureMbVisualAssetRelations(db);
  const row = await db.get<Record<string, unknown>>(
    `SELECT id, story_id, title, script_json FROM mb_scripts WHERE id = ? LIMIT 1`,
    scriptId
  );
  if (!row) {
    throw new Error(`Script ${scriptId} not found.`);
  }
  const storyId = row.story_id != null ? Number(row.story_id) : null;
  const blueprint = parseJsonObject<MBScriptBlueprint>(row.script_json, { scenes: [] } as unknown as MBScriptBlueprint);

  const customPrompt = typeof opts.prompt === 'string' && opts.prompt.trim() ? opts.prompt.trim() : '';
  let targetStyle: ThumbnailStyleSpec | null = null;
  if (typeof opts.styleId === 'string' && opts.styleId.trim()) {
    const { THUMBNAIL_STYLE_MAP } = await import('../../shared/thumbnailStyles52');
    targetStyle = THUMBNAIL_STYLE_MAP[opts.styleId.trim()] || null;
  }
  const promptText = customPrompt || buildThumbnailImagePrompt(blueprint, targetStyle);
  const fluxCfg = await getEffectiveFluxKleinConfig(db);
  const aspectRatio: MBVideoAspectRatio =
    opts.aspectRatio || (blueprint.aspectRatio === '9:16' ? '9:16' : '16:9');
  const width = Math.max(256, Math.min(1536, Math.round((opts.width ?? (aspectRatio === '9:16' ? fluxCfg.defaultWidthPortrait : fluxCfg.defaultWidthLandscape)) / 8) * 8));
  const height = Math.max(256, Math.min(1536, Math.round((opts.height ?? (aspectRatio === '9:16' ? fluxCfg.defaultHeightPortrait : fluxCfg.defaultHeightLandscape)) / 8) * 8));
  const steps = Math.max(1, Math.min(50, Math.round(opts.steps ?? fluxCfg.defaultSteps)));
  const cfg = Math.max(0.5, Math.min(20, Number(opts.cfg ?? fluxCfg.defaultCfg)));
  const sampler = opts.sampler || fluxCfg.defaultSampler;
  const scheduler = opts.scheduler || fluxCfg.defaultScheduler;
  const stylePreset = (opts.stylePreset ?? fluxCfg.defaultStylePreset ?? '').trim();
  const negativePrompt = (opts.negativePrompt || DEFAULT_NEGATIVE_PROMPT).trim();

  const generated = await generateFluxWithRetry(
    db,
    {
      prompt: promptText,
      negativePrompt,
      width,
      height,
      steps,
      cfg,
      sampler,
      scheduler,
      stylePreset: stylePreset || undefined,
      moodTheme: blueprint.themeId,
    },
    opts.userId ?? undefined
  );

  const expectedKey = `fin_gen_s${scriptId}_thumb`;
  const assetTitle = `${(blueprint.title || 'Story').slice(0, 56)} — Thumbnail`;
  const saved = await copyFluxOutputAndUpsertAsset({
    db,
    fluxImageId: generated.id,
    scriptId,
    storyId,
    sceneIndex: 0,
    imageSlot: 'THUMB',
    expectedKey,
    fileStem: 'thumbnail',
    assetTitle,
    epic: blueprint.epic || 'empires',
    characters: blueprint.characters || ['wall_street'],
    moodTags: [blueprint.themeId || 'wallstreet_obsidian'],
    shotType: 'establishing_wide',
    width: generated.width || width,
    height: generated.height || height,
    promptText,
  });

  blueprint.thumbnailConcept = {
    visualScene: blueprint.thumbnailConcept?.visualScene || `Editorial documentary thumbnail for ${blueprint.titleHinglish || blueprint.title}`,
    headlineHi: blueprint.thumbnailConcept?.headlineHi || blueprint.title,
    headlineHinglish: blueprint.thumbnailConcept?.headlineHinglish || blueprint.titleHinglish || blueprint.title,
    emotionCue: blueprint.thumbnailConcept?.emotionCue || blueprint.hookMood || 'question',
    colorScheme: blueprint.thumbnailConcept?.colorScheme || 'Obsidian slate background, warm bullion gold accent',
    ...blueprint.thumbnailConcept,
    ...(targetStyle ? { preferredStyleId: targetStyle.id } : {}),
    imagePrompt: promptText,
    imageAssetKey: saved.assetKey,
    imageAssetId: saved.assetId,
  };
  await persistScriptBlueprint(db, scriptId, storyId, blueprint);

  const bust = Date.now();
  return {
    assetId: saved.assetId,
    assetKey: saved.assetKey,
    imageUrl: saved.assetId ? `/api/v1/mb/assets/${saved.assetId}/image?v=${bust}` : `/api/v1/mb/scripts/${scriptId}/thumbnail?v=${bust}`,
    filePath: saved.relPath,
    promptUsed: promptText,
    width: saved.width,
    height: saved.height,
    blueprint,
  };
}

async function runSingleJob(
  db: AppDb,
  job: MbImageGenJob,
  opts: MbImageGenOptions
): Promise<void> {
  job.status = 'RUNNING';
  job.startedAt = nowIso();
  job.updatedAt = job.startedAt;
  // Re-scanning all scene slots counts existing PNGs as skipped, so reset counters on (re)start to avoid >totalImages (e.g. 10/9 on auto-resume).
  job.completedImages = 0;
  job.failedImages = 0;
  job.skippedImages = 0;
  await db.run(
    `UPDATE mb_image_gen_jobs
     SET status = 'RUNNING', attempts = attempts + 1, lease_owner = ?,
         lease_expires_at = NOW() + INTERVAL '30 minutes', started_at = COALESCE(started_at, NOW()), updated_at = NOW()
     WHERE job_id = ?`,
    WORKER_INSTANCE_ID,
    job.jobId
  );
  await persistImageGenJob(db, job);

  try {
    await ensureMbVisualAssetRelations(db);
    const row = await db.get<Record<string, unknown>>(
      `SELECT id, story_id, title, script_json FROM mb_scripts WHERE id = ? LIMIT 1`,
      job.scriptId
    );
    if (!row) {
      job.status = 'FAILED';
      job.errors.push('Script record was deleted before generation started.');
      job.completedAt = nowIso();
      job.updatedAt = job.completedAt;
      await persistImageGenJob(db, job);
      return;
    }

    const blueprint = parseJsonObject<MBScriptBlueprint>(row.script_json, { scenes: [] } as unknown as MBScriptBlueprint);
    const scenes = Array.isArray(blueprint.scenes) ? [...blueprint.scenes] : [];
    const fluxCfg = await getEffectiveFluxKleinConfig(db);
    const aspectRatio: MBVideoAspectRatio =
      opts.aspectRatio || (blueprint.aspectRatio === '9:16' ? '9:16' : '16:9');
    const width = Math.max(256, Math.min(1536, Math.round((opts.width ?? (aspectRatio === '9:16' ? fluxCfg.defaultWidthPortrait : fluxCfg.defaultWidthLandscape)) / 8) * 8));
    const height = Math.max(256, Math.min(1536, Math.round((opts.height ?? (aspectRatio === '9:16' ? fluxCfg.defaultHeightPortrait : fluxCfg.defaultHeightLandscape)) / 8) * 8));
    const steps = Math.max(1, Math.min(50, Math.round(opts.steps ?? fluxCfg.defaultSteps)));
    const cfg = Math.max(0.5, Math.min(20, Number(opts.cfg ?? fluxCfg.defaultCfg)));
    const sampler = opts.sampler || fluxCfg.defaultSampler;
    const scheduler = opts.scheduler || fluxCfg.defaultScheduler;
    const stylePreset = (opts.stylePreset ?? fluxCfg.defaultStylePreset ?? '').trim();
    const negativePrompt = (opts.negativePrompt || DEFAULT_NEGATIVE_PROMPT).trim();

    const baseAssetsDir = path.resolve(config.mbAssetsDir);
    const storyDirAbs = path.resolve(baseAssetsDir, `story_${job.scriptId}`);
    if (!storyDirAbs.startsWith(baseAssetsDir + path.sep)) {
      throw new Error('Invalid destination folder for story assets.');
    }
    fs.mkdirSync(storyDirAbs, { recursive: true });

    let consecutiveFatal = 0;

    for (let i = 0; i < scenes.length; i++) {
      if (cancelledJobs.has(job.jobId)) break;

      const scene = { ...scenes[i] };
      const sceneNum = i + 1;
      const effectiveShots = getSceneEffectiveShots(scene);
      const aiShots = effectiveShots.filter((sh) => requiresAiImageGeneration(sh));
      const styleAnchor =
        typeof blueprint.visualStyleAnchor === 'string' && blueprint.visualStyleAnchor.trim()
          ? blueprint.visualStyleAnchor.trim()
          : '';

      for (let shotIdx = 0; shotIdx < aiShots.length; shotIdx++) {
        if (cancelledJobs.has(job.jobId)) break;
        const shotSpec = aiShots[shotIdx];
        const slot = String(shotSpec.slot || String.fromCharCode(65 + shotIdx)).trim().toUpperCase();
        job.currentScene = sceneNum;
        job.currentSlot = slot;
        job.updatedAt = nowIso();
        await persistImageGenJob(db, job);

        const expectedKey = `fin_gen_s${job.scriptId}_sc${pad2(sceneNum)}_${slot.toLowerCase()}`;
        const existingKey = (
          shotSpec.imageAssetKey ||
          (slot === 'A' ? scene.imageAssetKey : slot === 'B' ? scene.secondaryImageAssetKey : '') ||
          ''
        ).trim();

        // Strictly preserve ONLY this story's own verified asset on disk when overwriteExisting is false.
        // Never skip foreign fin_gen_s{other}_*, fin_builtin_* placeholders, static seed keys, or Shot B === Shot A duplicates.
        const isDuplicateB = slot === 'B' && existingKey && existingKey === (scene.imageAssetKey || '').trim();
        const hasValidExistingKey =
          Boolean(existingKey) &&
          !isDuplicateB &&
          existingKey === expectedKey;
        if (!opts.overwriteExisting && (hasValidExistingKey || (!existingKey && !isDuplicateB))) {
          const resolvedExisting = await resolveMbAssetDiskPath(db, hasValidExistingKey ? existingKey : expectedKey);
          if (resolvedExisting && !resolvedExisting.record.assetKey.startsWith('fin_builtin_')) {
            let syncedChanged = false;
            const curPrimary = String(scene.imageAssetKey || '').trim();
            const needsPrimaryBackfill =
              !curPrimary ||
              curPrimary.startsWith('fin_builtin_') ||
              isForeignStoryAssetKey(curPrimary, job.scriptId);
            if (slot === 'A' || needsPrimaryBackfill) {
              if (scene.imageAssetKey !== resolvedExisting.record.assetKey) {
                scene.imageAssetKey = resolvedExisting.record.assetKey;
                scene.imageAssetId = resolvedExisting.record.id;
                scene.imageTitle = resolvedExisting.record.title;
                syncedChanged = true;
              }
            }
            if (slot === 'B' && scene.secondaryImageAssetKey !== resolvedExisting.record.assetKey) {
              scene.secondaryImageAssetKey = resolvedExisting.record.assetKey;
              scene.secondaryImageAssetId = resolvedExisting.record.id;
              scene.secondaryImageTitle = resolvedExisting.record.title;
              scene.secondaryCropPreset = scene.secondaryCropPreset || 'closeup_center';
              syncedChanged = true;
            }
            if (Array.isArray(scene.shots) && scene.shots.length > 0) {
              scene.shots = scene.shots.map((sh) => {
                if (String(sh.slot || '').trim().toUpperCase() !== slot) return sh;
                if (sh.imageAssetKey === resolvedExisting.record.assetKey && sh.imageAssetId === resolvedExisting.record.id) {
                  return sh;
                }
                syncedChanged = true;
                return {
                  ...sh,
                  imageAssetKey: resolvedExisting.record.assetKey,
                  imageAssetId: resolvedExisting.record.id,
                };
              });
            }
            if (syncedChanged) {
              scenes[i] = scene;
              blueprint.scenes = scenes;
              await persistScriptBlueprint(db, job.scriptId, job.storyId, blueprint);
            }
            job.skippedImages += 1;
            job.completedImages += 1;
            job.updatedAt = nowIso();
            await persistImageGenJob(db, job);
            continue;
          }
        }

        const protagonistHint = inferConsistentProtagonist(blueprint);
        let promptText: string;
        if (slot === 'A') {
          const baseA =
            shotSpec.imagePrompt && shotSpec.imagePrompt.trim()
              ? sanitizeImagePromptNoText(shotSpec.imagePrompt.trim())
              : scene.imagePrompt && scene.imagePrompt.trim()
                ? sanitizeImagePromptNoText(scene.imagePrompt.trim())
                : buildSceneImagePrompt(scene, blueprint.epic);
          const needsProtagonist =
            protagonistHint &&
            /\b(man|woman|manager|executive|investor|couple|person|worker|broker|founder|professional)\b/i.test(baseA) &&
            !baseA.toLowerCase().includes('consistent recurring subject');
          promptText = `${baseA}${needsProtagonist ? `, ${protagonistHint}` : ''}${styleAnchor ? `, ${styleAnchor}` : ''}, strictly zero text, no logos, no watermarks.`;
        } else {
          const rawB = (
            shotSpec.imagePrompt ||
            (slot === 'B' ? scene.secondaryImagePrompt : '') ||
            ''
          ).trim();
          const baseB =
            rawB && !hasErrorPronePropPrompt(rawB)
              ? sanitizeImagePromptNoText(rawB)
              : buildFallbackSecondaryPrompt(scene, blueprint.epic, {
                  sceneIndex: i * 4 + shotIdx,
                  episodeSeed: `${job.scriptId}:${blueprint.title}:${slot}`,
                });
          promptText = `${baseB}${styleAnchor ? `, ${styleAnchor}` : ''}, strictly zero text, no logos, no watermarks.`;
        }

        try {
          const generated = await generateFluxWithRetry(
            db,
            {
              prompt: promptText,
              negativePrompt,
              width,
              height,
              steps,
              cfg,
              sampler,
              scheduler,
              stylePreset: stylePreset || undefined,
              moodTheme: scene.moodTheme || blueprint.themeId,
            },
            opts.userId ?? undefined
          );

          consecutiveFatal = 0;

          const saved = await copyFluxOutputAndUpsertAsset({
            db,
            fluxImageId: generated.id,
            scriptId: job.scriptId,
            storyId: job.storyId,
            sceneIndex: sceneNum,
            imageSlot: slot,
            expectedKey,
            fileStem: `scene_${pad2(sceneNum)}_${slot.toLowerCase()}`,
            assetTitle: `${(blueprint.title || 'Story').slice(0, 48)} — Scene ${sceneNum} Shot ${slot}`,
            epic: blueprint.epic,
            characters: scene.characters || blueprint.characters || ['wall_street'],
            moodTags: [scene.moodTheme || blueprint.themeId || 'wallstreet_obsidian'],
            shotType: scene.shotType || (slot === 'A' ? 'establishing_wide' : 'dramatic_closeup'),
            width: generated.width || width,
            height: generated.height || height,
            promptText,
          });

          const curPrimaryKey = String(scene.imageAssetKey || '').trim();
          const curPrimaryNeedsBackfill =
            !curPrimaryKey ||
            curPrimaryKey.startsWith('fin_builtin_') ||
            isForeignStoryAssetKey(curPrimaryKey, job.scriptId);
          const curSecondaryKey = String(scene.secondaryImageAssetKey || '').trim();
          const curSecondaryNeedsBackfill =
            !curSecondaryKey ||
            curSecondaryKey === curPrimaryKey ||
            curSecondaryKey.startsWith('fin_builtin_') ||
            isForeignStoryAssetKey(curSecondaryKey, job.scriptId);

          if (slot === 'A') {
            scene.imageAssetKey = saved.assetKey;
            scene.imageAssetId = saved.assetId;
            scene.imageTitle = saved.title;
            scene.imagePrompt = promptText;
          } else {
            if (curPrimaryNeedsBackfill) {
              scene.imageAssetKey = saved.assetKey;
              scene.imageAssetId = saved.assetId;
              scene.imageTitle = saved.title;
              if (!scene.imagePrompt || !scene.imagePrompt.trim()) {
                scene.imagePrompt = promptText;
              }
            }
            if (slot === 'B' || (curSecondaryNeedsBackfill && saved.assetKey !== scene.imageAssetKey)) {
              scene.secondaryImageAssetKey = saved.assetKey;
              scene.secondaryImageAssetId = saved.assetId;
              scene.secondaryImageTitle = saved.title;
              scene.secondaryImagePrompt = promptText;
              scene.secondaryCropPreset = scene.secondaryCropPreset || 'closeup_center';
            }
          }

          if (Array.isArray(scene.shots) && scene.shots.length > 0) {
            scene.shots = scene.shots.map((sh) =>
              String(sh.slot || '').trim().toUpperCase() === slot
                ? { ...sh, imageAssetKey: saved.assetKey, imageAssetId: saved.assetId, imagePrompt: promptText }
                : sh
            );
          }

          scenes[i] = scene;
          blueprint.scenes = scenes;
          await persistScriptBlueprint(db, job.scriptId, job.storyId, blueprint);

          job.completedImages += 1;
          job.updatedAt = nowIso();
          await persistImageGenJob(db, job);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Image generation failed.';
          job.failedImages += 1;
          if (job.errors.length < 20) {
            job.errors.push(`Scene ${sceneNum} Shot ${slot}: ${msg}`);
          }
          job.updatedAt = nowIso();
          await persistImageGenJob(db, job);

          if (isFatalEndpointError(msg)) {
            consecutiveFatal += 1;
            if (consecutiveFatal >= 2) {
              job.errors.push(
                'Stopped batch early: Kaggle GPU Gradio API appears offline or unreachable. Check Settings → Voice & Image Keys.'
              );
              cancelledJobs.add(job.jobId);
              break;
            }
          } else {
            consecutiveFatal = 0;
          }
        }
      }

      if (cancelledJobs.has(job.jobId)) break;
    }

    // Generate dedicated Thumbnail image (slot THUMB, scene_index 0) after scenes unless cancelled or disabled
    const includeThumbnail = opts.includeThumbnail !== false;
    if (includeThumbnail && !cancelledJobs.has(job.jobId)) {
      job.currentScene = 0;
      job.currentSlot = 'THUMB';
      job.updatedAt = nowIso();
      await persistImageGenJob(db, job);
      const thumbKey = `fin_gen_s${job.scriptId}_thumb`;
      const existingThumbKey = (blueprint.thumbnailConcept?.imageAssetKey || '').trim();
      const shouldSkipThumb = !opts.overwriteExisting && existingThumbKey === thumbKey;
      const resolvedThumb = shouldSkipThumb ? await resolveMbAssetDiskPath(db, existingThumbKey) : null;

      if (resolvedThumb) {
        job.skippedImages += 1;
        job.completedImages += 1;
        job.updatedAt = nowIso();
        await persistImageGenJob(db, job);
      } else {
        const thumbPrompt = buildThumbnailImagePrompt(blueprint);
        try {
          const generatedThumb = await generateFluxWithRetry(
            db,
            {
              prompt: thumbPrompt,
              negativePrompt,
              width,
              height,
              steps,
              cfg,
              sampler,
              scheduler,
              stylePreset: stylePreset || undefined,
              moodTheme: blueprint.themeId,
            },
            opts.userId ?? undefined
          );
          const savedThumb = await copyFluxOutputAndUpsertAsset({
            db,
            fluxImageId: generatedThumb.id,
            scriptId: job.scriptId,
            storyId: job.storyId,
            sceneIndex: 0,
            imageSlot: 'THUMB',
            expectedKey: thumbKey,
            fileStem: 'thumbnail',
            assetTitle: `${(blueprint.title || 'Story').slice(0, 56)} — Thumbnail`,
            epic: blueprint.epic || 'empires',
            characters: blueprint.characters || ['wall_street'],
            moodTags: [blueprint.themeId || 'wallstreet_obsidian'],
            shotType: 'establishing_wide',
            width: generatedThumb.width || width,
            height: generatedThumb.height || height,
            promptText: thumbPrompt,
          });
          blueprint.thumbnailConcept = {
            visualScene: blueprint.thumbnailConcept?.visualScene || `Editorial documentary thumbnail for ${blueprint.titleHinglish || blueprint.title}`,
            headlineHi: blueprint.thumbnailConcept?.headlineHi || blueprint.title,
            headlineHinglish: blueprint.thumbnailConcept?.headlineHinglish || blueprint.titleHinglish || blueprint.title,
            emotionCue: blueprint.thumbnailConcept?.emotionCue || blueprint.hookMood || 'question',
            colorScheme: blueprint.thumbnailConcept?.colorScheme || 'Obsidian slate background, warm bullion gold accent',
            ...blueprint.thumbnailConcept,
            imagePrompt: thumbPrompt,
            imageAssetKey: savedThumb.assetKey,
            imageAssetId: savedThumb.assetId,
          };
          await persistScriptBlueprint(db, job.scriptId, job.storyId, blueprint);
          job.completedImages += 1;
          job.updatedAt = nowIso();
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Thumbnail generation failed.';
          job.failedImages += 1;
          if (job.errors.length < 20) {
            job.errors.push(`Thumbnail: ${msg}`);
          }
          job.updatedAt = nowIso();
        }
      }
    }

    const wasUserCancelled =
      cancelledJobs.has(job.jobId) &&
      !job.errors.some((e) => e.startsWith('Stopped batch early:'));

    if (wasUserCancelled) {
      job.status = 'CANCELLED';
    } else if (job.failedImages === 0 && job.completedImages >= job.totalImages) {
      job.status = 'COMPLETED';
    } else if (job.completedImages > 0 && job.failedImages > 0) {
      job.status = 'PARTIAL';
    } else if (job.failedImages > 0) {
      job.status = 'FAILED';
    } else {
      job.status = 'COMPLETED';
    }
    job.currentScene = null;
    job.currentSlot = null;
    job.completedAt = nowIso();
    job.updatedAt = job.completedAt;
    await persistImageGenJob(db, job);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Batch image generation crashed.';
    job.status = 'FAILED';
    job.errors.push(msg);
    job.currentScene = null;
    job.currentSlot = null;
    job.completedAt = nowIso();
    job.updatedAt = job.completedAt;
    await persistImageGenJob(db, job).catch(() => undefined);
  }
}
