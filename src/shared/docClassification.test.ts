import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyEpicAndPillar,
  hasErrorPronePropPrompt,
  inferConsistentProtagonist,
  isThumbnailPromptSafeTextFree,
  sanitizeImagePromptNoText,
  selectDiverseShotBArchetype,
} from './docClassification';
import { splitCaptionIntoBeats } from './mbRahasyaTypes';

test('classifyEpicAndPillar reclassifies personal finance stories away from crises/market_crashes', () => {
  const res = classifyEpicAndPillar({
    title: 'The Promotion Trap: सैलरी बढ़ने के बाद भी बैंक बैलेंस ख़ाली क्यों रहता है?',
    summary: 'Lifestyle creep silently absorbs every salary raise.',
    currentEpic: 'crises',
    currentPillar: 'market_crashes',
  });
  assert.equal(res.epic, 'empires');
  assert.equal(res.pillar, 'money_psychology');
  assert.equal(res.changed, true);
});

test('classifyEpicAndPillar keeps genuine banking crises in crises/banking_and_currency', () => {
  const res = classifyEpicAndPillar({
    title: 'SVB 2023: 48 घंटों में 209 अरब डॉलर का बैंक कैसे ठप हुआ?',
    summary: 'Bank run and rapid deposit withdrawals collapsed Silicon Valley Bank.',
    currentEpic: 'crises',
    currentPillar: 'banking_and_currency',
  });
  assert.equal(res.epic, 'crises');
  assert.equal(res.pillar, 'banking_and_currency');
  assert.equal(res.changed, false);
});

test('sanitizeImagePromptNoText strips typography and literal episode titles', () => {
  const out = sanitizeImagePromptNoText(
    'Editorial archival documentary composition illustrating The Promotion Trap: Salary badhne ke baad bhi bank balance khaali kyun rehta hai?, crisp typography, bold gold text "FREE"',
    ['The Promotion Trap: Salary badhne ke baad bhi bank balance khaali kyun rehta hai?']
  );
  assert.equal(/typography/i.test(out), false);
  assert.equal(/Promotion Trap/i.test(out), false);
  assert.equal(/FREE/i.test(out), false);
});

test('isThumbnailPromptSafeTextFree blocks prompts containing crisp typography despite zero text suffix', () => {
  const bad =
    'High-contrast thumbnail illustrating The Promotion Trap: Salary badhne, crisp typography, strictly zero text, no logos.';
  assert.equal(isThumbnailPromptSafeTextFree(bad), false);

  const good =
    'High-contrast YouTube documentary thumbnail background photograph, warm studio portrait on right, dark obsidian space on left, strictly zero text, no words, no letters, no logos.';
  assert.equal(isThumbnailPromptSafeTextFree(good), true);
});

test('inferConsistentProtagonist returns locked character descriptor for salaried personal finance', () => {
  const p = inferConsistentProtagonist({
    epic: 'empires',
    title: 'The Promotion Trap',
    summary: 'Lifestyle creep after salary raise.',
    characters: [],
  });
  assert.ok(p && p.includes('Indian salaried professional'));
});

test('selectDiverseShotBArchetype picks varied non-hand cutaways across 45 archetypes and honors episodeSeed', () => {
  const a = selectDiverseShotBArchetype({ label: 'The Raise Illusion' }, 0, 'empires', '1:Story A');
  const b = selectDiverseShotBArchetype({ label: 'Hidden Recurring Costs' }, 1, 'empires', '1:Story A');
  const c = selectDiverseShotBArchetype({ label: 'The 50% Raise Rule' }, 2, 'empires', '1:Story A');
  assert.notEqual(a, b);
  assert.equal(hasErrorPronePropPrompt(a), false);
  assert.equal(hasErrorPronePropPrompt(c), false);
  assert.equal(hasErrorPronePropPrompt('Human hand holding a fountain pen over an uncluttered monthly expense sheet'), true);
  assert.equal(hasErrorPronePropPrompt('Detail shot of car keys resting beside a neat ledger on matte stone'), true);
  assert.equal(hasErrorPronePropPrompt('Tight shot of a pencil underlining a clear business line item on crisp paper'), true);
  assert.equal(hasErrorPronePropPrompt('Close-up human hand neatly stacking plain envelopes into three balanced piles'), true);
  assert.equal(hasErrorPronePropPrompt('Editorial close-up of a dark leather portfolio and matte brass fountain pen on walnut desk'), false);

  // Verify two different episodes with identical scene labels diversify onto different Shot B visuals
  const uniqueAcrossEpisodes = new Set<string>();
  for (let s = 1; s <= 15; s++) {
    const prompt = selectDiverseShotBArchetype({ label: 'Shared Scene Label' }, 1, 'empires', `${s}:Episode ${s}`);
    assert.equal(hasErrorPronePropPrompt(prompt), false, `Pool prompt must avoid error-prone props: ${prompt}`);
    uniqueAcrossEpisodes.add(prompt);
  }
  assert.ok(uniqueAcrossEpisodes.size >= 8, `Expected broad Shot B variety across 15 episodes, got ${uniqueAcrossEpisodes.size}`);
});

test('splitCaptionIntoBeats merges tiny 2-3 word orphan fragments cleanly', () => {
  const beats = splitCaptionIntoBeats(
    'महँगी गाड़ी या बड़ा घर सिर्फ़ एक बार की ख़रीद नहीं होती, उनके साथ बीमा रखरखाव और ईएमआई का स्थायी बोझ जुड़ जाता है।',
    6,
    12
  );
  const hasTiny = beats.some((b) => b.split(/\s+/).filter(Boolean).length <= 2 && beats.length > 1);
  assert.equal(hasTiny, false);
});

test('classifyEpicAndPillar ignores bare default, bare संकट, and bare 2008 in non-crisis stories', () => {
  const autoSave = classifyEpicAndPillar({
    title: 'Zero-Willpower Saving System: The Default Power',
    summary: 'Automating your monthly savings beats relying on willpower.',
    scenes: [{ label: 'The Default Power', narrationLine: 'Set default auto-saving transfer on payday.', onScreenCaption: 'Default power' }],
    currentEpic: 'crises',
    currentPillar: 'market_crashes',
  });
  assert.equal(autoSave.epic, 'empires');
  assert.equal(autoSave.pillar, 'money_psychology');

  const emergencyFund = classifyEpicAndPillar({
    title: '6-Month Emergency Fund: नौकरी जाने पर शांति से जीने का रास्ता',
    summary: 'संकट के समय 6 महीने की बचत आपको कर्ज़ से बचाती है।',
    currentEpic: 'crises',
    currentPillar: 'market_crashes',
  });
  assert.equal(emergencyFund.epic, 'empires');
  assert.equal(emergencyFund.pillar, 'middle_class_money');

  const nokia = classifyEpicAndPillar({
    title: 'Nokia Fall 2013',
    summary: 'Even in 2008 Nokia led market share before iPhone and Android reshaped mobile.',
    currentEpic: 'empires',
    currentPillar: 'corporate_wars',
  });
  assert.equal(nokia.epic, 'empires');
  assert.equal(nokia.pillar, 'corporate_wars');

  const usBigThree = classifyEpicAndPillar({
    title: 'Coffee vs Big 3 Rule',
    summary: 'US Consumer Expenditure Survey BLS patterns show housing, transport, and food dominate spending.',
    currentEpic: 'india',
    currentPillar: 'money_psychology',
  });
  assert.equal(usBigThree.epic, 'empires');
  assert.equal(usBigThree.pillar, 'money_psychology');
});

test('buildDemoJsonPackage round-trips with clean text-free thumbnail prompts and merged characters', async () => {
  const { buildDemoJsonPackage, parseDocumentaryImportInput } = await import('./documentaryImportExport');
  const { validateMbStory } = await import('./mbVaultQuality');
  const rawJson = buildDemoJsonPackage();
  const parsed = parseDocumentaryImportInput(rawJson, { formatHint: 'json' });
  assert.equal(parsed.scripts.length, 2);
  for (const item of parsed.scripts) {
    const bp = item.blueprint;
    assert.ok(bp.characters && bp.characters.length > 0, `${bp.title} should include characters`);
    assert.equal(
      isThumbnailPromptSafeTextFree(bp.thumbnailConcept?.imagePrompt),
      true,
      `${bp.title} thumbnail prompt must be text-free`
    );
    assert.equal(/typography/i.test(bp.thumbnailConcept?.colorScheme || ''), false);
    const val = validateMbStory({
      storyKey: `demo_${bp.title.slice(0, 12)}`,
      title: bp.title,
      epic: bp.epic,
      sourceRef: bp.sourceRef,
      characters: bp.characters,
      ctaLoopLine: bp.ctaLoopLine,
      defaultHookMood: bp.hookMood,
      hooks: bp.hooks,
      scenes: bp.scenes,
    });
    const missingCharErr = val.issues.find((i) => i.code === 'missing_story_character');
    assert.equal(missingCharErr, undefined, `${bp.title} must not have missing_story_character`);
  }
});
