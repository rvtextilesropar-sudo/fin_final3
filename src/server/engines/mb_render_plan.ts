import type { MBCameraMotion, MBRenderMode, MBTransition, MBVideoAspectRatio } from '../../shared/mbRahasyaTypes';

export interface RenderDimensions {
  width: number;
  height: number;
}

export function resolveRenderDimensions(
  renderMode: MBRenderMode,
  aspectRatio: MBVideoAspectRatio,
  pipeResolution?: { width?: number; height?: number } | null
): RenderDimensions {
  const isLandscape = aspectRatio !== '9:16';
  const minW = isLandscape ? (renderMode === 'cinema' ? 1920 : 1280) : renderMode === 'cinema' ? 1080 : 720;
  const minH = isLandscape ? (renderMode === 'cinema' ? 1080 : 720) : renderMode === 'cinema' ? 1920 : 1280;

  const pipeW = typeof pipeResolution?.width === 'number' ? Math.round(pipeResolution.width) : 0;
  const pipeH = typeof pipeResolution?.height === 'number' ? Math.round(pipeResolution.height) : 0;
  const orientationOk = isLandscape ? pipeW > pipeH : pipeH > pipeW;

  // In cinema 1080p mode, never allow an imported JSON resolution (e.g. 1280x720) to downgrade output below 1080p
  if (renderMode === 'cinema' && orientationOk && pipeW >= minW && pipeH >= minH) {
    return { width: pipeW, height: pipeH };
  }
  return { width: minW, height: minH };
}

/**
 * Cosine-eased (easeInOutSine) 2.5D Ken Burns camera filter.
 * Appends `trim=end_frame=${frames},setpts=PTS-STARTPTS` and is designed to pair
 * with a SINGLE-FRAME PNG input (NO `-loop 1`), preventing FFmpeg's `zoompan`
 * frame multiplication hang (d output frames per input frame).
 */
export function buildEasedKenBurnsFilter(
  motion: MBCameraMotion,
  durationSec: number,
  fps: number,
  depthFactor = 1.0,
  outputSize: RenderDimensions = { width: 1080, height: 1920 }
): string {
  const frames = Math.max(fps * 2, Math.round(durationSec * fps));
  const e = `(0.5-0.5*cos(PI*min(1,on/${frames})))`;
  const zAmp = (v: number) => (v * depthFactor).toFixed(4);
  const sizeStr = `${Math.round(outputSize.width)}x${Math.round(outputSize.height)}`;
  const tail = `d=${frames}:s=${sizeStr}:fps=${fps},trim=end_frame=${frames},setpts=PTS-STARTPTS`;

  switch (motion) {
    case 'zoom_in_punch':
      return `zoompan=z='1.0+${zAmp(0.12)}*${e}':x='iw/2-(iw/zoom/2)':y='ih*0.44-(ih/zoom*0.44)':${tail}`;
    case 'pull_out_reveal':
      return `zoompan=z='${(1.0 + 0.12 * depthFactor).toFixed(4)}-${zAmp(0.11)}*${e}':x='iw/2-(iw/zoom/2)':y='ih*0.44-(ih/zoom*0.44)':${tail}`;
    case 'pan_left':
      return `zoompan=z='${(1.0 + 0.095 * depthFactor).toFixed(4)}':x='max(0,(iw-iw/zoom)*(1-${e}))':y='ih*0.45-(ih/zoom*0.45)':${tail}`;
    case 'pan_right':
      return `zoompan=z='${(1.0 + 0.095 * depthFactor).toFixed(4)}':x='min(iw-iw/zoom,(iw-iw/zoom)*${e})':y='ih*0.45-(ih/zoom*0.45)':${tail}`;
    case 'drift_up':
      return `zoompan=z='${(1.0 + 0.09 * depthFactor).toFixed(4)}':x='iw/2-(iw/zoom/2)':y='max(0,(ih-ih/zoom)*(1-${e}))':${tail}`;
    case 'slow_push':
    default:
      return `zoompan=z='1.0+${zAmp(0.085)}*${e}':x='iw/2-(iw/zoom/2)':y='ih*0.44-(ih/zoom*0.44)':${tail}`;
  }
}

/**
 * Broadcast-grade jitter-free Ken Burns motion using FFmpeg's `perspective` filter
 * (`sense=source:interpolation=cubic:eval=frame` with frame counter `in`).
 * Unlike `zoompan` (which truncates coordinates to whole integers and visibly shakes),
 * `perspective` performs TRUE floating-point sub-pixel cubic interpolation on every frame.
 * Pairs with a single-frame PNG input looped via `buildStaticLoopFilter(frames, fps)`.
 */
export type KenBurnsEasingPreset = 'sine_glide' | 'cubic_ease' | 'quad_in_out' | 'linear_drift' | 'expo_settle';

export interface KenBurnsShotOptions {
  shotIndex?: number;
  seed?: number;
  easingPreset?: KenBurnsEasingPreset;
  amplitudeScale?: number;
  zoomTarget?: number;
  tiltEnabled?: boolean;
  profileId?: string;
}

const EASING_PRESET_CYCLE: KenBurnsEasingPreset[] = [
  'sine_glide',
  'cubic_ease',
  'quad_in_out',
  'expo_settle',
  'linear_drift',
];

export function buildSmoothSubpixelKenBurnsFilter(
  motion: MBCameraMotion,
  durationSec: number,
  fps: number,
  outputSize: RenderDimensions = { width: 1080, height: 1920 },
  shotOpts?: KenBurnsShotOptions
): string {
  const frames = Math.max(fps * 2, Math.round(durationSec * fps));
  const denom = Math.max(1, frames - 1);
  const w = Math.round(outputSize.width);
  const h = Math.round(outputSize.height);
  // FFmpeg perspective's `in` counter is 1-indexed (1..frames); subtract 1 so frame 1 = 0.0 and final frame = 1.0
  const u = `min(1,max(0,(in-1)/${denom}))`;
  const shotIdx = Math.abs(Math.round(shotOpts?.shotIndex ?? 0));
  const seed = Math.abs(Math.round(shotOpts?.seed ?? 0));
  const preset: KenBurnsEasingPreset =
    shotOpts?.easingPreset ||
    (shotOpts ? EASING_PRESET_CYCLE[(seed + shotIdx) % EASING_PRESET_CYCLE.length] : 'sine_glide');

  let p: string;
  switch (preset) {
    case 'cubic_ease':
      p = `(3*pow(${u},2)-2*pow(${u},3))`;
      break;
    case 'quad_in_out':
      p = `if(lt(${u},0.5),2*pow(${u},2),1-pow(-2*${u}+2,2)/2)`;
      break;
    case 'expo_settle':
      p = `(1-pow(1-${u},2.4))`;
      break;
    case 'linear_drift':
      p = `${u}`;
      break;
    case 'sine_glide':
    default:
      p = `(0.70*${u}+0.30*(0.5-0.5*cos(PI*${u})))`;
      break;
  }

  // Per-shot subtle amplitude variation (0.82x..1.24x) so consecutive shots never move identically
  const baseAmpScale =
    typeof shotOpts?.amplitudeScale === 'number' && Number.isFinite(shotOpts.amplitudeScale)
      ? Math.max(0.65, Math.min(1.4, shotOpts.amplitudeScale))
      : shotOpts
        ? 0.84 + (((seed * 7 + shotIdx * 13) % 9) * 0.045)
        : 1.0;
  // When a motion profile specifies zoomTarget (e.g. 1.03x for surgical_ledger), scale zoom margin proportionally
  const zoomBoost =
    typeof shotOpts?.zoomTarget === 'number' && Number.isFinite(shotOpts.zoomTarget)
      ? Math.max(0.35, Math.min(1.65, (shotOpts.zoomTarget - 1.0) / 0.08))
      : 1.0;
  const ampScale = Math.max(0.35, Math.min(1.5, baseAmpScale * zoomBoost));
  const tiltOffset = shotOpts?.tiltEnabled
    ? `*(${(0.008 * (shotIdx % 2 === 0 ? 1 : -1)).toFixed(4)}*${p})`
    : '';

  // Returns exact aspect-locked source rectangle [xL, xR, yT, yB] expressions in [0..W, 0..H]
  let xL: string;
  let xR: string;
  let yT: string;
  let yB: string;

  switch (motion) {
    case 'zoom_in_punch': {
      const m = (0.050 * ampScale).toFixed(4);
      const mt = (0.042 * ampScale).toFixed(4);
      const mb = (0.058 * ampScale).toFixed(4);
      const mx = `(${m}*${p})`;
      xL = `W*${mx}`;
      xR = `W*(1-${mx})`;
      yT = `H*(${mt}*${p})`;
      yB = `H*(1-${mb}*${p})`;
      break;
    }
    case 'pull_out_reveal': {
      const m = (0.050 * ampScale).toFixed(4);
      const mt = (0.042 * ampScale).toFixed(4);
      const mb = (0.058 * ampScale).toFixed(4);
      const q = `(1-${p})`;
      const mx = `(${m}*${q})`;
      xL = `W*${mx}`;
      xR = `W*(1-${mx})`;
      yT = `H*(${mt}*${q})`;
      yB = `H*(1-${mb}*${q})`;
      break;
    }
    case 'pan_left': {
      const mp = Math.min(0.115, 0.086 * ampScale).toFixed(4);
      xL = `W*(${mp}*(1-${p}))`;
      xR = `W*(1-${mp}*${p})`;
      yT = `H*0.036`;
      yB = `H*0.950`;
      break;
    }
    case 'pan_right': {
      const mp = Math.min(0.115, 0.086 * ampScale).toFixed(4);
      xL = `W*(${mp}*${p})`;
      xR = `W*(1-${mp}*(1-${p}))`;
      yT = `H*0.036`;
      yB = `H*0.950`;
      break;
    }
    case 'drift_up': {
      const md = Math.min(0.112, 0.084 * ampScale).toFixed(4);
      xL = `W*0.042`;
      xR = `W*0.958`;
      yT = `H*(${md}*(1-${p}))`;
      yB = `H*(1-${md}*${p})`;
      break;
    }
    case 'slow_push':
    default: {
      const m = (0.037 * ampScale).toFixed(4);
      const mt = (0.032 * ampScale).toFixed(4);
      const mb = (0.042 * ampScale).toFixed(4);
      const mx = `(${m}*${p})`;
      xL = `W*${mx}`;
      xR = `W*(1-${mx})`;
      yT = `H*(${mt}*${p})`;
      yB = `H*(1-${mb}*${p})`;
      break;
    }
  }

  const y0Expr = tiltOffset ? `${yT}+H${tiltOffset}` : yT;
  const y1Expr = tiltOffset ? `${yT}-H${tiltOffset}` : yT;
  return (
    `${buildStaticLoopFilter(frames, fps)},` +
    `perspective=x0='${xL}':y0='${y0Expr}':x1='${xR}':y1='${y1Expr}':x2='${xL}':y2='${yB}':x3='${xR}':y3='${yB}':sense=source:interpolation=cubic:eval=frame,` +
    `scale=${w}:${h}:flags=lanczos:out_color_matrix=bt709:out_range=tv,setsar=1,trim=end_frame=${frames},setpts=N/(${Math.max(1, Math.round(fps))}*TB)`
  );
}

/**
 * Lightweight documentary depth pass: optional subtle film grain (3–5% opacity)
 * plus a soft radial vignette that preserves center brightness and brand legibility.
 */
export function buildDocumentFilmGrainVignetteFilter(params?: {
  grainOpacityPct?: number;
  vignetteEnabled?: boolean;
  vignetteAngleRad?: number;
}): string {
  const filters: string[] = [];
  const pct = typeof params?.grainOpacityPct === 'number' && Number.isFinite(params.grainOpacityPct)
    ? params.grainOpacityPct
    : 3.5;
  if (pct > 0) {
    // Clamp strictly inside 3..5% equivalent FFmpeg noise strength (3..5 on 0..100 scale)
    const strength = Math.max(3, Math.min(5, Math.round(pct)));
    filters.push(`noise=alls=${strength}:allf=t+u`);
  }
  if (params?.vignetteEnabled !== false) {
    const angle = typeof params?.vignetteAngleRad === 'number' && Number.isFinite(params.vignetteAngleRad)
      ? Math.max(0.45, Math.min(0.85, params.vignetteAngleRad))
      : 0.56;
    filters.push(`vignette=angle=${angle.toFixed(3)}:eval=init`);
  }
  return filters.length > 0 ? filters.join(',') : 'null';
}

/**
 * High-speed jitter-free frame pipeline for Fast Render Mode:
 * Scales the pre-rendered Sharp frame with fast_bilinear once and loops cleanly
 * at exact CFR frame timestamps, avoiding slow per-frame CPU cubic perspective math.
 */
export function buildFastStaticFrameFilter(
  durationSec: number,
  fps: number,
  outputSize: RenderDimensions = { width: 1280, height: 720 }
): string {
  const frames = Math.max(fps * 2, Math.round(durationSec * fps));
  const safeFps = Math.max(1, Math.round(fps));
  const w = Math.round(outputSize.width);
  const h = Math.round(outputSize.height);
  return (
    `scale=${w}:${h}:flags=fast_bilinear:out_color_matrix=bt709:out_range=tv,` +
    `setsar=1,${buildStaticLoopFilter(frames, safeFps)},trim=end_frame=${frames},setpts=N/(${safeFps}*TB)`
  );
}

export function buildStaticLoopFilter(frameCount: number, fps: number): string {
  const safeFrames = Math.max(1, Math.round(frameCount));
  const safeFps = Math.max(1, Math.round(fps));
  return `loop=loop=${safeFrames - 1}:size=1:start=0,setpts=N/(${safeFps}*TB)`;
}

export type DynamicVisualLayerKind =
  | 'broll_primary'
  | 'broll_zoom'
  | 'bold_text_card'
  | 'icon_chart_beat';

export interface DynamicVisualBeat {
  beatIndex: number;
  startFrame: number;
  endFrame: number;
  frames: number;
  durSec: number;
  layerKind: DynamicVisualLayerKind;
}

export type CardEntryPreset =
  | 'from_left'
  | 'from_right'
  | 'from_bottom'
  | 'scale_pop'
  | 'stamp_slam'
  | 'mask_wipe'
  | 'dual_slide'
  | 'elastic_pop';

export const CARD_ENTRY_PRESETS: readonly CardEntryPreset[] = [
  'from_bottom',
  'from_right',
  'from_left',
  'scale_pop',
];

export const ALL_CARD_ENTRY_PRESETS: readonly CardEntryPreset[] = [
  'from_bottom',
  'from_right',
  'from_left',
  'scale_pop',
  'stamp_slam',
  'mask_wipe',
  'dual_slide',
  'elastic_pop',
];

export function buildCardEntryOverlayExpr(params: {
  preset: CardEntryPreset;
  startSec: number;
  endSec: number;
  width: number;
  height: number;
  entryDurSec?: number;
  exitDurSec?: number;
}): { xExpr: string; yExpr: string; alphaFadeInSec: number; alphaFadeOutSec: number } {
  const s = params.startSec.toFixed(3);
  const e = params.endSec.toFixed(3);
  const inD = Math.max(0.12, Math.min(0.36, params.entryDurSec ?? 0.22)).toFixed(3);
  const outD = Math.max(0.10, Math.min(0.30, params.exitDurSec ?? 0.18)).toFixed(3);
  const slideX = Math.max(24, Math.round(params.width * 0.048));
  const liftY = Math.max(18, Math.round(params.height * 0.030));
  const popY = Math.max(10, Math.round(params.height * 0.014));
  // Smooth cubic ease-out: (1 - (1 - u)^3)
  const progIn = `min(1,max(0,(t-${s})/${inD}))`;
  const remIn = `pow(1-${progIn},3)`;
  const progOut = `min(1,max(0,(t-(${e}-${outD}))/${outD}))`;
  const easeOut = `pow(${progOut},2)`;

  switch (params.preset) {
    case 'from_left':
      return {
        xExpr: `if(lt(t-${s},${inD}),-${slideX}*${remIn},if(gt(t,${e}-${outD}),-${Math.round(slideX * 0.6)}*${easeOut},0))`,
        yExpr: '0',
        alphaFadeInSec: 0.10,
        alphaFadeOutSec: 0.14,
      };
    case 'from_right':
      return {
        xExpr: `if(lt(t-${s},${inD}),${slideX}*${remIn},if(gt(t,${e}-${outD}),${Math.round(slideX * 0.6)}*${easeOut},0))`,
        yExpr: '0',
        alphaFadeInSec: 0.10,
        alphaFadeOutSec: 0.14,
      };
    case 'scale_pop':
      // Subtle vertical pop + crisp slight overshoot settle
      return {
        xExpr: '0',
        yExpr: `if(lt(t-${s},${inD}),${popY}*${remIn}-4*sin(PI*${progIn})*(1-${progIn}),0)`,
        alphaFadeInSec: 0.08,
        alphaFadeOutSec: 0.14,
      };
    case 'stamp_slam':
      // Crisp hard-landing stamp drop simulating 1.15x -> 1.0x slam settle
      return {
        xExpr: '0',
        yExpr: `if(lt(t-${s},${inD}),-${Math.round(liftY * 1.4)}*pow(1-${progIn},4),0)`,
        alphaFadeInSec: 0.05,
        alphaFadeOutSec: 0.12,
      };
    case 'mask_wipe':
      // Clean horizontal mask-style glide + soft fade
      return {
        xExpr: `if(lt(t-${s},${inD}),-${Math.round(slideX * 0.45)}*(1-${progIn}),0)`,
        yExpr: '0',
        alphaFadeInSec: 0.22,
        alphaFadeOutSec: 0.20,
      };
    case 'dual_slide':
      // Opposing editorial slide settle
      return {
        xExpr: `if(lt(t-${s},${inD}),${Math.round(slideX * 1.15)}*${remIn},if(gt(t,${e}-${outD}),-${Math.round(slideX * 0.75)}*${easeOut},0))`,
        yExpr: '0',
        alphaFadeInSec: 0.11,
        alphaFadeOutSec: 0.15,
      };
    case 'elastic_pop':
      // Elastic micro-pop overshoot settle for profit vs. trap reveals
      return {
        xExpr: '0',
        yExpr: `if(lt(t-${s},${inD}),${Math.round(popY * 1.6)}*pow(1-${progIn},3)-7*sin(2*PI*${progIn})*(1-${progIn}),0)`,
        alphaFadeInSec: 0.07,
        alphaFadeOutSec: 0.13,
      };
    case 'from_bottom':
    default:
      return {
        xExpr: '0',
        yExpr: `if(lt(t-${s},${inD}),${liftY}*${remIn},if(gt(t,${e}-${outD}),${Math.round(liftY * 0.5)}*${easeOut},0))`,
        alphaFadeInSec: 0.11,
        alphaFadeOutSec: 0.15,
      };
  }
}

/**
 * Enforces the 3–5 second visual pacing rule with NON-METRONOMIC varied cut lengths:
 * - Never holds any single visual layer static for > 5.5s (strictly < 6s).
 * - When anchorSecHints (punctuation/word-boundary offsets) are provided, snaps cuts near natural speech pauses.
 * - Otherwise applies deterministic organic rhythm jitter within [minBeatSec, maxHoldSec] instead of equal divisions.
 * - Guarantees beat frames sum strictly to totalFrames.
 */
export function computeDynamicVisualBeats(params: {
  totalFrames: number;
  fps: number;
  maxHoldSec?: number;
  minBeatSec?: number;
  hasSecondaryAsset?: boolean;
  preferTextCard?: boolean;
  seed?: number;
  anchorSecHints?: number[];
  openingFirstBeatKind?: DynamicVisualLayerKind;
  profileBeatRange?: { minSec: number; maxSec: number };
  chapterMode?: 'hook' | 'story' | 'breakdown';
  desiredShotCount?: number;
}): DynamicVisualBeat[] {
  const fps = Math.max(1, Math.round(params.fps || 30));
  const totalFrames = Math.max(fps, Math.round(params.totalFrames));
  const totalDur = totalFrames / fps;
  const chapterMax = params.chapterMode === 'hook' ? 3.5 : undefined;
  const chapterMin = params.chapterMode === 'hook' ? 2.5 : undefined;
  const maxHoldSec = Math.max(
    3.2,
    Math.min(5.5, params.maxHoldSec ?? chapterMax ?? params.profileBeatRange?.maxSec ?? 5.0)
  );
  const desiredCount =
    typeof params.desiredShotCount === 'number' && Number.isFinite(params.desiredShotCount)
      ? Math.max(1, Math.round(params.desiredShotCount))
      : 1;
  const baseMinBeat = Math.max(
    2.4,
    Math.min(maxHoldSec - 0.3, params.minBeatSec ?? chapterMin ?? params.profileBeatRange?.minSec ?? 2.8)
  );
  const maxBeatsAt215 = Math.max(1, Math.floor(totalDur / 2.15));
  const effectiveDesiredBeats = Math.min(desiredCount, maxBeatsAt215);
  const minBeatSec =
    effectiveDesiredBeats >= 2
      ? Math.max(2.05, Math.min(baseMinBeat, totalDur / effectiveDesiredBeats - 0.08))
      : baseMinBeat;
  const minFrames = Math.max(fps * 2, Math.round(minBeatSec * fps));
  const maxFrames = Math.max(minFrames, Math.round(maxHoldSec * fps));

  if (totalDur <= maxHoldSec + 0.45 && effectiveDesiredBeats <= 1) {
    return [
      {
        beatIndex: 0,
        startFrame: 0,
        endFrame: totalFrames,
        frames: totalFrames,
        durSec: Number((totalFrames / fps).toFixed(4)),
        layerKind: params.openingFirstBeatKind || 'broll_primary',
      },
    ];
  }

  let beatCount = Math.max(effectiveDesiredBeats, Math.ceil(totalDur / maxHoldSec));
  while (beatCount > 1 && Math.floor(totalFrames / beatCount) < minFrames) {
    beatCount--;
  }
  beatCount = Math.max(2, beatCount);

  const layerCycle: DynamicVisualLayerKind[] = params.hasSecondaryAsset
    ? ['broll_primary', 'broll_zoom', 'bold_text_card', 'icon_chart_beat']
    : params.preferTextCard !== false
      ? ['broll_primary', 'bold_text_card', 'broll_zoom', 'icon_chart_beat']
      : ['broll_primary', 'broll_zoom', 'icon_chart_beat', 'bold_text_card'];

  const seed = Math.abs(Math.round(params.seed || 0));
  const anchors = (params.anchorSecHints || [])
    .filter((t) => Number.isFinite(t) && t > 0.5 && t < totalDur - 0.5)
    .map((t) => Math.round(t * fps))
    .sort((a, b) => a - b);

  // Build non-metronomic cut boundaries while guaranteeing every segment fits [minFrames, maxFrames]
  const beats: DynamicVisualBeat[] = [];
  let cursor = 0;

  for (let i = 0; i < beatCount; i++) {
    const remainingBeats = beatCount - i;
    let targetFrames: number;

    if (i === beatCount - 1) {
      targetFrames = totalFrames - cursor;
    } else {
      const remAfterThis = remainingBeats - 1;
      const feasibleMin = Math.max(minFrames, totalFrames - cursor - remAfterThis * maxFrames);
      const feasibleMax = Math.min(maxFrames, totalFrames - cursor - remAfterThis * minFrames);
      const safeLow = Math.min(feasibleMin, feasibleMax);
      const safeHigh = Math.max(feasibleMin, feasibleMax);
      const ideal = Math.round((totalFrames - cursor) / remainingBeats);

      // Prefer a punctuation/word-boundary anchor inside [cursor+safeLow, cursor+safeHigh]
      const anchorCandidates = anchors.filter((f) => f >= cursor + safeLow && f <= cursor + safeHigh);
      if (anchorCandidates.length > 0) {
        // Choose anchor that introduces natural variation (not always strictly closest to exact midpoint)
        const pick = anchorCandidates[(seed + i) % anchorCandidates.length];
        targetFrames = Math.max(safeLow, Math.min(safeHigh, pick - cursor));
      } else {
        // Deterministic asymmetric organic rhythm swing (alternating brisk vs slightly held beats)
        const swingSpan = Math.max(0, safeHigh - safeLow);
        const rawWave = (((seed * 17 + i * 31) % 100) / 100) - 0.5; // -0.5..+0.5
        const altBias = i % 2 === 0 ? -0.22 : 0.22;
        const jitterFrames = Math.round(swingSpan * Math.max(-0.48, Math.min(0.48, rawWave * 0.72 + altBias)));
        targetFrames = Math.max(safeLow, Math.min(safeHigh, ideal + jitterFrames));
      }
    }

    const layerKind: DynamicVisualLayerKind =
      i === 0
        ? params.openingFirstBeatKind || 'broll_primary'
        : i === 1 && params.hasSecondaryAsset
          ? 'broll_zoom'
          : layerCycle[(i + seed) % layerCycle.length];

    beats.push({
      beatIndex: i,
      startFrame: cursor,
      endFrame: cursor + targetFrames,
      frames: targetFrames,
      durSec: Number((targetFrames / fps).toFixed(4)),
      layerKind,
    });
    cursor += targetFrames;
  }

  return beats;
}

export function mapToXfadeTransition(t: MBTransition | undefined, hookShift: boolean): string {
  if (t === 'wipeleft' || t === 'smoothleft') return 'smoothleft';
  if (t === 'fadeblack' || hookShift) return 'fadeblack';
  return 'fade';
}

export function mapToCinemaXfadeTransition(
  t: MBTransition | undefined,
  hookShift: boolean,
  _sceneIdx = 0
): string {
  if (t === 'smoothleft') return 'smoothleft';
  if (t === 'wipeleft') return 'wipeleft';
  if (t === 'fadeblack') return 'fadeblack';
  if (t === 'dissolve') return 'fade';
  if (hookShift) return 'smoothright';
  return 'fade';
}

export interface SceneXfadeScheduleItem {
  sceneIndex: number;
  clipDurSec: number;
  xfadeOffsetSec: number;
  voiceStartGlobalSec: number;
  voiceEndGlobalSec: number;
  visibleWindowEndSec: number;
  textStartSec: number;
  textEndSec: number;
}

/**
 * Computes exact, zero-drift FFmpeg xfade clip durations and overlay windows.
 *
 * Audio track timeline (`voice_full.wav`):
 *   vox_0 (D0) + pad_0 (P0) + vox_1 (D1) + pad_1 (P1) + ...
 *   So vox_i starts globally at T_i = sum_{k<i} (D_k + P_k).
 *
 * Video xfade timeline:
 *   - Scene 0 has NO leading xfade: dur_0 = D0 + P0, offset_0 = 0, textStart_0 = 0.
 *   - Scene i > 0 starts fading in xfadeDur seconds BEFORE T_i:
 *       offset_i = T_i - xfadeDur
 *       dur_i    = xfadeDur + D_i + P_i
 *       textStart_i = xfadeDur   (so global T = offset_i + textStart_i === T_i EXACTLY!)
 *
 * Provided non-final P_i >= xfadeDur, the next xfade never begins before vox_i finishes
 * speaking, guaranteeing clean syllable endings and zero caption ghosting.
 */
export function computeSceneXfadeSchedule(params: {
  voiceDurationsSec: number[];
  tailPadsSec: number[];
  xfadeDur: number;
  minClipDurSec?: number;
  fps?: number;
}): {
  items: SceneXfadeScheduleItem[];
  totalVisualDurSec: number;
} {
  const count = Math.min(params.voiceDurationsSec.length, params.tailPadsSec.length);
  if (count === 0) {
    return { items: [], totalVisualDurSec: 0 };
  }
  const safeFps = typeof params.fps === 'number' && Number.isFinite(params.fps) && params.fps > 0 ? Math.round(params.fps) : 0;
  const safeXfade = safeFps > 0
    ? Math.max(0, Math.round(params.xfadeDur * safeFps) / safeFps)
    : Math.max(0, Number(params.xfadeDur.toFixed(3)));
  const minClip = Math.max(0.5, params.minClipDurSec ?? 1.5);
  const roundMs = (n: number) => Math.round(n * 1000) / 1000;
  const snapDur = (n: number) => (safeFps > 0 ? Math.round(n * safeFps) / safeFps : roundMs(n));

  const items: SceneXfadeScheduleItem[] = [];
  let globalVoiceCursor = 0;
  let runningXfadeCursor = 0;

  for (let i = 0; i < count; i++) {
    const isFirst = i === 0;
    const isLast = i === count - 1;
    const voiceDur = Math.max(0.1, Number(params.voiceDurationsSec[i]) || 0.1);
    const padDur = Math.max(0, Number(params.tailPadsSec[i]) || 0);
    const leadXfade = isFirst ? 0 : safeXfade;

    const rawClipDur = leadXfade + voiceDur + padDur;
    const clipDurSec = roundMs(snapDur(Math.max(minClip, rawClipDur)));
    const xfadeOffsetSec = isFirst ? 0 : roundMs(snapDur(Math.max(0, runningXfadeCursor - safeXfade)));
    const voiceStartGlobalSec = roundMs(globalVoiceCursor);
    const voiceEndGlobalSec = roundMs(globalVoiceCursor + voiceDur);

    const visibleWindowEndSec = roundMs(
      isLast ? clipDurSec : Math.max(leadXfade + 0.4, clipDurSec - safeXfade)
    );
    const textStartSec = isFirst ? 0 : safeXfade;
    const textEndSec = roundMs(
      isLast ? clipDurSec : Math.max(textStartSec + 0.4, visibleWindowEndSec - 0.02)
    );

    items.push({
      sceneIndex: i,
      clipDurSec,
      xfadeOffsetSec,
      voiceStartGlobalSec,
      voiceEndGlobalSec,
      visibleWindowEndSec,
      textStartSec,
      textEndSec,
    });

    globalVoiceCursor = roundMs(globalVoiceCursor + voiceDur + padDur);
    runningXfadeCursor = isFirst ? clipDurSec : roundMs(xfadeOffsetSec + clipDurSec);
  }

  const totalVisualDurSec = roundMs(runningXfadeCursor);
  return { items, totalVisualDurSec };
}

export function computeRenderJobProgress(
  phase: 'queued' | 'voice' | 'scene' | 'mux' | 'done',
  completedCount = 0,
  totalCount = 1
): number {
  const safeTotal = Math.max(1, totalCount);
  const ratio = Math.max(0, Math.min(1, completedCount / safeTotal));
  switch (phase) {
    case 'queued':
      return 2;
    case 'voice':
      return Math.min(35, Math.round(6 + ratio * 29));
    case 'scene':
      return Math.min(84, Math.round(36 + ratio * 48));
    case 'mux':
      return 90;
    case 'done':
      return 100;
  }
}

/**
 * Translates upstream proxy-style codes (502/503/504) into 424 (Failed Dependency)
 * so reverse proxies/Cloud Run never intercept JSON error bodies with HTML 502 pages.
 */
export function sanitizeHttpErrorStatus(rawStatus: number | undefined | null): number {
  if (!rawStatus || !Number.isFinite(rawStatus) || rawStatus < 400 || rawStatus > 599) {
    return 500;
  }
  if (rawStatus === 502 || rawStatus === 503 || rawStatus === 504) {
    return 424;
  }
  return Math.floor(rawStatus);
}

export function isAuthFailureError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { statusCode?: number; status?: number }).statusCode ?? (err as { status?: number }).status;
  if (status === 401 || status === 403) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(401|403|unauthorized|forbidden|invalid api key)\b/i.test(msg);
}

export function isRetryableTtsError(err: unknown, httpStatus?: number | null): boolean {
  if (isAuthFailureError(err)) return false;
  if (typeof httpStatus === 'number') {
    if (httpStatus === 408 || httpStatus === 429 || httpStatus >= 500) return true;
    if (httpStatus >= 400 && httpStatus < 500) return false;
  }
  const causeCode = (err as { cause?: { code?: string }; code?: string } | null)?.cause?.code
    || (err as { code?: string } | null)?.code
    || '';
  const msg = err instanceof Error ? err.message : String(err);
  if (/^(ENOTFOUND|ERR_INVALID_URL)$/i.test(causeCode) || /ENOTFOUND|getaddrinfo/i.test(msg)) {
    return false;
  }
  if (/timed? out|abort|econnreset|econnrefused|etimedout|socket|fetch failed|network|502|503|504|429/i.test(msg)) {
    return true;
  }
  return false;
}
