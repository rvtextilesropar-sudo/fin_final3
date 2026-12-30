import { GoogleGenAI } from '@google/genai';
import type { AppDb } from '../db/app_db';
import {
  MB_CHARACTER_BIBLE,
  MB_HOOK_MOOD_META,
  MB_HUD_VARIANTS,
  MB_PILLAR_LABELS,
  buildMultiPlatformSeoPack,
  buildSceneImagePrompt,
  extractCharactersFromText,
  normalizeCharacterId,
  pickThemeForEpicAndMood,
  roundDurationBucket,
  type MBCameraMotion,
  type MBCropPreset,
  type MBDurationSec,
  type MBEpic,
  type MBHookMood,
  type MBMoodThemeId,
  type MBPillar,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBShotType,
  type MBSourceType,
  type MBTransition,
} from '../../shared/mbRahasyaTypes';

const GEMINI_MODEL = 'gemini-helium';

export interface RecentEpisodeHistoryEntry {
  source: 'script' | 'story';
  title: string;
  hookMood: string;
  themeId: string;
  structureType?: string;
  openingHook?: string;
  ctaPhrasing?: string;
}

export interface GenerateFinancialScriptRequest {
  topic: string;
  epic: MBEpic;
  pillar: MBPillar;
  hookMood: MBHookMood;
  durationSec: MBDurationSec;
  targetMinutes?: number;
  themeId?: MBMoodThemeId;
  characters?: string[];
  sourceHint?: string;
  preferredLanguage?: 'hi' | 'hinglish';
  fluxEnabled?: boolean;
  allowBuiltinFallback?: boolean;
  recentHistory?: RecentEpisodeHistoryEntry[];
}

export interface ExpandDocumentaryRequest {
  title: string;
  titleHinglish?: string;
  summary?: string;
  epic: MBEpic;
  pillar: MBPillar;
  sourceRef: string;
  targetMinutes: number;
  language: 'hi' | 'hinglish';
  conceptBreakdown?: string;
  realFacts?: string[];
  scenes: Array<{
    label: string;
    timestampRange?: string;
    outline: string;
  }>;
}

export interface ExpandedDocumentaryResult {
  title: string;
  language: 'hi' | 'hinglish';
  targetMinutes: number;
  estimatedWordCount: number;
  fullNarrationScript: string;
  chapters: Array<{
    chapterNumber: number;
    heading: string;
    timestampRange: string;
    narration: string;
    visualCue: string;
  }>;
}

const VALID_SHOT_TYPES: MBShotType[] = [
  'establishing_wide',
  'hero_portrait',
  'dramatic_closeup',
  'duo_confrontation',
  'action_midshot',
  'divine_reveal',
  'artifact_detail',
];

const VALID_MOTIONS: MBCameraMotion[] = [
  'zoom_in_punch',
  'slow_push',
  'pull_out_reveal',
  'pan_left',
  'pan_right',
  'drift_up',
];

const VALID_TRANSITIONS: MBTransition[] = [
  'fade',
  'fadeblack',
  'dissolve',
  'wipeleft',
  'smoothleft',
];

const VALID_SOURCE_TYPES: MBSourceType[] = [
  'public_filing',
  'central_bank_record',
  'historical_archive',
  'investigative_report',
];

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Browse any of the 5 curated financial documentaries in the Story Vault for instant use.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildFinanceSystemInstruction(): string {
  const domainList = MB_CHARACTER_BIBLE.map((c) => `${c.id} (${c.name})`).join(', ');
  return [
    'You are an award-winning investigative financial documentary writer and storyteller for "Finance ki files".',
    'MANDATORY EDITORIAL RULES (5 PILLARS):',
    '1. PRIMARY EVIDENCE FIRST: Ground every historical and financial claim in real, named filings (e.g., SEC 10-K, DRHP, SEBI adjudication orders), court judgments, central bank/parliamentary committee reports, or documented public records with exact years. Zero sensational hype, fabricated quotes, or unverified insider claims. When sources vary, use conservative approximate phrasing (e.g., "lagbhag" / "लगभग").',
    '2. MECHANISM OVER SLOGANS: Explain concrete financial mechanics—exact ratios, leverage math, balance-sheet cash-flow mismatches, settlement cycles, or regulatory loopholes—instead of generic money platitudes ("save money", "don\'t be greedy").',
    '3. HISTORIAN VOICE, ZERO FINANCIAL ADVICE: Write strictly as an investigative historian and researcher. NEVER recommend buying, selling, holding, or avoiding any security/asset, and never forecast prices.',
    '4. FRESH STRUCTURE & PHRASING: Strictly BAN stock YouTube intros ("In today\'s video...", "Welcome back...", "Aaj ke video mein hum dekhenge..."). Vary sentence rhythm across cold opens, turns, and endings, and never repeat prior episode openings, structural beats, or closing CTA phrasing.',
    '5. CONCRETE VISUAL CUES: For every scene, describe a specific physical, archival, or institutional moment grounded in that act\'s subject rather than generic filler or duplicating the thumbnail scene across acts.',
    'LANGUAGE QUALITY: Provide BOTH natural, crisp spoken Hindi in Devanagari script AND natural Indian Hinglish in Roman script (never stiff textbook translation, never mixed Cyrillic or stray characters).',
    `Assign domain subject IDs strictly from: ${domainList}.`,
    'Keep scene and thumbnail visual prompts in English describing authentic editorial documentary imagery aligned to each episode\'s distinct visualStylePrompt, with clean composition and no baked text/logos/watermarks.',
  ].join('\n');
}

function parseJsonLoose(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export async function loadRecentEpisodeHistory(
  db: AppDb,
  limit = 5
): Promise<RecentEpisodeHistoryEntry[]> {
  const safeLimit = Math.max(1, Math.min(10, Math.round(limit)));
  const out: RecentEpisodeHistoryEntry[] = [];
  const seenTitles = new Set<string>();

  const collectRow = (source: 'script' | 'story', row: Record<string, unknown>) => {
    const title = String(row.title || '').trim();
    if (!title) return;
    const normTitle = title.toLowerCase();
    if (seenTitles.has(normTitle)) return;
    seenTitles.add(normTitle);

    const bp = parseJsonLoose(row.script_json);
    const sig = parseJsonLoose(bp.episodeSignature);
    const hooks = Array.isArray(bp.hooks) ? (bp.hooks as Array<Record<string, unknown>>) : [];
    const firstHook = hooks[0];
    const openingHook = String(
      firstHook?.spokenHinglish || firstHook?.spokenDevanagari || firstHook?.spokenLine || ''
    )
      .trim()
      .slice(0, 140);
    const ctaPhrasing = String(bp.ctaLoopLineHinglish || bp.ctaLoopLine || '')
      .trim()
      .slice(0, 140);

    out.push({
      source,
      title,
      hookMood: String(row.hook_mood || row.default_hook_mood || bp.hookMood || '').trim(),
      themeId: String(row.theme_id || row.default_theme || bp.themeId || '').trim(),
      structureType: typeof sig.structureType === 'string' ? sig.structureType : undefined,
      openingHook: openingHook || undefined,
      ctaPhrasing: ctaPhrasing || undefined,
    });
  };

  try {
    const scriptRows = await db.all<Record<string, unknown>>(
      `SELECT id, title, hook_mood, theme_id, script_json FROM mb_scripts ORDER BY id DESC LIMIT ?`,
      safeLimit
    );
    for (const r of scriptRows) {
      collectRow('script', r);
      if (out.length >= safeLimit) return out;
    }
  } catch {
    // ignore if table empty or unavailable in isolated unit calls
  }

  try {
    const storyRows = await db.all<Record<string, unknown>>(
      `SELECT id, title, default_hook_mood, default_theme, script_json FROM mb_stories ORDER BY id DESC LIMIT ?`,
      safeLimit
    );
    for (const r of storyRows) {
      collectRow('story', r);
      if (out.length >= safeLimit) return out;
    }
  } catch {
    // ignore if table empty or unavailable in isolated unit calls
  }

  return out.slice(0, safeLimit);
}

function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export async function generateFinancialDocumentaryWithGemini(
  req: GenerateFinancialScriptRequest,
  options?: { db?: AppDb }
): Promise<MBScriptBlueprint> {
  const ai = getGeminiClient();
  const targetMinutes = Math.max(5, Math.min(20, Math.round(req.targetMinutes || 10)));
  const targetWords = targetMinutes * 135;
  const actCount = targetMinutes <= 8 ? 8 : targetMinutes <= 12 ? 10 : 12;
  const themeId = req.themeId || pickThemeForEpicAndMood(req.epic, req.hookMood);
  const detectedSubjects = Array.from(
    new Set([
      ...(req.characters || []).map((c) => normalizeCharacterId(c) || c.trim().toLowerCase()).filter(Boolean),
      ...extractCharactersFromText(req.topic),
    ])
  );
  const hookMeta = MB_HOOK_MOOD_META[req.hookMood];
  const recentHistory =
    Array.isArray(req.recentHistory)
      ? req.recentHistory.slice(0, 5)
      : options?.db
        ? await loadRecentEpisodeHistory(options.db, 5)
        : [];
  const fluxEnabled = req.fluxEnabled ?? false;
  const allowBuiltinFallback = req.allowBuiltinFallback ?? !fluxEnabled;
  const langOut: 'hi' | 'hinglish' = req.preferredLanguage === 'hinglish' ? 'hinglish' : 'hi';

  const historyBlock =
    recentHistory.length > 0
      ? [
          'RECENT EPISODES ALREADY IN STUDIO ARCHIVE (ANTI-REPETITION MANDATE):',
          ...recentHistory.map(
            (h, idx) =>
              `  ${idx + 1}. Title="${h.title}" | hookMood=${h.hookMood || 'n/a'} | theme=${h.themeId || 'n/a'} | structure=${h.structureType || 'n/a'} | opening="${h.openingHook || 'n/a'}" | cta="${h.ctaPhrasing || 'n/a'}"`
          ),
          'ANTI-REPETITION RULES:',
          '- Choose a DIFFERENT narrative structureType from the episodes above (e.g., forensic_reverse_timeline, two_rival_empires, systemic_domino_cascade, chronological_rise_and_fall, trial_and_fallout, hidden_balance_sheet_audit).',
          '- Do NOT mirror prior titles, opening hook sentences, transitional catchphrases, or CTA closing wording.',
          '- Craft an original visual aesthetic (episodeSignature.visualStylePrompt) tailored strictly to this story era, geography, and mood.',
        ].join('\n')
      : '';

  const prompt = [
    `Create a full-length, narration-ready ${targetMinutes}-minute YouTube financial documentary blueprint (approximately ${targetWords} spoken words total) for Finance ki files.`,
    `Topic: "${req.topic}"`,
    `Series: ${req.epic}`,
    `Category: ${MB_PILLAR_LABELS[req.pillar]}`,
    `Primary Hook Angle: ${hookMeta.label} (${hookMeta.hint})`,
    detectedSubjects.length > 0 ? `Domain tags: ${detectedSubjects.join(', ')}` : '',
    req.sourceHint ? `Preferred real source: ${req.sourceHint}` : '',
    historyBlock,
    'Deliver:',
    '- Title in both natural Devanagari Hindi (title) and Roman Hinglish (titleHinglish).',
    '- Real verifiable sourceRef and sourceType.',
    '- 2–3 verified factual anchors in realFacts (concise, accurate English sentences).',
    '- Plain-language explanation of the core financial concept (conceptBreakdownHi + conceptBreakdownHinglish).',
    '- episodeSignature: distinct structureType, custom English visualStylePrompt (specific photography medium, lighting, lens, palette tailored to THIS era/topic), musicEra token (e.g. 1990s_analog_tension, 2008_subprime_pulse, modern_terminal_dark), and hudVariant (editorial_minimal | archival_dossier | modern_terminal | classic_cinema).',
    '- Episode-specific closing CTA in both Devanagari Hindi (ctaLoopLineHi) and Roman Hinglish (ctaLoopLineHinglish) tied directly to this story\'s takeaway + next-episode tease topic.',
    '- pinnedComment (hi & hinglish discussion question for viewers), endScreen (teaseNextStoryKey slug + ctaSec 15 + cardPlacement), and compliance (financialDisclaimerHi, financialDisclaimerHinglish, syntheticMediaDisclosure: true, alteredOrSyntheticLabel).',
    '- Thumbnail concept (headlineHi, headlineHinglish, visualScene, colorScheme).',
    '- 3 alternative opening hooks (spokenDevanagari + spokenHinglish + onScreenText + onScreenTextHinglish).',
    `- ${actCount} rich, continuous documentary acts covering Cold Open Hook, Origin & Background, How The Money Worked, Turning Points, Fallout & Revelation, and Lasting Lesson & Outro (with role: "cta" grouped at the tail) with timestampRange spanning 00:00 to ${String(targetMinutes).padStart(2, '0')}:00.`,
    `- Write full spoken paragraphs (~${Math.round(targetWords / actCount)} words per act) in both natural Devanagari Hindi and Roman Hinglish so the video actually runs ~${targetMinutes} minutes when voiced, plus a unique scene visualCue (Shot A focal composition), a distinct secondaryImagePrompt (Shot B cutaway angle in English), bgmMood for that act, and 1–3 emphasisWords.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const responseSchema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      titleHinglish: { type: 'string' },
      yearTag: { type: 'string' },
      sourceType: { type: 'string', enum: VALID_SOURCE_TYPES },
      sourceRef: { type: 'string' },
      summary: { type: 'string' },
      conceptBreakdownHi: { type: 'string' },
      conceptBreakdownHinglish: { type: 'string' },
      realFacts: { type: 'array', items: { type: 'string' } },
      episodeSignature: {
        type: 'object',
        properties: {
          structureType: { type: 'string' },
          visualStylePrompt: { type: 'string' },
          musicEra: { type: 'string' },
          hudVariant: { type: 'string', enum: MB_HUD_VARIANTS },
        },
        required: ['structureType', 'visualStylePrompt', 'musicEra', 'hudVariant'],
      },
      ctaLoopLineHi: { type: 'string' },
      ctaLoopLineHinglish: { type: 'string' },
      pinnedComment: {
        type: 'object',
        properties: {
          hi: { type: 'string' },
          hinglish: { type: 'string' },
        },
        required: ['hi', 'hinglish'],
      },
      endScreen: {
        type: 'object',
        properties: {
          teaseNextStoryKey: { type: 'string' },
          ctaSec: { type: 'number' },
          cardPlacement: { type: 'string' },
        },
        required: ['teaseNextStoryKey', 'ctaSec', 'cardPlacement'],
      },
      compliance: {
        type: 'object',
        properties: {
          financialDisclaimerHi: { type: 'string' },
          financialDisclaimerHinglish: { type: 'string' },
          syntheticMediaDisclosure: { type: 'boolean' },
          alteredOrSyntheticLabel: { type: 'string' },
        },
        required: [
          'financialDisclaimerHi',
          'financialDisclaimerHinglish',
          'syntheticMediaDisclosure',
          'alteredOrSyntheticLabel',
        ],
      },
      thumbnailConcept: {
        type: 'object',
        properties: {
          headlineHi: { type: 'string' },
          headlineHinglish: { type: 'string' },
          visualScene: { type: 'string' },
          colorScheme: { type: 'string' },
        },
        required: ['headlineHi', 'headlineHinglish', 'visualScene', 'colorScheme'],
      },
      hooks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            mood: { type: 'string', enum: ['emotional', 'enthusiastic', 'strange', 'question', 'twist', 'connection'] },
            label: { type: 'string' },
            spokenDevanagari: { type: 'string' },
            spokenHinglish: { type: 'string' },
            onScreenText: { type: 'string' },
            onScreenTextHinglish: { type: 'string' },
            highlightWords: { type: 'array', items: { type: 'string' } },
          },
          required: ['mood', 'label', 'spokenDevanagari', 'spokenHinglish', 'onScreenText', 'onScreenTextHinglish', 'highlightWords'],
        },
      },
      scenes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            role: { type: 'string', enum: ['hook', 'setup', 'mystery', 'twist', 'reveal', 'cta'] },
            timestampRange: { type: 'string' },
            durationSec: { type: 'number' },
            narrationDevanagari: { type: 'string' },
            narrationHinglish: { type: 'string' },
            onScreenCaption: { type: 'string' },
            onScreenCaptionHinglish: { type: 'string' },
            captionHighlightWords: { type: 'array', items: { type: 'string' } },
            emphasisWords: { type: 'array', items: { type: 'string' } },
            bgmMood: { type: 'string' },
            visualCue: { type: 'string' },
            secondaryImagePrompt: { type: 'string' },
            characters: { type: 'array', items: { type: 'string' } },
            shotType: { type: 'string', enum: VALID_SHOT_TYPES },
            cameraMotion: { type: 'string', enum: VALID_MOTIONS },
            transition: { type: 'string', enum: VALID_TRANSITIONS },
          },
          required: [
            'label', 'role', 'timestampRange', 'durationSec',
            'narrationDevanagari', 'narrationHinglish',
            'onScreenCaption', 'onScreenCaptionHinglish',
            'captionHighlightWords', 'visualCue', 'secondaryImagePrompt',
            'characters', 'shotType', 'cameraMotion', 'transition',
          ],
        },
      },
    },
    required: [
      'title', 'titleHinglish', 'yearTag', 'sourceType', 'sourceRef', 'summary',
      'conceptBreakdownHi', 'conceptBreakdownHinglish', 'realFacts',
      'episodeSignature', 'ctaLoopLineHi', 'ctaLoopLineHinglish',
      'pinnedComment', 'endScreen', 'compliance',
      'thumbnailConcept', 'hooks', 'scenes',
    ],
  };

  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: buildFinanceSystemInstruction(),
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
      store: false,
    });
  } catch (err) {
    const wrapped = new Error(`Gemini documentary generation failed: ${err instanceof Error ? err.message : String(err)}`);
    (wrapped as Error & { statusCode?: number }).statusCode = 502;
    throw wrapped;
  }

  const rawText = interaction.output_text;
  if (!rawText || !rawText.trim()) {
    const err = new Error('Gemini returned an empty response. Please retry.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const parsed = JSON.parse(rawText) as Record<string, any>;
  const safeSourceType: MBSourceType = VALID_SOURCE_TYPES.includes(parsed.sourceType)
    ? parsed.sourceType
    : 'historical_archive';

  const subjects = detectedSubjects.length > 0 ? detectedSubjects : ['wall_street', 'archive_history'];
  const durationSec = roundDurationBucket(targetMinutes * 60);

  const visualStylePrompt = `${req.topic} historical documentary archival photography, authentic period atmosphere, natural editorial contrast`;
  const musicEra = `${req.epic}_${req.hookMood}_underscore`;

  const hooks = (Array.isArray(parsed.hooks) ? parsed.hooks : []).slice(0, 3).map((h: any, i: number) => ({
    index: i,
    mood: (['emotional', 'enthusiastic', 'strange', 'question', 'twist', 'connection'].includes(h.mood) ? h.mood : req.hookMood) as MBHookMood,
    label: String(h.label || `Hook ${i + 1}`),
    spokenLine: String(langOut === 'hinglish' ? h.spokenHinglish || h.spokenDevanagari || '' : h.spokenDevanagari || '').trim(),
    spokenDevanagari: String(h.spokenDevanagari || '').trim(),
    spokenHinglish: String(h.spokenHinglish || '').trim(),
    onScreenText: String(h.onScreenText || '').trim(),
    onScreenTextHinglish: String(h.onScreenTextHinglish || '').trim(),
    highlightWords: Array.isArray(h.highlightWords) ? h.highlightWords.slice(0, 3).map(String) : [],
  }));

  const rawScenesArr = Array.isArray(parsed.scenes) ? parsed.scenes.slice(0, 24) : [];
  let cursorSec = 0;
  const builtinFallbackPool = [
    'fin_builtin_wallstreet_hall',
    'fin_builtin_central_bank_vault',
    'fin_builtin_crisis_ticker',
    'fin_builtin_archive_ledger',
    'fin_builtin_boardroom_table',
    ...(req.epic === 'india' ? ['fin_builtin_mumbai_skyline'] : []),
  ];

  const scenes: MBSceneBeat[] = rawScenesArr.map((s: any, idx: number) => {
    const scDur = Math.max(
      20,
      Math.round(Number(s.durationSec) || Math.round(durationSec / Math.max(1, rawScenesArr.length)))
    );
    const startSec = cursorSec;
    cursorSec += scDur;
    const role = (['hook', 'setup', 'mystery', 'twist', 'reveal', 'cta'].includes(s.role)
      ? s.role
      : 'setup') as MBSceneBeat['role'];
    const visualCue = String(s.visualCue || s.label || `${req.topic} scene ${idx + 1}`).trim();
    const sceneImagePrompt = buildSceneImagePrompt(
      {
        imagePrompt: visualCue,
        visualCue,
        narrationLine: String(s.narrationDevanagari || '').trim(),
        onScreenCaption: String(s.onScreenCaption || '').trim(),
        characters: subjects,
        shotType: VALID_SHOT_TYPES.includes(s.shotType) ? s.shotType : 'establishing_wide',
        moodTheme: themeId,
      },
      req.epic,
      { visualStylePrompt, musicEra }
    );
    const rawSecPrompt = String(s.secondaryImagePrompt || `Close-up evidentiary cutaway of: ${visualCue}`).trim();
    const secondaryImagePrompt = rawSecPrompt.toLowerCase().includes(visualStylePrompt.slice(0, 20).toLowerCase())
      ? rawSecPrompt
      : `${rawSecPrompt}. Visual style: ${visualStylePrompt}, no text, no logos, no watermarks.`;

    const emphasisWords = Array.isArray(s.emphasisWords)
      ? s.emphasisWords.slice(0, 4).map(String)
      : Array.isArray(s.captionHighlightWords)
        ? s.captionHighlightWords.slice(0, 3).map(String)
        : [];
    const bgmMood = String(s.bgmMood || role).trim();

    return {
      sceneIndex: idx + 1,
      label: String(s.label || `Act ${idx + 1}`),
      role,
      hookShift: idx === 1 || idx === Math.floor(rawScenesArr.length / 2),
      durationSec: scDur,
      narrationLine: String(
        langOut === 'hinglish' ? s.narrationHinglish || s.narrationDevanagari || '' : s.narrationDevanagari || ''
      ).trim(),
      narrationDevanagari: String(s.narrationDevanagari || '').trim(),
      narrationHinglish: String(s.narrationHinglish || '').trim(),
      onScreenCaption: String(s.onScreenCaption || '').trim(),
      onScreenCaptionHinglish: String(s.onScreenCaptionHinglish || '').trim(),
      captionHighlightWords: Array.isArray(s.captionHighlightWords) ? s.captionHighlightWords.slice(0, 3).map(String) : [],
      visualCue,
      characters: Array.isArray(s.characters) && s.characters.length > 0 ? s.characters.map(String) : subjects,
      shotType: VALID_SHOT_TYPES.includes(s.shotType) ? s.shotType : 'establishing_wide',
      cameraMotion: VALID_MOTIONS.includes(s.cameraMotion) ? s.cameraMotion : 'slow_push',
      transition: VALID_TRANSITIONS.includes(s.transition) ? s.transition : 'dissolve',
      moodTheme: themeId,
      cropPreset: 'full',
      imageAssetKey: fluxEnabled || !allowBuiltinFallback ? '' : builtinFallbackPool[idx % builtinFallbackPool.length],
      imagePrompt: sceneImagePrompt,
      secondaryImagePrompt,
      audioCues: {
        bgmMood,
        emphasisWords,
      },
    };
  });

  const finalTitle = String(parsed.title || req.topic).trim();
  const ctaHi =
    String(parsed.ctaLoopLineHi || '').trim() ||
    `${finalTitle} से मिला सबक याद रखिए — अगली वित्तीय जांच के लिए कमेंट में अपनी राय लिखें।`;
  const ctaHg =
    String(parsed.ctaLoopLineHinglish || '').trim() ||
    `${String(parsed.titleHinglish || finalTitle).trim()} ki is case study par aapka kya view hai? Comments mein zaroor batayein.`;

  const chapters: string[] = [];
  let chapCursor = 0;
  for (const sc of scenes) {
    chapters.push(`${formatMmSs(chapCursor)} ${sc.label}`);
    chapCursor += sc.durationSec;
  }

  const rawCompliance = (parsed.compliance && typeof parsed.compliance === 'object' ? parsed.compliance : {}) as Record<string, unknown>;

  const seo = buildMultiPlatformSeoPack({
    title: finalTitle,
    summary: String(parsed.summary || req.topic),
    epic: req.epic,
    pillar: req.pillar,
    sourceType: safeSourceType,
    sourceRef: String(parsed.sourceRef || 'Historical Archive'),
    characters: subjects,
    hookLine: hooks[0]?.spokenLine,
    ctaLoopLine: ctaHi,
  });

  return {
    hookMode: 'replace_scene_1',
    audioBed: {
      targetLoudnessLufs: -14,
      truePeakMaxDbtp: -1.5,
      bgmDbUnderVoice: -18,
      moodArcs: {
        hook: `${musicEra}_hook_tension`,
        setup: `${musicEra}_setup_pulse`,
        mystery: `${musicEra}_mystery_shadow`,
        twist: `${musicEra}_twist_surge`,
        reveal: `${musicEra}_reveal_gravity`,
        cta: `${musicEra}_cta_resolve`,
      },
    },
    totalDurationSec: cursorSec || durationSec,
    chapters,
    compliance: {
      financialDisclaimerHi: String(
        rawCompliance.financialDisclaimerHi ||
          'यह वीडियो केवल शैक्षिक और ऐतिहासिक जानकारी के लिए है, इसे निवेश या वित्तीय सलाह न मानें।'
      ).trim(),
      financialDisclaimerHinglish: String(
        rawCompliance.financialDisclaimerHinglish ||
          'Yeh video sirf educational aur historical jankari ke liye hai, ise investment ya financial advice na maanein.'
      ).trim(),
      syntheticMediaDisclosure: rawCompliance.syntheticMediaDisclosure !== false,
      alteredOrSyntheticLabel: String(
        rawCompliance.alteredOrSyntheticLabel || 'AI-assisted visuals and narration'
      ).trim(),
    },
    title: finalTitle,
    titleHinglish: String(parsed.titleHinglish || req.topic).trim(),
    epic: req.epic,
    pillar: req.pillar,
    sourceType: safeSourceType,
    sourceRef: String(parsed.sourceRef || 'Historical Archive').trim(),
    language: langOut,
    artStyle: 'cinematic_documentary',
    durationSec: roundDurationBucket(cursorSec || durationSec),
    targetMinutes,
    yearTag: String(parsed.yearTag || ''),
    hookMood: req.hookMood,
    selectedHookIndex: 0,
    themeId,
    characters: subjects,
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi: String(parsed.conceptBreakdownHi || ''),
    conceptBreakdownHinglish: String(parsed.conceptBreakdownHinglish || ''),
    realFacts: Array.isArray(parsed.realFacts) ? parsed.realFacts.map(String) : [],
    thumbnailConcept: {
      visualScene: String(parsed.thumbnailConcept?.visualScene || req.topic),
      headlineHi: String(parsed.thumbnailConcept?.headlineHi || finalTitle),
      headlineHinglish: String(parsed.thumbnailConcept?.headlineHinglish || finalTitle),
      emotionCue: req.hookMood,
      colorScheme: String(parsed.thumbnailConcept?.colorScheme || 'Obsidian slate background, brushed brass accent'),
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${String(parsed.titleHinglish || finalTitle)} | Finance ki files`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${String(parsed.summary || '')}\n\nSource: ${String(parsed.sourceRef || '')}\n\n${ctaHg}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'gemini-helium',
  };
}

export async function expandDocumentaryScriptWithGemini(
  req: ExpandDocumentaryRequest
): Promise<ExpandedDocumentaryResult> {
  const ai = getGeminiClient();
  const clampedMin = Math.max(5, Math.min(20, Math.round(req.targetMinutes || 10)));
  const targetWords = clampedMin * 135; // ~135 spoken Hindi/Hinglish words per minute for calm documentary pacing
  const isHindi = req.language !== 'hinglish';
  const wordsPerAct = Math.max(120, Math.round(targetWords / Math.max(1, req.scenes.length)));

  const prompt = [
    `Write a FULL, richly detailed, YouTube-ready ${clampedMin}-minute spoken narration script (approximately ${targetWords} total words across all chapters — about ${wordsPerAct} words per chapter) for the Finance ki files episode below.`,
    `Language: ${isHindi ? 'Natural, flowing, emotional Hindi in Devanagari script (NO English sentences, keep proper nouns natural).' : 'Natural Indian Hinglish in Roman script (NO Devanagari script, crisp everyday Indian creator cadence).'}`,
    `Title: ${isHindi ? req.title : req.titleHinglish || req.title}`,
    `Summary: ${req.summary || ''}`,
    `Source Reference: ${req.sourceRef}`,
    req.conceptBreakdown ? `Core Financial Concept to explain simply: ${req.conceptBreakdown}` : '',
    req.realFacts?.length ? `Verified Fact Anchors (strictly adhere to these, NEVER invent fake stats or quotes):\n- ${req.realFacts.join('\n- ')}` : '',
    `Chapter Outline:\n${req.scenes.map((sc, i) => `${i + 1}. ${sc.label} (${sc.timestampRange || ''}): ${sc.outline}`).join('\n')}`,
    'Instructions:',
    `- Hit the word budget (~${targetWords} words total) so a voiceover at normal documentary speed actually lasts ${clampedMin} minutes.`,
    '- Expand every chapter into deeply engaging voiceover narration suitable for a calm, authoritative documentary narrator.',
    '- Include concrete historical context, step-by-step money mechanics explained with everyday analogies, turning points, and smooth transitions between acts.',
    '- Do NOT use filler or repeat sentences. End with a memorable takeaway line and subtle Finance ki files outro.',
    '- Return structured JSON matching the schema.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const responseSchema = {
    type: 'object',
    properties: {
      chapters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            chapterNumber: { type: 'number' },
            heading: { type: 'string' },
            timestampRange: { type: 'string' },
            narration: { type: 'string' },
            visualCue: { type: 'string' },
          },
          required: ['chapterNumber', 'heading', 'timestampRange', 'narration', 'visualCue'],
        },
      },
    },
    required: ['chapters'],
  };

  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: buildFinanceSystemInstruction(),
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
      store: false,
    });
  } catch (err) {
    const wrapped = new Error(`Full script expansion failed: ${err instanceof Error ? err.message : String(err)}`);
    (wrapped as Error & { statusCode?: number }).statusCode = 502;
    throw wrapped;
  }

  const rawText = interaction.output_text;
  if (!rawText || !rawText.trim()) {
    const err = new Error('Gemini returned an empty expansion response.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const parsed = JSON.parse(rawText) as {
    chapters?: Array<{
      chapterNumber: number;
      heading: string;
      timestampRange: string;
      narration: string;
      visualCue: string;
    }>;
  };
  const chapters = (Array.isArray(parsed.chapters) ? parsed.chapters : []).map((c, idx) => ({
    chapterNumber: Number(c.chapterNumber) || idx + 1,
    heading: String(c.heading || req.scenes[idx]?.label || `Act ${idx + 1}`),
    timestampRange: String(c.timestampRange || req.scenes[idx]?.timestampRange || ''),
    narration: String(c.narration || '').trim(),
    visualCue: String(c.visualCue || '').trim(),
  }));

  const fullNarrationScript = chapters
    .map((c) => `## ${c.heading} (${c.timestampRange})\n${c.narration}`)
    .join('\n\n');
  const estimatedWordCount = fullNarrationScript.split(/\s+/).filter(Boolean).length;

  return {
    title: isHindi ? req.title : req.titleHinglish || req.title,
    language: req.language,
    targetMinutes: clampedMin,
    estimatedWordCount,
    fullNarrationScript,
    chapters,
  };
}

const CROP_CYCLE: MBCropPreset[] = [
  'full',
  'closeup_left',
  'detail_zoom',
  'closeup_center',
  'closeup_right',
  'pan_frame_left',
  'pan_frame_right',
];

function splitChapterTextIntoVisualBeats(text: string, targetWordsPerBeat = 58): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const sentences = cleaned
    .split(/(?<=[।?!.])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return [cleaned];

  const beats: string[] = [];
  let bucket: string[] = [];
  let bucketWords = 0;

  for (const s of sentences) {
    const wc = s.split(/\s+/).filter(Boolean).length;
    if (bucket.length > 0 && bucketWords + wc > targetWordsPerBeat + 18) {
      beats.push(bucket.join(' '));
      bucket = [s];
      bucketWords = wc;
    } else {
      bucket.push(s);
      bucketWords += wc;
    }
  }
  if (bucket.length > 0) beats.push(bucket.join(' '));
  return beats;
}

/** Converts an expanded 7–20 min narration into ~18–40 balanced 20–35s visual scenes ready for rendering in Studio */
export function buildMultiSceneBlueprintFromExpanded(
  base: MBScriptBlueprint,
  expanded: ExpandedDocumentaryResult
): MBScriptBlueprint {
  const baseScenes = base.scenes || [];
  const scenes: MBSceneBeat[] = [];
  let cursorSec = 0;

  const fmtTime = (sec: number) => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  expanded.chapters.forEach((ch, chIdx) => {
    const srcScene = baseScenes[chIdx] || baseScenes[chIdx % Math.max(1, baseScenes.length)];
    const beats = splitChapterTextIntoVisualBeats(ch.narration, 58);
    const effectiveBeats = beats.length > 0 ? beats : [ch.narration];

    effectiveBeats.forEach((beatText, bIdx) => {
      const words = beatText.split(/\s+/).filter(Boolean).length;
      const dur = Math.max(10, Math.min(45, Math.round(words / 2.25) + 1));
      const start = cursorSec;
      const end = cursorSec + dur;
      cursorSec = end;

      const idx = scenes.length;
      const role: MBSceneBeat['role'] =
        idx === 0
          ? 'hook'
          : chIdx === expanded.chapters.length - 1 && bIdx === effectiveBeats.length - 1
            ? 'cta'
            : srcScene?.role || (chIdx === 1 ? 'setup' : chIdx === 2 ? 'mystery' : chIdx === 3 ? 'twist' : 'reveal');

      const shortCap = beatText
        .replace(/[।!?—–,:;]+/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 8)
        .join(' ');

      const isHinglish = expanded.language === 'hinglish';
      const beatVisualCue = ch.visualCue || srcScene?.visualCue || `${base.title} archival financial moment`;
      scenes.push({
        sceneIndex: idx + 1,
        label: effectiveBeats.length > 1 ? `${ch.heading} · Part ${bIdx + 1}` : ch.heading,
        role,
        hookShift: bIdx === 0 && (role === 'twist' || chIdx === 1),
        durationSec: dur,
        narrationLine: beatText,
        narrationDevanagari: isHinglish ? srcScene?.narrationDevanagari || beatText : beatText,
        narrationHinglish: isHinglish ? beatText : srcScene?.narrationHinglish,
        onScreenCaption: shortCap,
        onScreenCaptionHinglish: isHinglish ? shortCap : srcScene?.onScreenCaptionHinglish,
        captionHighlightWords: srcScene?.captionHighlightWords || [],
        visualCue: beatVisualCue,
        characters: srcScene?.characters || base.characters || ['wall_street'],
        shotType: VALID_SHOT_TYPES[idx % VALID_SHOT_TYPES.length],
        cameraMotion: VALID_MOTIONS[idx % VALID_MOTIONS.length],
        transition: idx === 0 ? 'fade' : bIdx === 0 ? 'dissolve' : 'fade',
        moodTheme: srcScene?.moodTheme || base.themeId,
        cropPreset: CROP_CYCLE[idx % CROP_CYCLE.length],
        imageAssetKey: srcScene?.imageAssetKey ?? '',
        imagePrompt: buildSceneImagePrompt(
          {
            imagePrompt: beatVisualCue,
            visualCue: beatVisualCue,
            narrationLine: beatText,
            onScreenCaption: shortCap,
            characters: srcScene?.characters || base.characters || ['wall_street'],
            shotType: VALID_SHOT_TYPES[idx % VALID_SHOT_TYPES.length],
            moodTheme: srcScene?.moodTheme || base.themeId,
          },
          base.epic
        ),
        secondaryImagePrompt: srcScene?.secondaryImagePrompt,
        audioCues: srcScene?.audioCues || { bgmMood: role, emphasisWords: srcScene?.captionHighlightWords || [] },
      });
    });
  });

  const firstBeatText = scenes[0]?.narrationLine;
  const updatedHooks = (base.hooks || []).map((h, i) =>
    i === (base.selectedHookIndex || 0) && firstBeatText
      ? {
          ...h,
          spokenLine: firstBeatText,
          ...(expanded.language === 'hinglish'
            ? { spokenHinglish: firstBeatText }
            : { spokenDevanagari: firstBeatText }),
        }
      : h
  );

  let chapStart = 0;
  const updatedChapters = scenes.map((sc) => {
    const line = `${fmtTime(chapStart)} ${sc.label}`;
    chapStart += sc.durationSec;
    return line;
  });

  return {
    ...base,
    language: expanded.language,
    durationSec: roundDurationBucket(cursorSec || expanded.targetMinutes * 60),
    targetMinutes: expanded.targetMinutes,
    chapters: updatedChapters,
    hooks: updatedHooks,
    scenes,
  };
}

// Keep backward-compatible export alias
export const generateMbHinglishScriptWithGemini = generateFinancialDocumentaryWithGemini;
