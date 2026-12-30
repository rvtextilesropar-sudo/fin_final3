import fs from 'fs';
import sharp from 'sharp';
import type { AppDb } from '../db/app_db';
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_MAX_BYTES,
  THUMBNAIL_PALETTES,
  THUMBNAIL_SAFE_MARGIN_X,
  THUMBNAIL_STYLE_MAP,
  THUMBNAIL_WIDTH,
  inferThumbnailTopicTone,
  type ThumbnailFontVoice,
  type ThumbnailPalette,
  type ThumbnailStyleSpec,
} from '../../shared/thumbnailStyles52';
import {
  assessThumbnailReadability,
  checkThumbnailHeadlineSpellSanity,
  computeThumbnailFingerprint,
  detectBakedTextFullFrame,
  evaluateThumbnailAgainstHistory,
  getDisabledThumbnailStyleIds,
  getRecentThumbnailHistory,
  rankDiverseThumbnailStyles,
  recordThumbnailHistory,
  resizeSanitizedThumbnailSource,
  type ThumbnailFingerprint,
  type ThumbnailSimilarityCheckResult,
} from './thumbnail_similarity';
import { renderUniqueArchetype52 } from './thumbnail_archetypes_52';
import { isFlagshipStyle } from './thumbnail_art_direction';
import { renderFlagshipThumbnailHybrid } from './thumbnail_flagship_renderer';

const W = THUMBNAIL_WIDTH; // 1280
const H = THUMBNAIL_HEIGHT; // 720

const TRAILING_STOPWORDS = new Set([
  'का', 'की', 'के', 'में', 'से', 'को', 'ने', 'पर', 'तो', 'और', 'या', 'है', 'था', 'थे', 'थी', 'हैं', 'जो', 'एक',
  'the', 'of', 'a', 'an', 'to', 'in', 'for', 'on', 'at', 'by', 'and', 'or', 'is', 'was', 'with',
]);

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function fontStackForVoice(voice: ThumbnailFontVoice, hasDevanagari: boolean): string {
  if (hasDevanagari) {
    if (voice === 'editorial_serif') return 'Noto Serif Devanagari, Noto Serif Display, Noto Serif, serif';
    if (voice === 'stencil_archival') return 'Noto Sans Devanagari, JetBrains Mono, Liberation Mono, monospace';
    return 'Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif';
  }
  if (voice === 'editorial_serif') return 'Noto Serif Display, Noto Serif, Liberation Serif, serif';
  if (voice === 'stencil_archival') return 'JetBrains Mono, Liberation Mono, DejaVu Sans Mono, monospace';
  if (voice === 'condensed_heavy') return 'Liberation Sans Narrow, Noto Sans Display, Noto Sans, sans-serif';
  return 'Noto Sans Display, Noto Sans, Liberation Sans, sans-serif';
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
}

function estimateGlyphUnits(text: string): number {
  let units = 0;
  for (const ch of text) {
    if (/[\u093E-\u094D\u0901-\u0903\u093C\u0962\u0963]/.test(ch)) {
      units += 0.18;
    } else if (/[\u0900-\u097F]/.test(ch)) {
      units += 0.92;
    } else if (ch === ' ') {
      units += 0.42;
    } else if (/[,.'!|]/.test(ch)) {
      units += 0.36;
    } else if (/[MW@₹]/.test(ch)) {
      units += 1.0;
    } else {
      units += 0.68;
    }
  }
  return Math.max(1, units);
}

/**
 * Distills any verbose video hook/title into a punchy, grammatically complete thumbnail headline.
 * Preserves numeric commas (`₹4,000`, `1,250%`) and avoids ending on orphan prepositions like `का`, `के`, `में`.
 */
export function extractShortThumbnailHook(raw: string, maxWords = 5): string {
  const cleaned = String(raw || '')
    // Preserve commas inside digits (₹4,000 -> keep intact), remove other punctuation
    .replace(/(\d),(?=\d)/g, '$1\uE000')
    .replace(/[|•—–:?!।.,()[\]"'“”‘’]/g, ' ')
    .replace(/\uE000/g, ',')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length <= maxWords) return cleaned;

  const limit = Math.max(3, maxWords);
  let slice = words.slice(0, limit);

  // If the cut lands on a trailing preposition/connector (e.g. "₹4,000 करोड़ का"), extend cleanly to finish the phrase
  let cursor = limit;
  while (
    slice.length > 0 &&
    TRAILING_STOPWORDS.has(slice[slice.length - 1].toLowerCase()) &&
    cursor < words.length &&
    slice.length < 6
  ) {
    slice.push(words[cursor]);
    cursor++;
  }
  // If still ending on a dangling stopword, trim it cleanly
  while (slice.length > 2 && TRAILING_STOPWORDS.has(slice[slice.length - 1].toLowerCase())) {
    slice.pop();
  }

  // If there's a big currency/year token further in and current slice missed it, grab a tight window around it
  const hasNum = slice.some((w) => /[₹$€£%\d\u0966-\u096F]/.test(w));
  if (!hasNum) {
    const numIdx = words.findIndex((w) => /[₹$€£%\d\u0966-\u096F]/.test(w));
    if (numIdx >= 0) {
      const start = Math.max(0, Math.min(words.length - limit, numIdx));
      slice = words.slice(start, Math.min(words.length, start + limit));
      while (slice.length > 2 && TRAILING_STOPWORDS.has(slice[slice.length - 1].toLowerCase())) {
        slice.pop();
      }
    }
  }

  return slice.join(' ');
}

function extractHeroNumberToken(text: string): string | null {
  const m = String(text || '').match(/(₹[\d,.\u0966-\u096F]+|\$[\d,.]+|\d[\d,.]*%|\b(?:18|19|20)\d{2}\b|\d[\d,.]+\s*(?:Cr|K|M|B)?)/iu);
  return m ? m[1].trim() : null;
}

/**
 * Balanced 2-line splitter that avoids leaving tiny orphan tokens (`का`, `की`, `के`) alone on line 2.
 */
function wrapIntoBalancedLines(text: string, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 2) return [words.join(' ')];
  if (maxLines <= 1) return [text];

  let bestSplit = Math.ceil(words.length / 2);
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(' ');
    const l2 = words.slice(i).join(' ');
    const u1 = estimateGlyphUnits(l1);
    const u2 = estimateGlyphUnits(l2);
    let penalty = Math.abs(u1 - u2);
    // Avoid splitting right after a currency symbol/number and before its unit ("₹4,000" | "करोड़")
    const prev = words[i - 1];
    const curr = words[i];
    if (/[₹$€£\d]/.test(prev) && /^(करोड़|लाख|अरब|खरब|crore|lakh|billion|million)$/i.test(curr)) {
      penalty += 8;
    }
    // Avoid tiny orphan single short word on line 2
    if (words.length - i === 1 && u2 < 3.5) penalty += 10;
    // Slight preference to put connector word ("का/की/के") at end of line 1 rather than dangling start? Actually better start line 2 if attached to noun!
    if (TRAILING_STOPWORDS.has(prev.toLowerCase()) && words.length - i === 1) {
      penalty += 1.5;
    }
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestSplit = i;
    }
  }

  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')].filter(Boolean);
}

/** Generates an organic hand-brushed paint-stroke polygon path inspired by viral editorial YouTube covers. */
function buildBrushPolygonPath(x: number, y: number, w: number, h: number, seed = 7, jagged = 11): string {
  const rng = (n: number) => {
    const s = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const topSteps = 9;
  const botSteps = 9;
  const pts: string[] = [];
  // Left ragged edge top-to-bottom entry
  pts.push(`${(x - rng(1) * jagged).toFixed(1)},${(y + 4).toFixed(1)}`);
  for (let i = 1; i < topSteps; i++) {
    const px = x + (w * i) / topSteps;
    const py = y + (rng(i + 2) - 0.5) * jagged * 0.7;
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  // Right ragged bristle edge
  pts.push(`${(x + w + rng(20) * jagged * 1.4).toFixed(1)},${(y + h * 0.08).toFixed(1)}`);
  pts.push(`${(x + w + (rng(21) - 0.3) * jagged * 1.2).toFixed(1)},${(y + h * 0.32).toFixed(1)}`);
  pts.push(`${(x + w + rng(22) * jagged * 1.8).toFixed(1)},${(y + h * 0.55).toFixed(1)}`);
  pts.push(`${(x + w + (rng(23) - 0.4) * jagged * 1.1).toFixed(1)},${(y + h * 0.80).toFixed(1)}`);
  pts.push(`${(x + w + rng(24) * jagged * 1.3).toFixed(1)},${(y + h - 4).toFixed(1)}`);
  for (let i = botSteps - 1; i >= 1; i--) {
    const px = x + (w * i) / botSteps;
    const py = y + h + (rng(i + 40) - 0.5) * jagged * 0.75;
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  // Left ragged bristle exit
  pts.push(`${(x - rng(51) * jagged * 1.6).toFixed(1)},${(y + h * 0.78).toFixed(1)}`);
  pts.push(`${(x - rng(52) * jagged * 0.9).toFixed(1)},${(y + h * 0.52).toFixed(1)}`);
  pts.push(`${(x - rng(53) * jagged * 1.5).toFixed(1)},${(y + h * 0.28).toFixed(1)}`);
  return `M ${pts.join(' L ')} Z`;
}

/** Energetic hand-drawn burst tick marks (`\\\ ///`) framing key headline punch words. */
function buildBurstRaysSvg(cx: number, cy: number, side: 'left' | 'right' | 'both', color: string, size = 34): string {
  const rays = (dir: -1 | 1) => `
    <line x1="${cx}" y1="${cy - size * 0.45}" x2="${cx + dir * size * 0.9}" y2="${cy - size * 0.85}" stroke="${color}" stroke-width="7" stroke-linecap="round" />
    <line x1="${cx + dir * 2}" y1="${cy}" x2="${cx + dir * size * 1.05}" y2="${cy - size * 0.08}" stroke="${color}" stroke-width="7" stroke-linecap="round" />
    <line x1="${cx}" y1="${cy + size * 0.45}" x2="${cx + dir * size * 0.88}" y2="${cy + size * 0.72}" stroke="${color}" stroke-width="7" stroke-linecap="round" />
  `;
  if (side === 'left') return rays(-1);
  if (side === 'right') return rays(1);
  return rays(-1) + rays(1);
}

/** Dynamic upward or downward financial trend arrow vector. */
function buildTrendArrowSvg(x: number, y: number, w: number, h: number, color: string, up = true): string {
  const pts = up
    ? [
        [x, y + h],
        [x + w * 0.34, y + h * 0.58],
        [x + w * 0.56, y + h * 0.74],
        [x + w * 0.96, y + h * 0.14],
      ]
    : [
        [x, y + h * 0.18],
        [x + w * 0.34, y + h * 0.56],
        [x + w * 0.58, y + h * 0.38],
        [x + w * 0.96, y + h * 0.90],
      ];
  const poly = pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
  const end = pts[pts.length - 1];
  const arrowHead = up
    ? `${end[0]},${end[1]} ${end[0] - 28},${end[1] + 2} ${end[0] - 6},${end[1] + 26}`
    : `${end[0]},${end[1]} ${end[0] - 28},${end[1] - 4} ${end[0] - 6},${end[1] - 26}`;
  return `
    <g filter="url(#softDrop)">
      <polyline points="${poly}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" />
      <polygon points="${arrowHead}" fill="${color}" />
    </g>
  `;
}

/** Clean circular minimalist vector topic badges (zero emoji font boxes) matching editorial explainer aesthetics. */
function buildExplainerIconStrip(x: number, y: number, ringColor: string, bgFill: string, inkColor: string): string {
  const icons: Array<{ label: string; glyph: string }> = [
    {
      label: 'MARKET',
      glyph: `<polyline points="-14,10 -5,1 2,7 14,-8" fill="none" stroke="${inkColor}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" /><polyline points="7,-8 14,-8 14,-1" fill="none" stroke="${inkColor}" stroke-width="3" stroke-linecap="round" />`,
    },
    {
      label: 'MONEY',
      glyph: `<circle cx="0" cy="0" r="13" fill="none" stroke="${inkColor}" stroke-width="2.6" /><text x="0" y="6" text-anchor="middle" font-family="Noto Sans Devanagari, Noto Sans, sans-serif" font-size="18" font-weight="900" fill="${inkColor}">₹</text>`,
    },
    {
      label: 'FILES',
      glyph: `<rect x="-10" y="-12" width="20" height="24" rx="2" fill="none" stroke="${inkColor}" stroke-width="2.6" /><line x1="-6" y1="-4" x2="6" y2="-4" stroke="${inkColor}" stroke-width="2.4" /><line x1="-6" y1="3" x2="6" y2="3" stroke="${inkColor}" stroke-width="2.4" />`,
    },
    {
      label: 'PROOF',
      glyph: `<path d="M0,-13 L11,-8 V2 C11,8 6,12 0,15 C-6,12 -11,8 -11,2 V-8 Z" fill="none" stroke="${inkColor}" stroke-width="2.6" /><polyline points="-5,1 -1,5 6,-3" fill="none" stroke="${inkColor}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`,
    },
  ];
  return icons
    .map((ic, i) => {
      const cx = x + i * 102 + 34;
      const cy = y + 34;
      return `
        <g transform="translate(${cx},${cy})" filter="url(#softDrop)">
          <circle cx="0" cy="0" r="32" fill="${bgFill}" stroke="${ringColor}" stroke-width="3.5" />
          ${ic.glyph}
        </g>
        <text x="${cx}" y="${cy + 54}" text-anchor="middle" font-family="Noto Sans Display, sans-serif" font-size="13" font-weight="800" letter-spacing="0.5" fill="${inkColor}">${ic.label}</text>
      `;
    })
    .join('');
}

interface TextBlockBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function buildSculptedHeadlineSvg(params: {
  lines: string[];
  x: number;
  y: number;
  fontSize: number;
  anchor: 'start' | 'middle' | 'end';
  fontFamily: string;
  primaryColor: string;
  accentColor: string;
  strokeColor: string;
  highlightToken?: string | null;
  extrudeDepth?: number;
  strokeWidthOverride?: number;
  skewX?: number;
  lineHeightRatio?: number;
}): { svg: string; box: TextBlockBox } {
  const {
    lines,
    x,
    y,
    fontSize,
    anchor,
    fontFamily,
    primaryColor,
    accentColor,
    strokeColor,
    highlightToken,
    extrudeDepth = 5,
    strokeWidthOverride,
    skewX = 0,
    lineHeightRatio = 1.18,
  } = params;
  const lineHeight = Math.round(fontSize * lineHeightRatio);
  const strokeW = strokeWidthOverride ?? Math.max(4, Math.round(fontSize * 0.065));
  const hlClean = (highlightToken || '').replace(/[^\p{L}\p{M}\p{N}₹$%]/gu, '').toLowerCase();

  const renderLineText = (line: string, lineY: number, isShadow?: boolean) => {
    const words = line.split(/\s+/).filter(Boolean);
    const tspans = words
      .map((w, idx) => {
        const wClean = w.replace(/[^\p{L}\p{M}\p{N}₹$%]/gu, '').toLowerCase();
        const isAccent =
          !isShadow &&
          ((hlClean && wClean.includes(hlClean)) ||
            /[₹$€£%\d\u0966-\u096F]/.test(w) ||
            (words.length > 1 && idx === words.length - 1 && !hlClean));
        const fill = isAccent ? accentColor : primaryColor;
        return `<tspan fill="${fill}">${escapeXml(w)}${idx < words.length - 1 ? ' ' : ''}</tspan>`;
      })
      .join('');

    if (isShadow) {
      return `<text x="${x + extrudeDepth}" y="${lineY + extrudeDepth}" text-anchor="${anchor}"
        font-family="${fontFamily}" font-size="${fontSize}" font-weight="900" xml:space="preserve"
        fill="${strokeColor}" opacity="0.58">${escapeXml(line)}</text>`;
    }
    return `<text x="${x}" y="${lineY}" text-anchor="${anchor}"
      font-family="${fontFamily}" font-size="${fontSize}" font-weight="900" xml:space="preserve"
      ${strokeW > 0 ? `stroke="${strokeColor}" stroke-width="${strokeW}" stroke-linejoin="round" paint-order="stroke fill"` : ''}
      filter="url(#hlDrop)">${tspans}</text>`;
  };

  const parts: string[] = [];
  if (skewX !== 0) parts.push(`<g transform="skewX(${skewX})">`);
  lines.forEach((ln, idx) => {
    const ly = y + idx * lineHeight;
    if (extrudeDepth > 0) parts.push(renderLineText(ln, ly, true));
    parts.push(renderLineText(ln, ly));
  });
  if (skewX !== 0) parts.push('</g>');

  const maxUnits = Math.max(...lines.map((l) => estimateGlyphUnits(l)));
  const estWidth = Math.min(W - THUMBNAIL_SAFE_MARGIN_X * 2, Math.round(maxUnits * fontSize * 0.68));
  const bx = anchor === 'middle' ? x - estWidth / 2 : anchor === 'end' ? x - estWidth : x;
  const by = Math.max(0, y - fontSize * 0.92);
  const bh = Math.round(lines.length * lineHeight);

  return {
    svg: parts.join('\n'),
    box: {
      x: Math.max(0, Math.round(bx)),
      y: Math.max(0, Math.round(by)),
      w: Math.min(W, Math.round(estWidth)),
      h: Math.min(H, Math.round(bh)),
    },
  };
}

/** Auto-scales headline font size so Devanagari or English words fit comfortably inside maxWidth without clipping. */
function fitFontSize(lines: string[], maxWidthPx: number, idealSize: number, minSize = 54): number {
  const maxUnits = Math.max(...lines.map((l) => estimateGlyphUnits(l)), 4);
  const computed = Math.floor(maxWidthPx / (maxUnits * 0.66));
  return Math.max(minSize, Math.min(idealSize, computed));
}

/**
 * Prepares a vibrant, sharp, natural-skin-tone 1280x720 processed photo buffer styled per archetype.
 * Positions the subject to keep faces intact (never slicing heads off).
 */
async function prepareStyledPhoto(
  assetPath: string,
  style: ThumbnailStyleSpec,
  _palette: ThumbnailPalette,
  targetW = W,
  targetH = H,
  position: 'center' | 'right' | 'left' | 'top' | 'north' = 'right',
  isAiScene = false
): Promise<Buffer> {
  // Flip right-weighted AI artwork horizontally when a 52-style template expects the hero subject on the left
  const shouldFlipLeft = Boolean(isAiScene && position === 'left');
  const fitPos = shouldFlipLeft ? 'right' : position === 'top' ? 'north' : position;
  let { pipeline: pipe } = await resizeSanitizedThumbnailSource(assetPath, targetW, targetH, fitPos);
  if (shouldFlipLeft) {
    pipe = pipe.flop();
  }

  switch (style.archetype) {
    case 'salmon_broadsheet':
      pipe = pipe.modulate({ saturation: 0.92, brightness: 1.04 }).linear(1.12, -6).sharpen({ sigma: 0.9 });
      break;
    case 'blueprint_xray':
    case 'pin_map_arc':
      pipe = pipe.modulate({ saturation: 0.85, brightness: 1.0 }).linear(1.15, -8).sharpen({ sigma: 1.0 });
      break;
    case 'thermal_map':
      pipe = pipe.modulate({ saturation: 1.42, brightness: 1.05 }).linear(1.16, -6).sharpen({ sigma: 0.9 });
      break;
    case 'cctv_frame':
      // Keep natural vibrant skin tones & cinematic clarity (removed sickly flat teal wash!)
      pipe = pipe.modulate({ saturation: 1.18, brightness: 1.06 }).linear(1.12, -4).sharpen({ sigma: 1.1 });
      break;
    case 'daylight_poster':
    case 'redacted_memo':
    case 'masthead_cover':
    case 'highkey_cutout':
    case 'paper_tear':
      pipe = pipe.modulate({ saturation: 1.22, brightness: 1.09 }).linear(1.08, -2).sharpen({ sigma: 1.05 });
      break;
    case 'golden_monument':
    case 'candle_vault':
    case 'polaroid_scatter':
      pipe = pipe.modulate({ saturation: 1.28, brightness: 1.04 }).linear(1.12, -5).sharpen({ sigma: 0.95 });
      break;
    case 'loupe_magnifier':
      pipe = pipe.modulate({ saturation: 1.2, brightness: 0.96 }).linear(1.12, -6).sharpen({ sigma: 1.0 });
      break;
    default:
      pipe = pipe.modulate({ saturation: 1.24, brightness: 1.04 }).linear(1.12, -6).sharpen({ sigma: 0.95 });
      break;
  }

  return pipe.png().toBuffer();
}

/**
 * Shared viral Brush-Stroke Daylight Editorial composer (directly inspired by top Indian financial creator covers):
 * Warm cream left sweep fading smoothly into the intact right-side hero subject + bold yellow highlighter brush
 * + jagged jet-black ink slab + vibrant burst rays + clean circular vector explainer badges + subtle trend arrow.
 */
function buildBrushEditorialOverlay(params: {
  defs: string;
  lines: string[];
  fontFamily: string;
  heroNumber: string | null;
  shortYear: string;
  bgCream: string;
  brushColor: string;
  slabColor: string;
  accentRayColor: string;
  highlightOnDark: string;
  line1TextColor?: string;
  showIcons?: boolean;
  seed?: number;
  tiltDeg?: number;
}): { svg: string; textBox: TextBlockBox } {
  const {
    defs,
    lines,
    fontFamily,
    heroNumber,
    shortYear,
    bgCream,
    brushColor,
    slabColor,
    accentRayColor,
    highlightOnDark,
    line1TextColor = '#0B0B0D',
    showIcons = true,
    seed = 11,
    tiltDeg = -1.6,
  } = params;

  const line1 = lines[0] || '';
  const line2 = lines[1] || '';
  const colW = 580;
  const f1 = fitFontSize([line1], colW - 60, line2 ? 80 : 94, 52);
  const f2 = line2 ? fitFontSize([line2], colW - 72, 72, 48) : 0;

  const b1W = Math.min(620, Math.max(360, Math.round(estimateGlyphUnits(line1) * f1 * 0.78 + 92)));
  const b1H = Math.round(f1 * 1.38);
  const b1X = 68;
  const b1Y = line2 ? 128 : 240;
  const brush1 = buildBrushPolygonPath(b1X, b1Y, b1W, b1H, seed, 14);

  const b2W = line2 ? Math.min(630, Math.max(380, Math.round(estimateGlyphUnits(line2) * f2 * 0.78 + 104))) : 0;
  const b2H = line2 ? Math.round(f2 * 1.38) : 0;
  const b2X = 72;
  const b2Y = b1Y + b1H + 28;
  const brush2 = line2 ? buildBrushPolygonPath(b2X, b2Y, b2W, b2H, seed + 17, 13) : '';

  const hlClean = (heroNumber || '').replace(/[^\p{L}\p{M}\p{N}₹$%]/gu, '').toLowerCase();
  const renderLine2Spans = (ln: string) =>
    ln
      .split(/\s+/)
      .filter(Boolean)
      .map((w, i, arr) => {
        const wClean = w.replace(/[^\p{L}\p{M}\p{N}₹$%]/gu, '').toLowerCase();
        const isPop =
          (hlClean && wClean.includes(hlClean)) ||
          /[₹$€£%\d\u0966-\u096F]/.test(w) ||
          (i === 0 && !hlClean);
        const slabIsBright = /^#F|^#E/i.test(slabColor);
        const defaultText = slabIsBright ? '#0B0B0D' : '#FFFFFF';
        const popColor = slabIsBright ? accentRayColor : highlightOnDark;
        return `<tspan fill="${isPop ? popColor : defaultText}">${escapeXml(w)}${i < arr.length - 1 ? ' ' : ''}</tspan>`;
      })
      .join('');

  const line1CenterX = b1X + b1W / 2;
  const line1TextY = b1Y + Math.round(b1H * 0.71);
  const line2CenterX = b2X + b2W / 2;
  const line2TextY = b2Y + Math.round(b2H * 0.71);

  return {
    textBox: { x: b1X, y: b1Y, w: Math.max(b1W, b2W), h: line2 ? b2Y + b2H - b1Y : b1H },
    svg: `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${defs}
      <defs>
        <linearGradient id="creamFade" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${bgCream}" stop-opacity="0.99" />
          <stop offset="47%" stop-color="${bgCream}" stop-opacity="0.96" />
          <stop offset="64%" stop-color="${bgCream}" stop-opacity="0.48" />
          <stop offset="77%" stop-color="${bgCream}" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      <!-- Smooth cream studio sweep preserving entire right-side subject -->
      <rect width="${W}" height="${H}" fill="url(#creamFade)" />
      <!-- Subtle dotted studio texture on left -->
      <rect x="0" y="0" width="600" height="${H}" fill="url(#halftone)" opacity="0.35" />

      <!-- Topic accent trend arrow tucked cleanly in cream negative space above headline -->
      ${buildTrendArrowSvg(520, 46, 112, 62, accentRayColor, true)}

      <!-- Year stamp badge if present -->
      ${
        shortYear
          ? `<g transform="translate(70, 50)">
              <rect x="0" y="0" width="148" height="44" rx="6" fill="${slabColor}" filter="url(#softDrop)" />
              <text x="74" y="30" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="22" font-weight="900" fill="${/^#F|^#E/i.test(slabColor) ? '#0B0B0D' : brushColor}">${escapeXml(shortYear)}</text>
            </g>`
          : ''
      }

      <!-- Line 1: Vibrant hand-brushed highlighter banner -->
      <g transform="rotate(${tiltDeg} ${line1CenterX} ${b1Y + b1H / 2})">
        <path d="${brush1}" fill="${brushColor}" filter="url(#softDrop)" />
        <text x="${line1CenterX}" y="${line1TextY}" text-anchor="middle" font-family="${fontFamily}" font-size="${f1}" font-weight="900" fill="${line1TextColor}">${escapeXml(line1)}</text>
      </g>

      <!-- Energetic burst rays clearly spaced outside punchline -->
      ${buildBurstRaysSvg(b1X - 18, line2 ? b2Y + b2H / 2 : b1Y + b1H / 2, 'left', accentRayColor, 22)}
      ${buildBurstRaysSvg(Math.min(732, (line2 ? b2X + b2W : b1X + b1W) + 28), line2 ? b2Y + b2H / 2 : b1Y + b1H / 2, 'right', accentRayColor, 24)}

      <!-- Line 2: Bold jagged dark ink slab with popped highlight word -->
      ${
        line2
          ? `<g transform="rotate(${(tiltDeg * -0.55).toFixed(2)} ${line2CenterX} ${b2Y + b2H / 2})">
              <path d="${brush2}" fill="${slabColor}" filter="url(#cardShadow)" />
              <text x="${line2CenterX}" y="${line2TextY}" text-anchor="middle" font-family="${fontFamily}" font-size="${f2}" font-weight="900" xml:space="preserve">${renderLine2Spans(line2)}</text>
            </g>`
          : ''
      }

      <!-- Clean explainer icon badges across lower left -->
      ${showIcons ? buildExplainerIconStrip(74, 512, accentRayColor, '#FFFFFF', '#0B0B0D') : ''}
    </svg>`,
  };
}

function buildArchetypeBackdropAndOverlay(params: {
  style: ThumbnailStyleSpec;
  palette: ThumbnailPalette;
  headline: string;
  heroNumber: string | null;
  yearTag?: string;
  hasDevanagari: boolean;
}): {
  svg: string;
  textBox: TextBlockBox;
  photoPosition: 'center' | 'right' | 'left' | 'top' | 'north';
  photoOpacity: number;
} {
  const { style, palette, headline, heroNumber, yearTag, hasDevanagari } = params;
  const fontFamily = fontStackForVoice(style.fontVoice, hasDevanagari);
  const lines = wrapIntoBalancedLines(headline, 2);
  const shortYear = (yearTag || '').replace(/[^\d–-]/g, '').slice(0, 9);
  const isLightPal = /^#F|^#E|^#FC/i.test(palette.primary) || /^#F|^#E|^#FC/i.test(palette.surface);

  const defs = `
    <defs>
      <filter id="hlDrop" x="-20%" y="-20%" width="140%" height="160%">
        <feDropShadow dx="0" dy="7" stdDeviation="9" flood-color="${isLightPal ? '#000000' : '#020617'}" flood-opacity="${isLightPal ? '0.20' : '0.68'}" />
      </filter>
      <filter id="softDrop" x="-15%" y="-15%" width="135%" height="145%">
        <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#020617" flood-opacity="0.28" />
      </filter>
      <filter id="cardShadow" x="-15%" y="-15%" width="135%" height="145%">
        <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#020617" flood-opacity="0.44" />
      </filter>
      <linearGradient id="palMain" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${palette.primary}" />
        <stop offset="100%" stop-color="${palette.secondary}" />
      </linearGradient>
      <linearGradient id="palAccent" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${palette.accent}" />
        <stop offset="100%" stop-color="${palette.highlight}" />
      </linearGradient>
      <pattern id="bpGrid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${rgba(palette.ink, 0.16)}" stroke-width="1"/>
      </pattern>
      <pattern id="halftone" width="18" height="18" patternUnits="userSpaceOnUse">
        <circle cx="4" cy="4" r="2.0" fill="${rgba('#0B0B0D', 0.08)}" />
      </pattern>
    </defs>
  `;

  return renderUniqueArchetype52(
    {
      style,
      palette,
      lines,
      fontFamily,
      heroNumber,
      shortYear,
      defs,
    },
    {
      escapeXml,
      rgba,
      estimateGlyphUnits,
      fitFontSize,
      buildBrushPolygonPath,
      buildBurstRaysSvg,
      buildTrendArrowSvg,
      buildExplainerIconStrip,
      buildSculptedHeadlineSvg,
      buildBrushEditorialOverlay,
    }
  );
}


export async function renderThumbnailWithStyle52(params: {
  assetPath: string;
  headline: string;
  styleId: string;
  yearTag?: string;
  isAiScene?: boolean;
}): Promise<{
  jpegBuffer: Buffer;
  style: ThumbnailStyleSpec;
  palette: ThumbnailPalette;
  textBox: TextBlockBox;
  shortHeadline: string;
  renderMode: 'ai_scene' | 'local_textured' | 'vector_52';
}> {
  const style = THUMBNAIL_STYLE_MAP[params.styleId];
  if (!style) {
    throw new Error(`Unknown thumbnail styleId: ${params.styleId}`);
  }
  const palette = THUMBNAIL_PALETTES[style.paletteId] || THUMBNAIL_PALETTES.cobalt_amber;
  const shortHeadline = extractShortThumbnailHook(params.headline, 5);
  const heroNumber = extractHeroNumberToken(shortHeadline) || extractHeroNumberToken(params.headline);
  const hasDevanagari = /[\u0900-\u097F]/.test(shortHeadline);

  // Route the 5 Flagship Art Direction styles through the studio-grade Option C Hybrid engine
  if (isFlagshipStyle(style.id)) {
    const flagship = await renderFlagshipThumbnailHybrid({
      style,
      imagePath: params.assetPath,
      headline: shortHeadline,
      yearTag: params.yearTag,
      isAiScene: Boolean(params.isAiScene),
    });
    return {
      jpegBuffer: flagship.jpegBuffer,
      style,
      palette,
      textBox: flagship.textBox,
      shortHeadline,
      renderMode: flagship.renderMode,
    };
  }

  const built = buildArchetypeBackdropAndOverlay({
    style,
    palette,
    headline: shortHeadline,
    heroNumber,
    yearTag: params.yearTag,
    hasDevanagari,
  });

  const styledPhoto = await prepareStyledPhoto(
    params.assetPath,
    style,
    palette,
    W,
    H,
    built.photoPosition,
    Boolean(params.isAiScene)
  );

  // Compose base + SVG overlay -> native 1280x720 MozJPEG (< 2 MB)
  let jpegBuffer = await sharp(styledPhoto)
    .composite([{ input: Buffer.from(built.svg, 'utf-8'), top: 0, left: 0 }])
    .jpeg({ quality: 91, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();

  if (jpegBuffer.length > THUMBNAIL_MAX_BYTES) {
    jpegBuffer = await sharp(styledPhoto)
      .composite([{ input: Buffer.from(built.svg, 'utf-8'), top: 0, left: 0 }])
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  }

  return {
    jpegBuffer,
    style,
    palette,
    textBox: built.textBox,
    shortHeadline,
    renderMode: 'vector_52',
  };
}

export interface GeneratedThumbnailResult {
  jpegBuffer: Buffer;
  style: ThumbnailStyleSpec;
  palette: ThumbnailPalette;
  shortHeadline: string;
  fingerprint: ThumbnailFingerprint;
  similarity: ThumbnailSimilarityCheckResult;
  contrastRatio: number;
  mobileLegibilityScore: number;
  occlusionRisk: boolean;
  attemptsUsed: number;
  approved: boolean;
  warnings: string[];
  historyRecordId: number;
  renderMode: 'ai_scene' | 'local_textured' | 'vector_52';
}

export async function pickNextDistinctThumbnailStyle(
  db: AppDb,
  params: {
    scriptId?: number | null;
    headline: string;
    title?: string;
    epic?: string;
    pillar?: string;
    hookMood?: string;
    seedSalt?: string;
    requestedStyleId?: string;
  }
): Promise<ThumbnailStyleSpec> {
  if (params.requestedStyleId && params.requestedStyleId !== 'auto' && THUMBNAIL_STYLE_MAP[params.requestedStyleId]) {
    return THUMBNAIL_STYLE_MAP[params.requestedStyleId];
  }
  const [history, disabledStyleIds, prevScriptStyles] = await Promise.all([
    getRecentThumbnailHistory(db, 15),
    getDisabledThumbnailStyleIds(db),
    params.scriptId
      ? db
          .all<{ style_id: string }>(
            `SELECT style_id FROM thumbnail_history WHERE script_id = ? ORDER BY id DESC LIMIT 4`,
            params.scriptId
          )
          .then((rows) => rows.map((r) => String(r.style_id || '').trim()).filter(Boolean))
          .catch(() => [] as string[])
      : Promise.resolve([] as string[]),
  ]);
  const tone = inferThumbnailTopicTone({
    epic: params.epic,
    pillar: params.pillar,
    title: params.title || params.headline,
    hookMood: params.hookMood,
  });
  const combinedExcludes = Array.from(new Set([...disabledStyleIds, ...prevScriptStyles]));
  let ranked = rankDiverseThumbnailStyles({
    tone,
    history,
    seedHash: hashStr(`${params.scriptId || 's'}:${params.headline}:${params.seedSalt || Date.now()}`),
    excludeStyleIds: combinedExcludes,
  });
  if (ranked.length === 0) {
    ranked = rankDiverseThumbnailStyles({
      tone,
      history,
      seedHash: hashStr(`${params.scriptId || 's'}:${params.headline}:${params.seedSalt || Date.now()}`),
      excludeStyleIds: disabledStyleIds,
    });
  }
  return ranked[0] || THUMBNAIL_STYLE_MAP.e29_noir_rain_glow;
}

/**
 * Generates a unique, high-contrast 1280x720 YouTube thumbnail using the 52-style system,
 * automatically skips any user-deleted styles from Settings, compares every candidate against
 * the previous 15 thumbnails, retries up to `maxAttempts` distinct styles, and logs to `thumbnail_history`.
 */
export async function generateDiverseThumbnailWithHistory(
  db: AppDb,
  params: {
    scriptId?: number | null;
    jobId: string;
    assetPath: string;
    headline: string;
    title?: string;
    epic?: string;
    pillar?: string;
    hookMood?: string;
    yearTag?: string;
    language?: 'hi' | 'hinglish';
    outPath?: string;
    requestedStyleId?: string;
    maxAttempts?: number;
    isAiScene?: boolean;
    seedSalt?: string;
    excludeStyleIds?: string[];
  }
): Promise<GeneratedThumbnailResult> {
  const warnings: string[] = [];
  const maxAttempts = Math.max(1, Math.min(8, params.maxAttempts ?? 5));
  const [history, disabledStyleIds, prevScriptStyles] = await Promise.all([
    getRecentThumbnailHistory(db, 15, { excludeJobId: params.jobId }),
    getDisabledThumbnailStyleIds(db),
    !params.requestedStyleId && params.scriptId
      ? db
          .all<{ style_id: string }>(
            `SELECT style_id FROM thumbnail_history WHERE script_id = ? ORDER BY id DESC LIMIT 3`,
            params.scriptId
          )
          .then((rows) => rows.map((r) => String(r.style_id || '').trim()).filter(Boolean))
          .catch(() => [] as string[])
      : Promise.resolve([] as string[]),
  ]);
  const tone = inferThumbnailTopicTone({
    epic: params.epic,
    pillar: params.pillar,
    title: params.title || params.headline,
    hookMood: params.hookMood,
  });

  const bakedCheck = await detectBakedTextFullFrame(params.assetPath).catch(() => ({
    likelyHasBakedText: false,
    maxDensity: 0,
    quadrant: 'none',
  }));
  if (bakedCheck.likelyHasBakedText) {
    warnings.push(`source_baked_text_risk:${bakedCheck.quadrant}:density_${bakedCheck.maxDensity}`);
  }

  const autoExcludes = Array.from(
    new Set([
      ...disabledStyleIds,
      ...(params.excludeStyleIds || []),
      ...(!params.requestedStyleId ? prevScriptStyles : []),
    ])
  );
  let ranked = rankDiverseThumbnailStyles({
    tone,
    history,
    seedHash: hashStr(`${params.scriptId || 's'}:${params.jobId}:${params.headline}:${params.seedSalt || ''}`),
    excludeStyleIds: autoExcludes,
  });
  if (ranked.length === 0) {
    ranked = rankDiverseThumbnailStyles({
      tone,
      history,
      seedHash: hashStr(`${params.scriptId || 's'}:${params.jobId}:${params.headline}:${params.seedSalt || ''}`),
      excludeStyleIds: disabledStyleIds,
    });
  }

  const candidateQueue: ThumbnailStyleSpec[] = [];
  if (params.requestedStyleId && THUMBNAIL_STYLE_MAP[params.requestedStyleId]) {
    candidateQueue.push(THUMBNAIL_STYLE_MAP[params.requestedStyleId]);
  }
  for (const s of ranked) {
    if (!candidateQueue.some((c) => c.id === s.id)) {
      candidateQueue.push(s);
    }
  }
  // Safety fallback if user deleted all 52 styles
  if (candidateQueue.length === 0) {
    candidateQueue.push(THUMBNAIL_STYLE_MAP.a04_redacted_memo);
  }

  let best: {
    rendered: Awaited<ReturnType<typeof renderThumbnailWithStyle52>>;
    fingerprint: ThumbnailFingerprint;
    similarity: ThumbnailSimilarityCheckResult;
    readability: Awaited<ReturnType<typeof assessThumbnailReadability>>;
    spellIssues: string[];
  } | null = null;

  let attemptsUsed = 0;

  for (let i = 0; i < Math.min(maxAttempts, candidateQueue.length); i++) {
    attemptsUsed = i + 1;
    const style = candidateQueue[i];
    const rendered = await renderThumbnailWithStyle52({
      assetPath: params.assetPath,
      headline: params.headline,
      styleId: style.id,
      yearTag: params.yearTag,
      isAiScene: Boolean(params.isAiScene),
    });
    const fingerprint = await computeThumbnailFingerprint(rendered.jpegBuffer);
    const similarity = evaluateThumbnailAgainstHistory(
      { style: rendered.style, fingerprint },
      history
    );
    const readability = await assessThumbnailReadability(rendered.jpegBuffer, rendered.textBox);
    const spell = checkThumbnailHeadlineSpellSanity(rendered.shortHeadline);

    const candidateObj = {
      rendered,
      fingerprint,
      similarity,
      readability,
      spellIssues: spell.issues,
    };

    if (!best || similarity.maxSimilarityScore < best.similarity.maxSimilarityScore) {
      best = candidateObj;
    }

    const qualityPass =
      similarity.passed &&
      !readability.occlusionRisk &&
      rendered.jpegBuffer.length <= THUMBNAIL_MAX_BYTES;

    if (qualityPass) {
      best = candidateObj;
      break;
    }
  }

  if (!best) {
    throw new Error('Failed to generate any thumbnail candidate.');
  }

  const allReasons = [
    ...best.similarity.rejectionReasons,
    ...(best.readability.occlusionRisk ? [`low_contrast:${best.readability.contrastRatio}:1`] : []),
    ...best.spellIssues,
  ];
  const approved = best.similarity.passed && !best.readability.occlusionRisk;
  if (!approved) {
    warnings.push(...allReasons);
  }
  if (best.readability.contrastRatio < 7.0 && !best.readability.occlusionRisk) {
    warnings.push(`contrast_below_ideal_7:1(${best.readability.contrastRatio}:1)`);
  }

  if (params.outPath) {
    fs.writeFileSync(params.outPath, best.rendered.jpegBuffer);
  }

  const historyRecordId = await recordThumbnailHistory(db, {
    scriptId: params.scriptId ?? null,
    jobId: params.jobId,
    status: approved ? 'approved' : 'rejected',
    styleId: best.rendered.style.id,
    headline: best.rendered.shortHeadline,
    wordCount: best.rendered.shortHeadline.split(/\s+/).filter(Boolean).length,
    language: params.language || 'hi',
    filePath: params.outPath || '',
    sizeBytes: best.rendered.jpegBuffer.length,
    width: W,
    height: H,
    fingerprint: best.fingerprint,
    maxSimilarityScore: best.similarity.maxSimilarityScore,
    minDhashDist: best.similarity.minDhashDist,
    minPhashDist: best.similarity.minPhashDist,
    contrastRatio: best.readability.contrastRatio,
    mobileLegibilityScore: best.readability.mobileLegibilityScore,
    occlusionDetected: best.readability.occlusionRisk,
    rejectionReasons: allReasons,
    comparedAgainstIds: best.similarity.comparedAgainstIds,
  });

  return {
    jpegBuffer: best.rendered.jpegBuffer,
    style: best.rendered.style,
    palette: best.rendered.palette,
    shortHeadline: best.rendered.shortHeadline,
    fingerprint: best.fingerprint,
    similarity: best.similarity,
    contrastRatio: best.readability.contrastRatio,
    mobileLegibilityScore: best.readability.mobileLegibilityScore,
    occlusionRisk: best.readability.occlusionRisk,
    attemptsUsed,
    approved,
    warnings,
    historyRecordId,
    renderMode: best.rendered.renderMode,
  };
}
