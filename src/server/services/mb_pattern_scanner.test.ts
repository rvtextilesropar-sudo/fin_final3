import assert from 'node:assert/strict';
import test from 'node:test';
import type { MBScriptBlueprint } from '../../shared/mbRahasyaTypes';
import { computePatternDivergenceReport, type ScannerInputScript } from './mb_pattern_scanner';

function makeBlueprint(idx: number, dupPrompt = false): MBScriptBlueprint {
  return {
    epic: 'empires',
    pillar: 'money_psychology',
    themeId: 'wallstreet_obsidian',
    title: `Story ${idx}`,
    titleHinglish: `Story ${idx}`,
    language: 'hi',
    aspectRatio: '16:9',
    ctaLoopLine: `Subscribe for episode ${idx} insights.`,
    hooks: [],
    scenes: [
      {
        sceneIndex: 0,
        role: 'hook',
        label: 'Hook',
        narrationLine: `Hook line ${idx}`,
        onScreenCaption: `Hook ${idx}`,
        imageAssetKey: `fin_gen_s${idx}_sc01_a`,
        secondaryImageAssetKey: `fin_gen_s${idx}_sc01_b`,
        secondaryImagePrompt: dupPrompt
          ? 'minimalist conceptual still-life of a sleek dark glass hourglass and folded wallet on stone'
          : `distinct visual beat ${idx} dark obsidian architecture at dusk`,
        transition: 'fade',
        cameraMotion: 'zoom_in',
        hookShift: false,
        durationSec: 6,
      },
    ],
  } as unknown as MBScriptBlueprint;
}

test('computePatternDivergenceReport flags BGM dominance and identical outro end cards as high risk', () => {
  const templates = ['tmpl_1', 'tmpl_2', 'tmpl_3', 'tmpl_4', 'tmpl_5'];
  const scripts: ScannerInputScript[] = templates.map((tid, idx) => ({
    scriptId: idx + 1,
    title: `Story ${idx + 1}`,
    epic: 'empires',
    pillar: 'money_psychology',
    voiceProvider: 'edge_neural_madhur',
    blueprint: makeBlueprint(idx + 1, idx < 3),
    renderJobId: `job_${idx + 1}`,
    report: {
      renderTemplateId: tid,
      bgmTrackFile: idx < 4 ? 'bgm_01_crisis_crash_tension.mp3' : 'bgm_03_empires.mp3',
      bgmStartOffsetSec: 0,
      outroVariant: 'classic_vault',
      outroDurationSec: 3.2,
      durationSec: 72 + idx * 3,
      sceneCount: 8,
    },
  }));

  const report = computePatternDivergenceReport({
    scripts,
    assetHashes: scripts.map((s, idx) => ({
      assetKey: `fin_gen_s${idx + 1}_sc01_a`,
      sha256: `hash_${idx + 1}`,
      isBuiltin: false,
    })),
  });

  assert.equal(report.riskLevel, 'high');
  assert.ok(report.alerts.some((a) => a.id === 'bgm_track_dominance'));
  assert.ok(report.alerts.some((a) => a.id === 'identical_outro_card'));
  assert.equal(report.dimensions.visualUniqueness.duplicatePromptCount, 2);
});

test('computePatternDivergenceReport scores fully diversified renders as low risk', () => {
  const scripts: ScannerInputScript[] = Array.from({ length: 6 }, (_, idx) => ({
    scriptId: idx + 1,
    title: `Diverse Story ${idx + 1}`,
    epic: idx % 2 === 0 ? 'empires' : 'india',
    pillar: 'money_psychology',
    voiceProvider: idx % 2 === 0 ? 'edge_neural_madhur' : 'edge_neural_swara',
    blueprint: makeBlueprint(idx + 1, false),
    renderJobId: `job_ok_${idx + 1}`,
    report: {
      renderTemplateId: ['obsidian_dossier', 'emerald_sheet', 'dalal_midnight', 'warm_parchment', 'ivory_minimal', 'cobalt_terminal'][idx],
      bgmTrackFile: `bgm_0${idx + 1}.mp3`,
      bgmStartOffsetSec: 4.5 + idx * 5.2,
      outroVariant: ['classic_vault', 'split_accent_band', 'editorial_framed_card', 'minimal_cinematic', 'spotlight_emblem', 'classic_vault'][idx],
      outroDurationSec: Number((2.6 + idx * 0.2).toFixed(2)),
      durationSec: 60 + idx * 8,
      sceneCount: 7 + (idx % 3),
    },
  }));

  const report = computePatternDivergenceReport({
    scripts,
    assetHashes: scripts.map((s, idx) => ({
      assetKey: `fin_gen_s${idx + 1}_sc01_a`,
      sha256: `unique_hash_${idx + 1}`,
      isBuiltin: false,
    })),
  });

  assert.equal(report.riskLevel, 'low');
  assert.ok(report.divergenceScore >= 85, `Expected score >= 85, got ${report.divergenceScore}`);
  assert.equal(report.alerts.length, 0);
});
