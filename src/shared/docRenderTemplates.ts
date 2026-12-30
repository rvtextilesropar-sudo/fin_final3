import type { MBCameraMotion, MBEpic, MBPillar } from './mbRahasyaTypes';

export type DocTemplateFamily = 'empires' | 'crises' | 'india' | 'universal';

export type DocCaptionStyle =
  | 'frosted_pill'
  | 'cinema_shadow'
  | 'kinetic_highlight'
  | 'archival_strip'
  | 'broadcast_left'
  | 'minimal_lower';

export type DocFrameMode =
  | 'full_bleed'
  | 'letterbox_239'
  | 'split_frame_left'
  | 'split_frame_right'
  | 'polaroid_archive';

export type DocTextureMode =
  | 'none'
  | 'warm_leak'
  | 'dust_grain'
  | 'microfilm'
  | 'halftone_grid';

export type DocHeaderStyle =
  | 'classic_cinema'
  | 'editorial_minimal'
  | 'archival_dossier'
  | 'modern_terminal'
  | 'newsroom_strip'
  | 'bare_cinema';

export type DocProgressBarStyle = 'top_accent' | 'bottom_thin' | 'none';

export type DocThumbnailVariant =
  | 'split_editorial'
  | 'centered_impact'
  | 'dossier_frame'
  | 'bold_headline_top'
  | 'crimson_diagonal'
  | 'cinema_letterbox';

export interface DocColorGrade {
  contrastSlope: number;
  brightnessOffset: number;
  saturation: number;
  brightness: number;
  grayscale?: boolean;
  tintRgb: { r: number; g: number; b: number };
  tintOpacity: number;
  vignetteColor: string;
  vignetteOpacity: number;
  accentColor: string;
  highlightColor: string;
  grainStrength: number; // 0 = clean, 4..14 = subtle film grain
}

export interface DocEditingRhythm {
  xfadeDurationSec: number; // 0.14..0.68
  transitionPool: string[]; // Valid FFmpeg xfade transition names
  shotBSplitRatio: number; // 0.35..0.65 (kills fixed 50/50 cuts)
  motionPool: MBCameraMotion[];
  hardCutOnTwists?: boolean;
}

export interface DocRenderTemplate {
  id: string;
  name: string;
  description: string;
  family: DocTemplateFamily;
  headerStyle: DocHeaderStyle;
  showHeaderBadges: boolean;
  showCornerWatermark: boolean;
  showChapterIntroCard: boolean;
  captionStyle: DocCaptionStyle;
  frameMode: DocFrameMode;
  textureMode: DocTextureMode;
  progressBarStyle: DocProgressBarStyle;
  thumbnailVariant: DocThumbnailVariant;
  useEmberParticles: boolean;
  lowerThirdDurationSec: number;
  dataGraphicDurationSec: number;
  dataGraphicPosition: 'top_right' | 'top_left' | 'bottom_right';
  colorGrade: DocColorGrade;
  rhythm: DocEditingRhythm;
}

export const DOC_RENDER_TEMPLATES: readonly DocRenderTemplate[] = [
  {
    id: 'executive_noir',
    name: 'Executive Noir',
    description: '2.39:1 cinema letterbox bars, cold slate grade, frameless cinema subtitles, dramatic hard reveal cuts',
    family: 'empires',
    headerStyle: 'bare_cinema',
    showHeaderBadges: false,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'cinema_shadow',
    frameMode: 'letterbox_239',
    textureMode: 'dust_grain',
    progressBarStyle: 'none',
    thumbnailVariant: 'cinema_letterbox',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.15,
      brightnessOffset: -12,
      saturation: 0.78,
      brightness: 0.94,
      tintRgb: { r: 28, g: 46, b: 68 },
      tintOpacity: 0.24,
      vignetteColor: '#04070D',
      vignetteOpacity: 0.72,
      accentColor: '#64748B',
      highlightColor: '#E2E8F0',
      grainStrength: 5,
    },
    rhythm: {
      xfadeDurationSec: 0.22,
      transitionPool: ['fadeblack', 'fade', 'smoothleft', 'smoothleft'],
      shotBSplitRatio: 0.40,
      motionPool: ['slow_push', 'pull_out_reveal', 'pan_right', 'zoom_in_punch'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'archival_case_file',
    name: 'Archival Case File',
    description: 'Sepia archival grade, microfilm scratches, stamped dossier header, typewriter caption strip',
    family: 'crises',
    headerStyle: 'archival_dossier',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'archival_strip',
    frameMode: 'full_bleed',
    textureMode: 'microfilm',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'dossier_frame',
    useEmberParticles: false,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 7.0,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.08,
      brightnessOffset: -6,
      saturation: 0.46,
      brightness: 0.97,
      tintRgb: { r: 120, g: 88, b: 48 },
      tintOpacity: 0.28,
      vignetteColor: '#120C06',
      vignetteOpacity: 0.76,
      accentColor: '#92672E',
      highlightColor: '#F2C97D',
      grainStrength: 5,
    },
    rhythm: {
      xfadeDurationSec: 0.46,
      transitionPool: ['smoothright', 'fade', 'fadeblack', 'wipeleft'],
      shotBSplitRatio: 0.58,
      motionPool: ['pan_left', 'drift_up', 'slow_push', 'pan_right'],
    },
  },
  {
    id: 'bloomberg_terminal',
    name: 'Bloomberg Terminal',
    description: 'Data-desk dark teal chrome, crisp kinetic highlight captions, sharp horizontal wipes, right-side charts',
    family: 'universal',
    headerStyle: 'modern_terminal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: false,
    captionStyle: 'kinetic_highlight',
    frameMode: 'full_bleed',
    textureMode: 'halftone_grid',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'split_editorial',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.0,
    dataGraphicDurationSec: 7.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.12,
      brightnessOffset: -10,
      saturation: 0.95,
      brightness: 0.95,
      tintRgb: { r: 10, g: 48, b: 58 },
      tintOpacity: 0.24,
      vignetteColor: '#030B10',
      vignetteOpacity: 0.62,
      accentColor: '#0891B2',
      highlightColor: '#38BDF8',
      grainStrength: 0,
    },
    rhythm: {
      xfadeDurationSec: 0.24,
      transitionPool: ['wipeleft', 'wiperight', 'smoothleft', 'horzopen'],
      shotBSplitRatio: 0.36,
      motionPool: ['pan_right', 'slow_push', 'pan_left', 'zoom_in_punch'],
    },
  },
  {
    id: 'coldfusion_clean',
    name: 'ColdFusion Clean',
    description: 'Zero HUD box clutter, crisp bright editorial grade, floating frameless captions, silky smooth dissolves',
    family: 'empires',
    headerStyle: 'bare_cinema',
    showHeaderBadges: false,
    showCornerWatermark: false,
    showChapterIntroCard: true,
    captionStyle: 'cinema_shadow',
    frameMode: 'full_bleed',
    textureMode: 'none',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'centered_impact',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.0,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.07,
      brightnessOffset: -4,
      saturation: 1.12,
      brightness: 1.02,
      tintRgb: { r: 18, g: 30, b: 48 },
      tintOpacity: 0.12,
      vignetteColor: '#05070C',
      vignetteOpacity: 0.44,
      accentColor: '#3B82F6',
      highlightColor: '#93C5FD',
      grainStrength: 0,
    },
    rhythm: {
      xfadeDurationSec: 0.52,
      transitionPool: ['smoothleft', 'fade', 'smoothleft', 'smoothright'],
      shotBSplitRatio: 0.44,
      motionPool: ['slow_push', 'pull_out_reveal', 'drift_up', 'pan_right'],
    },
  },
  {
    id: 'breaking_broadcast',
    name: 'Breaking Broadcast',
    description: 'Newsroom header bar, left-aligned broadcast subtitle strip, crisp crimson accents, punchy cuts',
    family: 'crises',
    headerStyle: 'newsroom_strip',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: false,
    captionStyle: 'broadcast_left',
    frameMode: 'full_bleed',
    textureMode: 'none',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'crimson_diagonal',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.8,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.14,
      brightnessOffset: -9,
      saturation: 1.04,
      brightness: 0.96,
      tintRgb: { r: 58, g: 14, b: 18 },
      tintOpacity: 0.20,
      vignetteColor: '#0A0406',
      vignetteOpacity: 0.62,
      accentColor: '#DC2626',
      highlightColor: '#FCA5A5',
      grainStrength: 2,
    },
    rhythm: {
      xfadeDurationSec: 0.18,
      transitionPool: ['wipeleft', 'smoothright', 'fadeblack', 'fade'],
      shotBSplitRatio: 0.38,
      motionPool: ['zoom_in_punch', 'pan_left', 'slow_push', 'pan_right'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'print_press_1990s',
    name: '1990s Print Press',
    description: 'High-contrast monochrome newsprint grade, subtle halftone texture, framed headline cards, archival pacing',
    family: 'crises',
    headerStyle: 'editorial_minimal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'archival_strip',
    frameMode: 'polaroid_archive',
    textureMode: 'halftone_grid',
    progressBarStyle: 'none',
    thumbnailVariant: 'bold_headline_top',
    useEmberParticles: false,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.14,
      brightnessOffset: -10,
      saturation: 0.72,
      brightness: 0.98,
      grayscale: false,
      tintRgb: { r: 44, g: 34, b: 24 },
      tintOpacity: 0.16,
      vignetteColor: '#090909',
      vignetteOpacity: 0.68,
      accentColor: '#D4AF37',
      highlightColor: '#FDE047',
      grainStrength: 4,
    },
    rhythm: {
      xfadeDurationSec: 0.48,
      transitionPool: ['smoothright', 'fade', 'fadeblack', 'vertopen'],
      shotBSplitRatio: 0.62,
      motionPool: ['drift_up', 'pan_left', 'pull_out_reveal', 'slow_push'],
    },
  },
  {
    id: 'warm_kodak_essay',
    name: 'Warm Kodak Essay',
    description: 'Golden amber film tone, soft corner halation glow, minimalist low-profile subtitles, gentle drift pacing',
    family: 'empires',
    headerStyle: 'editorial_minimal',
    showHeaderBadges: true,
    showCornerWatermark: false,
    showChapterIntroCard: true,
    captionStyle: 'minimal_lower',
    frameMode: 'full_bleed',
    textureMode: 'warm_leak',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'split_editorial',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.09,
      brightnessOffset: -5,
      saturation: 1.18,
      brightness: 1.01,
      tintRgb: { r: 138, g: 82, b: 28 },
      tintOpacity: 0.22,
      vignetteColor: '#120A04',
      vignetteOpacity: 0.58,
      accentColor: '#D97706',
      highlightColor: '#FCD34D',
      grainStrength: 5,
    },
    rhythm: {
      xfadeDurationSec: 0.56,
      transitionPool: ['smoothleft', 'fade', 'smoothright', 'smoothleft'],
      shotBSplitRatio: 0.56,
      motionPool: ['slow_push', 'pan_right', 'drift_up', 'pull_out_reveal'],
    },
  },
  {
    id: 'crisis_thriller',
    name: 'Crisis Thriller',
    description: 'Deep crimson shadows, heavy vignette, subtle dark dust, dip-to-black smash cuts, kinetic yellow highlights',
    family: 'crises',
    headerStyle: 'classic_cinema',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'kinetic_highlight',
    frameMode: 'letterbox_239',
    textureMode: 'dust_grain',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'crimson_diagonal',
    useEmberParticles: true,
    lowerThirdDurationSec: 5.0,
    dataGraphicDurationSec: 6.0,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.18,
      brightnessOffset: -14,
      saturation: 0.92,
      brightness: 0.90,
      tintRgb: { r: 90, g: 12, b: 18 },
      tintOpacity: 0.28,
      vignetteColor: '#0A0203',
      vignetteOpacity: 0.80,
      accentColor: '#B91C1C',
      highlightColor: '#F87171',
      grainStrength: 5,
    },
    rhythm: {
      xfadeDurationSec: 0.20,
      transitionPool: ['fadeblack', 'wipeleft', 'smoothleft', 'fade'],
      shotBSplitRatio: 0.35,
      motionPool: ['zoom_in_punch', 'slow_push', 'pan_left', 'pull_out_reveal'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'split_frame_analyst',
    name: 'Split-Frame Analyst',
    description: 'Sharp framed hero panel offset left over soft blurred backdrop, clean right-side broadcast notes',
    family: 'universal',
    headerStyle: 'modern_terminal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: false,
    captionStyle: 'broadcast_left',
    frameMode: 'split_frame_left',
    textureMode: 'none',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'split_editorial',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 7.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.10,
      brightnessOffset: -6,
      saturation: 1.05,
      brightness: 0.98,
      tintRgb: { r: 16, g: 38, b: 64 },
      tintOpacity: 0.16,
      vignetteColor: '#050912',
      vignetteOpacity: 0.56,
      accentColor: '#2563EB',
      highlightColor: '#60A5FA',
      grainStrength: 0,
    },
    rhythm: {
      xfadeDurationSec: 0.34,
      transitionPool: ['smoothleft', 'smoothright', 'slideup', 'fade'],
      shotBSplitRatio: 0.45,
      motionPool: ['slow_push', 'pan_right', 'drift_up', 'pan_left'],
    },
  },
  {
    id: 'gold_bullion_vault',
    name: 'Gold Bullion Vault',
    description: 'Obsidian & brushed gold reserve palette, framed right-side gallery card, dignified slow pull-out arcs',
    family: 'india',
    headerStyle: 'classic_cinema',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'frosted_pill',
    frameMode: 'split_frame_right',
    textureMode: 'warm_leak',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'centered_impact',
    useEmberParticles: true,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 7.0,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.11,
      brightnessOffset: -8,
      saturation: 1.10,
      brightness: 0.96,
      tintRgb: { r: 108, g: 76, b: 22 },
      tintOpacity: 0.22,
      vignetteColor: '#0A0803',
      vignetteOpacity: 0.68,
      accentColor: '#B8862D',
      highlightColor: '#F4C96B',
      grainStrength: 3,
    },
    rhythm: {
      xfadeDurationSec: 0.48,
      transitionPool: ['smoothleft', 'fade', 'circleopen', 'smoothright'],
      shotBSplitRatio: 0.60,
      motionPool: ['pull_out_reveal', 'slow_push', 'pan_left', 'drift_up'],
    },
  },
  {
    id: 'minimalist_journal',
    name: 'Minimalist Journal',
    description: 'Ultra-clean WSJ/FT magazine tone, zero boxes, tiny corner mark, airy lower captions, silky 0.62s fades',
    family: 'empires',
    headerStyle: 'bare_cinema',
    showHeaderBadges: false,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'minimal_lower',
    frameMode: 'full_bleed',
    textureMode: 'none',
    progressBarStyle: 'none',
    thumbnailVariant: 'bold_headline_top',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.05,
      brightnessOffset: -3,
      saturation: 0.90,
      brightness: 1.01,
      tintRgb: { r: 34, g: 44, b: 56 },
      tintOpacity: 0.10,
      vignetteColor: '#070A10',
      vignetteOpacity: 0.42,
      accentColor: '#0F766E',
      highlightColor: '#5EEAD4',
      grainStrength: 0,
    },
    rhythm: {
      xfadeDurationSec: 0.62,
      transitionPool: ['fade', 'smoothright'],
      shotBSplitRatio: 0.52,
      motionPool: ['slow_push', 'drift_up', 'pull_out_reveal', 'pan_right'],
    },
  },
  {
    id: 'investigative_spotlight',
    name: 'Investigative Spotlight',
    description: 'Deep radial vignette spotlight, bold yellow keyword highlight pills, dramatic pauses on evidence frames',
    family: 'crises',
    headerStyle: 'editorial_minimal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'kinetic_highlight',
    frameMode: 'full_bleed',
    textureMode: 'microfilm',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'cinema_letterbox',
    useEmberParticles: false,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 7.0,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.16,
      brightnessOffset: -12,
      saturation: 0.85,
      brightness: 0.92,
      tintRgb: { r: 32, g: 38, b: 28 },
      tintOpacity: 0.22,
      vignetteColor: '#030404',
      vignetteOpacity: 0.82,
      accentColor: '#CA8A04',
      highlightColor: '#FACC15',
      grainStrength: 6,
    },
    rhythm: {
      xfadeDurationSec: 0.28,
      transitionPool: ['fadeblack', 'smoothleft', 'diagtl', 'fade'],
      shotBSplitRatio: 0.42,
      motionPool: ['zoom_in_punch', 'slow_push', 'drift_up', 'pan_left'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'vintage_polaroid_wall',
    name: 'Vintage Polaroid Wall',
    description: 'Off-white archival framed photos floating on dark matte, sepia softness, classic story-teller pacing',
    family: 'india',
    headerStyle: 'archival_dossier',
    showHeaderBadges: true,
    showCornerWatermark: false,
    showChapterIntroCard: true,
    captionStyle: 'frosted_pill',
    frameMode: 'polaroid_archive',
    textureMode: 'warm_leak',
    progressBarStyle: 'none',
    thumbnailVariant: 'dossier_frame',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.07,
      brightnessOffset: -4,
      saturation: 0.72,
      brightness: 0.99,
      tintRgb: { r: 96, g: 68, b: 44 },
      tintOpacity: 0.20,
      vignetteColor: '#0F0A07',
      vignetteOpacity: 0.68,
      accentColor: '#B45309',
      highlightColor: '#FBBF24',
      grainStrength: 6,
    },
    rhythm: {
      xfadeDurationSec: 0.50,
      transitionPool: ['smoothright', 'fade', 'slidedown', 'smoothright'],
      shotBSplitRatio: 0.64,
      motionPool: ['pan_right', 'pull_out_reveal', 'drift_up', 'pan_left'],
    },
  },
  {
    id: 'dalal_street_dusk',
    name: 'Dalal Street Dusk',
    description: 'Mumbai twilight indigo & tungsten palette, subtle editorial grid, sharp kinetic emphasis captions',
    family: 'india',
    headerStyle: 'newsroom_strip',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'kinetic_highlight',
    frameMode: 'full_bleed',
    textureMode: 'halftone_grid',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'bold_headline_top',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 7.0,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.13,
      brightnessOffset: -8,
      saturation: 1.15,
      brightness: 0.96,
      tintRgb: { r: 38, g: 30, b: 86 },
      tintOpacity: 0.26,
      vignetteColor: '#070514',
      vignetteOpacity: 0.66,
      accentColor: '#6366F1',
      highlightColor: '#F59E0B',
      grainStrength: 3,
    },
    rhythm: {
      xfadeDurationSec: 0.30,
      transitionPool: ['smoothleft', 'wipeleft', 'fade', 'slideup'],
      shotBSplitRatio: 0.39,
      motionPool: ['slow_push', 'pan_right', 'zoom_in_punch', 'pan_left'],
    },
  },
  {
    id: 'high_pace_montage',
    name: 'High-Pace Montage',
    description: 'Dynamic non-50/50 multi-beat cuts, energetic zoom resets, fast whip transitions, bright modern contrast',
    family: 'universal',
    headerStyle: 'editorial_minimal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: false,
    captionStyle: 'broadcast_left',
    frameMode: 'full_bleed',
    textureMode: 'none',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'crimson_diagonal',
    useEmberParticles: false,
    lowerThirdDurationSec: 4.5,
    dataGraphicDurationSec: 6.0,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.15,
      brightnessOffset: -8,
      saturation: 1.22,
      brightness: 1.00,
      tintRgb: { r: 8, g: 52, b: 42 },
      tintOpacity: 0.16,
      vignetteColor: '#040A08',
      vignetteOpacity: 0.52,
      accentColor: '#10B981',
      highlightColor: '#34D399',
      grainStrength: 0,
    },
    rhythm: {
      xfadeDurationSec: 0.14,
      transitionPool: ['smoothleft', 'smoothright', 'wipeleft', 'wiperight', 'slideup'],
      shotBSplitRatio: 0.34,
      motionPool: ['zoom_in_punch', 'pan_left', 'pan_right', 'drift_up'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'classic_cinema_hall',
    name: 'Classic Cinema Hall',
    description: 'Balanced 16:9 documentary framing, warm corner light, classic frosted subtitles, emerald institutional tone',
    family: 'universal',
    headerStyle: 'classic_cinema',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'frosted_pill',
    frameMode: 'full_bleed',
    textureMode: 'warm_leak',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'centered_impact',
    useEmberParticles: true,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.09,
      brightnessOffset: -6,
      saturation: 1.08,
      brightness: 0.98,
      tintRgb: { r: 16, g: 48, b: 38 },
      tintOpacity: 0.18,
      vignetteColor: '#040B08',
      vignetteOpacity: 0.62,
      accentColor: '#059669',
      highlightColor: '#6EE7B7',
      grainStrength: 4,
    },
    rhythm: {
      xfadeDurationSec: 0.40,
      transitionPool: ['fade', 'smoothright', 'smoothright', 'fadeblack'],
      shotBSplitRatio: 0.48,
      motionPool: ['slow_push', 'pan_right', 'pull_out_reveal', 'drift_up'],
    },
  },
  // --- 14 Additional Professional Documentary Templates (17–30) ---
  {
    id: 'sovereign_broadsheet',
    name: 'Sovereign Broadsheet',
    description: 'FT-inspired burgundy & ivory broadsheet cinema, 2.39:1 letterbox, subtle microfilm scratches, crisp minimal subtitles',
    family: 'empires',
    headerStyle: 'editorial_minimal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'minimal_lower',
    frameMode: 'letterbox_239',
    textureMode: 'microfilm',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'cinema_letterbox',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.8,
    dataGraphicDurationSec: 6.8,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.11,
      brightnessOffset: -7,
      saturation: 0.86,
      brightness: 0.97,
      tintRgb: { r: 86, g: 38, b: 44 },
      tintOpacity: 0.20,
      vignetteColor: '#0E0608',
      vignetteOpacity: 0.68,
      accentColor: '#9F1239',
      highlightColor: '#FDE68A',
      grainStrength: 5,
    },
    rhythm: {
      xfadeDurationSec: 0.44,
      transitionPool: ['smoothleft', 'fade', 'fadeblack', 'smoothleft'],
      shotBSplitRatio: 0.54,
      motionPool: ['slow_push', 'drift_up', 'pull_out_reveal', 'pan_right'],
    },
  },
  {
    id: 'wall_street_ledger',
    name: 'Wall Street Ledger',
    description: 'Deep navy & antique brass trading floor look, left split hero panel, editorial side brief, halftone grid texture',
    family: 'empires',
    headerStyle: 'classic_cinema',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'kinetic_highlight',
    frameMode: 'split_frame_left',
    textureMode: 'halftone_grid',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'split_editorial',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 7.2,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.13,
      brightnessOffset: -8,
      saturation: 1.02,
      brightness: 0.96,
      tintRgb: { r: 16, g: 32, b: 58 },
      tintOpacity: 0.24,
      vignetteColor: '#040812',
      vignetteOpacity: 0.64,
      accentColor: '#C28B2A',
      highlightColor: '#FCD34D',
      grainStrength: 2,
    },
    rhythm: {
      xfadeDurationSec: 0.30,
      transitionPool: ['smoothleft', 'wipeleft', 'fade', 'slideup'],
      shotBSplitRatio: 0.41,
      motionPool: ['slow_push', 'pan_right', 'zoom_in_punch', 'pan_left'],
    },
  },
  {
    id: 'monsoon_chronicle',
    name: 'Monsoon Chronicle',
    description: 'Atmospheric teal slate & copper Indian policy documentary, 2.39:1 widescreen bars, warm corner light leak',
    family: 'india',
    headerStyle: 'editorial_minimal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'frosted_pill',
    frameMode: 'letterbox_239',
    textureMode: 'warm_leak',
    progressBarStyle: 'none',
    thumbnailVariant: 'centered_impact',
    useEmberParticles: true,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 6.8,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.10,
      brightnessOffset: -6,
      saturation: 1.06,
      brightness: 0.98,
      tintRgb: { r: 18, g: 64, b: 68 },
      tintOpacity: 0.22,
      vignetteColor: '#040E10',
      vignetteOpacity: 0.66,
      accentColor: '#0D9488',
      highlightColor: '#FDBA74',
      grainStrength: 4,
    },
    rhythm: {
      xfadeDurationSec: 0.50,
      transitionPool: ['smoothright', 'fade', 'smoothright', 'circleopen'],
      shotBSplitRatio: 0.57,
      motionPool: ['pull_out_reveal', 'pan_right', 'drift_up', 'slow_push'],
    },
  },
  {
    id: 'forensic_whitepaper',
    name: 'Forensic Whitepaper',
    description: 'Steel-slate evidence dossier, right-side framed image with left analytical brief, broadcast left subtitle bar',
    family: 'crises',
    headerStyle: 'archival_dossier',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'broadcast_left',
    frameMode: 'split_frame_right',
    textureMode: 'halftone_grid',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'dossier_frame',
    useEmberParticles: false,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 7.5,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.14,
      brightnessOffset: -9,
      saturation: 0.72,
      brightness: 0.95,
      tintRgb: { r: 30, g: 41, b: 59 },
      tintOpacity: 0.24,
      vignetteColor: '#060A10',
      vignetteOpacity: 0.70,
      accentColor: '#475569',
      highlightColor: '#38BDF8',
      grainStrength: 3,
    },
    rhythm: {
      xfadeDurationSec: 0.26,
      transitionPool: ['wipeleft', 'fade', 'smoothright', 'fadeblack'],
      shotBSplitRatio: 0.37,
      motionPool: ['pan_left', 'slow_push', 'drift_up', 'zoom_in_punch'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'velvet_boardroom',
    name: 'Velvet Boardroom',
    description: 'Rich mahogany & champagne gold executive saga tone, frameless cinema subtitles, soft golden halation',
    family: 'empires',
    headerStyle: 'classic_cinema',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'cinema_shadow',
    frameMode: 'full_bleed',
    textureMode: 'warm_leak',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'bold_headline_top',
    useEmberParticles: true,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.12,
      brightnessOffset: -7,
      saturation: 1.12,
      brightness: 0.96,
      tintRgb: { r: 78, g: 40, b: 28 },
      tintOpacity: 0.24,
      vignetteColor: '#0E0604',
      vignetteOpacity: 0.68,
      accentColor: '#B45309',
      highlightColor: '#FDE68A',
      grainStrength: 4,
    },
    rhythm: {
      xfadeDurationSec: 0.46,
      transitionPool: ['smoothright', 'fade', 'smoothleft', 'fadeblack'],
      shotBSplitRatio: 0.53,
      motionPool: ['slow_push', 'pull_out_reveal', 'pan_left', 'drift_up'],
    },
  },
  {
    id: 'macro_data_wire',
    name: 'Macro Data Wire',
    description: 'Midnight graphite & crisp emerald briefing desk, split-left hero frame, clean minimal lower subtitles',
    family: 'universal',
    headerStyle: 'modern_terminal',
    showHeaderBadges: true,
    showCornerWatermark: false,
    showChapterIntroCard: false,
    captionStyle: 'minimal_lower',
    frameMode: 'split_frame_left',
    textureMode: 'dust_grain',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'split_editorial',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.0,
    dataGraphicDurationSec: 7.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.11,
      brightnessOffset: -8,
      saturation: 0.98,
      brightness: 0.97,
      tintRgb: { r: 12, g: 38, b: 36 },
      tintOpacity: 0.20,
      vignetteColor: '#040B0A',
      vignetteOpacity: 0.60,
      accentColor: '#059669',
      highlightColor: '#34D399',
      grainStrength: 2,
    },
    rhythm: {
      xfadeDurationSec: 0.24,
      transitionPool: ['horzopen', 'smoothleft', 'wipeleft', 'fade'],
      shotBSplitRatio: 0.43,
      motionPool: ['pan_right', 'slow_push', 'pan_left', 'drift_up'],
    },
  },
  {
    id: 'scandal_dossier',
    name: 'Scandal Dossier',
    description: 'Investigative Polaroid evidence frame with microfilm texture, stamped dossier header, left broadcast captions',
    family: 'crises',
    headerStyle: 'archival_dossier',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'broadcast_left',
    frameMode: 'polaroid_archive',
    textureMode: 'microfilm',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'crimson_diagonal',
    useEmberParticles: false,
    lowerThirdDurationSec: 6.2,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.18,
      brightnessOffset: -11,
      saturation: 0.56,
      brightness: 0.94,
      tintRgb: { r: 78, g: 32, b: 22 },
      tintOpacity: 0.26,
      vignetteColor: '#0C0503',
      vignetteOpacity: 0.78,
      accentColor: '#DC2626',
      highlightColor: '#FDBA74',
      grainStrength: 5,
    },
    rhythm: {
      xfadeDurationSec: 0.36,
      transitionPool: ['fadeblack', 'fade', 'diagtr', 'wipeleft'],
      shotBSplitRatio: 0.60,
      motionPool: ['zoom_in_punch', 'pan_left', 'slow_push', 'drift_up'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'imperial_emerald',
    name: 'Imperial Emerald',
    description: 'Old-money forest emerald & burnished gold letterbox documentary with classic archival caption strip',
    family: 'empires',
    headerStyle: 'classic_cinema',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'archival_strip',
    frameMode: 'letterbox_239',
    textureMode: 'warm_leak',
    progressBarStyle: 'none',
    thumbnailVariant: 'centered_impact',
    useEmberParticles: true,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.12,
      brightnessOffset: -8,
      saturation: 1.04,
      brightness: 0.95,
      tintRgb: { r: 10, g: 56, b: 36 },
      tintOpacity: 0.26,
      vignetteColor: '#030B07',
      vignetteOpacity: 0.72,
      accentColor: '#15803D',
      highlightColor: '#F59E0B',
      grainStrength: 5,
    },
    rhythm: {
      xfadeDurationSec: 0.54,
      transitionPool: ['smoothright', 'fade', 'vertopen', 'smoothright'],
      shotBSplitRatio: 0.56,
      motionPool: ['pull_out_reveal', 'slow_push', 'pan_right', 'drift_up'],
    },
  },
  {
    id: 'bse_pulse_desk',
    name: 'BSE Pulse Desk',
    description: 'High-energy Dalal Street newsroom strip, right split panel, crisp saffron keyword highlight pills',
    family: 'india',
    headerStyle: 'newsroom_strip',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: false,
    captionStyle: 'kinetic_highlight',
    frameMode: 'split_frame_right',
    textureMode: 'none',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'bold_headline_top',
    useEmberParticles: false,
    lowerThirdDurationSec: 4.8,
    dataGraphicDurationSec: 7.0,
    dataGraphicPosition: 'top_left',
    colorGrade: {
      contrastSlope: 1.13,
      brightnessOffset: -7,
      saturation: 1.18,
      brightness: 0.99,
      tintRgb: { r: 58, g: 34, b: 14 },
      tintOpacity: 0.18,
      vignetteColor: '#0A0604',
      vignetteOpacity: 0.56,
      accentColor: '#EA580C',
      highlightColor: '#FBBF24',
      grainStrength: 0,
    },
    rhythm: {
      xfadeDurationSec: 0.18,
      transitionPool: ['smoothleft', 'wiperight', 'slideup', 'fade'],
      shotBSplitRatio: 0.35,
      motionPool: ['zoom_in_punch', 'pan_right', 'pan_left', 'slow_push'],
      hardCutOnTwists: true,
    },
  },
  {
    id: 'midnight_quant',
    name: 'Midnight Quant',
    description: 'Sharp indigo-cyan institutional finance letterbox, terminal header bar, halftone overlay, left broadcast strip',
    family: 'universal',
    headerStyle: 'modern_terminal',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'broadcast_left',
    frameMode: 'letterbox_239',
    textureMode: 'halftone_grid',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'cinema_letterbox',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.2,
    dataGraphicDurationSec: 7.2,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.14,
      brightnessOffset: -10,
      saturation: 1.06,
      brightness: 0.95,
      tintRgb: { r: 24, g: 24, b: 74 },
      tintOpacity: 0.26,
      vignetteColor: '#040412',
      vignetteOpacity: 0.68,
      accentColor: '#4F46E5',
      highlightColor: '#38BDF8',
      grainStrength: 2,
    },
    rhythm: {
      xfadeDurationSec: 0.22,
      transitionPool: ['hblur', 'smoothleft', 'horzopen', 'fadeblack'],
      shotBSplitRatio: 0.42,
      motionPool: ['slow_push', 'pan_left', 'zoom_in_punch', 'pan_right'],
    },
  },
  {
    id: 'reserve_archive_bw',
    name: 'Reserve Archive B&W',
    description: 'Silver-gelatin monochrome history reel, 2.39:1 letterbox bars, archival dust, brass highlights and dossier frame',
    family: 'crises',
    headerStyle: 'archival_dossier',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'frosted_pill',
    frameMode: 'letterbox_239',
    textureMode: 'dust_grain',
    progressBarStyle: 'none',
    thumbnailVariant: 'dossier_frame',
    useEmberParticles: false,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 6.5,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.15,
      brightnessOffset: -10,
      saturation: 0.52,
      brightness: 0.98,
      grayscale: false,
      tintRgb: { r: 46, g: 38, b: 28 },
      tintOpacity: 0.16,
      vignetteColor: '#060606',
      vignetteOpacity: 0.72,
      accentColor: '#B8862D',
      highlightColor: '#FDE68A',
      grainStrength: 4,
    },
    rhythm: {
      xfadeDurationSec: 0.52,
      transitionPool: ['fade', 'smoothleft', 'fadeblack', 'smoothright'],
      shotBSplitRatio: 0.61,
      motionPool: ['pull_out_reveal', 'drift_up', 'slow_push', 'pan_left'],
    },
  },
  {
    id: 'startup_pitch_deck',
    name: 'Startup Pitch Deck',
    description: 'Modern cobalt & crisp glass founder-story layout, left split panel, zero film grain, sleek frosted captions',
    family: 'universal',
    headerStyle: 'editorial_minimal',
    showHeaderBadges: true,
    showCornerWatermark: false,
    showChapterIntroCard: false,
    captionStyle: 'frosted_pill',
    frameMode: 'split_frame_left',
    textureMode: 'none',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'split_editorial',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.0,
    dataGraphicDurationSec: 7.0,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.07,
      brightnessOffset: -4,
      saturation: 1.12,
      brightness: 1.02,
      tintRgb: { r: 16, g: 40, b: 78 },
      tintOpacity: 0.14,
      vignetteColor: '#050A16',
      vignetteOpacity: 0.48,
      accentColor: '#0284C7',
      highlightColor: '#7DD3FC',
      grainStrength: 0,
    },
    rhythm: {
      xfadeDurationSec: 0.28,
      transitionPool: ['slideright', 'smoothright', 'fade', 'smoothleft'],
      shotBSplitRatio: 0.46,
      motionPool: ['slow_push', 'pan_right', 'drift_up', 'pull_out_reveal'],
    },
  },
  {
    id: 'rupee_chronicles',
    name: 'Rupee Chronicles',
    description: 'Sandstone & bronze Indian economic heritage style, centered vintage Polaroid photo, calm minimal subtitles',
    family: 'india',
    headerStyle: 'classic_cinema',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'minimal_lower',
    frameMode: 'polaroid_archive',
    textureMode: 'dust_grain',
    progressBarStyle: 'bottom_thin',
    thumbnailVariant: 'dossier_frame',
    useEmberParticles: false,
    lowerThirdDurationSec: 6.0,
    dataGraphicDurationSec: 6.8,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.08,
      brightnessOffset: -5,
      saturation: 0.90,
      brightness: 0.98,
      tintRgb: { r: 112, g: 76, b: 36 },
      tintOpacity: 0.22,
      vignetteColor: '#120A05',
      vignetteOpacity: 0.66,
      accentColor: '#B45309',
      highlightColor: '#FDE68A',
      grainStrength: 6,
    },
    rhythm: {
      xfadeDurationSec: 0.48,
      transitionPool: ['smoothright', 'fade', 'slidedown', 'smoothleft'],
      shotBSplitRatio: 0.59,
      motionPool: ['pan_left', 'pull_out_reveal', 'drift_up', 'slow_push'],
    },
  },
  {
    id: 'global_newsdesk',
    name: 'Global Newsdesk',
    description: 'International business broadcast bar, amber accents, textured film dust, crisp archival subtitle strip',
    family: 'universal',
    headerStyle: 'newsroom_strip',
    showHeaderBadges: true,
    showCornerWatermark: true,
    showChapterIntroCard: true,
    captionStyle: 'archival_strip',
    frameMode: 'full_bleed',
    textureMode: 'dust_grain',
    progressBarStyle: 'top_accent',
    thumbnailVariant: 'crimson_diagonal',
    useEmberParticles: false,
    lowerThirdDurationSec: 5.5,
    dataGraphicDurationSec: 7.0,
    dataGraphicPosition: 'top_right',
    colorGrade: {
      contrastSlope: 1.13,
      brightnessOffset: -8,
      saturation: 0.96,
      brightness: 0.96,
      tintRgb: { r: 22, g: 38, b: 56 },
      tintOpacity: 0.20,
      vignetteColor: '#05080F',
      vignetteOpacity: 0.62,
      accentColor: '#D97706',
      highlightColor: '#FCD34D',
      grainStrength: 4,
    },
    rhythm: {
      xfadeDurationSec: 0.26,
      transitionPool: ['wipeleft', 'wiperight', 'smoothright', 'fadeblack'],
      shotBSplitRatio: 0.39,
      motionPool: ['pan_right', 'slow_push', 'pan_left', 'zoom_in_punch'],
      hardCutOnTwists: true,
    },
  },
];

export const DOC_TEMPLATE_FAMILY_LABELS: Record<DocTemplateFamily, string> = {
  empires: 'Empires & Tycoons',
  crises: 'Crises & Scams',
  india: 'India & Markets',
  universal: 'Universal Desk',
};

export const DOC_CAPTION_STYLE_LABELS: Record<DocCaptionStyle, string> = {
  frosted_pill: 'Frosted Pill',
  cinema_shadow: 'Frameless Cinema',
  kinetic_highlight: 'Kinetic Highlight',
  archival_strip: 'Archival Strip',
  broadcast_left: 'Broadcast Left Bar',
  minimal_lower: 'Minimal Lower',
};

export const DOC_FRAME_MODE_LABELS: Record<DocFrameMode, string> = {
  full_bleed: 'Full Bleed 16:9 / 9:16',
  letterbox_239: '2.39:1 Letterbox',
  split_frame_left: 'Split Panel (Left)',
  split_frame_right: 'Split Panel (Right)',
  polaroid_archive: 'Archival Polaroid',
};

export const DOC_TEXTURE_MODE_LABELS: Record<DocTextureMode, string> = {
  none: 'Clean (No Texture)',
  warm_leak: 'Warm Light Leak',
  dust_grain: 'Film Dust & Grain',
  microfilm: 'Microfilm Scratches',
  halftone_grid: 'Editorial Grid',
};

export const DOC_HEADER_STYLE_LABELS: Record<DocHeaderStyle, string> = {
  classic_cinema: 'Classic Cinema Badges',
  editorial_minimal: 'Editorial Minimal Rule',
  archival_dossier: 'Archival Dossier Stamps',
  modern_terminal: 'Modern Terminal Bar',
  newsroom_strip: 'Newsroom Strip',
  bare_cinema: 'Bare Cinema (Zero HUD)',
};

export const DOC_PROGRESS_BAR_LABELS: Record<DocProgressBarStyle, string> = {
  top_accent: 'Top Accent Bar',
  bottom_thin: 'Bottom Thin Bar',
  none: 'Hidden',
};

export const DOC_THUMBNAIL_VARIANT_LABELS: Record<DocThumbnailVariant, string> = {
  split_editorial: 'Split Editorial',
  centered_impact: 'Centered Impact',
  dossier_frame: 'Dossier Frame',
  bold_headline_top: 'Bold Headline Top',
  crimson_diagonal: 'Crimson Diagonal',
  cinema_letterbox: 'Cinema Letterbox',
};

export const DOC_RENDER_TEMPLATE_MAP: Record<string, DocRenderTemplate> = Object.fromEntries(
  DOC_RENDER_TEMPLATES.map((t) => [t.id, t])
);

export interface DocTemplateStoryContext {
  epic?: MBEpic;
  pillar?: MBPillar;
  hookMood?: string;
  yearTag?: string;
  title?: string;
  summary?: string;
  sourceRef?: string;
  narrationSample?: string;
}

export interface DocTemplateMatchResult {
  template: DocRenderTemplate;
  score: number;
  matchReason: string;
  isTopMatch: boolean;
}

interface TemplateAffinityProfile {
  pillars: MBPillar[];
  eras: Array<'historical' | 'retro' | 'modern'>;
  keywords: string[];
  moods: string[];
  reason: string;
}

const DOC_TEMPLATE_AFFINITY: Record<string, TemplateAffinityProfile> = {
  executive_noir: {
    pillars: ['billionaire_stories', 'corporate_empires', 'wealth_and_power', 'corporate_wars'],
    eras: ['retro', 'modern'],
    keywords: ['ceo', 'billionaire', 'empire', 'boardroom', 'power', 'अरबपति', 'साम्राज्य', 'मालिक', 'सत्ता'],
    moods: ['dramatic', 'twist', 'reveal'],
    reason: 'Power & executive empire storytelling',
  },
  archival_case_file: {
    pillars: ['scams_and_frauds', 'financial_history', 'hidden_money_truths'],
    eras: ['historical', 'retro'],
    keywords: ['archive', 'report', 'file', 'history', 'scam', 'इतिहास', 'रिपोर्ट', 'कांड', 'फ़ाइल', 'जाँच'],
    moods: ['mystery', 'strange', 'question'],
    reason: 'Archival documentary dossier aesthetic',
  },
  bloomberg_terminal: {
    pillars: ['market_crashes', 'banking_and_currency', 'corporate_wars', 'startups_entrepreneurs'],
    eras: ['modern'],
    keywords: ['data', 'quant', 'index', 'stock', 'trading', 'market', 'algorithm', 'शेयर', 'डेटा', 'ट्रेडिंग', 'बाज़ार'],
    moods: ['question', 'shock', 'twist'],
    reason: 'Market data & terminal telemetry tone',
  },
  coldfusion_clean: {
    pillars: ['startups_entrepreneurs', 'corporate_wars', 'corporate_empires', 'billionaire_stories'],
    eras: ['modern'],
    keywords: ['tech', 'company', 'startup', 'phone', 'nokia', 'apple', 'microsoft', 'innovation', 'कंपनी', 'फ़ोन', 'टेक', 'ब्रांड'],
    moods: ['twist', 'question', 'emotional'],
    reason: 'Clean modern tech & corporate documentary',
  },
  breaking_broadcast: {
    pillars: ['market_crashes', 'scams_and_frauds', 'india_finance'],
    eras: ['retro', 'modern'],
    keywords: ['crash', 'breaking', 'crisis', 'collapse', 'panic', 'संकट', 'क्रैश', 'घोटाला', 'पतन', 'तबाही'],
    moods: ['shock', 'urgent', 'twist'],
    reason: 'Urgent breaking-news crisis framing',
  },
  print_press_1990s: {
    pillars: ['scams_and_frauds', 'financial_history', 'india_finance'],
    eras: ['retro', 'historical'],
    keywords: ['1991', '1992', '1990', '1980', 'press', 'newspaper', 'receipt', 'harshad', 'हर्षद', 'रसीद', 'अख़बार', 'कांड'],
    moods: ['mystery', 'shock', 'twist'],
    reason: '1990s print investigative newspaper style',
  },
  warm_kodak_essay: {
    pillars: ['money_psychology', 'middle_class_money', 'rags_to_riches', 'generational_wealth'],
    eras: ['historical', 'retro', 'modern'],
    keywords: ['psychology', 'family', 'middle class', 'habit', 'fear', 'greed', 'मनोविज्ञान', 'परिवार', 'डर', 'लालच', 'आदत', 'जीवन'],
    moods: ['emotional', 'question', 'reflective'],
    reason: 'Warm human essay for psychology & life money stories',
  },
  crisis_thriller: {
    pillars: ['market_crashes', 'scams_and_frauds', 'banking_and_currency'],
    eras: ['retro', 'modern'],
    keywords: ['crash', 'debt default', 'loan default', 'sovereign default', 'bankrupt', 'collapse', 'fraud', 'ponzi', 'आर्थिक संकट', 'वित्तीय संकट', 'बर्बाद', 'दिवालिया', 'घोटाला', 'धोखा'],
    moods: ['shock', 'twist', 'urgent'],
    reason: 'High-tension financial thriller grading',
  },
  split_frame_analyst: {
    pillars: ['money_psychology', 'hidden_money_truths', 'banking_and_currency', 'middle_class_money'],
    eras: ['modern', 'retro'],
    keywords: ['theory', 'data', 'bias', 'psychology', 'truth', 'formula', 'system', 'सिद्धांत', 'नियम', 'तथ्य', 'दिमाग', 'गणित'],
    moods: ['question', 'twist', 'curious'],
    reason: 'Side-by-side analytical breakdown card',
  },
  gold_bullion_vault: {
    pillars: ['india_finance', 'banking_and_currency', 'generational_wealth', 'wealth_and_power'],
    eras: ['historical', 'retro', 'modern'],
    keywords: ['gold', 'rbi', 'reserve', 'vault', 'currency', 'sovereign', 'सोना', 'रिज़र्व', 'बैंक', 'खज़ाना', 'मुद्रा'],
    moods: ['mystery', 'dramatic', 'emotional'],
    reason: 'Sovereign gold & central bank vault look',
  },
  minimalist_journal: {
    pillars: ['money_psychology', 'hidden_money_truths', 'middle_class_money', 'rags_to_riches'],
    eras: ['modern', 'retro'],
    keywords: ['psychology', 'bias', 'loss', 'mind', 'kahneman', 'habit', 'saving', 'मनोविज्ञान', 'दर्द', 'ख़ुशी', 'दिमाग', 'बचत', 'निवेशक'],
    moods: ['emotional', 'reflective', 'question'],
    reason: 'Distraction-free journal for behavioral stories',
  },
  investigative_spotlight: {
    pillars: ['scams_and_frauds', 'hidden_money_truths', 'corporate_wars'],
    eras: ['retro', 'modern'],
    keywords: ['investigation', 'exposed', 'secret', 'fraud', 'audit', 'जाँच', 'ख़ुलासा', 'घोटाला', 'फ़र्ज़ी', 'रहस्य'],
    moods: ['mystery', 'shock', 'twist'],
    reason: 'Spotlight exposé look for investigative stories',
  },
  vintage_polaroid_wall: {
    pillars: ['india_finance', 'financial_history', 'rags_to_riches', 'generational_wealth'],
    eras: ['historical', 'retro'],
    keywords: ['1950', '1960', '1970', '1980', '1991', 'india', 'family', 'legacy', 'भारत', 'परिवार', 'इतिहास', 'पुराना'],
    moods: ['emotional', 'mystery', 'nostalgic'],
    reason: 'Archival Polaroid memory wall framing',
  },
  dalal_street_dusk: {
    pillars: ['india_finance', 'scams_and_frauds', 'market_crashes'],
    eras: ['retro', 'modern'],
    keywords: ['dalal street', 'bse', 'nse', 'sensex', 'nifty', 'mumbai', 'harshad', 'सेन्सेक्स', 'दलाल स्ट्रीट', 'मुंबई', 'शेयर', 'हर्षद'],
    moods: ['shock', 'dramatic', 'twist'],
    reason: 'Mumbai & Dalal Street market broadcast look',
  },
  high_pace_montage: {
    pillars: ['startups_entrepreneurs', 'corporate_wars', 'hidden_money_truths'],
    eras: ['modern'],
    keywords: ['fast', 'growth', 'war', 'battle', 'rival', 'strategy', 'युद्ध', 'मुक़ाबला', 'रणनीति', 'तेज़'],
    moods: ['shock', 'twist', 'urgent'],
    reason: 'Brisk multi-beat rhythm for fast rivalries',
  },
  classic_cinema_hall: {
    pillars: ['billionaire_stories', 'financial_history', 'money_psychology', 'wealth_and_power'],
    eras: ['historical', 'retro', 'modern'],
    keywords: ['story', 'history', 'classic', 'legacy', 'rise', 'fall', 'कहानी', 'उत्थान', 'पतन', 'इतिहास'],
    moods: ['emotional', 'dramatic', 'mystery'],
    reason: 'Timeless balanced documentary presentation',
  },
  sovereign_broadsheet: {
    pillars: ['corporate_empires', 'wealth_and_power', 'generational_wealth', 'financial_history'],
    eras: ['historical', 'retro'],
    keywords: ['dynasty', 'empire', 'heritage', 'wealth', 'family', 'बैंकर', 'साम्राज्य', 'दौलत', 'पीढ़ी', 'विरासत'],
    moods: ['dramatic', 'reflective', 'mystery'],
    reason: 'Prestige broadsheet letterbox for empires',
  },
  wall_street_ledger: {
    pillars: ['billionaire_stories', 'corporate_empires', 'banking_and_currency', 'corporate_wars'],
    eras: ['retro', 'modern'],
    keywords: ['wall street', 'bank', 'fund', 'stock', 'profit', 'revenue', 'shareholder', 'बैंक', 'शेयर', 'मुनाफ़ा', 'अरबपति'],
    moods: ['twist', 'question', 'dramatic'],
    reason: 'Boardroom & institutional ledger breakdown',
  },
  monsoon_chronicle: {
    pillars: ['india_finance', 'middle_class_money', 'rags_to_riches'],
    eras: ['historical', 'retro', 'modern'],
    keywords: ['india', 'rupee', 'middle class', 'salary', 'mumbai', 'economy', 'भारत', 'रुपया', 'मध्यम वर्ग', 'वेतन', 'महँगाई'],
    moods: ['emotional', 'reflective', 'mystery'],
    reason: 'Atmospheric Indian economic chronicle',
  },
  forensic_whitepaper: {
    pillars: ['scams_and_frauds', 'market_crashes', 'banking_and_currency'],
    eras: ['retro', 'modern'],
    keywords: ['scam', 'fraud', 'audit', 'receipt', 'forensic', 'jpc', 'ponzi', 'rbi', 'घोटाला', 'कांड', 'जाँच', 'रसीद', 'धोखाधड़ी', 'सबूत'],
    moods: ['mystery', 'shock', 'twist'],
    reason: 'Forensic audit & financial evidence dossier',
  },
  velvet_boardroom: {
    pillars: ['corporate_empires', 'corporate_wars', 'billionaire_stories', 'wealth_and_power'],
    eras: ['retro', 'modern'],
    keywords: ['boardroom', 'ceo', 'acquisition', 'merger', 'nokia', 'microsoft', 'empire', 'कंपनी', 'बोर्ड', 'सीईओ', 'अधिग्रहण', 'बिक'],
    moods: ['dramatic', 'twist', 'emotional'],
    reason: 'Executive boardroom drama & corporate wars',
  },
  macro_data_wire: {
    pillars: ['banking_and_currency', 'hidden_money_truths', 'money_psychology'],
    eras: ['modern'],
    keywords: ['inflation', 'rate', 'gdp', 'debt', 'macro', 'data', 'currency', 'महँगाई', 'ब्याज', 'क़र्ज़', 'आंकड़े', 'डेटा'],
    moods: ['question', 'curious', 'twist'],
    reason: 'Clean macro wire for rates, debt & data',
  },
  scandal_dossier: {
    pillars: ['scams_and_frauds', 'market_crashes'],
    eras: ['historical', 'retro'],
    keywords: ['scandal', 'scam', 'fraud', 'harshad', 'madoff', 'ponzi', 'receipt', 'घोटाला', 'कांड', 'साज़िश', 'रसीद', 'पतन'],
    moods: ['shock', 'mystery', 'twist'],
    reason: 'Polaroid crime-evidence scandal dossier',
  },
  imperial_emerald: {
    pillars: ['wealth_and_power', 'generational_wealth', 'corporate_empires'],
    eras: ['historical', 'retro'],
    keywords: ['fortune', 'wealth', 'gold', 'bank', 'dynasty', 'billionaire', 'दौलत', 'अमीर', 'साम्राज्य', 'खज़ाना'],
    moods: ['dramatic', 'mystery', 'emotional'],
    reason: 'Regal emerald & gold wealth chronicle',
  },
  bse_pulse_desk: {
    pillars: ['india_finance', 'scams_and_frauds', 'market_crashes'],
    eras: ['retro', 'modern'],
    keywords: ['bse', 'nse', 'sebi', 'sensex', 'india', 'mumbai', 'stock', 'harshad', 'सेबी', 'बीएसई', 'शेयर', 'भारत', 'हर्षद'],
    moods: ['shock', 'urgent', 'twist'],
    reason: 'Indian stock exchange newsdesk & split brief',
  },
  midnight_quant: {
    pillars: ['hidden_money_truths', 'market_crashes', 'banking_and_currency', 'money_psychology'],
    eras: ['modern'],
    keywords: ['algorithm', 'hedge', 'quant', 'chart', 'market', 'psychology', 'model', 'थ्योरी', 'नियम', 'मॉडल', 'बाज़ार'],
    moods: ['mystery', 'twist', 'question'],
    reason: 'Sleek nocturnal quant & systems aesthetic',
  },
  reserve_archive_bw: {
    pillars: ['financial_history', 'banking_and_currency', 'market_crashes'],
    eras: ['historical'],
    keywords: ['1929', '1930', '1947', '1970', 'depression', 'central bank', 'archive', 'इतिहास', 'महामंदी', 'पुराना', 'दस्तावेज़'],
    moods: ['mystery', 'reflective', 'dramatic'],
    reason: 'Monochrome archival film for historic crises',
  },
  startup_pitch_deck: {
    pillars: ['startups_entrepreneurs', 'corporate_wars', 'rags_to_riches'],
    eras: ['modern'],
    keywords: ['startup', 'founder', 'ipo', 'unicorn', 'tech', 'smartphone', 'nokia', 'product', 'स्टार्टअप', 'फ़ोन', 'उद्यमी', 'आईपीओ', 'तकनीक'],
    moods: ['question', 'twist', 'curious'],
    reason: 'Modern crisp deck for startups & tech shifts',
  },
  rupee_chronicles: {
    pillars: ['india_finance', 'banking_and_currency', 'middle_class_money', 'financial_history'],
    eras: ['historical', 'retro'],
    keywords: ['rupee', 'rbi', 'india', '1991', '1992', 'economy', 'policy', 'रुपया', 'भारत', 'अर्थव्यवस्था', 'बैंक', 'सरकार'],
    moods: ['emotional', 'mystery', 'reflective'],
    reason: 'Nostalgic Indian rupee & policy archival frame',
  },
  global_newsdesk: {
    pillars: ['corporate_wars', 'banking_and_currency', 'market_crashes', 'startups_entrepreneurs'],
    eras: ['modern', 'retro'],
    keywords: ['global', 'world', 'market', 'microsoft', 'nokia', 'trade', 'china', 'usa', 'दुनिया', 'वैश्विक', 'बाज़ार', 'यूरोप', 'अमेरिका'],
    moods: ['question', 'shock', 'dramatic'],
    reason: 'International business desk broadcast style',
  },
};

function detectStoryEra(yearTag?: string): 'historical' | 'retro' | 'modern' {
  const m = String(yearTag || '').match(/(18\d{2}|19\d{2}|20\d{2})/g);
  if (!m || m.length === 0) return 'modern';
  const latestYear = Math.max(...m.map((y) => Number(y)));
  if (latestYear <= 1984) return 'historical';
  if (latestYear <= 2004) return 'retro';
  return 'modern';
}

function desiredFamilyForStory(ctx: DocTemplateStoryContext): DocTemplateFamily {
  const p = ctx.pillar;
  if (p === 'scams_and_frauds' || p === 'market_crashes') return 'crises';
  if (p === 'india_finance' || p === 'middle_class_money') return 'india';
  if (
    p === 'billionaire_stories' ||
    p === 'corporate_empires' ||
    p === 'wealth_and_power' ||
    p === 'generational_wealth' ||
    p === 'corporate_wars'
  ) {
    return 'empires';
  }
  if (p === 'money_psychology' || p === 'hidden_money_truths' || p === 'startups_entrepreneurs' || p === 'banking_and_currency') {
    return 'universal';
  }
  return ctx.epic === 'crises' ? 'crises' : ctx.epic === 'india' ? 'india' : ctx.epic === 'empires' ? 'empires' : 'universal';
}

const INDIA_STORY_CUE_RE =
  /\b(india|indian|mumbai|bombay|dalal street|bse|nse|sensex|nifty|sebi|rbi|reserve bank of india|rupee|inr|harshad|mehta|ketan parekh|satyam|sahara|yes bank|kingfisher|nirav modi|choksi)\b|(?:भारत|भारतीय|मुंबई|दलाल स्ट्रीट|सेन्सेक्स|सेबी|बीएसई|रुपया|रुपये|हर्षद|₹)/i;

export function hasIndiaStoryCues(text: string): boolean {
  return INDIA_STORY_CUE_RE.test(text);
}

export function scoreDocRenderTemplateForStory(
  template: DocRenderTemplate,
  ctx: DocTemplateStoryContext
): { score: number; matchReason: string } {
  const profile = DOC_TEMPLATE_AFFINITY[template.id];
  if (!profile) return { score: 45, matchReason: 'General documentary style' };

  const haystack = [ctx.title, ctx.summary, ctx.sourceRef, ctx.narrationSample, ctx.yearTag]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  let score = 20;
  const matchedParts: string[] = [];

  // Pillar match (strongest signal: 0–38 pts)
  if (ctx.pillar && profile.pillars.includes(ctx.pillar)) {
    const rank = profile.pillars.indexOf(ctx.pillar);
    score += rank === 0 ? 38 : rank === 1 ? 30 : 22;
    matchedParts.push(rank === 0 ? 'primary topic match' : 'topic match');
  }

  // Family match (0–18 pts) + regional Indian market affinity bonus when story has India cues
  const targetFamily = desiredFamilyForStory(ctx);
  const indiaCueMatch = hasIndiaStoryCues(haystack);
  if (template.family === targetFamily) {
    score += 18;
  } else if (indiaCueMatch && template.family === 'india') {
    score += 16;
    matchedParts.push('Indian market setting');
  } else if (template.family === 'universal' && targetFamily !== 'crises') {
    score += 8;
  }

  // Avoid putting non-scandal psychology stories onto heavy crime/scandal templates
  if (
    ctx.pillar === 'money_psychology' &&
    (template.id === 'scandal_dossier' || template.id === 'forensic_whitepaper' || template.id === 'breaking_broadcast')
  ) {
    score -= 28;
  }

  // Era match (0–12 pts)
  const era = detectStoryEra(ctx.yearTag);
  if (profile.eras.includes(era)) {
    score += 12;
  }

  // Mood match (0–8 pts)
  const mood = String(ctx.hookMood || '').toLowerCase().trim();
  if (mood && profile.moods.includes(mood)) {
    score += 8;
  }

  // Keyword hits (0–20 pts)
  let kwHits = 0;
  for (const kw of profile.keywords) {
    if (kw && haystack.includes(kw.toLowerCase())) {
      kwHits += 1;
    }
  }
  if (kwHits > 0) {
    score += Math.min(20, kwHits * 6);
    matchedParts.push(`${kwHits} story cue${kwHits > 1 ? 's' : ''}`);
  }

  const bounded = Math.max(10, Math.min(99, score));
  const matchReason = matchedParts.length > 0 ? `${profile.reason} (${matchedParts.join(', ')})` : profile.reason;
  return { score: bounded, matchReason };
}

export function matchDocRenderTemplatesForStory(ctx: DocTemplateStoryContext): DocTemplateMatchResult[] {
  const scored = DOC_RENDER_TEMPLATES.map((template) => {
    const { score, matchReason } = scoreDocRenderTemplateForStory(template, ctx);
    return { template, score, matchReason, isTopMatch: false };
  }).sort((a, b) => b.score - a.score || a.template.name.localeCompare(b.template.name));

  return scored.map((item, idx) => ({
    ...item,
    isTopMatch: idx < 5 && item.score >= 65,
  }));
}

export function hashEpisodeSeedString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function selectNextDocRenderTemplate(params: {
  recentTemplateIds: string[];
  epic?: MBEpic;
  pillar?: MBPillar;
  hookMood?: string;
  yearTag?: string;
  title?: string;
  summary?: string;
  sourceRef?: string;
  narrationSample?: string;
  episodeKey: string;
}): {
  template: DocRenderTemplate;
  poolReset: boolean;
  skippedCount: number;
  matchScore: number;
  matchReason: string;
} {
  const recentWindow = params.recentTemplateIds.slice(0, DOC_RENDER_TEMPLATES.length - 1);
  const recentSet = new Set(recentWindow);
  const available = DOC_RENDER_TEMPLATES.filter((t) => !recentSet.has(t.id));
  const poolReset = available.length === 0;
  const candidateBase = poolReset
    ? DOC_RENDER_TEMPLATES.filter((t) => t.id !== params.recentTemplateIds[0])
    : available;
  const candidates = candidateBase.length > 0 ? candidateBase : [...DOC_RENDER_TEMPLATES];

  const lastTemplate = params.recentTemplateIds[0]
    ? DOC_RENDER_TEMPLATE_MAP[params.recentTemplateIds[0]]
    : undefined;
  const scored = candidates
    .map((template) => {
      const { score: baseScore, matchReason } = scoreDocRenderTemplateForStory(template, params);
      let penalty = 0;
      if (lastTemplate) {
        if (template.headerStyle === lastTemplate.headerStyle) penalty += 4;
        if (template.progressBarStyle === lastTemplate.progressBarStyle && template.progressBarStyle !== 'none') {
          penalty += 2;
        }
      }
      return { template, score: baseScore - penalty, matchReason };
    })
    .sort((a, b) => b.score - a.score || a.template.id.localeCompare(b.template.id));

  const topScore = scored[0]?.score ?? 0;
  // Pick among strong top matches (within 10 pts of best, max 4 candidates) so variety stays high without mismatched themes
  const topBand = scored.filter((s, idx) => idx < 4 && s.score >= topScore - 10);
  const pool = topBand.length > 0 ? topBand : scored.slice(0, 1);
  const h = hashEpisodeSeedString(params.episodeKey);
  const chosen = pool[h % pool.length];

  return {
    template: chosen.template,
    poolReset,
    skippedCount: recentSet.size,
    matchScore: chosen.score,
    matchReason: chosen.matchReason,
  };
}

export function selectRandomDocRenderTemplate(params: {
  recentTemplateIds: string[];
  epic?: MBEpic;
  pillar?: MBPillar;
  hookMood?: string;
  yearTag?: string;
  title?: string;
  summary?: string;
  sourceRef?: string;
  narrationSample?: string;
  randomIndexFn?: (maxExclusive: number) => number;
}): {
  template: DocRenderTemplate;
  poolReset: boolean;
  skippedCount: number;
} {
  const recentWindow = params.recentTemplateIds.slice(0, DOC_RENDER_TEMPLATES.length - 1);
  const recentSet = new Set(recentWindow);
  const available = DOC_RENDER_TEMPLATES.filter((t) => !recentSet.has(t.id));
  const poolReset = available.length === 0;
  const candidateBase = poolReset
    ? DOC_RENDER_TEMPLATES.filter((t) => t.id !== params.recentTemplateIds[0])
    : available;
  let pool = candidateBase.length > 0 ? candidateBase : [...DOC_RENDER_TEMPLATES];

  // When story metadata is supplied, keep random picks among compatible high-scoring styles (>=62)
  const hasStoryContext = Boolean(params.pillar || params.epic || params.title || params.summary);
  if (hasStoryContext) {
    const scored = pool.map((t) => ({
      template: t,
      score: scoreDocRenderTemplateForStory(t, params).score,
    }));
    const strong = scored.filter((s) => s.score >= 62).map((s) => s.template);
    const decent = scored.filter((s) => s.score >= 52).map((s) => s.template);
    if (strong.length >= 2) pool = strong;
    else if (decent.length >= 2) pool = decent;
  }

  const pickIdx = params.randomIndexFn
    ? Math.abs(Math.floor(params.randomIndexFn(pool.length))) % pool.length
    : Math.floor(Math.random() * pool.length);

  return {
    template: pool[pickIdx],
    poolReset,
    skippedCount: recentSet.size,
  };
}

export type DocTemplateSelectionMode = 'auto' | 'random' | 'manual';

export function resolveDocRenderTemplate(params: {
  requestedTemplateId?: string | null;
  recentTemplateIds: string[];
  epic?: MBEpic;
  pillar?: MBPillar;
  hookMood?: string;
  yearTag?: string;
  title?: string;
  summary?: string;
  sourceRef?: string;
  narrationSample?: string;
  episodeKey: string;
  randomIndexFn?: (maxExclusive: number) => number;
}): {
  template: DocRenderTemplate;
  mode: DocTemplateSelectionMode;
  poolReset: boolean;
  skippedCount: number;
  matchScore: number;
  matchReason: string;
} {
  const req = String(params.requestedTemplateId || '').trim();
  if (req && req !== 'auto' && req !== 'random') {
    const manual = DOC_RENDER_TEMPLATE_MAP[req];
    if (manual) {
      const scored = scoreDocRenderTemplateForStory(manual, params);
      return {
        template: manual,
        mode: 'manual',
        poolReset: false,
        skippedCount: 0,
        matchScore: scored.score,
        matchReason: scored.matchReason,
      };
    }
  }
  if (req === 'random') {
    const picked = selectRandomDocRenderTemplate({
      recentTemplateIds: params.recentTemplateIds,
      epic: params.epic,
      pillar: params.pillar,
      hookMood: params.hookMood,
      yearTag: params.yearTag,
      title: params.title,
      summary: params.summary,
      sourceRef: params.sourceRef,
      narrationSample: params.narrationSample,
      randomIndexFn: params.randomIndexFn,
    });
    const scored = scoreDocRenderTemplateForStory(picked.template, params);
    return {
      ...picked,
      mode: 'random',
      matchScore: scored.score,
      matchReason: scored.matchReason,
    };
  }
  const autoPick = selectNextDocRenderTemplate({
    recentTemplateIds: params.recentTemplateIds,
    epic: params.epic,
    pillar: params.pillar,
    hookMood: params.hookMood,
    yearTag: params.yearTag,
    title: params.title,
    summary: params.summary,
    sourceRef: params.sourceRef,
    narrationSample: params.narrationSample,
    episodeKey: params.episodeKey,
  });
  return {
    ...autoPick,
    mode: 'auto',
  };
}

export const OPENING_TYPES = [
  'cold_open_broll',
  'shock_stat_punch',
  'headline_dossier',
  'question_spotlight',
  'timeline_stamp',
  'split_tension_hook',
  'archival_flash_cut',
  'contrast_ledger_open',
  'newsroom_alert_open',
  'zoom_reveal_hook',
  'metric_counter_open',
  'whisper_thesis_open',
] as const;

export type DocOpeningTypeId = (typeof OPENING_TYPES)[number];

/**
 * Selects a distinct opening-layout / hook-card type across consecutive episodes,
 * enforcing zero repeats within the last `cooldownWindow` jobs (default: 10).
 */
export function selectNextOpeningType(params: {
  recentOpeningTypes: string[];
  episodeKey: string;
  cooldownWindow?: number;
}): {
  openingType: DocOpeningTypeId;
  skippedCount: number;
  poolReset: boolean;
} {
  const windowSize = Math.max(1, Math.min(OPENING_TYPES.length - 1, params.cooldownWindow ?? 10));
  const recentSet = new Set(params.recentOpeningTypes.slice(0, windowSize).filter(Boolean));
  const available = OPENING_TYPES.filter((o) => !recentSet.has(o));
  const poolReset = available.length === 0;
  const pool = poolReset
    ? OPENING_TYPES.filter((o) => o !== params.recentOpeningTypes[0])
    : available;
  const finalPool = pool.length > 0 ? pool : [...OPENING_TYPES];
  const idx = hashEpisodeSeedString(`opening:${params.episodeKey}`) % finalPool.length;
  return {
    openingType: finalPool[idx],
    skippedCount: recentSet.size,
    poolReset,
  };
}

/**
 * Rotates between signature documentary brand themes while keeping deep charcoal + bold gold identity.
 */
export function selectBrandThemeVariantId(params: {
  recentBrandThemeIds?: string[];
  episodeKey: string;
}): 'charcoal_emerald_gold' | 'obsidian_bullion_gold' {
  const last = params.recentBrandThemeIds?.[0];
  if (last === 'charcoal_emerald_gold') return 'obsidian_bullion_gold';
  if (last === 'obsidian_bullion_gold') return 'charcoal_emerald_gold';
  return hashEpisodeSeedString(`brand:${params.episodeKey}`) % 2 === 0
    ? 'charcoal_emerald_gold'
    : 'obsidian_bullion_gold';
}
