import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MOTION_PROFILES,
  MOTION_PROFILE_IDS,
  SFX_PACK_IDS,
  getChapterModeBeatRange,
  parseNarrativeBeatTags,
  planMidVideoPatternInterrupt,
  resolveBeatTagMotionOverride,
  resolveProfileXfadeTransition,
  resolveVisualChapterMode,
  selectNextMotionProfile,
  selectNextSfxPackId,
  stripNarrativeBeatTags,
} from '../src/shared/motionProfiles';
import {
  ACCENT_TRIMS,
  ACCENT_TRIM_IDS,
  DEFAULT_SIGNATURE_BRAND_THEME,
  applyAccentTrim,
  selectNextAccentTrim,
} from '../src/shared/brandThemeConfig';
import {
  DEFAULT_COOLDOWN_WINDOWS,
  getRenderManifestByJobId,
  runBatchDiversityDryRun,
  scheduleEpisodeManifest,
} from '../src/server/engines/render_cooldown_scheduler';
import {
  ALL_CARD_ENTRY_PRESETS,
  buildCardEntryOverlayExpr,
  buildDocumentFilmGrainVignetteFilter,
  buildSmoothSubpixelKenBurnsFilter,
  computeDynamicVisualBeats,
} from '../src/server/engines/mb_render_plan';
import { cleanSpeechTextForHindiTts } from '../src/server/engines/mb_audio_engine';
import {
  renderMbBreakdownBackdropPng,
  renderMbPatternInterruptCardPng,
} from '../src/server/services/mb_visual_service';
import { DOC_RENDER_TEMPLATES } from '../src/shared/docRenderTemplates';

test('defines all 7 motion grammar profiles with distinct pacing and motion traits', () => {
  assert.equal(MOTION_PROFILE_IDS.length, 7);
  assert.equal(DOC_RENDER_TEMPLATES.length, 30);

  const expected = [
    'surgical_ledger',
    'documentary_drift',
    'high_tension_audit',
    'editorial_split',
    'minimalist_brief',
    'dossier_zoom',
    'contrast_pulse',
  ];
  for (const id of expected) {
    assert.ok(MOTION_PROFILE_IDS.includes(id as (typeof MOTION_PROFILE_IDS)[number]), `Missing profile ${id}`);
  }
  assert.equal(MOTION_PROFILES.surgical_ledger.kenBurnsZoomTarget, 1.03);
  assert.equal(MOTION_PROFILES.surgical_ledger.beatMinSec, 2.8);
  assert.equal(MOTION_PROFILES.surgical_ledger.beatMaxSec, 3.8);
  assert.equal(MOTION_PROFILES.documentary_drift.beatMinSec, 4.0);
  assert.equal(MOTION_PROFILES.documentary_drift.beatMaxSec, 5.0);
  assert.equal(MOTION_PROFILES.high_tension_audit.stampScaleIn, true);
  assert.equal(MOTION_PROFILES.editorial_split.cardEntryPreset, 'dual_slide');
  assert.equal(MOTION_PROFILES.minimalist_brief.cardEntryPreset, 'mask_wipe');
  assert.equal(MOTION_PROFILES.dossier_zoom.hasTilt, true);
  assert.equal(MOTION_PROFILES.contrast_pulse.elasticMicroPop, true);
  assert.equal(MOTION_PROFILES.contrast_pulse.wipeAlternate, true);
});

test('selectNextMotionProfile enforces cooldown window of 4 deterministically', () => {
  const recent: string[] = [];
  for (let i = 0; i < 20; i++) {
    const pick = selectNextMotionProfile({
      recentMotionProfiles: recent,
      episodeKey: `ep_${i}`,
      cooldownWindow: 4,
    });
    assert.ok(
      !recent.slice(0, 4).includes(pick.profile.id),
      `Profile ${pick.profile.id} repeated inside window 4 at index ${i}`
    );
    recent.unshift(pick.profile.id);
  }
});

test('parses and strips inline [BEAT:*] tags from narration, captions, and TTS text', () => {
  const raw = '[BEAT:SHOCK] ₹4,000 का नुकसान कैसे हुआ? [BEAT:MATH] 100 × ₹100 = ₹10,000. [BEAT:COMPARE] दुकान बनाम घर [BEAT:MISTAKE] यही गलती!';
  const parsed = parseNarrativeBeatTags(raw);
  assert.deepEqual(parsed.tags, ['SHOCK', 'MATH', 'COMPARE', 'MISTAKE']);
  assert.equal(parsed.primaryTag, 'SHOCK');
  assert.equal(parsed.tagPositions.length, 4);
  assert.ok(!parsed.cleanText.includes('[BEAT:'));
  assert.ok(!stripNarrativeBeatTags(raw).includes('[BEAT:'));

  const ttsClean = cleanSpeechTextForHindiTts(raw);
  assert.ok(!ttsClean.includes('[BEAT:'), 'TTS cleaner must strip beat tags');
  assert.ok(ttsClean.includes('₹4,000'));

  assert.equal(resolveBeatTagMotionOverride('SHOCK').stampScaleIn, true);
  assert.equal(resolveBeatTagMotionOverride('MISTAKE').triggersPatternInterrupt, true);
  assert.equal(resolveBeatTagMotionOverride('COMPARE').cardPreset, 'dual_slide');
  assert.equal(resolveBeatTagMotionOverride('MATH').preferredChapterMode, 'breakdown');
});

test('visual chapter resets route Hook (0-30s), Breakdown, and Story modes accurately', () => {
  assert.equal(resolveVisualChapterMode({ sceneIndex: 0, sceneStartGlobalSec: 0, sceneRole: 'setup' }), 'hook');
  assert.equal(resolveVisualChapterMode({ sceneIndex: 1, sceneStartGlobalSec: 18, hasNumbers: true }), 'hook');
  assert.equal(resolveVisualChapterMode({ sceneIndex: 3, sceneStartGlobalSec: 36, tags: ['MATH'] }), 'breakdown');
  assert.equal(resolveVisualChapterMode({ sceneIndex: 4, sceneStartGlobalSec: 44, hasComparison: true }), 'breakdown');
  assert.equal(resolveVisualChapterMode({ sceneIndex: 5, sceneStartGlobalSec: 52, hasNumbers: false, hasComparison: false }), 'story');

  const hookRange = getChapterModeBeatRange('hook', MOTION_PROFILES.documentary_drift);
  assert.deepEqual(hookRange, { minSec: 2.5, maxSec: 3.5 });
});

test('mid-video pattern-interrupt triggers on [BEAT:MISTAKE]/[BEAT:SHOCK] or 40-50% midpoint with 1.2-1.5s hold', () => {
  const scenes = [
    { sceneIndex: 0, startGlobalSec: 0, durationSec: 10, role: 'hook', caption: 'Hook line', tags: [] },
    { sceneIndex: 1, startGlobalSec: 10, durationSec: 12, role: 'setup', caption: 'Setup math', tags: ['MATH'] as Array<'MATH'> },
    { sceneIndex: 2, startGlobalSec: 22, durationSec: 10, role: 'twist', caption: 'यहीं सबसे बड़ी गलती होती है', tags: ['MISTAKE'] as Array<'MISTAKE'> },
    { sceneIndex: 3, startGlobalSec: 32, durationSec: 14, role: 'reveal', caption: 'Compare', tags: ['COMPARE'] as Array<'COMPARE'> },
    { sceneIndex: 4, startGlobalSec: 46, durationSec: 14, role: 'cta', caption: 'Outro', tags: [] },
  ];
  const pi = planMidVideoPatternInterrupt({ scenes, totalDurationSec: 60 });
  assert.ok(pi);
  assert.equal(pi.sceneIndex, 2);
  assert.equal(pi.source, 'beat_tag');
  assert.equal(pi.tag, 'MISTAKE');
  assert.ok(pi.durationSec >= 1.2 && pi.durationSec <= 1.5);
  assert.ok(pi.bgmDipDb < 0);

  const untagged = scenes.map((s) => ({ ...s, tags: [] }));
  const midPi = planMidVideoPatternInterrupt({ scenes: untagged, totalDurationSec: 60 });
  assert.ok(midPi);
  assert.equal(midPi.source, 'midpoint');
  assert.ok(midPi.durationSec >= 1.2 && midPi.durationSec <= 1.5);
});

test('brand accent trims preserve deep charcoal-green + gold core DNA', () => {
  assert.deepEqual([...ACCENT_TRIM_IDS], ['emerald_gold', 'charcoal_amber_red', 'slate_mint']);
  for (const id of ACCENT_TRIM_IDS) {
    const themed = applyAccentTrim(DEFAULT_SIGNATURE_BRAND_THEME, id);
    assert.equal(themed.primaryBg, ACCENT_TRIMS[id].primaryBg);
    assert.equal(themed.primaryAccent, ACCENT_TRIMS[id].primaryAccent);
    assert.equal(themed.fontDevanagari, DEFAULT_SIGNATURE_BRAND_THEME.fontDevanagari);
  }
  const nextTrim = selectNextAccentTrim({ recentAccentTrims: ['emerald_gold'], episodeKey: 'trim_test_1' });
  assert.notEqual(nextTrim, 'emerald_gold');
});

test('dry-run batch diversity checker achieves 0 cooldown violations on 10-video and 50-video concurrent queues', () => {
  const bgmTracks = Array.from({ length: 20 }, (_, i) => `bgm_track_${String(i + 1).padStart(2, '0')}.mp3`);
  const brollKeys = Array.from({ length: 40 }, (_, i) => `broll_scene_${String(i + 1).padStart(2, '0')}`);

  const run10 = runBatchDiversityDryRun({
    count: 10,
    availableBgmTracks: bgmTracks,
    availableBrollKeys: brollKeys,
    brollPerVideo: 3,
    simulateConcurrentStatuses: true,
    cooldownWindows: DEFAULT_COOLDOWN_WINDOWS,
  });
  assert.equal(run10.passed, true, `10-video violations: ${JSON.stringify(run10.violations)}`);
  assert.equal(run10.violations.motionProfile.length, 0);
  assert.equal(run10.violations.templateId.length, 0);
  assert.equal(run10.violations.openingType.length, 0);
  assert.equal(run10.violations.bgmTrackId.length, 0);
  assert.equal(run10.violations.brollCollisions.length, 0);
  assert.equal(run10.uniqueCounts.templateId, 10);
  assert.equal(run10.uniqueCounts.openingType, 10);
  assert.equal(run10.uniqueCounts.bgmTrackId, 10);

  const run50 = runBatchDiversityDryRun({
    count: 50,
    availableBgmTracks: bgmTracks,
    availableBrollKeys: brollKeys,
    brollPerVideo: 3,
    simulateConcurrentStatuses: true,
    cooldownWindows: DEFAULT_COOLDOWN_WINDOWS,
  });
  assert.equal(run50.passed, true, `50-video violations: ${JSON.stringify(run50.violations)}`);
  assert.equal(run50.violations.motionProfile.length, 0);
  assert.equal(run50.violations.templateId.length, 0);
  assert.equal(run50.violations.openingType.length, 0);
  assert.equal(run50.violations.bgmTrackId.length, 0);
  assert.equal(run50.violations.brollCollisions.length, 0);
  assert.equal(run50.uniqueCounts.motionProfile, 7);
  assert.ok(run50.uniqueCounts.bgmTrackId >= 16);
  assert.ok(run50.uniqueCounts.sfxPackId >= SFX_PACK_IDS.length - 1);

  // Verify FAILED/CANCELLED jobs do NOT block cooldowns
  const withFailed = scheduleEpisodeManifest({
    history: [
      {
        jobId: 'fail_1',
        storyId: 's1',
        status: 'FAILED',
        motionProfile: 'surgical_ledger',
        templateId: DOC_RENDER_TEMPLATES[0].id,
        openingType: 'shock_stat_punch',
        bgmTrackId: 'bgm_track_01.mp3',
        sfxPackId: 'ledger_crisp',
        accentTrim: 'emerald_gold',
        brollAssetKeys: ['broll_scene_01'],
      },
    ],
    storyId: 's2',
    episodeKey: 'after_fail',
    availableBgmTracks: ['bgm_track_01.mp3'],
    availableBrollKeys: ['broll_scene_01'],
    requestedMotionProfileId: 'surgical_ledger',
  });
  assert.equal(withFailed.blockedBgmTracks.length, 0);
  assert.equal(withFailed.blockedBrollKeys.length, 0);

  const sfxPick = selectNextSfxPackId({ recentSfxPackIds: ['ledger_crisp', 'cinema_sub'], episodeKey: 'sfx_test' });
  assert.ok(sfxPick !== 'ledger_crisp' && sfxPick !== 'cinema_sub');
});

test('supports new motion profile presets, lightweight 3-5% film grain + vignette, and tilt Ken Burns', () => {
  for (const preset of ALL_CARD_ENTRY_PRESETS) {
    const expr = buildCardEntryOverlayExpr({
      preset,
      startSec: 1,
      endSec: 4,
      width: 1920,
      height: 1080,
    });
    assert.ok(expr.xExpr.length > 0 && expr.yExpr.length > 0);
  }

  const depth = buildDocumentFilmGrainVignetteFilter({ grainOpacityPct: 4, vignetteEnabled: true });
  assert.match(depth, /noise=alls=4:allf=t\+u/);
  assert.match(depth, /vignette=/);

  const clamped = buildDocumentFilmGrainVignetteFilter({ grainOpacityPct: 14, vignetteEnabled: false });
  assert.equal(clamped, 'noise=alls=5:allf=t+u');

  const tilted = buildSmoothSubpixelKenBurnsFilter(
    'slow_push',
    4,
    30,
    { width: 1920, height: 1080 },
    { shotIndex: 0, seed: 7, easingPreset: 'cubic_ease', zoomTarget: 1.09, tiltEnabled: true }
  );
  assert.match(tilted, /perspective=/);
  assert.match(tilted, /0\.0080/);

  const hookBeats = computeDynamicVisualBeats({
    totalFrames: 30 * 12,
    fps: 30,
    chapterMode: 'hook',
    seed: 9,
  });
  for (const b of hookBeats) {
    assert.ok(b.durSec <= 3.6, `Hook beat exceeded 3.5s band: ${b.durSec}s`);
  }
});

test('renders crisp Pattern-Interrupt warning card and Breakdown Mode ledger backdrop PNGs', async () => {
  const piBuf = await renderMbPatternInterruptCardPng({
    headline: 'बिना एडवांस ऑर्डर के माल खरीदना सबसे बड़ी गलती है',
    tag: 'MISTAKE',
    brandTheme: DEFAULT_SIGNATURE_BRAND_THEME,
    width: 1920,
    height: 1080,
  });
  assert.ok(piBuf.length > 8000);
  assert.equal(piBuf[0], 0x89);
  assert.equal(piBuf[1], 0x50);

  const bdBuf = await renderMbBreakdownBackdropPng({
    brandTheme: applyAccentTrim(DEFAULT_SIGNATURE_BRAND_THEME, 'slate_mint'),
    width: 1920,
    height: 1080,
    label: 'गणित विश्लेषण',
  });
  assert.ok(bdBuf.length > 8000);
  assert.equal(bdBuf[0], 0x89);
  assert.equal(bdBuf[1], 0x50);
});

test('resolveProfileXfadeTransition wires all 7 motion profiles and alternates wipes', () => {
  assert.equal(typeof getRenderManifestByJobId, 'function');
  const supportedXfade = new Set([
    'fade', 'wipeleft', 'wiperight', 'wipeup', 'wipedown',
    'slideleft', 'slideright', 'slideup', 'slidedown',
    'circlecrop', 'rectcrop', 'distance', 'fadeblack', 'fadewhite',
    'radial', 'smoothleft', 'smoothright', 'smoothup', 'smoothdown',
    'circleopen', 'circleclose', 'vertopen', 'vertclose', 'horzopen', 'horzclose',
    'dissolve', 'pixelize', 'diagtl', 'diagtr', 'diagbl', 'diagbr',
    'hlslice', 'hrslice', 'vuslice', 'vdslice', 'hblur', 'fadegrays',
    'wipetl', 'wipetr', 'wipebl', 'wipebr', 'squeezeh', 'squeezev',
  ]);
  for (const id of MOTION_PROFILE_IDS) {
    const profile = MOTION_PROFILES[id];
    const t0 = resolveProfileXfadeTransition(profile, 0, 11);
    const t1 = resolveProfileXfadeTransition(profile, 1, 11);
    assert.ok(supportedXfade.has(t0), `Unsupported FFmpeg xfade transition "${t0}" for ${id}`);
    assert.ok(supportedXfade.has(t1), `Unsupported FFmpeg xfade transition "${t1}" for ${id}`);
  }
  const alt = [0, 1, 2, 3].map((i) => resolveProfileXfadeTransition(MOTION_PROFILES.contrast_pulse, i, 5));
  assert.equal(new Set(alt).size, 4, `Expected 4 alternating wipe directions, got ${alt.join(', ')}`);
});

test('storage/audio/bgm contains manifest.json and at least 20 verified copyright-free MP3 tracks', () => {
  const bgmDir = path.resolve(process.cwd(), 'storage', 'audio', 'bgm');
  const manifestPath = path.join(bgmDir, 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'Missing storage/audio/bgm/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    tracks?: Array<{ filename: string; verified?: boolean }>;
  };
  assert.ok(Array.isArray(manifest.tracks) && manifest.tracks.length >= 20, `Expected >= 20 BGM tracks, got ${manifest.tracks?.length}`);
  for (const track of manifest.tracks) {
    assert.equal(track.verified, true, `BGM track not verified: ${track.filename}`);
    const trackPath = path.join(bgmDir, track.filename);
    assert.ok(fs.existsSync(trackPath), `Missing BGM track file: ${track.filename}`);
    assert.ok(fs.statSync(trackPath).size > 50_000, `BGM track too small: ${track.filename}`);
  }
});

test('storage/audio/sfx contains manifest.json and 24 custom WAV variants covering all 8 cue kinds', async () => {
  const { pickCustomSfxVariantFile } = await import('../src/server/engines/mb_audio_engine');
  const sfxDir = path.resolve(process.cwd(), 'storage', 'audio', 'sfx');
  const manifestPath = path.join(sfxDir, 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'Missing storage/audio/sfx/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    files?: Array<{ filename: string; kind: string; verified?: boolean }>;
  };
  assert.ok(Array.isArray(manifest.files) && manifest.files.length >= 24, `Expected >= 24 SFX files, got ${manifest.files?.length}`);
  for (const item of manifest.files) {
    assert.equal(item.verified, true, `SFX not verified: ${item.filename}`);
    const sfxPath = path.join(sfxDir, item.filename);
    assert.ok(fs.existsSync(sfxPath), `Missing SFX file: ${item.filename}`);
    assert.ok(fs.statSync(sfxPath).size > 10_000, `SFX file too small: ${item.filename}`);
  }
  const kinds = ['bass_drop', 'whoosh', 'number_pop', 'profit_chime', 'loss_thud', 'ticker_tick', 'gavel', 'paper_rustle'];
  for (const k of kinds) {
    const pick = pickCustomSfxVariantFile(sfxDir, k, `test_seed_${k}`);
    assert.ok(pick && fs.existsSync(pick), `pickCustomSfxVariantFile returned null for kind ${k}`);
  }
});

test('all 26 BUILTIN_ASSET_SPECS documentary images exist on disk in src/assets/images', async () => {
  const { BUILTIN_ASSET_SPECS } = await import('../src/server/services/mb_visual_service');
  const imgDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
  const files = fs.readdirSync(imgDir);
  assert.ok(BUILTIN_ASSET_SPECS.length >= 26, `Expected >= 26 built-in specs, got ${BUILTIN_ASSET_SPECS.length}`);
  for (const spec of BUILTIN_ASSET_SPECS) {
    const match = files.find((f) => f.startsWith(spec.filePrefix) && /\.(jpe?g|png|webp)$/i.test(f));
    assert.ok(match, `Missing built-in documentary image for prefix: ${spec.filePrefix}`);
    assert.ok(fs.statSync(path.join(imgDir, match)).size > 20_000, `Image too small: ${match}`);
  }
});


