import fs from 'fs';
import path from 'path';
import type { MBScriptBlueprint } from '../../shared/mbRahasyaTypes';
import type { ThumbnailLayoutFamily, ThumbnailStyleSpec } from '../../shared/thumbnailStyles52';
import { inferConsistentProtagonist, sanitizeImagePromptNoText } from '../../shared/docClassification';

export type ThumbnailTextureKey = 'light_leak_smoke' | 'cracked_glass' | 'aged_newsprint';

export interface ArtDirectionSpec {
  styleId: string;
  isFlagship: boolean;
  label: string;
  competitorBenchmark: string;
  negativeSpaceZone: 'left' | 'right' | 'bottom' | 'top' | 'left_bottom' | 'split_bottom';
  negativeSpaceDirective: string;
  cameraLens: string;
  lightingSetup: string;
  environmentHint: string;
  colorGradeHint: string;
  displayFontHi: string;
  displayFontLatin: string;
  textureOverlays: ThumbnailTextureKey[];
  flagshipSampleFile?: string;
}

export const FLAGSHIP_STYLE_IDS = [
  'e29_noir_rain_glow',
  'a01_paper_tear',
  'a04_redacted_memo',
  'b08_vertical_split_50',
  'f35_gold_vs_ash',
] as const;

export type FlagshipStyleId = (typeof FLAGSHIP_STYLE_IDS)[number];

const ASSETS_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

export const TEXTURE_FILE_MAP: Record<ThumbnailTextureKey, string> = {
  light_leak_smoke: 'tex_light_leak_smoke_1798522200888.jpg',
  cracked_glass: 'tex_cracked_glass_overlay_1798522203701.jpg',
  aged_newsprint: 'tex_aged_newsprint_paper_1798522203629.jpg',
};

export function resolveTexturePath(key: ThumbnailTextureKey): string | null {
  const full = path.join(ASSETS_DIR, TEXTURE_FILE_MAP[key]);
  return fs.existsSync(full) ? full : null;
}

export const FLAGSHIP_ART_DIRECTIONS: Record<FlagshipStyleId, ArtDirectionSpec> = {
  e29_noir_rain_glow: {
    styleId: 'e29_noir_rain_glow',
    isFlagship: true,
    label: 'Dark Cinema Investigation',
    competitorBenchmark: 'MagnatesMedia / Dark Docuseries',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'Reserve the left 58% as clean, deeply shadowed obsidian-navy atmospheric space for bold metallic typography; keep the sharp rim-lit subject anchored in the right third.',
    cameraLens: '35mm anamorphic cinema lens, shallow f/1.4 depth of field, subtle film grain',
    lightingSetup:
      'Low-key chiaroscuro studio lighting with intense warm amber key and crimson rim light tracing hair and shoulders, soft volumetric smoke and floating golden dust motes',
    environmentHint:
      'Moody softly blurred financial hall or vintage stock exchange interior with warm crimson bokeh lights behind the subject',
    colorGradeHint: 'Obsidian black shadows, burnt amber gold highlights, deep crimson accents',
    displayFontHi: 'Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Anton, Bebas Neue, Oswald, sans-serif',
    textureOverlays: ['light_leak_smoke'],
    flagshipSampleFile: 'flagship_dark_cinema_1798522179721.jpg',
  },
  a01_paper_tear: {
    styleId: 'a01_paper_tear',
    isFlagship: true,
    label: 'Torn-Paper Investigative Print',
    competitorBenchmark: 'Johnny Harris / Financial Times',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'Fill the left 56% with tactile aged warm cream newsprint and kraft paper ending in a crisp vertical torn-paper edge; reveal a high-contrast documentary photograph beneath the right 44%.',
    cameraLens: 'Editorial magazine collage photography, sharp physical paper shadows, tactile grain',
    lightingSetup:
      'Soft overhead flat-lay studio daylight casting realistic physical shadows off the torn paper edge onto the archival photo underneath',
    environmentHint:
      'Authentic historical Mumbai financial architecture or archival corporate scene peeking cleanly beneath the torn paper strip',
    colorGradeHint: 'Warm aged cream newsprint, rich sepia-monochrome archival photo, deep crimson editorial ink',
    displayFontHi: 'Noto Serif Devanagari, Hind, serif',
    displayFontLatin: 'Oswald, Anton, Noto Serif Display, serif',
    textureOverlays: ['aged_newsprint'],
    flagshipSampleFile: 'flagship_torn_paper_1798522179263.jpg',
  },
  a04_redacted_memo: {
    styleId: 'a04_redacted_memo',
    isFlagship: true,
    label: 'High-Energy Daylight Editorial',
    competitorBenchmark: 'Think School / Dhruv Rathee',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'Keep the left 58% as a bright, clean, uncluttered warm ivory-cream studio sweep with subtle window daylight shadow gradients for ultra-punchy bold headlines; place a sharp expressive waist-up portrait on the right 42% looking toward the text.',
    cameraLens: '85mm f/1.8 commercial editorial lens, crisp sharp focus on eyes, natural skin tones',
    lightingSetup:
      'Bright soft commercial studio daylight key with subtle warm golden bounce fill and clean edge separation rim light',
    environmentHint: 'Seamless warm ivory studio backdrop with soft natural architectural light gradient',
    colorGradeHint: 'Luminous ivory cream, vibrant emerald green, bold signal yellow and ink black',
    displayFontHi: 'Baloo 2, Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Poppins Black, Anton, Oswald, sans-serif',
    textureOverlays: [],
    flagshipSampleFile: 'flagship_daylight_editorial_1798522180898.jpg',
  },
  b08_vertical_split_50: {
    styleId: 'b08_vertical_split_50',
    isFlagship: true,
    label: 'Dramatic Split Key Art',
    competitorBenchmark: 'James Jani / Netflix Docuseries',
    negativeSpaceZone: 'split_bottom',
    negativeSpaceDirective:
      'Split the upper two-thirds into opposing worlds divided by a sharp volumetric light seam (cool electric cobalt-blue left vs blazing amber-crimson right). Reserve the bottom 30% as a dark atmospheric gradient band for crisp full-width title typography.',
    cameraLens: 'Cinema widescreen key art lens, dramatic contrast, subtle 35mm grain and motion embers',
    lightingSetup:
      'Opposing dual-gel lighting: icy cobalt backlight on the left half and intense fiery amber-crimson glow with flying embers on the right half',
    environmentHint:
      'Cool rain-soaked modern glass financial skyscrapers contrasting against burning archival financial folders and a half-lit executive silhouette',
    colorGradeHint: 'Electric steel-cobalt blue vs blazing amber-orange and obsidian shadow',
    displayFontHi: 'Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Bebas Neue, Anton, Oswald, sans-serif',
    textureOverlays: ['cracked_glass'],
    flagshipSampleFile: 'flagship_dramatic_split_1798522181081.jpg',
  },
  f35_gold_vs_ash: {
    styleId: 'f35_gold_vs_ash',
    isFlagship: true,
    label: 'Symbolic Macro Object',
    competitorBenchmark: 'ColdFusion / Netflix Key Art',
    negativeSpaceZone: 'left_bottom',
    negativeSpaceDirective:
      'Anchor a dramatic photorealistic macro object hero (cracking solid gold bullion, shattered tempered glass, currency vault mechanism, or collapsing pillars) in the center-right foreground; keep the left side and upper-left deeply atmospheric and clean for giant display typography.',
    cameraLens: '100mm macro cinema lens, extreme specular reflections, creamy shallow depth of field',
    lightingSetup:
      'Single dramatic overhead volumetric spotlight beam illuminating airborne metallic dust and mist against a dark vaulted chamber',
    environmentHint:
      'Dark emerald-obsidian bank vault chamber softly blurred in depth behind gleaming foreground physical objects',
    colorGradeHint: 'Deep emerald obsidian, blazing 24K bullion gold, crimson & cyan glass reflections',
    displayFontHi: 'Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Oswald, Anton, Bebas Neue, sans-serif',
    textureOverlays: ['light_leak_smoke'],
    flagshipSampleFile: 'flagship_symbolic_macro_1798522181426.jpg',
  },
};

const FAMILY_DEFAULT_DIRECTIONS: Record<ThumbnailLayoutFamily, Omit<ArtDirectionSpec, 'styleId' | 'isFlagship' | 'label'>> = {
  A_editorial_print: {
    competitorBenchmark: 'Financial Times / Investigative Print',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'Clean editorial paper/newsprint negative space on the left 55% with tactile fiber texture; high-contrast documentary photo occupying the right 45%.',
    cameraLens: 'Editorial magazine photography, tactile physical shadows',
    lightingSetup: 'Crisp studio editorial daylight with strong tonal separation',
    environmentHint: 'Archival newspaper, dossier, or financial district photography',
    colorGradeHint: 'Warm ivory, deep charcoal ink, crimson editorial accents',
    displayFontHi: 'Noto Serif Devanagari, Hind, serif',
    displayFontLatin: 'Oswald, Anton, serif',
    textureOverlays: ['aged_newsprint'],
  },
  B_cinematic_split: {
    competitorBenchmark: 'James Jani / Dual-World Key Art',
    negativeSpaceZone: 'split_bottom',
    negativeSpaceDirective:
      'Opposing dual-color environments split sharply down the frame with a clean dark atmospheric lower third reserved for bold title text.',
    cameraLens: 'Anamorphic widescreen cinema lens, dramatic dual-tone contrast',
    lightingSetup: 'Opposing cool steel-blue vs warm amber-crimson volumetric gel lighting',
    environmentHint: 'Contrasting rise-vs-fall financial worlds or before/after institutions',
    colorGradeHint: 'High-tension complementary color split with deep shadows',
    displayFontHi: 'Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Bebas Neue, Anton, sans-serif',
    textureOverlays: ['cracked_glass'],
  },
  C_forensic_board: {
    competitorBenchmark: 'Johnny Harris / Case Investigation',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'Structured dark evidence surface or blueprint negative space on the left side; sharp illuminated clue or subject pinned cleanly on the right side.',
    cameraLens: '50mm macro investigative lens, directional overhead desk lamp lighting',
    lightingSetup: 'Focused tungsten spotlight on key evidence with deep moody edge falloff',
    environmentHint: 'Investigative desk, dark glass board, cork wall, or forensic schematic atmosphere',
    colorGradeHint: 'Deep slate navy, warm tungsten amber, crisp evidence crimson',
    displayFontHi: 'Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Oswald, Bebas Neue, sans-serif',
    textureOverlays: ['light_leak_smoke'],
  },
  D_swiss_poster: {
    competitorBenchmark: 'Vox / Bold Poster Design',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'High-impact uncluttered studio color sweep across the left 58% designed for oversized bold geometric typography; sharp subject cutout framed cleanly on the right.',
    cameraLens: '85mm crisp commercial portrait lens, vivid studio contrast',
    lightingSetup: 'Clean punchy commercial studio lighting with crisp rim separation',
    environmentHint: 'Minimalist bold studio color field without clutter',
    colorGradeHint: 'Vibrant modern editorial contrast with ultra-clean darks and bright highlights',
    displayFontHi: 'Baloo 2, Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Poppins Black, Anton, sans-serif',
    textureOverlays: [],
  },
  E_atmospheric_keyart: {
    competitorBenchmark: 'MagnatesMedia / Cinema Docuseries',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'Deeply shadowed cinematic left half left atmospheric and clean for glowing metallic typography; intensely lit portrait hero in the right third.',
    cameraLens: '35mm anamorphic cinema lens, heavy shallow bokeh, organic grain',
    lightingSetup: 'Dramatic chiaroscuro key light with blazing colored rim light and volumetric haze',
    environmentHint: 'Moody boardroom, trading hall, rain-lit financial street, or shadowed vault',
    colorGradeHint: 'Rich obsidian shadows, warm gold/amber highlights, subtle crimson haze',
    displayFontHi: 'Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Anton, Oswald, sans-serif',
    textureOverlays: ['light_leak_smoke'],
  },
  F_symbolic_macro: {
    competitorBenchmark: 'ColdFusion / Object Metaphor',
    negativeSpaceZone: 'left_bottom',
    negativeSpaceDirective:
      'Photorealistic symbolic physical object hero (gold, vault, glass, pillars, currency stacks) composed on the center-right; clean moody negative space on the left for bold display text.',
    cameraLens: '100mm macro cinema lens, extreme specular highlights and shallow depth of field',
    lightingSetup: 'Dramatic overhead spotlight beam cutting through dust and mist',
    environmentHint: 'Dark vaulted chamber or stark architectural plinth with blurred depth',
    colorGradeHint: 'Rich metallic gold, deep obsidian, vivid crimson or cyan glass accents',
    displayFontHi: 'Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Oswald, Anton, sans-serif',
    textureOverlays: ['light_leak_smoke'],
  },
  G_archival_timeline: {
    competitorBenchmark: 'Netflix Historical Documentary',
    negativeSpaceZone: 'left',
    negativeSpaceDirective:
      'Warm archival matte space on the left for crisp headline typography; period-graded documentary photography framed cleanly on the right.',
    cameraLens: 'Vintage 35mm film photography with natural grain and soft halation',
    lightingSetup: 'Authentic natural period daylight or warm incandescent archival glow',
    environmentHint: 'Historical financial street, vintage trading floor, or colonial banking hall',
    colorGradeHint: 'Rich Kodachrome film warmth with crisp shadow contrast',
    displayFontHi: 'Noto Serif Devanagari, Hind, serif',
    displayFontLatin: 'Oswald, Noto Serif Display, serif',
    textureOverlays: ['aged_newsprint'],
  },
  H_spotlight_data: {
    competitorBenchmark: 'Modern FinTech Documentary',
    negativeSpaceZone: 'bottom',
    negativeSpaceDirective:
      'Sharp modern hero subject illuminated cleanly in the upper-right two-thirds; clean dark atmospheric lower zone or left column kept uncluttered for crisp data typography.',
    cameraLens: '50mm modern commercial lens, razor-sharp edges, soft bokeh background',
    lightingSetup: 'Clean overhead spotlight with crisp cyan/amber rim lighting',
    environmentHint: 'Sleek dark modern trading terminal, glass skyline, or studio backdrop',
    colorGradeHint: 'Deep midnight navy, electric cyan/emerald glow, crisp pure white text',
    displayFontHi: 'Baloo 2, Hind, Noto Sans Devanagari, sans-serif',
    displayFontLatin: 'Poppins Black, Bebas Neue, sans-serif',
    textureOverlays: ['light_leak_smoke'],
  },
};

export function isFlagshipStyle(styleId: string): styleId is FlagshipStyleId {
  return (FLAGSHIP_STYLE_IDS as readonly string[]).includes(styleId);
}

export function getArtDirectionForStyle(style: ThumbnailStyleSpec): ArtDirectionSpec {
  if (isFlagshipStyle(style.id)) {
    return FLAGSHIP_ART_DIRECTIONS[style.id];
  }
  const fam = FAMILY_DEFAULT_DIRECTIONS[style.family] || FAMILY_DEFAULT_DIRECTIONS.E_atmospheric_keyart;
  return {
    styleId: style.id,
    isFlagship: false,
    label: style.name,
    ...fam,
  };
}

export function getFlagshipPreviewAssetPath(styleId: string): string | null {
  if (!isFlagshipStyle(styleId)) return null;
  const file = FLAGSHIP_ART_DIRECTIONS[styleId].flagshipSampleFile;
  if (!file) return null;
  const full = path.join(ASSETS_DIR, file);
  return fs.existsSync(full) ? full : null;
}

/**
 * Dynamic Art-Directed Prompt Engine (Option C Hybrid).
 * Replaces the old hardcoded "clean empty dark negative space on the left half" lock!
 * Combines:
 *  1) Script's real visual metaphor & topic entities (from Gemini `thumbnailConcept` or override)
 *  2) Selected Art Direction style's unique camera lens, lighting, environment & negative-space zone
 *  3) Strict zero-text / zero-logo / zero-watermark safety rules
 */
export function buildArtDirectedThumbnailPrompt(params: {
  blueprint: MBScriptBlueprint;
  style?: ThumbnailStyleSpec | null;
  customSceneOverride?: string;
}): { prompt: string; source: 'script_concept' | 'custom_override' | 'derived_metaphor'; negativeSpaceZone: string } {
  const { blueprint, style, customSceneOverride } = params;
  const titlesToStrip = [
    blueprint.title,
    blueprint.titleHinglish,
    blueprint.thumbnailConcept?.headlineHi,
    blueprint.thumbnailConcept?.headlineHinglish,
  ].filter((x): x is string => Boolean(x && x.trim()));

  const artDir = style ? getArtDirectionForStyle(style) : null;
  const explicit = customSceneOverride?.trim() || blueprint.thumbnailConcept?.imagePrompt?.trim() || '';
  const visual = blueprint.thumbnailConcept?.visualScene?.trim() || '';
  const cleanExplicit = explicit ? sanitizeImagePromptNoText(explicit, titlesToStrip) : '';
  const cleanVisual = visual ? sanitizeImagePromptNoText(visual, titlesToStrip) : '';

  let source: 'script_concept' | 'custom_override' | 'derived_metaphor' = 'derived_metaphor';
  let coreScene = '';
  const unwrappedExplicit = (() => {
    if (!cleanExplicit) return '';
    const match = cleanExplicit.match(/Hero concept:\s*(.+?)\.\s*Composition & text space:/i);
    if (match?.[1]?.trim()) return match[1].trim();
    if (/^(?:Ultra-high-CTR YouTube|Clean editorial) financial documentary thumbnail/i.test(cleanExplicit)) {
      return cleanVisual;
    }
    return cleanExplicit;
  })();

  if (customSceneOverride?.trim() && unwrappedExplicit.length >= 16) {
    coreScene = unwrappedExplicit;
    source = 'custom_override';
  } else if (unwrappedExplicit.length >= 24) {
    coreScene = unwrappedExplicit;
    source = 'script_concept';
  } else if (cleanVisual.length >= 24) {
    coreScene = cleanVisual;
    source = 'script_concept';
  } else {
    const topicClean = sanitizeImagePromptNoText(
      blueprint.titleHinglish || blueprint.title || 'Indian financial documentary investigation',
      titlesToStrip
    );
    coreScene = artDir?.environmentHint
      ? `dramatic visual metaphor for ${topicClean}: ${artDir.environmentHint}`
      : `dramatic editorial financial documentary scene capturing ${topicClean}`;
    source = 'derived_metaphor';
  }

  const rawColors = blueprint.thumbnailConcept?.colorScheme?.trim() || '';
  const cleanColors = rawColors ? sanitizeImagePromptNoText(rawColors, titlesToStrip) : '';
  const colorLine = artDir?.colorGradeHint || cleanColors || 'high contrast cinematic grading with rich shadows and vivid accent rim lighting';
  const spaceLine =
    artDir?.negativeSpaceDirective ||
    'Keep one clean uncluttered zone with strong tonal separation, hero subject placed naturally off-center.';
  const lightingLine = artDir?.lightingSetup || 'dramatic directional studio key light with crisp colored rim lighting and subtle atmospheric depth';
  const lensLine = artDir?.cameraLens || '35mm cinema lens, shallow depth of field, authentic film grain';

  const protagonist = inferConsistentProtagonist({
    epic: blueprint.epic,
    title: blueprint.title,
    titleHinglish: blueprint.titleHinglish,
    characters: blueprint.characters,
    summary: blueprint.conceptBreakdownHi || blueprint.seoDescription,
  });
  const mentionsPerson = /\b(man|woman|broker|executive|ceo|banker|official|investor|industrialist|founder|portrait|face|silhouette|person|figure|trader)\b/i.test(coreScene);
  const protagonistLine = protagonist && mentionsPerson ? `Subject continuity: ${protagonist}.` : '';

  const prompt = [
    'Clean editorial financial documentary background photography, 16:9 widescreen, photorealistic cinema quality.',
    `Hero concept: ${coreScene}.`,
    protagonistLine,
    `Composition & blank space: ${spaceLine}`,
    `Lighting: ${lightingLine}.`,
    `Color grade: ${colorLine}.`,
    `Camera & finish: ${lensLine}.`,
    'Pure photography scene with smooth continuous surfaces, blank matte negative space, clean borderless full-bleed frame. No glowing screens, no UI charts, no readable keypads, no plaques, no engraved words, zero text, zero logos.',
  ].filter(Boolean).join(' ');

  return {
    prompt,
    source,
    negativeSpaceZone: artDir?.negativeSpaceZone || 'left',
  };
}
