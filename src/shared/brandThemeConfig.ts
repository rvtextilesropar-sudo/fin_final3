export interface SignatureBrandThemeConfig {
  id: 'charcoal_emerald_gold' | 'obsidian_bullion_gold';
  name: string;
  /** Primary Color 1: Deep charcoal / dark green documentary canvas */
  primaryBg: string;
  primarySurface: string;
  primaryBorderRgba: string;
  /** Primary Color 2: Bright gold / yellow accent for money values & highlights */
  primaryAccent: string;
  accentSoft: string;
  /** Semantic value colors */
  profitColor: string;
  profitBg: string;
  lossColor: string;
  lossBg: string;
  neutralText: string;
  mutedText: string;
  /** 1 Bold Devanagari + English font pair applied consistently across all graphics & overlays */
  fontDevanagari: string;
  fontEnglish: string;
  fontPairSvg: string;
  fontMonoSvg: string;
}

export const SIGNATURE_BRAND_THEMES: Record<
  SignatureBrandThemeConfig['id'],
  SignatureBrandThemeConfig
> = {
  charcoal_emerald_gold: {
    id: 'charcoal_emerald_gold',
    name: 'Charcoal Emerald & Bullion Gold',
    primaryBg: '#0B1612',
    primarySurface: '#10211B',
    primaryBorderRgba: 'rgba(245, 197, 66, 0.56)',
    primaryAccent: '#F5C542',
    accentSoft: '#FDE68A',
    profitColor: '#22C55E',
    profitBg: '#052E16',
    lossColor: '#EF4444',
    lossBg: '#450A0A',
    neutralText: '#FFFDF7',
    mutedText: '#CBD5E1',
    fontDevanagari: 'Hind, Noto Sans Devanagari',
    fontEnglish: 'Poppins ExtraBold, Poppins Black',
    fontPairSvg: 'Hind, Noto Sans Devanagari, Poppins ExtraBold, Poppins Black, sans-serif',
    fontMonoSvg: 'Poppins ExtraBold, DejaVu Sans Mono, monospace',
  },
  obsidian_bullion_gold: {
    id: 'obsidian_bullion_gold',
    name: 'Deep Charcoal & Gold',
    primaryBg: '#0D1117',
    primarySurface: '#151B24',
    primaryBorderRgba: 'rgba(250, 204, 21, 0.56)',
    primaryAccent: '#FACC15',
    accentSoft: '#FEF08A',
    profitColor: '#22C55E',
    profitBg: '#052E16',
    lossColor: '#EF4444',
    lossBg: '#450A0A',
    neutralText: '#FFFDF7',
    mutedText: '#CBD5E1',
    fontDevanagari: 'Hind, Noto Sans Devanagari',
    fontEnglish: 'Poppins ExtraBold, Poppins Black',
    fontPairSvg: 'Hind, Noto Sans Devanagari, Poppins ExtraBold, Poppins Black, sans-serif',
    fontMonoSvg: 'Poppins ExtraBold, DejaVu Sans Mono, monospace',
  },
};

export const DEFAULT_SIGNATURE_BRAND_THEME: SignatureBrandThemeConfig =
  SIGNATURE_BRAND_THEMES.charcoal_emerald_gold;

export type AccentTrimId = 'emerald_gold' | 'charcoal_amber_red' | 'slate_mint';

export interface AccentTrimConfig {
  id: AccentTrimId;
  name: string;
  primaryBg: string;
  primarySurface: string;
  primaryBorderRgba: string;
  primaryAccent: string;
  accentSoft: string;
  profitColor: string;
  lossColor: string;
}

export const ACCENT_TRIM_IDS: readonly AccentTrimId[] = [
  'emerald_gold',
  'charcoal_amber_red',
  'slate_mint',
];

export const ACCENT_TRIMS: Record<AccentTrimId, AccentTrimConfig> = {
  emerald_gold: {
    id: 'emerald_gold',
    name: 'Emerald & Gold',
    primaryBg: '#0B1612',
    primarySurface: '#10211B',
    primaryBorderRgba: 'rgba(245, 197, 66, 0.56)',
    primaryAccent: '#F5C542',
    accentSoft: '#FDE68A',
    profitColor: '#22C55E',
    lossColor: '#EF4444',
  },
  charcoal_amber_red: {
    id: 'charcoal_amber_red',
    name: 'Charcoal & Amber-Red',
    primaryBg: '#0E1210',
    primarySurface: '#171C19',
    primaryBorderRgba: 'rgba(245, 158, 11, 0.58)',
    primaryAccent: '#F59E0B',
    accentSoft: '#FCD34D',
    profitColor: '#22C55E',
    lossColor: '#F87171',
  },
  slate_mint: {
    id: 'slate_mint',
    name: 'Slate & Mint Emerald',
    primaryBg: '#091618',
    primarySurface: '#102427',
    primaryBorderRgba: 'rgba(52, 211, 153, 0.56)',
    primaryAccent: '#34D399',
    accentSoft: '#A7F3D0',
    profitColor: '#10B981',
    lossColor: '#F87171',
  },
};

export function applyAccentTrim(
  baseTheme: SignatureBrandThemeConfig,
  trimId?: AccentTrimId | string | null
): SignatureBrandThemeConfig {
  if (!trimId || !(trimId in ACCENT_TRIMS)) return baseTheme;
  const trim = ACCENT_TRIMS[trimId as AccentTrimId];
  return {
    ...baseTheme,
    primaryBg: trim.primaryBg,
    primarySurface: trim.primarySurface,
    primaryBorderRgba: trim.primaryBorderRgba,
    primaryAccent: trim.primaryAccent,
    accentSoft: trim.accentSoft,
    profitColor: trim.profitColor,
    lossColor: trim.lossColor,
  };
}

export function selectNextAccentTrim(params: {
  recentAccentTrims: string[];
  episodeKey: string;
  cooldownWindow?: number;
}): AccentTrimId {
  const windowSize = Math.max(1, Math.min(ACCENT_TRIM_IDS.length - 1, Math.round(params.cooldownWindow ?? 2)));
  const blocked = new Set(params.recentAccentTrims.slice(0, windowSize).filter(Boolean));
  const pool = ACCENT_TRIM_IDS.filter((id) => !blocked.has(id));
  const finalPool = pool.length > 0 ? pool : ACCENT_TRIM_IDS;
  let h = 2166136261;
  const key = `${params.episodeKey}:accent_trim`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return finalPool[h % finalPool.length];
}

export function resolveSignatureBrandTheme(
  id?: string | null
): SignatureBrandThemeConfig {
  if (id === 'obsidian_bullion_gold') {
    return SIGNATURE_BRAND_THEMES.obsidian_bullion_gold;
  }
  return DEFAULT_SIGNATURE_BRAND_THEME;
}
