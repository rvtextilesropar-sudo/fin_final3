import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateScriptImageReadiness,
  formatImagePendingRenderError,
} from './storyImageReadiness';

test('evaluateScriptImageReadiness returns ready when all scenes have distinct custom/flux shots', () => {
  const report = evaluateScriptImageReadiness({
    scenes: [
      { sceneIndex: 0, label: 'Hook', role: 'hook', durationSec: 10, narrationLine: 'a', onScreenCaption: 'a', characters: [], shotType: 'hero_portrait', cameraMotion: 'slow_push', transition: 'dissolve', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 1', imageAssetKey: 'fin_gen_s1_sc01_a', secondaryImageAssetKey: 'fin_gen_s1_sc01_b' },
      { sceneIndex: 1, label: 'Body', role: 'setup', durationSec: 10, narrationLine: 'b', onScreenCaption: 'b', characters: [], shotType: 'establishing_wide', cameraMotion: 'pan_left', transition: 'dissolve', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 2', imageAssetKey: 'fin_gen_s1_sc02_a', secondaryImageAssetKey: 'fin_gen_s1_sc02_b' },
    ],
    thumbnailConcept: {
      visualScene: 'x',
      headlineHi: 'x',
      headlineHinglish: 'x',
      emotionCue: 'x',
      colorScheme: 'x',
      imageAssetKey: 'fin_gen_s1_thumb',
    },
  });

  assert.equal(report.status, 'ready');
  assert.equal(report.canRenderVideo, true);
  assert.equal(report.readyShots, 4);
  assert.equal(report.pendingShots, 0);
  assert.equal(report.hasThumbnailGenerated, true);
});

test('evaluateScriptImageReadiness flags fin_builtin_* placeholders and missing planned Shot B as pending/partial', () => {
  const report = evaluateScriptImageReadiness({
    scenes: [
      { sceneIndex: 0, label: 'Hook', role: 'hook', durationSec: 10, narrationLine: 'a', onScreenCaption: 'a', characters: [], shotType: 'hero_portrait', cameraMotion: 'slow_push', transition: 'dissolve', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 1', imageAssetKey: 'fin_nokia_01_a', secondaryImageAssetKey: 'fin_builtin_wallstreet_hall' },
      { sceneIndex: 1, label: 'Body', role: 'setup', durationSec: 10, narrationLine: 'b', onScreenCaption: 'b', characters: [], shotType: 'establishing_wide', cameraMotion: 'pan_left', transition: 'dissolve', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 2', secondaryImagePrompt: 'Scene 2 cutaway', imageAssetKey: 'fin_nokia_02_a' },
    ],
  });

  assert.equal(report.status, 'partial');
  assert.equal(report.canRenderVideo, false);
  assert.equal(report.readyShots, 2);
  assert.equal(report.pendingShots, 2);
  assert.deepEqual(report.pendingSceneNumbers, [1, 2]);
  const msg = formatImagePendingRenderError(report, 'Nokia Story');
  assert.match(msg, /Generate all images first/i);
  assert.match(msg, /Scenes 1, 2/);
});

test('evaluateScriptImageReadiness allows valid single-shot scenes without Shot B prompt/key', () => {
  const report = evaluateScriptImageReadiness({
    scenes: [
      { sceneIndex: 0, label: 'Hook', role: 'hook', durationSec: 10, narrationLine: 'a', onScreenCaption: 'a', characters: [], shotType: 'hero_portrait', cameraMotion: 'slow_push', transition: 'dissolve', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 1', imageAssetKey: 'fin_gen_s3_sc01_a' },
    ],
  });

  assert.equal(report.status, 'ready');
  assert.equal(report.canRenderVideo, true);
  assert.equal(report.totalShots, 1);
  assert.equal(report.readyShots, 1);
  assert.equal(report.pendingShots, 0);
});

test('evaluateScriptImageReadiness flags duplicate Shot A == Shot B and missing disk assets', () => {
  const existingKeys = new Set(['fin_gen_s5_sc01_a']);
  const report = evaluateScriptImageReadiness(
    {
      scenes: [
        { sceneIndex: 0, label: 'S1', role: 'hook', durationSec: 10, narrationLine: 'a', onScreenCaption: 'a', characters: [], shotType: 'hero_portrait', cameraMotion: 'slow_push', transition: 'dissolve', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 1', imageAssetKey: 'fin_gen_s5_sc01_a', secondaryImageAssetKey: 'fin_gen_s5_sc01_a' },
        { sceneIndex: 1, label: 'S2', role: 'setup', durationSec: 10, narrationLine: 'b', onScreenCaption: 'b', characters: [], shotType: 'establishing_wide', cameraMotion: 'pan_left', transition: 'dissolve', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 2', imageAssetKey: 'fin_gen_s5_sc02_deleted', secondaryImageAssetKey: 'fin_gen_s5_sc02_b' },
      ],
    },
    existingKeys
  );

  assert.equal(report.status, 'partial');
  assert.equal(report.readyShots, 1);
  assert.equal(report.pendingShots, 3);
  assert.equal(report.canRenderVideo, false);
});

test('evaluateScriptImageReadiness rejects cross-story foreign fin_gen_s* keys and cross-scene duplicates', () => {
  const report = evaluateScriptImageReadiness(
    {
      scenes: [
        { sceneIndex: 0, label: 'S1', role: 'hook', durationSec: 10, narrationLine: 'a', onScreenCaption: 'a', characters: [], shotType: 'hero_portrait', cameraMotion: 'slow_push', transition: 'fade', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 1', imageAssetKey: 'fin_gen_s199_sc01_a', secondaryImageAssetKey: 'fin_gen_s233_sc01_b' },
        { sceneIndex: 1, label: 'S2', role: 'setup', durationSec: 10, narrationLine: 'b', onScreenCaption: 'b', characters: [], shotType: 'establishing_wide', cameraMotion: 'pan_left', transition: 'fade', hookShift: false, captionHighlightWords: [], moodTheme: 'wallstreet_obsidian', cropPreset: 'full', imagePrompt: 'Scene 2', imageAssetKey: 'fin_gen_s233_sc01_b', secondaryImageAssetKey: 'fin_gen_s233_sc02_b' },
      ],
    },
    null,
    { scriptId: 233 }
  );

  assert.equal(report.status, 'partial');
  assert.equal(report.foreignShotCount, 1);
  assert.equal(report.duplicateShotCount, 1);
  assert.equal(report.readyShots, 2);
  assert.equal(report.pendingShots, 2);
  assert.equal(report.canRenderVideo, false);
  const msg = formatImagePendingRenderError(report, 'Buffett Story');
  assert.match(msg, /belong to another story/i);
  assert.match(msg, /duplicate shots/i);
});
