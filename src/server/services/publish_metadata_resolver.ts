import fs from 'fs';
import path from 'path';
import type { AppDb } from '../db/app_db';
import { config } from '../config';
import {
  AI_MEDIA_DISCLOSURE_TEXT,
  FULL_DESCRIPTION_DISCLAIMER_TEXT,
  stripAnyDisclaimer,
} from '../../shared/legalDisclaimer';
import {
  buildMultiPlatformSeoPack,
  formatYouTubeShortsTitle,
  type MBScriptBlueprint,
} from '../../shared/mbRahasyaTypes';
import {
  PLATFORM_POLICIES,
  buildYouTubeSnippetTags,
  formatCompliantPostCopy,
  listPublicSocialAccounts,
  resolvePlatformCredentials,
  type SocialPlatform,
} from '../engines/social_publisher';
import { listSocialProfiles } from './autopilot_service';

export interface RenderedChapterEntry {
  index: number;
  startSec: number;
  endSec: number;
  timestamp: string;
  title: string;
  line: string;
}

export interface ResolvedChapterSet {
  chapters: RenderedChapterEntry[];
  lines: string[];
  source: 'rendered_actual' | 'blueprint_estimate' | 'none';
  youtubeValid: boolean;
  validationNote: string;
}

export interface ResolvedJobPublishContext {
  scriptId: number | null;
  jobId: string;
  title: string;
  format: 'vertical' | 'landscape';
  aspectRatio: '9:16' | '16:9';
  language: 'hi' | 'hinglish';
  defaultLanguage: 'hi' | 'en';
  epic: string;
  pillar: string;
  sourceRef: string;
  mp4Path: string;
  mp4Exists: boolean;
  mp4SizeBytes: number;
  mp4DurationSec: number | null;
  mp4Resolution: string | null;
  mp4Codec: string | null;
  mp4AudioCodec: string | null;
  mp4Lufs: number | null;
  voiceProviderUsed: string | null;
  fallbackUsed: boolean;
  thumbnailPath: string | null;
  thumbnailExists: boolean;
  thumbnailSizeBytes: number;
  thumbnailWithinYtLimit: boolean;
  thumbnailUrl: string | null;
  syntheticMediaDisclosure: true;
  syntheticMediaLockedReason: string;
  alteredOrSyntheticLabel: string;
  customDisclaimer: string | undefined;
  chapters: ResolvedChapterSet;
  youtubeCategoryId: string;
  youtubeTags: string[];
  blueprint: MBScriptBlueprint | null;
  fallbackPack: ReturnType<typeof buildMultiPlatformSeoPack> | null;
}

export interface PlatformPublishPreview {
  platform: SocialPlatform;
  readyForDryRun: boolean;
  readyForLive: boolean;
  blockers: string[];
  warnings: string[];
  credentials: {
    configured: boolean;
    enabled: boolean;
    source: 'profile' | 'database' | 'environment' | 'none';
    accountId: number | null;
    accountLabel: string;
    handle: string;
    maskedHint: string;
    tosComplianceAck: boolean;
    postsLast24h: number;
    dailyCap: number;
    minIntervalMinutes: number;
  };
  media: {
    mp4Exists: boolean;
    mp4FileName: string;
    mp4SizeBytes: number;
    mp4SizeLabel: string;
    durationSec: number | null;
    resolution: string | null;
    videoCodec: string | null;
    audioCodec: string | null;
    integratedLufs: number | null;
    voiceProviderUsed: string | null;
    thumbnailExists: boolean;
    thumbnailFileName: string | null;
    thumbnailSizeBytes: number;
    thumbnailWithinYtLimit: boolean;
    thumbnailUrl: string | null;
    requiresPublicHttpsUrl: boolean;
    publicHttpsReady: boolean;
    publicVideoUrlNote: string;
  };
  payload: {
    apiEndpoint: string;
    title: string;
    titleChars: number;
    titleMaxChars: number | null;
    rawBodyWithoutFooters: string;
    formattedDescriptionOrCaption: string;
    descriptionChars: number;
    descriptionMaxChars: number;
    chaptersIncluded: string[];
    chaptersSource: ResolvedChapterSet['source'];
    chaptersYoutubeValid: boolean;
    chaptersValidationNote: string;
    hashtagsUsed: string[];
    hashtagsMax: number;
    youtubeTags: string[];
    youtubeTagsCharTotal: number;
    youtubeCategoryId: string | null;
    youtubeCategoryLabel: string | null;
    defaultLanguage: string | null;
    defaultAudioLanguage: string | null;
    privacyStatus: string | null;
    selfDeclaredMadeForKids: boolean | null;
    containsSyntheticMedia: true;
    syntheticMediaLockedReason: string;
    alteredOrSyntheticLabel: string;
    disclaimerApplied: string;
    aiDisclosureApplied: string;
  };
}

export function formatChapterTimestamp(totalSec: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function parseTimestampToSec(ts: string): number | null {
  const m = String(ts || '').trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hrs = m[1] ? Number(m[1]) : 0;
  const mins = Number(m[2]);
  const secs = Number(m[3]);
  if (!Number.isFinite(hrs) || !Number.isFinite(mins) || !Number.isFinite(secs)) return null;
  return hrs * 3600 + mins * 60 + secs;
}

export function validateYouTubeChapters(chapters: RenderedChapterEntry[]): {
  youtubeValid: boolean;
  validationNote: string;
} {
  if (chapters.length === 0) {
    return { youtubeValid: false, validationNote: 'No chapters available.' };
  }
  if (chapters.length < 3) {
    return {
      youtubeValid: false,
      validationNote: `YouTube requires at least 3 chapters (found ${chapters.length}).`,
    };
  }
  if (Math.floor(chapters[0].startSec) !== 0) {
    return {
      youtubeValid: false,
      validationNote: `First chapter must start at 00:00 (starts at ${chapters[0].timestamp}).`,
    };
  }
  for (let i = 1; i < chapters.length; i++) {
    if (chapters[i].startSec <= chapters[i - 1].startSec) {
      return {
        youtubeValid: false,
        validationNote: `Chapter ${i + 1} (${chapters[i].timestamp}) is not strictly after chapter ${i}.`,
      };
    }
    const segLen = chapters[i].startSec - chapters[i - 1].startSec;
    if (segLen < 10) {
      return {
        youtubeValid: false,
        validationNote: `Chapter ${i} is ${segLen.toFixed(1)}s (< 10s YouTube minimum).`,
      };
    }
  }
  const lastSegLen = chapters[chapters.length - 1].endSec - chapters[chapters.length - 1].startSec;
  if (lastSegLen > 0 && lastSegLen < 10) {
    return {
      youtubeValid: false,
      validationNote: `Final chapter is ${lastSegLen.toFixed(1)}s (< 10s YouTube minimum).`,
    };
  }
  return {
    youtubeValid: true,
    validationNote: `Valid YouTube chapters (${chapters.length} markers starting at 00:00, each >= 10s).`,
  };
}

export function resolveChapterSet(
  report: Record<string, unknown> | null,
  blueprintChapters: string[] | undefined,
  totalDurationSec?: number | null
): ResolvedChapterSet {
  const rawRendered = Array.isArray(report?.renderedChapters) ? report!.renderedChapters : [];
  const rendered: RenderedChapterEntry[] = rawRendered
    .map((entry, idx) => {
      const e = entry as Partial<RenderedChapterEntry>;
      const startSec = Number(e?.startSec);
      const endSec = Number(e?.endSec);
      const title = String(e?.title || '').trim();
      if (!Number.isFinite(startSec) || !title) return null;
      const safeStart = idx === 0 ? 0 : Math.max(0, startSec);
      const timestamp = formatChapterTimestamp(safeStart);
      return {
        index: typeof e?.index === 'number' ? e.index : idx,
        startSec: Number(safeStart.toFixed(3)),
        endSec: Number.isFinite(endSec) ? Number(Math.max(safeStart, endSec).toFixed(3)) : safeStart,
        timestamp,
        title,
        line: `${timestamp} ${title}`,
      };
    })
    .filter((c): c is RenderedChapterEntry => Boolean(c));

  if (rendered.length > 0) {
    const check = validateYouTubeChapters(rendered);
    return {
      chapters: rendered,
      lines: rendered.map((c) => c.line),
      source: 'rendered_actual',
      youtubeValid: check.youtubeValid,
      validationNote: check.validationNote,
    };
  }

  const fallbackLines = Array.isArray(blueprintChapters)
    ? blueprintChapters.map((l) => String(l || '').trim()).filter(Boolean)
    : [];
  if (fallbackLines.length > 0) {
    const parsedEntries: RenderedChapterEntry[] = [];
    for (let i = 0; i < fallbackLines.length; i++) {
      const line = fallbackLines[i];
      const match = line.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2})\s*[-–—]?\s*(.+)$/);
      if (!match) continue;
      const startSec = parseTimestampToSec(match[1]);
      if (startSec === null) continue;
      parsedEntries.push({
        index: i,
        startSec,
        endSec: startSec,
        timestamp: formatChapterTimestamp(startSec),
        title: match[2].trim(),
        line: `${formatChapterTimestamp(startSec)} ${match[2].trim()}`,
      });
    }
    for (let i = 0; i < parsedEntries.length; i++) {
      parsedEntries[i].endSec =
        i + 1 < parsedEntries.length
          ? parsedEntries[i + 1].startSec
          : Math.max(parsedEntries[i].startSec, Number(totalDurationSec || parsedEntries[i].startSec));
    }
    const check = validateYouTubeChapters(parsedEntries);
    return {
      chapters: parsedEntries,
      lines: fallbackLines,
      source: 'blueprint_estimate',
      youtubeValid: check.youtubeValid,
      validationNote: `${check.validationNote} (Using static blueprint estimate — re-render video to lock exact audio timestamps.)`,
    };
  }

  return {
    chapters: [],
    lines: [],
    source: 'none',
    youtubeValid: false,
    validationNote: 'No chapters found in render report or blueprint.',
  };
}

export function appendChaptersBlock(body: string, chapterLines: string[]): string {
  const clean = (body || '').trim();
  if (!chapterLines.length) return clean;
  if (/\b00:00\b/.test(clean) && /Chapters:/i.test(clean)) {
    // Strip any stale Chapters block before appending the authoritative rendered chapters
    const stripped = clean.replace(/\n{0,2}Chapters:\s*(?:\n\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s+.*)+/gi, '').trim();
    return `${stripped}\n\nChapters:\n${chapterLines.join('\n')}`.trim();
  }
  if (/\b00:00\b/.test(clean)) {
    return clean;
  }
  return clean ? `${clean}\n\nChapters:\n${chapterLines.join('\n')}` : `Chapters:\n${chapterLines.join('\n')}`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseJsonSafe<T>(val: unknown, fallback: T): T {
  if (!val) return fallback;
  if (typeof val === 'object') return val as T;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/**
 * Resolves authoritative render + script metadata for any render jobId so direct publish,
 * queue workers, auto-pipeline, and the metadata inspector all send identical fields.
 */
export async function resolvePublishMetadataByJobOrScript(
  db: AppDb,
  input: { scriptId?: number | null; jobId?: string | null }
): Promise<ResolvedJobPublishContext | null> {
  let scriptRow: Record<string, unknown> | null = null;
  let renderRow: Record<string, unknown> | null = null;

  if (input.scriptId && input.scriptId > 0) {
    scriptRow =
      (await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, input.scriptId)) || null;
  }
  const candidateJobId = input.jobId || (scriptRow?.render_job_id ? String(scriptRow.render_job_id) : '');
  if (candidateJobId) {
    renderRow =
      (await db.get<Record<string, unknown>>(
        `SELECT job_id, format, output_path, input_manifest, validation_report
         FROM render_jobs WHERE job_id = ? LIMIT 1`,
        candidateJobId
      )) || null;
  }
  if (!scriptRow && renderRow) {
    const manifest = parseJsonSafe<Record<string, unknown>>(renderRow.input_manifest, {});
    const manifestScriptId = Number(manifest.scriptId || 0);
    if (manifestScriptId > 0) {
      scriptRow =
        (await db.get<Record<string, unknown>>(`SELECT * FROM mb_scripts WHERE id = ? LIMIT 1`, manifestScriptId)) || null;
    }
  }

  if (!scriptRow && !renderRow) return null;

  const jobId = String(renderRow?.job_id || scriptRow?.render_job_id || input.jobId || '');
  const bp = scriptRow ? parseJsonSafe<MBScriptBlueprint | null>(scriptRow.script_json, null) : null;
  const report = renderRow ? parseJsonSafe<Record<string, unknown> | null>(renderRow.validation_report, null) : null;
  const qaMetrics = parseJsonSafe<Record<string, unknown>>(
    (report?.qaGate as Record<string, unknown> | undefined)?.metrics,
    {}
  );

  const isVertical =
    bp?.aspectRatio === '9:16' ||
    String(renderRow?.format || '').toLowerCase() === 'vertical';
  const format: 'vertical' | 'landscape' = isVertical ? 'vertical' : 'landscape';
  const aspectRatio: '9:16' | '16:9' = isVertical ? '9:16' : '16:9';
  const language: 'hi' | 'hinglish' = bp?.language === 'hinglish' ? 'hinglish' : 'hi';
  const defaultLanguage: 'hi' | 'en' = language === 'hinglish' ? 'en' : 'hi';
  const title = String(bp?.title || scriptRow?.title || 'Finance ki files');
  const epic = String(bp?.epic || scriptRow?.epic || 'empires');
  const pillar = String(bp?.pillar || scriptRow?.pillar || 'corporate_strategy');
  const sourceRef = String(bp?.sourceRef || '');

  const rawMp4Candidates = [
    renderRow?.output_path ? String(renderRow.output_path) : '',
    scriptRow?.video_path ? String(scriptRow.video_path) : '',
    jobId && /^[a-zA-Z0-9._-]+$/.test(jobId) ? path.join(config.generatedDir, `${jobId}.mp4`) : '',
  ].filter(Boolean);
  const mp4Path = rawMp4Candidates.find((p) => fs.existsSync(p)) || rawMp4Candidates[0] || '';
  const mp4Exists = Boolean(mp4Path && fs.existsSync(mp4Path));
  const mp4SizeBytes = mp4Exists ? fs.statSync(mp4Path).size : 0;

  const coverCandidate =
    jobId && /^[a-zA-Z0-9._-]+$/.test(jobId)
      ? path.resolve(config.generatedDir, `${jobId}_cover.jpg`)
      : '';
  const safeCoverPath =
    coverCandidate &&
    coverCandidate.startsWith(path.resolve(config.generatedDir) + path.sep) &&
    fs.existsSync(coverCandidate)
      ? coverCandidate
      : null;
  const thumbnailSizeBytes = safeCoverPath ? fs.statSync(safeCoverPath).size : 0;

  const mp4DurationSec =
    typeof report?.durationSec === 'number'
      ? Number(report.durationSec)
      : typeof qaMetrics.containerDurationSec === 'number'
        ? Number(qaMetrics.containerDurationSec)
        : null;
  const mp4Resolution =
    typeof report?.resolution === 'string'
      ? report.resolution
      : typeof qaMetrics.width === 'number' && typeof qaMetrics.height === 'number'
        ? `${qaMetrics.width}x${qaMetrics.height}`
        : null;

  const chapters = resolveChapterSet(report, bp?.chapters, mp4DurationSec);

  const selectedHookIdx = Number(scriptRow?.selected_hook_index ?? bp?.selectedHookIndex ?? 0);
  const fallbackPack = bp
    ? buildMultiPlatformSeoPack({
        title: bp.title || title,
        titleHinglish: bp.titleHinglish,
        summary: bp.seoDescription || bp.hooks?.[selectedHookIdx]?.spokenLine || title,
        yearTag: bp.yearTag,
        epic: bp.epic,
        pillar: bp.pillar,
        sourceType: bp.sourceType,
        sourceRef: bp.sourceRef,
        characters: bp.characters,
        hookLine: bp.hooks?.[selectedHookIdx]?.spokenLine,
        ctaLoopLine: bp.ctaLoopLine,
        hashtags: bp.hashtags,
      })
    : null;

  const rawYtTags = bp?.youtubeTags?.length
    ? bp.youtubeTags
    : bp?.socialSeo?.youtube?.tags?.length
      ? bp.socialSeo.youtube.tags
      : fallbackPack?.socialSeo.youtube.tags || [];

  const episodeCustomDisclaimer =
    (
      (language === 'hinglish'
        ? bp?.compliance?.financialDisclaimerHinglish
        : bp?.compliance?.financialDisclaimerHi) ||
      bp?.compliance?.financialDisclaimerHinglish ||
      bp?.compliance?.financialDisclaimerHi ||
      ''
    ).trim() || undefined;

  const alteredOrSyntheticLabel =
    bp?.compliance?.alteredOrSyntheticLabel?.trim() ||
    'AI-assisted visuals and synthetic voice narration for educational presentation.';

  return {
    scriptId: scriptRow ? Number(scriptRow.id) : null,
    jobId,
    title,
    format,
    aspectRatio,
    language,
    defaultLanguage,
    epic,
    pillar,
    sourceRef,
    mp4Path,
    mp4Exists,
    mp4SizeBytes,
    mp4DurationSec,
    mp4Resolution,
    mp4Codec: typeof report?.codec === 'string' ? report.codec : null,
    mp4AudioCodec: typeof report?.audioCodec === 'string' ? report.audioCodec : null,
    mp4Lufs: typeof qaMetrics.integratedLufs === 'number' ? Number(qaMetrics.integratedLufs) : null,
    voiceProviderUsed: typeof report?.voiceProviderUsed === 'string' ? report.voiceProviderUsed : null,
    fallbackUsed: Boolean(report?.fallbackUsed),
    thumbnailPath: safeCoverPath,
    thumbnailExists: Boolean(safeCoverPath),
    thumbnailSizeBytes,
    thumbnailWithinYtLimit: Boolean(safeCoverPath && thumbnailSizeBytes > 0 && thumbnailSizeBytes <= 2 * 1024 * 1024),
    thumbnailUrl: safeCoverPath ? `/api/v1/mb/render-jobs/${encodeURIComponent(jobId)}/cover.jpg` : null,
    // Policy-locked: this studio produces AI-assisted visuals and/or synthetic TTS narration.
    syntheticMediaDisclosure: true,
    syntheticMediaLockedReason:
      'Locked ON by YouTube Altered/Synthetic Content policy (studio uses synthetic narration and/or AI-generated visuals).',
    alteredOrSyntheticLabel,
    customDisclaimer: episodeCustomDisclaimer,
    chapters,
    youtubeCategoryId: '27',
    youtubeTags: rawYtTags,
    blueprint: bp,
    fallbackPack,
  };
}

/**
 * Builds an exact, zero-secret per-platform metadata preview matching what publishVideoToPlatform()
 * sends over the wire to YouTube, Instagram, or Facebook.
 */
export async function buildPlatformPublishPreviews(
  db: AppDb,
  params: {
    scriptId: number;
    platforms?: SocialPlatform[];
    overrides?: Partial<Record<SocialPlatform, { title?: string; caption?: string; hashtags?: string; tags?: string[] }>>;
  }
): Promise<{
  ctx: ResolvedJobPublishContext;
  appUrl: string;
  publicHttpsReady: boolean;
  previews: PlatformPublishPreview[];
}> {
  const ctx = await resolvePublishMetadataByJobOrScript(db, { scriptId: params.scriptId });
  if (!ctx || !ctx.blueprint) {
    throw new Error('Script not found.');
  }
  const bp = ctx.blueprint;
  const seo = bp.socialSeo || ctx.fallbackPack!.socialSeo;
  const targetPlatforms: SocialPlatform[] = params.platforms?.length
    ? Array.from(new Set(params.platforms))
    : ['youtube', 'instagram', 'facebook'];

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

  const previews: PlatformPublishPreview[] = [];

  for (const platform of targetPlatforms) {
    const ov = params.overrides?.[platform];
    const policy = PLATFORM_POLICIES[platform];
    const resolvedCreds = await resolvePlatformCredentials(db, platform);
    const activeProfile =
      profiles.find(
        (p) => p.platform === platform && p.isEnabled && p.configured && !p.isPausedByHealth && !p.policyPaused
      ) ||
      profiles.find((p) => p.platform === platform && p.configured) ||
      null;
    const pubAcc = publicAccounts.find((a) => a.platform === platform);
    const configured = Boolean(activeProfile?.configured || resolvedCreds.creds || pubAcc?.configured);
    const enabled = activeProfile ? Boolean(activeProfile.isEnabled) : Boolean(pubAcc?.isEnabled);
    const tosAck = activeProfile ? Boolean(activeProfile.tosComplianceAck) : pubAcc ? Boolean(pubAcc.tosComplianceAck) : true;
    const dailyCap = activeProfile?.dailyCap ?? pubAcc?.dailyCap ?? policy.recommendedDailyCap;
    const minIntervalMinutes = activeProfile?.minIntervalMinutes ?? pubAcc?.minIntervalMinutes ?? policy.recommendedIntervalMinutes;
    const postsLast24h = activeProfile?.postsLast24h ?? pubAcc?.postsLast24h ?? 0;

    let rawTitle = bp.seoTitle || ctx.title;
    let rawBody = bp.seoDescription || ctx.title;
    let rawHashtags = (bp.hashtags || []).join(' ');
    let rawYtTags = ctx.youtubeTags;
    let chaptersUsed: string[] = [];

    if (platform === 'youtube') {
      rawTitle = formatYouTubeShortsTitle(ov?.title || seo.youtube.title || rawTitle, ctx.format === 'vertical');
      rawBody = stripAnyDisclaimer(ov?.caption || seo.youtube.description || rawBody);
      if (ctx.chapters.lines.length > 0) {
        rawBody = appendChaptersBlock(rawBody, ctx.chapters.lines);
        chaptersUsed = ctx.chapters.lines;
      }
      rawHashtags = ov?.hashtags || seo.youtube.hashtags.join(' ') || rawHashtags;
      rawYtTags = ov?.tags?.length ? ov.tags : ctx.youtubeTags;
    } else if (platform === 'instagram') {
      rawTitle = bp.seoTitle || ctx.title;
      rawBody = stripAnyDisclaimer(ov?.caption || seo.instagram.caption || rawBody);
      rawHashtags = ov?.hashtags || seo.instagram.hashtags.join(' ') || rawHashtags;
    } else if (platform === 'facebook') {
      rawTitle = ov?.title || seo.facebook.title || rawTitle;
      rawBody = stripAnyDisclaimer(ov?.caption || seo.facebook.description || rawBody);
      rawHashtags = ov?.hashtags || seo.facebook.hashtags.join(' ') || rawHashtags;
    } else {
      rawTitle = bp.seoTitle || ctx.title;
      rawBody = stripAnyDisclaimer(ov?.caption || seo.twitter.text || rawBody);
      rawHashtags = ov?.hashtags || seo.twitter.hashtags.join(' ') || rawHashtags;
    }

    const formatted = formatCompliantPostCopy({
      platform,
      caption: rawBody,
      hashtags: rawHashtags,
      disclaimerVariant: 'finance',
      containsSyntheticMedia: true,
      customDisclaimer: ctx.customDisclaimer,
      alteredOrSyntheticLabel: ctx.alteredOrSyntheticLabel,
    });

    const ytTagsFinal = platform === 'youtube' ? buildYouTubeSnippetTags(rawYtTags, formatted.hashtagsUsed) : [];
    const ytTagsCharTotal = ytTagsFinal.reduce((sum, t, idx) => sum + t.length + (idx > 0 ? 2 : 0), 0);

    const ytPrivacyRaw = resolvedCreds.creds?.privacyStatus || process.env.YOUTUBE_PRIVACY_STATUS || 'public';
    const privacyStatus =
      platform === 'youtube'
        ? ytPrivacyRaw === 'unlisted' || ytPrivacyRaw === 'private'
          ? ytPrivacyRaw
          : 'public'
        : null;

    const blockers: string[] = [];
    const warnings: string[] = [];
    if (!ctx.mp4Exists) blockers.push('Rendered MP4 file not found on disk. Render the video first.');
    if (!configured) blockers.push(`No ${platform.toUpperCase()} API credentials configured.`);
    if (policy.requiresPublicHttpsUrl && !publicHttpsReady) {
      blockers.push('Instagram Graph API requires a public https:// APP_URL so Meta can pull the MP4.');
    }
    if (!tosAck) blockers.push('Platform Terms-of-Service acknowledgment is required.');
    if (postsLast24h >= dailyCap) blockers.push(`24h quota reached (${postsLast24h}/${dailyCap}).`);

    const { evaluatePublishEligibility } = await import('./publish_gate');
    const gate = await evaluatePublishEligibility(db, {
      jobId: ctx.jobId,
      scriptId: ctx.scriptId,
      platform,
      dryRun: false,
    });
    for (const hb of gate.hardBlockers) {
      if (!blockers.includes(hb.message)) blockers.push(hb.message);
    }
    for (const gw of gate.warnings) {
      if (!warnings.includes(gw.message)) warnings.push(gw.message);
    }

    if (platform === 'youtube') {
      if (!ctx.thumbnailExists) warnings.push('Custom cover thumbnail (_cover.jpg) is missing.');
      else if (!ctx.thumbnailWithinYtLimit) warnings.push('Cover thumbnail exceeds YouTube 2MB JPEG limit.');
      if (ctx.chapters.lines.length > 0 && !ctx.chapters.youtubeValid) {
        warnings.push(`YouTube Chapters note: ${ctx.chapters.validationNote}`);
      }
      if (ctx.chapters.source === 'blueprint_estimate') {
        warnings.push('Using static blueprint chapter timestamps — re-render to lock exact audio timestamps.');
      }
      if (privacyStatus === 'public') {
        warnings.push('YouTube privacyStatus is PUBLIC. Consider setting unlisted/private for review first.');
      }
    }
    if (!ctx.sourceRef.trim()) {
      warnings.push('No sourceRef citation provided on this documentary.');
    }

    const apiEndpoint =
      platform === 'youtube'
        ? 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'
        : platform === 'instagram'
          ? 'https://graph.facebook.com/v21.0/{ig_user_id}/media (REELS)'
          : platform === 'facebook'
            ? 'https://graph-video.facebook.com/v21.0/{page_id}/videos'
            : 'https://api.twitter.com/2/tweets';

    const disclosureLine = /^Disclosure:/i.test(ctx.alteredOrSyntheticLabel)
      ? ctx.alteredOrSyntheticLabel
      : `Disclosure: ${ctx.alteredOrSyntheticLabel}`;
    const disclaimerApplied = ctx.customDisclaimer || FULL_DESCRIPTION_DISCLAIMER_TEXT;

    previews.push({
      platform,
      readyForDryRun: true,
      readyForLive: blockers.length === 0,
      blockers,
      warnings,
      credentials: {
        configured,
        enabled,
        source: activeProfile ? 'profile' : resolvedCreds.source,
        accountId: activeProfile?.id ?? null,
        accountLabel: activeProfile?.accountLabel || pubAcc?.accountLabel || `${platform.toUpperCase()} Channel`,
        handle: activeProfile?.handle || '',
        maskedHint: pubAcc?.maskedHint || '',
        tosComplianceAck: tosAck,
        postsLast24h,
        dailyCap,
        minIntervalMinutes,
      },
      media: {
        mp4Exists: ctx.mp4Exists,
        mp4FileName: ctx.mp4Path ? path.basename(ctx.mp4Path) : `${ctx.jobId || 'unrendered'}.mp4`,
        mp4SizeBytes: ctx.mp4SizeBytes,
        mp4SizeLabel: formatBytesCompact(ctx.mp4SizeBytes),
        durationSec: ctx.mp4DurationSec,
        resolution: ctx.mp4Resolution,
        videoCodec: ctx.mp4Codec,
        audioCodec: ctx.mp4AudioCodec,
        integratedLufs: ctx.mp4Lufs,
        voiceProviderUsed: ctx.voiceProviderUsed,
        thumbnailExists: ctx.thumbnailExists,
        thumbnailFileName: ctx.thumbnailPath ? path.basename(ctx.thumbnailPath) : null,
        thumbnailSizeBytes: ctx.thumbnailSizeBytes,
        thumbnailWithinYtLimit: ctx.thumbnailWithinYtLimit,
        thumbnailUrl: ctx.thumbnailUrl,
        requiresPublicHttpsUrl: policy.requiresPublicHttpsUrl,
        publicHttpsReady,
        publicVideoUrlNote: policy.requiresPublicHttpsUrl
          ? publicHttpsReady
            ? `${appUrl}/api/v1/public-media/${ctx.jobId}?exp=...&sig=...`
            : 'Requires public https:// APP_URL (currently unset or localhost).'
          : 'Direct multipart/resumable MP4 upload (no public URL required).',
      },
      payload: {
        apiEndpoint,
        title: rawTitle,
        titleChars: rawTitle.length,
        titleMaxChars: platform === 'youtube' ? 100 : platform === 'facebook' ? 120 : null,
        rawBodyWithoutFooters: rawBody,
        formattedDescriptionOrCaption: formatted.text,
        descriptionChars: formatted.text.length,
        descriptionMaxChars: policy.maxCaptionLength,
        chaptersIncluded: chaptersUsed,
        chaptersSource: platform === 'youtube' ? ctx.chapters.source : 'none',
        chaptersYoutubeValid: platform === 'youtube' ? ctx.chapters.youtubeValid : false,
        chaptersValidationNote: platform === 'youtube' ? ctx.chapters.validationNote : 'Chapters apply to YouTube descriptions.',
        hashtagsUsed: formatted.hashtagsUsed,
        hashtagsMax: policy.maxHashtags,
        youtubeTags: ytTagsFinal,
        youtubeTagsCharTotal: ytTagsCharTotal,
        youtubeCategoryId: platform === 'youtube' ? ctx.youtubeCategoryId : null,
        youtubeCategoryLabel: platform === 'youtube' ? 'Education (27)' : null,
        defaultLanguage: platform === 'youtube' ? ctx.defaultLanguage : null,
        defaultAudioLanguage: platform === 'youtube' ? ctx.defaultLanguage : null,
        privacyStatus,
        selfDeclaredMadeForKids: platform === 'youtube' ? false : null,
        containsSyntheticMedia: true,
        syntheticMediaLockedReason: ctx.syntheticMediaLockedReason,
        alteredOrSyntheticLabel: ctx.alteredOrSyntheticLabel,
        disclaimerApplied,
        aiDisclosureApplied: policy.maxCaptionLength >= 600 ? disclosureLine : AI_MEDIA_DISCLOSURE_TEXT,
      },
    });
  }

  return { ctx, appUrl, publicHttpsReady, previews };
}
