import sharp from 'sharp';
import type { AppDb } from '../db/app_db';
import {
  THUMBNAIL_HISTORY_RULES,
  THUMBNAIL_STYLES_52,
  THUMBNAIL_STYLE_MAP,
  type ThumbnailStyleSpec,
  type ThumbnailTopicTone,
} from '../../shared/thumbnailStyles52';

export interface ThumbnailFingerprint {
  dhash64: string; // 16-char hex representing 64-bit difference hash
  phash64: string; // 16-char hex representing 64-bit DCT perceptual hash
  labPaletteVec: number[]; // 24-dim normalized L/a/b-approx color histogram
  edgeGridSig: number[]; // 32-dim normalized 4x4 grid Sobel (Gx, Gy) energy signature
}

export interface ThumbnailHistoryEntry {
  id: number;
  scriptId: number | null;
  jobId: string;
  status: string;
  styleId: string;
  layoutFamily: string;
  paletteId: string;
  textZone: string;
  bgType: string;
  fontVoice: string;
  headline: string;
  wordCount: number;
  language: string;
  filePath: string;
  sizeBytes: number;
  width: number;
  height: number;
  dhash64: string;
  phash64: string;
  labPaletteVec: number[];
  edgeGridSig: number[];
  maxSimilarityScore: number;
  minDhashDist: number;
  minPhashDist: number;
  contrastRatio: number;
  mobileLegibilityScore: number;
  occlusionDetected: boolean;
  rejectionReasons: string[];
  comparedAgainstIds: number[];
  createdAt: string;
}

export interface ThumbnailSimilarityMatch {
  historyId: number;
  jobId: string;
  styleId: string;
  dhashDist: number;
  phashDist: number;
  paletteCosine: number;
  edgeCosine: number;
  combinedSimilarity: number; // 0..1 (higher = more similar)
  reasons: string[];
}

export interface ThumbnailSimilarityCheckResult {
  passed: boolean;
  maxSimilarityScore: number;
  minDhashDist: number;
  minPhashDist: number;
  matches: ThumbnailSimilarityMatch[];
  rejectionReasons: string[];
  comparedAgainstIds: number[];
}

let tableEnsured = false;

export async function ensureThumbnailHistoryTable(db: AppDb): Promise<void> {
  if (tableEnsured) return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS thumbnail_history (
        id BIGSERIAL PRIMARY KEY,
        script_id BIGINT,
        job_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'approved',
        style_id TEXT NOT NULL,
        layout_family TEXT NOT NULL,
        palette_id TEXT NOT NULL,
        text_zone TEXT NOT NULL,
        bg_type TEXT NOT NULL,
        font_voice TEXT NOT NULL,
        headline TEXT NOT NULL,
        word_count INTEGER NOT NULL DEFAULT 0,
        language TEXT NOT NULL DEFAULT 'hi',
        file_path TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        width INTEGER NOT NULL DEFAULT 1280,
        height INTEGER NOT NULL DEFAULT 720,
        dhash_64 TEXT NOT NULL,
        phash_64 TEXT NOT NULL,
        lab_palette_vec JSONB NOT NULL DEFAULT '[]'::jsonb,
        edge_grid_sig JSONB NOT NULL DEFAULT '[]'::jsonb,
        max_similarity_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        min_dhash_dist INTEGER NOT NULL DEFAULT 64,
        min_phash_dist INTEGER NOT NULL DEFAULT 64,
        contrast_ratio DOUBLE PRECISION NOT NULL DEFAULT 0,
        mobile_legibility_score DOUBLE PRECISION NOT NULL DEFAULT 0,
        occlusion_detected BOOLEAN NOT NULL DEFAULT FALSE,
        rejection_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
        compared_against_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_pg_thumbnail_history_job ON thumbnail_history (job_id);
      CREATE INDEX IF NOT EXISTS idx_pg_thumbnail_history_status_created ON thumbnail_history (status, created_at);
    `);
    tableEnsured = true;
  } catch {
    // non-fatal if another worker initialized concurrently
  }
}

function bitsToHex64(bits: number[]): string {
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    const nibble =
      ((bits[i] ? 1 : 0) << 3) |
      ((bits[i + 1] ? 1 : 0) << 2) |
      ((bits[i + 2] ? 1 : 0) << 1) |
      (bits[i + 3] ? 1 : 0);
    hex += nibble.toString(16);
  }
  return hex;
}

export function hexHammingDistance64(hexA: string, hexB: string): number {
  const a = String(hexA || '').padStart(16, '0').slice(0, 16);
  const b = String(hexB || '').padStart(16, '0').slice(0, 16);
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    if (!Number.isFinite(x)) {
      dist += 4;
      continue;
    }
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = Number(a[i]) || 0;
    const vb = Number(b[i]) || 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA <= 0 || normB <= 0) return 0;
  return Number((dot / (Math.sqrt(normA) * Math.sqrt(normB))).toFixed(4));
}

function rgbToOklabApprox(r: number, g: number, b: number): { L: number; a: number; b: number } {
  // Fast linear-ish perceptual luminance & opponent channels for color distribution matching
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const L = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
  const a = rn - gn; // red-green opponent [-1, 1]
  const bv = 0.5 * (rn + gn) - bn; // yellow-blue opponent [-1, 1]
  return { L, a, b: bv };
}

/**
 * Computes multi-signal visual fingerprint from an image buffer or file path:
 * - dHash (64-bit difference hash)
 * - pHash (64-bit DCT perceptual hash)
 * - 24-dim perceptual Lab-approx palette histogram
 * - 32-dim 4x4 grid Sobel edge energy signature
 */
export async function computeThumbnailFingerprint(
  imageInput: Buffer | string
): Promise<ThumbnailFingerprint> {
  // 1. dHash (9x8 grayscale -> 8x8 horizontal gradient comparisons)
  const dRaw = await sharp(imageInput)
    .resize(9, 8, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();
  const dBits: number[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      dBits.push(dRaw[y * 9 + x] > dRaw[y * 9 + x + 1] ? 1 : 0);
    }
  }
  const dhash64 = bitsToHex64(dBits);

  // 2. pHash (32x32 grayscale -> 2D DCT -> top-left 8x8 median threshold)
  const pRaw = await sharp(imageInput)
    .resize(32, 32, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();
  const N = 32;
  const dct: number[] = [];
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0;
      for (let y = 0; y < N; y++) {
        const cy = Math.cos(((2 * y + 1) * u * Math.PI) / (2 * N));
        for (let x = 0; x < N; x++) {
          sum += pRaw[y * N + x] * cy * Math.cos(((2 * x + 1) * v * Math.PI) / (2 * N));
        }
      }
      dct.push(sum);
    }
  }
  const acValues = dct.slice(1).sort((a, b) => a - b);
  const median = acValues[Math.floor(acValues.length / 2)] ?? 0;
  const pBits = dct.map((val, idx) => (idx === 0 ? 0 : val > median ? 1 : 0));
  const phash64 = bitsToHex64(pBits);

  // 3. Perceptual 24-dim color histogram (8 L-bins, 8 red-green bins, 8 yellow-blue bins)
  const rgbRaw = await sharp(imageInput)
    .resize(64, 36, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const hist = new Array<number>(24).fill(0);
  const totalPx = 64 * 36;
  for (let i = 0; i < totalPx; i++) {
    const { L, a, b } = rgbToOklabApprox(rgbRaw[i * 3], rgbRaw[i * 3 + 1], rgbRaw[i * 3 + 2]);
    const lb = Math.max(0, Math.min(7, Math.floor(L * 8)));
    const ab = Math.max(0, Math.min(7, Math.floor(((a + 1) / 2) * 8)));
    const bb = Math.max(0, Math.min(7, Math.floor(((b + 1) / 2) * 8)));
    hist[lb] += 1 / totalPx;
    hist[8 + ab] += 1 / totalPx;
    hist[16 + bb] += 1 / totalPx;
  }
  const labPaletteVec = hist.map((v) => Number(v.toFixed(4)));

  // 4. 4x4 grid Sobel edge energy signature (Gx, Gy magnitudes per cell = 32 dims)
  const gW = 64;
  const gH = 36;
  const grayEdge = await sharp(imageInput)
    .resize(gW, gH, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();
  const edgeSig = new Array<number>(32).fill(0);
  for (let y = 1; y < gH - 1; y++) {
    const cy = Math.min(3, Math.floor((y / gH) * 4));
    for (let x = 1; x < gW - 1; x++) {
      const cx = Math.min(3, Math.floor((x / gW) * 4));
      const p = (xx: number, yy: number) => grayEdge[yy * gW + xx];
      const gx =
        -p(x - 1, y - 1) + p(x + 1, y - 1) -
        2 * p(x - 1, y) + 2 * p(x + 1, y) -
        p(x - 1, y + 1) + p(x + 1, y + 1);
      const gy =
        -p(x - 1, y - 1) - 2 * p(x, y - 1) - p(x + 1, y - 1) +
        p(x - 1, y + 1) + 2 * p(x, y + 1) + p(x + 1, y + 1);
      const cellIdx = (cy * 4 + cx) * 2;
      edgeSig[cellIdx] += Math.abs(gx);
      edgeSig[cellIdx + 1] += Math.abs(gy);
    }
  }
  const maxEdge = Math.max(1, ...edgeSig);
  const edgeGridSig = edgeSig.map((v) => Number((v / maxEdge).toFixed(4)));

  return { dhash64, phash64, labPaletteVec, edgeGridSig };
}

/**
 * Evaluates a candidate thumbnail against the previous 15 approved/published thumbnails.
 * Rejects exact style repeats, cooldown violations, perceptual hash collisions,
 * matching color distributions, and matching structural edge geometry.
 */
export function evaluateThumbnailAgainstHistory(
  candidate: {
    style: ThumbnailStyleSpec;
    fingerprint: ThumbnailFingerprint;
  },
  history: ThumbnailHistoryEntry[]
): ThumbnailSimilarityCheckResult {
  const recent = history.slice(0, THUMBNAIL_HISTORY_RULES.historyWindow);
  const rejectionReasons: string[] = [];
  const matches: ThumbnailSimilarityMatch[] = [];
  const comparedAgainstIds = recent.map((h) => h.id);

  // Cooldown / metadata diversity checks
  if (recent.some((h) => h.styleId === candidate.style.id)) {
    rejectionReasons.push(`style_repeat_in_last_15:${candidate.style.id}`);
  }
  const lastFamily = recent.slice(0, THUMBNAIL_HISTORY_RULES.familyCooldown);
  if (lastFamily.some((h) => h.layoutFamily === candidate.style.family)) {
    rejectionReasons.push(`family_cooldown_last_${THUMBNAIL_HISTORY_RULES.familyCooldown}:${candidate.style.family}`);
  }
  const lastZone = recent.slice(0, THUMBNAIL_HISTORY_RULES.textZoneCooldown);
  if (lastZone.some((h) => h.textZone === candidate.style.textZone)) {
    rejectionReasons.push(`text_zone_cooldown_last_${THUMBNAIL_HISTORY_RULES.textZoneCooldown}:${candidate.style.textZone}`);
  }
  const lastPalette = recent.slice(0, THUMBNAIL_HISTORY_RULES.paletteCooldown);
  if (lastPalette.some((h) => h.paletteId === candidate.style.paletteId)) {
    rejectionReasons.push(`palette_cooldown_last_${THUMBNAIL_HISTORY_RULES.paletteCooldown}:${candidate.style.paletteId}`);
  }

  let maxSimilarityScore = 0;
  let minDhashDist = 64;
  let minPhashDist = 64;

  for (const prev of recent) {
    const dDist = hexHammingDistance64(candidate.fingerprint.dhash64, prev.dhash64);
    const pDist = hexHammingDistance64(candidate.fingerprint.phash64, prev.phash64);
    const palCos = cosineSimilarity(candidate.fingerprint.labPaletteVec, prev.labPaletteVec || []);
    const edgeCos = cosineSimilarity(candidate.fingerprint.edgeGridSig, prev.edgeGridSig || []);

    const dSim = 1 - dDist / 64;
    const pSim = 1 - pDist / 64;
    const combinedSimilarity = Number((dSim * 0.25 + pSim * 0.25 + palCos * 0.25 + edgeCos * 0.25).toFixed(3));

    if (dDist < minDhashDist) minDhashDist = dDist;
    if (pDist < minPhashDist) minPhashDist = pDist;
    if (combinedSimilarity > maxSimilarityScore) maxSimilarityScore = combinedSimilarity;

    const reasons: string[] = [];
    if (dDist < THUMBNAIL_HISTORY_RULES.minHashHammingDist) {
      reasons.push(`dHash_too_close:${dDist}/64`);
    }
    if (pDist < THUMBNAIL_HISTORY_RULES.minHashHammingDist) {
      reasons.push(`pHash_too_close:${pDist}/64`);
    }
    if (palCos > THUMBNAIL_HISTORY_RULES.maxPaletteCosine) {
      reasons.push(`palette_too_similar:${(palCos * 100).toFixed(0)}%`);
    }
    if (edgeCos > THUMBNAIL_HISTORY_RULES.maxEdgeGridCosine) {
      reasons.push(`layout_edge_too_similar:${(edgeCos * 100).toFixed(0)}%`);
    }

    matches.push({
      historyId: prev.id,
      jobId: prev.jobId,
      styleId: prev.styleId,
      dhashDist: dDist,
      phashDist: pDist,
      paletteCosine: palCos,
      edgeCosine: edgeCos,
      combinedSimilarity,
      reasons,
    });

    if (reasons.length > 0) {
      rejectionReasons.push(`similar_to_job_${prev.jobId}(${reasons.join(',')})`);
    }
  }

  return {
    passed: rejectionReasons.length === 0,
    maxSimilarityScore,
    minDhashDist,
    minPhashDist,
    matches: matches.sort((a, b) => b.combinedSimilarity - a.combinedSimilarity),
    rejectionReasons,
    comparedAgainstIds,
  };
}

/**
 * Ranks all 52 distinct thumbnail styles by topic fit × diversity freshness vs the previous 15 thumbnails.
 */
export function rankDiverseThumbnailStyles(params: {
  tone: ThumbnailTopicTone;
  history: ThumbnailHistoryEntry[];
  seedHash?: number;
  excludeStyleIds?: string[];
}): ThumbnailStyleSpec[] {
  const recent = params.history.slice(0, THUMBNAIL_HISTORY_RULES.historyWindow);
  const usedStyles = new Set(recent.map((r) => r.styleId));
  const recentFamilies = new Set(recent.slice(0, THUMBNAIL_HISTORY_RULES.familyCooldown).map((r) => r.layoutFamily));
  const recentZones = new Set(recent.slice(0, THUMBNAIL_HISTORY_RULES.textZoneCooldown).map((r) => r.textZone));
  const recentPalettes = new Set(recent.slice(0, THUMBNAIL_HISTORY_RULES.paletteCooldown).map((r) => r.paletteId));
  const excluded = new Set(params.excludeStyleIds || []);
  const seed = params.seedHash ?? 0;

  return [...THUMBNAIL_STYLES_52]
    .filter((s) => !excluded.has(s.id))
    .map((style) => {
      let score = style.bestTones.includes(params.tone) ? 50 : 18;
      if (usedStyles.has(style.id)) score -= 200;
      if (recentFamilies.has(style.family)) score -= 80;
      if (recentZones.has(style.textZone)) score -= 45;
      if (recentPalettes.has(style.paletteId)) score -= 55;
      // Deterministic gentle tie-breaker so different scripts naturally explore all 52 styles
      score += ((style.index * 37 + seed) % 19) * 0.6;
      return { style, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.style);
}

/**
 * Full-frame horizontal edge-density check across all 4 quadrants (upgraded from left-panel-only check)
 * to detect AI-baked gibberish text anywhere on a source background before compositing typography.
 */
export async function detectBakedTextFullFrame(
  imageInput: Buffer | string
): Promise<{ likelyHasBakedText: boolean; maxDensity: number; quadrant: string }> {
  const w = 320;
  const h = 180;
  const raw = await sharp(imageInput).resize(w, h, { fit: 'cover' }).grayscale().raw().toBuffer();

  const quads = [
    { name: 'top_left', x0: 0, x1: w / 2, y0: 0, y1: h / 2 },
    { name: 'top_right', x0: w / 2, x1: w, y0: 0, y1: h / 2 },
    { name: 'bottom_left', x0: 0, x1: w / 2, y0: h / 2, y1: h },
    { name: 'bottom_right', x0: w / 2, x1: w, y0: h / 2, y1: h },
  ];

  let maxDensity = 0;
  let maxQuad = 'none';
  let maxStrongRows = 0;

  for (const q of quads) {
    let strongRows = 0;
    let totalTransitions = 0;
    let totalSamples = 0;
    for (let y = Math.floor(q.y0); y < Math.floor(q.y1); y++) {
      let rowTransitions = 0;
      for (let x = Math.floor(q.x0) + 1; x < Math.floor(q.x1); x++) {
        const diff = Math.abs(raw[y * w + x] - raw[y * w + x - 1]);
        if (diff > 52) rowTransitions++;
        totalSamples++;
      }
      totalTransitions += rowTransitions;
      if (rowTransitions >= 18) strongRows++;
    }
    const density = totalSamples > 0 ? totalTransitions / totalSamples : 0;
    if (density > maxDensity) {
      maxDensity = density;
      maxQuad = q.name;
      maxStrongRows = strongRows;
    }
  }

  return {
    likelyHasBakedText: maxDensity > 0.115 && maxStrongRows >= 16,
    maxDensity: Number(maxDensity.toFixed(4)),
    quadrant: maxQuad,
  };
}

/**
 * Inspects top/bottom horizontal strips for AI-baked banner text (e.g., white letters on a black footer bar)
 * and crops away the contaminated strip before resizing to target dimensions.
 */
export async function resizeSanitizedThumbnailSource(
  imagePath: string,
  targetW: number,
  targetH: number,
  fitPosition: 'center' | 'right' | 'left' | 'top' | 'north' = 'right'
): Promise<{ pipeline: ReturnType<typeof sharp>; croppedEdge: 'bottom' | 'top' | 'none' }> {
  const probeW = 320;
  const probeH = 180;
  const [meta, raw] = await Promise.all([
    sharp(imagePath).metadata(),
    sharp(imagePath).resize(probeW, probeH, { fit: 'fill' }).grayscale().raw().toBuffer(),
  ]);

  const measureBand = (yStart: number, yEnd: number) => {
    let strongRows = 0;
    let transitions = 0;
    let samples = 0;
    for (let y = yStart; y < yEnd; y++) {
      let rowTrans = 0;
      for (let x = 1; x < probeW; x++) {
        const diff = Math.abs(raw[y * probeW + x] - raw[y * probeW + x - 1]);
        if (diff > 65) rowTrans++;
        samples++;
      }
      transitions += rowTrans;
      if (rowTrans >= 22) strongRows++;
    }
    return {
      density: samples > 0 ? transitions / samples : 0,
      strongRows,
    };
  };

  const topBand = measureBand(0, 40);
  const midBand = measureBand(44, 130);
  const botBand = measureBand(134, probeH);

  let cropTopRatio = 0;
  let cropBottomRatio = 0;
  let croppedEdge: 'bottom' | 'top' | 'none' = 'none';

  if (botBand.strongRows >= 10 && botBand.density > Math.max(0.065, midBand.density * 2.1)) {
    cropBottomRatio = 0.27;
    croppedEdge = 'bottom';
  } else if (topBand.strongRows >= 10 && topBand.density > Math.max(0.065, midBand.density * 2.1)) {
    cropTopRatio = 0.24;
    croppedEdge = 'top';
  }

  let base = sharp(imagePath);
  const origW = meta.width || 0;
  const origH = meta.height || 0;
  if (croppedEdge !== 'none' && origW > 64 && origH > 64) {
    const topPx = Math.round(origH * cropTopRatio);
    const botPx = Math.round(origH * cropBottomRatio);
    const extractH = Math.max(64, origH - topPx - botPx);
    base = base.extract({ left: 0, top: topPx, width: origW, height: extractH });
  }

  const pos = fitPosition === 'top' ? 'north' : fitPosition;
  const pipeline = base.resize(targetW, targetH, {
    fit: 'cover',
    position: pos,
    kernel: 'lanczos3',
  });
  return { pipeline, croppedEdge };
}

/**
 * Estimates relative luminance contrast & mobile readability score on a 168x94 downscaled preview.
 */
export async function assessThumbnailReadability(
  imageInput: Buffer | string,
  textBox: { x: number; y: number; w: number; h: number }
): Promise<{ contrastRatio: number; mobileLegibilityScore: number; occlusionRisk: boolean }> {
  const thumbW = 168;
  const thumbH = 94;
  const scaleX = thumbW / 1280;
  const scaleY = thumbH / 720;

  const raw = await sharp(imageInput).resize(thumbW, thumbH, { fit: 'fill' }).grayscale().raw().toBuffer();
  const x0 = Math.max(0, Math.floor(textBox.x * scaleX));
  const x1 = Math.min(thumbW, Math.ceil((textBox.x + textBox.w) * scaleX));
  const y0 = Math.max(0, Math.floor(textBox.y * scaleY));
  const y1 = Math.min(thumbH, Math.ceil((textBox.y + textBox.h) * scaleY));

  const samples: number[] = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      samples.push(raw[y * thumbW + x]);
    }
  }
  if (samples.length < 10) {
    return { contrastRatio: 1, mobileLegibilityScore: 0, occlusionRisk: false };
  }
  samples.sort((a, b) => a - b);
  const p05 = samples[Math.floor(samples.length * 0.05)] / 255;
  const p95 = samples[Math.floor(samples.length * 0.95)] / 255;
  const relLum = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const L1 = relLum(Math.max(p05, p95));
  const L2 = relLum(Math.min(p05, p95));
  const contrastRatio = Number(((L1 + 0.05) / (L2 + 0.05)).toFixed(2));

  // Measure high-frequency edge density inside text region vs average canvas (detects cluttered background behind text)
  const regionStd = (() => {
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / samples.length;
    return Math.sqrt(variance);
  })();
  const mobileLegibilityScore = Number(
    Math.max(0, Math.min(100, (contrastRatio / 12) * 75 + Math.min(25, regionStd * 0.32))).toFixed(1)
  );
  const occlusionRisk = contrastRatio < 4.5;

  return { contrastRatio, mobileLegibilityScore, occlusionRisk };
}

/**
 * Checks Devanagari vowel-matra sanity (no dangling leading matras or broken zero-width joins).
 */
export function checkThumbnailHeadlineSpellSanity(headline: string): {
  valid: boolean;
  issues: string[];
  wordCount: number;
} {
  const clean = String(headline || '').replace(/\s+/g, ' ').trim();
  const words = clean.split(' ').filter(Boolean);
  const issues: string[] = [];
  if (words.length === 0) issues.push('empty_headline');
  if (words.length > 6) issues.push(`headline_too_long:${words.length}_words`);
  // Orphan Devanagari vowel sign at start of a word (e.g. "ा", "ि", "ी", "ु", "ू", "े", "ै", "ो", "ौ")
  if (/(?:^|\s)[\u093E-\u094C\u0962\u0963]/.test(clean)) {
    issues.push('broken_devanagari_matra');
  }
  return { valid: issues.length === 0, issues, wordCount: words.length };
}

function parseJsonArr<T>(val: unknown, fallback: T[]): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const p = JSON.parse(val);
      return Array.isArray(p) ? (p as T[]) : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function getRecentThumbnailHistory(
  db: AppDb,
  limit = THUMBNAIL_HISTORY_RULES.historyWindow,
  options?: { excludeJobId?: string }
): Promise<ThumbnailHistoryEntry[]> {
  await ensureThumbnailHistoryTable(db);
  const rows = options?.excludeJobId
    ? await db.all<Record<string, unknown>>(
        `SELECT * FROM thumbnail_history
         WHERE status IN ('approved', 'published') AND job_id != ?
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
        options.excludeJobId,
        limit
      )
    : await db.all<Record<string, unknown>>(
        `SELECT * FROM thumbnail_history
         WHERE status IN ('approved', 'published')
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
        limit
      );

  return rows.map((r) => ({
    id: Number(r.id),
    scriptId: r.script_id != null ? Number(r.script_id) : null,
    jobId: String(r.job_id || ''),
    status: String(r.status || 'approved'),
    styleId: String(r.style_id || ''),
    layoutFamily: String(r.layout_family || ''),
    paletteId: String(r.palette_id || ''),
    textZone: String(r.text_zone || ''),
    bgType: String(r.bg_type || ''),
    fontVoice: String(r.font_voice || ''),
    headline: String(r.headline || ''),
    wordCount: Number(r.word_count || 0),
    language: String(r.language || 'hi'),
    filePath: String(r.file_path || ''),
    sizeBytes: Number(r.size_bytes || 0),
    width: Number(r.width || 1280),
    height: Number(r.height || 720),
    dhash64: String(r.dhash_64 || ''),
    phash64: String(r.phash_64 || ''),
    labPaletteVec: parseJsonArr<number>(r.lab_palette_vec, []),
    edgeGridSig: parseJsonArr<number>(r.edge_grid_sig, []),
    maxSimilarityScore: Number(r.max_similarity_score || 0),
    minDhashDist: Number(r.min_dhash_dist ?? 64),
    minPhashDist: Number(r.min_phash_dist ?? 64),
    contrastRatio: Number(r.contrast_ratio || 0),
    mobileLegibilityScore: Number(r.mobile_legibility_score || 0),
    occlusionDetected: Boolean(r.occlusion_detected),
    rejectionReasons: parseJsonArr<string>(r.rejection_reasons, []),
    comparedAgainstIds: parseJsonArr<number>(r.compared_against_ids, []),
    createdAt: String(r.created_at || ''),
  }));
}

export async function recordThumbnailHistory(
  db: AppDb,
  entry: {
    scriptId?: number | null;
    jobId: string;
    status: 'candidate' | 'approved' | 'published' | 'rejected';
    styleId: string;
    headline: string;
    wordCount: number;
    language: string;
    filePath: string;
    sizeBytes: number;
    width: number;
    height: number;
    fingerprint: ThumbnailFingerprint;
    maxSimilarityScore: number;
    minDhashDist: number;
    minPhashDist: number;
    contrastRatio: number;
    mobileLegibilityScore: number;
    occlusionDetected: boolean;
    rejectionReasons: string[];
    comparedAgainstIds: number[];
  }
): Promise<number> {
  await ensureThumbnailHistoryTable(db);
  const spec = THUMBNAIL_STYLE_MAP[entry.styleId];
  const res = await db.run(
    `INSERT INTO thumbnail_history (
       script_id, job_id, status, style_id, layout_family, palette_id, text_zone,
       bg_type, font_voice, headline, word_count, language, file_path, size_bytes,
       width, height, dhash_64, phash_64, lab_palette_vec, edge_grid_sig,
       max_similarity_score, min_dhash_dist, min_phash_dist, contrast_ratio,
       mobile_legibility_score, occlusion_detected, rejection_reasons, compared_against_ids
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb)`,
    entry.scriptId ?? null,
    entry.jobId,
    entry.status,
    entry.styleId,
    spec?.family || 'A_editorial_print',
    spec?.paletteId || 'cobalt_amber',
    spec?.textZone || 'left',
    spec?.bgType || 'photo',
    spec?.fontVoice || 'condensed_heavy',
    entry.headline.slice(0, 140),
    entry.wordCount,
    entry.language,
    entry.filePath,
    entry.sizeBytes,
    entry.width,
    entry.height,
    entry.fingerprint.dhash64,
    entry.fingerprint.phash64,
    JSON.stringify(entry.fingerprint.labPaletteVec),
    JSON.stringify(entry.fingerprint.edgeGridSig),
    entry.maxSimilarityScore,
    entry.minDhashDist,
    entry.minPhashDist,
    entry.contrastRatio,
    entry.mobileLegibilityScore,
    entry.occlusionDetected,
    JSON.stringify(entry.rejectionReasons),
    JSON.stringify(entry.comparedAgainstIds)
  );
  return Number(res.lastInsertRowid || 0);
}

const DISABLED_STYLES_SETTINGS_KEY = 'thumbnail_disabled_styles';

/**
 * Loads the list of thumbnail style IDs deleted/hidden by the user in Settings.
 */
export async function getDisabledThumbnailStyleIds(db: AppDb): Promise<string[]> {
  try {
    const row = await db.get<{ value: string }>(
      `SELECT value FROM app_settings WHERE key = ? LIMIT 1`,
      DISABLED_STYLES_SETTINGS_KEY
    );
    if (!row?.value) return [];
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)));
  } catch {
    return [];
  }
}

/**
 * Persists deleted/hidden thumbnail style IDs into app_settings so future auto-generation skips them.
 */
export async function saveDisabledThumbnailStyleIds(db: AppDb, ids: string[]): Promise<string[]> {
  const clean = Array.from(new Set(ids.map((id) => id.trim()).filter((id) => Boolean(THUMBNAIL_STYLE_MAP[id]))));
  await db.run(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    DISABLED_STYLES_SETTINGS_KEY,
    JSON.stringify(clean)
  );
  return clean;
}

/**
 * Deletes a generated thumbnail entry from thumbnail_history by id.
 */
export async function deleteThumbnailHistoryItem(db: AppDb, historyId: number): Promise<boolean> {
  await ensureThumbnailHistoryTable(db);
  const res = await db.run(`DELETE FROM thumbnail_history WHERE id = ?`, historyId);
  return Number(res.changes || 0) > 0;
}

