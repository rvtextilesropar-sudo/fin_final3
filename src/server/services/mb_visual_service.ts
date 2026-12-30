import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { config } from '../config';
import type { AppDb } from '../db/app_db';
import { truncateWordSafe } from '../../shared/motionProfiles';
import {
  MB_BRAND_DEFAULTS,
  MB_CROP_PRESETS,
  MB_EPIC_LABELS,
  MB_EPIC_LABELS_HI,
  MB_MOOD_THEMES,
  MB_PILLAR_LABELS,
  MB_PILLAR_LABELS_HI,
  MB_ROLE_LABELS_HI,
  formatCompactSourceLabel,
  formatSourceBadgeHi,
  normalizeCharacterId,
  type MBCropPreset,
  type MBDataGraphicOverlay,
  type MBEpic,
  type MBHudVariant,
  type MBLowerThirdOverlay,
  type MBMoodThemeId,
  type MBPillar,
  type MBSceneBeat,
  type MBSceneOverlays,
  type MBShotType,
  type MBSourceType,
  type MBVisualAssetRecord,
} from '../../shared/mbRahasyaTypes';
import type {
  DocCaptionStyle,
  DocFrameMode,
  DocRenderTemplate,
  DocTextureMode,
  DocThumbnailVariant,
} from '../../shared/docRenderTemplates';
import {
  DEFAULT_SIGNATURE_BRAND_THEME,
  type SignatureBrandThemeConfig,
} from '../../shared/brandThemeConfig';
import {
  classifyFinancialSentiment,
  lookupCurrencyPolarity,
  truncateOnWordBoundary,
  type FinancialValueSentiment,
  type MotionIconKind,
  type ScriptNumberPopEvent,
  type SplitComparisonCardSpec,
} from '../../shared/scriptMotionGraphics';

export interface BuiltinAssetSpec {
  assetKey: string;
  filePrefix: string;
  title: string;
  epic: MBEpic;
  characters: string[];
  moodTags: MBMoodThemeId[];
  shotType: MBShotType;
}

export const BUILTIN_ASSET_SPECS: BuiltinAssetSpec[] = [
  {
    assetKey: 'fin_builtin_wallstreet_hall',
    filePrefix: 'fin_wallstreet_hall_',
    title: 'Wall Street — Neoclassical Exchange Hall',
    epic: 'empires',
    characters: ['wall_street', 'central_bank'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_market_crash',
    filePrefix: 'fin_market_crash_',
    title: 'Crisis Floor — Volatility & Falling Ticker',
    epic: 'crises',
    characters: ['market_crash', 'wall_street'],
    moodTags: ['crisis_crimson', 'wallstreet_obsidian'],
    shotType: 'dramatic_closeup',
  },
  {
    assetKey: 'fin_builtin_gold_vault',
    filePrefix: 'fin_gold_vault_',
    title: 'Sovereign Vault — Stacked Gold Bullion',
    epic: 'empires',
    characters: ['central_bank', 'archive_history'],
    moodTags: ['bullion_amber', 'reserve_emerald'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_builtin_mumbai_skyline',
    filePrefix: 'fin_mumbai_skyline_',
    title: 'Dalal Street — Mumbai Financial Skyline',
    epic: 'india',
    characters: ['indian_market', 'corporate_war'],
    moodTags: ['dalal_indigo', 'reserve_emerald'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_exec_boardroom',
    filePrefix: 'fin_exec_boardroom_',
    title: 'Executive Boardroom — Corporate Power',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber'],
    shotType: 'duo_confrontation',
  },
  {
    assetKey: 'fin_builtin_currency_archive',
    filePrefix: 'fin_currency_archive_',
    title: 'Archival Ledger — Currency & History Desk',
    epic: 'crises',
    characters: ['archive_history', 'central_bank'],
    moodTags: ['archive_slate', 'bullion_amber'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_builtin_global_logistics',
    filePrefix: 'fin_global_logistics_',
    title: 'Global Supply Chain — Twilight Container Port',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber', 'archive_slate'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_modern_tower',
    filePrefix: 'fin_modern_tower_',
    title: 'Corporate Atrium — European Financial District',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street', 'central_bank'],
    moodTags: ['wallstreet_obsidian', 'reserve_emerald', 'archive_slate'],
    shotType: 'establishing_wide',
  },
  // Story 1 bespoke 16:9 visuals — 1992 Bank Receipt Scam (Dalal Street)
  {
    assetKey: 'fin_brs_1992_dalal_dusk',
    filePrefix: 'brs_1992_dalal_dusk_',
    title: 'Dalal Street 1992 — Monsoon Dusk',
    epic: 'crises',
    characters: ['indian_market', 'archive_history'],
    moodTags: ['dalal_indigo', 'archive_slate'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_brs_1992_bank_ledgers',
    filePrefix: 'brs_1992_bank_ledgers_',
    title: 'Bank Receipt Ledgers — Back Office Desk',
    epic: 'crises',
    characters: ['central_bank', 'archive_history'],
    moodTags: ['bullion_amber', 'archive_slate'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_brs_1992_trading_floor',
    filePrefix: 'brs_1992_trading_floor_',
    title: 'Open Outcry Hall — 1992 Trading Surge',
    epic: 'crises',
    characters: ['indian_market', 'wall_street'],
    moodTags: ['bullion_amber', 'dalal_indigo'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_brs_1992_cheque_noir',
    filePrefix: 'brs_1992_cheque_noir_',
    title: 'Banker Receipt Folder & Rotary Phone',
    epic: 'crises',
    characters: ['central_bank', 'archive_history'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_brs_1992_empty_hall',
    filePrefix: 'brs_1992_empty_hall_',
    title: 'Silent Trading Floor — Post-Crash Night',
    epic: 'crises',
    characters: ['indian_market', 'archive_history'],
    moodTags: ['archive_slate', 'wallstreet_obsidian'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_brs_1992_mumbai_sunrise',
    filePrefix: 'brs_1992_mumbai_sunrise_',
    title: 'Modern Mumbai Financial Bay — Sunrise Reform',
    epic: 'india',
    characters: ['indian_market', 'central_bank'],
    moodTags: ['dalal_indigo', 'reserve_emerald'],
    shotType: 'establishing_wide',
  },
  // Story 2 bespoke 16:9 visuals — Nokia Rise & Fall (2007–2013)
  {
    assetKey: 'fin_nokia_hook_contrast',
    filePrefix: 'nokia_hook_contrast_',
    title: 'Keypad Era vs Glass Smartphone Shift',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_nokia_nordic_hq',
    filePrefix: 'nokia_nordic_hq_',
    title: 'Nordic Glass Headquarters — Winter Fjord',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['archive_slate', 'dalal_indigo'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_nokia_boardroom_tension',
    filePrefix: 'nokia_boardroom_tension_',
    title: 'Executive Boardroom — Strategy Deadlock',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['wallstreet_obsidian', 'archive_slate'],
    shotType: 'duo_confrontation',
  },
  {
    assetKey: 'fin_nokia_glass_shift',
    filePrefix: 'nokia_glass_shift_',
    title: 'Touchscreen Disruption — End of Hardware Era',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_nokia_empty_office',
    filePrefix: 'nokia_empty_office_',
    title: 'Vacant Tech Floor — After the Acquisition',
    epic: 'empires',
    characters: ['corporate_war', 'archive_history'],
    moodTags: ['archive_slate', 'wallstreet_obsidian'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_nokia_telecom_horizon',
    filePrefix: 'nokia_telecom_horizon_',
    title: 'Global Telecom Tower — Network Reinvention',
    epic: 'empires',
    characters: ['corporate_war', 'central_bank'],
    moodTags: ['reserve_emerald', 'dalal_indigo'],
    shotType: 'establishing_wide',
  },
  // Evergreen Indian small-business, retail, logistics & manufacturing documentary bank
  {
    assetKey: 'fin_builtin_retail_shop_evening',
    filePrefix: 'fin_retail_shop_evening_',
    title: 'Independent Retail Boutique — Evening Closing',
    epic: 'india',
    characters: ['indian_market', 'corporate_war'],
    moodTags: ['reserve_emerald', 'bullion_amber'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_home_business_desk',
    filePrefix: 'fin_home_business_desk_',
    title: 'Home Business Packing Desk — Night Ledger',
    epic: 'india',
    characters: ['indian_market', 'archive_history'],
    moodTags: ['reserve_emerald', 'bullion_amber'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_builtin_warehouse_inventory',
    filePrefix: 'fin_warehouse_inventory_',
    title: 'Distribution Warehouse — Inventory Pallets',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['archive_slate', 'bullion_amber'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_delivery_night_road',
    filePrefix: 'fin_delivery_night_road_',
    title: 'Urban Logistics Delivery — Dusk Highway',
    epic: 'india',
    characters: ['indian_market', 'corporate_war'],
    moodTags: ['dalal_indigo', 'reserve_emerald'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_rupee_cash_desk',
    filePrefix: 'fin_rupee_cash_desk_',
    title: 'Financial Desk — Brass Scale & Ledger Tools',
    epic: 'empires',
    characters: ['central_bank', 'archive_history'],
    moodTags: ['bullion_amber', 'wallstreet_obsidian'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_builtin_factory_production_line',
    filePrefix: 'fin_factory_production_line_',
    title: 'Manufacturing Floor — Industrial Line',
    epic: 'empires',
    characters: ['corporate_war', 'indian_market'],
    moodTags: ['reserve_emerald', 'archive_slate'],
    shotType: 'establishing_wide',
  },
];

function getImagesDir(): string {
  return path.resolve(process.cwd(), 'src/assets/images');
}

function findBuiltinFileByPrefix(prefix: string): string | null {
  const dir = getImagesDir();
  if (!fs.existsSync(dir)) return null;
  const match = fs.readdirSync(dir).find((name) => name.startsWith(prefix) && /\.(jpe?g|png|webp)$/i.test(name));
  return match ? path.join(dir, match) : null;
}

export async function seedMbBuiltinVisualAssets(db: AppDb): Promise<{ registered: number; updated: number }> {
  let registered = 0;
  let updated = 0;
  for (const spec of BUILTIN_ASSET_SPECS) {
    const absPath = findBuiltinFileByPrefix(spec.filePrefix);
    if (!absPath) continue;
    const relPath = path.relative(process.cwd(), absPath).replace(/\\/g, '/');

    let width = 1080;
    let height = 1920;
    try {
      const meta = await sharp(absPath).metadata();
      width = meta.width || 1080;
      height = meta.height || 1920;
    } catch {
      // ignore metadata read fallback
    }

    const existing = await db.get<{ id: number }>(
      `SELECT id FROM mb_visual_assets WHERE asset_key = ? LIMIT 1`,
      spec.assetKey
    );
    if (existing) {
      await db.run(
        `UPDATE mb_visual_assets
         SET title = ?, epic = ?, characters_json = ?::jsonb, mood_tags_json = ?::jsonb,
             shot_type = ?, file_path = ?, width = ?, height = ?
         WHERE id = ? AND source = 'builtin'`,
        spec.title,
        spec.epic,
        JSON.stringify(spec.characters),
        JSON.stringify(spec.moodTags),
        spec.shotType,
        relPath,
        width,
        height,
        existing.id
      );
      updated += 1;
      continue;
    }

    await db.run(
      `INSERT INTO mb_visual_assets (
         asset_key, title, epic, characters_json, mood_tags_json, shot_type,
         file_path, mime_type, source, width, height
       ) VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, 'image/jpeg', 'builtin', ?, ?)
       ON CONFLICT (asset_key) DO NOTHING`,
      spec.assetKey,
      spec.title,
      spec.epic,
      JSON.stringify(spec.characters),
      JSON.stringify(spec.moodTags),
      spec.shotType,
      relPath,
      width,
      height
    );
    registered += 1;
  }
  return { registered, updated };
}

function parseJsonStringArray(val: unknown): string[] {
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

let ensureRelationsPromise: Promise<void> | null = null;

export async function ensureMbVisualAssetRelations(db: AppDb): Promise<void> {
  if (ensureRelationsPromise) return ensureRelationsPromise;
  ensureRelationsPromise = (async () => {
    await db.run(`ALTER TABLE mb_visual_assets ADD COLUMN IF NOT EXISTS script_id BIGINT`);
    await db.run(`ALTER TABLE mb_visual_assets ADD COLUMN IF NOT EXISTS story_id BIGINT`);
    await db.run(`ALTER TABLE mb_visual_assets ADD COLUMN IF NOT EXISTS scene_index INTEGER`);
    await db.run(`ALTER TABLE mb_visual_assets ADD COLUMN IF NOT EXISTS image_slot TEXT`);
    await db.run(`ALTER TABLE mb_visual_assets ADD COLUMN IF NOT EXISTS prompt_text TEXT`);
    await db.run(
      `CREATE INDEX IF NOT EXISTS idx_mb_visual_assets_script_scene ON mb_visual_assets (script_id, scene_index, image_slot)`
    );
  })().catch((err) => {
    ensureRelationsPromise = null;
    throw err;
  });
  return ensureRelationsPromise;
}

function rowToAssetRecord(row: Record<string, unknown>): MBVisualAssetRecord {
  const id = Number(row.id);
  const slotRaw = row.image_slot ? String(row.image_slot).toUpperCase() : '';
  return {
    id,
    assetKey: String(row.asset_key || ''),
    title: String(row.title || ''),
    epic: (['empires', 'crises', 'india'].includes(String(row.epic))
      ? String(row.epic)
      : 'empires') as MBEpic,
    characters: parseJsonStringArray(row.characters_json),
    moodTags: parseJsonStringArray(row.mood_tags_json),
    shotType: (row.shot_type || 'hero_portrait') as MBShotType,
    source: row.source === 'uploaded' ? 'uploaded' : 'builtin',
    mimeType: String(row.mime_type || 'image/jpeg'),
    width: Number(row.width || 1080),
    height: Number(row.height || 1920),
    imageUrl: `/api/v1/mb/assets/${id}/image`,
    scriptId: row.script_id != null ? Number(row.script_id) : null,
    storyId: row.story_id != null ? Number(row.story_id) : null,
    sceneIndex: row.scene_index != null ? Number(row.scene_index) : null,
    imageSlot: slotRaw || null,
    promptText: row.prompt_text != null ? String(row.prompt_text) : null,
    createdAt: String(row.created_at || ''),
  };
}

export async function listMbVisualAssets(db: AppDb, characterFilter?: string): Promise<MBVisualAssetRecord[]> {
  await ensureMbVisualAssetRelations(db);
  const rows = await db.all<Record<string, unknown>>(
    `SELECT * FROM mb_visual_assets ORDER BY source DESC, id ASC`
  );
  const all = rows.map(rowToAssetRecord);
  if (!characterFilter || characterFilter === 'all') return all;
  const norm = normalizeCharacterId(characterFilter) || characterFilter.trim().toLowerCase();
  return all.filter((a) => a.characters.map((c) => c.toLowerCase()).includes(norm));
}

export async function resolveMbAssetDiskPath(
  db: AppDb,
  assetIdOrKey: number | string
): Promise<{ filePath: string; mimeType: string; record: MBVisualAssetRecord } | null> {
  const row =
    typeof assetIdOrKey === 'number'
      ? await db.get<Record<string, unknown>>(`SELECT * FROM mb_visual_assets WHERE id = ? LIMIT 1`, assetIdOrKey)
      : await db.get<Record<string, unknown>>(`SELECT * FROM mb_visual_assets WHERE asset_key = ? LIMIT 1`, assetIdOrKey);

  if (!row) return null;
  const stored = String(row.file_path || '');
  if (!stored) return null;

  const isUploaded = row.source === 'uploaded';
  const baseDir = isUploaded ? path.resolve(config.mbAssetsDir) : path.resolve(process.cwd(), 'src/assets/images');
  const candidate = path.isAbsolute(stored) ? path.resolve(stored) : path.resolve(process.cwd(), stored);

  if (!candidate.startsWith(baseDir + path.sep) && candidate !== baseDir) {
    return null;
  }
  if (!fs.existsSync(candidate)) return null;

  return {
    filePath: candidate,
    mimeType: String(row.mime_type || 'image/jpeg'),
    record: rowToAssetRecord(row),
  };
}

export async function saveUploadedMbVisualAsset(
  db: AppDb,
  params: {
    title: string;
    epic: MBEpic;
    characters: string[];
    moodTags: MBMoodThemeId[];
    shotType: MBShotType;
    dataUrl: string;
  }
): Promise<MBVisualAssetRecord> {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(params.dataUrl.trim());
  if (!match) {
    throw new Error('Only JPEG, PNG, or WebP images are supported.');
  }
  const rawMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = rawMime === 'image/png' ? 'png' : rawMime === 'image/webp' ? 'webp' : 'jpg';
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

  if (buf.length < 1024) {
    throw new Error('Image file is too small or corrupted.');
  }
  if (buf.length > 8 * 1024 * 1024) {
    throw new Error('Image size must be 8 MB or smaller.');
  }

  fs.mkdirSync(config.mbAssetsDir, { recursive: true });
  const assetKey = `mb_upload_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const outAbs = path.join(config.mbAssetsDir, `${assetKey}.${ext}`);

  // Re-encode safely via sharp to strip metadata & ensure valid raster image
  const img = sharp(buf).rotate();
  const meta = await img.metadata();
  const width = Math.min(2160, meta.width || 1080);
  const height = Math.min(3840, meta.height || 1920);
  if (ext === 'png') {
    await img.resize({ width: 1620, withoutEnlargement: true }).png({ quality: 90 }).toFile(outAbs);
  } else if (ext === 'webp') {
    await img.resize({ width: 1620, withoutEnlargement: true }).webp({ quality: 90 }).toFile(outAbs);
  } else {
    await img.resize({ width: 1620, withoutEnlargement: true }).jpeg({ quality: 90, mozjpeg: true }).toFile(outAbs);
  }

  const normalizedChars = Array.from(
    new Set(
      params.characters
        .map((c) => normalizeCharacterId(c) || c.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const relPath = path.relative(process.cwd(), outAbs).replace(/\\/g, '/');

  const inserted = await db.get<{ id: number }>(
    `INSERT INTO mb_visual_assets (
       asset_key, title, epic, characters_json, mood_tags_json, shot_type,
       file_path, mime_type, source, width, height
     ) VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, ?, 'uploaded', ?, ?)
     RETURNING id`,
    assetKey,
    params.title.trim(),
    params.epic,
    JSON.stringify(normalizedChars),
    JSON.stringify(params.moodTags.length > 0 ? params.moodTags : ['wallstreet_obsidian']),
    params.shotType,
    relPath,
    rawMime,
    width,
    height
  );

  const row = await db.get<Record<string, unknown>>(
    `SELECT * FROM mb_visual_assets WHERE id = ? LIMIT 1`,
    inserted!.id
  );
  return rowToAssetRecord(row!);
}

export async function deleteUploadedMbVisualAsset(db: AppDb, id: number): Promise<boolean> {
  const row = await db.get<{ source: string; file_path: string }>(
    `SELECT source, file_path FROM mb_visual_assets WHERE id = ? LIMIT 1`,
    id
  );
  if (!row) return false;
  if (row.source !== 'uploaded') {
    throw new Error('Built-in paintings cannot be deleted.');
  }
  const baseDir = path.resolve(config.mbAssetsDir);
  const candidate = path.isAbsolute(row.file_path)
    ? path.resolve(row.file_path)
    : path.resolve(process.cwd(), row.file_path);
  if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
    fs.unlinkSync(candidate);
  }
  await db.run(`DELETE FROM mb_visual_assets WHERE id = ?`, id);
  return true;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const ORPHAN_HINDI_TAIL_WORDS = new Set([
  'लिए', 'का', 'की', 'के', 'को', 'में', 'से', 'पर', 'ने', 'था', 'थी', 'थे', 'है', 'हैं', 'हूँ', 'हो', 'भी', 'ही', 'तो', 'या', 'और',
]);

function wrapCaptionLines(text: string, maxCharsPerLine = 19): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 2) return [words.join(' ')].filter(Boolean);

  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + ' ' + w).length <= maxCharsPerLine) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);

  // Rebalance so short postpositions/auxiliaries ("लिए", "है", "के", "को") are NEVER orphaned alone on the final line
  if (lines.length >= 2) {
    const lastLine = lines[lines.length - 1];
    const lastWords = lastLine.split(/\s+/).filter(Boolean);
    const prevWords = lines[lines.length - 2].split(/\s+/).filter(Boolean);
    const lastClean = lastWords[0]?.replace(/[^\p{L}\p{M}\p{N}]/gu, '') || '';
    if (
      lastWords.length === 1 &&
      prevWords.length >= 3 &&
      (lastClean.length <= 5 || ORPHAN_HINDI_TAIL_WORDS.has(lastClean))
    ) {
      const moved = prevWords.pop()!;
      lines[lines.length - 2] = prevWords.join(' ');
      lines[lines.length - 1] = `${moved} ${lastLine}`;
    } else if (lastWords.length === 1 && prevWords.length === 2 && lastClean.length <= 4) {
      const moved = prevWords.pop()!;
      lines[lines.length - 2] = prevWords.join(' ');
      lines[lines.length - 1] = `${moved} ${lastLine}`;
    }
  }

  return lines.slice(0, 4);
}

/**
 * Builds SVG <tspan> runs with explicit &#160; word separators so librsvg NEVER collapses
 * spaces between words (fixing "KrishnaneArjunko" / "AajPEHLEtumutro").
 */
function buildSpacedCaptionTspans(
  line: string,
  highlightSet: Set<string>,
  highlightColor: string,
  baseColor = '#FFFBF2',
  brandTheme: SignatureBrandThemeConfig = DEFAULT_SIGNATURE_BRAND_THEME,
  polarityCtx?: {
    currencyPolarityMap?: Record<string, FinancialValueSentiment> | Map<string, FinancialValueSentiment>;
    fullContextText?: string;
  }
): string {
  const words = line.trim().split(/\s+/).filter(Boolean);
  return words
    .map((word, idx) => {
      const clean = word.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase();
      const hasMoneyOrPct = /[₹$€£%]|^\d[\d,]*$/.test(word);
      const isHighlight = Boolean((clean && highlightSet.has(clean)) || hasMoneyOrPct);
      let fill = isHighlight ? highlightColor : baseColor;
      if (hasMoneyOrPct) {
        const mapped = lookupCurrencyPolarity(word, polarityCtx?.currencyPolarityMap);
        const sent =
          mapped ??
          classifyFinancialSentiment(polarityCtx?.fullContextText || line, word);
        fill =
          sent === 'profit'
            ? brandTheme.profitColor
            : sent === 'loss'
              ? brandTheme.lossColor
              : brandTheme.primaryAccent;
      }
      const weight = isHighlight ? '800' : '700';
      const sep = idx < words.length - 1 ? `<tspan fill="${baseColor}">&#160;</tspan>` : '';
      return `<tspan fill="${fill}" font-weight="${weight}">${escapeXml(word)}</tspan>${sep}`;
    })
    .join('');
}

/**
 * Estimates true rendered horizontal pixel width for mixed Devanagari / Latin text in librsvg.
 * Strips zero-width combining matras/vowel marks (U+0900..0903, U+093A..094F, U+0951..0957, U+0962..0963)
 * and accounts for halant conjunct compression so badges & caption pills hug text symmetrically.
 */
function estimateVisualTextWidth(text: string, fontSize: number, isHindi = true): number {
  if (!text) return 0;
  let units = 0;
  let prevWasHalant = false;
  for (const ch of text) {
    const cp = ch.codePointAt(0) || 0;
    // Zero-width Devanagari combining vowel signs, nukta, chandrabindu, anusvara
    if (
      (cp >= 0x0900 && cp <= 0x0903) ||
      (cp >= 0x093a && cp <= 0x093c) ||
      (cp >= 0x0941 && cp <= 0x094c) ||
      (cp >= 0x0951 && cp <= 0x0957) ||
      (cp >= 0x0962 && cp <= 0x0963)
    ) {
      units += cp === 0x093e ? 0.24 : 0.03; // aa-matra (ा) has modest advance width
      prevWasHalant = false;
      continue;
    }
    if (cp === 0x094d) {
      // Virama/halant forms half-conjunct
      prevWasHalant = true;
      continue;
    }
    if (cp === 0x093f || cp === 0x0940) {
      // short-i / long-ii matra
      units += 0.22;
      prevWasHalant = false;
      continue;
    }
    if (ch === ' ' || ch === '\u00A0') {
      units += 0.27;
    } else if (cp >= 0x0900 && cp <= 0x097f) {
      units += prevWasHalant ? 0.50 : 0.63;
    } else if (ch === '•' || ch === '|' || ch === '/' || ch === ':') {
      units += 0.34;
    } else if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '1' || ch === '.' || ch === ',') {
      units += 0.30;
    } else if (ch === 'W' || ch === 'M' || ch === 'w' || ch === 'm') {
      units += 0.90;
    } else if (cp >= 0x41 && cp <= 0x5a) {
      units += isHindi ? 0.64 : 0.75;
    } else {
      units += 0.56;
    }
    prevWasHalant = false;
  }
  return Math.round(units * fontSize);
}

function estimateWordmarkBoxWidth(wordmark: string, fontSize: number, isHindi = true): number {
  const textW = estimateVisualTextWidth(wordmark, fontSize, isHindi);
  const trackingW = isHindi ? 0 : Math.round(Math.max(0, wordmark.length - 1) * 0.85);
  return Math.max(Math.round(fontSize * 4.2), textW + trackingW + Math.round(fontSize * 2.15));
}

/**
 * Renders the crisp, filmic color-graded HERO painting plane (Layer 1 for 2.5D Ken Burns).
 */
export interface MbFramedWindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
  isPolaroid: boolean;
}

export function getMbFramedPhotoWindow(
  frameMode: DocFrameMode,
  width: number,
  height: number
): MbFramedWindowRect | null {
  const isLandscape = width > height;
  if (frameMode === 'split_frame_left' || frameMode === 'split_frame_right') {
    const w = Math.round(width * (isLandscape ? 0.56 : 0.84)) & ~1;
    const h = Math.round(height * (isLandscape ? 0.585 : 0.52)) & ~1;
    const y = Math.round(height * (isLandscape ? 0.180 : 0.18));
    const x = isLandscape
      ? frameMode === 'split_frame_left'
        ? Math.round(width * 0.044)
        : width - w - Math.round(width * 0.044)
      : Math.round((width - w) / 2);
    return { x, y, w, h, isPolaroid: false };
  }
  if (frameMode === 'polaroid_archive') {
    const frameW = Math.round(width * (isLandscape ? 0.58 : 0.86));
    const frameH = Math.round(height * (isLandscape ? 0.592 : 0.60));
    const frameX = Math.round((width - frameW) / 2);
    const frameY = Math.round(height * (isLandscape ? 0.172 : 0.15));
    const padSide = Math.round(Math.min(width, height) * 0.020);
    const padBot = Math.round(Math.min(width, height) * 0.044);
    const w = (frameW - padSide * 2) & ~1;
    const h = (frameH - padSide - padBot) & ~1;
    return {
      x: frameX + padSide,
      y: frameY + padSide,
      w,
      h,
      isPolaroid: true,
    };
  }
  return null;
}

export async function renderMbArtBackdropPng(params: {
  assetPath: string;
  cropPreset?: MBCropPreset;
  moodTheme?: MBMoodThemeId;
  width?: number;
  height?: number;
  oversample?: number; // e.g., 1.20 for ultra-smooth eased 2.5D zoompan
  vignetteOpacity?: number; // 0.45..0.85 episode-varied vignette density
  contrastSlope?: number; // 1.04..1.14 episode-varied film contrast
  template?: DocRenderTemplate;
  includeLetterboxBars?: boolean; // Set false during video motion so locked bars are composited post-Ken-Burns
  photoOnly?: boolean; // When true, renders only the graded photo filling width x height for locked-window Ken Burns
}): Promise<Buffer> {
  const width = params.width || 1080;
  const height = params.height || 1920;
  const targetW = Math.round(width * (params.oversample || 1));
  const targetH = Math.round(height * (params.oversample || 1));
  const isLandscape = targetW > targetH;

  const baseTheme = MB_MOOD_THEMES[params.moodTheme || 'wallstreet_obsidian'] || MB_MOOD_THEMES.wallstreet_obsidian;
  const grade = params.template?.colorGrade;
  const frameMode = params.template?.frameMode || 'full_bleed';
  const cropSpec = MB_CROP_PRESETS[(params.cropPreset || 'full') as MBCropPreset] || MB_CROP_PRESETS.full;

  const vigOpacity = Math.max(0.36, Math.min(0.88, grade?.vignetteOpacity ?? params.vignetteOpacity ?? 0.72));
  const slope = Math.max(1.02, Math.min(1.30, grade?.contrastSlope ?? params.contrastSlope ?? 1.09));
  const offset = Math.max(-28, Math.min(8, grade?.brightnessOffset ?? -9));
  const saturation = Math.max(0.05, Math.min(1.35, grade?.saturation ?? 1.14));
  const brightness = Math.max(0.82, Math.min(1.12, grade?.brightness ?? 0.98));
  const tintRgb = grade?.tintRgb ?? baseTheme.tintRgb;
  const tintOpacity = Math.max(0, Math.min(0.42, grade?.tintOpacity ?? 0.22));
  const vignetteColor = grade?.vignetteColor ?? baseTheme.vignetteColor;
  const accentColor = grade?.accentColor ?? baseTheme.accentColor;
  const highlightColor = grade?.highlightColor ?? baseTheme.highlightColor;

  // Allow distinct cinematic close-ups and detail framing while staying crisp
  const scale = Math.max(1.0, Math.min(1.38, cropSpec.zoom));
  const scaledW = Math.round(targetW * scale);
  const scaledH = Math.round(targetH * scale);
  const maxLeft = Math.max(0, scaledW - targetW);
  const maxTop = Math.max(0, scaledH - targetH);
  const extractLeft = Math.max(0, Math.min(maxLeft, Math.round(maxLeft * cropSpec.gravityX)));
  const extractTop = Math.max(0, Math.min(maxTop, Math.round(maxTop * cropSpec.gravityY)));

  const buildGradedPipeline = (bufOrPath: string, w: number, h: number, cropW?: number, cropH?: number, left = 0, top = 0) => {
    let p = sharp(bufOrPath).resize(w, h, {
      fit: 'cover',
      position: 'center',
      kernel: 'lanczos3',
    });
    if (cropW && cropH) {
      p = p.extract({ left, top, width: cropW, height: cropH });
    }
    if (grade?.grayscale) {
      p = p.grayscale();
    }
    return p
      .linear(slope, offset)
      .modulate({ saturation: grade?.grayscale ? 1.0 : saturation, brightness })
      .sharpen({ sigma: 0.95, m1: 0.7, m2: 1.8 });
  };

  let baseCanvas: Buffer;
  let frameOverlaySvg = '';

  if (params.photoOnly) {
    return buildGradedPipeline(params.assetPath, scaledW, scaledH, targetW, targetH, extractLeft, extractTop)
      .png({ compressionLevel: 5 })
      .toBuffer();
  }

  if (frameMode === 'split_frame_left' || frameMode === 'split_frame_right') {
    const bgBlurred = await sharp(params.assetPath)
      .resize(targetW, targetH, { fit: 'cover', position: 'center', kernel: 'lanczos3' })
      .blur(Math.max(14, Math.round(targetH * 0.022)))
      .modulate({ saturation: grade?.grayscale ? 0.1 : Math.min(0.75, saturation * 0.72), brightness: 0.42 })
      .toBuffer();

    const panelW = Math.round(targetW * (isLandscape ? 0.56 : 0.84));
    const panelH = Math.round(targetH * (isLandscape ? 0.585 : 0.52));
    const panelY = Math.round(targetH * (isLandscape ? 0.180 : 0.18));
    const panelX = isLandscape
      ? frameMode === 'split_frame_left'
        ? Math.round(targetW * 0.044)
        : targetW - panelW - Math.round(targetW * 0.044)
      : Math.round((targetW - panelW) / 2);

    const pScaledW = Math.round(panelW * Math.min(1.22, scale));
    const pScaledH = Math.round(panelH * Math.min(1.22, scale));
    const pLeft = Math.max(0, Math.min(pScaledW - panelW, Math.round((pScaledW - panelW) * cropSpec.gravityX)));
    const pTop = Math.max(0, Math.min(pScaledH - panelH, Math.round((pScaledH - panelH) * cropSpec.gravityY)));
    const heroPanel = await buildGradedPipeline(params.assetPath, pScaledW, pScaledH, panelW, panelH, pLeft, pTop).toBuffer();

    const bdr = Math.max(2, Math.round(targetH * 0.0028));
    const shadowOff = Math.max(6, Math.round(targetH * 0.012));
    const matteSvg = Buffer.from(`
      <svg width="${targetW}" height="${targetH}" viewBox="0 0 ${targetW} ${targetH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${targetW}" height="${targetH}" fill="rgba(${tintRgb.r},${tintRgb.g},${tintRgb.b},0.34)" />
        <rect x="${panelX + shadowOff}" y="${panelY + shadowOff}" width="${panelW}" height="${panelH}" fill="rgba(0,0,0,0.58)" />
      </svg>
    `);
    frameOverlaySvg = `
      <rect x="${panelX - bdr}" y="${panelY - bdr}" width="${panelW + bdr * 2}" height="${panelH + bdr * 2}"
            fill="none" stroke="${highlightColor}" stroke-opacity="0.72" stroke-width="${bdr}" />
      <rect x="${panelX - bdr * 4}" y="${panelY + Math.round(panelH * 0.08)}" width="${bdr * 2}" height="${Math.round(panelH * 0.24)}"
            fill="${accentColor}" />
    `;
    baseCanvas = await sharp(bgBlurred)
      .composite([
        { input: matteSvg, top: 0, left: 0 },
        { input: heroPanel, top: panelY, left: panelX },
      ])
      .png({ compressionLevel: 5 })
      .toBuffer();
  } else if (frameMode === 'polaroid_archive') {
    const bgBlurred = await sharp(params.assetPath)
      .resize(targetW, targetH, { fit: 'cover', position: 'center', kernel: 'lanczos3' })
      .blur(Math.max(16, Math.round(targetH * 0.025)))
      .modulate({ saturation: 0.22, brightness: 0.30 })
      .toBuffer();

    const frameW = Math.round(targetW * (isLandscape ? 0.58 : 0.86));
    const frameH = Math.round(targetH * (isLandscape ? 0.592 : 0.60));
    const frameX = Math.round((targetW - frameW) / 2);
    const frameY = Math.round(targetH * (isLandscape ? 0.172 : 0.15));
    const padSide = Math.round(Math.min(targetW, targetH) * 0.020);
    const padBot = Math.round(Math.min(targetW, targetH) * 0.044);
    const imgW = frameW - padSide * 2;
    const imgH = frameH - padSide - padBot;
    const imgX = frameX + padSide;
    const imgY = frameY + padSide;

    const pScaledW = Math.round(imgW * Math.min(1.22, scale));
    const pScaledH = Math.round(imgH * Math.min(1.22, scale));
    const pLeft = Math.max(0, Math.min(pScaledW - imgW, Math.round((pScaledW - imgW) * cropSpec.gravityX)));
    const pTop = Math.max(0, Math.min(pScaledH - imgH, Math.round((pScaledH - imgH) * cropSpec.gravityY)));
    const photoBuf = await buildGradedPipeline(params.assetPath, pScaledW, pScaledH, imgW, imgH, pLeft, pTop).toBuffer();

    const shadowOff = Math.max(8, Math.round(targetH * 0.014));
    const cardSvg = Buffer.from(`
      <svg width="${targetW}" height="${targetH}" viewBox="0 0 ${targetW} ${targetH}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${targetW}" height="${targetH}" fill="rgba(10,8,6,0.52)" />
        <rect x="${frameX + shadowOff}" y="${frameY + shadowOff}" width="${frameW}" height="${frameH}" rx="4" fill="rgba(0,0,0,0.62)" />
        <rect x="${frameX}" y="${frameY}" width="${frameW}" height="${frameH}" rx="3" fill="#EAE4D8" />
        <rect x="${imgX - 2}" y="${imgY - 2}" width="${imgW + 4}" height="${imgH + 4}" fill="none" stroke="rgba(25,20,14,0.35)" stroke-width="2" />
      </svg>
    `);
    baseCanvas = await sharp(bgBlurred)
      .composite([
        { input: cardSvg, top: 0, left: 0 },
        { input: photoBuf, top: imgY, left: imgX },
      ])
      .png({ compressionLevel: 5 })
      .toBuffer();
  } else {
    baseCanvas = await buildGradedPipeline(params.assetPath, scaledW, scaledH, targetW, targetH, extractLeft, extractTop)
      .png({ compressionLevel: 5 })
      .toBuffer();
  }

  const barH =
    frameMode === 'letterbox_239' && params.includeLetterboxBars !== false
      ? Math.round(targetH * (isLandscape ? 0.105 : 0.07))
      : 0;

  const gradeSvg = Buffer.from(`
    <svg width="${targetW}" height="${targetH}" viewBox="0 0 ${targetW} ${targetH}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="cineVig" cx="50%" cy="42%" r="74%">
          <stop offset="48%" stop-color="rgba(0,0,0,0)" />
          <stop offset="82%" stop-color="rgba(${tintRgb.r},${tintRgb.g},${tintRgb.b},${tintOpacity.toFixed(2)})" />
          <stop offset="100%" stop-color="${vignetteColor}" stop-opacity="${vigOpacity.toFixed(2)}" />
        </radialGradient>
        <linearGradient id="moodGlow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(${tintRgb.r},${tintRgb.g},${tintRgb.b},${(tintOpacity * 0.65).toFixed(2)})" />
          <stop offset="46%" stop-color="rgba(0,0,0,0)" />
          <stop offset="100%" stop-color="rgba(${Math.round(tintRgb.r * 0.35)},${Math.round(tintRgb.g * 0.25)},${Math.round(tintRgb.b * 0.25)},${Math.min(0.45, tintOpacity * 1.25).toFixed(2)})" />
        </linearGradient>
      </defs>
      <rect width="${targetW}" height="${targetH}" fill="url(#moodGlow)" />
      <rect width="${targetW}" height="${targetH}" fill="url(#cineVig)" />
      ${frameOverlaySvg}
      ${barH > 0 ? `<rect x="0" y="0" width="${targetW}" height="${barH}" fill="#000000" /><rect x="0" y="${targetH - barH}" width="${targetW}" height="${barH}" fill="#000000" />` : ''}
    </svg>
  `);

  return sharp(baseCanvas)
    .composite([{ input: gradeSvg, top: 0, left: 0 }])
    .png({ compressionLevel: 5 })
    .toBuffer();
}

/**
 * Generates the soft atmospheric DEPTH background plane (Layer 0 for 2.5D Ken Burns parallax).
 * Blurred + subtly darkened so the sharp foreground painting glides cleanly in depth above it.
 */
export async function renderMbParallaxBgPng(params: {
  assetPath: string;
  moodTheme?: MBMoodThemeId;
  width?: number;
  height?: number;
  oversample?: number;
}): Promise<Buffer> {
  const targetW = Math.round((params.width || 1080) * (params.oversample || 1.15));
  const targetH = Math.round((params.height || 1920) * (params.oversample || 1.15));
  return sharp(params.assetPath)
    .resize(targetW, targetH, { fit: 'cover', position: 'center', kernel: 'lanczos3' })
    .blur(18)
    .modulate({ saturation: 1.05, brightness: 0.62 })
    .png({ compressionLevel: 4 })
    .toBuffer();
}

/**
 * Generates a soft feathered elliptical focus mask (RGBA) so the sharp hero painting plane
 * blends organically with the slower-moving deep background plane for genuine 2.5D depth-of-field parallax.
 */
export async function renderMbDepthMaskPng(width = 1080, height = 1920): Promise<Buffer> {
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="depthAlpha" cx="50%" cy="43%" rx="56%" ry="52%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="1" />
          <stop offset="62%" stop-color="#FFFFFF" stop-opacity="1" />
          <stop offset="86%" stop-color="#FFFFFF" stop-opacity="0.72" />
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.08" />
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#depthAlpha)" />
    </svg>
  `);
  return sharp(svg).extractChannel('alpha').png().toBuffer();
}

/**
 * Generates a subtle warm volumetric god-ray corner glow overlay for animated breathing depth.
 */
export async function renderMbLightLeakPng(width = 1080, height = 1920, color = '#FBBF24'): Promise<Buffer> {
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="leakTop" cx="14%" cy="8%" r="58%">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.34" />
          <stop offset="45%" stop-color="${color}" stop-opacity="0.10" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="leakRight" cx="92%" cy="44%" r="44%">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.18" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#leakTop)" />
      <rect width="${width}" height="${height}" fill="url(#leakRight)" />
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Renders ONLY the continuous dark top/bottom cinema scrims so videos can hold them steady
 * across crossfade transitions (preventing brightness flash when scene badges/text fade out).
 */
export async function renderMbScrimOverlayPng(width = 1080, height = 1920): Promise<Buffer> {
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050403" stop-opacity="0.62" />
          <stop offset="14%" stop-color="#050403" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="botScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="56%" stop-color="#050403" stop-opacity="0" />
          <stop offset="72%" stop-color="#060403" stop-opacity="0.42" />
          <stop offset="88%" stop-color="#050403" stop-opacity="0.68" />
          <stop offset="100%" stop-color="#030202" stop-opacity="0.80" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#topScrim)" />
      <rect width="${width}" height="${height}" fill="url(#botScrim)" />
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Generates crisp locked 2.39:1 cinema letterbox bars so they never shift during Ken Burns pans.
 */
export async function renderMbLetterboxOverlayPng(width = 1920, height = 1080): Promise<Buffer> {
  const isLandscape = width > height;
  const barH = Math.round(height * (isLandscape ? 0.105 : 0.068));
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${width}" height="${barH}" fill="#000000" />
      <rect x="0" y="${height - barH}" width="${width}" height="${barH}" fill="#000000" />
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Generates a lightweight resolution-independent atmospheric texture overlay PNG for both 1080p and 720p.
 */
export async function renderMbTextureOverlayPng(
  width = 1920,
  height = 1080,
  textureMode: DocTextureMode = 'none',
  accentColor = '#FBBF24',
  seed = 1
): Promise<Buffer> {
  if (textureMode === 'none') {
    const empty = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"></svg>`);
    return sharp(empty).png().toBuffer();
  }
  if (textureMode === 'warm_leak') {
    return renderMbLightLeakPng(width, height, accentColor);
  }
  const rng = (i: number, mult: number) => {
    const v = Math.sin(seed * 37.1 + i * mult) * 43758.5453;
    return v - Math.floor(v);
  };
  let body = '';
  if (textureMode === 'dust_grain') {
    const specs: string[] = [];
    const count = 95;
    for (let i = 0; i < count; i++) {
      const cx = Math.round(rng(i, 19.3) * width);
      const cy = Math.round(rng(i, 41.7) * height);
      const r = (Math.max(1, width / 1280) * (0.7 + rng(i, 11.9) * 1.4)).toFixed(1);
      const op = (0.06 + rng(i, 7.3) * 0.14).toFixed(2);
      specs.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#F8FAFC" fill-opacity="${op}" />`);
    }
    body = specs.join('');
  } else if (textureMode === 'microfilm') {
    const lines: string[] = [];
    for (let i = 0; i < 6; i++) {
      const x = Math.round((0.08 + rng(i, 23.1) * 0.84) * width);
      const op = (0.05 + rng(i, 13.7) * 0.08).toFixed(2);
      const sw = Math.max(1, Math.round(width / 1600));
      lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="#E5DEC9" stroke-opacity="${op}" stroke-width="${sw}" />`);
    }
    for (let i = 0; i < 55; i++) {
      const cx = Math.round(rng(i, 31.3) * width);
      const cy = Math.round(rng(i, 53.7) * height);
      const r = (Math.max(1, width / 1400) * (0.6 + rng(i, 17.9) * 1.1)).toFixed(1);
      const op = (0.07 + rng(i, 9.1) * 0.12).toFixed(2);
      lines.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#D6C7A9" fill-opacity="${op}" />`);
    }
    body = lines.join('');
  } else if (textureMode === 'halftone_grid') {
    const step = Math.max(16, Math.round(width / 48));
    const sw = Math.max(0.75, width / 1920);
    body = `
      <defs>
        <pattern id="hfGrid" width="${step}" height="${step}" patternUnits="userSpaceOnUse">
          <path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="${accentColor}" stroke-opacity="0.065" stroke-width="${sw.toFixed(2)}" />
          <circle cx="${Math.round(step / 2)}" cy="${Math.round(step / 2)}" r="${Math.max(0.8, sw * 1.05).toFixed(2)}" fill="#FFFFFF" fill-opacity="0.04" />
        </pattern>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#hfGrid)" />
    `;
  }
  const svg = Buffer.from(`<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`);
  return sharp(svg).png().toBuffer();
}

const ENGLISH_CHAPTER_MAP_HI: Record<string, string> = {
  'cold open hook': 'मुख्य हुक',
  'opening hook': 'मुख्य हुक',
  hook: 'मुख्य हुक',
  'origin & background': 'पृष्ठभूमि और शुरुआत',
  'origin and background': 'पृष्ठभूमि और शुरुआत',
  background: 'पृष्ठभूमि और शुरुआत',
  'how the money worked': 'असली खेल',
  'the system': 'असली सिस्टम',
  'the setup': 'पूरा खेल',
  'the turning point': 'टर्निंग पॉइंट',
  'turning point': 'टर्निंग पॉइंट',
  'the climax': 'बड़ा मोड़',
  'fallout & revelation': 'खुलासा और असर',
  'fallout and revelation': 'खुलासा और असर',
  revelation: 'असली खुलासा',
  'the reveal': 'असली खुलासा',
  'key reveal': 'असली खुलासा',
  'lasting lesson & outro': 'मुख्य सबक',
  'lasting lesson and outro': 'मुख्य सबक',
  takeaway: 'मुख्य सबक',
  'key takeaway': 'मुख्य सबक',
  outro: 'निष्कर्ष',
};

function localizeChapterLabel(
  rawLabel: string | undefined,
  role: MBSceneBeat['role'] | undefined,
  isHindi: boolean
): string {
  const stripped = (rawLabel || '')
    .replace(/^\d{1,2}:\d{2}\s*[-–—]?\s*/, '')
    .replace(/^(?:act|chapter|part|scene|अध्याय|भाग)\s*\d+\s*[·•:\-–—]\s*/iu, '')
    .trim();
  if (!isHindi) return truncateWordSafe(stripped || 'Key Moment', 56);
  if (stripped && /[\u0900-\u097F]/.test(stripped)) {
    return truncateWordSafe(stripped, 56);
  }
  const lower = stripped.toLowerCase();
  if (lower && ENGLISH_CHAPTER_MAP_HI[lower]) {
    return ENGLISH_CHAPTER_MAP_HI[lower];
  }
  if (stripped) {
    return truncateWordSafe(stripped, 48);
  }
  if (role && MB_ROLE_LABELS_HI[role]) {
    return MB_ROLE_LABELS_HI[role];
  }
  return 'अध्याय';
}

/**
 * Generates a clean full-screen opaque editorial chapter intro card (~1.55s) scaled for both 1080p and 720p.
 */
export async function renderMbChapterCardPng(params: {
  chapterNum: number;
  label: string;
  yearTag?: string;
  language?: 'hi' | 'hinglish';
  role?: MBSceneBeat['role'];
  themeId: MBMoodThemeId;
  template?: DocRenderTemplate;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const isHindi = params.language !== 'hinglish';
  const baseTheme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const accent = params.template?.colorGrade.accentColor || baseTheme.accentColor;
  const highlight = params.template?.colorGrade.highlightColor || baseTheme.highlightColor;
  const bg = params.template?.colorGrade.vignetteColor || '#06080F';
  const chNumStr = String(params.chapterNum).padStart(2, '0');
  const chText = isHindi ? `अध्याय ${chNumStr}` : `CHAPTER ${chNumStr}`;
  const cleanLabel = localizeChapterLabel(params.label, params.role, isHindi);
  const labelLines = wrapCaptionLines(cleanLabel, isLandscape ? 30 : 20).slice(0, 2);
  const chFont = Math.round(isLandscape ? height * 0.028 : width * 0.034);
  const titleFont = Math.round(isLandscape ? height * 0.072 : width * 0.070);
  const titleLineH = Math.round(titleFont * 1.26);
  const centerX = Math.round(width / 2);
  const blockH = labelLines.length * titleLineH;
  const startY = Math.round(height * 0.52 - blockH / 2 + titleFont * 0.85);
  const kickerY = startY - Math.round(titleFont * 1.22);
  const ruleY = startY + (labelLines.length - 1) * titleLineH + Math.round(titleFont * 0.46);
  const ruleW = Math.round(width * (isLandscape ? 0.14 : 0.24));
  const barH = params.template?.frameMode === 'letterbox_239' ? Math.round(height * (isLandscape ? 0.105 : 0.068)) : 0;

  const brandCh = DEFAULT_SIGNATURE_BRAND_THEME;
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="chapBg" cx="50%" cy="48%" r="72%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.28" />
          <stop offset="56%" stop-color="${brandCh.primaryBg}" stop-opacity="1" />
          <stop offset="100%" stop-color="#020305" stop-opacity="1" />
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="${brandCh.primaryBg}" />
      <rect width="${width}" height="${height}" fill="url(#chapBg)" />
      <text x="${centerX}" y="${kickerY}" text-anchor="middle"
            font-family="${brandCh.fontPairSvg}" font-size="${chFont}"
            font-weight="800" fill="${brandCh.primaryAccent}" letter-spacing="${isHindi ? '0.6' : '4'}">${escapeXml(chText)}${params.yearTag ? `  •  ${escapeXml(params.yearTag)}` : ''}</text>
      ${labelLines
        .map(
          (ln, idx) => `<text x="${centerX}" y="${startY + idx * titleLineH}" text-anchor="middle"
            font-family="${brandCh.fontPairSvg}"
            font-size="${titleFont}" font-weight="800" fill="${brandCh.neutralText}">${escapeXml(ln)}</text>`
        )
        .join('')}
      <rect x="${centerX - Math.round(ruleW / 2)}" y="${ruleY}" width="${ruleW}" height="${Math.max(3, Math.round(height * 0.0045))}" rx="2" fill="${brandCh.primaryAccent}" />
      ${barH > 0 ? `<rect x="0" y="0" width="${width}" height="${barH}" fill="#000000" /><rect x="0" y="${height - barH}" width="${width}" height="${barH}" fill="#000000" />` : ''}
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Renders the LOCKED cinema chrome overlay (optional scrims + tight serif wordmark + chapter label + handle + progress bar).
 * Free of captions so kinetic phrase beats can cross-fade independently without flashing the brand header.
 */
function formatNumericShort(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val) >= 1000 && Number.isInteger(val)) return val.toLocaleString('en-US');
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
}

function formatValueWithUnit(val: number, unit: string): string {
  const u = (unit || '').trim();
  const isBareYear = !u && Number.isInteger(val) && val >= 1800 && val <= 2099;
  const numStr = isBareYear ? String(val) : formatNumericShort(val);
  if (!u) return numStr;
  const normalizedUnit =
    /^usd[_\s-]?b$/i.test(u) ? '$ Billion' :
    /^usd[_\s-]?m$/i.test(u) ? '$ Million' :
    /^usd[_\s-]?t$/i.test(u) ? '$ Trillion' :
    /^inr[_\s-]?cr$/i.test(u) ? '₹ Cr' :
    /^inr[_\s-]?l$/i.test(u) ? '₹ Lakh' :
    /^pct$/i.test(u) ? '%' :
    u;
  // Prefix currency symbols ($40 Billion, ₹4,000 Cr, €5.44B) instead of "40 $ Billion"
  const prefixMatch = normalizedUnit.match(/^([$₹€£])\s*(.*)$/);
  if (prefixMatch) {
    const [, sym, rest] = prefixMatch;
    const neg = val < 0 ? '-' : '';
    const absStr = formatNumericShort(Math.abs(val));
    return `${neg}${sym}${absStr}${rest ? ` ${rest}` : ''}`;
  }
  return normalizedUnit === '%' ? `${numStr}%` : `${numStr} ${normalizedUnit}`;
}

function buildLowerThirdSvg(
  lt: MBLowerThirdOverlay,
  width: number,
  height: number,
  isLandscape: boolean,
  theme: { accentColor: string; highlightColor: string },
  hudVariant: MBHudVariant = 'classic_cinema'
): string {
  const padX = Math.round(width * (isLandscape ? 0.042 : 0.052));
  const titleFont = Math.round(isLandscape ? height * 0.023 : width * 0.028);
  const subFont = Math.round(isLandscape ? height * 0.017 : width * 0.021);
  const srcFont = Math.round(isLandscape ? height * 0.0135 : width * 0.017);
  const titleText = escapeXml(truncateWordSafe(lt.title, 56));
  const subText = lt.subtitle ? escapeXml(truncateWordSafe(lt.subtitle, 72)) : '';
  const localizedSrc = lt.sourceTag
    ? /[\u0900-\u097F]/.test(`${lt.title} ${lt.subtitle || ''}`)
      ? lt.sourceTag.replace(/^Source:\s*/i, 'स्रोत: ')
      : lt.sourceTag
    : '';
  const srcText = localizedSrc ? escapeXml(truncateWordSafe(localizedSrc, 54).toUpperCase()) : '';

  const maxLineChars = Math.max(titleText.length, subText.length * 0.78, srcText.length * 0.68);
  const cardW = Math.min(
    Math.round(width * (isLandscape ? 0.36 : 0.86)),
    Math.max(Math.round(width * (isLandscape ? 0.22 : 0.56)), Math.round(maxLineChars * titleFont * 0.58 + 48))
  );
  const cardH = Math.round(titleFont * 1.65 + (subText ? subFont * 1.45 : 0) + (srcText ? srcFont * 1.45 : 0) + 18);
  const cardX = padX;
  const cardY = isLandscape
    ? Math.round(height * 0.71) - cardH
    : Math.round(height * 0.58) - cardH;

  const brand = DEFAULT_SIGNATURE_BRAND_THEME;
  let cursorY = cardY + Math.round(titleFont * 1.25) + 4;
  const subSvg = subText
    ? (() => {
        cursorY += Math.round(subFont * 1.38);
        return `<text x="${cardX + 20}" y="${cursorY}" font-family="${brand.fontPairSvg}" font-size="${subFont}" font-weight="500" fill="${brand.mutedText}">${subText}</text>`;
      })()
    : '';
  const srcSvg = srcText
    ? (() => {
        cursorY += Math.round(srcFont * 1.42);
        return `<text x="${cardX + 20}" y="${cursorY}" font-family="${brand.fontPairSvg}" font-size="${srcFont}" font-weight="700" fill="${brand.primaryAccent}" fill-opacity="0.95" letter-spacing="0.8">${srcText}</text>`;
      })()
    : '';

  const rx = hudVariant === 'archival_dossier' || hudVariant === 'modern_terminal' ? 2 : hudVariant === 'editorial_minimal' ? 0 : 9;
  const bgFill = brand.primaryBg;
  const strokeOpacity = hudVariant === 'editorial_minimal' ? '0.42' : '0.62';

  return `
    <g>
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="${rx}" ry="${rx}"
            fill="${bgFill}" fill-opacity="0.92" stroke="${brand.primaryAccent}" stroke-opacity="${strokeOpacity}" stroke-width="${hudVariant === 'archival_dossier' ? '1.6' : '1.4'}" />
      <rect x="${cardX}" y="${cardY}" width="${hudVariant === 'editorial_minimal' ? '4' : '6'}" height="${cardH}" rx="${rx > 0 ? 2 : 0}" fill="${brand.primaryAccent}" />
      <text x="${cardX + 20}" y="${cardY + Math.round(titleFont * 1.25) + 4}"
            font-family="${brand.fontPairSvg}" font-size="${titleFont}"
            font-weight="700" fill="${brand.neutralText}">${titleText}</text>
      ${subSvg}
      ${srcSvg}
    </g>
  `;
}

/**
 * Renders ONLY a timed lower-third card PNG (transparent canvas) so the video compositor
 * can fade/overlay it strictly within overlays.lowerThirds.startSec..startSec+durationSec.
 */
export async function renderMbLowerThirdPng(params: {
  lowerThird: MBLowerThirdOverlay;
  themeId: MBMoodThemeId;
  hudVariant?: MBHudVariant;
  template?: DocRenderTemplate;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const baseTheme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const theme = params.template
    ? {
        accentColor: params.template.colorGrade.accentColor,
        highlightColor: params.template.colorGrade.highlightColor,
      }
    : baseTheme;
  const headerStyle = params.template?.headerStyle || params.hudVariant || 'classic_cinema';
  const mappedVariant: MBHudVariant =
    headerStyle === 'archival_dossier' || headerStyle === 'modern_terminal' || headerStyle === 'editorial_minimal'
      ? headerStyle
      : headerStyle === 'bare_cinema'
        ? 'editorial_minimal'
        : headerStyle === 'newsroom_strip'
          ? 'modern_terminal'
          : 'classic_cinema';
  const svgInner = buildLowerThirdSvg(params.lowerThird, width, height, isLandscape, theme, mappedVariant);
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${svgInner}
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

function buildDataGraphicSvg(
  dg: MBDataGraphicOverlay,
  width: number,
  height: number,
  isLandscape: boolean,
  theme: { accentColor: string; highlightColor: string },
  position: 'top_right' | 'top_left' | 'bottom_right' = 'top_right'
): string {
  const padX = Math.round(width * (isLandscape ? 0.042 : 0.052));
  const cardW = Math.round(width * (isLandscape ? 0.38 : 0.84));
  const cardX = isLandscape
    ? position === 'top_left'
      ? padX
      : width - padX - cardW
    : Math.round((width - cardW) / 2);
  const cardY = isLandscape
    ? position === 'bottom_right'
      ? Math.round(height * 0.40)
      : Math.round(height * 0.175)
    : Math.round(height * 0.145);

  const titleFont = Math.round(isLandscape ? height * 0.0245 : width * 0.026);
  const labelFont = Math.round(isLandscape ? height * 0.019 : width * 0.021);
  const noteFont = Math.round(isLandscape ? height * 0.0165 : width * 0.019);
  const points = (dg.dataPoints || []).slice(0, 4);
  const unit = (dg.unit || '').trim();
  const titleText = escapeXml(truncateWordSafe(dg.title || 'KEY DATA', 46));
  const noteText = dg.highlightNote ? escapeXml(truncateWordSafe(dg.highlightNote, 64)) : '';

  const brand = DEFAULT_SIGNATURE_BRAND_THEME;
  let bodySvg = '';
  let bodyH = 0;

  if ((dg.type === 'timeline_callout' && points.length > 0) || points.length === 1) {
    const pt = points[0];
    const bigVal = formatValueWithUnit(pt.value, unit);
    const bigFont = Math.round(isLandscape ? height * 0.044 : width * 0.056);
    const sent = classifyFinancialSentiment(pt.label, bigVal);
    const valColor =
      pt.value < 0 || sent === 'loss'
        ? brand.lossColor
        : sent === 'profit'
          ? brand.profitColor
          : brand.primaryAccent;
    const isNegative = pt.value < 0 || sent === 'loss';
    const barY = cardY + Math.round(titleFont * 1.95);
    const statH = Math.round(bigFont * 1.18 + labelFont * 1.45);
    const pillDotColor = isNegative ? brand.lossColor : sent === 'profit' ? brand.profitColor : brand.primaryAccent;
    bodyH = statH + Math.round(labelFont * 0.45);
    bodySvg = `
      <line x1="${cardX + 20}" y1="${barY}" x2="${cardX + cardW - 20}" y2="${barY}" stroke="rgba(255,255,255,0.14)" stroke-width="1" />
      <rect x="${cardX + 20}" y="${barY + 16}" width="5" height="${Math.round(statH - 12)}" rx="2.5" fill="${pillDotColor}" />
      <text x="${cardX + 38}" y="${barY + 16 + bigFont}"
            font-family="${brand.fontPairSvg}" font-size="${bigFont}"
            font-weight="800" fill="${valColor}" style="font-variant-numeric: tabular-nums;">${escapeXml(bigVal)}</text>
      <circle cx="${cardX + 43}" cy="${barY + 20 + bigFont + Math.round(labelFont * 0.96)}" r="4" fill="${pillDotColor}" fill-opacity="0.9" />
      <text x="${cardX + 54}" y="${barY + 20 + bigFont + Math.round(labelFont * 1.32)}"
            font-family="${brand.fontPairSvg}" font-size="${labelFont}"
            font-weight="600" fill="${brand.neutralText}">${escapeXml(truncateWordSafe(pt.label, 42))}</text>
    `;
  } else if (dg.type === 'line_chart' && points.length >= 2) {
    const chartW = cardW - 44;
    const labelHeadroom = Math.round(labelFont * 1.55);
    const chartH = Math.round(isLandscape ? height * 0.175 : width * 0.165);
    const chartX = cardX + 22;
    const chartY = cardY + Math.round(titleFont * 2.0) + labelHeadroom;
    const vals = points.map((p) => p.value);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = maxV - minV || 1;
    const coords = points.map((p, idx) => {
      const px = chartX + Math.round((idx / Math.max(1, points.length - 1)) * chartW);
      const py = chartY + chartH - Math.round(((p.value - minV) / span) * (chartH - 18) + 8);
      return { px, py, p };
    });
    const polyPts = coords.map((c) => `${c.px},${c.py}`).join(' ');
    const isFalling = coords[coords.length - 1].p.value < coords[0].p.value;
    const lineColor = isFalling ? brand.lossColor : brand.profitColor;
    const midY = chartY + Math.round(chartH / 2);
    bodyH = labelHeadroom + chartH + Math.round(labelFont * 2.4);
    bodySvg = `
      <line x1="${chartX}" y1="${chartY}" x2="${chartX + chartW}" y2="${chartY}" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="4 4" />
      <line x1="${chartX}" y1="${midY}" x2="${chartX + chartW}" y2="${midY}" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="4 4" />
      <line x1="${chartX}" y1="${chartY + chartH}" x2="${chartX + chartW}" y2="${chartY + chartH}" stroke="rgba(255,255,255,0.22)" stroke-width="1" />
      <polyline points="${polyPts}" fill="none" stroke="${lineColor}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
      ${coords
        .map((c, idx) => {
          const anchor = idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle';
          const valLbl = formatValueWithUnit(c.p.value, unit);
          const lblY = c.py - Math.round(labelFont * 0.72) - 4;
          return `
            <circle cx="${c.px}" cy="${c.py}" r="5.5" fill="${lineColor}" stroke="${brand.primaryBg}" stroke-width="2" />
            <text x="${c.px}" y="${lblY}" text-anchor="${anchor}"
                  font-family="${brand.fontPairSvg}" font-size="${labelFont}" font-weight="700" fill="${brand.primaryAccent}" style="font-variant-numeric: tabular-nums;">${escapeXml(valLbl)}</text>
            <text x="${c.px}" y="${chartY + chartH + Math.round(labelFont * 1.35)}" text-anchor="${anchor}"
                  font-family="${brand.fontPairSvg}" font-size="${Math.round(labelFont * 0.88)}" font-weight="500" fill="${brand.mutedText}">${escapeXml(truncateWordSafe(c.p.label, 22))}</text>
          `;
        })
        .join('')}
    `;
  } else {
    // bar_compare or leverage_math (2+ points)
    const maxAbs = Math.max(1, ...points.map((p) => Math.abs(p.value)));
    const rowH = Math.round(labelFont * 2.4);
    const barMaxW = cardW - 40;
    const startY = cardY + Math.round(titleFont * 2.15);
    bodyH = Math.max(rowH, points.length * rowH + 8);
    bodySvg = points
      .map((p, idx) => {
        const y = startY + idx * rowH;
        const barW = Math.max(18, Math.round((Math.abs(p.value) / maxAbs) * barMaxW));
        const sent = classifyFinancialSentiment(p.label);
        const barColor =
          p.value < 0 || sent === 'loss'
            ? brand.lossColor
            : sent === 'profit'
              ? brand.profitColor
              : idx === points.length - 1
                ? brand.primaryAccent
                : theme.accentColor;
        const valText = formatValueWithUnit(p.value, unit);
        return `
          <text x="${cardX + 20}" y="${y + Math.round(labelFont * 0.9)}"
                font-family="${brand.fontPairSvg}" font-size="${labelFont}" font-weight="600" fill="${brand.neutralText}">${escapeXml(truncateWordSafe(p.label, 30))}</text>
          <text x="${cardX + cardW - 20}" y="${y + Math.round(labelFont * 0.9)}" text-anchor="end"
                font-family="${brand.fontPairSvg}" font-size="${labelFont}" font-weight="700" fill="${brand.primaryAccent}" style="font-variant-numeric: tabular-nums;">${escapeXml(valText)}</text>
          <rect x="${cardX + 20}" y="${y + Math.round(labelFont * 1.15)}" width="${barMaxW}" height="9" rx="4.5" fill="rgba(255,255,255,0.12)" />
          <rect x="${cardX + 20}" y="${y + Math.round(labelFont * 1.15)}" width="${barW}" height="9" rx="4.5" fill="${barColor}" />
        `;
      })
      .join('');
  }

  const noteH = noteText ? Math.round(noteFont * 1.75) : 0;
  const cardH = Math.round(titleFont * 2.2 + bodyH + noteH + 16);
  const noteSvg = noteText
    ? `<text x="${cardX + 20}" y="${cardY + cardH - Math.round(noteFont * 0.72)}"
            font-family="${brand.fontPairSvg}" font-size="${noteFont}"
            font-weight="600" fill="${brand.primaryAccent}">${noteText}</text>`
    : '';

  return `
    <g>
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="10" ry="10"
            fill="${brand.primaryBg}" fill-opacity="0.93" stroke="${brand.primaryAccent}" stroke-opacity="0.58" stroke-width="1.4" />
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="4" rx="2" fill="${brand.primaryAccent}" />
      <text x="${cardX + 20}" y="${cardY + Math.round(titleFont * 1.45)}"
            font-family="${brand.fontPairSvg}" font-size="${titleFont}"
            font-weight="800" fill="${brand.neutralText}" letter-spacing="0.6">${titleText}</text>
      ${bodySvg}
      ${noteSvg}
    </g>
  `;
}

/**
 * Renders a standalone transparent timed data graphic PNG so charts animate in/out cleanly
 * instead of staying frozen on screen for the entire scene.
 */
export async function renderMbDataGraphicPng(params: {
  dataGraphic: MBDataGraphicOverlay;
  themeId: MBMoodThemeId;
  template?: DocRenderTemplate;
  position?: 'top_right' | 'top_left' | 'bottom_right';
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const baseTheme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const theme = params.template
    ? {
        accentColor: params.template.colorGrade.accentColor,
        highlightColor: params.template.colorGrade.highlightColor,
      }
    : baseTheme;
  const pos = params.position || params.template?.dataGraphicPosition || 'top_right';
  const svgInner = buildDataGraphicSvg(params.dataGraphic, width, height, isLandscape, theme, pos);
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      ${svgInner}
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

export async function renderMbChromeOverlayPng(params: {
  sceneIndex: number;
  role: MBSceneBeat['role'];
  epic: MBEpic;
  pillar: MBPillar;
  themeId: MBMoodThemeId;
  sceneCount: number;
  language?: 'hi' | 'hinglish';
  sourceType?: MBSourceType;
  sourceRef?: string;
  yearTag?: string;
  sceneLabel?: string;
  factCallout?: string;
  sceneTakeaway?: string;
  sceneHighlightStat?: string;
  overlays?: MBSceneOverlays;
  width?: number;
  height?: number;
  brandWordmark?: string;
  brandHandle?: string;
  includeScrims?: boolean;
  includeProgressBar?: boolean;
  excludeLowerThird?: boolean;
  excludeDataGraphic?: boolean;
  hudVariant?: MBHudVariant;
  template?: DocRenderTemplate;
  episodeSeed?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const includeScrims = params.includeScrims !== false;
  const includeProgressBar = params.includeProgressBar !== false;
  const headerStyle = params.template?.headerStyle || params.hudVariant || 'classic_cinema';
  const showHeaderBadges = params.template ? params.template.showHeaderBadges : true;
  const showCornerWatermark = params.template ? params.template.showCornerWatermark : true;
  const baseTheme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const theme = params.template
    ? {
        ...baseTheme,
        accentColor: params.template.colorGrade.accentColor,
        highlightColor: params.template.colorGrade.highlightColor,
      }
    : baseTheme;
  const isHindi = params.language !== 'hinglish';

  const requestedWm = (params.brandWordmark || '').trim();
  const isLegacyWm = !requestedWm || /^(arth\s*rahasya|arth\s*studio|mb\s*rahasya|financial\s*documentary\s*studio)$/i.test(requestedWm);
  const rawWordmark = (isLegacyWm ? MB_BRAND_DEFAULTS.wordmark : requestedWm).toUpperCase().trim();
  const isWordmarkDevanagari = /[\u0900-\u097F]/.test(rawWordmark);
  const wordmark = escapeXml(rawWordmark);
  const rawHandle =
    !params.brandHandle || /^(arth\s*rahasya|financial\s*documentary\s*studio)$/i.test(params.brandHandle.trim())
      ? MB_BRAND_DEFAULTS.handle
      : params.brandHandle;
  const handle = escapeXml(rawHandle.toUpperCase().trim());
  const epicLabelRaw = isHindi ? MB_EPIC_LABELS_HI[params.epic] : MB_EPIC_LABELS[params.epic].toUpperCase();
  const pillarLabelRaw = isHindi ? MB_PILLAR_LABELS_HI[params.pillar] : MB_PILLAR_LABELS[params.pillar].toUpperCase();
  const sourceTrimmed = formatCompactSourceLabel(params.sourceType, params.sourceRef, isHindi, isLandscape ? 64 : 40);
  const sourceLineRaw = sourceTrimmed
    ? `${epicLabelRaw}  •  ${sourceTrimmed}`
    : `${epicLabelRaw}  •  ${pillarLabelRaw}`;
  const sourceLineText = escapeXml(sourceLineRaw);

  const isHook = params.sceneIndex === 0 || params.role === 'hook';
  const chapterNum = `${params.sceneIndex + 1}/${Math.max(1, params.sceneCount)}`;
  const cleanSceneLabel = (params.sceneLabel || '')
    .replace(/^\d{1,2}:\d{2}\s*[-–—]?\s*/, '')
    .replace(/^(?:act|chapter|part|scene|अध्याय|भाग)\s*\d+\s*[·•:\-–—]\s*/iu, '')
    .trim();
  const maxChapterLen = isLandscape ? 36 : 24;
  const compactSceneLabel = truncateWordSafe(cleanSceneLabel, maxChapterLen);
  const roleShort = compactSceneLabel
    ? compactSceneLabel
    : isHindi
      ? isHook
        ? MB_ROLE_LABELS_HI.hook
        : params.role === 'reveal'
          ? MB_ROLE_LABELS_HI.reveal
          : params.role === 'twist'
            ? MB_ROLE_LABELS_HI.twist
            : params.role === 'mystery'
              ? MB_ROLE_LABELS_HI.mystery
              : params.role === 'cta'
                ? MB_ROLE_LABELS_HI.cta
                : MB_ROLE_LABELS_HI.setup
      : isHook
        ? 'OPENING HOOK'
        : params.role === 'reveal'
          ? 'KEY REVEAL'
          : params.role === 'twist'
            ? 'TURNING POINT'
            : params.role === 'mystery'
              ? 'THE SYSTEM'
              : params.role === 'cta'
                ? 'TAKEAWAY'
                : 'BACKGROUND';
  const beatLabel = `${chapterNum} • ${roleShort}`;

  // Scale cleanly for both 16:9 YouTube landscape (1920x1080) and 9:16 vertical Shorts (1080x1920)
  const padX = Math.round(width * (isLandscape ? 0.042 : 0.052));
  const topY = Math.round(height * (isLandscape ? 0.052 : 0.044));
  const badgeH = Math.round(height * (isLandscape ? 0.052 : 0.030));
  const wordmarkFontSize = Math.round(
    isLandscape
      ? height * (rawWordmark.length > 20 ? 0.0205 : 0.025)
      : width * (rawWordmark.length > 20 ? 0.0185 : 0.025)
  );
  const badgeFontSize = Math.round(isLandscape ? height * 0.021 : width * 0.020);
  const wordmarkBoxW = estimateWordmarkBoxWidth(rawWordmark, wordmarkFontSize, isWordmarkDevanagari);
  const chapterTextW = estimateVisualTextWidth(beatLabel, badgeFontSize, isHindi);
  const chapterBoxW = Math.round(Math.max(badgeFontSize * 5.6, chapterTextW + badgeFontSize * 1.9));
  const accentTickW = Math.max(3, Math.round(wordmarkFontSize * 0.14));
  const accentTickX = padX + Math.round(wordmarkFontSize * 0.56);
  const wmTextX = accentTickX + accentTickW + Math.round(wordmarkFontSize * 0.44);

  const subFontSize = Math.round(isLandscape ? height * 0.0175 : width * 0.0185);
  const subPadX = Math.round(subFontSize * 0.72);
  const subBoxH = Math.round(subFontSize * 1.75);
  const subBoxY = topY + badgeH + Math.round(height * (isLandscape ? 0.014 : 0.014));
  const subEstW = estimateVisualTextWidth(sourceLineRaw, subFontSize, isHindi);
  const subBoxW = Math.min(Math.round(width * (isLandscape ? 0.68 : 0.90)), subEstW + subPadX * 2 + 8);

  // Documentary editorial overlays (16:9 landscape only: sleek year badge suppressed on bare_cinema templates)
  const yearClean = (params.yearTag || '').trim();
  let editorialOverlaySvg = '';
  if (isLandscape && yearClean && showHeaderBadges && headerStyle !== 'bare_cinema') {
    const yrFont = Math.round(height * 0.022);
    const yrBoxW = Math.round(Math.max(yrFont * 3.4, estimateVisualTextWidth(yearClean, yrFont, false) + yrFont * 1.5));
    const yrBoxH = Math.round(yrFont * 1.85);
    const yrX = width - padX - yrBoxW;
    const yrY = subBoxY;
    editorialOverlaySvg += `
      <rect x="${yrX}" y="${yrY}" rx="6" ry="6" width="${yrBoxW}" height="${yrBoxH}"
            fill="rgba(10,14,24,0.78)" stroke="${theme.highlightColor}" stroke-opacity="0.45" stroke-width="1.2" />
      <text x="${yrX + Math.round(yrBoxW / 2)}" y="${yrY + Math.round(yrBoxH * 0.67)}" text-anchor="middle"
            font-family="Noto Sans Display, Noto Sans, monospace" font-size="${yrFont}"
            font-weight="700" fill="${theme.highlightColor}" letter-spacing="1.2">${escapeXml(yearClean)}</text>
    `;
  }

  const frameMode = params.template?.frameMode || 'full_bleed';
  const isSplitFrame = isLandscape && (frameMode === 'split_frame_left' || frameMode === 'split_frame_right');
  const beatLabelCompact = isSplitFrame
    ? `${String(params.sceneIndex + 1).padStart(2, '0')} / ${String(Math.max(1, params.sceneCount)).padStart(2, '0')}`
    : beatLabel;
  const hasDataGraphic = Boolean(params.overlays?.dataGraphic?.dataPoints?.length);
  const factRaw = (params.factCallout || '').replace(/\s+/g, ' ').trim();
  const takeawayRaw = (params.sceneTakeaway || '').replace(/\s+/g, ' ').trim();
  const statRaw = (params.sceneHighlightStat || '').replace(/\s+/g, ' ').trim();
  if (isSplitFrame) {
    // Sleek editorial side-column card always fills the space opposite the hero photo window
    // so the panel stays populated even after a timed data graphic fades out.
    const colW = Math.round(width * 0.312);
    const colH = Math.round(height * 0.585);
    const colY = Math.round(height * 0.180);
    const colX = frameMode === 'split_frame_left' ? width - padX - colW : padX;
    const innerPad = Math.round(colW * 0.095);
    const innerW = colW - innerPad * 2;
    const kickerText = isHindi
      ? yearClean ? `विश्लेषण  •  ${yearClean}` : roleShort
      : yearClean ? `KEY BRIEF  •  ${yearClean}` : roleShort;
    const kickerFont = Math.round(height * 0.0175);
    const localizedHeading = localizeChapterLabel(params.sceneLabel, params.role, isHindi);
    const headFont = Math.round(height * 0.042);
    const headLines = wrapCaptionLines(localizedHeading, 18).slice(0, 2);
    const headLineH = Math.round(headFont * 1.24);
    const bodyRaw =
      takeawayRaw ||
      factRaw ||
      pillarLabelRaw ||
      (sourceTrimmed ? `${isHindi ? 'स्रोत: ' : 'Source: '}${sourceTrimmed}` : '');
    const bodyFont = Math.round(height * 0.0235);
    const bodyLines = wrapCaptionLines(bodyRaw, 26).slice(0, 5);
    const bodyLineH = Math.round(bodyFont * 1.40);
    const kickerY = colY + innerPad + Math.round(kickerFont * 0.9);
    const headStartY = kickerY + Math.round(headFont * 1.32);
    const dividerY = headStartY + (headLines.length - 1) * headLineH + Math.round(headFont * 0.62);
    const statBlockH = statRaw ? Math.round(height * 0.090) : 0;
    const statY = dividerY + Math.round(height * 0.056);
    const bodyStartY = dividerY + statBlockH + Math.round(bodyFont * 1.55);
    const footerRowY = colY + colH - innerPad;
    const clippedSource = formatCompactSourceLabel(params.sourceType, params.sourceRef, isHindi, 44);
    const srcFooterText = clippedSource ? `${isHindi ? 'स्रोत: ' : 'Source: '}${clippedSource}` : '';
    const srcFooterFont = Math.round(height * 0.0155);
    const totalScenes = Math.max(1, params.sceneCount);
    const tickGap = Math.max(4, Math.round(innerW * 0.022));
    const tickCount = Math.min(10, totalScenes);
    const tickW = Math.max(10, Math.floor((innerW - tickGap * (tickCount - 1)) / tickCount));
    const activeTick = Math.min(tickCount - 1, Math.round((params.sceneIndex / Math.max(1, totalScenes - 1)) * (tickCount - 1)));
    const ticksSvg = Array.from({ length: tickCount }, (_, ti) => {
      const tx = colX + innerPad + ti * (tickW + tickGap);
      const isLit = ti <= activeTick;
      return `<rect x="${tx}" y="${footerRowY - 6}" width="${tickW}" height="4" rx="2" fill="${isLit ? theme.highlightColor : 'rgba(255,255,255,0.18)'}" />`;
    }).join('');
    const brandSplit = DEFAULT_SIGNATURE_BRAND_THEME;
    const statSvg = statRaw
      ? `<rect x="${colX + innerPad}" y="${dividerY + Math.round(height * 0.018)}" rx="5" ry="5"
               width="${innerW}" height="${Math.round(height * 0.068)}"
               fill="${brandSplit.primarySurface}" stroke="${brandSplit.primaryAccent}" stroke-opacity="0.52" stroke-width="1.2" />
         <text x="${colX + innerPad + 14}" y="${statY}"
               font-family="${brandSplit.fontPairSvg}" font-size="${Math.round(height * 0.028)}"
               font-weight="800" fill="${brandSplit.primaryAccent}">${escapeXml(truncateWordSafe(statRaw, 28))}</text>`
      : '';
    editorialOverlaySvg += `
      <rect x="${colX}" y="${colY}" rx="6" ry="6" width="${colW}" height="${colH}"
            fill="${brandSplit.primaryBg}" fill-opacity="0.88" stroke="${brandSplit.primaryAccent}" stroke-opacity="0.52" stroke-width="1.3" />
      <rect x="${colX}" y="${colY}" width="${colW}" height="4" rx="2" fill="${brandSplit.primaryAccent}" />
      <text x="${colX + innerPad}" y="${kickerY}"
            font-family="${brandSplit.fontPairSvg}" font-size="${kickerFont}"
            font-weight="800" fill="${brandSplit.primaryAccent}" letter-spacing="${isHindi ? '0.4' : '1.4'}">${escapeXml(kickerText)}</text>
      ${headLines
        .map(
          (ln, li) => `<text x="${colX + innerPad}" y="${headStartY + li * headLineH}"
            font-family="${brandSplit.fontPairSvg}" font-size="${headFont}"
            font-weight="800" fill="${brandSplit.neutralText}">${escapeXml(ln)}</text>`
        )
        .join('')}
      <line x1="${colX + innerPad}" y1="${dividerY}" x2="${colX + colW - innerPad}" y2="${dividerY}"
            stroke="${brandSplit.primaryAccent}" stroke-opacity="0.45" stroke-width="1.4" />
      ${statSvg}
      ${bodyLines
        .map(
          (ln, li) => `<text x="${colX + innerPad}" y="${bodyStartY + li * bodyLineH}"
            font-family="${brandSplit.fontPairSvg}" font-size="${bodyFont}"
            font-weight="500" fill="${brandSplit.neutralText}" fill-opacity="0.94">${escapeXml(ln)}</text>`
        )
        .join('')}
      ${srcFooterText
        ? `<text x="${colX + innerPad}" y="${footerRowY - 46}"
                 font-family="${brandSplit.fontPairSvg}" font-size="${srcFooterFont}"
                 font-weight="500" fill="#94A3B8" fill-opacity="0.88">${escapeXml(srcFooterText)}</text>`
        : ''}
      <text x="${colX + innerPad}" y="${footerRowY - 18}"
            font-family="${brandSplit.fontMonoSvg}" font-size="${Math.round(height * 0.019)}"
            font-weight="700" fill="${brandSplit.primaryAccent}" fill-opacity="0.92">${String(params.sceneIndex + 1).padStart(2, '0')} / ${String(totalScenes).padStart(2, '0')}</text>
      ${ticksSvg}
    `;
  } else if (isLandscape && factRaw && !isHook && params.role !== 'cta' && !hasDataGraphic && !isSplitFrame && frameMode !== 'polaroid_archive') {
    const brandFact = DEFAULT_SIGNATURE_BRAND_THEME;
    const factLabel = isHindi ? 'तथ्य' : 'FACT';
    const factFont = Math.round(height * 0.019);
    const factLines = wrapCaptionLines(factRaw, 46).slice(0, 2);
    const factLineH = Math.round(factFont * 1.38);
    const cardMaxTextW = Math.max(...factLines.map((l) => estimateVisualTextWidth(l, factFont, isHindi)));
    const cardW = Math.min(Math.round(width * 0.40), Math.max(Math.round(width * 0.24), cardMaxTextW + factFont * 3.0));
    const cardH = Math.round(factFont * 1.55 + factLines.length * factLineH + factFont * 0.7);
    const cardX = padX;
    const cardY = Math.round(height * 0.21);
    editorialOverlaySvg += `
      <rect x="${cardX}" y="${cardY}" rx="8" ry="8" width="${cardW}" height="${cardH}"
            fill="${brandFact.primaryBg}" fill-opacity="0.86" stroke="${brandFact.primaryAccent}" stroke-opacity="0.48" stroke-width="1.2" />
      <rect x="${cardX}" y="${cardY}" width="4" height="${cardH}" rx="2" fill="${brandFact.primaryAccent}" />
      <text x="${cardX + 18}" y="${cardY + Math.round(factFont * 1.25)}"
            font-family="${brandFact.fontPairSvg}" font-size="${Math.round(factFont * 0.78)}"
            font-weight="800" fill="${brandFact.primaryAccent}" letter-spacing="1.4">${factLabel}</text>
      ${factLines
        .map(
          (ln, li) => `
        <text x="${cardX + 18}" y="${cardY + Math.round(factFont * 1.45) + (li + 1) * factLineH - Math.round(factLineH * 0.16)}"
              font-family="${brandFact.fontPairSvg}" font-size="${factFont}"
              font-weight="600" fill="${brandFact.neutralText}" fill-opacity="0.95">${escapeXml(ln)}</text>`
        )
        .join('')}
    `;
  }

  if (!params.excludeLowerThird && params.overlays?.lowerThirds?.title) {
    const mappedLtVariant: MBHudVariant =
      headerStyle === 'archival_dossier' || headerStyle === 'modern_terminal' || headerStyle === 'editorial_minimal'
        ? headerStyle
        : headerStyle === 'bare_cinema'
          ? 'editorial_minimal'
          : headerStyle === 'newsroom_strip'
            ? 'modern_terminal'
            : 'classic_cinema';
    editorialOverlaySvg += buildLowerThirdSvg(
      params.overlays.lowerThirds,
      width,
      height,
      isLandscape,
      theme,
      mappedLtVariant
    );
  }
  if (!params.excludeDataGraphic && params.overlays?.dataGraphic?.dataPoints?.length) {
    editorialOverlaySvg += buildDataGraphicSvg(
      params.overlays.dataGraphic,
      width,
      height,
      isLandscape,
      theme,
      params.template?.dataGraphicPosition || 'top_right'
    );
  }

  const footerY = isLandscape ? Math.round(height * 0.945) : Math.round(height * 0.838);
  const footerFontSize = Math.round(isLandscape ? height * 0.0175 : width * 0.021);
  const barY = Math.round(height * 0.978);
  const barW = Math.round(width - padX * 2);
  const progress = Math.min(1, (params.sceneIndex + 1) / Math.max(1, params.sceneCount));

  // Build top chrome layout by headerStyle / hudVariant so episodes look genuinely distinct
  let headerChromeSvg = '';
  if (!showHeaderBadges || headerStyle === 'bare_cinema') {
    headerChromeSvg = '';
  } else if (headerStyle === 'newsroom_strip') {
    const stripH = Math.round(height * (isLandscape ? 0.062 : 0.036));
    const stripY = Math.round(height * (isLandscape ? 0.036 : 0.036));
    const tagW = Math.round(Math.max(wordmarkBoxW, width * (isLandscape ? 0.16 : 0.30)));
    headerChromeSvg = `
      <rect x="${padX}" y="${stripY}" width="${width - padX * 2}" height="${stripH}" fill="rgba(8,10,16,0.86)" />
      <rect x="${padX}" y="${stripY}" width="${tagW}" height="${stripH}" fill="${theme.accentColor}" />
      <text x="${padX + Math.round(tagW / 2)}" y="${stripY + Math.round(stripH * 0.66)}" text-anchor="middle"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, sans-serif' : 'Noto Sans Display, sans-serif'}"
            font-size="${wordmarkFontSize}" font-weight="800" fill="#FFFFFF" letter-spacing="${isWordmarkDevanagari ? '0' : '1.1'}">${wordmark}</text>
      <text x="${padX + tagW + 18}" y="${stripY + Math.round(stripH * 0.65)}"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif" font-size="${subFontSize}"
            font-weight="700" fill="#F8FAFC" fill-opacity="0.92">${sourceLineText}</text>
      <text x="${width - padX - 18}" y="${stripY + Math.round(stripH * 0.65)}" text-anchor="end"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif" font-size="${badgeFontSize}"
            font-weight="800" fill="${theme.highlightColor}">${escapeXml(beatLabelCompact)}</text>
      <rect x="${padX}" y="${stripY + stripH - 3}" width="${width - padX * 2}" height="3" fill="${theme.highlightColor}" fill-opacity="0.75" />
    `;
  } else if (headerStyle === 'editorial_minimal') {
    const cleanWmX = padX;
    const ruleY = topY + Math.round(badgeH * 0.95);
    const minBeat = isSplitFrame
      ? `CHAPTER ${String(params.sceneIndex + 1).padStart(2, '0')} / ${String(Math.max(1, params.sceneCount)).padStart(2, '0')}`
      : isHindi
        ? `${String(params.sceneIndex + 1).padStart(2, '0')} / ${String(Math.max(1, params.sceneCount)).padStart(2, '0')}  —  ${roleShort}`
        : `CHAPTER ${String(params.sceneIndex + 1).padStart(2, '0')} / ${String(Math.max(1, params.sceneCount)).padStart(2, '0')}  —  ${roleShort}`;
    headerChromeSvg = `
      <line x1="${padX}" y1="${ruleY}" x2="${width - padX}" y2="${ruleY}" stroke="${theme.highlightColor}" stroke-opacity="0.42" stroke-width="1.2" />
      <rect x="${cleanWmX}" y="${topY + Math.round(badgeH * 0.22)}" width="4" height="${Math.round(badgeH * 0.52)}" rx="1" fill="${theme.highlightColor}" />
      <text x="${cleanWmX + 14}" y="${topY + Math.round(badgeH * 0.65)}"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Sans, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
            font-size="${wordmarkFontSize}" font-weight="800" fill="#FFFDF7" letter-spacing="${isWordmarkDevanagari ? '0' : '1.0'}" filter="url(#softGlow)">${wordmark}</text>
      <text x="${width - padX}" y="${topY + Math.round(badgeH * 0.65)}" text-anchor="end"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif" font-size="${badgeFontSize}"
            font-weight="700" fill="#F1F5F9" fill-opacity="0.95" letter-spacing="${isHindi ? '0' : '1.1'}" filter="url(#softGlow)">${escapeXml(minBeat)}</text>
      <rect x="${padX}" y="${subBoxY}" rx="5" ry="5" width="${subBoxW}" height="${subBoxH}"
            fill="rgba(7,9,15,0.72)" stroke="rgba(255,255,255,0.14)" stroke-width="0.9" />
      <text x="${padX + subPadX}" y="${subBoxY + Math.round(subBoxH * 0.68)}"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
            font-size="${subFontSize}" font-weight="600"
            fill="#F7EBD3" fill-opacity="0.95">${sourceLineText}</text>
    `;
  } else if (headerStyle === 'archival_dossier') {
    const dossierLabel = isSplitFrame
      ? `[FILE // ${String(params.sceneIndex + 1).padStart(2, '0')} OF ${String(Math.max(1, params.sceneCount)).padStart(2, '0')}]`
      : `[CH.${String(params.sceneIndex + 1).padStart(2, '0')} // ${roleShort}]`;
    const dossierBoxW = Math.round(Math.max(badgeFontSize * 6.4, estimateVisualTextWidth(dossierLabel, badgeFontSize, !isSplitFrame && isHindi) + badgeFontSize * 2.0));
    const bracketLen = Math.round(height * 0.018);
    headerChromeSvg = `
      <!-- Archival corner registration marks -->
      <path d="M ${padX - 10} ${topY + bracketLen} L ${padX - 10} ${topY - 8} L ${padX + bracketLen} ${topY - 8}" fill="none" stroke="${theme.highlightColor}" stroke-opacity="0.55" stroke-width="1.4" />
      <path d="M ${width - padX + 10} ${topY + bracketLen} L ${width - padX + 10} ${topY - 8} L ${width - padX - bracketLen} ${topY - 8}" fill="none" stroke="${theme.highlightColor}" stroke-opacity="0.55" stroke-width="1.4" />

      <rect x="${padX}" y="${topY}" width="${wordmarkBoxW}" height="${badgeH}"
            fill="rgba(14,12,10,0.82)" stroke="${theme.highlightColor}" stroke-opacity="0.55" stroke-width="1.3" />
      <text x="${padX + Math.round(wordmarkFontSize * 0.65)}" y="${topY + Math.round(badgeH * 0.67)}"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, sans-serif' : 'Courier New, monospace'}"
            font-size="${wordmarkFontSize}" font-weight="700" fill="#FDE68A" letter-spacing="${isWordmarkDevanagari ? '0' : '1.0'}">${wordmark}</text>

      <rect x="${width - padX - dossierBoxW}" y="${topY}" width="${dossierBoxW}" height="${badgeH}"
            fill="rgba(14,12,10,0.82)" stroke="${theme.accentColor}" stroke-opacity="0.55" stroke-width="1.3" />
      <text x="${width - padX - Math.round(dossierBoxW / 2)}" y="${topY + Math.round(badgeH * 0.66)}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Courier New, monospace" font-size="${badgeFontSize}"
            font-weight="700" fill="#FFF8EA">${escapeXml(dossierLabel)}</text>

      <rect x="${padX}" y="${subBoxY}" width="${subBoxW}" height="${subBoxH}"
            fill="rgba(12,10,9,0.78)" stroke="${theme.highlightColor}" stroke-opacity="0.28" stroke-width="1" />
      <text x="${padX + subPadX}" y="${subBoxY + Math.round(subBoxH * 0.68)}"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
            font-size="${subFontSize}" font-weight="600"
            fill="#FDE68A" fill-opacity="0.92">${sourceLineText}</text>
    `;
  } else if (headerStyle === 'modern_terminal') {
    const stripH = badgeH + 14;
    const stripY = topY - 7;
    headerChromeSvg = `
      <rect x="${padX}" y="${stripY}" width="${width - padX * 2}" height="${stripH}" rx="2" ry="2"
            fill="rgba(5,10,16,0.84)" stroke="${theme.accentColor}" stroke-opacity="0.45" stroke-width="1.1" />
      <rect x="${padX}" y="${stripY}" width="${width - padX * 2}" height="3" fill="${theme.highlightColor}" />
      <text x="${padX + 18}" y="${topY + Math.round(badgeH * 0.66)}"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Sans Display, sans-serif' : 'Noto Sans Display, monospace'}"
            font-size="${wordmarkFontSize}" font-weight="800" fill="#F8FAFC" letter-spacing="${isWordmarkDevanagari ? '0' : '1.3'}">${wordmark}</text>
      <text x="${width - padX - 18}" y="${topY + Math.round(badgeH * 0.66)}" text-anchor="end"
            font-family="Noto Sans Devanagari, Noto Sans Display, monospace" font-size="${badgeFontSize}"
            font-weight="700" fill="${theme.highlightColor}">${escapeXml(beatLabelCompact)}</text>

      <rect x="${padX}" y="${subBoxY + 6}" rx="2" ry="2" width="${subBoxW}" height="${subBoxH}"
            fill="rgba(5,10,16,0.74)" stroke="${theme.highlightColor}" stroke-opacity="0.24" stroke-width="0.9" />
      <text x="${padX + subPadX}" y="${subBoxY + 6 + Math.round(subBoxH * 0.68)}"
            font-family="Noto Sans Devanagari, Noto Sans Display, monospace"
            font-size="${subFontSize}" font-weight="600"
            fill="#E2E8F0">${sourceLineText}</text>
    `;
  } else {
    headerChromeSvg = `
      <!-- Tight Brand Wordmark Badge -->
      <rect x="${padX}" y="${topY}" rx="7" ry="7"
            width="${wordmarkBoxW}" height="${badgeH}"
            fill="rgba(8,10,16,0.72)" stroke="${theme.accentColor}" stroke-opacity="0.58" stroke-width="1.2" />
      <rect x="${accentTickX}" y="${topY + Math.round(badgeH * 0.25)}" width="${accentTickW}" height="${Math.round(badgeH * 0.50)}" rx="2" fill="${theme.highlightColor}" />
      <text x="${wmTextX}" y="${topY + Math.round(badgeH * 0.67)}"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Devanagari, Noto Sans, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
            font-size="${wordmarkFontSize}"
            font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${wordmark}</text>

      <!-- Tight Right Chapter Role Badge -->
      <rect x="${width - padX - chapterBoxW}" y="${topY}" rx="7" ry="7"
            width="${chapterBoxW}" height="${badgeH}"
            fill="rgba(8,10,16,0.70)" stroke="${theme.highlightColor}" stroke-opacity="0.42" stroke-width="1.1" />
      <text x="${width - padX - Math.round(chapterBoxW / 2)}" y="${topY + Math.round(badgeH * 0.66)}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif" font-size="${badgeFontSize}"
            font-weight="700" fill="${theme.highlightColor}" letter-spacing="${isHindi ? '0' : '1.0'}">${escapeXml(beatLabelCompact)}</text>

      <!-- Readable Dark Backing Strip behind Source Attribution -->
      <rect x="${padX}" y="${subBoxY}" rx="5" ry="5" width="${subBoxW}" height="${subBoxH}"
            fill="rgba(7,9,15,0.68)" stroke="rgba(255,255,255,0.12)" stroke-width="0.9" />
      <text x="${padX + subPadX}" y="${subBoxY + Math.round(subBoxH * 0.68)}"
            font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
            font-size="${subFontSize}" font-weight="600"
            fill="#F7EBD3" fill-opacity="0.95" letter-spacing="${isHindi ? '0' : '0.8'}">${sourceLineText}</text>
    `;
  }

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050608" stop-opacity="0.62" />
          <stop offset="18%" stop-color="#050608" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="botScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="60%" stop-color="#050608" stop-opacity="0" />
          <stop offset="80%" stop-color="#050608" stop-opacity="0.45" />
          <stop offset="100%" stop-color="#040507" stop-opacity="0.80" />
        </linearGradient>
        <linearGradient id="goldLine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="${theme.accentColor}" stop-opacity="0" />
          <stop offset="50%" stop-color="${theme.highlightColor}" stop-opacity="0.72" />
          <stop offset="100%" stop-color="${theme.accentColor}" stop-opacity="0" />
        </linearGradient>
        <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000000" flood-opacity="0.85" />
        </filter>
      </defs>

      ${includeScrims ? `
      <rect width="${width}" height="${height}" fill="url(#topScrim)" />
      <rect width="${width}" height="${height}" fill="url(#botScrim)" />
      ` : ''}

      ${headerChromeSvg}

      ${editorialOverlaySvg}

      <!-- Subtle Handle Watermark (suppressed on landscape when top-left brand wordmark badge is already visible) -->
      ${!showCornerWatermark || (isLandscape && showHeaderBadges && headerStyle !== 'bare_cinema') ? '' : isLandscape ? `
      <text x="${width - padX}" y="${footerY}" text-anchor="end"
            font-family="Noto Sans Display, Noto Sans Devanagari, Noto Sans, sans-serif"
            font-size="${footerFontSize}" font-weight="600"
            fill="#F7EFE0" fill-opacity="0.68" letter-spacing="1.4"
            filter="url(#softGlow)">${handle}</text>
      ` : `
      <rect x="${Math.round(width * 0.40)}" y="${footerY - Math.round(height * 0.018)}"
            width="${Math.round(width * 0.20)}" height="1.2" fill="url(#goldLine)" />
      <text x="${Math.round(width * 0.50)}" y="${footerY}" text-anchor="middle"
            font-family="Noto Sans Display, Noto Sans Devanagari, Noto Sans, sans-serif"
            font-size="${footerFontSize}" font-weight="600"
            fill="#F7EFE0" fill-opacity="0.86" letter-spacing="1.6"
            filter="url(#softGlow)">${handle}</text>
      `}

      ${includeProgressBar ? `
      <rect x="${padX}" y="${barY}" width="${barW}" height="3" rx="2" fill="rgba(255,255,255,0.20)" />
      <rect x="${padX}" y="${barY}" width="${Math.max(12, Math.round(barW * progress))}" height="3" rx="2" fill="${theme.highlightColor}" />
      ` : ''}
    </svg>
  `);

  return sharp(svg).png().toBuffer();
}

/**
 * Renders ONLY a single crisp kinetic caption beat with a tightly-fitted dark readability pill.
 * Adapts cleanly to both 16:9 YouTube landscape (lower third) and 9:16 vertical Shorts safe zone.
 */
export async function renderMbCaptionBeatPng(params: {
  text: string;
  secondarySubCaption?: string;
  highlightWords: string[];
  themeId: MBMoodThemeId;
  isHook: boolean;
  captionStyle?: DocCaptionStyle;
  frameMode?: DocFrameMode;
  accentColor?: string;
  highlightColor?: string;
  currencyPolarityMap?: Record<string, FinancialValueSentiment> | Map<string, FinancialValueSentiment>;
  fullContextText?: string;
  brandTheme?: SignatureBrandThemeConfig;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const theme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const captionStyle: DocCaptionStyle = params.captionStyle || 'frosted_pill';
  const isLetterbox = params.frameMode === 'letterbox_239';
  const accentColor = params.accentColor || theme.accentColor;
  const highlightColor = params.highlightColor || theme.highlightColor;

  const highlightSet = new Set(
    (params.highlightWords || []).map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase()).filter(Boolean)
  );
  const cleanText = (params.text || '').replace(/\s+/g, ' ').trim();
  const cleanSub = (params.secondarySubCaption || '').replace(/\s+/g, ' ').trim();
  const showSub = Boolean(cleanSub) && cleanSub.toLowerCase() !== cleanText.toLowerCase();
  const isHindi = /[\u0900-\u097F]/.test(cleanText);
  const maxChars =
    captionStyle === 'minimal_lower'
      ? isLandscape ? 54 : 25
      : isLandscape ? 48 : 22;
  const lines = wrapCaptionLines(cleanText, maxChars).slice(0, isLandscape ? 2 : 3);
  const baseFontScale =
    captionStyle === 'minimal_lower'
      ? isLandscape ? (params.isHook ? 0.036 : 0.033) : 0.043
      : captionStyle === 'cinema_shadow'
        ? isLandscape ? (params.isHook ? 0.048 : 0.043) : 0.052
        : isLandscape ? (params.isHook ? 0.045 : 0.040) : params.isHook ? (lines.length >= 3 ? 0.051 : 0.055) : 0.048;
  const fontSize = Math.round((isLandscape ? height : width) * baseFontScale);
  const lineHeight = Math.round(fontSize * 1.28);
  const subFontSize = Math.round(fontSize * 0.56);
  const subLineGap = showSub ? Math.round(subFontSize * 0.24) : 0;
  const subLineH = showSub ? Math.round(subFontSize * 1.42) + subLineGap : 0;
  const padX = Math.round(width * (isLandscape ? 0.045 : 0.055));

  // Position proportional for 1080p & 720p (16:9 & 9:16), lifting cleanly above 2.39:1 letterbox bar
  const centerYRatio =
    captionStyle === 'minimal_lower'
      ? isLandscape ? (isLetterbox ? 0.822 : 0.895) : 0.76
      : isLandscape
        ? isLetterbox
          ? showSub ? 0.782 : 0.798
          : showSub ? 0.830 : 0.848
        : 0.725;
  const captionCenterY = Math.round(height * centerYRatio);
  const blockH = lines.length * lineHeight + subLineH;
  const topLineBaselineY = Math.round(captionCenterY - blockH / 2 + fontSize * 0.88);
  const subBaselineY = Math.round(topLineBaselineY + lines.length * lineHeight + subLineGap * 0.45);
  const centerX = Math.round(width * 0.50);

  const cleanSubClipped = showSub ? truncateWordSafe(cleanSub, isLandscape ? 72 : 42) : '';
  const subMaxW = showSub ? estimateVisualTextWidth(cleanSubClipped, subFontSize, /[\u0900-\u097F]/.test(cleanSubClipped)) : 0;
  const maxLinePx = Math.max(fontSize * 3, subMaxW, ...lines.map((l) => estimateVisualTextWidth(l, fontSize, isHindi)));
  const padH = Math.round(fontSize * 0.82);
  const padTop = Math.round(fontSize * 0.42);
  const padBot = Math.round(fontSize * (showSub ? 0.44 : 0.34));
  const pillW = Math.min(Math.round(width * (isLandscape ? 0.88 : 0.90)), maxLinePx + padH * 2);
  const pillH = Math.round(blockH + padTop + padBot);
  const pillX = Math.round(centerX - pillW / 2);
  const pillY = Math.round(captionCenterY - blockH / 2 - padTop);

  let bgSvg = '';
  let textSvg = '';
  let subSvg = '';
  const strokeW = Math.max(3, Math.round(fontSize * 0.085));

  const brandCap = params.brandTheme || DEFAULT_SIGNATURE_BRAND_THEME;
  const capFont = brandCap.fontPairSvg;
  const capAccent = brandCap.primaryAccent;
  const polarityCtx = {
    currencyPolarityMap: params.currencyPolarityMap,
    fullContextText: params.fullContextText,
  };
  if (captionStyle === 'cinema_shadow') {
    textSvg = lines
      .map((line, li) => {
        const y = topLineBaselineY + li * lineHeight;
        const tspans = buildSpacedCaptionTspans(line, highlightSet, highlightColor, '#FFFFFF', brandCap, polarityCtx);
        return `<text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
          font-family="${capFont}"
          font-size="${fontSize}" stroke="rgba(0,0,0,0.90)" stroke-width="${Math.max(4, Math.round(fontSize * 0.11))}"
          stroke-linejoin="round" paint-order="stroke fill" filter="url(#textShadow)">${tspans}</text>`;
      })
      .join('\n');
    subSvg = showSub
      ? `<text x="${centerX}" y="${subBaselineY}" text-anchor="middle"
           font-family="${capFont}" font-size="${subFontSize}" font-weight="600"
           fill="#F1F5F9" stroke="rgba(0,0,0,0.85)" stroke-width="3" paint-order="stroke fill">${escapeXml(cleanSubClipped)}</text>`
      : '';
  } else if (captionStyle === 'archival_strip') {
    const stripY = Math.round(captionCenterY - blockH / 2 - padTop);
    const stripH = Math.round(blockH + padTop + padBot);
    bgSvg = `
      <rect x="0" y="${stripY}" width="${width}" height="${stripH}" fill="${brandCap.primaryBg}" fill-opacity="0.88" />
      <rect x="0" y="${stripY}" width="${width}" height="2" fill="${capAccent}" fill-opacity="0.65" />
      <rect x="0" y="${stripY + stripH - 2}" width="${width}" height="2" fill="${capAccent}" fill-opacity="0.45" />
    `;
    textSvg = lines
      .map((line, li) => {
        const y = topLineBaselineY + li * lineHeight;
        const tspans = buildSpacedCaptionTspans(line, highlightSet, capAccent, '#F8F1E2', brandCap, polarityCtx);
        return `<text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
          font-family="${capFont}"
          font-size="${fontSize}" filter="url(#textShadow)">${tspans}</text>`;
      })
      .join('\n');
    subSvg = showSub
      ? `<text x="${centerX}" y="${subBaselineY}" text-anchor="middle"
           font-family="${capFont}" font-size="${subFontSize}" font-weight="600" fill="#E7D8B8">${escapeXml(cleanSubClipped)}</text>`
      : '';
  } else if (captionStyle === 'broadcast_left') {
    const accentW = Math.max(5, Math.round(width * 0.0055));
    const hindiPad = isHindi ? Math.round(fontSize * 0.65) : Math.round(fontSize * 0.25);
    const scaledLinePx = isHindi ? Math.round(maxLinePx * 1.07) : maxLinePx;
    const barW = Math.min(
      Math.round(width * (isLandscape ? 0.86 : 0.90)),
      scaledLinePx + Math.round(padH * 1.45) + accentW + hindiPad
    );
    const barX = padX;
    const barY = Math.round(captionCenterY - blockH / 2 - padTop);
    bgSvg = `
      <rect x="${barX}" y="${barY}" width="${barW}" height="${pillH}" fill="${brandCap.primaryBg}" fill-opacity="0.90" />
      <rect x="${barX}" y="${barY}" width="${accentW}" height="${pillH}" fill="${capAccent}" />
    `;
    const tx = barX + accentW + Math.round(padH * 0.62);
    textSvg = lines
      .map((line, li) => {
        const y = topLineBaselineY + li * lineHeight;
        const tspans = buildSpacedCaptionTspans(line, highlightSet, capAccent, '#FFFFFF', brandCap, polarityCtx);
        return `<text x="${tx}" y="${y}" text-anchor="start" xml:space="preserve"
          font-family="${capFont}"
          font-size="${fontSize}" filter="url(#textShadow)">${tspans}</text>`;
      })
      .join('\n');
    subSvg = showSub
      ? `<text x="${tx}" y="${subBaselineY}" text-anchor="start"
           font-family="${capFont}" font-size="${subFontSize}" font-weight="600" fill="#CBD5E1">${escapeXml(cleanSubClipped)}</text>`
      : '';
  } else if (captionStyle === 'kinetic_highlight') {
    bgSvg = `
      <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${Math.max(6, Math.round(fontSize * 0.14))}"
            fill="${brandCap.primaryBg}" fill-opacity="0.90" stroke="${capAccent}" stroke-opacity="0.72" stroke-width="1.8" />
      <rect x="${pillX}" y="${pillY + pillH - Math.max(3, Math.round(fontSize * 0.09))}" width="${pillW}" height="${Math.max(3, Math.round(fontSize * 0.09))}" fill="${capAccent}" />
    `;
    textSvg = lines
      .map((line, li) => {
        const y = topLineBaselineY + li * lineHeight;
        const tspans = buildSpacedCaptionTspans(line, highlightSet, capAccent, '#FFFFFF', brandCap, polarityCtx);
        return `<text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
          font-family="${capFont}"
          font-size="${fontSize}" stroke="rgba(0,0,0,0.62)" stroke-width="${Math.max(2, Math.round(strokeW * 0.55))}"
          paint-order="stroke fill" filter="url(#textShadow)">${tspans}</text>`;
      })
      .join('\n');
    subSvg = showSub
      ? `<text x="${centerX}" y="${subBaselineY}" text-anchor="middle"
           font-family="${capFont}" font-size="${subFontSize}" font-weight="600" fill="${capAccent}" fill-opacity="0.92">${escapeXml(truncateWordSafe(cleanSub, isLandscape ? 66 : 42))}</text>`
      : '';
  } else if (captionStyle === 'minimal_lower') {
    const slimPadTop = Math.round(fontSize * 0.26);
    const slimPadBot = Math.round(fontSize * 0.22);
    const slimH = Math.round(blockH + slimPadTop + slimPadBot);
    const slimY = Math.round(captionCenterY - blockH / 2 - slimPadTop);
    bgSvg = `<rect x="${pillX}" y="${slimY}" width="${pillW}" height="${slimH}" rx="4" fill="${brandCap.primaryBg}" fill-opacity="0.62" />`;
    textSvg = lines
      .map((line, li) => {
        const y = topLineBaselineY + li * lineHeight;
        const tspans = buildSpacedCaptionTspans(line, highlightSet, capAccent, '#F8FAFC', brandCap, polarityCtx);
        return `<text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
          font-family="${capFont}"
          font-size="${fontSize}" font-weight="600" filter="url(#textShadow)">${tspans}</text>`;
      })
      .join('\n');
    subSvg = showSub
      ? `<text x="${centerX}" y="${subBaselineY}" text-anchor="middle"
           font-family="${capFont}" font-size="${subFontSize}" font-weight="500" fill="#CBD5E1">${escapeXml(cleanSubClipped)}</text>`
      : '';
  } else {
    // frosted_pill (default)
    bgSvg = `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${Math.round(fontSize * 0.34)}" ry="${Math.round(fontSize * 0.34)}"
      fill="${brandCap.primaryBg}" fill-opacity="0.80" stroke="${capAccent}" stroke-opacity="0.38" stroke-width="1.3" />`;
    textSvg = lines
      .map((line, li) => {
        const y = topLineBaselineY + li * lineHeight;
        const tspans = buildSpacedCaptionTspans(line, highlightSet, capAccent, '#FFFBF2', brandCap, polarityCtx);
        return `<text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
          font-family="${capFont}"
          font-size="${fontSize}" letter-spacing="0"
          stroke="rgba(4,5,8,0.88)" stroke-width="${Math.max(4, strokeW)}"
          stroke-linejoin="round" paint-order="stroke fill"
          filter="url(#textShadow)">${tspans}</text>`;
      })
      .join('\n');
    subSvg = showSub
      ? `<text x="${centerX}" y="${subBaselineY}" text-anchor="middle"
           font-family="${capFont}"
           font-size="${subFontSize}" font-weight="600" fill="#E2E8F0" fill-opacity="0.92"
           letter-spacing="0.4">${escapeXml(cleanSubClipped)}</text>`
      : '';
  }

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="textShadow" x="-15%" y="-15%" width="130%" height="145%">
          <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#000000" flood-opacity="0.88" />
        </filter>
      </defs>
      ${bgSvg}
      ${textSvg}
      ${subSvg}
    </svg>
  `);

  return sharp(svg).png().toBuffer();
}

/**
 * Generates a dedicated high-CTR YouTube cover thumbnail:
 * - 16:9 landscape (1920x1080 / 1280x720): Split editorial documentary layout (dark left text panel
 *   with bold headline + brass rule + year badge seamlessly feathered into the crisp photo on the right).
 * - 9:16 vertical (1080x1920): Clean bottom-weighted cover card with tight badges and strong dark scrim.
 */
export async function renderMbCoverThumbnailPng(params: {
  assetPath: string;
  headline: string;
  highlightWords?: string[];
  epic: MBEpic;
  sourceType?: MBSourceType;
  sourceRef?: string;
  yearTag?: string;
  colorScheme?: string;
  subLabel?: string;
  themeId: MBMoodThemeId;
  cropPreset?: MBCropPreset;
  language?: 'hi' | 'hinglish';
  brandWordmark?: string;
  brandHandle?: string;
  layoutVariant?: DocThumbnailVariant;
  episodeSeed?: string;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const baseTheme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const schemeText = (params.colorScheme || '').toLowerCase();
  const accentOverride =
    /crimson|red|scarlet/.test(schemeText)
      ? { accentColor: '#DC2626', highlightColor: '#F87171' }
      : /gold|bullion|amber|brass/.test(schemeText)
        ? { accentColor: '#B8862D', highlightColor: '#F4C96B' }
        : /emerald|green/.test(schemeText)
          ? { accentColor: '#059669', highlightColor: '#34D399' }
          : /cobalt|sapphire|blue/.test(schemeText)
            ? { accentColor: '#2563EB', highlightColor: '#60A5FA' }
            : null;
  const theme = accentOverride ? { ...baseTheme, ...accentOverride } : baseTheme;
  const isHindi = params.language !== 'hinglish';
  const requestedWm = (params.brandWordmark || '').trim();
  const isLegacyWm = !requestedWm || /^(arth\s*rahasya|arth\s*studio|mb\s*rahasya|financial\s*documentary\s*studio)$/i.test(requestedWm);
  const rawWordmark = (isLegacyWm ? MB_BRAND_DEFAULTS.wordmark : requestedWm).toUpperCase().trim();
  const isWordmarkDevanagari = /[\u0900-\u097F]/.test(rawWordmark);
  const handle = escapeXml(
    !params.brandHandle || /^(arth\s*rahasya|financial\s*documentary\s*studio)$/i.test(params.brandHandle.trim())
      ? MB_BRAND_DEFAULTS.handle
      : params.brandHandle
  );
  const epicLabel = isHindi ? MB_EPIC_LABELS_HI[params.epic] : MB_EPIC_LABELS[params.epic].toUpperCase();
  const yearTag = (params.yearTag || '').trim();
  const cleanHeadline = (params.headline || '').replace(/\s+/g, ' ').trim();
  const highlightSet = new Set(
    (params.highlightWords || []).map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase()).filter(Boolean)
  );

  const cropSpec = MB_CROP_PRESETS[(params.cropPreset || 'full') as MBCropPreset] || MB_CROP_PRESETS.full;
  const scale = Math.max(1.0, Math.min(1.18, cropSpec.zoom));
  const scaledW = Math.round(width * scale);
  const scaledH = Math.round(height * scale);
  const left = Math.max(0, Math.min(scaledW - width, Math.round((scaledW - width) * (isLandscape ? 0.72 : cropSpec.gravityX))));
  const top = Math.max(0, Math.min(scaledH - height, Math.round((scaledH - height) * cropSpec.gravityY)));

  const baseBuf = await sharp(params.assetPath)
    .resize(scaledW, scaledH, { fit: 'cover', position: isLandscape ? 'right' : 'center', kernel: 'lanczos3' })
    .extract({ left, top, width, height })
    .linear(1.12, -8)
    .modulate({ saturation: 1.15, brightness: 0.96 })
    .sharpen({ sigma: 0.9, m1: 0.75, m2: 1.7 })
    .toBuffer();

  if (isLandscape) {
    const thumbVariants: DocThumbnailVariant[] = [
      'split_editorial',
      'centered_impact',
      'dossier_frame',
      'bold_headline_top',
      'crimson_diagonal',
      'cinema_letterbox',
    ];
    const seedStr = params.episodeSeed || `${params.epic}:${cleanHeadline}`;
    let seedHash = 0;
    for (let i = 0; i < seedStr.length; i++) {
      seedHash = (seedHash * 31 + seedStr.charCodeAt(i)) >>> 0;
    }
    const layoutVariant = params.layoutVariant || thumbVariants[seedHash % thumbVariants.length];

    const padX = Math.round(width * 0.055);
    const topY = Math.round(height * 0.085);
    const wmFont = Math.round(height * (rawWordmark.length > 20 ? 0.023 : 0.030));
    const wmH = Math.round(wmFont * 1.86);
    const wmW = estimateWordmarkBoxWidth(rawWordmark, wmFont, isWordmarkDevanagari);
    const tickW = Math.max(4, Math.round(wmFont * 0.14));
    const eyebrowText = escapeXml(yearTag ? `${epicLabel}  •  ${yearTag}` : epicLabel);

    const rawHandle = (
      !params.brandHandle || /^(arth\s*rahasya|financial\s*documentary\s*studio)$/i.test(params.brandHandle.trim())
        ? MB_BRAND_DEFAULTS.handle
        : params.brandHandle
    ).trim();
    const isDuplicateBrand =
      rawHandle.replace(/^@+/, '').trim().toLowerCase() === rawWordmark.replace(/^@+/, '').trim().toLowerCase();
    const rawSubLabel = (params.subLabel || '').trim();
    // Avoid printing raw uncapitalized Hinglish slug phrases on thumbnails
    const looksRawHinglishSlug =
      rawSubLabel.length > 0 &&
      !/[\u0900-\u097F]/.test(rawSubLabel) &&
      /\b(mein|ka|ki|ke|hain|hua|kya|kaise|kyun|ghanton|crore|lakh)\b/.test(rawSubLabel);
    const cleanedSubLabel =
      rawSubLabel && !looksRawHinglishSlug
        ? rawSubLabel
        : '';
    const footerLabel = escapeXml(
      cleanedSubLabel ||
        (isDuplicateBrand
          ? isHindi
            ? 'सच्ची आर्थिक कहानी • पूर्ण विश्लेषण'
            : 'TRUE FINANCIAL CASE STUDY'
          : rawHandle)
    );

    const buildHeadlineLines = (anchorX: number, align: 'start' | 'middle', startY: number, lines: string[], fontSize: number, lineHeight: number) =>
      lines
        .map((line, idx) => {
          const y = startY + idx * lineHeight;
          const tspans = buildSpacedCaptionTspans(line, highlightSet, theme.highlightColor, '#FFFDF7');
          return `
            <text x="${anchorX}" y="${y}" text-anchor="${align}" xml:space="preserve"
                  font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
                  font-size="${fontSize}" letter-spacing="0"
                  stroke="rgba(5,7,12,0.88)" stroke-width="${Math.max(6, Math.round(fontSize * 0.08))}"
                  stroke-linejoin="round" paint-order="stroke fill"
                  filter="url(#thumbShadow)">${tspans}</text>
          `;
        })
        .join('\n');

    let svgMarkup: string;

    if (layoutVariant === 'centered_impact') {
      const lines = wrapCaptionLines(cleanHeadline, 20).slice(0, 3);
      const fontSize = Math.round(height * (lines.length >= 3 ? 0.095 : 0.112));
      const lineHeight = Math.round(fontSize * 1.20);
      const blockH = lines.length * lineHeight;
      const startY = Math.round(height * 0.57) - Math.round(blockH / 2) + Math.round(fontSize * 0.85);
      const kickerY = startY - Math.round(fontSize * 1.38);
      const centerX = Math.round(width * 0.5);
      const ruleY = startY + (lines.length - 1) * lineHeight + Math.round(fontSize * 0.48);

      svgMarkup = `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="centerGlow" cx="50%" cy="50%" r="68%">
              <stop offset="0%" stop-color="#070A12" stop-opacity="0.72" />
              <stop offset="65%" stop-color="#070A12" stop-opacity="0.80" />
              <stop offset="100%" stop-color="#040509" stop-opacity="0.94" />
            </radialGradient>
            <filter id="thumbShadow" x="-15%" y="-15%" width="130%" height="145%">
              <feDropShadow dx="0" dy="6" stdDeviation="12" flood-color="#000000" flood-opacity="0.92" />
            </filter>
          </defs>
          <rect width="${width}" height="${height}" fill="url(#centerGlow)" />
          <rect x="0" y="0" width="${width}" height="10" fill="${theme.accentColor}" />
          <rect x="0" y="${height - 10}" width="${width}" height="10" fill="${theme.accentColor}" />

          <rect x="${centerX - Math.round(wmW / 2)}" y="${Math.round(height * 0.09)}" rx="8" ry="8" width="${wmW}" height="${wmH}"
                fill="rgba(12,16,28,0.88)" stroke="${theme.highlightColor}" stroke-opacity="0.72" stroke-width="1.6" />
          <rect x="${centerX - Math.round(wmW / 2) + Math.round(wmFont * 0.56)}" y="${Math.round(height * 0.09) + Math.round(wmH * 0.25)}" width="${tickW}" height="${Math.round(wmH * 0.50)}" rx="2" fill="${theme.highlightColor}" />
          <text x="${centerX - Math.round(wmW / 2) + Math.round(wmFont * 0.56) + tickW + Math.round(wmFont * 0.44)}" y="${Math.round(height * 0.09) + Math.round(wmH * 0.67)}"
                font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Display, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
                font-size="${wmFont}" font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>

          <text x="${centerX}" y="${kickerY}" text-anchor="middle"
                font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
                font-size="${Math.round(height * 0.032)}" font-weight="700"
                fill="${theme.highlightColor}" letter-spacing="${isHindi ? '0' : '1.8'}">${eyebrowText}</text>

          ${buildHeadlineLines(centerX, 'middle', startY, lines, fontSize, lineHeight)}

          <rect x="${centerX - Math.round(width * 0.09)}" y="${ruleY}" width="${Math.round(width * 0.18)}" height="6" rx="3" fill="${theme.highlightColor}" />
          <text x="${centerX}" y="${ruleY + Math.round(height * 0.062)}" text-anchor="middle"
                font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
                font-size="${Math.round(height * 0.028)}" font-weight="700"
                fill="#F1F5F9" fill-opacity="0.94" letter-spacing="${isHindi && isDuplicateBrand ? '0' : '1.6'}">${footerLabel}</text>
        </svg>
      `;
    } else if (layoutVariant === 'dossier_frame') {
      const lines = wrapCaptionLines(cleanHeadline, 22).slice(0, 2);
      const fontSize = Math.round(height * (lines.length >= 2 ? 0.092 : 0.106));
      const lineHeight = Math.round(fontSize * 1.22);
      const startY = Math.round(height * 0.72);
      const framePad = Math.round(height * 0.042);
      const stampText = escapeXml(yearTag || 'CASE FILE');
      const stampW = Math.max(190, Math.round(stampText.length * height * 0.024 + 54));

      svgMarkup = `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="dossierBot" x1="0" y1="0" x2="0" y2="1">
              <stop offset="28%" stop-color="#06080E" stop-opacity="0.08" />
              <stop offset="56%" stop-color="#06080E" stop-opacity="0.72" />
              <stop offset="100%" stop-color="#05070B" stop-opacity="0.96" />
            </linearGradient>
            <filter id="thumbShadow" x="-15%" y="-15%" width="130%" height="145%">
              <feDropShadow dx="0" dy="5" stdDeviation="10" flood-color="#000000" flood-opacity="0.9" />
            </filter>
          </defs>
          <rect width="${width}" height="${height}" fill="url(#dossierBot)" />
          <rect x="${framePad}" y="${framePad}" width="${width - framePad * 2}" height="${height - framePad * 2}"
                fill="none" stroke="${theme.highlightColor}" stroke-opacity="0.58" stroke-width="3" rx="6" />
          <rect x="${padX + 12}" y="${topY}" rx="6" ry="6" width="${wmW}" height="${wmH}"
                fill="rgba(10,14,24,0.90)" stroke="${theme.highlightColor}" stroke-opacity="0.70" stroke-width="1.5" />
          <rect x="${padX + 12 + Math.round(wmFont * 0.56)}" y="${topY + Math.round(wmH * 0.25)}" width="${tickW}" height="${Math.round(wmH * 0.50)}" rx="2" fill="${theme.highlightColor}" />
          <text x="${padX + 12 + Math.round(wmFont * 0.56) + tickW + Math.round(wmFont * 0.44)}" y="${topY + Math.round(wmH * 0.67)}"
                font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Display, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
                font-size="${wmFont}" font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>

          <!-- Top-Right Archival Stamp -->
          <rect x="${width - framePad - 26 - stampW}" y="${topY}" width="${stampW}" height="${wmH}" rx="4"
                fill="${theme.accentColor}" fill-opacity="0.92" />
          <text x="${width - framePad - 26 - Math.round(stampW / 2)}" y="${topY + Math.round(wmH * 0.66)}" text-anchor="middle"
                font-family="Noto Sans Display, Noto Sans, sans-serif" font-size="${wmFont}" font-weight="800"
                fill="#FFFDF7" letter-spacing="1.8">${stampText}</text>

          <rect x="${padX + 12}" y="${startY - Math.round(fontSize * 1.56)}" width="10" height="${Math.round(fontSize * 0.34)}" fill="${theme.highlightColor}" />
          <text x="${padX + 34}" y="${startY - Math.round(fontSize * 1.28)}" text-anchor="start"
                font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
                font-size="${Math.round(height * 0.030)}" font-weight="700"
                fill="${theme.highlightColor}">${eyebrowText}</text>

          ${buildHeadlineLines(padX + 12, 'start', startY, lines, fontSize, lineHeight)}

          <text x="${padX + 12}" y="${height - framePad - 24}" text-anchor="start"
                font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
                font-size="${Math.round(height * 0.025)}" font-weight="700"
                fill="#CBD5E1" letter-spacing="${isHindi && isDuplicateBrand ? '0' : '1.4'}">${footerLabel}</text>
        </svg>
      `;
    } else if (layoutVariant === 'bold_headline_top') {
      const lines = wrapCaptionLines(cleanHeadline, 22).slice(0, 2);
      const fontSize = Math.round(height * (lines.length >= 2 ? 0.092 : 0.108));
      const lineHeight = Math.round(fontSize * 1.24);
      const startY = Math.round(height * 0.295);
      const barBottomY = startY + (lines.length - 1) * lineHeight + Math.round(fontSize * 0.56);

      svgMarkup = `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="topBand" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#060810" stop-opacity="0.97" />
              <stop offset="46%" stop-color="#060810" stop-opacity="0.88" />
              <stop offset="72%" stop-color="#060810" stop-opacity="0.18" />
              <stop offset="100%" stop-color="#060810" stop-opacity="0.30" />
            </linearGradient>
            <filter id="thumbShadow" x="-15%" y="-15%" width="130%" height="145%">
              <feDropShadow dx="0" dy="5" stdDeviation="10" flood-color="#000000" flood-opacity="0.88" />
            </filter>
          </defs>
          <rect width="${width}" height="${height}" fill="url(#topBand)" />
          <rect x="0" y="0" width="${width}" height="12" fill="${theme.highlightColor}" />

          <text x="${padX}" y="${Math.round(height * 0.125)}" text-anchor="start"
                font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
                font-size="${Math.round(height * 0.030)}" font-weight="700"
                fill="${theme.highlightColor}" letter-spacing="${isHindi ? '0' : '1.4'}">${eyebrowText}</text>

          ${buildHeadlineLines(padX, 'start', startY, lines, fontSize, lineHeight)}

          <rect x="${padX}" y="${barBottomY}" width="${Math.round(width * 0.22)}" height="6" rx="3" fill="${theme.accentColor}" />

          <!-- Bottom Corner Brand Pill & Footer -->
          <rect x="${padX}" y="${height - Math.round(height * 0.12)}" rx="8" ry="8" width="${wmW}" height="${wmH}"
                fill="rgba(10,14,24,0.88)" stroke="${theme.highlightColor}" stroke-opacity="0.65" stroke-width="1.6" />
          <rect x="${padX + Math.round(wmFont * 0.56)}" y="${height - Math.round(height * 0.12) + Math.round(wmH * 0.25)}" width="${tickW}" height="${Math.round(wmH * 0.50)}" rx="2" fill="${theme.highlightColor}" />
          <text x="${padX + Math.round(wmFont * 0.56) + tickW + Math.round(wmFont * 0.44)}" y="${height - Math.round(height * 0.12) + Math.round(wmH * 0.67)}"
                font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Display, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
                font-size="${wmFont}" font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>
          <text x="${width - padX}" y="${height - Math.round(height * 0.072)}" text-anchor="end"
                font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
                font-size="${Math.round(height * 0.026)}" font-weight="700"
                fill="#F8FAFC" fill-opacity="0.95" filter="url(#thumbShadow)">${footerLabel}</text>
        </svg>
      `;
    } else if (layoutVariant === 'crimson_diagonal') {
      const lines = wrapCaptionLines(cleanHeadline, 18).slice(0, 3);
      const fontSize = Math.round(height * (lines.length >= 3 ? 0.088 : 0.104));
      const lineHeight = Math.round(fontSize * 1.20);
      const startY = Math.round(height * 0.44);
      const diagColor = /crimson|red/i.test(params.colorScheme || '') ? '#991B1B' : theme.accentColor;

      svgMarkup = `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="diagFade" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#07090F" stop-opacity="0.98" />
              <stop offset="38%" stop-color="#07090F" stop-opacity="0.95" />
              <stop offset="56%" stop-color="#07090F" stop-opacity="0.58" />
              <stop offset="72%" stop-color="#07090F" stop-opacity="0.06" />
              <stop offset="100%" stop-color="#07090F" stop-opacity="0.02" />
            </linearGradient>
            <filter id="thumbShadow" x="-15%" y="-15%" width="130%" height="145%">
              <feDropShadow dx="0" dy="6" stdDeviation="11" flood-color="#000000" flood-opacity="0.92" />
            </filter>
          </defs>
          <rect width="${width}" height="${height}" fill="url(#diagFade)" />
          <rect x="0" y="0" width="12" height="${height}" fill="${diagColor}" />
          <rect x="${padX}" y="${topY}" rx="4" width="${wmW}" height="${wmH}" fill="${diagColor}" />
          <text x="${padX + Math.round(wmW / 2)}" y="${topY + Math.round(wmH * 0.67)}" text-anchor="middle"
                font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, sans-serif' : 'Noto Sans Display, sans-serif'}"
                font-size="${wmFont}" font-weight="800" fill="#FFFFFF" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>
          <text x="${padX}" y="${startY - Math.round(fontSize * 1.40)}" text-anchor="start"
                font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif" font-size="${Math.round(height * 0.030)}"
                font-weight="800" fill="${theme.highlightColor}">${eyebrowText}</text>
          ${buildHeadlineLines(padX, 'start', startY, lines, fontSize, lineHeight)}
          <rect x="${padX}" y="${startY + (lines.length - 1) * lineHeight + Math.round(fontSize * 0.52)}" width="${Math.round(width * 0.14)}" height="5" rx="2.5" fill="${diagColor}" />
          <text x="${padX}" y="${height - Math.round(height * 0.075)}" text-anchor="start"
                font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif" font-size="${Math.round(height * 0.025)}"
                font-weight="700" fill="#E2E8F0">${footerLabel}</text>
        </svg>
      `;
    } else if (layoutVariant === 'cinema_letterbox') {
      const barH = Math.round(height * 0.12);
      const lines = wrapCaptionLines(cleanHeadline, 24).slice(0, 2);
      const fontSize = Math.round(height * (lines.length >= 2 ? 0.090 : 0.106));
      const lineHeight = Math.round(fontSize * 1.20);
      const centerX = Math.round(width / 2);
      const startY = Math.round(height * 0.56) - Math.round(((lines.length - 1) * lineHeight) / 2);

      svgMarkup = `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="cinVig" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#05070B" stop-opacity="0.38" />
              <stop offset="50%" stop-color="#05070B" stop-opacity="0.62" />
              <stop offset="100%" stop-color="#05070B" stop-opacity="0.45" />
            </linearGradient>
            <linearGradient id="cinSideFade" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#05080F" stop-opacity="0.72" />
              <stop offset="35%" stop-color="#05080F" stop-opacity="0.48" />
              <stop offset="68%" stop-color="#05080F" stop-opacity="0.16" />
              <stop offset="100%" stop-color="#05080F" stop-opacity="0.0" />
            </linearGradient>
            <filter id="thumbShadow" x="-15%" y="-15%" width="130%" height="145%">
              <feDropShadow dx="0" dy="6" stdDeviation="12" flood-color="#000000" flood-opacity="0.92" />
            </filter>
          </defs>
          <rect width="${width}" height="${height}" fill="url(#cinVig)" />
          <rect width="${width}" height="${height}" fill="url(#cinSideFade)" />
          <rect x="0" y="0" width="${width}" height="${barH}" fill="#000000" />
          <rect x="0" y="${height - barH}" width="${width}" height="${barH}" fill="#000000" />
          <text x="${centerX}" y="${Math.round(barH * 0.62)}" text-anchor="middle"
                font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, sans-serif' : 'Noto Sans Display, sans-serif'}"
                font-size="${wmFont}" font-weight="800" fill="${theme.highlightColor}" letter-spacing="${isWordmarkDevanagari ? '0' : '2.2'}">${escapeXml(rawWordmark)}${yearTag ? `  •  ${escapeXml(yearTag)}` : ''}</text>
          ${buildHeadlineLines(centerX, 'middle', startY, lines, fontSize, lineHeight)}
          <text x="${centerX}" y="${height - Math.round(barH * 0.36)}" text-anchor="middle"
                font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif" font-size="${Math.round(height * 0.025)}"
                font-weight="700" fill="#CBD5E1" letter-spacing="1.4">${footerLabel}</text>
        </svg>
      `;
    } else {
      const lines = wrapCaptionLines(cleanHeadline, 18).slice(0, 3);
      const fontSize = Math.round(height * (lines.length >= 3 ? 0.088 : 0.102));
      const lineHeight = Math.round(fontSize * 1.24);
      const blockH = lines.length * lineHeight;
      const headlineStartY = Math.round(height * 0.58) - Math.round(blockH / 2) + Math.round(fontSize * 0.85);
      const kickerY = headlineStartY - Math.round(fontSize * 1.42);
      const ruleY = headlineStartY + (lines.length - 1) * lineHeight + Math.round(fontSize * 0.52);

      svgMarkup = `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="leftSplit" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#070A12" stop-opacity="0.97" />
              <stop offset="38%" stop-color="#090D18" stop-opacity="0.92" />
              <stop offset="60%" stop-color="#090D18" stop-opacity="0.60" />
              <stop offset="80%" stop-color="#090D18" stop-opacity="0.12" />
              <stop offset="100%" stop-color="#090D18" stop-opacity="0.06" />
            </linearGradient>
            <linearGradient id="edgeBottom" x1="0" y1="0" x2="0" y2="1">
              <stop offset="72%" stop-color="#05070C" stop-opacity="0" />
              <stop offset="100%" stop-color="#05070C" stop-opacity="0.72" />
            </linearGradient>
            <filter id="thumbShadow" x="-15%" y="-15%" width="130%" height="145%">
              <feDropShadow dx="0" dy="5" stdDeviation="10" flood-color="#000000" flood-opacity="0.88" />
            </filter>
          </defs>
          <rect width="${width}" height="${height}" fill="url(#leftSplit)" />
          <rect width="${width}" height="${height}" fill="url(#edgeBottom)" />
          <rect x="0" y="0" width="12" height="${height}" fill="${theme.accentColor}" />

          <rect x="${padX}" y="${topY}" rx="8" ry="8" width="${wmW}" height="${wmH}"
                fill="rgba(12,16,28,0.88)" stroke="${theme.highlightColor}" stroke-opacity="0.65" stroke-width="1.6" />
          <rect x="${padX + Math.round(wmFont * 0.56)}" y="${topY + Math.round(wmH * 0.25)}" width="${tickW}" height="${Math.round(wmH * 0.50)}" rx="2" fill="${theme.highlightColor}" />
          <text x="${padX + Math.round(wmFont * 0.56) + tickW + Math.round(wmFont * 0.44)}" y="${topY + Math.round(wmH * 0.67)}"
                font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Display, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
                font-size="${wmFont}" font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>

          <text x="${padX}" y="${kickerY}" text-anchor="start"
                font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
                font-size="${Math.round(height * 0.030)}" font-weight="700"
                fill="${theme.highlightColor}" letter-spacing="${isHindi ? '0' : '1.4'}">${eyebrowText}</text>

          ${buildHeadlineLines(padX, 'start', headlineStartY, lines, fontSize, lineHeight)}

          <rect x="${padX}" y="${ruleY}" width="${Math.round(width * 0.14)}" height="5" rx="2.5" fill="${theme.highlightColor}" />
          <text x="${padX}" y="${ruleY + Math.round(height * 0.056)}" text-anchor="start"
                font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
                font-size="${Math.round(height * 0.026)}" font-weight="700"
                fill="#E2E8F0" fill-opacity="0.92" letter-spacing="${isHindi && isDuplicateBrand ? '0' : '1.4'}">${footerLabel}</text>
        </svg>
      `;
    }

    // Keep centered portraits cleanly visible on the right side for left-heavy split/diagonal covers
    let composedBase = baseBuf;
    if (layoutVariant === 'crimson_diagonal' || layoutVariant === 'split_editorial') {
      const rightPanelW = Math.round(width * 0.62);
      const rightPhoto = await sharp(params.assetPath)
        .resize(rightPanelW, height, { fit: 'cover', position: 'attention', kernel: 'lanczos3' })
        .linear(1.12, -8)
        .modulate({ saturation: 1.15, brightness: 0.96 })
        .sharpen({ sigma: 0.9, m1: 0.75, m2: 1.7 })
        .toBuffer();
      composedBase = await sharp({
        create: { width, height, channels: 4, background: { r: 7, g: 9, b: 15, alpha: 1 } },
      })
        .composite([{ input: rightPhoto, top: 0, left: width - rightPanelW }])
        .toBuffer();
    }

    return sharp(composedBase)
      .composite([{ input: Buffer.from(svgMarkup), top: 0, left: 0 }])
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();
  }

  // 9:16 Vertical Cover Fallback
  const srcRaw = isHindi ? formatCompactSourceLabel(params.sourceType, params.sourceRef, true, 40) : '';
  const kickerText = escapeXml(srcRaw ? `${epicLabel}  •  ${srcRaw}` : epicLabel);
  const lines = wrapCaptionLines(cleanHeadline, 16).slice(0, 3);
  const fontSize = Math.round(width * (lines.length >= 3 ? 0.070 : 0.078));
  const lineHeight = Math.round(fontSize * 1.24);
  const centerX = Math.round(width * 0.50);
  const headlineBlockH = lines.length * lineHeight;
  const headlineStartY = Math.round(height * 0.74) - Math.round((headlineBlockH - lineHeight) / 2);

  const headlineSvg = lines
    .map((line, idx) => {
      const y = headlineStartY + idx * lineHeight;
      const tspans = buildSpacedCaptionTspans(line, highlightSet, theme.highlightColor, '#FFFBF2');
      return `
        <text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
              font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
              font-size="${fontSize}" letter-spacing="0"
              stroke="rgba(4,3,2,0.92)" stroke-width="${Math.max(8, Math.round(fontSize * 0.12))}"
              stroke-linejoin="round" paint-order="stroke fill"
              filter="url(#heroShadow)">${tspans}</text>
      `;
    })
    .join('\n');

  const padX = Math.round(width * 0.06);
  const topY = Math.round(height * 0.055);
  const badgeH = Math.round(height * 0.034);
  const wmFont = Math.round(width * (rawWordmark.length > 20 ? 0.020 : 0.026));
  const wmBoxW = estimateWordmarkBoxWidth(rawWordmark, wmFont, isWordmarkDevanagari);
  const kickerY = headlineStartY - Math.round(fontSize * 1.44);

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="covTop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050608" stop-opacity="0.65" />
          <stop offset="18%" stop-color="#050608" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="covBot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="44%" stop-color="#050608" stop-opacity="0" />
          <stop offset="68%" stop-color="#050608" stop-opacity="0.68" />
          <stop offset="100%" stop-color="#040507" stop-opacity="0.92" />
        </linearGradient>
        <filter id="heroShadow" x="-15%" y="-15%" width="130%" height="145%">
          <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.94" />
        </filter>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#covTop)" />
      <rect width="${width}" height="${height}" fill="url(#covBot)" />

      <rect x="${padX}" y="${topY}" rx="9" ry="9" width="${wmBoxW}" height="${badgeH}"
            fill="rgba(8,10,16,0.74)" stroke="${theme.highlightColor}" stroke-opacity="0.60" stroke-width="1.5" />
      <rect x="${padX + 14}" y="${topY + Math.round(badgeH * 0.26)}" width="4" height="${Math.round(badgeH * 0.48)}" rx="2" fill="${theme.highlightColor}" />
      <text x="${padX + 30}" y="${topY + Math.round(badgeH * 0.68)}"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Display, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
            font-size="${wmFont}" font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>

      <text x="${centerX}" y="${kickerY}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
            font-size="${Math.round(width * 0.023)}" font-weight="700"
            fill="${theme.highlightColor}" filter="url(#heroShadow)">${kickerText}</text>

      ${headlineSvg}

      <text x="${centerX}" y="${Math.round(height * 0.885)}" text-anchor="middle"
            font-family="Noto Sans Display, Noto Sans, sans-serif"
            font-size="${Math.round(width * 0.024)}" font-weight="700"
            fill="#F7EFE0" fill-opacity="0.90" letter-spacing="2.0"
            filter="url(#heroShadow)">${handle}</text>
    </svg>
  `);

  return sharp(baseBuf)
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

/**
 * Combined locked overlay PNG (chrome + caption) used for instant static previews.
 */
export async function renderMbCaptionOverlayPng(params: {
  scene: MBSceneBeat;
  epic: MBEpic;
  pillar: MBPillar;
  themeId: MBMoodThemeId;
  sceneCount: number;
  language?: 'hi' | 'hinglish';
  sourceType?: MBSourceType;
  sourceRef?: string;
  width?: number;
  height?: number;
  brandWordmark?: string;
  brandHandle?: string;
  hudVariant?: MBHudVariant;
  excludeLowerThird?: boolean;
}): Promise<Buffer> {
  const width = params.width || 1080;
  const height = params.height || 1920;
  const resolvedTheme =
    MB_MOOD_THEMES[params.scene.moodTheme]?.id || MB_MOOD_THEMES[params.themeId]?.id || 'wallstreet_obsidian';
  const isHook = params.scene.sceneIndex === 0 || params.scene.role === 'hook';

  const [chromeBuf, captionBuf] = await Promise.all([
    renderMbChromeOverlayPng({
      sceneIndex: params.scene.sceneIndex,
      role: params.scene.role,
      epic: params.epic,
      pillar: params.pillar,
      themeId: resolvedTheme,
      sceneCount: params.sceneCount,
      language: params.language,
      sourceType: params.sourceType,
      sourceRef: params.sourceRef,
      overlays: params.scene.overlays,
      width,
      height,
      brandWordmark: params.brandWordmark,
      brandHandle: params.brandHandle,
      hudVariant: params.hudVariant,
      excludeLowerThird: params.excludeLowerThird,
    }),
    renderMbCaptionBeatPng({
      text: params.scene.onScreenCaption || params.scene.narrationLine || '',
      secondarySubCaption:
        params.language !== 'hinglish' ? params.scene.onScreenCaptionHinglish : undefined,
      highlightWords: params.scene.captionHighlightWords || [],
      themeId: resolvedTheme,
      isHook,
      width,
      height,
    }),
  ]);

  return sharp(chromeBuf)
    .composite([{ input: captionBuf, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

/**
 * Generates a VERTICALLY SEAMLESS double-height ember/dust sprite (width x 2*height)
 * so scrolling y = -mod(t*speed, height) loops forever with ZERO gap or pop seam!
 */
export async function renderMbEmberTilePng(
  width = 1080,
  height = 1920,
  color = '#FBBF24',
  seed = 7,
  layer: 'far' | 'near' = 'far'
): Promise<Buffer> {
  const count = layer === 'far' ? 30 : 14;
  const circles: string[] = [];
  for (let i = 0; i < count; i++) {
    const h = Math.sin(seed * 41.3 + i * 29.7) * 43758.5453;
    const fx = h - Math.floor(h);
    const h2 = Math.sin(seed * 23.1 + i * 53.9) * 29431.1234;
    const fy = h2 - Math.floor(h2);
    const cx = Math.round(fx * width);
    const cy = Math.round(fy * height);
    const r =
      layer === 'near'
        ? (i % 3 === 0 ? 7.5 : 4.8).toFixed(1)
        : (i % 5 === 0 ? 4.2 : i % 3 === 0 ? 2.8 : 1.7).toFixed(1);
    const opacity =
      layer === 'near'
        ? (i % 3 === 0 ? 0.24 : 0.16).toFixed(2)
        : (i % 5 === 0 ? 0.36 : i % 3 === 0 ? 0.25 : 0.16).toFixed(2);
    // Duplicate particle at y and y + height for mathematically seamless vertical wrap!
    circles.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="${opacity}" />`);
    circles.push(`<circle cx="${cx}" cy="${cy + height}" r="${r}" fill="${color}" fill-opacity="${opacity}" />`);
  }
  const blurSigma = layer === 'near' ? 3.8 : 1.8;
  const svg = Buffer.from(`
    <svg width="${width}" height="${height * 2}" viewBox="0 0 ${width} ${height * 2}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="emberBlur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="${blurSigma}" />
        </filter>
      </defs>
      <g filter="url(#emberBlur)">
        ${circles.join('')}
      </g>
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

export async function renderMbEmberLayerPng(width = 1080, height = 1920, color = '#FBBF24', seed = 7): Promise<Buffer> {
  return renderMbEmberTilePng(width, height, color, seed, 'far');
}

/**
 * Renders a full-bleed 9:16 preview PNG matching the exact composited video frame (art + locked overlay).
 */
export async function renderMbSceneFramePng(params: {
  scene: MBSceneBeat;
  assetPath: string;
  epic: MBEpic;
  pillar: MBPillar;
  themeId: MBMoodThemeId;
  sceneCount: number;
  language?: 'hi' | 'hinglish';
  sourceType?: MBSourceType;
  sourceRef?: string;
  width?: number;
  height?: number;
  brandWordmark?: string;
  brandHandle?: string;
  hudVariant?: MBHudVariant;
}): Promise<Buffer> {
  const width = params.width || 1080;
  const height = params.height || 1920;
  const [backdrop, overlay] = await Promise.all([
    renderMbArtBackdropPng({
      assetPath: params.assetPath,
      cropPreset: params.scene.cropPreset,
      moodTheme: params.scene.moodTheme || params.themeId,
      width,
      height,
      oversample: 1,
    }),
    renderMbCaptionOverlayPng({
      scene: params.scene,
      epic: params.epic,
      pillar: params.pillar,
      themeId: params.themeId,
      sceneCount: params.sceneCount,
      language: params.language,
      sourceType: params.sourceType,
      sourceRef: params.sourceRef,
      width,
      height,
      brandWordmark: params.brandWordmark,
      brandHandle: params.brandHandle,
      hudVariant: params.hudVariant,
    }),
  ]);

  return sharp(backdrop)
    .composite([{ input: overlay, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

/**
 * Lightweight zero-dependency pixel heuristic to detect AI-baked headline text on the left panel
 * of a landscape thumbnail background image. Printed typography creates sharp, high-contrast
 * bright/dark horizontal transitions clustered in rows against dark negative space.
 */
export async function detectImageTextOnLeftPanel(
  imagePath: string
): Promise<{ likelyHasBakedText: boolean; edgeDensity: number; strongRows: number }> {
  try {
    const w = 320;
    const h = 180;
    const { data, info } = await sharp(imagePath)
      .resize(w, h, { fit: 'cover', position: 'center' })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const leftMaxX = Math.floor(info.width * 0.48);
    const yStart = Math.floor(info.height * 0.16);
    const yEnd = Math.floor(info.height * 0.84);

    let totalSamples = 0;
    let sharpEdges = 0;
    let strongRows = 0;

    for (let y = yStart; y < yEnd; y++) {
      let rowEdges = 0;
      const rowOffset = y * info.width;
      for (let x = 8; x < leftMaxX - 1; x++) {
        const a = data[rowOffset + x];
        const b = data[rowOffset + x + 1];
        const diff = Math.abs(b - a);
        totalSamples += 1;
        if (diff >= 55) {
          sharpEdges += 1;
          rowEdges += 1;
        }
      }
      // Lines of baked text consistently produce >= 14 sharp horizontal glyph edges per scanline across many stacked rows
      if (rowEdges >= 14) strongRows += 1;
    }

    const edgeDensity = totalSamples > 0 ? Math.round((sharpEdges / totalSamples) * 10000) / 10000 : 0;
    const likelyHasBakedText = strongRows >= 48 && edgeDensity >= 0.14;
    return { likelyHasBakedText, edgeDensity, strongRows };
  } catch {
    return { likelyHasBakedText: false, edgeDensity: 0, strongRows: 0 };
  }
}

/**
 * Outro end-card layout variants, Hindi/Hinglish CTA button phrasings, and disclaimer variants.
 */
export type MBOutroVariantId =
  | 'classic_vault'
  | 'split_accent_band'
  | 'editorial_framed_card'
  | 'minimal_cinematic'
  | 'spotlight_emblem';

export const MB_OUTRO_VARIANTS: MBOutroVariantId[] = [
  'classic_vault',
  'split_accent_band',
  'editorial_framed_card',
  'minimal_cinematic',
  'spotlight_emblem',
];

const OUTRO_CTA_BUTTONS_HI = [
  'सब्सक्राइब करें  •  बेल आइकन दबाएं',
  'चैनल सब्सक्राइब करें  •  अगला रहस्य देखें',
  'अभी सब्सक्राइब करें  •  नए केस स्टडी पाएं',
  'फॉलो और सब्सक्राइब करें  •  डॉक्यूमेंट्री सीरीज',
  'सदस्य बनें  •  हर हफ्ते नई वित्तीय फाइल',
];

const OUTRO_CTA_BUTTONS_HINGLISH = [
  'SUBSCRIBE  •  TURN ON NOTIFICATIONS',
  'SUBSCRIBE NOW  •  NEXT DOCUMENTARY AWAITS',
  'JOIN THE CHANNEL  •  WEEKLY CASE FILES',
  'SUBSCRIBE  •  EXPLORE MORE MONEY STORIES',
  'FOLLOW & SUBSCRIBE  •  FINANCE ARCHIVES',
];

const OUTRO_DISCLAIMER_VARIANTS_HI = [
  'अस्वीकरण: यह वीडियो केवल शैक्षणिक जानकारी के लिए है — यह कोई निवेश या वित्तीय सलाह नहीं है।',
  'नोट: इस डॉक्यूमेंट्री का उद्देश्य केवल वित्तीय शिक्षा और ऐतिहासिक विश्लेषण है, इसे निवेश सलाह न मानें।',
  'वैधानिक सूचना: प्रस्तुत तथ्य शैक्षणिक अध्ययन पर आधारित हैं; किसी भी आर्थिक निर्णय से पहले स्वयं जांच करें।',
  'अस्वीकरण: यहाँ साझा की गई जानकारी केवल जागरूकता व अध्ययन हेतु है, कोई व्यक्तिगत वित्तीय परामर्श नहीं।',
  'जानकारी हेतु: यह सामग्री केवल केस-स्टडी और शिक्षा के लिए बनाई गई है — निवेश से पहले प्रमाणित सलाहकार से पूछें।',
];

const OUTRO_DISCLAIMER_VARIANTS_HINGLISH = [
  'Disclaimer: For educational & informational purposes only — not financial or investment advice.',
  'Note: This documentary is created strictly for financial education and historical analysis, not investment advice.',
  'Educational Notice: Case facts presented here are for research & awareness only; please consult a qualified advisor.',
  'Disclaimer: Content shared here is for informational storytelling only and does not constitute financial advice.',
  'Advisory Note: Created for educational documentary study — always perform independent due diligence before investing.',
];

const CANONICAL_DEFAULT_DISCLAIMER_HI =
  'अस्वीकरण: यह वीडियो केवल शैक्षणिक जानकारी के लिए है — यह कोई निवेश या वित्तीय सलाह नहीं है।';
const CANONICAL_DEFAULT_DISCLAIMER_HINGLISH =
  'Disclaimer: For educational & informational purposes only — not financial or investment advice.';

export function selectOutroVariantMeta(
  episodeSeed: number,
  language: 'hi' | 'hinglish' = 'hi',
  requestedVariant?: MBOutroVariantId
): {
  variant: MBOutroVariantId;
  ctaButtonIndex: number;
  ctaButtonLabel: string;
  disclaimerIndex: number;
  defaultDisclaimer: string;
} {
  const safeSeed = Math.abs(Math.floor(Number(episodeSeed) || 0));
  const variant = requestedVariant || MB_OUTRO_VARIANTS[safeSeed % MB_OUTRO_VARIANTS.length];
  const isHi = language !== 'hinglish';
  const ctaBtns = isHi ? OUTRO_CTA_BUTTONS_HI : OUTRO_CTA_BUTTONS_HINGLISH;
  const discPool = isHi ? OUTRO_DISCLAIMER_VARIANTS_HI : OUTRO_DISCLAIMER_VARIANTS_HINGLISH;
  const ctaButtonIndex = (safeSeed + 1) % ctaBtns.length;
  const disclaimerIndex = (safeSeed + 2) % discPool.length;
  return {
    variant,
    ctaButtonIndex,
    ctaButtonLabel: ctaBtns[ctaButtonIndex],
    disclaimerIndex,
    defaultDisclaimer: discPool[disclaimerIndex],
  };
}

/**
 * Renders a crisp clean end-card / CTA outro PNG so the final frame concludes gracefully
 * with a clean subscribe prompt and brand wordmark instead of cutting off mid-scene.
 */
export async function renderMbOutroEndCardPng(params: {
  ctaLine: string;
  disclaimer?: string;
  brandWordmark?: string;
  brandHandle?: string;
  epic: MBEpic;
  themeId: MBMoodThemeId;
  language?: 'hi' | 'hinglish';
  episodeSeed?: number;
  variant?: MBOutroVariantId;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1280;
  const height = params.height || 720;
  const isLandscape = width > height;
  const theme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const isHindi = params.language !== 'hinglish';
  const seedNum = params.episodeSeed ?? 0;
  const meta = selectOutroVariantMeta(seedNum, isHindi ? 'hi' : 'hinglish', params.variant);
  const variant = meta.variant;

  const requestedWm = (params.brandWordmark || '').trim();
  const isLegacyWm =
    !requestedWm ||
    /^(arth\s*rahasya|arth\s*studio|mb\s*rahasya|financial\s*documentary\s*studio)$/i.test(requestedWm);
  const wordmark = escapeXml((isLegacyWm ? MB_BRAND_DEFAULTS.wordmark : requestedWm).toUpperCase());
  const ctaDefault = isHindi
    ? 'ऐसे ही गहरे आर्थिक विश्लेषण के लिए सब्सक्राइब करें।'
    : 'Subscribe for more investigative financial documentaries.';
  const rawCta = (params.ctaLine || ctaDefault)
    .replace(/\bfinance\s+ki\s+files\b/gi, 'Finance Ki Files')
    .replace(/\s+/g, ' ')
    .trim();
  const ctaLines = wrapCaptionLines(rawCta, variant === 'split_accent_band' && isLandscape ? 38 : isLandscape ? 42 : 24).slice(0, 3);

  const trimmedIncomingDisc = (params.disclaimer || '').replace(/\s+/g, ' ').trim();
  const isStockGenericDisclaimer =
    !trimmedIncomingDisc ||
    trimmedIncomingDisc === CANONICAL_DEFAULT_DISCLAIMER_HI ||
    trimmedIncomingDisc === CANONICAL_DEFAULT_DISCLAIMER_HINGLISH;
  const rawDisclaimer = isStockGenericDisclaimer ? meta.defaultDisclaimer : trimmedIncomingDisc;
  const disclaimerLines = wrapCaptionLines(rawDisclaimer, isLandscape ? 112 : 54).slice(0, 3);

  const subPrompt = escapeXml(meta.ctaButtonLabel);
  const cx = Math.round(width / 2);
  const wmFont = Math.round((isLandscape ? height : width) * 0.052);
  const ctaFont = Math.round((isLandscape ? height : width) * 0.041);
  const ctaLineH = Math.round(ctaFont * 1.38);
  const subFont = Math.round((isLandscape ? height : width) * 0.0235);
  const discFont = Math.max(12, Math.round((isLandscape ? height : width) * 0.0175));
  const discLineH = Math.round(discFont * 1.42);
  const btnW = Math.round(width * (isLandscape ? 0.38 : 0.66));
  const btnH = Math.round(subFont * 2.45);
  const ruleW = Math.round(width * 0.14);

  if (variant === 'split_accent_band' && isLandscape) {
    const leftX = Math.round(width * 0.11);
    const wmY = Math.round(height * 0.27);
    const ruleY = wmY + Math.round(wmFont * 0.55);
    const ctaStartY = ruleY + Math.round(ctaFont * 1.5);
    const btnY = ctaStartY + ctaLines.length * ctaLineH + Math.round(ctaFont * 0.32);
    const discStartY = Math.round(height * 0.875) - (disclaimerLines.length - 1) * discLineH;
    const ctaSvg = ctaLines
      .map(
        (line, idx) =>
          `<text x="${leftX}" y="${ctaStartY + idx * ctaLineH}" text-anchor="start"
             font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
             font-size="${ctaFont}" font-weight="600" fill="#E5E7EB">${escapeXml(line)}</text>`
      )
      .join('\n');
    const disclaimerSvg = disclaimerLines
      .map(
        (line, idx) =>
          `<text x="${leftX}" y="${discStartY + idx * discLineH}" text-anchor="start"
             font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
             font-size="${discFont}" font-weight="500" fill="#94A3B8">${escapeXml(line)}</text>`
      )
      .join('\n');
    const svg = Buffer.from(`
      <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <defs>
          <linearGradient id="splitBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#090D16" />
            <stop offset="62%" stop-color="#111827" />
            <stop offset="100%" stop-color="#1E293B" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="${width}" height="${height}" fill="url(#splitBg)" />
        <rect x="0" y="0" width="${Math.round(width * 0.016)}" height="${height}" fill="${theme.highlightColor}" />
        <rect x="${Math.round(width * 0.055)}" y="${Math.round(height * 0.17)}" width="6" height="${Math.round(height * 0.56)}" rx="3" fill="${theme.accentColor}" fill-opacity="0.7" />
        <text x="${leftX}" y="${wmY}" text-anchor="start"
              font-family="Noto Sans Display, Noto Sans, sans-serif"
              font-size="${wmFont}" font-weight="800" letter-spacing="4" fill="#FFFFFF">${wordmark}</text>
        <rect x="${leftX}" y="${ruleY}" width="${Math.round(width * 0.18)}" height="4" rx="2" fill="${theme.highlightColor}" />
        ${ctaSvg}
        <rect x="${leftX}" y="${btnY}" width="${btnW}" height="${btnH}" rx="4" fill="${theme.highlightColor}" />
        <text x="${Math.round(leftX + btnW / 2)}" y="${Math.round(btnY + btnH * 0.63)}" text-anchor="middle"
              font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
              font-size="${subFont}" font-weight="800" letter-spacing="1" fill="#090D16">${subPrompt}</text>
        ${disclaimerSvg}
      </svg>
    `);
    return sharp(svg).png().toBuffer();
  }

  const wmY = Math.round(height * (isLandscape ? 0.28 : 0.34));
  const ruleY = wmY + Math.round(wmFont * 0.65);
  const ctaStartY = ruleY + Math.round(ctaFont * 1.55);
  const btnY = ctaStartY + ctaLines.length * ctaLineH + Math.round(ctaFont * 0.28);
  const discStartY = Math.round(height * 0.875) - (disclaimerLines.length - 1) * discLineH;

  const ctaSvg = ctaLines
    .map(
      (line, idx) =>
        `<text x="${cx}" y="${ctaStartY + idx * ctaLineH}" text-anchor="middle"
           font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
           font-size="${ctaFont}" font-weight="600" fill="#E5E7EB">${escapeXml(line)}</text>`
    )
    .join('\n');

  const disclaimerSvg = disclaimerLines
    .map(
      (line, idx) =>
        `<text x="${cx}" y="${discStartY + idx * discLineH}" text-anchor="middle"
           font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
           font-size="${discFont}" font-weight="500" fill="#94A3B8">${escapeXml(line)}</text>`
    )
    .join('\n');

  let chromeSvg = '';
  let btnSvg = `
    <rect x="${Math.round(cx - btnW / 2)}" y="${btnY}" width="${btnW}" height="${btnH}" rx="8" fill="#DC2626" />
    <text x="${cx}" y="${Math.round(btnY + btnH * 0.63)}" text-anchor="middle"
          font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
          font-size="${subFont}" font-weight="700" letter-spacing="1.2" fill="#FFFFFF">${subPrompt}</text>
  `;

  if (variant === 'editorial_framed_card') {
    const padX = Math.round(width * 0.08);
    const padY = Math.round(height * 0.09);
    const cardW = width - padX * 2;
    const cardH = height - padY * 2;
    chromeSvg = `
      <rect x="${padX}" y="${padY}" width="${cardW}" height="${cardH}" rx="6" fill="#0D131F" fill-opacity="0.9" stroke="#334155" stroke-width="1.5" />
      <path d="M ${padX} ${padY + 28} L ${padX} ${padY} L ${padX + 28} ${padY}" fill="none" stroke="${theme.highlightColor}" stroke-width="3" />
      <path d="M ${padX + cardW - 28} ${padY} L ${padX + cardW} ${padY} L ${padX + cardW} ${padY + 28}" fill="none" stroke="${theme.highlightColor}" stroke-width="3" />
      <path d="M ${padX} ${padY + cardH - 28} L ${padX} ${padY + cardH} L ${padX + 28} ${padY + cardH}" fill="none" stroke="${theme.highlightColor}" stroke-width="3" />
      <path d="M ${padX + cardW - 28} ${padY + cardH} L ${padX + cardW} ${padY + cardH} L ${padX + cardW} ${padY + cardH - 28}" fill="none" stroke="${theme.highlightColor}" stroke-width="3" />
    `;
    btnSvg = `
      <rect x="${Math.round(cx - btnW / 2)}" y="${btnY}" width="${btnW}" height="${btnH}" rx="4" fill="#18181B" stroke="#DC2626" stroke-width="2" />
      <text x="${cx}" y="${Math.round(btnY + btnH * 0.63)}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
            font-size="${subFont}" font-weight="700" letter-spacing="1.1" fill="#F8FAFC">${subPrompt}</text>
    `;
  } else if (variant === 'minimal_cinematic') {
    const barH = Math.round(height * 0.065);
    chromeSvg = `
      <rect x="0" y="0" width="${width}" height="${barH}" fill="#020408" />
      <rect x="0" y="${height - barH}" width="${width}" height="${barH}" fill="#020408" />
      <line x1="0" y1="${barH}" x2="${width}" y2="${barH}" stroke="${theme.highlightColor}" stroke-opacity="0.35" stroke-width="1" />
      <line x1="0" y1="${height - barH}" x2="${width}" y2="${height - barH}" stroke="${theme.highlightColor}" stroke-opacity="0.35" stroke-width="1" />
    `;
    btnSvg = `
      <rect x="${Math.round(cx - btnW / 2)}" y="${btnY}" width="${btnW}" height="${btnH}" rx="2" fill="#B91C1C" />
      <text x="${cx}" y="${Math.round(btnY + btnH * 0.63)}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
            font-size="${subFont}" font-weight="700" letter-spacing="1.3" fill="#FFFFFF">${subPrompt}</text>
    `;
  } else if (variant === 'spotlight_emblem') {
    chromeSvg = `
      <circle cx="${cx}" cy="${Math.round(height * 0.44)}" r="${Math.round(height * 0.34)}" fill="none" stroke="${theme.accentColor}" stroke-opacity="0.16" stroke-width="1.5" />
      <circle cx="${cx}" cy="${Math.round(height * 0.44)}" r="${Math.round(height * 0.25)}" fill="none" stroke="${theme.highlightColor}" stroke-opacity="0.12" stroke-width="1" stroke-dasharray="6 6" />
      <rect x="${Math.round(width * 0.05)}" y="${Math.round(height * 0.07)}" width="${Math.round(width * 0.90)}" height="${Math.round(height * 0.86)}"
            rx="16" fill="none" stroke="#334155" stroke-opacity="0.45" stroke-width="1.5" />
    `;
    btnSvg = `
      <rect x="${Math.round(cx - btnW / 2)}" y="${btnY}" width="${btnW}" height="${btnH}" rx="12" fill="#B8862D" />
      <text x="${cx}" y="${Math.round(btnY + btnH * 0.63)}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
            font-size="${subFont}" font-weight="800" letter-spacing="1.1" fill="#090D16">${subPrompt}</text>
    `;
  } else {
    chromeSvg = `
      <rect x="${Math.round(width * 0.04)}" y="${Math.round(height * 0.06)}" width="${Math.round(width * 0.92)}" height="${Math.round(height * 0.88)}"
            rx="12" fill="none" stroke="${theme.accentColor}" stroke-opacity="0.28" stroke-width="2" />
    `;
  }

  const svg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <radialGradient id="outroGlow" cx="50%" cy="45%" r="65%">
          <stop offset="0%" stop-color="${variant === 'spotlight_emblem' ? '#253147' : '#1E293B'}" stop-opacity="0.95" />
          <stop offset="65%" stop-color="#0B0F17" stop-opacity="1" />
          <stop offset="100%" stop-color="#05070C" stop-opacity="1" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="${width}" height="${height}" fill="url(#outroGlow)" />
      ${chromeSvg}
      <text x="${cx}" y="${wmY}" text-anchor="middle"
            font-family="Noto Sans Display, Noto Sans, sans-serif"
            font-size="${wmFont}" font-weight="800" letter-spacing="4" fill="#FFFFFF">${wordmark}</text>
      <rect x="${Math.round(cx - ruleW / 2)}" y="${ruleY}" width="${ruleW}" height="4" rx="2" fill="${theme.highlightColor}" />
      ${ctaSvg}
      ${btnSvg}
      ${disclaimerSvg}
    </svg>
  `);

  return sharp(svg).png().toBuffer();
}

/**
 * Renders a crisp bold pop-in monetary / percentage / number callout badge in Signature Brand styling:
 * Green (#22C55E) for profit/income/growth, Red (#EF4444) for cost/loss/debt, Bright Gold (#F5C542) for key figures.
 */
export async function renderMbNumberPopInPng(params: {
  event: ScriptNumberPopEvent;
  position?: 'top_right' | 'top_left' | 'center_top';
  brandTheme?: SignatureBrandThemeConfig;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const brand = params.brandTheme || DEFAULT_SIGNATURE_BRAND_THEME;
  const ev = params.event;

  const isProfit = ev.sentiment === 'profit';
  const isLoss = ev.sentiment === 'loss';
  const accentHex = isProfit
    ? brand.profitColor
    : isLoss
      ? brand.lossColor
      : brand.primaryAccent;
  const pillBg = isProfit
    ? brand.profitBg
    : isLoss
      ? brand.lossBg
      : '#2A2208';

  const bigFont = Math.round(isLandscape ? height * 0.056 : width * 0.068);
  const tagFont = Math.round(isLandscape ? height * 0.017 : width * 0.021);
  const ctxFont = Math.round(isLandscape ? height * 0.020 : width * 0.024);

  const valW = estimateVisualTextWidth(ev.displayValue, bigFont, /[\u0900-\u097F]/.test(ev.displayValue));
  const ctxW = estimateVisualTextWidth(ev.contextLabel, ctxFont, /[\u0900-\u097F]/.test(ev.contextLabel));
  const tagW = estimateVisualTextWidth(ev.sentimentTag, tagFont, /[\u0900-\u097F]/.test(ev.sentimentTag));

  const padX = Math.round(width * 0.020);
  const cardW = Math.min(
    Math.round(width * (isLandscape ? 0.34 : 0.80)),
    Math.max(Math.round(width * (isLandscape ? 0.20 : 0.54)), Math.max(valW, ctxW, tagW) + padX * 2.4)
  );
  const tagPillW = Math.min(cardW - padX * 1.4, Math.max(tagFont * 5.2, tagW + tagFont * 1.6));
  const tagPillH = Math.round(tagFont * 1.72);
  const cardH = Math.round(tagPillH + bigFont * 1.32 + ctxFont * 1.55 + Math.round(height * 0.026));

  const marginX = Math.round(width * (isLandscape ? 0.042 : 0.08));
  const pos = params.position || 'top_right';
  const cardX = !isLandscape || pos === 'center_top'
    ? Math.round((width - cardW) / 2)
    : pos === 'top_left'
      ? marginX
      : width - marginX - cardW;
  const cardY = isLandscape ? Math.round(height * 0.165) : Math.round(height * 0.155);

  const innerX = cardX + Math.round(padX * 0.95);
  const tagY = cardY + Math.round(height * 0.014);
  const valY = tagY + tagPillH + Math.round(bigFont * 1.04);
  const ctxY = valY + Math.round(ctxFont * 1.38);

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="popShadow" x="-15%" y="-15%" width="135%" height="145%">
          <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000000" flood-opacity="0.78" />
        </filter>
      </defs>
      <g filter="url(#popShadow)">
        <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="12" ry="12"
              fill="${brand.primaryBg}" fill-opacity="0.95" stroke="${accentHex}" stroke-width="2.2" />
        <rect x="${cardX}" y="${cardY}" width="8" height="${cardH}" rx="4" fill="${accentHex}" />

        <rect x="${innerX}" y="${tagY}" width="${tagPillW}" height="${tagPillH}" rx="5" ry="5"
              fill="${pillBg}" stroke="${accentHex}" stroke-opacity="0.7" stroke-width="1" />
        <text x="${innerX + Math.round(tagPillW / 2)}" y="${tagY + Math.round(tagPillH * 0.70)}" text-anchor="middle"
              font-family="${brand.fontPairSvg}" font-size="${tagFont}" font-weight="800" fill="${accentHex}">
          ${escapeXml(ev.sentimentTag)}
        </text>

        <text x="${innerX}" y="${valY}"
              font-family="${brand.fontPairSvg}" font-size="${bigFont}" font-weight="900"
              fill="${accentHex}" style="font-variant-numeric: tabular-nums;">
          ${escapeXml(ev.displayValue)}
        </text>

        <text x="${innerX}" y="${ctxY}"
              font-family="${brand.fontPairSvg}" font-size="${ctxFont}" font-weight="600"
              fill="${brand.neutralText}" fill-opacity="0.94">
          ${escapeXml(ev.contextLabel)}
        </text>
      </g>
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Renders a 50/50 Split-Screen Comparison Card (e.g., "Revenue vs. Real Profit", "Normal Shop vs. Home Setup")
 * using the Signature Brand Theme (deep charcoal-green canvas + gold VS medallion + semantic green/red panels).
 */
export async function renderMbSplitComparisonCardPng(params: {
  card: SplitComparisonCardSpec;
  brandTheme?: SignatureBrandThemeConfig;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const brand = params.brandTheme || DEFAULT_SIGNATURE_BRAND_THEME;
  const { card } = params;

  const boxW = Math.round(width * (isLandscape ? 0.68 : 0.88));
  const boxH = Math.round(height * (isLandscape ? 0.42 : 0.36));
  const boxX = Math.round((width - boxW) / 2);
  const boxY = Math.round(height * (isLandscape ? 0.21 : 0.24));

  const titleFont = Math.round(isLandscape ? height * 0.025 : width * 0.030);
  const headerH = Math.round(titleFont * 2.1);

  const gap = Math.round(boxW * 0.026);
  const innerPad = Math.round(boxW * 0.028);
  const sideW = Math.round((boxW - innerPad * 2 - gap) / 2);
  const footerH = card.footerNote ? Math.round(titleFont * 1.65) : Math.round(height * 0.018);
  const sideH = boxH - headerH - footerH - Math.round(height * 0.02);
  const sideY = boxY + headerH + Math.round(height * 0.008);
  const leftX = boxX + innerPad;
  const rightX = leftX + sideW + gap;

  const sideColor = (sent: SplitComparisonCardSpec['left']['sentiment'], fallback: string) =>
    sent === 'profit' ? brand.profitColor : sent === 'loss' ? brand.lossColor : fallback;
  const sideBg = (sent: SplitComparisonCardSpec['left']['sentiment']) =>
    sent === 'profit' ? brand.profitBg : sent === 'loss' ? brand.lossBg : brand.primarySurface;

  const leftAccent = sideColor(card.left.sentiment, brand.lossColor);
  const rightAccent = sideColor(card.right.sentiment, brand.profitColor);

  const lblFont = Math.round(isLandscape ? height * 0.024 : width * 0.027);
  const valFont = Math.round(isLandscape ? height * 0.056 : width * 0.062);

  const vsR = Math.round(isLandscape ? height * 0.030 : width * 0.036);
  const vsCx = Math.round(boxX + boxW / 2);
  const vsCy = Math.round(sideY + sideH / 2);

  const sideMarkup = (
    x: number,
    side: SplitComparisonCardSpec['left'],
    accent: string,
    bg: string
  ) => {
    const cx = Math.round(x + sideW / 2);
    const lblLines = wrapCaptionLines(side.label, isLandscape ? 20 : 14).slice(0, 2);
    const lblY0 = sideY + Math.round(sideH * 0.28);
    const valLines = wrapCaptionLines(side.value, isLandscape ? 14 : 11).slice(0, 2);
    const valY0 = sideY + Math.round(sideH * 0.62) + (valLines.length > 1 ? -Math.round(valFont * 0.35) : 0);
    return `
      <rect x="${x}" y="${sideY}" width="${sideW}" height="${sideH}" rx="10" ry="10"
            fill="${bg}" fill-opacity="0.92" stroke="${accent}" stroke-opacity="0.72" stroke-width="2" />
      <rect x="${x}" y="${sideY}" width="${sideW}" height="5" rx="2.5" fill="${accent}" />
      ${lblLines
        .map(
          (ln, li) => `<text x="${cx}" y="${lblY0 + li * Math.round(lblFont * 1.24)}" text-anchor="middle"
            font-family="${brand.fontPairSvg}" font-size="${lblFont}" font-weight="700" fill="${brand.neutralText}">${escapeXml(ln)}</text>`
        )
        .join('')}
      ${valLines
        .map(
          (ln, li) => `<text x="${cx}" y="${valY0 + li * Math.round(valFont * 1.15)}" text-anchor="middle"
            font-family="${brand.fontPairSvg}" font-size="${valFont}" font-weight="900" fill="${accent}" style="font-variant-numeric: tabular-nums;">${escapeXml(ln)}</text>`
        )
        .join('')}
    `;
  };

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="cmpShadow" x="-12%" y="-12%" width="124%" height="130%">
          <feDropShadow dx="0" dy="10" stdDeviation="16" flood-color="#000000" flood-opacity="0.82" />
        </filter>
      </defs>
      <g filter="url(#cmpShadow)">
        <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="14" ry="14"
              fill="${brand.primaryBg}" fill-opacity="0.95" stroke="${brand.primaryAccent}" stroke-opacity="0.75" stroke-width="2" />
        <rect x="${boxX}" y="${boxY}" width="${boxW}" height="5" rx="2.5" fill="${brand.primaryAccent}" />
        <text x="${vsCx}" y="${boxY + Math.round(headerH * 0.72)}" text-anchor="middle"
              font-family="${brand.fontPairSvg}" font-size="${titleFont}" font-weight="800"
              fill="${brand.primaryAccent}" letter-spacing="0.8">${escapeXml(card.title)}</text>

        ${sideMarkup(leftX, card.left, leftAccent, sideBg(card.left.sentiment))}
        ${sideMarkup(rightX, card.right, rightAccent, sideBg(card.right.sentiment))}

        <circle cx="${vsCx}" cy="${vsCy}" r="${vsR}" fill="${brand.primaryAccent}" stroke="${brand.primaryBg}" stroke-width="4" />
        <text x="${vsCx}" y="${vsCy + Math.round(vsR * 0.34)}" text-anchor="middle"
              font-family="${brand.fontPairSvg}" font-size="${Math.round(vsR * 0.92)}" font-weight="900"
              fill="${brand.primaryBg}">VS</text>

        ${card.footerNote
          ? `<text x="${vsCx}" y="${boxY + boxH - Math.round(footerH * 0.42)}" text-anchor="middle"
                font-family="${brand.fontPairSvg}" font-size="${Math.round(titleFont * 0.78)}" font-weight="600"
                fill="${brand.mutedText}">${escapeXml(card.footerNote)}</text>`
          : ''}
      </g>
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Renders a bold 3–5 second editorial typography beat card for dynamic pacing switches,
 * cycling away from raw image-only holds using the Signature Brand Theme & bold Devanagari+English font pair.
 */
export async function renderMbBoldTextBeatCardPng(params: {
  headline: string;
  subLabel?: string;
  highlightWords?: string[];
  brandTheme?: SignatureBrandThemeConfig;
  frameMode?: DocFrameMode;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const brand = params.brandTheme || DEFAULT_SIGNATURE_BRAND_THEME;

  const isSplitFrame =
    isLandscape &&
    (params.frameMode === 'split_frame_left' || params.frameMode === 'split_frame_right');
  const win = isSplitFrame && params.frameMode
    ? getMbFramedPhotoWindow(params.frameMode, width, height)
    : null;

  const boxW = win
    ? Math.round(win.w * 0.90)
    : Math.round(width * (isLandscape ? 0.68 : 0.88));
  const wrapCols = win ? 24 : isLandscape ? 30 : 20;
  const lines = wrapCaptionLines(params.headline.replace(/\s+/g, ' ').trim(), wrapCols).slice(0, 4);
  const headFont = Math.round(
    isLandscape
      ? height * (win ? (lines.length >= 4 ? 0.041 : 0.046) : lines.length >= 4 ? 0.048 : 0.054)
      : width * 0.058
  );
  const lineH = Math.round(headFont * 1.28);
  const subFont = Math.round(isLandscape ? height * (win ? 0.019 : 0.022) : width * 0.026);
  const padY = Math.round(height * 0.032);
  const boxH = Math.round(padY * 2 + subFont * 1.6 + lines.length * lineH);
  const boxX = win
    ? Math.round(win.x + (win.w - boxW) / 2)
    : Math.round((width - boxW) / 2);
  const boxY = win
    ? Math.round(win.y + (win.h - boxH) / 2)
    : Math.round(height * (isLandscape ? (lines.length >= 4 ? 0.21 : 0.24) : 0.24));
  const cx = Math.round(boxX + boxW / 2);
  const highlightSet = new Set(
    (params.highlightWords || []).map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase()).filter(Boolean)
  );
  const kicker = escapeXml(truncateWordSafe(params.subLabel || 'KEY POINT', 42));
  const kickerY = boxY + padY + Math.round(subFont * 0.7);
  const textStartY = kickerY + Math.round(headFont * 1.35);

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="cardShadow" x="-12%" y="-12%" width="124%" height="130%">
          <feDropShadow dx="0" dy="10" stdDeviation="16" flood-color="#000000" flood-opacity="0.82" />
        </filter>
      </defs>
      <g filter="url(#cardShadow)">
        <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="14" ry="14"
              fill="${brand.primaryBg}" fill-opacity="0.90" stroke="${brand.primaryAccent}" stroke-opacity="0.68" stroke-width="2" />
        <rect x="${boxX}" y="${boxY}" width="${boxW}" height="5" rx="2.5" fill="${brand.primaryAccent}" />
        <text x="${cx}" y="${kickerY}" text-anchor="middle"
              font-family="${brand.fontPairSvg}" font-size="${subFont}" font-weight="800"
              fill="${brand.primaryAccent}" letter-spacing="1.4">${kicker}</text>
        ${lines
          .map((line, li) => {
            const y = textStartY + li * lineH;
            const tspans = buildSpacedCaptionTspans(line, highlightSet, brand.primaryAccent, brand.neutralText, brand);
            return `<text x="${cx}" y="${y}" text-anchor="middle" xml:space="preserve"
              font-family="${brand.fontPairSvg}" font-size="${headFont}" font-weight="900">${tspans}</text>`;
          })
          .join('\n')}
      </g>
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Renders a crisp animated vector icon & micro-chart badge overlay for 3–5 second visual beat variety.
 */
export async function renderMbAnimatedIconCalloutPng(params: {
  icon: MotionIconKind;
  headline: string;
  statLabel?: string;
  sentiment?: 'profit' | 'loss' | 'neutral';
  brandTheme?: SignatureBrandThemeConfig;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const brand = params.brandTheme || DEFAULT_SIGNATURE_BRAND_THEME;

  const accent =
    params.sentiment === 'profit'
      ? brand.profitColor
      : params.sentiment === 'loss'
        ? brand.lossColor
        : brand.primaryAccent;

  const cardW = Math.round(width * (isLandscape ? 0.36 : 0.82));
  const cardH = Math.round(height * (isLandscape ? 0.175 : 0.155));
  const cardX = isLandscape ? Math.round(width * 0.042) : Math.round((width - cardW) / 2);
  const cardY = isLandscape ? Math.round(height * 0.185) : Math.round(height * 0.165);

  const iconBox = Math.round(cardH * 0.64);
  const iconX = cardX + Math.round(cardH * 0.18);
  const iconY = cardY + Math.round((cardH - iconBox) / 2);
  const cx = iconX + Math.round(iconBox / 2);
  const cy = iconY + Math.round(iconBox / 2);
  const r = Math.round(iconBox * 0.36);

  let glyphSvg = '';
  if (params.icon === 'profit_up') {
    glyphSvg = `
      <polyline points="${iconX + 16},${iconY + iconBox - 18} ${cx - 4},${cy + 6} ${cx + 8},${cy - 4} ${iconX + iconBox - 16},${iconY + 18}"
                fill="none" stroke="${brand.profitColor}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
      <polyline points="${iconX + iconBox - 30},${iconY + 18} ${iconX + iconBox - 16},${iconY + 18} ${iconX + iconBox - 16},${iconY + 32}"
                fill="none" stroke="${brand.profitColor}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    `;
  } else if (params.icon === 'loss_down') {
    glyphSvg = `
      <polyline points="${iconX + 16},${iconY + 18} ${cx - 4},${cy - 4} ${cx + 8},${cy + 6} ${iconX + iconBox - 16},${iconY + iconBox - 18}"
                fill="none" stroke="${brand.lossColor}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
      <polyline points="${iconX + iconBox - 30},${iconY + iconBox - 18} ${iconX + iconBox - 16},${iconY + iconBox - 18} ${iconX + iconBox - 16},${iconY + iconBox - 32}"
                fill="none" stroke="${brand.lossColor}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    `;
  } else if (params.icon === 'scale_compare') {
    glyphSvg = `
      <line x1="${cx}" y1="${iconY + 16}" x2="${cx}" y2="${iconY + iconBox - 16}" stroke="${brand.primaryAccent}" stroke-width="4" stroke-linecap="round" />
      <line x1="${iconX + 16}" y1="${cy - 8}" x2="${iconX + iconBox - 16}" y2="${cy - 8}" stroke="${brand.primaryAccent}" stroke-width="4" stroke-linecap="round" />
      <circle cx="${iconX + 20}" cy="${cy + 10}" r="8" fill="${brand.lossColor}" />
      <circle cx="${iconX + iconBox - 20}" cy="${cy + 10}" r="8" fill="${brand.profitColor}" />
    `;
  } else if (params.icon === 'alert_shield') {
    glyphSvg = `
      <polygon points="${cx},${iconY + 16} ${iconX + iconBox - 16},${iconY + iconBox - 16} ${iconX + 16},${iconY + iconBox - 16}"
               fill="none" stroke="${accent}" stroke-width="4.5" stroke-linejoin="round" />
      <line x1="${cx}" y1="${cy - 4}" x2="${cx}" y2="${cy + 10}" stroke="${accent}" stroke-width="4.5" stroke-linecap="round" />
      <circle cx="${cx}" cy="${cy + 18}" r="3" fill="${accent}" />
    `;
  } else {
    // rupee_stack / bank_vault
    glyphSvg = `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${accent}" stroke-width="4" />
      <text x="${cx}" y="${cy + Math.round(r * 0.42)}" text-anchor="middle"
            font-family="${brand.fontPairSvg}" font-size="${Math.round(r * 1.15)}" font-weight="900" fill="${accent}">₹</text>
    `;
  }

  const textX = iconX + iconBox + Math.round(cardW * 0.045);
  const statFont = Math.round(isLandscape ? height * 0.030 : width * 0.035);
  const headFont = Math.round(isLandscape ? height * 0.022 : width * 0.026);
  const headLines = wrapCaptionLines(truncateWordSafe(params.headline, 62), isLandscape ? 26 : 18).slice(0, 2);
  const statText = truncateWordSafe(params.statLabel || '', 28, { ellipsis: false });

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="iconShadow" x="-12%" y="-12%" width="128%" height="135%">
          <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000000" flood-opacity="0.78" />
        </filter>
      </defs>
      <g filter="url(#iconShadow)">
        <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="12" ry="12"
              fill="${brand.primaryBg}" fill-opacity="0.93" stroke="${accent}" stroke-opacity="0.75" stroke-width="2" />
        <rect x="${iconX}" y="${iconY}" width="${iconBox}" height="${iconBox}" rx="10" ry="10"
              fill="${brand.primarySurface}" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.4" />
        ${glyphSvg}
        ${statText
          ? `<text x="${textX}" y="${cardY + Math.round(cardH * 0.40)}"
                font-family="${brand.fontPairSvg}" font-size="${statFont}" font-weight="900"
                fill="${accent}">${escapeXml(statText)}</text>`
          : ''}
        ${headLines
          .map(
            (ln, li) => `<text x="${textX}" y="${cardY + Math.round(cardH * (statText ? 0.66 : 0.45)) + li * Math.round(headFont * 1.24)}"
              font-family="${brand.fontPairSvg}" font-size="${headFont}" font-weight="700"
              fill="${brand.neutralText}">${escapeXml(ln)}</text>`
          )
          .join('')}
      </g>
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Stark full-screen warning/quote card for mid-video Pattern-Interrupt Beats
 * (triggered at 40–50% midpoint or on [BEAT:MISTAKE] / [BEAT:SHOCK]).
 */
export async function renderMbPatternInterruptCardPng(params: {
  headline: string;
  tag: 'MISTAKE' | 'SHOCK' | 'PIVOT';
  brandTheme?: SignatureBrandThemeConfig;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const brand = params.brandTheme || DEFAULT_SIGNATURE_BRAND_THEME;
  const accent =
    params.tag === 'MISTAKE'
      ? brand.lossColor
      : params.tag === 'SHOCK'
        ? brand.primaryAccent
        : brand.accentSoft;
  const kicker =
    params.tag === 'MISTAKE'
      ? 'सबसे बड़ी गलती'
      : params.tag === 'SHOCK'
        ? 'चौंकाने वाला सच'
        : 'असली मोड़';
  const cleanHead = truncateWordSafe(params.headline.trim(), 84, { ellipsis: false });
  const headFont = Math.round(isLandscape ? height * 0.068 : width * 0.072);
  const kickFont = Math.round(isLandscape ? height * 0.024 : width * 0.030);
  const lines = wrapCaptionLines(cleanHead, isLandscape ? 26 : 16).slice(0, 3);
  const cx = Math.round(width / 2);
  const lineStep = Math.round(headFont * 1.24);
  const blockH = lines.length * lineStep;
  const startY = Math.round((height - blockH) / 2 + headFont * 0.65);

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="piGlow" cx="50%" cy="50%" r="68%">
          <stop offset="0%" stop-color="${brand.primarySurface}" stop-opacity="0.96" />
          <stop offset="100%" stop-color="#040706" stop-opacity="0.98" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="${width}" height="${height}" fill="url(#piGlow)" />
      <rect x="0" y="0" width="${width}" height="10" fill="${accent}" />
      <rect x="0" y="${height - 10}" width="${width}" height="10" fill="${accent}" />
      <rect x="${cx - Math.round(width * 0.08)}" y="${startY - headFont - Math.round(kickFont * 2.5)}" width="${Math.round(width * 0.16)}" height="4" rx="2" fill="${accent}" />
      <text x="${cx}" y="${startY - headFont - Math.round(kickFont * 0.9)}" text-anchor="middle"
            font-family="${brand.fontPairSvg}" font-size="${kickFont}" font-weight="800"
            fill="${accent}" letter-spacing="2.2">${escapeXml(kicker)}</text>
      ${lines
        .map(
          (ln, li) => `<text x="${cx}" y="${startY + li * lineStep}" text-anchor="middle"
            font-family="${brand.fontPairSvg}" font-size="${headFont}" font-weight="900"
            fill="${brand.neutralText}">${escapeXml(ln)}</text>`
        )
        .join('')}
      <rect x="${cx - Math.round(width * 0.12)}" y="${startY + (lines.length - 1) * lineStep + Math.round(headFont * 0.55)}" width="${Math.round(width * 0.24)}" height="3" rx="1.5" fill="${accent}" fill-opacity="0.72" />
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Clean dark ledger/grid canvas backdrop used during Breakdown Mode scenes
 * so monetary figures, margins, and comparisons stand out crisply.
 */
export async function renderMbBreakdownBackdropPng(params: {
  brandTheme?: SignatureBrandThemeConfig;
  width?: number;
  height?: number;
  label?: string;
  subLabel?: string;
  assetType?: string;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const brand = params.brandTheme || DEFAULT_SIGNATURE_BRAND_THEME;
  const step = Math.round(Math.max(48, Math.min(width, height) / 14));
  const lines: string[] = [];
  for (let x = step; x < width; x += step) {
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="${brand.primaryAccent}" stroke-opacity="0.075" stroke-width="1" />`);
  }
  for (let y = step; y < height; y += step) {
    lines.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${brand.primaryAccent}" stroke-opacity="0.075" stroke-width="1" />`);
  }

  const rawLabel = (params.label || '').replace(/\s+/g, ' ').trim();
  const safeSub = (params.subLabel || '').replace(/\s+/g, ' ').trim();
  const isCardStage = width >= 900 && height >= 540 && rawLabel.length >= 4;

  let cardSvg = '';
  if (isCardStage) {
    const kindBadge =
      params.assetType === 'comparison_card'
        ? 'COMPARISON LEDGER'
        : params.assetType === 'data_card'
          ? 'DATA BRIEF'
          : 'MATH LEDGER';
    const cardW = Math.round(width * (isLandscape ? 0.72 : 0.88));
    const cardX = Math.round((width - cardW) / 2);
    const wrappedTitle = wrapCaptionLines(rawLabel, isLandscape ? 32 : 20).slice(0, 3);
    const titleFont = Math.round(isLandscape ? height * (wrappedTitle.length >= 3 ? 0.046 : 0.054) : width * 0.056);
    const titleLineH = Math.round(titleFont * 1.28);
    const tagFont = Math.round(height * 0.019);

    // Extract up to 3 numeric/currency tokens from label + subLabel to render KPI ledger pills inside the board
    const combined = `${rawLabel} ${safeSub}`;
    const rawMatches = [...combined.matchAll(/(?:[₹$€£]\s*[\d,]+(?:\.[\d]+)?\+?(?:\s*(?:Lakh|Cr|Crore|K|लाख|करोड़|हज़ार))?|[\d]+(?:\.[\d]+)?%|\b\d{1,3}(?:,\d{2,3})+\b)/gi)]
      .map((m) => m[0].replace(/\s+/g, ' ').trim())
      .filter((v, idx, arr) => v && arr.indexOf(v) === idx);
    const numMatches = rawMatches
      .filter((tok) => !rawMatches.some((other) => other !== tok && other.length > tok.length && other.includes(tok)))
      .slice(0, 3);

    const kpiRowH = numMatches.length > 0 ? Math.round(height * 0.13) : 0;
    const padY = Math.round(height * 0.042);
    const subRowH = safeSub && safeSub.toLowerCase() !== rawLabel.toLowerCase() ? Math.round(height * 0.048) : 0;
    const cardH = Math.round(padY * 2 + tagFont * 1.8 + wrappedTitle.length * titleLineH + subRowH + (kpiRowH > 0 ? kpiRowH + padY * 0.65 : 0));
    const cardY = Math.round((height - cardH) * 0.44);
    const cx = Math.round(width / 2);
    const tagY = cardY + padY + tagFont;
    const titleStartY = tagY + Math.round(titleFont * 1.32);

    const titleLinesSvg = wrappedTitle
      .map((ln, li) => {
        const y = titleStartY + li * titleLineH;
        const tspans = ln
          .split(/\s+/)
          .filter(Boolean)
          .map((w, wi, arr) => {
            const isNum = /[₹$€£%\d\u0966-\u096F=]/.test(w);
            const isLoss = /loss|cost|trap|debt|interest|tax|gst|nuksan|karz|byaaj|नुकसान|कर्ज|ब्याज/i.test(w);
            const isProfit = /profit|save|saving|free|auto-pay|bachat|munafa|बचत|मुनाफा/i.test(w);
            const fill = isLoss ? brand.lossColor : isProfit ? brand.profitColor : isNum ? brand.primaryAccent : brand.neutralText;
            return `<tspan fill="${fill}">${escapeXml(w)}${wi < arr.length - 1 ? ' ' : ''}</tspan>`;
          })
          .join('');
        return `<text x="${cx}" y="${y}" text-anchor="middle" xml:space="preserve"
          font-family="${brand.fontPairSvg}" font-size="${titleFont}" font-weight="900">${tspans}</text>`;
      })
      .join('\n');

    const subY = titleStartY + wrappedTitle.length * titleLineH + Math.round(tagFont * 0.4);
    const subSvg =
      subRowH > 0
        ? `<text x="${cx}" y="${subY}" text-anchor="middle" font-family="${brand.fontPairSvg}" font-size="${Math.round(tagFont * 1.15)}" font-weight="600" fill="${brand.mutedText}">${escapeXml(truncateOnWordBoundary(safeSub, 66))}</text>`
        : '';

    let kpiSvg = '';
    if (numMatches.length > 0) {
      const kpiTop = cardY + cardH - padY - kpiRowH + Math.round(height * 0.01);
      const tileGap = Math.round(cardW * 0.032);
      const innerW = Math.round(cardW * 0.86);
      const tileW = Math.round((innerW - tileGap * (numMatches.length - 1)) / numMatches.length);
      const startTileX = Math.round((width - innerW) / 2);
      const kpiFont = Math.round(height * (numMatches.length === 1 ? 0.056 : 0.046));
      kpiSvg = numMatches
        .map((tok, idx) => {
          const tx = startTileX + idx * (tileW + tileGap);
          const isLossTok = /interest|tax|gst|debt|3\.5|42|18|95,000/i.test(`${rawLabel} ${tok}`);
          const accentCol = isLossTok ? brand.lossColor : brand.primaryAccent;
          return `
            <rect x="${tx}" y="${kpiTop}" width="${tileW}" height="${kpiRowH}" rx="12" ry="12"
                  fill="rgba(2, 6, 23, 0.72)" stroke="${accentCol}" stroke-opacity="0.58" stroke-width="2" />
            <text x="${tx + Math.round(tileW / 2)}" y="${kpiTop + Math.round(kpiRowH * 0.63)}" text-anchor="middle"
                  font-family="${brand.fontPairSvg}" font-size="${kpiFont}" font-weight="900" fill="${accentCol}">${escapeXml(tok)}</text>
          `;
        })
        .join('\n');
    }

    cardSvg = `
      <g>
        <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="18" ry="18"
              fill="${brand.primarySurface}" fill-opacity="0.90" stroke="${brand.primaryAccent}" stroke-opacity="0.52" stroke-width="2.2" />
        <rect x="${cardX}" y="${cardY}" width="${cardW}" height="6" rx="3" fill="${brand.primaryAccent}" />
        <text x="${cx}" y="${tagY}" text-anchor="middle" font-family="${brand.fontPairSvg}"
              font-size="${tagFont}" font-weight="800" fill="${brand.primaryAccent}" letter-spacing="2.4">${escapeXml(kindBadge)}</text>
        ${titleLinesSvg}
        ${subSvg}
        ${kpiSvg}
      </g>
    `;
  }

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="bdBg" cx="50%" cy="42%" r="72%">
          <stop offset="0%" stop-color="${brand.primarySurface}" />
          <stop offset="100%" stop-color="${brand.primaryBg}" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="${width}" height="${height}" fill="url(#bdBg)" />
      ${lines.join('')}
      ${cardSvg}
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}
