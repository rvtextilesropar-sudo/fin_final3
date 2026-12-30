import sharp from 'sharp';
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_MAX_BYTES,
  THUMBNAIL_WIDTH,
  type ThumbnailStyleSpec,
} from '../../shared/thumbnailStyles52';
import {
  FLAGSHIP_ART_DIRECTIONS,
  resolveTexturePath,
  type FlagshipStyleId,
} from './thumbnail_art_direction';
import { resizeSanitizedThumbnailSource } from './thumbnail_similarity';

const W = THUMBNAIL_WIDTH;
const H = THUMBNAIL_HEIGHT;

export interface FlagshipRenderResult {
  jpegBuffer: Buffer;
  textBox: { x: number; y: number; w: number; h: number };
  renderMode: 'ai_scene' | 'local_textured';
}

function escapeXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function estUnits(text: string): number {
  let u = 0;
  for (const ch of text) {
    if (/[\u093E-\u094D\u0901-\u0903\u093C\u0962\u0963]/.test(ch)) u += 0.16;
    else if (/[\u0900-\u097F]/.test(ch)) u += 0.88;
    else if (ch === ' ') u += 0.36;
    else if (/[,.'!|]/.test(ch)) u += 0.32;
    else if (/[MW@₹]/.test(ch)) u += 0.96;
    else u += 0.62;
  }
  return Math.max(1, u);
}

function fitSize(text: string, maxW: number, ideal: number, minSize = 46, widthFactor = 0.64): number {
  const units = estUnits(text);
  return Math.max(minSize, Math.min(ideal, Math.floor(maxW / (units * widthFactor))));
}

function splitHeroAndRest(headline: string): {
  heroLine: string;
  restLine: string;
  heroToken: string | null;
} {
  const words = headline.trim().split(/\s+/).filter(Boolean);
  const numIdx = words.findIndex((w) => /[₹$€£%\d\u0966-\u096F]/.test(w));
  if (numIdx === 0 && words.length >= 2) {
    const take = /^(करोड़|लाख|अरब|खरब|crore|lakh|cr|billion|million)$/i.test(words[1]) ? 2 : 1;
    return {
      heroLine: words.slice(0, take).join(' '),
      restLine: words.slice(take).join(' '),
      heroToken: words[0],
    };
  }
  const mid = Math.max(1, Math.ceil(words.length / 2));
  return {
    heroLine: words.slice(0, mid).join(' '),
    restLine: words.slice(mid).join(' '),
    heroToken: numIdx >= 0 ? words[numIdx] : null,
  };
}

/** Organic hand-painted ragged highlight brush stroke (subtle texture feel, zero flat boxy edges). */
function organicBrushPath(x: number, y: number, w: number, h: number, seed = 11, amp = 10): string {
  const rng = (n: number) => {
    const v = Math.sin(seed * 19.31 + n * 71.17) * 43758.5453;
    return v - Math.floor(v);
  };
  const pts: string[] = [];
  pts.push(`${(x - rng(1) * amp).toFixed(1)},${(y + 4).toFixed(1)}`);
  for (let i = 1; i <= 8; i++) {
    pts.push(`${(x + (w * i) / 8).toFixed(1)},${(y + (rng(i + 2) - 0.5) * amp * 0.65).toFixed(1)}`);
  }
  for (let j = 1; j <= 4; j++) {
    pts.push(`${(x + w + (rng(20 + j) - 0.15) * amp * 1.5).toFixed(1)},${(y + (h * j) / 4.2).toFixed(1)}`);
  }
  for (let i = 8; i >= 0; i--) {
    pts.push(`${(x + (w * i) / 8).toFixed(1)},${(y + h + (rng(40 + i) - 0.5) * amp * 0.7).toFixed(1)}`);
  }
  for (let j = 3; j >= 1; j--) {
    pts.push(`${(x - (rng(60 + j) - 0.1) * amp * 1.5).toFixed(1)},${(y + (h * j) / 4).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')} Z`;
}

/** Soft cinematic edge vignette SVG (adds genuine optical depth without harsh dark boxes). */
function vignetteSvg(opacity = 0.45): string {
  return `<radialGradient id="cineVig" cx="56%" cy="46%" r="68%">
    <stop offset="52%" stop-color="#000000" stop-opacity="0" />
    <stop offset="100%" stop-color="#000000" stop-opacity="${opacity.toFixed(2)}" />
  </radialGradient>
  <rect width="${W}" height="${H}" fill="url(#cineVig)" />`;
}

async function applyOpticalScreenOverlay(
  baseBuffer: Buffer,
  textureKey: 'light_leak_smoke' | 'cracked_glass',
  opacity = 0.42
): Promise<Buffer> {
  const texPath = resolveTexturePath(textureKey);
  if (!texPath) return baseBuffer;
  const texBuf = await sharp(texPath)
    .resize(W, H, { fit: 'cover' })
    .linear(opacity, 0)
    .toBuffer();
  return sharp(baseBuffer)
    .composite([{ input: texBuf, blend: 'screen', top: 0, left: 0 }])
    .toBuffer();
}

/** Prepares a real textured cream newsprint left half with crisp torn edge for local fallback mode. */
async function buildLocalTornPaperBase(photoPath: string): Promise<Buffer> {
  const { pipeline } = await resizeSanitizedThumbnailSource(photoPath, W, H, 'right');
  const photo = await pipeline
    .modulate({ saturation: 0.42, brightness: 1.02 })
    .linear(1.18, -10)
    .sharpen({ sigma: 1.0 })
    .ensureAlpha()
    .png()
    .toBuffer();

  const paperPath = resolveTexturePath('aged_newsprint');
  const tornEdge =
    'M0,0 L718,0 L688,68 L712,146 L664,230 L692,318 L646,412 L674,510 L622,605 L652,720 L0,720 Z';
  const paperWhiteRim =
    'M718,0 L688,68 L712,146 L664,230 L692,318 L646,412 L674,510 L622,605 L652,720 L668,720 L638,605 L690,510 L662,412 L708,318 L680,230 L728,146 L704,68 L734,0 Z';

  if (!paperPath) {
    const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <path d="${tornEdge}" fill="#EDE0C8" />
      <path d="${paperWhiteRim}" fill="#FFFFFF" opacity="0.92" />
    </svg>`;
    return sharp(photo).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
  }

  const paperCrop = await sharp(paperPath)
    .resize(W, H, { fit: 'cover', position: 'center' })
    .ensureAlpha()
    .png()
    .toBuffer();

  const maskSvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <path d="${tornEdge}" fill="#FFFFFF" />
  </svg>`;
  const maskPng = await sharp(Buffer.from(maskSvg)).png().toBuffer();

  // Explicit PNG output preserves alpha transparency outside the torn paper polygon
  const maskedPaper = await sharp(paperCrop)
    .composite([{ input: maskPng, blend: 'dest-in' }])
    .ensureAlpha()
    .png()
    .toBuffer();

  const rimSvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="pShadow"><feDropShadow dx="12" dy="0" stdDeviation="12" flood-color="#000000" flood-opacity="0.48"/></filter></defs>
    <path d="${paperWhiteRim}" fill="#FAF5EA" filter="url(#pShadow)" />
  </svg>`;
  const rimPng = await sharp(Buffer.from(rimSvg)).png().toBuffer();

  return sharp(photo)
    .composite([
      { input: rimPng, top: 0, left: 0 },
      { input: maskedPaper, top: 0, left: 0 },
    ])
    .png()
    .toBuffer();
}

/**
 * Studio-grade Hybrid Compositor for the 5 Flagship Art Direction styles.
 * - Uses full photorealistic scene backdrops when AI scene art is provided (zero cartoon SVG props!).
 * - Uses real optical PNG textures (`light_leak_smoke`, `cracked_glass`, `aged_newsprint`) on local fallback.
 * - Renders upgraded installed display fonts (`Hind`, `Baloo 2`, `Teko`, `Oswald`, `Anton`, `Bebas Neue`, `Poppins Black`, `Noto Serif Devanagari`)
 *   with multi-scale focal typography, metallic gradients, and realistic ambient shadow bloom.
 */
export async function renderFlagshipThumbnailHybrid(params: {
  style: ThumbnailStyleSpec;
  imagePath: string;
  headline: string;
  yearTag?: string;
  isAiScene: boolean;
}): Promise<FlagshipRenderResult> {
  const { style, imagePath, headline, yearTag, isAiScene } = params;
  const spec = FLAGSHIP_ART_DIRECTIONS[style.id as FlagshipStyleId];
  const { heroLine, restLine } = splitHeroAndRest(headline);
  const tag = (yearTag || 'CASE FILE').trim().toUpperCase();
  const hasDevanagari = /[\u0900-\u097F]/.test(headline);

  let base: Buffer;

  if (style.id === 'a01_paper_tear' && !isAiScene) {
    base = await buildLocalTornPaperBase(imagePath);
  } else {
    const { pipeline } = await resizeSanitizedThumbnailSource(
      imagePath,
      W,
      H,
      style.id === 'b08_vertical_split_50' ? 'north' : 'right'
    );
    base = await pipeline
      .modulate({
        saturation: style.id === 'a04_redacted_memo' ? 1.12 : 1.18,
        brightness: style.id === 'a04_redacted_memo' ? 1.04 : 1.02,
      })
      .linear(style.id === 'e29_noir_rain_glow' ? 1.12 : 1.08, style.id === 'e29_noir_rain_glow' ? -5 : -3)
      .sharpen({ sigma: 0.9 })
      .toBuffer();
  }

  // Real optical screen-blend finishes (only subtle on AI scenes, stronger on local fallback!)
  if (style.id === 'e29_noir_rain_glow' || style.id === 'f35_gold_vs_ash') {
    base = await applyOpticalScreenOverlay(base, 'light_leak_smoke', isAiScene ? 0.24 : 0.56);
  } else if (style.id === 'b08_vertical_split_50') {
    base = await applyOpticalScreenOverlay(base, 'cracked_glass', isAiScene ? 0.22 : 0.42);
  }

  let overlaySvg = '';
  let textBox = { x: 64, y: 180, w: 620, h: 360 };

  // ── 1) DARK CINEMA INVESTIGATION (MagnatesMedia) ───────────────────────────
  if (style.id === 'e29_noir_rain_glow') {
    const f1 = fitSize(heroLine, 600, hasDevanagari ? 124 : 138, 72);
    const f2 = restLine ? fitSize(restLine, 580, hasDevanagari ? 76 : 80, 50) : 0;
    const heroFont = hasDevanagari ? 'Hind, Noto Sans Devanagari, sans-serif' : 'Anton, Oswald, sans-serif';
    const subFont = 'Hind, Noto Sans Devanagari, sans-serif';
    const y1 = restLine ? 316 : 386;
    const y2 = y1 + Math.round(f2 * 1.32) + 18;
    textBox = { x: 72, y: y1 - f1, w: 600, h: restLine ? y2 - (y1 - f1) + 28 : f1 + 30 };

    overlaySvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="leftObs" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#05060A" stop-opacity="${isAiScene ? '0.84' : '0.96'}" />
          <stop offset="44%" stop-color="#06080E" stop-opacity="${isAiScene ? '0.52' : '0.86'}" />
          <stop offset="72%" stop-color="#06080E" stop-opacity="0.0" />
        </linearGradient>
        <linearGradient id="goldMetal" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFF3B0" />
          <stop offset="38%" stop-color="#F5B82E" />
          <stop offset="72%" stop-color="#D97706" />
          <stop offset="100%" stop-color="#9A3412" />
        </linearGradient>
        <filter id="bloom" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#000000" flood-opacity="0.92" />
          <feDropShadow dx="0" dy="0" stdDeviation="18" flood-color="#D97706" flood-opacity="0.34" />
        </filter>
        <filter id="subShadow" x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.95" />
        </filter>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#leftObs)" />
      ${vignetteSvg(0.46)}
      <!-- Subtle crimson investigation eyebrow accent -->
      <rect x="76" y="132" width="10" height="40" rx="2" fill="#EF4444" />
      <text x="102" y="161" font-family="Oswald, JetBrains Mono, sans-serif" font-size="28" font-weight="700" letter-spacing="4" fill="#FDE68A">${escapeXml(tag)}</text>
      <!-- Giant metallic gold focal headline -->
      <text x="72" y="${y1}" font-family="${heroFont}" font-size="${f1}" font-weight="900" fill="url(#goldMetal)" filter="url(#bloom)">${escapeXml(heroLine)}</text>
      ${
        restLine
          ? `<text x="76" y="${y2}" font-family="${subFont}" font-size="${f2}" font-weight="800" fill="#F8FAFC" filter="url(#subShadow)">${escapeXml(restLine)}</text>`
          : ''
      }
      <!-- Subtle glowing bottom rule -->
      <rect x="76" y="${(restLine ? y2 : y1) + 38}" width="180" height="6" rx="3" fill="#EF4444" />
    </svg>`;
  }

  // ── 2) TORN-PAPER INVESTIGATIVE PRINT (Johnny Harris / FT) ─────────────────
  else if (style.id === 'a01_paper_tear') {
    const f1 = fitSize(heroLine, 470, hasDevanagari ? 104 : 118, 60, hasDevanagari ? 0.74 : 0.64);
    const f2 = restLine ? fitSize(restLine, 515, hasDevanagari ? 72 : 76, 46, hasDevanagari ? 0.72 : 0.64) : 0;
    const serifFont = hasDevanagari ? 'Noto Serif Devanagari, Hind, serif' : 'Oswald, Anton, serif';
    const y1 = restLine ? 316 : 380;
    const y2 = y1 + Math.round(f2 * 1.4) + 24;
    const brushW = Math.min(545, Math.max(300, Math.round(estUnits(heroLine) * f1 * (hasDevanagari ? 0.88 : 0.74) + 84)));
    textBox = { x: 56, y: y1 - f1, w: 545, h: restLine ? y2 - (y1 - f1) + 24 : f1 + 24 };

    overlaySvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="inkPress" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="3" stdDeviation="2" flood-color="#FFFFFF" flood-opacity="0.45" />
        </filter>
        <filter id="hlDrop" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#3F2B1D" flood-opacity="0.28" />
        </filter>
      </defs>
      ${vignetteSvg(0.24)}
      <!-- Editorial broadsheet masthead lines -->
      <line x1="66" y1="88" x2="540" y2="88" stroke="#1F1915" stroke-width="5" />
      <line x1="66" y1="98" x2="540" y2="98" stroke="#1F1915" stroke-width="1.5" />
      <text x="66" y="138" font-family="Oswald, sans-serif" font-size="28" font-weight="700" letter-spacing="4" fill="#991B1B">INVESTIGATION  ·  ${escapeXml(tag)}</text>
      <!-- Tactile crimson highlighter swipe behind hero token -->
      <path d="${organicBrushPath(54, y1 - Math.round(f1 * 0.88), brushW, Math.round(f1 * 1.16), 29, 8)}" fill="#DC2626" opacity="0.94" filter="url(#hlDrop)" />
      <text x="${54 + brushW / 2}" y="${y1}" text-anchor="middle" font-family="${serifFont}" font-size="${f1}" font-weight="900" fill="#FFFDF8" filter="url(#inkPress)">${escapeXml(heroLine)}</text>
      ${
        restLine
          ? `<text x="66" y="${y2}" font-family="${serifFont}" font-size="${f2}" font-weight="900" fill="#1C1612">${escapeXml(restLine)}</text>`
          : ''
      }
      <line x1="66" y1="${(restLine ? y2 : y1) + 42}" x2="510" y2="${(restLine ? y2 : y1) + 42}" stroke="#1F1915" stroke-width="3" />
      <text x="66" y="${(restLine ? y2 : y1) + 80}" font-family="Oswald, JetBrains Mono, sans-serif" font-size="24" font-weight="700" letter-spacing="3" fill="#574336">FINANCE KI FILES</text>
    </svg>`;
  }

  // ── 3) HIGH-ENERGY DAYLIGHT EDITORIAL (Think School / Dhruv Rathee) ────────
  else if (style.id === 'a04_redacted_memo') {
    const f1 = fitSize(heroLine, 515, hasDevanagari ? 98 : 112, 58, hasDevanagari ? 0.74 : 0.64);
    const f2 = restLine ? fitSize(restLine, 515, hasDevanagari ? 70 : 76, 46, hasDevanagari ? 0.74 : 0.64) : 0;
    const boldFont = hasDevanagari ? 'Baloo 2, Hind, Noto Sans Devanagari, sans-serif' : 'Poppins Black, Anton, sans-serif';
    const b1W = Math.min(640, Math.max(360, Math.round(estUnits(heroLine) * f1 * (hasDevanagari ? 0.86 : 0.72) + 112)));
    const b1H = Math.round(f1 * 1.42);
    const b1Y = restLine ? 196 : 272;
    const b2W = restLine ? Math.min(655, Math.max(370, Math.round(estUnits(restLine) * f2 * (hasDevanagari ? 0.86 : 0.72) + 116))) : 0;
    const b2H = restLine ? Math.round(f2 * 1.42) : 0;
    const b2Y = b1Y + b1H + 22;
    textBox = { x: 60, y: b1Y, w: Math.max(b1W, b2W), h: restLine ? b2Y + b2H - b1Y : b1H };

    overlaySvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        ${
          !isAiScene
            ? `<linearGradient id="creamSweep" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#FFFDF5" stop-opacity="0.99" />
                <stop offset="48%" stop-color="#FFFBF0" stop-opacity="0.95" />
                <stop offset="68%" stop-color="#FFFBF0" stop-opacity="0.0" />
              </linearGradient>`
            : ''
        }
        <filter id="cardPop" x="-12%" y="-12%" width="128%" height="136%">
          <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#1E1B16" flood-opacity="0.22" />
        </filter>
      </defs>
      ${!isAiScene ? `<rect width="${W}" height="${H}" fill="url(#creamSweep)" />` : ''}
      <!-- Sharp emerald eyebrow tag -->
      <rect x="66" y="106" width="${Math.max(150, tag.length * 16 + 44)}" height="44" rx="8" fill="#065F46" />
      <text x="${66 + Math.max(150, tag.length * 16 + 44) / 2}" y="137" text-anchor="middle" font-family="Oswald, sans-serif" font-size="25" font-weight="700" letter-spacing="2.5" fill="#FEFCE8">${escapeXml(tag)}</text>
      <!-- Signal-yellow brush banner -->
      <g transform="rotate(-1.8 ${62 + b1W / 2} ${b1Y + b1H / 2})">
        <path d="${organicBrushPath(62, b1Y, b1W, b1H, 13, 12)}" fill="#FFE000" filter="url(#cardPop)" />
        <text x="${62 + b1W / 2}" y="${b1Y + Math.round(b1H * 0.71)}" text-anchor="middle" font-family="${boldFont}" font-size="${f1}" font-weight="900" fill="#0B0B0D">${escapeXml(heroLine)}</text>
      </g>
      ${
        restLine
          ? `<g transform="rotate(1.1 ${66 + b2W / 2} ${b2Y + b2H / 2})">
              <path d="${organicBrushPath(66, b2Y, b2W, b2H, 37, 12)}" fill="#0D1117" filter="url(#cardPop)" />
              <text x="${66 + b2W / 2}" y="${b2Y + Math.round(b2H * 0.71)}" text-anchor="middle" font-family="${boldFont}" font-size="${f2}" font-weight="900" fill="#FFFFFF">${escapeXml(restLine)}</text>
            </g>`
          : ''
      }
      <!-- Crisp minimal brand line at lower-left -->
      <rect x="66" y="592" width="46" height="8" rx="4" fill="#065F46" />
      <text x="128" y="605" font-family="Poppins, Oswald, sans-serif" font-size="24" font-weight="900" letter-spacing="2.5" fill="#1F2937">FINANCE KI FILES</text>
    </svg>`;
  }

  // ── 4) DRAMATIC SPLIT KEY ART (James Jani / Netflix Doc) ───────────────────
  else if (style.id === 'b08_vertical_split_50') {
    const fullLine = `${heroLine}${restLine ? ' ' + restLine : ''}`;
    const f1 = fitSize(heroLine, 470, hasDevanagari ? 104 : 114, 60);
    const f2 = restLine ? fitSize(restLine, 680, hasDevanagari ? 76 : 82, 48) : 0;
    const displayFont = hasDevanagari ? 'Hind, Noto Sans Devanagari, sans-serif' : 'Bebas Neue, Anton, sans-serif';
    textBox = { x: 80, y: 500, w: 1120, h: 180 };

    overlaySvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        ${
          !isAiScene
            ? `<linearGradient id="dualTint" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#0C4A6E" stop-opacity="0.52" />
                <stop offset="48%" stop-color="#0C4A6E" stop-opacity="0.32" />
                <stop offset="52%" stop-color="#9A3412" stop-opacity="0.32" />
                <stop offset="100%" stop-color="#7C2D12" stop-opacity="0.52" />
              </linearGradient>`
            : ''
        }
        <linearGradient id="splitBot" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stop-color="#04060A" stop-opacity="0.96" />
          <stop offset="32%" stop-color="#04060A" stop-opacity="${isAiScene ? '0.68' : '0.88'}" />
          <stop offset="52%" stop-color="#04060A" stop-opacity="0.0" />
        </linearGradient>
        <linearGradient id="fireGold" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FEF08A" />
          <stop offset="55%" stop-color="#F59E0B" />
          <stop offset="100%" stop-color="#EA580C" />
        </linearGradient>
        <filter id="cinemaGlow" x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#000000" flood-opacity="0.95" />
        </filter>
      </defs>
      ${!isAiScene ? `<rect width="${W}" height="${H}" fill="url(#dualTint)" />` : ''}
      ${!isAiScene ? `<rect x="636" y="0" width="8" height="475" fill="#E0F2FE" opacity="0.82" />` : ''}
      <rect width="${W}" height="${H}" fill="url(#splitBot)" />
      <!-- Crisp minimal dual-tone lower third typography -->
      <line x1="88" y1="498" x2="${W - 88}" y2="498" stroke="rgba(255,255,255,0.22)" stroke-width="2" />
      <text x="${W / 2}" y="${restLine ? 598 : 620}" text-anchor="middle" font-family="${displayFont}" font-size="${restLine ? f1 : fitSize(fullLine, 1080, 96, 56)}" font-weight="900" filter="url(#cinemaGlow)">
        <tspan fill="url(#fireGold)">${escapeXml(heroLine)}</tspan>
        ${restLine ? `<tspan fill="#FFFFFF" dx="22" font-size="${f2}">${escapeXml(restLine)}</tspan>` : ''}
      </text>
      <text x="${W / 2}" y="660" text-anchor="middle" font-family="Oswald, JetBrains Mono, sans-serif" font-size="22" font-weight="700" letter-spacing="6" fill="#93C5FD">${escapeXml(tag)}  ·  FINANCE KI FILES</text>
    </svg>`;
  }

  // ── 5) SYMBOLIC MACRO OBJECT (ColdFusion / Netflix Macro) ──────────────────
  else {
    const f1 = fitSize(heroLine, 540, hasDevanagari ? 120 : 138, 68, hasDevanagari ? 0.72 : 0.64);
    const f2 = restLine ? fitSize(restLine, 540, hasDevanagari ? 72 : 76, 48, hasDevanagari ? 0.72 : 0.64) : 0;
    const macroFont = hasDevanagari ? 'Hind, Noto Sans Devanagari, sans-serif' : 'Oswald, Anton, sans-serif';
    const y1 = restLine ? 250 : 320;
    const y2 = y1 + Math.round(f2 * 1.35) + 18;
    textBox = { x: 70, y: y1 - f1, w: 560, h: restLine ? y2 - (y1 - f1) + 28 : f1 + 28 };

    overlaySvg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="macroLeft" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#030B08" stop-opacity="${isAiScene ? '0.84' : '0.95'}" />
          <stop offset="46%" stop-color="#04110D" stop-opacity="${isAiScene ? '0.56' : '0.84'}" />
          <stop offset="74%" stop-color="#04110D" stop-opacity="0.0" />
        </linearGradient>
        <linearGradient id="bullionGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFFBEB" />
          <stop offset="35%" stop-color="#FDE047" />
          <stop offset="72%" stop-color="#D97706" />
          <stop offset="100%" stop-color="#92400E" />
        </linearGradient>
        <filter id="macroBloom" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="8" stdDeviation="14" flood-color="#000000" flood-opacity="0.94" />
          <feDropShadow dx="0" dy="0" stdDeviation="20" flood-color="#F59E0B" flood-opacity="0.32" />
        </filter>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#macroLeft)" />
      ${vignetteSvg(0.38)}
      <text x="74" y="112" font-family="Oswald, JetBrains Mono, sans-serif" font-size="25" font-weight="700" letter-spacing="5" fill="#6EE7B7">${escapeXml(tag)}</text>
      <text x="70" y="${y1}" font-family="${macroFont}" font-size="${f1}" font-weight="900" fill="url(#bullionGrad)" filter="url(#macroBloom)">${escapeXml(heroLine)}</text>
      ${
        restLine
          ? `<text x="74" y="${y2}" font-family="${macroFont}" font-size="${f2}" font-weight="800" fill="#F8FAFC" filter="url(#macroBloom)">${escapeXml(restLine)}</text>`
          : ''
      }
      <line x1="74" y1="${(restLine ? y2 : y1) + 40}" x2="290" y2="${(restLine ? y2 : y1) + 40}" stroke="#34D399" stroke-width="5" stroke-linecap="round" />
    </svg>`;
  }

  let jpegBuffer = await sharp(base)
    .composite([{ input: Buffer.from(overlaySvg, 'utf-8'), top: 0, left: 0 }])
    .jpeg({ quality: 92, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();

  if (jpegBuffer.length > THUMBNAIL_MAX_BYTES) {
    jpegBuffer = await sharp(base)
      .composite([{ input: Buffer.from(overlaySvg, 'utf-8'), top: 0, left: 0 }])
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
  }

  void spec;
  return {
    jpegBuffer,
    textBox,
    renderMode: isAiScene ? 'ai_scene' : 'local_textured',
  };
}
