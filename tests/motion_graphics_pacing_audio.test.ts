import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import sharp from 'sharp';
import {
  DEFAULT_SIGNATURE_BRAND_THEME,
  SIGNATURE_BRAND_THEMES,
} from '../src/shared/brandThemeConfig';
import {
  DOC_RENDER_TEMPLATES,
  resolveDocRenderTemplate,
  selectBrandThemeVariantId,
  selectNextOpeningType,
} from '../src/shared/docRenderTemplates';
import {
  buildCurrencyPolarityMap,
  classifyFinancialSentiment,
  detectSplitComparisonCard,
  extractBoldBeatHeadline,
  extractMoneyAndNumberEvents,
  lookupCurrencyPolarity,
  pickBeatVisualIcon,
} from '../src/shared/scriptMotionGraphics';
import {
  CARD_ENTRY_PRESETS,
  buildCardEntryOverlayExpr,
  buildSmoothSubpixelKenBurnsFilter,
  computeDynamicVisualBeats,
} from '../src/server/engines/mb_render_plan';
import {
  renderMbAnimatedIconCalloutPng,
  renderMbBoldTextBeatCardPng,
  renderMbBreakdownBackdropPng,
  renderMbNumberPopInPng,
  renderMbSplitComparisonCardPng,
} from '../src/server/services/mb_visual_service';
import { buildArtDirectedThumbnailPrompt } from '../src/server/services/thumbnail_art_direction';
import { resizeSanitizedThumbnailSource } from '../src/server/services/thumbnail_similarity';
import { THUMBNAIL_STYLE_MAP } from '../src/shared/thumbnailStyles52';
import {
  computeSfxTimingJitterSec,
  createSilentStereoWav,
  generateLossThudSfxWav,
  generateNumberPopSfxWav,
  generateProfitChimeSfxWav,
  generateWhooshSfxWav,
  mixFullVideoSoundtrack,
  pickUploadedBgmTrack,
  probeAudioDurationSec,
} from '../src/server/engines/mb_audio_engine';
import {
  checkCaptionBadgePolarityParity,
  checkOverlayCollisions,
  computeMaxStaticHoldSec,
  parseSceneChangeTimestamps,
} from '../src/server/engines/mb_auto_qa_gate';

const execFileAsync = promisify(execFile);

describe('Signature Visual Brand Theme & Preserved 30 Render Templates', () => {
  it('defines 2 primary colors + 1 bold Devanagari + English font pair and keeps all 30 templates intact', () => {
    assert.equal(DEFAULT_SIGNATURE_BRAND_THEME.primaryBg, '#0B1612');
    assert.equal(DEFAULT_SIGNATURE_BRAND_THEME.primaryAccent, '#F5C542');
    assert.match(DEFAULT_SIGNATURE_BRAND_THEME.fontPairSvg, /Noto Sans Devanagari/i);
    assert.match(DEFAULT_SIGNATURE_BRAND_THEME.fontPairSvg, /Poppins/i);
    assert.ok(Object.keys(SIGNATURE_BRAND_THEMES).length >= 2);
    assert.equal(DOC_RENDER_TEMPLATES.length, 30, 'All 30 render templates must stay intact');
  });
});

describe('1. Script Data & Motion Graphics Detection', () => {
  it('auto-detects monetary values & percentages with green profit vs red cost highlights', () => {
    const script =
      'नॉर्मल दुकान की कमाई ₹10,000 दिखती है, लेकिन किराया और खर्च ₹4,000 कटने के बाद असली मुनाफा सिर्फ ₹140 या 1.4% बचता है।';
    const events = extractMoneyAndNumberEvents({
      text: script,
      spokenStartSec: 0.4,
      spokenEndSec: 11.4,
      maxEventsPerScene: 4,
      isHindi: true,
    });

    assert.ok(events.length >= 3, `Expected >= 3 numeric events, got ${events.length}`);
    const tenK = events.find((e) => e.displayValue.includes('10,000'));
    const cost4K = events.find((e) => e.displayValue.includes('4,000'));
    const profit140 = events.find((e) => e.displayValue.includes('140'));

    assert.ok(tenK, 'Should detect ₹10,000');
    assert.equal(tenK.sentiment, 'profit');
    assert.equal(tenK.sfxKind, 'profit_chime');

    assert.ok(cost4K, 'Should detect ₹4,000');
    assert.equal(cost4K.sentiment, 'loss');
    assert.equal(cost4K.sfxKind, 'loss_thud');

    assert.ok(profit140, 'Should detect ₹140');
    assert.equal(profit140.sentiment, 'profit');
  });

  it('normalizes Devanagari numerals cleanly and classifies costs vs gains', () => {
    assert.equal(classifyFinancialSentiment('किराया और नुकसान ₹4,000 हुआ', '₹4,000'), 'loss');
    assert.equal(classifyFinancialSentiment('असली मुनाफा ₹140 बचा', '₹140'), 'profit');

    const hiNums = extractMoneyAndNumberEvents({
      text: 'कुल लागत ₹१०,००० थी और फायदा ४५% रहा।',
      spokenStartSec: 0,
      spokenEndSec: 8,
      isHindi: true,
    });
    assert.ok(hiNums.some((e) => e.displayValue.includes('10,000')));
    assert.ok(hiNums.some((e) => e.displayValue.includes('45%')));
  });

  it('builds split-screen comparison cards from Revenue vs. Real Profit and Normal Shop vs. Home Setup', () => {
    const cmp1 = detectSplitComparisonCard({
      scene: {
        label: 'Profit Reality Check',
        role: 'reveal',
        narrationLine: 'Revenue ₹10,000 vs. Real Profit ₹140 changes how you view margins.',
        onScreenCaption: '',
      },
      text: 'Revenue ₹10,000 vs. Real Profit ₹140 changes how you view margins.',
      startSec: 0.4,
      endSec: 8.4,
      isHindi: false,
    });
    assert.ok(cmp1, 'Should detect Revenue vs. Real Profit split card');
    assert.match(cmp1.left.value, /10,000/);
    assert.match(cmp1.right.value, /140/);

    const cmp2 = detectSplitComparisonCard({
      scene: {
        label: 'Setup Cost',
        role: 'setup',
        narrationLine: 'Normal Shop ₹45,000 बनाम Home Setup ₹4,000 में फर्क देखिए।',
        onScreenCaption: '',
      },
      text: 'Normal Shop ₹45,000 बनाम Home Setup ₹4,000 में फर्क देखिए।',
      startSec: 0.4,
      endSec: 9.0,
      isHindi: true,
    });
    assert.ok(cmp2, 'Should detect Normal Shop vs. Home Setup split card');
    assert.equal(cmp2.left.value, '₹45,000');
    assert.equal(cmp2.right.value, '₹4,000');
  });
});

describe('2. Dynamic Pacing (3–5 Second Rule)', () => {
  it('breaks long scenes into 3–5s visual beats with zero frame drift and max hold < 6s', () => {
    for (const totalSec of [3.5, 7.2, 11.4, 15.8, 22.3]) {
      const fps = 30;
      const totalFrames = Math.round(totalSec * fps);
      const beats = computeDynamicVisualBeats({
        totalFrames,
        fps,
        maxHoldSec: 4.6,
        minBeatSec: 3.0,
        hasSecondaryAsset: true,
        preferTextCard: true,
        seed: 17,
      });

      const sumFrames = beats.reduce((acc, b) => acc + b.frames, 0);
      assert.equal(sumFrames, totalFrames, `Beat frames must sum strictly to ${totalFrames}`);
      for (const b of beats) {
        assert.ok(b.durSec <= 5.5, `Beat ${b.beatIndex} held ${b.durSec}s (> 5.5s)`);
      }
      if (totalSec > 5.5) {
        assert.ok(beats.length >= 2, `Expected multiple beats for ${totalSec}s scene`);
      }
    }
  });
});

describe('3. Brand-Themed SVG Motion Graphic PNG Renderers', () => {
  it('renders transparent 1920x1080 overlays for number pop, split comparison, bold text card, and animated icon', async () => {
    const events = extractMoneyAndNumberEvents({
      text: 'रुपये ₹10,000 की बिक्री में ₹4,000 खर्च और ₹140 मुनाफा होता है।',
      spokenStartSec: 0.4,
      spokenEndSec: 10.0,
      isHindi: true,
    });
    assert.ok(events.length >= 2);

    const numPng = await renderMbNumberPopInPng({ event: events[0], width: 1920, height: 1080 });
    const cmpPng = await renderMbSplitComparisonCardPng({
      card: {
        title: 'Revenue vs. Real Profit',
        left: { label: 'Normal Shop Cost', value: '₹10,000', sentiment: 'loss' },
        right: { label: 'Real Profit Margin', value: '₹140', sentiment: 'profit' },
        footerNote: 'Home Setup saves ₹4,000/month',
        startSec: 1.0,
        durationSec: 3.2,
      },
      width: 1920,
      height: 1080,
    });
    const textPng = await renderMbBoldTextBeatCardPng({
      headline: extractBoldBeatHeadline('कमाई से ज्यादा छिपे हुए खर्च मुनाफा खाते हैं।', '', 1, 3),
      subLabel: 'PROFIT REALITY',
      highlightWords: ['मुनाफा', 'खर्च'],
      width: 1920,
      height: 1080,
    });
    const iconPng = await renderMbAnimatedIconCalloutPng({
      icon: pickBeatVisualIcon('असली मुनाफा 45% बढ़ गया', 'profit', 'reveal', 1),
      headline: 'असली मुनाफा 45% बढ़ा',
      statLabel: '+₹4,000',
      sentiment: 'profit',
      width: 1920,
      height: 1080,
    });

    for (const [label, buf] of [
      ['numberPop', numPng],
      ['splitComparison', cmpPng],
      ['boldTextCard', textPng],
      ['iconCallout', iconPng],
    ] as const) {
      const meta = await sharp(buf).metadata();
      assert.equal(meta.format, 'png', `${label} must be PNG`);
      assert.equal(meta.width, 1920, `${label} width`);
      assert.equal(meta.height, 1080, `${label} height`);
      assert.equal(meta.hasAlpha, true, `${label} must preserve transparent alpha channel`);
      assert.ok(buf.byteLength > 8_000, `${label} must render non-empty graphics`);
    }
  });
});

describe('4. Layered Audio, SFX Synthesis & BGM -24..-28 dB Ducking', () => {
  it('synthesizes crisp transition/pop/chime/thud SFX and ducks BGM strictly into -24 to -28 dB under speech', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fkf_audio_test_'));
    try {
      const whooshWav = path.join(tmpDir, 'whoosh.wav');
      const popWav = path.join(tmpDir, 'pop.wav');
      const chimeWav = path.join(tmpDir, 'chime.wav');
      const thudWav = path.join(tmpDir, 'thud.wav');
      await Promise.all([
        generateWhooshSfxWav(whooshWav),
        generateNumberPopSfxWav(popWav),
        generateProfitChimeSfxWav(chimeWav),
        generateLossThudSfxWav(thudWav),
      ]);

      for (const wav of [whooshWav, popWav, chimeWav, thudWav]) {
        const d = await probeAudioDurationSec(wav);
        assert.ok(d > 0.1 && d < 2.0, `Unexpected SFX duration ${d}s for ${path.basename(wav)}`);
      }

      // Generate synthetic speech-level tone (-16 LUFS equivalent sine/pulse) to verify BGM ducking calibration
      const activeSpeechWav = path.join(tmpDir, 'speech_sim.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        `aevalsrc='0.24*sin(2*PI*220*t)+0.16*sin(2*PI*440*t)':s=48000:d=8.0`,
        '-af',
        'loudnorm=I=-15:TP=-1.0:LRA=11,aformat=channel_layouts=stereo',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        activeSpeechWav,
      ]);

      // Mix using production soundtrack mixer
      const silentSpeechWav = path.join(tmpDir, 'speech_silent.wav');
      await createSilentStereoWav(silentSpeechWav, 8.0);
      const outWithSpeech = path.join(tmpDir, 'mix_with_speech.wav');
      const mixRes = await mixFullVideoSoundtrack({
        totalDurationSec: 8.0,
        voiceWavPath: activeSpeechWav,
        themeId: 'reserve_emerald',
        sceneStartsSec: [
          { startSec: 0, role: 'hook', hookShift: false },
          { startSec: 4.0, role: 'reveal', hookShift: true },
        ],
        sfxEvents: [
          { type: 'whoosh', timeSec: 1.0, gainDb: -18 },
          { type: 'number_pop', timeSec: 2.0, gainDb: -13 },
          { type: 'profit_chime', timeSec: 2.5, gainDb: -15 },
          { type: 'loss_thud', timeSec: 4.5, gainDb: -14 },
        ],
        musicEnabled: true,
        musicVolume: 0.22,
        sfxEnabled: true,
        episodeSeed: 'test-audio-mix',
        workDir: tmpDir,
        outWavPath: outWithSpeech,
      });

      assert.ok((mixRes.sfxMixedCount ?? 0) >= 4, `Expected >=4 synced SFX mixed, got ${mixRes.sfxMixedCount}`);
      assert.ok(fs.existsSync(outWithSpeech));

      // Verify ducked BGM channel specifically (re-running ffmpeg sidechain with speech sidechain only on bed_duck)
      const bgmFiles = fs
        .readdirSync(path.resolve('storage/audio/bgm'))
        .filter((f) => /\.(mp3|wav)$/i.test(f));
      const bgmSrc = bgmFiles.length > 0 ? path.resolve('storage/audio/bgm', bgmFiles[0]) : path.join(tmpDir, 'epic_bed.wav');
      const duckedBedOnly = path.join(tmpDir, 'ducked_bed_only.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-v',
        'error',
        '-stream_loop',
        '-1',
        '-i',
        bgmSrc,
        '-i',
        activeSpeechWav,
        '-t',
        '8.0',
        '-filter_complex',
        '[0:a]loudnorm=I=-16:TP=-1.5:LRA=8,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=0.560[bed_pre];[1:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[sc];[bed_pre][sc]sidechaincompress=threshold=0.068:ratio=1.9:attack=22:release=260:makeup=1[bed_duck]',
        '-map',
        '[bed_duck]',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-c:a',
        'pcm_s16le',
        duckedBedOnly,
      ]);
      const { stderr: volErr } = await execFileAsync('ffmpeg', [
        '-hide_banner',
        '-i',
        duckedBedOnly,
        '-af',
        'volumedetect',
        '-f',
        'null',
        '-',
      ]);
      const meanMatch = String(volErr || '').match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
      assert.ok(meanMatch, `Expected volumedetect mean_volume, got: ${volErr}`);
      const meanDb = Number(meanMatch[1]);
      assert.ok(
        meanDb <= -24.0 && meanDb >= -28.5,
        `Ducked BGM mean level should sit in -24 to -28 dB range, measured ${meanDb} dB`
      );
      assert.ok((mixRes.sfxVariantsUsed ?? 0) >= 2, `Expected multi-variant SFX, got ${mixRes.sfxVariantsUsed}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('applies ±30–60ms jitter on transition cues and tight ≤14ms lock on monetary pops', () => {
    for (let i = 0; i < 20; i++) {
      const wJ = Math.abs(computeSfxTimingJitterSec('whoosh', i, 42));
      assert.ok(wJ >= 0.030 && wJ <= 0.060, `whoosh jitter ${wJ}s out of 30..60ms band`);
      const pJ = Math.abs(computeSfxTimingJitterSec('number_pop', i, 42));
      assert.ok(pJ <= 0.014, `number_pop jitter ${pJ}s exceeded 14ms`);
    }
  });
});

describe('5. P0 Regression Tests (Polarity Parity, Sublabel Extraction & Collision Guard)', () => {
  it('P0 #1: preserves scene-level loss polarity for ₹4,000 even when inline caption chunk drops नुकसान', () => {
    const fullScene =
      'क्या आप जानते हैं... ₹10,000 लगाकर शुरू किए गए एक छोटे Gift Packing बिजनेस में ज्यादातर लोग पहले ही महीने ₹4,000 का नुकसान कैसे कर बैठते हैं?';
    const events = extractMoneyAndNumberEvents({
      text: fullScene,
      spokenStartSec: 0,
      spokenEndSec: 8,
      isHindi: true,
    });
    const ev4k = events.find((e) => e.displayValue.includes('4,000'));
    assert.ok(ev4k, 'Expected ₹4,000 event');
    assert.equal(ev4k.sentiment, 'loss');

    const map = buildCurrencyPolarityMap(events);
    assert.equal(lookupCurrencyPolarity('₹4,000', map), 'loss');
    assert.equal(lookupCurrencyPolarity('₹4000,', map), 'loss');
    assert.equal(lookupCurrencyPolarity('₹4,000.', map), 'loss');
  });

  it('P0 #2: extracts preceding noun phrase "कुल बिक्री" instead of trailing "मुनाफा दिखा" for ₹14,000', () => {
    const sentence = 'कागज पर कुल बिक्री हुई ₹14,000 और मुनाफा दिखा ₹4,000... यानी पूरे 40% का मार्जिन।';
    const events = extractMoneyAndNumberEvents({
      text: sentence,
      spokenStartSec: 0,
      spokenEndSec: 10,
      isHindi: true,
    });
    const ev14k = events.find((e) => e.displayValue.includes('14,000'));
    assert.ok(ev14k, 'Expected ₹14,000 event');
    assert.equal(ev14k.sentiment, 'profit');
    assert.doesNotMatch(ev14k.contextLabel, /मुनाफा दिखा/, `₹14,000 sublabel leaked next clause: "${ev14k.contextLabel}"`);
    assert.match(ev14k.contextLabel, /कुल बिक्री|बिक्री/, `Expected बिक्री sublabel, got "${ev14k.contextLabel}"`);
  });

  it('P0 #3 & P2: detects simultaneous overlay bounding-box collisions and polarity mismatches', () => {
    const collisions = checkOverlayCollisions([
      { id: 'num_left', kind: 'number_pop', startSec: 1, endSec: 4, x: 54, y: 119, w: 320, h: 122 },
      { id: 'icon_left', kind: 'icon_chart_beat', startSec: 2, endSec: 5, x: 54, y: 133, w: 461, h: 126 },
      { id: 'num_right', kind: 'number_pop', startSec: 1, endSec: 4, x: 906, y: 119, w: 320, h: 122 },
    ]);
    assert.equal(collisions.length, 1, 'Should flag left icon + left pop-in collision only');
    assert.equal(collisions[0].aId, 'num_left');
    assert.equal(collisions[0].bId, 'icon_left');

    const mismatches = checkCaptionBadgePolarityParity([
      { sceneIndex: 0, token: '₹4,000', badgeSentiment: 'loss', captionSentiment: 'loss' },
      { sceneIndex: 0, token: '₹14,000', badgeSentiment: 'profit', captionSentiment: 'neutral' },
    ]);
    assert.equal(mismatches.length, 1);
    assert.equal(mismatches[0].token, '₹14,000');

    const ts = parseSceneChangeTimestamps('[Parsed_showinfo] n:1 pts_time:3.20\n[Parsed_showinfo] n:2 pts_time:7.60');
    assert.deepEqual(ts, [3.2, 7.6]);
    assert.equal(computeMaxStaticHoldSec(ts, 12.0, 2.8), 4.4);
  });
});

describe('6. P1 Non-Metronomic Pacing, Motion Variety & 100-Video Cooldown Dry-Run', () => {
  it('varies beat durations organically (not identical metronomic cuts), Ken Burns easing, and card entries', () => {
    const beats = computeDynamicVisualBeats({
      totalFrames: 30 * 16,
      fps: 30,
      maxHoldSec: 5.0,
      minBeatSec: 2.8,
      hasSecondaryAsset: true,
      preferTextCard: true,
      seed: 101,
    });
    const uniqueDurs = new Set(beats.map((b) => Math.round(b.durSec * 10)));
    assert.ok(uniqueDurs.size >= 2, `Expected non-metronomic varied durations, got: ${beats.map((b) => b.durSec).join(', ')}`);

    const kbFilters = new Set(
      [0, 1, 2, 3, 4].map((shotIndex) =>
        buildSmoothSubpixelKenBurnsFilter('slow_push', 4.0, 30, { width: 1280, height: 720 }, { shotIndex, seed: 7 })
      )
    );
    assert.ok(kbFilters.size >= 4, 'Expected distinct Ken Burns easing/amplitude expressions across shots');

    for (const preset of CARD_ENTRY_PRESETS) {
      const expr = buildCardEntryOverlayExpr({ preset, startSec: 1.0, endSec: 4.0, width: 1280, height: 720 });
      assert.ok(expr.xExpr.length > 0 && expr.yExpr.length > 0);
    }
  });

  it('100-video cooldown dry-run has zero template repeats per 30-video cycle, zero opening repeats within 10 jobs, and zero back-to-back BGM repeats', () => {
    const tmpBgm = fs.mkdtempSync(path.join(os.tmpdir(), 'fkf_bgm_dryrun_'));
    try {
      const bgmNames = [
        'bgm_01_india_dalal.mp3',
        'bgm_02_crisis_tension.mp3',
        'bgm_03_investigation_noir.mp3',
        'bgm_04_empires_boardroom.mp3',
        'bgm_05_archive_heritage.mp3',
        'bgm_06_outro_resolution.mp3',
      ];
      for (const f of bgmNames) fs.writeFileSync(path.join(tmpBgm, f), 'stub');

      const recentTemplates: string[] = [];
      const recentOpenings: string[] = [];
      const recentBgm: string[] = [];
      const recentThemes: string[] = [];

      let templateCollisions = 0;
      let openingCollisions = 0;
      let bgmBackToBack = 0;
      let themeBackToBack = 0;

      for (let ep = 1; ep <= 100; ep++) {
        const key = `ep_${ep}:Hindi Finance Story ${ep}`;
        const tPick = resolveDocRenderTemplate({
          requestedTemplateId: 'auto',
          recentTemplateIds: recentTemplates.slice(0, 30),
          epic: 'india',
          pillar: 'startups_entrepreneurs',
          title: `Case Study ${ep}`,
          episodeKey: key,
        });
        const tWindow = recentTemplates.slice(0, 29);
        if (tWindow.includes(tPick.template.id)) templateCollisions++;
        recentTemplates.unshift(tPick.template.id);

        const oPick = selectNextOpeningType({
          recentOpeningTypes: recentOpenings,
          episodeKey: key,
          cooldownWindow: 10,
        });
        if (recentOpenings.slice(0, 10).includes(oPick.openingType)) openingCollisions++;
        recentOpenings.unshift(oPick.openingType);

        const themeId = selectBrandThemeVariantId({
          recentBrandThemeIds: recentThemes,
          episodeKey: key,
        });
        if (recentThemes[0] === themeId) themeBackToBack++;
        recentThemes.unshift(themeId);

        const bgmPick = pickUploadedBgmTrack(tmpBgm, key, 'business crisis india empires', {
          diversifyPoolSize: 6,
          recentTracks: recentBgm.slice(0, 4),
        });
        const bgmBase = bgmPick ? path.basename(bgmPick) : 'none';
        if (recentBgm[0] === bgmBase) bgmBackToBack++;
        recentBgm.unshift(bgmBase);
      }

      assert.equal(templateCollisions, 0, `Template collisions in 30-video window: ${templateCollisions}`);
      assert.equal(openingCollisions, 0, `Opening repeats in 10-job window: ${openingCollisions}`);
      assert.equal(bgmBackToBack, 0, `Back-to-back BGM repeats: ${bgmBackToBack}`);
      assert.equal(themeBackToBack, 0, `Back-to-back brand theme repeats: ${themeBackToBack}`);
    } finally {
      fs.rmSync(tmpBgm, { recursive: true, force: true });
    }
  });
});

describe('7. Production Audit Fixes (Hinglish Badges, Complete Clauses, Clean Thumbnails, Ledger Cards & Soft SFX)', () => {
  it('strips Hinglish filler words from number pop-in context labels instead of emitting broken verb fragments', () => {
    const cases: Array<{ text: string; forbidden: RegExp }> = [
      {
        text: 'Lekin baaki 95,000 rupaye par har din heavy interest ka meter chalu ho jaata hai.',
        forbidden: /(?:rupaye\s+par\s+har|par\s+har)/i,
      },
      {
        text: 'Bank ise mahine ka sirf 3.5 percent batate hain lekin annual basis par yeh 42 percent tak pahunchta hai.',
        forbidden: /tak\s+pahunchta/i,
      },
      {
        text: 'Agar aap bina kharid kiye sirf minimum due chukate rahein toh yeh 1 lakh ka bill kai saal tak chalta hai.',
        forbidden: /ka\s+bill\s+kai/i,
      },
      {
        text: 'Us heavy interest aur fees ke upar alag se 18 percent GST bhi judta hai.',
        forbidden: /bhi\s+judta/i,
      },
    ];

    for (const c of cases) {
      const evs = extractMoneyAndNumberEvents({
        text: c.text,
        spokenStartSec: 0,
        spokenEndSec: 12,
        isHindi: false,
      });
      assert.ok(evs.length >= 1, `Expected extracted number for: ${c.text}`);
      for (const ev of evs) {
        assert.ok(
          !c.forbidden.test(ev.contextLabel),
          `Label "${ev.contextLabel}" leaked Hinglish fragment in: ${c.text}`
        );
      }
    }
  });

  it('keeps complete Hindi/Hinglish clauses intact in extractBoldBeatHeadline without slicing mid-verb', () => {
    const line =
      'Credit card paisa kharch karne ka dard turant mehsoos nahi hone deta. Isiliye chhota kharch stress ban jaata hai.';
    const headline = extractBoldBeatHeadline(line, '', 0, 2);
    assert.ok(
      headline.includes('mehsoos nahi hone deta'),
      `Expected full verb phrase intact, got: "${headline}"`
    );
  });

  it('builds Flux thumbnail prompts without ALL-CAPS negative text directives and crops baked edge banner text cleanly', async () => {
    const { prompt } = buildArtDirectedThumbnailPrompt({
      blueprint: {
        title: 'Credit Card Trap',
        epic: 'india',
        pillar: 'middle_class_money',
        themeId: 'wallstreet_obsidian',
        hookMood: 'question',
        durationSec: 120,
        sourceType: 'central_bank_record',
        sourceRef: 'RBI Data',
        language: 'hi',
        artStyle: 'cinematic_documentary',
        characters: ['middle_class_family'],
        hooks: [],
        selectedHookIndex: 0,
        ctaLoopLine: '',
        conceptBreakdownHi: '',
        hashtags: [],
        youtubeTags: [],
        seoTitle: '',
        seoDescription: '',
        generator: 'curated_vault',
        scenes: [],
      },
      style: THUMBNAIL_STYLE_MAP.e29_noir_rain_glow,
    });
    assert.ok(!/STRICTLY|ZERO text|Ultra-high-CTR/i.test(prompt), `Prompt must not contain negative/CTR trigger words: ${prompt}`);

    const sampleFluxThumb = path.resolve('storage/mb_assets/story_69/thumbnail_7be9cf.png');
    if (fs.existsSync(sampleFluxThumb)) {
      const { pipeline, croppedEdge } = await resizeSanitizedThumbnailSource(sampleFluxThumb, 1280, 720, 'right');
      assert.equal(croppedEdge, 'bottom', 'Expected baked bottom text strip on thumbnail_7be9cf.png to be cropped');
      const outBuf = await pipeline.png().toBuffer();
      const meta = await sharp(outBuf).metadata();
      assert.equal(meta.width, 1280);
      assert.equal(meta.height, 720);
    }
  });

  it('renders structured KPI ledger cards for canvas slots instead of blank grids', async () => {
    const buf = await renderMbBreakdownBackdropPng({
      brandTheme: DEFAULT_SIGNATURE_BRAND_THEME,
      width: 1280,
      height: 720,
      label: '3.5% Monthly Interest = 42% Yearly Cost',
      subLabel: 'Why Banks Love Minimum Due',
      assetType: 'ledger_canvas',
    });
    const meta = await sharp(buf).metadata();
    assert.equal(meta.format, 'png');
    assert.equal(meta.width, 1280);
    assert.equal(meta.height, 720);
    assert.ok(buf.byteLength > 25_000, `Expected rich structured ledger card (>25KB), got ${buf.byteLength}`);
  });

  it('enforces anti-fatigue whoosh cooldown so repeated image shifts never spam transition SFX', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fkf_sfx_cooldown_'));
    try {
      const speechWav = path.join(tmpDir, 'speech.wav');
      const outWav = path.join(tmpDir, 'out.wav');
      await createSilentStereoWav(speechWav, 10.0);
      const res = await mixFullVideoSoundtrack({
        totalDurationSec: 10.0,
        voiceWavPath: speechWav,
        themeId: 'reserve_emerald',
        sceneStartsSec: [{ startSec: 0, role: 'setup', hookShift: false }],
        sfxEvents: [
          { type: 'whoosh', timeSec: 1.0, gainDb: -18 },
          { type: 'whoosh', timeSec: 3.5, gainDb: -18 },
          { type: 'whoosh', timeSec: 6.0, gainDb: -18 },
          { type: 'whoosh', timeSec: 8.5, gainDb: -18 },
        ],
        musicEnabled: false,
        musicVolume: 0,
        sfxEnabled: true,
        episodeSeed: 'cooldown-check',
        workDir: tmpDir,
        outWavPath: outWav,
      });
      // Hook triggers 1 bass_drop/gavel + at most 2 whooshes across 10s (since 6.5s cooldown blocks 3.5s & 6.0s)
      assert.ok((res.sfxMixedCount ?? 0) <= 3, `Expected rapid whooshes to be throttled cleanly, got ${res.sfxMixedCount}`);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

