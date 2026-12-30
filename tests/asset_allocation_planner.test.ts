import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp, { type OverlayOptions } from 'sharp';
import {
  allocateBeatAssetsForScene,
  auditVisualTimeline,
  buildBlueprintPreGenAssetSummary,
  computeEpisodeAssetBudget,
  evaluateSingleHoldStatus,
  formatAssetAuditMarkdown,
} from '../src/shared/assetAllocationPlanner';
import { evaluateScriptImageReadiness } from '../src/shared/storyImageReadiness';
import { auditContactSheetTiles, runPreRenderAutoQaGate } from '../src/server/engines/mb_auto_qa_gate';
import { computeDynamicVisualBeats } from '../src/server/engines/mb_render_plan';
import type { MBScriptBlueprint, MBVisualAssetRecord } from '../src/shared/mbRahasyaTypes';

test('computeEpisodeAssetBudget scales accurately for 5m, 7m, 9m, and 12m runtimes', () => {
  const b5 = computeEpisodeAssetBudget(300);
  assert.ok(b5.estimatedBeatsMin >= 65 && b5.estimatedBeatsMax <= 80, `5m beats: ${b5.estimatedBeatsMin}-${b5.estimatedBeatsMax}`);
  assert.equal(b5.brollReuseCap, 2);
  assert.equal(b5.canvasReuseCap, 3);
  assert.ok(b5.safeGapMinSec >= 60);

  const b7 = computeEpisodeAssetBudget(420);
  assert.ok(b7.estimatedBeatsMin >= 90 && b7.estimatedBeatsMax <= 115, `7m beats: ${b7.estimatedBeatsMin}-${b7.estimatedBeatsMax}`);
  assert.ok(b7.distinctAssetTargetMin >= 55 && b7.distinctAssetTargetMax <= 72);

  const b9 = computeEpisodeAssetBudget(540);
  assert.ok(b9.estimatedBeatsMin >= 115 && b9.estimatedBeatsMax <= 145, `9m beats: ${b9.estimatedBeatsMin}-${b9.estimatedBeatsMax}`);
  assert.ok(b9.safeGapMinSec >= 100, `Expected 9m safe gap >=100s, got ${b9.safeGapMinSec}`);
  assert.equal(b9.brollReuseCap, 2);
  assert.equal(b9.canvasReuseCap, 3);

  const b12 = computeEpisodeAssetBudget(720);
  assert.ok(b12.estimatedBeatsMin >= 158 && b12.estimatedBeatsMax <= 192, `12m beats: ${b12.estimatedBeatsMin}-${b12.estimatedBeatsMax}`);
  assert.ok(b12.distinctAssetTargetMin >= 95);
});

test('evaluateSingleHoldStatus enforces Safe / Warning / Avoid bands', () => {
  assert.equal(evaluateSingleHoldStatus(3.2), 'Safe');
  assert.equal(evaluateSingleHoldStatus(5.0), 'Safe');
  assert.equal(evaluateSingleHoldStatus(6.4), 'Warning');
  assert.equal(evaluateSingleHoldStatus(8.0), 'Warning');
  assert.equal(evaluateSingleHoldStatus(10.5), 'Avoid');
});

test('auditVisualTimeline flags back-to-back repeats, short gaps, motion-only rescues, cap violations, and missing canvas deltas', () => {
  const report = auditVisualTimeline(
    [
      { sceneIndex: 1, actId: 'act_1', startSec: 0, durationSec: 4.0, assetId: 'broll_a', assetType: 'broll_ai' },
      // Back-to-back + crop/zoom only
      { sceneIndex: 1, actId: 'act_1', startSec: 4.0, durationSec: 4.0, assetId: 'broll_a', assetType: 'broll_ai', cropOrZoomOnly: true },
      // 11s Avoid hold
      { sceneIndex: 2, actId: 'act_1', startSec: 8.0, durationSec: 11.0, assetId: 'broll_b', assetType: 'broll_ai' },
      // Ledger canvas initial + separator + repeat WITHOUT updated delta
      { sceneIndex: 3, actId: 'act_2', startSec: 19.0, durationSec: 4.2, assetId: 'ledger_01', assetType: 'ledger_canvas', onScreenDelta: 'Initial 40% share' },
      { sceneIndex: 3, actId: 'act_2', startSec: 80.0, durationSec: 4.0, assetId: 'broll_c', assetType: 'broll_ai' },
      { sceneIndex: 4, actId: 'act_2', startSec: 150.0, durationSec: 4.0, assetId: 'ledger_01', assetType: 'ledger_canvas', onScreenDelta: 'Initial 40% share' },
      { sceneIndex: 5, actId: 'act_3', startSec: 230.0, durationSec: 4.0, assetId: 'broll_d', assetType: 'broll_ai' },
      // Ledger canvas 3rd appearance WITH updated delta (allowed by cap 3×)
      { sceneIndex: 6, actId: 'act_3', startSec: 320.0, durationSec: 4.0, assetId: 'ledger_01', assetType: 'ledger_canvas', onScreenDelta: 'Updated 3% crash' },
      // B-roll 3rd appearance (exceeds cap 2×)
      { sceneIndex: 7, actId: 'act_3', startSec: 420.0, durationSec: 4.0, assetId: 'broll_a', assetType: 'broll_ai' },
    ],
    540
  );

  assert.equal(report.summary.holdAvoidCount, 1);
  assert.equal(report.summary.backToBackRepeats, 1);
  assert.equal(report.summary.motionOnlyRescuesFlagged, 1);
  assert.equal(report.summary.missingDeltaCanvasRepeats, 1);
  assert.equal(report.summary.reuseViolations, 1);
  assert.ok(report.swapRecommendations.length >= 4);

  const md = formatAssetAuditMarkdown(report);
  assert.match(md, /### 1\. Episode Asset Budget/);
  assert.match(md, /### 2\. Visual Timeline Audit/);
  assert.match(md, /### 3\. Swap Recommendations/);
  assert.match(md, /\| Beat # \| Timestamp \| Duration \(s\) \| Asset ID \| Asset Type \| Hold Status \|/);
});

test('allocateBeatAssetsForScene interleaves SVG canvas resets instead of ping-ponging B-roll back-to-back', () => {
  const usage = new Map<string, { count: number; lastEndSec: number; lastActId: string }>();
  const allocated = allocateBeatAssetsForScene({
    beatCount: 4,
    beatStartTimesSec: [0, 4, 8, 12],
    beatDurationsSec: [4, 4, 4, 4],
    sceneIndex: 1,
    actId: 'act_1',
    candidates: [
      { id: 'shot_a', assetType: 'broll_ai', streamIndex: 0, isPrimary: true },
      { id: 'shot_b', assetType: 'broll_ai', streamIndex: 1 },
      { id: 'canvas_1', assetType: 'ledger_canvas', streamIndex: -1, reuseGroupId: 'ledger_01' },
      { id: 'card_1', assetType: 'data_card', streamIndex: -1, reuseGroupId: 'data_01' },
    ],
    runtimeSec: 300,
    priorUsage: usage,
    lastAssetId: null,
  });

  assert.equal(allocated.length, 4);
  assert.equal(new Set(allocated.map((a) => a.id)).size, 4, 'Should use 4 distinct beats with zero back-to-back repeats');
});

test('evaluateScriptImageReadiness supports variable-length shots[] and skips SVG/callback slots', () => {
  const available = new Set(['fin_gen_s1_sc01_a', 'fin_gen_s1_sc01_c']);
  const readiness = evaluateScriptImageReadiness(
    {
      scenes: [
        {
          sceneIndex: 1,
          label: 'Hook',
          role: 'hook',
          hookShift: false,
          durationSec: 20,
          narrationLine: 'test',
          onScreenCaption: 'test',
          captionHighlightWords: [],
          characters: [],
          shotType: 'establishing_wide',
          cameraMotion: 'slow_push',
          transition: 'fade',
          moodTheme: 'wallstreet_obsidian',
          cropPreset: 'full',
          imageAssetKey: 'fin_gen_s1_sc01_a',
          imagePrompt: 'phone contrast',
          shots: [
            { slot: 'A', assetType: 'broll_ai', imageAssetKey: 'fin_gen_s1_sc01_a' },
            { slot: 'B', assetType: 'ledger_canvas', reuseGroupId: 'ledger_1', onScreenDelta: '40% peak' },
            { slot: 'C', assetType: 'broll_ai', imageAssetKey: 'fin_gen_s1_sc01_c' },
            { slot: 'D', assetType: 'data_card', onScreenDelta: '3% share' },
            { slot: 'E', assetType: 'signature_anchor', assetRef: 'fin_gen_s1_sc01_a', onScreenDelta: 'Callback' },
          ],
        },
      ],
    },
    available,
    { scriptId: 1 }
  );

  assert.equal(readiness.totalShots, 2, 'Only AI-generated shots A and C should count toward image readiness');
  assert.equal(readiness.readyShots, 2);
  assert.equal(readiness.canRenderVideo, true);

  const summary = buildBlueprintPreGenAssetSummary({
    durationSec: 540,
    scenes: [
      {
        sceneIndex: 1,
        label: 'Hook',
        role: 'hook',
        hookShift: false,
        durationSec: 540,
        narrationLine: 'test',
        onScreenCaption: 'test',
        captionHighlightWords: [],
        characters: [],
        shotType: 'establishing_wide',
        cameraMotion: 'slow_push',
        transition: 'fade',
        moodTheme: 'wallstreet_obsidian',
        cropPreset: 'full',
        imageAssetKey: 'fin_gen_s1_sc01_a',
        imagePrompt: 'phone contrast',
        shots: [
          { slot: 'A', assetType: 'broll_ai', imageAssetKey: 'fin_gen_s1_sc01_a' },
          { slot: 'B', assetType: 'ledger_canvas', reuseGroupId: 'ledger_1', onScreenDelta: '40% peak' },
        ],
      },
    ],
  });
  assert.ok(summary.shortfallNote && summary.shortfallNote.includes('currently 2'), 'Should report distinct asset shortfall for 9m video');
});

test('auditContactSheetTiles flags any silhouette appearing >2× in a 4×3 grid and passes diverse grids', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-audit-'));
  try {
    const cellW = 160;
    const cellH = 90;
    const pad = 6;
    const cols = 4;
    const rows = 3;
    const sheetW = pad + cols * (cellW + pad);
    const sheetH = pad + rows * (cellH + pad);

    const makePatternTile = async (idx: number): Promise<Buffer> => {
      const svg =
        idx === 99
          ? `<svg width="${cellW}" height="${cellH}" xmlns="http://www.w3.org/2000/svg"><rect width="${cellW}" height="${cellH}" fill="#102030"/><circle cx="38" cy="45" r="28" fill="#f5c451"/><rect x="86" y="18" width="52" height="54" fill="#d94e4e"/></svg>`
          : `<svg width="${cellW}" height="${cellH}" xmlns="http://www.w3.org/2000/svg"><rect width="${cellW}" height="${cellH}" fill="#${((idx * 37) % 200 + 20).toString(16).padStart(2, '0')}${((idx * 71) % 200 + 20).toString(16).padStart(2, '0')}${((idx * 53) % 200 + 20).toString(16).padStart(2, '0')}"/><rect x="${(idx * 17) % 90}" y="${(idx * 11) % 45}" width="48" height="32" fill="#ffffff" opacity="0.85"/><line x1="0" y1="${idx * 7}" x2="${cellW}" y2="${cellH - idx * 5}" stroke="#000000" stroke-width="6"/></svg>`;
      return sharp(Buffer.from(svg)).png().toBuffer();
    };

    const dupSheetPath = path.join(tmpDir, 'dup_sheet.jpg');
    const composites: OverlayOptions[] = [];
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const isDup = i === 1 || i === 4 || i === 9;
      composites.push({
        input: await makePatternTile(isDup ? 99 : i + 1),
        left: pad + c * (cellW + pad),
        top: pad + r * (cellH + pad),
      });
    }
    await sharp({
      create: { width: sheetW, height: sheetH, channels: 3, background: { r: 11, g: 22, b: 18 } },
    })
      .composite(composites)
      .jpeg({ quality: 92 })
      .toFile(dupSheetPath);

    const dupResult = await auditContactSheetTiles(dupSheetPath, { cols: 4, rows: 3, paddingPx: pad });
    assert.equal(dupResult.totalTiles, 12);
    assert.ok(dupResult.maxClusterCount >= 3, `Expected cluster >=3, got ${dupResult.maxClusterCount}`);
    assert.ok(dupResult.flaggedClusters.length >= 1);
    assert.match(dupResult.warnings[0], /appears 3× in 4×3 contact sheet/);

    // Verify clean diverse grid passes with 0 flagged clusters
    const cleanSheetPath = path.join(tmpDir, 'clean_sheet.jpg');
    const cleanComposites: OverlayOptions[] = [];
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      cleanComposites.push({
        input: await makePatternTile(i + 2),
        left: pad + c * (cellW + pad),
        top: pad + r * (cellH + pad),
      });
    }
    await sharp({
      create: { width: sheetW, height: sheetH, channels: 3, background: { r: 11, g: 22, b: 18 } },
    })
      .composite(cleanComposites)
      .jpeg({ quality: 92 })
      .toFile(cleanSheetPath);

    const cleanResult = await auditContactSheetTiles(cleanSheetPath, { cols: 4, rows: 3, paddingPx: pad });
    assert.equal(cleanResult.totalTiles, 12);
    assert.equal(cleanResult.flaggedClusters.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runPreRenderAutoQaGate & evaluateScriptImageReadiness handle v2 scenes whose Slot A is ledger_canvas or pure SVG without missing_flux_asset', () => {
  const mkAsset = (id: number, key: string, sceneIndex: number, slot: string): MBVisualAssetRecord => ({
    id,
    assetKey: key,
    title: key,
    epic: 'india',
    characters: ['middle_class_family'],
    moodTags: ['wallstreet_obsidian'],
    shotType: 'establishing_wide',
    source: 'uploaded',
    mimeType: 'image/png',
    width: 1920,
    height: 1080,
    imageUrl: `/api/v1/mb/assets/${id}/image`,
    scriptId: 69,
    storyId: 69,
    sceneIndex,
    imageSlot: slot,
    promptText: 'editorial finance photo',
    createdAt: new Date().toISOString(),
  });

  const assets: MBVisualAssetRecord[] = [
    mkAsset(101, 'fin_gen_s69_sc01_a', 1, 'A'),
    mkAsset(102, 'fin_gen_s69_sc03_b', 3, 'B'),
    mkAsset(103, 'fin_gen_s69_sc03_c', 3, 'C'),
    mkAsset(104, 'fin_gen_s69_sc03_d', 3, 'D'),
  ];
  const availKeys = new Set(assets.map((a) => a.assetKey));

  const bp: MBScriptBlueprint = {
    title: 'Credit Card Minimum Due Trap',
    epic: 'india',
    pillar: 'middle_class_money',
    themeId: 'wallstreet_obsidian',
    hookMood: 'question',
    durationSec: 120,
    sourceType: 'central_bank_record',
    sourceRef: 'RBI Credit Card Data',
    language: 'hi',
    artStyle: 'cinematic_documentary',
    characters: ['middle_class_family'],
    hooks: [{ index: 0, label: 'Hook', mood: 'question', spokenLine: 'क्रेडिट कार्ड का मिनिमम ड्यू जाल', onScreenText: 'मिनिमम ड्यू जाल', highlightWords: [] }],
    selectedHookIndex: 0,
    ctaLoopLine: 'पूरी गणित समझें।',
    conceptBreakdownHi: 'क्रेडिट कार्ड ब्याज का चक्रव्यूह',
    hashtags: ['#FinanceKiFiles'],
    youtubeTags: ['credit card'],
    seoTitle: 'Credit Card Minimum Due Trap',
    seoDescription: 'Credit Card Minimum Due Trap',
    generator: 'curated_vault',
    scenes: [
      {
        sceneIndex: 0,
        label: 'Hook',
        role: 'hook',
        hookShift: false,
        durationSec: 12,
        narrationLine: 'क्रेडिट कार्ड का मिनिमम ड्यू जाल',
        onScreenCaption: 'मिनिमम ड्यू जाल',
        captionHighlightWords: [],
        characters: ['middle_class_family'],
        shotType: 'hero_portrait',
        cameraMotion: 'slow_push',
        transition: 'fade',
        moodTheme: 'wallstreet_obsidian',
        cropPreset: 'full',
        imageAssetKey: 'fin_gen_s69_sc01_a',
        imagePrompt: 'Credit card statement',
        shots: [{ slot: 'A', assetType: 'broll_ai', imageAssetKey: 'fin_gen_s69_sc01_a' }],
      },
      {
        // Scene with all SVG cards (0 AI shots)
        sceneIndex: 1,
        label: 'Rate Math',
        role: 'setup',
        hookShift: false,
        durationSec: 10,
        narrationLine: 'ब्याज दर 42% सालाना होती है।',
        onScreenCaption: '42% सालाना ब्याज',
        captionHighlightWords: [],
        characters: ['middle_class_family'],
        shotType: 'artifact_detail',
        cameraMotion: 'slow_push',
        transition: 'fade',
        moodTheme: 'wallstreet_obsidian',
        cropPreset: 'full',
        imageAssetKey: '',
        imagePrompt: '',
        shots: [
          { slot: 'A', assetType: 'ledger_canvas', reuseGroupId: 'cc_ledger', onScreenDelta: '42% APR' },
          { slot: 'B', assetType: 'data_card', onScreenDelta: '₹42,000 ब्याज' },
        ],
      },
      {
        // Mirrors exact Scene 3 of story_69: Slot A = ledger_canvas (imageAssetKey: ''), Slots B/C/D = Flux PNGs
        sceneIndex: 2,
        label: 'Minimum Due Breakdown',
        role: 'reveal',
        hookShift: false,
        durationSec: 14,
        narrationLine: '₹1 लाख का बिल 5% मिनिमम ड्यू पर 12 साल चलता है।',
        onScreenCaption: '12 साल का जाल',
        captionHighlightWords: [],
        characters: ['middle_class_family'],
        shotType: 'dramatic_closeup',
        cameraMotion: 'zoom_in_punch',
        transition: 'fade',
        moodTheme: 'wallstreet_obsidian',
        cropPreset: 'full',
        imageAssetKey: '',
        imagePrompt: '',
        shots: [
          { slot: 'A', assetType: 'ledger_canvas', reuseGroupId: 'cc_ledger', onScreenDelta: '5% Minimum Due' },
          { slot: 'B', assetType: 'broll_ai', imageAssetKey: 'fin_gen_s69_sc03_b' },
          { slot: 'C', assetType: 'broll_ai', imageAssetKey: 'fin_gen_s69_sc03_c' },
          { slot: 'D', assetType: 'broll_ai', imageAssetKey: 'fin_gen_s69_sc03_d' },
        ],
      },
    ],
  };

  const readiness = evaluateScriptImageReadiness(bp, availKeys, { scriptId: 69 });
  assert.equal(readiness.totalShots, 4);
  assert.equal(readiness.readyShots, 4);
  assert.equal(readiness.canRenderVideo, true);

  const qa = runPreRenderAutoQaGate(bp, assets, { scriptId: 69 });
  assert.equal(qa.missingRequiredAssets.length, 0, `Unexpected missingRequiredAssets: ${qa.missingRequiredAssets.join(', ')}`);
  assert.ok(!qa.warnings.some((w) => w.startsWith('missing_flux_asset:')), `Unexpected missing_flux_asset warning: ${qa.warnings.join(', ')}`);
  assert.equal(qa.scenes[2].imageAssetKey, 'fin_gen_s69_sc03_b');
  assert.equal(qa.scenes[2].secondaryImageAssetKey, 'fin_gen_s69_sc03_c');
  assert.equal(qa.scenes[2].shots?.length, 4);
  assert.equal(qa.scenes[2].shots?.[3]?.imageAssetKey, 'fin_gen_s69_sc03_d');
});

test('computeDynamicVisualBeats scales beat count for multi-shot scenes while keeping every beat >= 2.0s (60 frames)', () => {
  const fps = 30;
  const beats = computeDynamicVisualBeats({
    totalFrames: 300, // 10s
    fps,
    desiredShotCount: 4,
    hasSecondaryAsset: true,
  });
  assert.equal(beats.length, 4);
  assert.equal(beats.reduce((s, b) => s + b.frames, 0), 300);
  for (const b of beats) {
    assert.ok(b.frames >= fps * 2, `Beat frames ${b.frames} must stay >= ${fps * 2} for Ken Burns zero-drift`);
  }
});
