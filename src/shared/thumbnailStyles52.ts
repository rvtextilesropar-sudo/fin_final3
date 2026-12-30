export type ThumbnailLayoutFamily =
  | 'A_editorial_print'
  | 'B_cinematic_split'
  | 'C_forensic_board'
  | 'D_swiss_poster'
  | 'E_atmospheric_keyart'
  | 'F_symbolic_macro'
  | 'G_archival_timeline'
  | 'H_spotlight_data';

export type ThumbnailTextZone =
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'center'
  | 'behind_subject';

export type ThumbnailBgType =
  | 'photo'
  | 'studio'
  | 'graphic'
  | 'collage'
  | 'macro'
  | 'blueprint'
  | 'paper';

export type ThumbnailFontVoice =
  | 'condensed_heavy'
  | 'editorial_serif'
  | 'geometric_sans'
  | 'stencil_archival';

export type ThumbnailTopicTone =
  | 'scam_investigation'
  | 'crash_crisis'
  | 'corporate_power'
  | 'policy_tax'
  | 'banking_rbi'
  | 'geopolitics_trade'
  | 'market_history'
  | 'wealth_consumer';

export interface ThumbnailPalette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  highlight: string;
  surface: string;
  ink: string;
  inkMuted: string;
  rimGlow: string;
}

export interface ThumbnailStyleSpec {
  id: string;
  index: number;
  name: string;
  family: ThumbnailLayoutFamily;
  bgType: ThumbnailBgType;
  textZone: ThumbnailTextZone;
  fontVoice: ThumbnailFontVoice;
  paletteId: string;
  bestTones: ThumbnailTopicTone[];
  compositionHint: string;
  /** Visual geometry renderer key (distinct architectural render paths in compositor). */
  archetype:
    | 'paper_tear'
    | 'masthead_cover'
    | 'shredded_dossier'
    | 'redacted_memo'
    | 'salmon_broadsheet'
    | 'wax_indictment'
    | 'currency_collage'
    | 'vertical_split_50'
    | 'diagonal_fracture'
    | 'ledger_scale'
    | 'mirror_horizon'
    | 'keyhole_cutout'
    | 'strip_sandwich'
    | 'architectural_l'
    | 'cork_evidence'
    | 'glass_board'
    | 'blueprint_xray'
    | 'loupe_magnifier'
    | 'thermal_map'
    | 'pin_map_arc'
    | 'cctv_frame'
    | 'mega_numeral_stack'
    | 'daylight_poster'
    | 'kinetic_ribbon'
    | 'brutalist_blocks'
    | 'outline_ghost'
    | 'sunburst_circle'
    | 'golden_monument'
    | 'noir_rain_glow'
    | 'museum_pedestal'
    | 'fog_boardroom'
    | 'double_exposure'
    | 'wormseye_titan'
    | 'candle_vault'
    | 'gold_vs_ash'
    | 'domino_collapse'
    | 'chess_endgame'
    | 'hourglass_gold'
    | 'vault_wheel'
    | 'shattered_glass'
    | 'era_slices'
    | 'polaroid_scatter'
    | 'lithograph_neon'
    | 'film_gate_35mm'
    | 'cut_paper_diorama'
    | 'passport_folio'
    | 'glass_data_card'
    | 'trend_curve_glow'
    | 'isometric_island'
    | 'highkey_cutout'
    | 'photo_interleave'
    | 'spotlight_silhouette';
}

export const THUMBNAIL_WIDTH = 1280;
export const THUMBNAIL_HEIGHT = 720;
export const THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;
export const THUMBNAIL_SAFE_MARGIN_X = 64; // 5% of 1280
export const THUMBNAIL_SAFE_MARGIN_Y = 36; // 5% of 720
/** YouTube bottom-right duration badge exclusion zone on 1280x720 */
export const THUMBNAIL_TIMESTAMP_EXCLUSION = { x: 1060, y: 610, w: 220, h: 110 };

export const THUMBNAIL_PALETTES: Record<string, ThumbnailPalette> = {
  cobalt_amber: {
    id: 'cobalt_amber',
    name: 'Cobalt & Electric Amber',
    primary: '#0F2E6B',
    secondary: '#1D4ED8',
    accent: '#F59E0B',
    highlight: '#FDE047',
    surface: '#0B1D42',
    ink: '#FFFFFF',
    inkMuted: '#DBEAFE',
    rimGlow: '#38BDF8',
  },
  emerald_champagne: {
    id: 'emerald_champagne',
    name: 'Emerald & Champagne Gold',
    primary: '#064E3B',
    secondary: '#047857',
    accent: '#D4AF37',
    highlight: '#FDE68A',
    surface: '#052E24',
    ink: '#FFFDF5',
    inkMuted: '#D1FAE5',
    rimGlow: '#34D399',
  },
  ivory_vermilion: {
    id: 'ivory_vermilion',
    name: 'Ivory Paper & Vermilion Ink',
    primary: '#F6F0E4',
    secondary: '#EAE0CC',
    accent: '#DC2626',
    highlight: '#B91C1C',
    surface: '#FAF6EE',
    ink: '#141312',
    inkMuted: '#4A433A',
    rimGlow: '#EF4444',
  },
  teal_copper: {
    id: 'teal_copper',
    name: 'Deep Teal & Molten Copper',
    primary: '#0E4D57',
    secondary: '#0D7377',
    accent: '#E06D3B',
    highlight: '#FDBA74',
    surface: '#09343C',
    ink: '#FFFBF5',
    inkMuted: '#CCFBF1',
    rimGlow: '#2DD4BF',
  },
  plum_saffron: {
    id: 'plum_saffron',
    name: 'Royal Plum & Saffron',
    primary: '#3B1659',
    secondary: '#6D28D9',
    accent: '#F97316',
    highlight: '#FACC15',
    surface: '#260E3A',
    ink: '#FFFFFF',
    inkMuted: '#EDE9FE',
    rimGlow: '#C084FC',
  },
  salmon_espresso: {
    id: 'salmon_espresso',
    name: 'Broadsheet Salmon & Espresso',
    primary: '#F6D3BC',
    secondary: '#ECC1A3',
    accent: '#9A1F2B',
    highlight: '#0F172A',
    surface: '#FCE6D6',
    ink: '#1C1410',
    inkMuted: '#5B4639',
    rimGlow: '#D97706',
  },
  slate_lime: {
    id: 'slate_lime',
    name: 'Steel Slate & Acid Lime',
    primary: '#1E293B',
    secondary: '#334155',
    accent: '#84CC16',
    highlight: '#BEF264',
    surface: '#0F172A',
    ink: '#F8FAFC',
    inkMuted: '#CBD5E1',
    rimGlow: '#A3E635',
  },
  navy_crimson: {
    id: 'navy_crimson',
    name: 'Royal Navy & Signal Crimson',
    primary: '#0B1F4A',
    secondary: '#173A7A',
    accent: '#E11D48',
    highlight: '#FFE4E6',
    surface: '#081736',
    ink: '#FFFFFF',
    inkMuted: '#E2E8F0',
    rimGlow: '#FB7185',
  },
  indigo_cyan: {
    id: 'indigo_cyan',
    name: 'Midnight Indigo & Cyan Ice',
    primary: '#1B1F5C',
    secondary: '#312E81',
    accent: '#06B6D4',
    highlight: '#67E8F9',
    surface: '#11143E',
    ink: '#F8FAFC',
    inkMuted: '#CFFAFE',
    rimGlow: '#22D3EE',
  },
  oxblood_brass: {
    id: 'oxblood_brass',
    name: 'Deep Oxblood & Warm Brass',
    primary: '#4A0F1A',
    secondary: '#7F1D1D',
    accent: '#EAB308',
    highlight: '#FEF08A',
    surface: '#310911',
    ink: '#FFFBF0',
    inkMuted: '#FECDD3',
    rimGlow: '#F59E0B',
  },
  daylight_signal: {
    id: 'daylight_signal',
    name: 'Daylight Studio & Signal Red',
    primary: '#F3F4F6',
    secondary: '#E5E7EB',
    accent: '#EF4444',
    highlight: '#111827',
    surface: '#FFFFFF',
    ink: '#0A0D12',
    inkMuted: '#374151',
    rimGlow: '#3B82F6',
  },
  marigold_obsidian: {
    id: 'marigold_obsidian',
    name: 'Marigold Sunburst & Jet Ink',
    primary: '#F59E0B',
    secondary: '#D97706',
    accent: '#111827',
    highlight: '#FFFBEB',
    surface: '#FBBF24',
    ink: '#0B0F19',
    inkMuted: '#451A03',
    rimGlow: '#FEF3C7',
  },
  blueprint_gold: {
    id: 'blueprint_gold',
    name: 'Prussian Blueprint & Gold',
    primary: '#0C4A6E',
    secondary: '#0369A1',
    accent: '#FACC15',
    highlight: '#FDE047',
    surface: '#082F49',
    ink: '#F0F9FF',
    inkMuted: '#BAE6FD',
    rimGlow: '#38BDF8',
  },
  terracotta_teal: {
    id: 'terracotta_teal',
    name: 'Terracotta Clay & Jade',
    primary: '#9A3412',
    secondary: '#C2410C',
    accent: '#14B8A6',
    highlight: '#FEF3C7',
    surface: '#431407',
    ink: '#FFF7ED',
    inkMuted: '#FED7AA',
    rimGlow: '#2DD4BF',
  },
  cream_yellow_ink: {
    id: 'cream_yellow_ink',
    name: 'Cream Studio, Brush Yellow & Emerald',
    primary: '#FFFDF2',
    secondary: '#F5EFE0',
    accent: '#FFE000',
    highlight: '#0F7A49',
    surface: '#0B0B0D',
    ink: '#0B0B0D',
    inkMuted: '#3F3A32',
    rimGlow: '#16A34A',
  },
};

export const THUMBNAIL_STYLES_52: ThumbnailStyleSpec[] = [
  // Family A — Editorial Broadsheet & Print Forensics (7 styles)
  {
    id: 'a01_paper_tear',
    index: 1,
    name: 'Front-Page Headline Tear',
    family: 'A_editorial_print',
    bgType: 'paper',
    textZone: 'left',
    fontVoice: 'editorial_serif',
    paletteId: 'ivory_vermilion',
    bestTones: ['scam_investigation', 'market_history', 'policy_tax'],
    compositionHint: 'Ripped diagonal ivory newspaper tearing open to expose a vivid cobalt documentary scene beneath.',
    archetype: 'paper_tear',
  },
  {
    id: 'a02_masthead_cover',
    index: 2,
    name: 'Magazine Cover Masthead',
    family: 'A_editorial_print',
    bgType: 'studio',
    textZone: 'behind_subject',
    fontVoice: 'editorial_serif',
    paletteId: 'daylight_signal',
    bestTones: ['corporate_power', 'wealth_consumer'],
    compositionHint: 'Prestige magazine cover with giant serif keyword layered cleanly behind the centered hero.',
    archetype: 'masthead_cover',
  },
  {
    id: 'a03_shredded_dossier',
    index: 3,
    name: 'Shredded Financial Dossier',
    family: 'A_editorial_print',
    bgType: 'collage',
    textZone: 'right',
    fontVoice: 'stencil_archival',
    paletteId: 'cobalt_amber',
    bestTones: ['scam_investigation', 'banking_rbi'],
    compositionHint: 'Vertical shredded-strip slices backlit by electric amber beams with crisp stencil typography.',
    archetype: 'shredded_dossier',
  },
  {
    id: 'a04_redacted_memo',
    index: 4,
    name: 'Highlighter Brush & Ink Slab',
    family: 'A_editorial_print',
    bgType: 'paper',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'cream_yellow_ink',
    bestTones: ['scam_investigation', 'policy_tax', 'wealth_consumer'],
    compositionHint: 'Warm daylight cream sweep fading cleanly into the right-side hero subject with jagged yellow highlighter brush, bold black ink slab, accent burst rays, and icon strip.',
    archetype: 'redacted_memo',
  },
  {
    id: 'a05_salmon_broadsheet',
    index: 5,
    name: 'Salmon Financial Broadsheet',
    family: 'A_editorial_print',
    bgType: 'paper',
    textZone: 'left',
    fontVoice: 'editorial_serif',
    paletteId: 'salmon_espresso',
    bestTones: ['banking_rbi', 'policy_tax', 'market_history'],
    compositionHint: 'Iconic warm peach-salmon broadsheet grid with razor-thin rules and monumental espresso stat.',
    archetype: 'salmon_broadsheet',
  },
  {
    id: 'a06_wax_indictment',
    index: 6,
    name: 'Wax-Sealed Legal Indictment',
    family: 'A_editorial_print',
    bgType: 'macro',
    textZone: 'center',
    fontVoice: 'editorial_serif',
    paletteId: 'oxblood_brass',
    bestTones: ['scam_investigation', 'corporate_power'],
    compositionHint: 'Parchment indictment frame anchored by a gleaming crimson wax seal and embossed gold headline.',
    archetype: 'wax_indictment',
  },
  {
    id: 'a07_currency_collage',
    index: 7,
    name: 'Torn Currency Collage',
    family: 'A_editorial_print',
    bgType: 'collage',
    textZone: 'bottom',
    fontVoice: 'condensed_heavy',
    paletteId: 'teal_copper',
    bestTones: ['banking_rbi', 'market_history', 'geopolitics_trade'],
    compositionHint: 'Layered macro currency engraving strips framing a crisp white paper-cut numeric anchor.',
    archetype: 'currency_collage',
  },

  // Family B — Cinematic Split & Tension Compositions (7 styles)
  {
    id: 'b08_vertical_split_50',
    index: 8,
    name: 'Vertical Dual-Realm Split (50/50)',
    family: 'B_cinematic_split',
    bgType: 'photo',
    textZone: 'center',
    fontVoice: 'condensed_heavy',
    paletteId: 'cobalt_amber',
    bestTones: ['crash_crisis', 'corporate_power', 'geopolitics_trade'],
    compositionHint: 'Razor 50/50 vertical seam contrasting warm gold prosperity against icy cyan fallout.',
    archetype: 'vertical_split_50',
  },
  {
    id: 'b09_diagonal_fracture',
    index: 9,
    name: 'Diagonal Lightning Fracture',
    family: 'B_cinematic_split',
    bgType: 'photo',
    textZone: 'left',
    fontVoice: 'condensed_heavy',
    paletteId: 'emerald_champagne',
    bestTones: ['crash_crisis', 'scam_investigation'],
    compositionHint: '22-degree glowing diagonal break splitting emerald and molten crimson scenes.',
    archetype: 'diagonal_fracture',
  },
  {
    id: 'b10_ledger_scale',
    index: 10,
    name: 'Before / After Ledger Scale',
    family: 'B_cinematic_split',
    bgType: 'graphic',
    textZone: 'top',
    fontVoice: 'geometric_sans',
    paletteId: 'terracotta_teal',
    bestTones: ['market_history', 'wealth_consumer', 'policy_tax'],
    compositionHint: 'Dual-panel metallic fulcrum comparing two eras with vibrant contrasting color washes.',
    archetype: 'ledger_scale',
  },
  {
    id: 'b11_mirror_horizon',
    index: 11,
    name: 'Mirror Reflection Inversion',
    family: 'B_cinematic_split',
    bgType: 'photo',
    textZone: 'center',
    fontVoice: 'editorial_serif',
    paletteId: 'indigo_cyan',
    bestTones: ['crash_crisis', 'corporate_power'],
    compositionHint: 'Upper sunlit world reflected in an inverted rippled midnight-indigo mirror below.',
    archetype: 'mirror_horizon',
  },
  {
    id: 'b12_keyhole_cutout',
    index: 12,
    name: 'Spotlight Keyhole Cutout',
    family: 'B_cinematic_split',
    bgType: 'graphic',
    textZone: 'left',
    fontVoice: 'condensed_heavy',
    paletteId: 'navy_crimson',
    bestTones: ['scam_investigation', 'banking_rbi'],
    compositionHint: 'Royal navy surface punctured by a vault keyhole revealing a blazing amber interior scene.',
    archetype: 'keyhole_cutout',
  },
  {
    id: 'b13_strip_sandwich',
    index: 13,
    name: 'Panoramic Strip Sandwich',
    family: 'B_cinematic_split',
    bgType: 'collage',
    textZone: 'center',
    fontVoice: 'geometric_sans',
    paletteId: 'ivory_vermilion',
    bestTones: ['market_history', 'geopolitics_trade'],
    compositionHint: 'Three crisp stacked horizontal bands: vivid photo top, bright ivory headline center, copper bottom.',
    archetype: 'strip_sandwich',
  },
  {
    id: 'b14_architectural_l',
    index: 14,
    name: 'L-Shaped Architectural Frame',
    family: 'B_cinematic_split',
    bgType: 'graphic',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'cobalt_amber',
    bestTones: ['corporate_power', 'policy_tax', 'wealth_consumer'],
    compositionHint: 'Solid cobalt architectural L-block framing an unobstructed crisp documentary photograph.',
    archetype: 'architectural_l',
  },

  // Family C — Forensic Evidence & Investigation Boards (7 styles)
  {
    id: 'c15_cork_evidence',
    index: 15,
    name: 'Overhead Cork & Yarn Table',
    family: 'C_forensic_board',
    bgType: 'collage',
    textZone: 'bottom',
    fontVoice: 'stencil_archival',
    paletteId: 'terracotta_teal',
    bestTones: ['scam_investigation'],
    compositionHint: 'Warm flat-lay evidence board with angled photo cards linked by glowing crimson yarn lines.',
    archetype: 'cork_evidence',
  },
  {
    id: 'c16_glass_board',
    index: 16,
    name: 'Glass Detective Board (Back-Lit)',
    family: 'C_forensic_board',
    bgType: 'photo',
    textZone: 'right',
    fontVoice: 'geometric_sans',
    paletteId: 'indigo_cyan',
    bestTones: ['scam_investigation', 'banking_rbi'],
    compositionHint: 'Frosted glass depth plane with luminous cyan circle callouts and sharp background scene.',
    archetype: 'glass_board',
  },
  {
    id: 'c17_blueprint_xray',
    index: 17,
    name: 'X-Ray Blueprint Reveal',
    family: 'C_forensic_board',
    bgType: 'blueprint',
    textZone: 'left',
    fontVoice: 'stencil_archival',
    paletteId: 'blueprint_gold',
    bestTones: ['banking_rbi', 'corporate_power', 'policy_tax'],
    compositionHint: 'Prussian-blue technical blueprint grid with white architectural cross-hairs and gold title.',
    archetype: 'blueprint_xray',
  },
  {
    id: 'c18_loupe_magnifier',
    index: 18,
    name: 'Microscope Loupe Magnifier',
    family: 'C_forensic_board',
    bgType: 'macro',
    textZone: 'left',
    fontVoice: 'condensed_heavy',
    paletteId: 'slate_lime',
    bestTones: ['scam_investigation', 'policy_tax'],
    compositionHint: 'Brushed-steel magnifying ring enlarging the sharp focal clue against a blurred backdrop.',
    archetype: 'loupe_magnifier',
  },
  {
    id: 'c19_thermal_map',
    index: 19,
    name: 'Thermal / Heat-Map Economy',
    family: 'C_forensic_board',
    bgType: 'graphic',
    textZone: 'bottom',
    fontVoice: 'geometric_sans',
    paletteId: 'plum_saffron',
    bestTones: ['crash_crisis', 'geopolitics_trade'],
    compositionHint: 'High-impact infrared thermal gradient turning the scene into a fiery pressure heat-map.',
    archetype: 'thermal_map',
  },
  {
    id: 'c20_pin_map_arc',
    index: 20,
    name: 'Pin-Map Geopolitical Vector',
    family: 'C_forensic_board',
    bgType: 'blueprint',
    textZone: 'top',
    fontVoice: 'geometric_sans',
    paletteId: 'emerald_champagne',
    bestTones: ['geopolitics_trade', 'corporate_power'],
    compositionHint: 'Jade topographic map arc with gleaming golden vector routes connecting global hubs.',
    archetype: 'pin_map_arc',
  },
  {
    id: 'c21_cctv_frame',
    index: 21,
    name: 'CCTV Editorial Corner Frame',
    family: 'C_forensic_board',
    bgType: 'photo',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'teal_copper',
    bestTones: ['scam_investigation', 'crash_crisis'],
    compositionHint: 'Natural-skin-tone hero portrait with sharp editorial framing, vivid accent highlighter ribbon, clean corner brackets, and rising/falling trend accent.',
    archetype: 'cctv_frame',
  },

  // Family D — Swiss Poster & Kinetic Typographic (6 styles)
  {
    id: 'd22_mega_numeral_stack',
    index: 22,
    name: 'Mega-Numeral Depth Stack',
    family: 'D_swiss_poster',
    bgType: 'graphic',
    textZone: 'behind_subject',
    fontVoice: 'condensed_heavy',
    paletteId: 'navy_crimson',
    bestTones: ['crash_crisis', 'scam_investigation', 'wealth_consumer'],
    compositionHint: 'Gigantic extruded numeral dominating 65% canvas height with crisp visual focal depth.',
    archetype: 'mega_numeral_stack',
  },
  {
    id: 'd23_daylight_poster',
    index: 23,
    name: 'Ultra-Bright Daylight Poster',
    family: 'D_swiss_poster',
    bgType: 'studio',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'cream_yellow_ink',
    bestTones: ['policy_tax', 'wealth_consumer', 'corporate_power'],
    compositionHint: 'Bright studio cream sweep with bold brush-highlighted Devanagari/English headline, emerald burst rays, and right-side hero subject framing.',
    archetype: 'daylight_poster',
  },
  {
    id: 'd24_kinetic_ribbon',
    index: 24,
    name: 'Diagonal Kinetic Ribbon',
    family: 'D_swiss_poster',
    bgType: 'photo',
    textZone: 'center',
    fontVoice: 'condensed_heavy',
    paletteId: 'marigold_obsidian',
    bestTones: ['scam_investigation', 'crash_crisis'],
    compositionHint: 'High-contrast duotone backdrop crossed by an angled vibrant marigold editorial tape ribbon.',
    archetype: 'kinetic_ribbon',
  },
  {
    id: 'd25_brutalist_blocks',
    index: 25,
    name: 'Stacked Color-Block Brutalist',
    family: 'D_swiss_poster',
    bgType: 'graphic',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'terracotta_teal',
    bestTones: ['policy_tax', 'corporate_power', 'market_history'],
    compositionHint: 'Three interlocking solid flat color planes with a cropped photo breaking out of the frame.',
    archetype: 'brutalist_blocks',
  },
  {
    id: 'd26_outline_ghost',
    index: 26,
    name: 'Outline Ghost + Solid Punch',
    family: 'D_swiss_poster',
    bgType: 'graphic',
    textZone: 'center',
    fontVoice: 'condensed_heavy',
    paletteId: 'indigo_cyan',
    bestTones: ['corporate_power', 'geopolitics_trade'],
    compositionHint: 'Giant repeating outline ghost typography pattern behind one razor-sharp solid hero hook.',
    archetype: 'outline_ghost',
  },
  {
    id: 'd27_sunburst_circle',
    index: 27,
    name: 'Circular Badge Stamp Hero',
    family: 'D_swiss_poster',
    bgType: 'graphic',
    textZone: 'left',
    fontVoice: 'condensed_heavy',
    paletteId: 'marigold_obsidian',
    bestTones: ['wealth_consumer', 'market_history', 'policy_tax'],
    compositionHint: 'Vibrant marigold radial sunburst with crisp circular hero portal anchoring the right third.',
    archetype: 'sunburst_circle',
  },

  // Family E — Atmospheric Documentary Key-Art (7 styles)
  {
    id: 'e28_golden_monument',
    index: 28,
    name: 'Golden-Hour Rim-Lit Monument',
    family: 'E_atmospheric_keyart',
    bgType: 'photo',
    textZone: 'top',
    fontVoice: 'editorial_serif',
    paletteId: 'cobalt_amber',
    bestTones: ['corporate_power', 'geopolitics_trade', 'banking_rbi'],
    compositionHint: 'Warm molten amber sunset glow meeting cool teal shadows with crisp sky negative space.',
    archetype: 'golden_monument',
  },
  {
    id: 'e29_noir_rain_glow',
    index: 29,
    name: 'Noir Rain Neon Street',
    family: 'E_atmospheric_keyart',
    bgType: 'photo',
    textZone: 'top',
    fontVoice: 'condensed_heavy',
    paletteId: 'plum_saffron',
    bestTones: ['scam_investigation', 'crash_crisis'],
    compositionHint: 'Vibrant emerald/magenta ambient light haze catching specular highlights with crisp ivory title.',
    archetype: 'noir_rain_glow',
  },
  {
    id: 'e30_museum_pedestal',
    index: 30,
    name: 'Museum Pedestal Chiaroscuro',
    family: 'E_atmospheric_keyart',
    bgType: 'photo',
    textZone: 'top',
    fontVoice: 'editorial_serif',
    paletteId: 'emerald_champagne',
    bestTones: ['market_history', 'wealth_consumer', 'banking_rbi'],
    compositionHint: 'Jewel-tone emerald gallery lit by a single crisp warm shaft spotlighting the focal subject.',
    archetype: 'museum_pedestal',
  },
  {
    id: 'e31_fog_boardroom',
    index: 31,
    name: 'Volumetric Fog Boardroom',
    family: 'E_atmospheric_keyart',
    bgType: 'photo',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'slate_lime',
    bestTones: ['corporate_power', 'policy_tax'],
    compositionHint: 'Steel-blue atmospheric mist cut by sharp diagonal sunbeams across a clean boardroom frame.',
    archetype: 'fog_boardroom',
  },
  {
    id: 'e32_double_exposure',
    index: 32,
    name: 'Double-Exposure Portrait Skyline',
    family: 'E_atmospheric_keyart',
    bgType: 'collage',
    textZone: 'right',
    fontVoice: 'editorial_serif',
    paletteId: 'ivory_vermilion',
    bestTones: ['corporate_power', 'market_history'],
    compositionHint: 'Architectural skyline double-exposure blended inside a clean silhouette on luminous cream.',
    archetype: 'double_exposure',
  },
  {
    id: 'e33_wormseye_titan',
    index: 33,
    name: 'Low-Angle Titan Scale',
    family: 'E_atmospheric_keyart',
    bgType: 'photo',
    textZone: 'top',
    fontVoice: 'condensed_heavy',
    paletteId: 'blueprint_gold',
    bestTones: ['corporate_power', 'banking_rbi', 'geopolitics_trade'],
    compositionHint: 'Dramatic upward architectural perspective converging toward bright azure-gold sky apex.',
    archetype: 'wormseye_titan',
  },
  {
    id: 'e34_candle_vault',
    index: 34,
    name: 'Warm Copper Vault Drama',
    family: 'E_atmospheric_keyart',
    bgType: 'photo',
    textZone: 'bottom',
    fontVoice: 'editorial_serif',
    paletteId: 'oxblood_brass',
    bestTones: ['banking_rbi', 'market_history', 'scam_investigation'],
    compositionHint: 'Rich burnished-copper treasury lighting with floating warm dust motes and gleaming gold type.',
    archetype: 'candle_vault',
  },

  // Family F — Symbolic Macro Objects & Metaphors (6 styles)
  {
    id: 'f35_gold_vs_ash',
    index: 35,
    name: 'Macro Gold Bar vs Paper Ash',
    family: 'F_symbolic_macro',
    bgType: 'macro',
    textZone: 'top',
    fontVoice: 'condensed_heavy',
    paletteId: 'teal_copper',
    bestTones: ['crash_crisis', 'banking_rbi', 'wealth_consumer'],
    compositionHint: 'Warm bullion sheen balanced against slate-teal contrast lighting with bold short hook.',
    archetype: 'gold_vs_ash',
  },
  {
    id: 'f36_domino_collapse',
    index: 36,
    name: 'Domino Chain Collapse',
    family: 'F_symbolic_macro',
    bgType: 'graphic',
    textZone: 'left',
    fontVoice: 'condensed_heavy',
    paletteId: 'plum_saffron',
    bestTones: ['crash_crisis', 'geopolitics_trade'],
    compositionHint: 'Stepped diagonal domino geometry leading to one blazing crimson trigger element.',
    archetype: 'domino_collapse',
  },
  {
    id: 'f37_chess_endgame',
    index: 37,
    name: 'Chessboard Endgame Macro',
    family: 'F_symbolic_macro',
    bgType: 'macro',
    textZone: 'right',
    fontVoice: 'editorial_serif',
    paletteId: 'emerald_champagne',
    bestTones: ['corporate_power', 'geopolitics_trade', 'policy_tax'],
    compositionHint: 'Sunlit marble strategic grid framing the hero object with brass rim lighting.',
    archetype: 'chess_endgame',
  },
  {
    id: 'f38_hourglass_gold',
    index: 38,
    name: 'Glass Hourglass Sand Leak',
    family: 'F_symbolic_macro',
    bgType: 'studio',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'indigo_cyan',
    bestTones: ['crash_crisis', 'policy_tax', 'market_history'],
    compositionHint: 'Clean luminous teal-indigo studio backdrop bisected by a vertical gold hourglass motif.',
    archetype: 'hourglass_gold',
  },
  {
    id: 'f39_vault_wheel',
    index: 39,
    name: 'Broken Vault Door Cross-Section',
    family: 'F_symbolic_macro',
    bgType: 'graphic',
    textZone: 'left',
    fontVoice: 'stencil_archival',
    paletteId: 'oxblood_brass',
    bestTones: ['banking_rbi', 'scam_investigation'],
    compositionHint: 'Concentric brushed-steel bank vault wheel radiating blazing warm amber light shafts.',
    archetype: 'vault_wheel',
  },
  {
    id: 'f40_shattered_glass',
    index: 40,
    name: 'Shattered Ticker Glass',
    family: 'F_symbolic_macro',
    bgType: 'graphic',
    textZone: 'center',
    fontVoice: 'condensed_heavy',
    paletteId: 'navy_crimson',
    bestTones: ['crash_crisis', 'scam_investigation'],
    compositionHint: 'Sharp geometric sapphire glass fracture lines radiating outward with refracted rim flares.',
    archetype: 'shattered_glass',
  },

  // Family G — Historical Timeline & Archival Collage (6 styles)
  {
    id: 'g41_era_slices',
    index: 41,
    name: 'Multi-Era Strip Progression',
    family: 'G_archival_timeline',
    bgType: 'collage',
    textZone: 'top',
    fontVoice: 'geometric_sans',
    paletteId: 'teal_copper',
    bestTones: ['market_history', 'geopolitics_trade'],
    compositionHint: 'Four angled vertical decade-graded slices (sepia → warm → cyan → emerald) with timeline node.',
    archetype: 'era_slices',
  },
  {
    id: 'g42_polaroid_scatter',
    index: 42,
    name: 'Vintage Polaroid Scatter',
    family: 'G_archival_timeline',
    bgType: 'collage',
    textZone: 'left',
    fontVoice: 'editorial_serif',
    paletteId: 'salmon_espresso',
    bestTones: ['market_history', 'scam_investigation'],
    compositionHint: 'Tactile glossy angled polaroid frames with soft realistic shadows over warm linen canvas.',
    archetype: 'polaroid_scatter',
  },
  {
    id: 'g43_lithograph_neon',
    index: 43,
    name: 'Engraved Lithograph + Neon Pop',
    family: 'G_archival_timeline',
    bgType: 'collage',
    textZone: 'right',
    fontVoice: 'editorial_serif',
    paletteId: 'oxblood_brass',
    bestTones: ['market_history', 'banking_rbi'],
    compositionHint: 'Cross-hatched deep burgundy engraving juxtaposed with a glowing electric-gold accent badge.',
    archetype: 'lithograph_neon',
  },
  {
    id: 'g44_film_gate_35mm',
    index: 44,
    name: 'Film-Gate 35mm Sprocket Frame',
    family: 'G_archival_timeline',
    bgType: 'photo',
    textZone: 'top',
    fontVoice: 'stencil_archival',
    paletteId: 'marigold_obsidian',
    bestTones: ['market_history', 'scam_investigation'],
    compositionHint: 'Warm Kodachrome still inside authentic dark-olive 35mm sprocket borders with marigold hook.',
    archetype: 'film_gate_35mm',
  },
  {
    id: 'g45_cut_paper_diorama',
    index: 45,
    name: 'Cut-Paper Relief Diorama',
    family: 'G_archival_timeline',
    bgType: 'paper',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'terracotta_teal',
    bestTones: ['policy_tax', 'wealth_consumer', 'geopolitics_trade'],
    compositionHint: 'Layered editorial cardstock contours casting soft depth shadows in terracotta, teal & cream.',
    archetype: 'cut_paper_diorama',
  },
  {
    id: 'g46_passport_folio',
    index: 46,
    name: 'Archival Stamp Folio',
    family: 'G_archival_timeline',
    bgType: 'paper',
    textZone: 'top',
    fontVoice: 'stencil_archival',
    paletteId: 'ivory_vermilion',
    bestTones: ['geopolitics_trade', 'policy_tax', 'banking_rbi'],
    compositionHint: 'Open archival certificate/bond folio textured with turquoise and crimson official stamp rings.',
    archetype: 'passport_folio',
  },

  // Family H — Ultra-Clean High-Contrast Spotlight & Data Shock (6 styles)
  {
    id: 'h47_glass_data_card',
    index: 47,
    name: 'Floating Glass Data Card',
    family: 'H_spotlight_data',
    bgType: 'graphic',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'cobalt_amber',
    bestTones: ['wealth_consumer', 'policy_tax', 'banking_rbi'],
    compositionHint: 'Vibrant cobalt-to-teal gradient mesh paired with a frosted tilted card showing one crisp visual cue.',
    archetype: 'glass_data_card',
  },
  {
    id: 'h48_trend_curve_glow',
    index: 48,
    name: 'Minimalist Giant Trend Curve',
    family: 'H_spotlight_data',
    bgType: 'graphic',
    textZone: 'top',
    fontVoice: 'geometric_sans',
    paletteId: 'emerald_champagne',
    bestTones: ['crash_crisis', 'wealth_consumer', 'banking_rbi'],
    compositionHint: 'Clean deep-emerald stage sliced by one thick glowing metallic curve and radiant apex orb.',
    archetype: 'trend_curve_glow',
  },
  {
    id: 'h49_isometric_island',
    index: 49,
    name: 'Isometric Floating Stage Block',
    family: 'H_spotlight_data',
    bgType: 'studio',
    textZone: 'left',
    fontVoice: 'geometric_sans',
    paletteId: 'blueprint_gold',
    bestTones: ['corporate_power', 'geopolitics_trade', 'wealth_consumer'],
    compositionHint: 'Floating isometric architectural platform on a vibrant seamless studio gradient with crisp shadow.',
    archetype: 'isometric_island',
  },
  {
    id: 'h50_highkey_cutout',
    index: 50,
    name: 'High-Key Studio Subject Cutout',
    family: 'H_spotlight_data',
    bgType: 'studio',
    textZone: 'behind_subject',
    fontVoice: 'condensed_heavy',
    paletteId: 'slate_lime',
    bestTones: ['corporate_power', 'wealth_consumer', 'policy_tax'],
    compositionHint: 'Vibrant electric studio cyclorama with crisp rim-lit subject framing bold behind-shoulder type.',
    archetype: 'highkey_cutout',
  },
  {
    id: 'h51_photo_interleave',
    index: 51,
    name: 'Split Typography / Photo Interleave',
    family: 'H_spotlight_data',
    bgType: 'collage',
    textZone: 'center',
    fontVoice: 'condensed_heavy',
    paletteId: 'daylight_signal',
    bestTones: ['corporate_power', 'market_history', 'crash_crisis'],
    compositionHint: 'Monumental full-width typography interleaved with vibrant cropped documentary bands on warm stone.',
    archetype: 'photo_interleave',
  },
  {
    id: 'h52_spotlight_silhouette',
    index: 52,
    name: 'Spotlight Solo Silhouette Wash',
    family: 'H_spotlight_data',
    bgType: 'studio',
    textZone: 'left',
    fontVoice: 'condensed_heavy',
    paletteId: 'navy_crimson',
    bestTones: ['scam_investigation', 'crash_crisis', 'corporate_power'],
    compositionHint: 'Rich jewel-tone color wash with backlit golden-ratio rim silhouette and bold ivory 2-word hook.',
    archetype: 'spotlight_silhouette',
  },
];

export const THUMBNAIL_STYLE_MAP: Record<string, ThumbnailStyleSpec> = Object.fromEntries(
  THUMBNAIL_STYLES_52.map((s) => [s.id, s])
);

export const THUMBNAIL_HISTORY_RULES = {
  historyWindow: 15,
  styleCooldown: 15, // Hard reject same style_id in last 15
  familyCooldown: 3, // Hard reject same layout_family in last 3
  textZoneCooldown: 2, // Hard reject same text_zone in last 2
  paletteCooldown: 4, // Hard reject same palette_id in last 4
  minHashHammingDist: 15, // Reject if dHash or pHash distance <= 14/64
  maxPaletteCosine: 0.78, // Reject if color histogram cosine > 0.78
  maxEdgeGridCosine: 0.65, // Reject if 4x4 Sobel layout edge signature cosine > 0.65
  minWcagContrast: 7.0, // Minimum headline luminance contrast ratio
  maxHeadlineWords: 4,
};

export function inferThumbnailTopicTone(input: {
  epic?: string;
  pillar?: string;
  title?: string;
  hookMood?: string;
}): ThumbnailTopicTone {
  const hay = `${input.epic || ''} ${input.pillar || ''} ${input.title || ''} ${input.hookMood || ''}`.toLowerCase();
  if (/(scam|fraud|ghotala|घोटाला|धोखा|expose|audit|whistle|ponzi|harshad|ketan|satyam|nirav|mallya)/.test(hay)) {
    return 'scam_investigation';
  }
  if (/(crash|crisis|collapse|panic|bank run|recession|default|bubble|meltdown|गिरावट|संकट|बर्बाद|दिवालिया)/.test(hay)) {
    return 'crash_crisis';
  }
  if (/(rbi|fed|central bank|rupee|dollar|currency|inflation|interest|banking|बैंक|रुपया|महंगाई|कर्ज)/.test(hay)) {
    return 'banking_rbi';
  }
  if (/(tax|budget|policy|law|sebi|gst|regulation|subsidy|टैक्स|बजट|नीति|कानून|सरकार)/.test(hay)) {
    return 'policy_tax';
  }
  if (/(trade|tariff|china|usa|oil|war|geopolit|sanction|export|import|तेल|युद्ध|चीन|अमेरिका)/.test(hay)) {
    return 'geopolitics_trade';
  }
  if (/(19\d\d|18\d\d|history|archive|origin|legacy|इतिहास|पुरानी|ज़माना|साल पहले)/.test(hay)) {
    return 'market_history';
  }
  if (/(middle class|salary|gold|house|emi|consumer|wealth|rich|मध्यम वर्ग|सोना|वेतन|अमीर)/.test(hay)) {
    return 'wealth_consumer';
  }
  return 'corporate_power';
}
