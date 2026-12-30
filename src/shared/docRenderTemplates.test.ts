import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DOC_RENDER_TEMPLATES,
  DOC_RENDER_TEMPLATE_MAP,
  hashEpisodeSeedString,
  matchDocRenderTemplatesForStory,
  resolveDocRenderTemplate,
  selectNextDocRenderTemplate,
  selectRandomDocRenderTemplate,
} from './docRenderTemplates';
import {
  applyVisualMatchingToScenes,
  formatCompactSourceLabel,
  isAssetSemanticallyAllowedForScene,
  sanitizeHighlightWords,
  splitCaptionIntoBeats,
  type MBSceneBeat,
  type MBVisualAssetRecord,
} from './mbRahasyaTypes';

const SUPPORTED_FFMPEG_XFADE = new Set([
  'fade',
  'wipeleft',
  'wiperight',
  'wipeup',
  'wipedown',
  'slideleft',
  'slideright',
  'slideup',
  'slidedown',
  'circlecrop',
  'rectcrop',
  'distance',
  'fadeblack',
  'fadewhite',
  'radial',
  'smoothleft',
  'smoothright',
  'smoothup',
  'smoothdown',
  'circleopen',
  'circleclose',
  'vertopen',
  'vertclose',
  'horzopen',
  'horzclose',
  'dissolve',
  'pixelize',
  'diagtl',
  'diagtr',
  'diagbl',
  'diagbr',
  'hlslice',
  'hrslice',
  'vuslice',
  'vdslice',
  'hblur',
  'fadegrays',
  'wipetl',
  'wipetr',
  'wipebl',
  'wipebr',
  'squeezeh',
  'squeezev',
]);

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

test('defines 30 distinct documentary render templates with valid parameters', () => {
  assert.equal(DOC_RENDER_TEMPLATES.length, 30, `Expected exactly 30 templates, got ${DOC_RENDER_TEMPLATES.length}`);
  const ids = new Set(DOC_RENDER_TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, DOC_RENDER_TEMPLATES.length, 'Template IDs must be unique');
  assert.equal(Object.keys(DOC_RENDER_TEMPLATE_MAP).length, DOC_RENDER_TEMPLATES.length);

  const visualSignatures = new Set(
    DOC_RENDER_TEMPLATES.map((t) => `${t.frameMode}|${t.captionStyle}|${t.textureMode}|${t.headerStyle}`)
  );
  assert.equal(
    visualSignatures.size,
    DOC_RENDER_TEMPLATES.length,
    'Every template must have a unique combination of frameMode, captionStyle, textureMode, and headerStyle'
  );

  for (const t of DOC_RENDER_TEMPLATES) {
    assert.ok(t.name.trim().length >= 3, `${t.id} missing name`);
    assert.ok(t.description.trim().length >= 15, `${t.id} description too short`);
    assert.ok(HEX_COLOR_RE.test(t.colorGrade.accentColor), `${t.id} invalid accentColor`);
    assert.ok(HEX_COLOR_RE.test(t.colorGrade.highlightColor), `${t.id} invalid highlightColor`);
    assert.ok(HEX_COLOR_RE.test(t.colorGrade.vignetteColor), `${t.id} invalid vignetteColor`);
    assert.ok(t.colorGrade.contrastSlope >= 1.0 && t.colorGrade.contrastSlope <= 1.35, `${t.id} invalid contrastSlope`);
    assert.ok(t.colorGrade.vignetteOpacity >= 0.35 && t.colorGrade.vignetteOpacity <= 0.9, `${t.id} invalid vignetteOpacity`);
    assert.ok(t.colorGrade.grainStrength >= 0 && t.colorGrade.grainStrength <= 14, `${t.id} invalid grainStrength`);
    assert.ok(t.rhythm.xfadeDurationSec >= 0.14 && t.rhythm.xfadeDurationSec <= 0.68, `${t.id} invalid xfadeDurationSec`);
    assert.ok(t.rhythm.shotBSplitRatio >= 0.3 && t.rhythm.shotBSplitRatio <= 0.7, `${t.id} invalid shotBSplitRatio`);
    assert.ok(t.rhythm.transitionPool.length >= 2, `${t.id} needs >= 2 transitions`);
    assert.ok(t.rhythm.motionPool.length >= 2, `${t.id} needs >= 2 motions`);
    for (const tr of t.rhythm.transitionPool) {
      assert.ok(SUPPORTED_FFMPEG_XFADE.has(tr), `${t.id} uses unsupported xfade transition "${tr}"`);
    }
  }
});

test('30 consecutive auto-selections produce zero repeats and 31st resets cleanly without repeating the 30th', () => {
  const epics = ['empires', 'crises', 'india'] as const;
  const recent: string[] = [];
  const chosen: string[] = [];

  for (let i = 0; i < DOC_RENDER_TEMPLATES.length; i++) {
    const pick = selectNextDocRenderTemplate({
      recentTemplateIds: recent,
      epic: epics[i % epics.length],
      episodeKey: `ep-${i + 1}:Test Episode ${i + 1}`,
    });
    assert.equal(pick.poolReset, false, `Unexpected pool reset at render ${i + 1}`);
    chosen.push(pick.template.id);
    recent.unshift(pick.template.id);
  }

  assert.equal(new Set(chosen).size, DOC_RENDER_TEMPLATES.length, 'All 30 consecutive renders must use distinct templates');

  const pick31 = selectNextDocRenderTemplate({
    recentTemplateIds: recent,
    epic: 'empires',
    episodeKey: 'ep-31:Reset Check',
  });
  assert.notEqual(pick31.template.id, chosen[chosen.length - 1], '31st render must not repeat the 30th template immediately');
});

test('random and manual template resolution work accurately', () => {
  const manual = resolveDocRenderTemplate({
    requestedTemplateId: 'sovereign_broadsheet',
    recentTemplateIds: ['sovereign_broadsheet'],
    epic: 'india',
    episodeKey: 'manual-test',
  });
  assert.equal(manual.mode, 'manual');
  assert.equal(manual.template.id, 'sovereign_broadsheet');

  const randomSeen = new Set<string>();
  const recent: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = selectRandomDocRenderTemplate({
      recentTemplateIds: recent,
      randomIndexFn: (max) => (i * 7) % max,
    });
    assert.ok(!recent.includes(r.template.id), 'Random selection should skip recent templates until reset');
    randomSeen.add(r.template.id);
    recent.unshift(r.template.id);
  }
  assert.equal(randomSeen.size, 10);

  const viaResolve = resolveDocRenderTemplate({
    requestedTemplateId: 'random',
    recentTemplateIds: ['executive_noir'],
    episodeKey: 'rand-test',
    randomIndexFn: () => 0,
  });
  assert.equal(viaResolve.mode, 'random');
  assert.notEqual(viaResolve.template.id, 'executive_noir');
});

test('hashEpisodeSeedString is deterministic and produces non-negative 32-bit integers', () => {
  const h1 = hashEpisodeSeedString('42:Lehman Brothers Collapse');
  const h2 = hashEpisodeSeedString('42:Lehman Brothers Collapse');
  const h3 = hashEpisodeSeedString('43:Lehman Brothers Collapse');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.ok(h1 >= 0 && h1 <= 0xffffffff);
});

test('random template selection prefers story-compatible templates when story context is provided', () => {
  const svbRandom = resolveDocRenderTemplate({
    requestedTemplateId: 'random',
    recentTemplateIds: [],
    epic: 'crises',
    pillar: 'banking_and_currency',
    yearTag: '2023',
    title: 'SVB 2023 Bank Run Case Study',
    summary: '48 hours panic withdrawal in Silicon Valley tech bank',
    episodeKey: 'svb-2023-rand',
    randomIndexFn: () => 0,
  });
  assert.equal(svbRandom.mode, 'random');
  assert.ok(svbRandom.matchScore >= 62, `Expected strong match score >= 62, got ${svbRandom.matchScore}`);
});

test('sanitizeHighlightWords strips Hindi/English particles and punctuation while keeping key words and numbers', () => {
  const cleaned = sanitizeHighlightWords(['ने', 'और', 'की', '209', '$40', 'घबराहट,', 'the', 'SVB!', 'a']);
  assert.deepEqual(cleaned, ['209', '$40', 'घबराहट', 'SVB']);
});

test('isAssetSemanticallyAllowedForScene blocks vintage stock imagery on modern tech/bank-run scenes while keeping custom assets', () => {
  const vintageStock = { assetKey: 'fin_builtin_market_crash', scriptId: null };
  const customFlux = { assetKey: 'fin_gen_s200_scene_01_a', scriptId: 200 };
  assert.equal(
    isAssetSemanticallyAllowedForScene(vintageStock, [], 'Silicon Valley Bank SVB digital bank run 2023', 'crises'),
    false
  );
  assert.equal(
    isAssetSemanticallyAllowedForScene(customFlux, [], 'Silicon Valley Bank SVB digital bank run 2023', 'crises'),
    true
  );
});

test('applyVisualMatchingToScenes never attaches fin_builtin stock B-roll onto custom Flux scenes', () => {
  const mkAsset = (
    id: number,
    assetKey: string,
    scriptId: number | null,
    source: 'builtin' | 'uploaded'
  ): MBVisualAssetRecord => ({
    id,
    assetKey,
    title: assetKey,
    epic: 'crises',
    characters: ['wall_street_banker'],
    shotType: 'establishing_wide',
    moodTags: ['wallstreet_obsidian'],
    source,
    mimeType: 'image/png',
    imageUrl: `/assets/${assetKey}.png`,
    width: 1920,
    height: 1080,
    scriptId,
    createdAt: '2026-01-01T00:00:00Z',
  });
  const assets = [
    mkAsset(1, 'fin_gen_s200_scene_01_a', 200, 'uploaded'),
    mkAsset(2, 'fin_builtin_market_crash', null, 'builtin'),
  ];
  const scenes: MBSceneBeat[] = [
    {
      sceneIndex: 0,
      role: 'hook',
      label: 'Scene 1',
      durationSec: 12,
      narrationLine: 'SVB crashed in 48 hours',
      narrationDevanagari: 'सिलिकॉन वैली बैंक 48 घंटे में ढह गया',
      onScreenCaption: '48 घंटे में ढह गया SVB',
      captionHighlightWords: ['48', 'SVB'],
      characters: ['wall_street_banker'],
      shotType: 'establishing_wide',
      cropPreset: 'full',
      cameraMotion: 'slow_push',
      moodTheme: 'wallstreet_obsidian',
      transition: 'fade',
      hookShift: false,
      imagePrompt: 'Silicon Valley Bank glass tower dusk panic',
      imageAssetKey: 'fin_gen_s200_scene_01_a',
      imageAssetId: 1,
    },
  ];
  const matched = applyVisualMatchingToScenes(scenes, 'crises', assets, { preserveAssigned: true });
  assert.equal(matched[0].imageAssetKey, 'fin_gen_s200_scene_01_a');
  assert.equal(matched[0].secondaryImageAssetKey, undefined);
});

test('Indian financial crisis stories surface India broadcast templates (Dalal Street Dusk / BSE Pulse Desk) in top matches', () => {
  const matches = matchDocRenderTemplatesForStory({
    epic: 'crises',
    pillar: 'scams_and_frauds',
    hookMood: 'shock',
    yearTag: '1992',
    title: '1992 Harshad Mehta Bank Receipt Scam',
    summary: 'Dalal Street BSE Sensex surge and Mumbai RBI audit trail exposed',
    sourceRef: 'RBI JPC Report 1992',
  });
  const topIds = matches.slice(0, 6).map((m) => m.template.id);
  assert.ok(
    topIds.includes('dalal_street_dusk') || topIds.includes('bse_pulse_desk'),
    `Expected Dalal Street Dusk or BSE Pulse Desk in top 6 for 1992 Indian scam, got: ${topIds.join(', ')}`
  );
});

test('splitCaptionIntoBeats keeps Hindi/English number-unit pairs intact without breaking digits', () => {
  const beats = splitCaptionIntoBeats('आठ मार्च दो हजार तेईस को 1.8 अरब डॉलर का नुकसान हुआ', 4, 8);
  assert.ok(
    beats.some((b) => b.includes('1.8 अरब डॉलर')),
    `Expected '1.8 अरब डॉलर' to stay intact in one beat, got: ${JSON.stringify(beats)}`
  );
});

test('splitCaptionIntoBeats breaks cleanly on Hindi conjunctions and avoids dangling modifiers', () => {
  const beats = splitCaptionIntoBeats(
    'बाज़ार में भारी गिरावट आई लेकिन चौदह वित्तीय संस्थानों ने मिलकर इसे बचा लिया',
    5,
    10
  );
  assert.ok(beats.length >= 2, `Expected >= 2 natural beats, got: ${JSON.stringify(beats)}`);
  assert.ok(
    !beats.some((b) => /\s(?:चौदह|एक|ऐसे)$/u.test(b.trim())),
    `Should not end a beat with a dangling modifier, got: ${JSON.stringify(beats)}`
  );
  assert.ok(
    beats.some((b) => b.trim().startsWith('लेकिन')),
    `Expected clean split before 'लेकिन', got: ${JSON.stringify(beats)}`
  );
});

test('formatCompactSourceLabel cleanly shortens verbose institutional citations without dangling connectors', () => {
  const ltcm = formatCompactSourceLabel(
    'central_bank_record',
    "Federal Reserve History & President's Working Group on Financial Markets / GAO Report",
    true,
    40
  );
  assert.equal(ltcm, 'Federal Reserve History & GAO');
  assert.ok(!/President'?s$/i.test(ltcm));
  assert.ok(!/[&,\-–—]$/.test(ltcm));

  const harshad = formatCompactSourceLabel(
    'investigative_report',
    'Reserve Bank of India / Joint Parliamentary Committee (1992)',
    true,
    40
  );
  assert.equal(harshad, 'Reserve Bank of India & JPC Report');

  const shortSimple = formatCompactSourceLabel('historical_archive', 'SEC Filing 2001', true, 40);
  assert.equal(shortSimple, 'SEC Filing 2001');
});
