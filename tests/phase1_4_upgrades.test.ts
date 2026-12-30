import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_MAX_BYTES,
  THUMBNAIL_PALETTES,
  THUMBNAIL_STYLES_52,
  THUMBNAIL_WIDTH,
} from '../src/shared/thumbnailStyles52';
import {
  checkThumbnailHeadlineSpellSanity,
  computeThumbnailFingerprint,
  evaluateThumbnailAgainstHistory,
  rankDiverseThumbnailStyles,
  type ThumbnailHistoryEntry,
} from '../src/server/services/thumbnail_similarity';
import {
  extractShortThumbnailHook,
  renderThumbnailWithStyle52,
} from '../src/server/services/thumbnail_compositor';
import {
  autoMergeShortChapters,
  checkBgmTrackProvenance,
  computeTextShingleSimilarity,
  verifyThumbnailNumbersAgainstScript,
} from '../src/server/services/publish_gate';
import { runPreRenderAutoQaGate } from '../src/server/engines/mb_auto_qa_gate';
import type { MBScriptBlueprint } from '../src/shared/mbRahasyaTypes';

const FLUX_DIR = path.resolve('storage/flux_generated');
const BGM_DIR = path.resolve('storage/audio/bgm');

function getSampleImagePaths(): string[] {
  const files = fs
    .readdirSync(FLUX_DIR)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    .sort()
    .map((f) => path.join(FLUX_DIR, f));
  assert.ok(files.length >= 1, 'Expected at least 1 sample image in storage/flux_generated/');
  return files;
}

describe('Phase 1 — Pre-Publish Gate & BGM Provenance', () => {
  it('verifies all BGM tracks exist on disk and pass manifest provenance check', () => {
    const manifestPath = path.join(BGM_DIR, 'manifest.json');
    assert.ok(fs.existsSync(manifestPath), 'manifest.json must exist in storage/audio/bgm/');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
      tracks: Array<{ filename: string; verified?: boolean }>;
    };
    assert.ok(manifest.tracks.length >= 6, `Expected at least 6 licensed documentary BGM tracks, got ${manifest.tracks.length}`);
    for (const track of manifest.tracks) {
      const fullPath = path.join(BGM_DIR, track.filename);
      assert.ok(fs.existsSync(fullPath), `Missing BGM file: ${track.filename}`);
      assert.ok(fs.statSync(fullPath).size > 100_000, `BGM file too small: ${track.filename}`);
      const prov = checkBgmTrackProvenance(BGM_DIR, track.filename);
      assert.equal(prov.licensed, true, prov.note);
    }
    const unknown = checkBgmTrackProvenance(BGM_DIR, 'pirated_movie_score.mp3');
    assert.equal(unknown.licensed, false, 'Unlisted BGM track must be rejected');
  });

  it('auto-merges short YouTube chapters (<10s) and forces chapter 0 to start at 00:00', () => {
    const merged = autoMergeShortChapters(
      [
        { index: 0, title: 'Hook', startSec: 2, endSec: 6, timestamp: '00:02', line: '00:02 Hook' },
        { index: 1, title: 'Setup', startSec: 6, endSec: 24, timestamp: '00:06', line: '00:06 Setup' },
        { index: 2, title: 'Tiny Flash', startSec: 24, endSec: 29, timestamp: '00:24', line: '00:24 Tiny Flash' },
        { index: 3, title: 'Investigation', startSec: 29, endSec: 65, timestamp: '00:29', line: '00:29 Investigation' },
        { index: 4, title: 'Ending', startSec: 65, endSec: 90, timestamp: '01:05', line: '01:05 Ending' },
      ],
      10
    );
    assert.ok(merged.length >= 2, 'Expected valid merged chapters');
    assert.equal(merged[0].startSec, 0, 'First chapter must start at 0');
    assert.equal(merged[0].timestamp, '00:00');
    for (let i = 0; i < merged.length; i++) {
      const nextStart = i + 1 < merged.length ? merged[i + 1].startSec : merged[i].endSec;
      assert.ok(nextStart - merged[i].startSec >= 10, `Chapter ${i} shorter than 10s`);
    }
  });

  it('validates thumbnail numbers against script text (English + Devanagari digits)', () => {
    const script = '1992 में ₹4000 करोड़ का घोटाला सामने आया और शेयर बाजार 45% गिर गया।';
    assert.equal(verifyThumbnailNumbersAgainstScript('₹4,000 Cr घोटाला', script).valid, true);
    assert.equal(verifyThumbnailNumbersAgainstScript('१९९२ का सच', script).valid, true);
    const bad = verifyThumbnailNumbersAgainstScript('₹99,000 Cr कांड', script);
    assert.equal(bad.valid, false);
    assert.deepEqual(bad.unmatchedNumbers, ['99000']);
  });

  it('detects duplicate titles/openings via shingle similarity', () => {
    const simHigh = computeTextShingleSimilarity(
      'हर्षद मेहता 1992 घोटाले की पूरी सच्चाई क्या थी',
      'हर्षद मेहता 1992 घोटाले की पूरी सच्चाई जानिए'
    );
    const simLow = computeTextShingleSimilarity(
      'हर्षद मेहता 1992 घोटाले की पूरी सच्चाई क्या थी',
      'RBI Monetary Policy Repo Rate History Explained'
    );
    assert.ok(simHigh >= 0.55, `Expected high similarity, got ${simHigh}`);
    assert.ok(simLow < 0.15, `Expected low similarity, got ${simLow}`);
  });

  it('populates hard blockers in pre-render auto QA gate for missing sourceRef and risky advice', () => {
    const bp = {
      title: 'Stock Crash Documentary',
      epic: 'scams',
      pillar: 'case_study',
      ctaLoopLine: 'Subscribe for documentary updates.',
      syntheticMediaDisclosure: true,
      hooks: [
        {
          spokenLine: 'इस ₹5000 करोड़ के क्रैश में guaranteed returns का झूठा वादा था।',
          highlightWords: ['₹5000'],
          mood: 'urgent',
        },
      ],
      selectedHookIndex: 0,
      scenes: [
        {
          order: 0,
          role: 'hook',
          narration: 'इस ₹5000 करोड़ के क्रैश में guaranteed returns का झूठा वादा था।',
          subtitleText: 'इस ₹5000 करोड़ के क्रैश में guaranteed returns का झूठा वादा था।',
          durationSec: 6,
          visualCue: 'stock crash chart',
        },
      ],
    } as unknown as MBScriptBlueprint;

    const qa = runPreRenderAutoQaGate(bp, []);
    assert.ok(
      qa.blockers.some((b) => b.includes('unverified_financial_figures')),
      `Expected unverified_financial_figures blocker, got: ${qa.blockers.join(', ')}`
    );
    assert.ok(
      qa.blockers.some((b) => b.includes('risky_financial_advice_phrasing')),
      `Expected risky_financial_advice_phrasing blocker, got: ${qa.blockers.join(', ')}`
    );
  });
});

describe('Phase 2 — 52-Style Thumbnail System & Previous-15 Similarity Engine', () => {
  it('defines 52 genuinely distinct styles across 8 families with valid palettes', () => {
    assert.equal(THUMBNAIL_STYLES_52.length, 52);
    const ids = new Set(THUMBNAIL_STYLES_52.map((s) => s.id));
    const indices = new Set(THUMBNAIL_STYLES_52.map((s) => s.index));
    const archetypes = new Set(THUMBNAIL_STYLES_52.map((s) => s.archetype));
    assert.equal(ids.size, 52, 'Style IDs must be unique');
    assert.equal(indices.size, 52, 'Style indices must be unique');
    assert.equal(archetypes.size, 52, 'Every style must have a distinct archetype renderer key');

    const familyCounts = new Map<string, number>();
    for (const s of THUMBNAIL_STYLES_52) {
      assert.ok(THUMBNAIL_PALETTES[s.paletteId], `Unknown palette ${s.paletteId} on style ${s.id}`);
      familyCounts.set(s.family, (familyCounts.get(s.family) || 0) + 1);
    }
    assert.equal(familyCounts.size, 8, 'All 8 layout families must be represented');
    for (const [fam, count] of familyCounts) {
      assert.ok(count >= 6, `Family ${fam} has only ${count} styles`);
    }
  });

  it('catches broken Devanagari matras and oversized thumbnail headlines', () => {
    assert.equal(checkThumbnailHeadlineSpellSanity('₹5000 Cr घोटाला').valid, true);
    assert.equal(checkThumbnailHeadlineSpellSanity('').valid, false);
    assert.equal(checkThumbnailHeadlineSpellSanity('ा खराब मात्रा वाला शब्द').valid, false);
    assert.equal(checkThumbnailHeadlineSpellSanity('One Two Three Four Five Six Seven').valid, false);
    const preserved = extractShortThumbnailHook('₹4,000 करोड़ का कागज़ी खेल', 5);
    assert.ok(preserved.includes('₹4,000'), `Expected comma preserved in ₹4,000, got: ${preserved}`);
    assert.ok(!preserved.endsWith(' का'), `Headline must not end on orphan stopword: ${preserved}`);
    assert.ok(extractShortThumbnailHook('1992 में ₹4000 करोड़ के सबसे बड़े बैंकिंग घोटाले का सच', 4).split(' ').length <= 6);
  });

  it('renders all 52 styles as native 1280x720 MozJPEG under 2 MB', async () => {
    const samples = getSampleImagePaths();
    for (let i = 0; i < THUMBNAIL_STYLES_52.length; i++) {
      const style = THUMBNAIL_STYLES_52[i];
      const assetPath = samples[i % samples.length];
      const headline = i % 2 === 0 ? '₹4000 Cr घोटाला' : '1992 MARKET CRASH';
      const rendered = await renderThumbnailWithStyle52({
        assetPath,
        headline,
        styleId: style.id,
        yearTag: '1992',
      });
      assert.ok(rendered.jpegBuffer.length > 5_000, `Style ${style.id} rendered suspiciously tiny JPEG`);
      assert.ok(rendered.jpegBuffer.length <= THUMBNAIL_MAX_BYTES, `Style ${style.id} exceeded 2 MB`);
      const meta = await sharp(rendered.jpegBuffer).metadata();
      assert.equal(meta.width, THUMBNAIL_WIDTH, `Style ${style.id} wrong width`);
      assert.equal(meta.height, THUMBNAIL_HEIGHT, `Style ${style.id} wrong height`);
      assert.equal(meta.format, 'jpeg', `Style ${style.id} must be JPEG`);
    }
  });

  it('rejects repeats and near-duplicates against a seeded 15-thumbnail history', async () => {
    const samples = getSampleImagePaths();
    const recentStyles = THUMBNAIL_STYLES_52.slice(0, 15);
    const history: ThumbnailHistoryEntry[] = [];

    for (let i = 0; i < recentStyles.length; i++) {
      const style = recentStyles[i];
      const rendered = await renderThumbnailWithStyle52({
        assetPath: samples[i % samples.length],
        headline: `Case ${i + 1} Audit`,
        styleId: style.id,
        yearTag: String(2010 + i),
      });
      const fp = await computeThumbnailFingerprint(rendered.jpegBuffer);
      history.push({
        id: i + 1,
        scriptId: i + 1,
        jobId: `seed_job_${i + 1}`,
        status: 'approved',
        styleId: style.id,
        layoutFamily: style.family,
        paletteId: style.paletteId,
        textZone: style.textZone,
        bgType: style.bgType,
        fontVoice: style.fontVoice,
        headline: `Case ${i + 1} Audit`,
        wordCount: 3,
        language: 'en',
        filePath: '',
        sizeBytes: rendered.jpegBuffer.length,
        width: 1280,
        height: 720,
        dhash64: fp.dhash64,
        phash64: fp.phash64,
        labPaletteVec: fp.labPaletteVec,
        edgeGridSig: fp.edgeGridSig,
        maxSimilarityScore: 0,
        minDhashDist: 64,
        minPhashDist: 64,
        contrastRatio: 9,
        mobileLegibilityScore: 90,
        occlusionDetected: false,
        rejectionReasons: [],
        comparedAgainstIds: [],
        createdAt: new Date(Date.now() - i * 3600_000).toISOString(),
      });
    }

    // 1. Exact style repeat + identical fingerprint must be rejected
    const repeatedStyle = history[0];
    const repeatCheck = evaluateThumbnailAgainstHistory(
      {
        style: recentStyles[0],
        fingerprint: {
          dhash64: repeatedStyle.dhash64,
          phash64: repeatedStyle.phash64,
          labPaletteVec: repeatedStyle.labPaletteVec,
          edgeGridSig: repeatedStyle.edgeGridSig,
        },
      },
      history
    );
    assert.equal(repeatCheck.passed, false);
    assert.ok(repeatCheck.rejectionReasons.some((r) => r.startsWith('style_repeat_in_last_15')));
    assert.ok(repeatCheck.rejectionReasons.some((r) => r.startsWith('family_cooldown')));
    assert.ok(repeatCheck.rejectionReasons.some((r) => r.startsWith('text_zone_cooldown')));
    assert.ok(repeatCheck.rejectionReasons.some((r) => r.startsWith('palette_cooldown')));

    // 2. Ranker must place unused styles from fresh families ahead of the 15 used styles
    const ranked = rankDiverseThumbnailStyles({
      tone: 'scam_investigation',
      history,
      seedHash: 42,
    });
    assert.ok(
      !history.some((h) => h.styleId === ranked[0].id),
      `Top ranked style ${ranked[0].id} should not appear in last 15`
    );
    assert.ok(
      !history.slice(0, 3).some((h) => h.layoutFamily === ranked[0].family),
      `Top ranked family ${ranked[0].family} should respect family cooldown`
    );
  });
});
