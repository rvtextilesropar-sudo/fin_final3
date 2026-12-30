import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  alignCaptionBeatsToWordBoundaries,
  computeCharacterPaintingCoverage,
  inferSceneMoodAndSetting,
  validateMbStory,
} from './mbVaultQuality';
import { MB_CHARACTER_BIBLE } from './mbRahasyaTypes';

describe('mbVaultQuality', () => {
  it('aligns caption beats to real Edge TTS WordBoundary timestamps and trims leading silence', () => {
    const beats = ['एक दो', 'तीन चार'];
    const boundaries = [
      { text: 'एक', offsetSec: 0.24, durationSec: 0.3 },
      { text: 'दो', offsetSec: 0.56, durationSec: 0.3 },
      { text: 'तीन', offsetSec: 1.14, durationSec: 0.4 },
      { text: 'चार', offsetSec: 1.56, durationSec: 0.4 },
    ];
    const aligned = alignCaptionBeatsToWordBoundaries(beats, boundaries, 0.0, 2.2, 0.2);
    assert.equal(aligned.length, 2);
    assert.equal(aligned[0].startSec, 0.0);
    // Second beat should start right at 1.14 - 0.20 = 0.94s
    assert.ok(Math.abs(aligned[1].startSec - 0.94) < 0.02, `expected ~0.94, got ${aligned[1].startSec}`);
    assert.equal(aligned[1].endSec, 2.2);
  });

  it('falls back cleanly to proportional timing when boundaries are absent', () => {
    const aligned = alignCaptionBeatsToWordBoundaries(['एक दो', 'तीन चार'], [], 0, 4);
    assert.equal(aligned.length, 2);
    assert.equal(aligned[0].startSec, 0);
    assert.equal(aligned[0].endSec, 2);
    assert.equal(aligned[1].startSec, 2);
    assert.equal(aligned[1].endSec, 4);
  });

  it('flags hook mismatch, informal CTA, missing story character, and short duration', () => {
    const rep = validateMbStory(
      {
        storyKey: 'test_short',
        title: 'टेस्ट कथा',
        epic: 'mahabharata',
        sourceRef: '',
        characters: ['krishna'],
        ctaLoopLine: 'फॉलो करो',
        defaultHookMood: 'question',
        hooks: [{ mood: 'question', spokenLine: 'क्या श्री कृष्ण जानते थे?' }],
        scenes: [
          {
            role: 'hook',
            narrationLine: 'अलग वाक्य है।',
            characters: ['krishna', 'arjun'],
            imageAssetKey: '',
          },
        ],
      },
      new Set(['mb_builtin_krishna_portrait'])
    );
    const codes = new Set(rep.issues.map((i) => i.code));
    assert.ok(codes.has('empty_source_ref'));
    assert.ok(codes.has('informal_cta'));
    assert.ok(codes.has('hook_scene0_mismatch'));
    assert.ok(codes.has('missing_story_character'));
    assert.ok(codes.has('unpinned_scene_asset'));
    assert.ok(codes.has('duration_under_60s'));
  });

  it('flags unverified financial figures and risky investment advice wording', () => {
    const rep = validateMbStory({
      storyKey: 'test_fin_qa',
      title: '₹4,000 करोड़ का निवेश अवसर',
      epic: 'crises',
      sourceRef: '',
      characters: ['indian_market'],
      ctaLoopLine: 'पूरी जांच के लिए फॉलो करें',
      scenes: [
        {
          role: 'hook',
          narrationLine: 'इसमें ₹4,000 करोड़ का गारंटीड रिटर्न मिलेगा, अभी खरीदें।',
          characters: ['indian_market'],
          imageAssetKey: 'fin_test_1',
        },
      ],
    });
    const codes = new Set(rep.issues.map((i) => i.code));
    assert.ok(codes.has('empty_source_ref'));
    assert.ok(codes.has('unverified_financial_figures'));
    assert.ok(codes.has('risky_financial_advice'));
  });

  it('detects financial-documentary mood and setting tags accurately from narration', () => {
    const analytical = inferSceneMoodAndSetting(
      'आरबीआई की वार्षिक रिपोर्ट और बैलेंस शीट के आंकड़े दिखाते हैं कि बैंक की नीति बदली।',
      'setup'
    );
    assert.ok(analytical.moods.includes('analytical'));
    assert.ok(analytical.settings.includes('bank'));

    const crisis = inferSceneMoodAndSetting(
      '1992 में दलाल स्ट्रीट और शेयर बाज़ार में ₹4,000 करोड़ के घोटाले के बाद बड़ा क्रैश आया।',
      'reveal'
    );
    assert.ok(crisis.moods.includes('crisis'));
    assert.ok(crisis.settings.includes('trading_floor'));
  });

  it('counts dedicated visual assets accurately for current documentary subjects', () => {
    const sample = MB_CHARACTER_BIBLE.slice(0, 3);
    const assets = sample.map((entry, idx) => ({
      assetKey: `fin_builtin_test_${idx}_${entry.id}`,
      characters: [entry.id],
    }));
    const cov = computeCharacterPaintingCoverage(MB_CHARACTER_BIBLE, [], assets);
    assert.equal(cov.dedicatedCount, sample.length);
    assert.equal(cov.missingCount, MB_CHARACTER_BIBLE.length - sample.length);
  });
});
