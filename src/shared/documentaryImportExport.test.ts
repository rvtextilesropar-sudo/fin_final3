import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_JSON_SCHEMA_VERSION,
  MAX_IMPORT_BATCH_STORIES,
  buildDemoJsonPackage,
  exportBlueprintToJson,
  parseDocumentaryImportInput,
} from './documentaryImportExport';
import { isThumbnailPromptSafeTextFree } from './docClassification';

function makeMinimalScene(idx: number, narration: string, extra: Record<string, unknown> = {}) {
  return {
    sceneNumber: idx,
    beat: idx === 1 ? 'hook' : 'evidence',
    narrationDevanagari: narration,
    narrationHinglish: narration,
    durationSec: 18,
    imagePrompt: `Editorial financial documentary wide shot for scene ${idx}, realistic lighting, strictly zero text, no words, no letters, no logos.`,
    secondaryImagePrompt: `Editorial close-up archival desk shot for scene ${idx}, shallow depth of field, strictly zero text, no words, no letters, no logos.`,
    ...extra,
  };
}

test('demo JSON package stamps schemaVersion and round-trips losslessly with zero errors/warnings', () => {
  const raw = buildDemoJsonPackage();
  const parsed = JSON.parse(raw) as { schemaVersion?: string; stories?: unknown[] };

  assert.equal(parsed.schemaVersion, DEMO_JSON_SCHEMA_VERSION);
  assert.ok(Array.isArray(parsed.stories) && parsed.stories.length >= 2);

  const preview = parseDocumentaryImportInput(raw, { formatHint: 'json' });
  assert.equal(preview.detectedFormat, 'json');
  assert.equal(preview.detectedLayout, 'json_batch');
  assert.equal(preview.errorCount, 0, JSON.stringify(preview.issues));
  assert.equal(preview.warningCount, 0, JSON.stringify(preview.issues));
  assert.equal(preview.duplicateTitlesInBatch, 0);
  assert.equal(preview.scripts.length, parsed.stories.length);

  for (const script of preview.scripts) {
    const bp = script.blueprint;
    assert.ok(bp.scenes.length >= 10, `expected rich demo scenes for ${script.title}`);
    assert.ok(bp.hooks.length >= 2, `expected hooks for ${script.title}`);
    assert.ok(bp.audioBed, `expected audioBed for ${script.title}`);
    assert.ok(bp.audioBed?.moodArcs && Object.keys(bp.audioBed.moodArcs).length > 0);
    assert.ok(bp.compliance?.financialDisclaimerHi);
    assert.ok(bp.compliance?.financialDisclaimerHinglish);
    assert.ok(bp.thumbnailConcept?.imagePrompt, `expected thumbnail prompt for ${script.title}`);
    assert.equal(
      isThumbnailPromptSafeTextFree(bp.thumbnailConcept?.imagePrompt),
      true,
      `thumbnail prompt leaked text cues: ${bp.thumbnailConcept?.imagePrompt}`
    );
    assert.ok(bp.scenes.some((sc) => sc.audioCues && Object.keys(sc.audioCues).length > 0));
    assert.ok(bp.scenes.some((sc) => sc.overlays && Object.keys(sc.overlays).length > 0));
    assert.ok(bp.assetBudgetPolicy, `expected assetBudgetPolicy for ${script.title}`);
    assert.ok(bp.visualStyleAnchor, `expected visualStyleAnchor for ${script.title}`);
    assert.ok(bp.scenes.every((sc) => Array.isArray(sc.shots) && sc.shots.length >= 4), `expected multi-beat shots[] for ${script.title}`);
    assert.ok(bp.scenes.some((sc) => sc.shots?.some((sh) => sh.assetType === 'ledger_canvas' || sh.assetType === 'comparison_card')));
    assert.ok(bp.scenes.some((sc) => sc.shots?.some((sh) => sh.assetType === 'signature_anchor')));
  }
});

test('supports both snake_case and camelCase nested configs and preserves hookShift="false"', () => {
  const payload = {
    schemaVersion: '1.0',
    stories: [
      {
        title: 'इमरजेंसी फंड का असली सच',
        title_hinglish: 'Emergency Fund Ka Asli Sach',
        summary: '2008 और नौकरी जाने के संकट में डिफ़ॉल्ट से बचने के लिए 6 महीने का बजट और सेविंग कैसे बनाएं।',
        epic: 'empires',
        pillar: 'middle_class_money',
        source_ref: 'RBI Household Savings Survey 2024',
        hashtags: ['#MarketCrashes', '#ArchiveHistory', '#PersonalFinance'],
        youtube_tags: ['Market Crashes', 'Archive History', 'Emergency Fund Hindi'],
        thumbnail_concept: {
          headline_hi: 'इमरजेंसी फंड का सच',
          color_scheme: 'Obsidian dark background with warm gold accent',
          image_prompt:
            'Minimalist ceramic piggy bank beside glass savings jar on walnut desk, bold typography saying "Emergency Fund Ka Asli Sach", moody warm lighting',
        },
        audio_bed: {
          target_loudness_lufs: -15.5,
          true_peak_max_dbtp: -1.8,
          bgm_db_under_voice: -22,
          mood_arcs: {
            setup: 'quiet tension strings',
            reveal: 'hopeful warm piano',
          },
        },
        compliance: {
          financial_disclaimer_hi: 'यह केवल शैक्षिक जानकारी है।',
          financial_disclaimer_hinglish: 'Yeh keval shiksha ke liye hai.',
          synthetic_media_disclosure: 'false',
          altered_or_synthetic_label: 'Custom editorial label',
        },
        hooks: [
          {},
          {
            mood: 'question',
            spoken_devanagari: 'अगर कल नौकरी चली जाए तो क्या आपका बैंक खाता 6 महीने चल पाएगा?',
            spoken_hinglish: 'Agar kal naukri chali jaye to kya aapka bank khata 6 mahine chal payega?',
          },
        ],
        scenes: [
          makeMinimalScene(
            1,
            'जब 2008 में दुनिया भर में लोगों की नौकरी पर संकट आया तब जिन परिवारों के पास इमरजेंसी फंड था उन्होंने कर्ज का डिफ़ॉल्ट टाल दिया।',
            {
              role: 'twist',
              hook_shift: 'false',
              audio_cues: {
                bgm_mood: 'tension',
                sfx_triggers: ['subtle_clock_tick', { type: 'whoosh', offset_sec: 3, gain_db: 99 }],
                emphasis_words: ['इमरजेंसी फंड', 'डिफ़ॉल्ट'],
              },
              overlays: {
                lower_thirds: { title: 'घरेलू बचत नियम', source_tag: 'RBI Survey 2024' },
                data_graphic: {
                  title: 'Recommended Reserve',
                  unit: 'Months',
                  data_points: [{ label: 'Salaried', value: 6 }],
                },
              },
            }
          ),
        ],
      },
    ],
  };

  const preview = parseDocumentaryImportInput(JSON.stringify(payload), { formatHint: 'json' });
  assert.equal(preview.errorCount, 0, JSON.stringify(preview.issues));
  assert.equal(preview.scripts.length, 1);

  const bp = preview.scripts[0].blueprint;
  assert.equal(bp.epic, 'empires');
  assert.equal(bp.pillar, 'middle_class_money');
  // Blank {} hook must be skipped
  assert.equal(bp.hooks.length, 1);
  // Stale #MarketCrashes and #ArchiveHistory must always be stripped
  assert.ok(!bp.hashtags.some((h) => /^#(marketcrashes|archivehistory)$/i.test(h)));
  assert.ok(!(bp.youtubeTags || []).some((t) => /^(market crashes|archive history)$/i.test(t)));
  // Audio bed snake_case parsed cleanly
  assert.equal(bp.audioBed?.targetLoudnessLufs, -15.5);
  assert.equal(bp.audioBed?.truePeakMaxDbtp, -1.8);
  assert.equal(bp.audioBed?.bgmDbUnderVoice, -22);
  assert.equal(bp.audioBed?.moodArcs?.setup, 'quiet tension strings');
  // Compliance snake_case and string boolean parsed cleanly
  assert.equal(bp.compliance?.financialDisclaimerHi, 'यह केवल शैक्षिक जानकारी है।');
  assert.equal(bp.compliance?.syntheticMediaDisclosure, false);
  // Scene audio cues & overlays parsed + gainDb clamped + hookShift="false" preserved as false
  const sc = bp.scenes[0];
  assert.equal(sc.hookShift, false);
  assert.equal(sc.audioCues?.bgmMood, 'tension');
  assert.deepEqual(sc.audioCues?.sfxTriggers, [
    { type: 'subtle_clock_tick', offsetSec: 0 },
    { type: 'whoosh', offsetSec: 3, gainDb: 6 },
  ]);
  assert.equal(sc.overlays?.lowerThirds?.title, 'घरेलू बचत नियम');
  assert.equal(sc.overlays?.lowerThirds?.sourceTag, 'RBI Survey 2024');
  assert.equal(sc.overlays?.dataGraphic?.unit, 'Months');
  assert.equal(sc.overlays?.dataGraphic?.dataPoints?.[0]?.value, 6);
  // Thumbnail prompt sanitized of typography/title text leak
  assert.equal(isThumbnailPromptSafeTextFree(bp.thumbnailConcept?.imagePrompt), true);
  assert.ok(preview.issues.some((i) => i.code === 'empty_hook_skipped'));
});

test('ingests a 200-story synthetic batch cleanly, fast, and accurately classified', () => {
  const stories: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 200; i++) {
    const mode = i % 4;
    if (mode === 0) {
      // Empires / wealth psychology / personal finance containing risky words ("default", "2008", "संकट")
      stories.push({
        title: `इमरजेंसी फंड और कर्ज नियम #${i + 1}`,
        summary: '2008 के संकट के बाद परिवारों ने डिफ़ॉल्ट से बचने के लिए 6 महीने की बचत कैसे बनाई।',
        sourceRef: `RBI Household Study ${2020 + (i % 5)}`,
        scenes: [
          makeMinimalScene(1, 'ज्यादातर लोग सैलरी आते ही खर्च कर देते हैं और इमरजेंसी फंड नहीं बनाते।'),
          makeMinimalScene(2, 'एक छोटा बचत नियम किसी भी आर्थिक संकट में डिफ़ॉल्ट से बचा सकता है।'),
        ],
      });
    } else if (mode === 1) {
      // Crises
      stories.push({
        title: `वॉल स्ट्रीट बैंक क्रैश केस स्टडी #${i + 1}`,
        summary: 'लेहमन ब्रदर्स के दिवालिया होने और वैश्विक बाजार क्रैश की पूरी जांच।',
        epic: 'crises',
        pillar: 'market_crashes',
        sourceRef: `SEC Bankruptcy Filing #${i + 1}`,
        scenes: [
          makeMinimalScene(1, 'सितंबर के उस सोमवार सुबह वैश्विक बैंकिंग सिस्टम में भारी गिरावट शुरू हुई।'),
          makeMinimalScene(2, 'अत्यधिक कर्ज और कमजोर जोखिम प्रबंधन ने दिग्गज बैंक को दिवालिया कर दिया।'),
        ],
      });
    } else if (mode === 2) {
      // India corporate / economy
      stories.push({
        title: `भारतीय रुपये और आरबीआई नीति का इतिहास #${i + 1}`,
        summary: 'मुंबई दलाल स्ट्रीट और रिजर्व बैंक ऑफ इंडिया के ऐतिहासिक आर्थिक फैसले।',
        sourceRef: `RBI Annual Report ${2015 + (i % 9)}`,
        scenes: [
          makeMinimalScene(1, 'भारत में विदेशी मुद्रा भंडार और रुपये की स्थिरता पर आरबीआई की कड़ी नजर रहती है।'),
          makeMinimalScene(2, 'ब्याज दरों के हर बदलाव का सीधा असर मुंबई के शेयर बाजार और आम कर्जदारों पर पड़ता है।'),
        ],
      });
    } else {
      // Corporate wars
      stories.push({
        title: `स्मार्टफोन ब्रांड युद्ध और बजट रणनीति #${i + 1}`,
        summary: 'एक दिग्गज मोबाइल कंपनी के पतन और बाजार हिस्सेदारी खोने की कहानी।',
        epic: 'empires',
        pillar: 'corporate_wars',
        sourceRef: `Annual Financial Filing ${2018 + (i % 6)}`,
        scenes: [
          makeMinimalScene(1, 'बड़े कॉर्पोरेट बजट के बावजूद इस कंपनी ने बदलती तकनीक को समय पर नहीं अपनाया।'),
          makeMinimalScene(2, 'सिर्फ तीन साल में इसके प्रतिद्वंद्वी ने पूरा बाजार अपने नाम कर लिया।'),
        ],
      });
    }
  }

  const started = Date.now();
  const preview = parseDocumentaryImportInput(JSON.stringify({ schemaVersion: '1.0', stories }), {
    formatHint: 'json',
  });
  const elapsedMs = Date.now() - started;

  assert.equal(preview.scripts.length, 200);
  assert.equal(preview.errorCount, 0, JSON.stringify(preview.issues.slice(0, 10)));
  assert.equal(preview.duplicateTitlesInBatch, 0);
  assert.ok(elapsedMs < 5000, `200-story batch parse took too long: ${elapsedMs}ms`);

  for (let i = 0; i < 200; i++) {
    const sc = preview.scripts[i];
    const mode = i % 4;
    if (mode === 0) {
      assert.equal(sc.pillar, 'middle_class_money', `story #${i + 1} misclassified as ${sc.epic}/${sc.pillar}`);
    } else if (mode === 1) {
      assert.equal(sc.epic, 'crises', `story #${i + 1} misclassified as ${sc.epic}/${sc.pillar}`);
    } else if (mode === 2) {
      assert.equal(sc.epic, 'india', `story #${i + 1} misclassified as ${sc.epic}/${sc.pillar}`);
    } else {
      assert.equal(sc.pillar, 'corporate_wars', `story #${i + 1} misclassified as ${sc.epic}/${sc.pillar}`);
    }
    if (sc.blueprint.thumbnailConcept?.imagePrompt) {
      assert.equal(isThumbnailPromptSafeTextFree(sc.blueprint.thumbnailConcept.imagePrompt), true);
    }
  }
});

test('catches malformed entries, missing titles, empty narrations, duplicate titles, and >500 batches', () => {
  const malformed = {
    stories: [
      null,
      {
        title: '   ',
        scenes: [makeMinimalScene(1, 'कुछ भी नरेशन यहाँ मौजूद है ताकि केवल टाइटल मिसिंग पकड़ा जाए।')],
      },
      {
        title: 'खाली सीन वाली कहानी',
        scenes: [],
      },
      {
        title: 'खाली नरेशन वाली कहानी',
        scenes: [{ sceneNumber: 1, beat: 'hook', narrationDevanagari: '   ', narrationHinglish: '' }],
      },
      {
        title: 'डुप्लीकेट टेस्ट स्टोरी',
        sourceRef: 'Test Filing A',
        scenes: [makeMinimalScene(1, 'पहली वैध डुप्लीकेट स्टोरी।')],
      },
      {
        title: 'डुप्लीकेट टेस्ट स्टोरी',
        sourceRef: 'Test Filing B',
        scenes: [makeMinimalScene(1, 'दूसरी वैध डुप्लीकेट स्टोरी।')],
      },
    ],
  };

  const preview = parseDocumentaryImportInput(JSON.stringify(malformed), { formatHint: 'json' });
  const codes = new Set(preview.issues.map((i) => i.code));

  assert.ok(preview.errorCount >= 5, `expected >=5 blocking errors, got ${preview.errorCount}`);
  assert.ok(codes.has('invalid_story_object'));
  assert.ok(codes.has('missing_title'));
  assert.ok(codes.has('empty_scenes'));
  assert.ok(codes.has('empty_scene_narration'));
  assert.ok(codes.has('duplicate_title_in_batch'));
  assert.equal(preview.duplicateTitlesInBatch, 1);

  assert.throws(
    () => parseDocumentaryImportInput(JSON.stringify({ stories: [] }), { formatHint: 'json' }),
    /empty|no stories|at least/i
  );

  const overLimit = Array.from({ length: MAX_IMPORT_BATCH_STORIES + 1 }, (_, i) => ({
    title: `Story ${i + 1}`,
    scenes: [makeMinimalScene(1, 'छोटी परीक्षण कहानी का वाक्य।')],
  }));
  const overPreview = parseDocumentaryImportInput(JSON.stringify({ stories: overLimit }), {
    formatHint: 'json',
  });
  assert.ok(overPreview.issues.some((i) => i.code === 'batch_size_exceeded'));
  assert.ok(overPreview.errorCount >= 1);
});

test('parses v2 shots[], skips SVG cards in promptCount, flags missing canvas delta, and round-trips exportBlueprintToJson', () => {
  const v2Payload = {
    schemaVersion: '2.0',
    stories: [
      {
        title: 'एसआईपी और कंपाउंडिंग का 20 साल का गणित',
        titleHinglish: 'SIP Aur Compounding Ka 20 Saal Ka Ganit',
        summary: 'Systematic Investment Plan aur long-term compounding ki sachai.',
        epic: 'india',
        pillar: 'middle_class_money',
        sourceRef: 'AMFI Mutual Fund Historical Data',
        asset_budget_policy: {
          target_avg_beat_sec: 4.0,
          distinct_asset_ratio: 0.6,
          max_broll_reuse: 2,
          max_canvas_reuse: 3,
          min_reuse_gap_ratio: 0.2,
        },
        visual_style_anchor: 'Clean obsidian Indian documentary film look, crisp rim lighting, zero text.',
        scenes: [
          {
            act_id: 'act_1_hook',
            beat_intent: 'MATH',
            label: 'Hook — Small Monthly Saving',
            role: 'hook',
            narrationDevanagari:
              'हर महीने केवल पाँच हज़ार रुपये की बचत बीस साल में एक शांत वित्तीय ताक़त बन जाती है।',
            narrationHinglish: 'Har mahine 5,000 rupaye ki bachat 20 saal mein badi wealth ban jaati hai.',
            shots: [
              {
                slot: 'A',
                asset_type: 'broll_ai',
                target_duration_sec: 4.2,
                image_prompt: 'Calm Indian household desk with steel savings box at dawn, strictly zero text, no logos.',
                reuse_policy: 'once',
              },
              {
                slot: 'B',
                asset_type: 'ledger_canvas',
                target_duration_sec: 4.5,
                reuse_group_id: 'sip_math_sheet',
                on_screen_delta: 'Year 1-10 base SIP accumulation curve',
                reuse_policy: 'cap_3_with_delta',
              },
              {
                slot: 'C',
                asset_type: 'broll_ai',
                target_duration_sec: 4.0,
                image_prompt: 'Warm sunlight over calendar pages turning slowly, crisp typography title overlay, clean frame.',
                reuse_policy: 'once',
              },
            ],
          },
          {
            act_id: 'act_2_mechanics',
            beat_intent: 'COMPARE',
            label: 'Cost Of 5-Year Delay',
            role: 'setup',
            narrationDevanagari:
              'लेकिन अगर आप शुरुआत पाँच साल देर से करते हैं, तो अंतिम कोष लगभग आधा रह सकता है।',
            narrationHinglish: 'Lekin agar aap 5 saal der se start karte hain, toh final fund aadha reh sakta hai.',
            shots: [
              {
                slot: 'A',
                asset_type: 'comparison_card',
                target_duration_sec: 4.8,
                reuse_group_id: 'sip_math_sheet',
                reuse_policy: 'cap_3_with_delta',
              },
              {
                slot: 'B',
                asset_type: 'signature_anchor',
                target_duration_sec: 4.0,
                asset_ref: 'fin_builtin_mumbai_skyline',
                reuse_policy: 'once_callback',
              },
            ],
          },
        ],
      },
    ],
  };

  const preview = parseDocumentaryImportInput(JSON.stringify(v2Payload), { formatHint: 'json' });
  assert.equal(preview.errorCount, 0, JSON.stringify(preview.issues));
  assert.equal(preview.scripts.length, 1);

  const script = preview.scripts[0];
  // Only the 2 broll_ai prompts require AI generation (ledger_canvas, comparison_card, signature_anchor with assetRef are skipped)
  assert.equal(script.promptCount, 2);
  assert.equal(script.blueprint.assetBudgetPolicy?.maxCanvasReuse, 3);
  assert.equal(
    script.blueprint.visualStyleAnchor,
    'Clean obsidian Indian documentary film look, crisp rim lighting, zero text.'
  );
  assert.equal(script.blueprint.scenes[0].actId, 'act_1_hook');
  assert.equal(script.blueprint.scenes[0].beatIntent, 'MATH');
  assert.equal(script.blueprint.scenes[0].shots?.length, 3);
  // Shot C had "crisp typography" sanitized and flagged
  assert.ok(preview.issues.some((i) => i.code === 'sanitized_scene_prompt_text'));
  // Scene 2 Shot A reused reuse_group_id 'sip_math_sheet' without onScreenDelta
  assert.ok(preview.issues.some((i) => i.code === 'missing_canvas_reuse_delta'));

  // Export -> Re-import round-trip preserves v2 shots[], actId, beatIntent, assetBudgetPolicy, and visualStyleAnchor
  const exportedJson = exportBlueprintToJson(script.blueprint);
  const reimported = parseDocumentaryImportInput(exportedJson, { formatHint: 'json' });
  assert.equal(reimported.errorCount, 0);
  const rtBp = reimported.scripts[0].blueprint;
  assert.equal(rtBp.assetBudgetPolicy?.maxCanvasReuse, 3);
  assert.equal(rtBp.visualStyleAnchor, script.blueprint.visualStyleAnchor);
  assert.equal(rtBp.scenes[0].actId, 'act_1_hook');
  assert.equal(rtBp.scenes[0].beatIntent, 'MATH');
  assert.equal(rtBp.scenes[0].shots?.length, 3);
  assert.equal(rtBp.scenes[1].shots?.[1]?.assetType, 'signature_anchor');
  assert.equal(rtBp.scenes[1].shots?.[1]?.assetRef, 'fin_builtin_mumbai_skyline');
});

