import {
  buildMultiPlatformSeoPack,
  type MBEpic,
  type MBHookMood,
  type MBHookOption,
  type MBMoodThemeId,
  type MBPillar,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBSourceType,
} from '../../../shared/mbRahasyaTypes';

export interface CuratedStorySeed {
  storyKey: string;
  epic: MBEpic;
  pillar: MBPillar;
  sourceType: MBSourceType;
  sourceRef: string;
  title: string;
  summary: string;
  characters: string[];
  defaultHookMood: MBHookMood;
  defaultTheme: MBMoodThemeId;
  script: MBScriptBlueprint;
}

export type FinAssetKey =
  | 'fin_builtin_wallstreet_hall'
  | 'fin_builtin_market_crash'
  | 'fin_builtin_gold_vault'
  | 'fin_builtin_mumbai_skyline'
  | 'fin_builtin_exec_boardroom'
  | 'fin_builtin_currency_archive'
  | 'fin_builtin_global_logistics'
  | 'fin_builtin_modern_tower';

export interface FinStoryTuple {
  /** Unique slug suffix */
  key: string;
  /** Target YouTube documentary length in minutes (12..20) */
  min: number;
  /** Historical year / era tag */
  year: string;
  /** Domain subjects (1-3 from mbExtraCharacters) */
  subj: string[];
  /** Primary visual theme */
  theme: MBMoodThemeId;
  /** Default hook mood */
  mood: MBHookMood;
  /** Source verification type */
  srcType: MBSourceType;
  /** Real verifiable source reference */
  srcRef: string;
  /** Primary title (Hindi Devanagari) */
  titleHi: string;
  /** Title in natural Roman Hinglish */
  titleHg: string;
  /** Crisp 1-2 line documentary summary */
  summary: string;
  /** Primary opening hook (Hindi Devanagari) */
  hookHi: string;
  /** Primary opening hook (Hinglish Roman) */
  hookHg: string;
  /** Act 2 setup: origin / context (Hindi) */
  setupHi: string;
  /** Act 2 setup (Hinglish) */
  setupHg: string;
  /** Act 3 mechanism / hidden game (Hindi) */
  mechHi: string;
  /** Act 3 mechanism (Hinglish) */
  mechHg: string;
  /** Act 4 twist / turning point (Hindi) */
  twistHi: string;
  /** Act 4 twist (Hinglish) */
  twistHg: string;
  /** Act 5 revelation / impact (Hindi) */
  revHi: string;
  /** Act 5 revelation (Hinglish) */
  revHg: string;
  /** Act 6 takeaway / lasting lesson (Hindi) */
  endHi: string;
  /** Act 6 takeaway (Hinglish) */
  endHg: string;
  /** Simple financial concept explanation (Hindi) */
  conceptHi: string;
  /** Simple financial concept explanation (Hinglish) */
  conceptHg: string;
  /** 2-3 verified factual anchors */
  facts: string[];
  /** Thumbnail concept headline (Hindi) */
  thumbHi: string;
  /** Thumbnail concept headline (Hinglish) */
  thumbHg: string;
  /** Thumbnail visual description */
  thumbVisual: string;
}

const ALL_GLOBAL_ASSETS: FinAssetKey[] = [
  'fin_builtin_wallstreet_hall',
  'fin_builtin_exec_boardroom',
  'fin_builtin_modern_tower',
  'fin_builtin_gold_vault',
  'fin_builtin_market_crash',
  'fin_builtin_global_logistics',
  'fin_builtin_currency_archive',
];

function isIndiaContext(subj: string[], epic: MBEpic, pillar: MBPillar): boolean {
  return epic === 'india' || subj.includes('indian_market') || pillar === 'india_finance';
}

function pickAssetsForStory(subj: string[], epic: MBEpic, pillar: MBPillar): FinAssetKey[] {
  const ordered: FinAssetKey[] = [];
  const indiaStory = isIndiaContext(subj, epic, pillar);
  const push = (k: FinAssetKey) => {
    if (k === 'fin_builtin_mumbai_skyline' && !indiaStory) return;
    if (!ordered.includes(k)) ordered.push(k);
  };
  if (indiaStory) {
    push('fin_builtin_mumbai_skyline');
  }
  if (pillar === 'scams_and_frauds' || pillar === 'market_crashes' || subj.includes('market_crash')) {
    push('fin_builtin_market_crash');
  }
  if (pillar === 'banking_and_currency' || pillar === 'generational_wealth' || subj.includes('central_bank')) {
    push('fin_builtin_gold_vault');
  }
  if (
    pillar === 'corporate_wars' ||
    pillar === 'corporate_empires' ||
    pillar === 'startups_entrepreneurs' ||
    pillar === 'billionaire_stories'
  ) {
    push('fin_builtin_exec_boardroom');
    push('fin_builtin_modern_tower');
    push('fin_builtin_global_logistics');
  }
  if (
    pillar === 'financial_history' ||
    pillar === 'hidden_money_truths' ||
    pillar === 'money_psychology' ||
    pillar === 'middle_class_money'
  ) {
    push('fin_builtin_currency_archive');
  }
  if (pillar === 'wealth_and_power' || pillar === 'rags_to_riches' || subj.includes('wall_street')) {
    push('fin_builtin_wallstreet_hall');
  }
  for (const k of ALL_GLOBAL_ASSETS) push(k);
  return ordered;
}

function buildTimestamps(totalMin: number): string[] {
  const clamped = Math.max(12, Math.min(20, Math.round(totalMin)));
  const shares = [0.09, 0.19, 0.21, 0.21, 0.18, 0.12];
  let curSec = 0;
  const totalSec = clamped * 60;
  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };
  return shares.map((sh, i) => {
    const start = curSec;
    const end = i === shares.length - 1 ? totalSec : Math.min(totalSec, curSec + Math.round(totalSec * sh));
    curSec = end;
    return `${fmt(start)}–${fmt(end)}`;
  });
}

function pickCaption(line: string, maxWords = 8): string {
  const words = line
    .replace(/[।!?—–,:;]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return words.slice(0, maxWords).join(' ');
}

function pickHighlights(line: string): string[] {
  const nums = line.match(/[\d,]+%?/g) || [];
  const words = line
    .replace(/[।!?—–,:;()[\]"'“”‘’]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5);
  return Array.from(new Set([...nums.slice(0, 2), ...words.slice(0, 2)])).slice(0, 3);
}

function buildColorCue(theme: MBMoodThemeId): string {
  switch (theme) {
    case 'crisis_crimson':
      return 'Deep charcoal black background, sharp crimson accent bar, crisp white headline';
    case 'bullion_amber':
      return 'Obsidian vault shadow, brushed gold typography highlight, high contrast rim light';
    case 'reserve_emerald':
      return 'Institutional dark emerald tone, ivory headline text, clean monetary graph line';
    case 'dalal_indigo':
      return 'Mumbai twilight indigo palette, warm tungsten gold highlight, subtle skyline glow';
    case 'archive_slate':
      return 'Muted archival slate, aged ledger paper texture, antique brass label accent';
    default:
      return 'Wall Street obsidian navy, crisp white display text, subtle gold accent underline';
  }
}

function storyHash(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function extractPrimaryNumber(text: string): { value: number; display: string; unit?: string; label: string } | null {
  const m = text.match(/(\$|₹|€|£)?\s?(\d[\d.,]*)\s?(B|M|K|%|Cr|crore|billion|million|tonnes|टन|करोड़|बिलियन|साल|years?)?/i);
  if (!m) return null;
  const numStr = m[2].replace(/,/g, '');
  const numeric = Number(numStr);
  if (!Number.isFinite(numeric)) return null;
  const prefix = (m[1] || '').trim();
  const suffix = (m[3] || '').trim();
  const unit = `${prefix}${suffix}`.trim() || undefined;
  const isYear = !prefix && !suffix && /^(18|19|20)\d{2}$/.test(numStr);
  return {
    value: numeric,
    display: m[0].trim(),
    unit,
    label: isYear ? 'KEY YEAR' : 'KEY FIGURE',
  };
}

export function buildFinStory(epic: MBEpic, pillar: MBPillar, t: FinStoryTuple): CuratedStorySeed {
  const durationSec = (
    t.min <= 13 ? 720 : t.min <= 16 ? 900 : t.min <= 18 ? 1080 : 1200
  ) as 720 | 900 | 1080 | 1200;
  const assets = pickAssetsForStory(t.subj, epic, pillar);
  const ranges = buildTimestamps(t.min);
  const actWeights = [0.09, 0.19, 0.21, 0.21, 0.18, 0.12];
  const sceneDurs = actWeights.map((w) => Math.max(60, Math.round(durationSec * w)));
  const h = storyHash(t.key);

  const twistOpenersHi = [
    `${t.year} की यह फ़ाइल बताती है कि असली खेल कहीं और चल रहा था।`,
    `ज़्यादातर लोग ${t.titleHi} का केवल नतीजा देखते हैं, असली वजह नहीं।`,
    `काग़ज़ों पर सब शांत था, पर ${t.year} के भीतर कहानी कुछ और थी।`,
    `एक छोटे फ़ैसले ने ${t.titleHi} की पूरी दिशा बदल दी।`,
  ];
  const twistOpenersHg = [
    `${t.year} ki yeh file batati hai ki asal khel kahin aur chal raha tha.`,
    `Zyadatar log ${t.titleHg} ka sirf nateeja dekhte hain, asal wajah nahi.`,
    `Kagzon par sab shant tha, par ${t.year} ke bheetar kahani kuch aur thi.`,
    `Ek chhote faisle ne ${t.titleHg} ki poori disha badal di.`,
  ];
  const qOpenersHi = [
    `${t.year} में ऐसा क्या हुआ जिसने पूरे नियम ही बदल दिए?`,
    `${t.titleHi}: इस पूरे सिस्टम के पीछे का असली गणित क्या था?`,
    `अगर आप उस वक़्त फ़ैसले की कुर्सी पर होते, तो क्या चुनते?`,
    `${t.srcRef} के रिकॉर्ड इस सवाल का चौंकाने वाला जवाब देते हैं।`,
  ];
  const qOpenersHg = [
    `${t.year} mein aisa kya hua jisne poore niyam hi badal diye?`,
    `${t.titleHg}: is poore system ke peeche ka asal ganit kya tha?`,
    `Agar aap us waqt faisle ki kursi par hote, toh kya chunte?`,
    `${t.srcRef} ke record is sawaal ka chaunkane wala jawab dete hain.`,
  ];
  const ctaVariantsHi = [
    `${t.year} की इस केस स्टडी जैसी और गहरी आर्थिक फ़ाइलों के लिए Finance ki files से जुड़ें।`,
    `अगली फ़ाइनेंशियल केस फ़ाइल में फिर मिलते हैं — सब्सक्राइब करें Finance ki files।`,
    `अगर आपको तथ्यों पर आधारित बिज़नेस कहानियाँ पसंद हैं, तो Finance ki files को सब्सक्राइब ज़रूर करें।`,
    `ऐसी ही सच्ची आर्थिक पड़ताल हर हफ़्ते — देखते रहिए Finance ki files।`,
  ];
  const ctaVariantsHg = [
    `${t.year} ki is case study jaisi aur gehri financial files ke liye Finance ki files se judein.`,
    `Agli financial case file mein phir milte hain — subscribe karein Finance ki files.`,
    `Agar aapko facts par based business stories pasand hain, toh Finance ki files ko subscribe zaroor karein.`,
    `Aisi hi sacchi arthik padtaal har hafte — dekhte rahiye Finance ki files.`,
  ];

  const vIdx = h % 4;
  const ctaHi = ctaVariantsHi[vIdx];
  const ctaHg = ctaVariantsHg[vIdx];

  const motionPool: MBSceneBeat['cameraMotion'][] = ['slow_push', 'pan_right', 'drift_up', 'zoom_in_punch', 'pan_left', 'pull_out_reveal'];
  const transitionPool: MBSceneBeat['transition'][] = ['fade', 'dissolve', 'fadeblack', 'wipeleft', 'smoothleft', 'fade'];
  const mAt = (idx: number) => motionPool[(idx + h) % motionPool.length];
  const trAt = (idx: number) => transitionPool[(idx + (h >>> 3)) % transitionPool.length];

  const numHook = extractPrimaryNumber(t.hookHi) || extractPrimaryNumber(t.year);
  const numMech = extractPrimaryNumber(t.mechHi) || extractPrimaryNumber(t.conceptHi);
  const numRev = extractPrimaryNumber(t.revHi) || extractPrimaryNumber(t.facts[0] || '');

  const hooks: MBHookOption[] = [
    {
      index: 0,
      mood: t.mood,
      label: 'Primary Curiosity Hook',
      spokenLine: t.hookHi,
      spokenDevanagari: t.hookHi,
      spokenHinglish: t.hookHg,
      onScreenText: t.thumbHi,
      onScreenTextHinglish: t.thumbHg,
      highlightWords: pickHighlights(t.hookHi),
    },
    {
      index: 1,
      mood: 'twist',
      label: 'Archive Twist Angle',
      spokenLine: `${twistOpenersHi[vIdx]} ${t.twistHi}`,
      spokenDevanagari: `${twistOpenersHi[vIdx]} ${t.twistHi}`,
      spokenHinglish: `${twistOpenersHg[vIdx]} ${t.twistHg}`,
      onScreenText: t.thumbHi,
      onScreenTextHinglish: t.thumbHg,
      highlightWords: pickHighlights(t.twistHi),
    },
    {
      index: 2,
      mood: 'question',
      label: 'Viewer Perspective Angle',
      spokenLine: `${qOpenersHi[(vIdx + 1) % 4]} ${t.conceptHi}`,
      spokenDevanagari: `${qOpenersHi[(vIdx + 1) % 4]} ${t.conceptHi}`,
      spokenHinglish: `${qOpenersHg[(vIdx + 1) % 4]} ${t.conceptHg}`,
      onScreenText: t.thumbHi,
      onScreenTextHinglish: t.thumbHg,
      highlightWords: pickHighlights(t.conceptHi),
    },
  ];

  const labelSets: string[][] = [
    ['Cold Open', 'The Origin', 'The Mechanism', 'The Fracture', 'The Fallout', 'Takeaway'],
    ['Case Hook', 'Early Blueprint', 'Inside The Numbers', 'Turning Point', 'What Followed', 'Final Lesson'],
    ['Opening File', 'Backstory', 'How It Worked', 'The Shock', 'The Reckoning', 'Closing Thought'],
  ];
  const actLabels = labelSets[h % labelSets.length];

  const scenes: MBSceneBeat[] = [
    {
      sceneIndex: 1,
      label: actLabels[0],
      role: 'hook',
      hookShift: false,
      durationSec: sceneDurs[0],
      narrationLine: t.hookHi,
      narrationDevanagari: t.hookHi,
      narrationHinglish: t.hookHg,
      onScreenCaption: pickCaption(t.hookHi, 8),
      onScreenCaptionHinglish: pickCaption(t.hookHg, 8),
      captionHighlightWords: pickHighlights(t.hookHi),
      visualCue: `Establishing visual (${t.year}) with title card: ${t.thumbHg}`,
      characters: t.subj,
      shotType: 'establishing_wide',
      cameraMotion: mAt(0),
      transition: 'fade',
      moodTheme: t.theme,
      cropPreset: 'full',
      imageAssetKey: assets[0],
      imagePrompt: t.thumbVisual,
      overlays: {
        lowerThirds: {
          title: t.thumbHg.slice(0, 42),
          subtitle: t.year,
          sourceTag: t.srcRef.slice(0, 48),
          startSec: 1.0,
          durationSec: 4.5,
        },
        dataGraphic: numHook
          ? {
              type: 'timeline_callout',
              title: numHook.label,
              dataPoints: [{ label: t.year.slice(0, 16), value: numHook.value }],
              unit: numHook.unit,
              highlightNote: numHook.display,
            }
          : undefined,
      },
    },
    {
      sceneIndex: 2,
      label: actLabels[1],
      role: 'setup',
      hookShift: true,
      durationSec: sceneDurs[1],
      narrationLine: t.setupHi,
      narrationDevanagari: t.setupHi,
      narrationHinglish: t.setupHg,
      onScreenCaption: pickCaption(t.setupHi, 8),
      onScreenCaptionHinglish: pickCaption(t.setupHg, 8),
      captionHighlightWords: pickHighlights(t.setupHi),
      visualCue: `Timeline archival pan covering ${t.year} context and key players`,
      characters: t.subj,
      shotType: 'hero_portrait',
      cameraMotion: mAt(1),
      transition: trAt(1),
      moodTheme: t.theme,
      cropPreset: 'closeup_left',
      imageAssetKey: assets[1],
      imagePrompt: `Documentary archival scene depicting the historical origin of ${t.titleHg} (${t.year}), natural moody lighting, realistic textures`,
      overlays: {
        lowerThirds: {
          title: actLabels[1],
          subtitle: `Timeline: ${t.year}`,
          startSec: 1.2,
          durationSec: 4.2,
        },
      },
    },
    {
      sceneIndex: 3,
      label: actLabels[2],
      role: 'mystery',
      hookShift: false,
      durationSec: sceneDurs[2],
      narrationLine: `${t.mechHi} सरल शब्दों में समझें: ${t.conceptHi}`,
      narrationDevanagari: `${t.mechHi} सरल शब्दों में समझें: ${t.conceptHi}`,
      narrationHinglish: `${t.mechHg} Simple shabdon mein samjhein: ${t.conceptHg}`,
      onScreenCaption: pickCaption(t.mechHi, 8),
      onScreenCaptionHinglish: pickCaption(t.mechHg, 8),
      captionHighlightWords: pickHighlights(t.mechHi),
      visualCue: 'Clean motion-graphic explainer diagram layered over dark ledger background',
      characters: t.subj,
      shotType: 'artifact_detail',
      cameraMotion: mAt(2),
      transition: trAt(2),
      moodTheme: t.theme,
      cropPreset: 'detail_zoom',
      imageAssetKey: assets[2],
      imagePrompt: `Macro editorial still life representing financial mechanism behind ${t.titleHg}, ledgers and subtle tungsten light`,
      overlays: {
        lowerThirds: {
          title: actLabels[2],
          subtitle: t.srcRef.slice(0, 58),
          startSec: 1.0,
          durationSec: 4.0,
        },
        dataGraphic: numMech
          ? {
              type: 'timeline_callout',
              title: numMech.label,
              dataPoints: [{ label: actLabels[2], value: numMech.value }],
              unit: numMech.unit,
              highlightNote: numMech.display,
            }
          : undefined,
      },
    },
    {
      sceneIndex: 4,
      label: actLabels[3],
      role: 'twist',
      hookShift: true,
      durationSec: sceneDurs[3],
      narrationLine: t.twistHi,
      narrationDevanagari: t.twistHi,
      narrationHinglish: t.twistHg,
      onScreenCaption: pickCaption(t.twistHi, 8),
      onScreenCaptionHinglish: pickCaption(t.twistHg, 8),
      captionHighlightWords: pickHighlights(t.twistHi),
      visualCue: 'High-tension visual shift with darkened vignette and key date marker',
      characters: t.subj,
      shotType: 'dramatic_closeup',
      cameraMotion: mAt(3),
      transition: trAt(3),
      moodTheme: t.theme,
      cropPreset: 'closeup_center',
      imageAssetKey: assets[3],
      imagePrompt: `Dramatic cinematic tension frame marking the turning point of ${t.titleHg}, high contrast shadow play`,
      overlays: {
        lowerThirds: {
          title: actLabels[3],
          subtitle: t.thumbHg.slice(0, 58),
          startSec: 0.8,
          durationSec: 4.0,
        },
      },
    },
    {
      sceneIndex: 5,
      label: actLabels[4],
      role: 'reveal',
      hookShift: false,
      durationSec: sceneDurs[4],
      narrationLine: t.revHi,
      narrationDevanagari: t.revHi,
      narrationHinglish: t.revHg,
      onScreenCaption: pickCaption(t.revHi, 8),
      onScreenCaptionHinglish: pickCaption(t.revHg, 8),
      captionHighlightWords: pickHighlights(t.revHi),
      visualCue: 'Verified filing / news archive montage revealing long-term consequences',
      characters: t.subj,
      shotType: 'duo_confrontation',
      cameraMotion: mAt(4),
      transition: trAt(4),
      moodTheme: t.theme,
      cropPreset: 'closeup_right',
      imageAssetKey: assets[4],
      imagePrompt: `Wide institutional fallout scene showing aftermath of ${t.titleHg}, editorial documentary realism`,
      overlays: {
        dataGraphic: numRev
          ? {
              type: 'timeline_callout',
              title: 'VERIFIED RECORD',
              dataPoints: [{ label: t.year.slice(0, 16), value: numRev.value }],
              unit: numRev.unit,
              highlightNote: numRev.display,
            }
          : undefined,
      },
    },
    {
      sceneIndex: 6,
      label: actLabels[5],
      role: 'cta',
      hookShift: false,
      durationSec: sceneDurs[5],
      narrationLine: `${t.endHi} ${ctaHi}`,
      narrationDevanagari: `${t.endHi} ${ctaHi}`,
      narrationHinglish: `${t.endHg} ${ctaHg}`,
      onScreenCaption: pickCaption(t.endHi, 8),
      onScreenCaptionHinglish: pickCaption(t.endHg, 8),
      captionHighlightWords: pickHighlights(t.endHi),
      visualCue: 'Quiet wide pull-out shot leaving calm visual breathing room for end screen',
      characters: t.subj,
      shotType: 'divine_reveal',
      cameraMotion: 'pull_out_reveal',
      transition: 'fade',
      moodTheme: t.theme,
      cropPreset: 'full',
      imageAssetKey: assets[5],
      imagePrompt: `Calm atmospheric closing documentary shot for ${t.titleHg}, soft dawn reflection and open negative space`,
      overlays: {
        lowerThirds: {
          title: 'Finance ki files',
          subtitle: `Source: ${t.srcRef}`.slice(0, 62),
          startSec: 1.0,
          durationSec: 5.0,
        },
      },
    },
  ];

  const seo = buildMultiPlatformSeoPack({
    title: t.titleHi,
    titleHinglish: t.titleHg,
    summary: t.summary,
    yearTag: t.year,
    epic,
    pillar,
    sourceType: t.srcType,
    sourceRef: t.srcRef,
    characters: t.subj,
    hookLine: t.hookHi,
    ctaLoopLine: ctaHi,
  });

  const script: MBScriptBlueprint = {
    title: t.titleHi,
    titleHinglish: t.titleHg,
    epic,
    pillar,
    sourceType: t.srcType,
    sourceRef: t.srcRef,
    language: 'hi',
    artStyle: 'cinematic_documentary',
    durationSec,
    targetMinutes: t.min,
    yearTag: t.year,
    hookMood: t.mood,
    selectedHookIndex: 0,
    themeId: t.theme,
    characters: t.subj,
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi: t.conceptHi,
    conceptBreakdownHinglish: t.conceptHg,
    realFacts: t.facts,
    thumbnailConcept: {
      visualScene: t.thumbVisual,
      headlineHi: t.thumbHi,
      headlineHinglish: t.thumbHg,
      emotionCue: t.mood,
      colorScheme: buildColorCue(t.theme),
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${t.titleHg} | Finance ki files`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${t.summary}\n\nSource: ${t.srcRef}\n\n${ctaHg}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'curated_vault',
  };

  return {
    storyKey: `fin_${pillar}_${t.key}`,
    epic,
    pillar,
    sourceType: t.srcType,
    sourceRef: t.srcRef,
    title: t.titleHi,
    summary: t.summary,
    characters: t.subj,
    defaultHookMood: t.mood,
    defaultTheme: t.theme,
    script,
  };
}
