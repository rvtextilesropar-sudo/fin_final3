import fs from 'fs';
import path from 'path';
import type { AppDb } from '../db/app_db';
import { config } from '../config';

export interface ScriptDeleteCleanupResult {
  deletedAssets: number;
  deletedFiles: number;
  deletedFluxFiles: number;
  deletedRenderFiles: number;
}

/**
 * Safely deletes a script and cascades cleanup of its DB asset records,
 * story asset directory, unreferenced flux_generated originals (only when nlink === 1),
 * image generation jobs, and custom voiceover audio.
 */
export async function deleteScriptWithAssets(
  db: AppDb,
  scriptId: number
): Promise<ScriptDeleteCleanupResult> {
  const result: ScriptDeleteCleanupResult = {
    deletedAssets: 0,
    deletedFiles: 0,
    deletedFluxFiles: 0,
    deletedRenderFiles: 0,
  };

  if (!Number.isInteger(scriptId) || scriptId <= 0) return result;

  // 1. Collect custom voiceover path if present
  try {
    const scriptRow = await db.get<{ custom_voice_path?: string | null }>(
      `SELECT custom_voice_path FROM mb_scripts WHERE id = ? LIMIT 1`,
      scriptId
    );
    const voicePath = scriptRow?.custom_voice_path ? String(scriptRow.custom_voice_path) : '';
    if (voicePath && fs.existsSync(voicePath)) {
      const baseStorage = path.resolve(config.storageDir);
      const absVoice = path.resolve(voicePath);
      if (absVoice.startsWith(baseStorage + path.sep)) {
        fs.unlinkSync(absVoice);
        result.deletedFiles += 1;
      }
    }
  } catch {
    // non-fatal
  }

  // 2. Collect all mb_visual_assets owned by this script and check hardlinks
  const assetRows = await db
    .all<{ id: number; file_path?: string | null }>(
      `SELECT id, file_path FROM mb_visual_assets WHERE script_id = ?`,
      scriptId
    )
    .catch(() => []);
  const deletedInodes = new Set<number>();
  const baseMbDir = path.resolve(config.mbAssetsDir);
  for (const a of assetRows) {
    const fp = a.file_path ? String(a.file_path) : '';
    if (fp && fs.existsSync(fp)) {
      const abs = path.resolve(fp);
      if (abs.startsWith(baseMbDir + path.sep)) {
        try {
          const st = fs.statSync(abs);
          deletedInodes.add(st.ino);
          fs.unlinkSync(abs);
          result.deletedFiles += 1;
        } catch {
          // non-fatal
        }
      }
    }
  }

  // 3. Remove story_<scriptId> directory cleanly
  const storyDir = path.resolve(config.mbAssetsDir, `story_${scriptId}`);
  if (storyDir.startsWith(baseMbDir + path.sep) && fs.existsSync(storyDir)) {
    try {
      const entries = fs.readdirSync(storyDir);
      for (const name of entries) {
        const entryPath = path.join(storyDir, name);
        try {
          const st = fs.statSync(entryPath);
          deletedInodes.add(st.ino);
          fs.unlinkSync(entryPath);
          result.deletedFiles += 1;
        } catch {
          // ignore
        }
      }
      fs.rmdirSync(storyDir);
    } catch {
      // non-fatal
    }
  }

  // 4. Remove orphaned flux_generated files whose hardlink inode was owned exclusively (nlink === 1 after unlink)
  const fluxDir = path.resolve(config.storageDir, 'flux_generated');
  if (deletedInodes.size > 0 && fs.existsSync(fluxDir)) {
    try {
      const fluxEntries = fs.readdirSync(fluxDir, { withFileTypes: true });
      for (const entry of fluxEntries) {
        if (!entry.isFile()) continue;
        const full = path.join(fluxDir, entry.name);
        try {
          const st = fs.statSync(full);
          if (deletedInodes.has(st.ino) && st.nlink === 1) {
            fs.unlinkSync(full);
            result.deletedFluxFiles += 1;
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // non-fatal
    }
  }

  // 5. Delete DB records for image gen jobs, visual assets, and script
  await db.run(`DELETE FROM mb_image_gen_jobs WHERE script_id = ?`, scriptId).catch(() => undefined);
  const delAssets = await db.run(`DELETE FROM mb_visual_assets WHERE script_id = ?`, scriptId).catch(() => ({ changes: 0 }));
  result.deletedAssets = Number(delAssets.changes || 0);
  await db.run(`DELETE FROM mb_scripts WHERE id = ?`, scriptId);

  return result;
}

const DEFAULT_KEEP_RENDERS_PER_SCRIPT = (() => {
  const n = Number(process.env.MAX_RENDERS_PER_SCRIPT);
  if (Number.isInteger(n) && n >= 1 && n <= 20) return n;
  return 3;
})();

/**
 * Keeps only the latest N completed rendered MP4 + cover files per script on local disk,
 * preventing unbounded growth across hundreds/thousands of rendered videos.
 */
export async function pruneSupersededRendersForScript(
  db: AppDb,
  scriptId: number | null | undefined,
  keepLatest = DEFAULT_KEEP_RENDERS_PER_SCRIPT
): Promise<{ prunedJobs: number; freedBytes: number }> {
  if (!scriptId || scriptId <= 0 || keepLatest < 1) {
    return { prunedJobs: 0, freedBytes: 0 };
  }

  const scriptIdStr = String(scriptId);
  // Filter directly by scriptId inside JSONB so old scripts never fall past a global LIMIT window at 100+ stories
  const rows = await db
    .all<{ job_id: string; validation_report?: unknown; output_path?: string | null }>(
      `SELECT job_id, validation_report, output_path
       FROM render_jobs
       WHERE job_type = 'mb_rahasya_video'
         AND status = 'COMPLETED'
         AND (
           validation_report->>'scriptId' = ?
           OR input_manifest->>'scriptId' = ?
           OR job_id IN (
             SELECT COALESCE(metadata->>'jobId', '')
             FROM media_assets
             WHERE asset_type = 'video_mp4' AND metadata->>'scriptId' = ?
           )
         )
       ORDER BY id DESC
       LIMIT 250`,
      scriptIdStr,
      scriptIdStr,
      scriptIdStr
    )
    .catch(() => []);

  const mediaRows = await db
    .all<{ metadata?: unknown }>(
      `SELECT metadata FROM media_assets WHERE asset_type = 'video_mp4' AND metadata->>'scriptId' = ? ORDER BY id DESC LIMIT 250`,
      scriptIdStr
    )
    .catch(() => []);
  const jobToScript = new Map<string, number>();
  for (const mr of mediaRows) {
    try {
      const m = mr.metadata ? (typeof mr.metadata === 'string' ? JSON.parse(mr.metadata) : mr.metadata) : {};
      if (m?.jobId && Number(m?.scriptId) > 0) {
        jobToScript.set(String(m.jobId), Number(m.scriptId));
      }
    } catch {
      // ignore
    }
  }

  const matching: Array<{ jobId: string; coverFileName?: string | null; outputPath?: string | null }> = [];
  for (const r of rows) {
    try {
      const repObj = r.validation_report
        ? (typeof r.validation_report === 'string' ? JSON.parse(r.validation_report) : r.validation_report)
        : {};
      const rowScriptId = Number(repObj?.scriptId ?? jobToScript.get(r.job_id) ?? 0);
      if (rowScriptId === scriptId) {
        matching.push({
          jobId: r.job_id,
          coverFileName: repObj?.coverFileName ?? null,
          outputPath: r.output_path ?? null,
        });
      }
    } catch {
      // ignore malformed row
    }
  }

  if (matching.length <= keepLatest) {
    return { prunedJobs: 0, freedBytes: 0 };
  }

  const baseGenDir = path.resolve(config.generatedDir);
  let prunedJobs = 0;
  let freedBytes = 0;

  for (const old of matching.slice(keepLatest)) {
    const candidates = [
      path.join(baseGenDir, `${old.jobId}.mp4`),
      path.join(baseGenDir, old.coverFileName || `${old.jobId}_cover.jpg`),
    ];
    let removedAny = false;
    for (const cand of candidates) {
      const abs = path.resolve(cand);
      if (!abs.startsWith(baseGenDir + path.sep)) continue;
      if (fs.existsSync(abs)) {
        try {
          const st = fs.statSync(abs);
          fs.unlinkSync(abs);
          freedBytes += st.size;
          removedAny = true;
        } catch {
          // non-fatal
        }
      }
    }
    if (removedAny) prunedJobs += 1;
  }

  return { prunedJobs, freedBytes };
}
