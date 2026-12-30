import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_MEDIA_DISCLOSURE_TEXT,
  appendFullDisclaimer,
  FULL_DESCRIPTION_DISCLAIMER_TEXT,
  hasAiDisclosure,
  hasFullDisclaimer,
  hasMediaBottomNote,
  MEDIA_BOTTOM_NOTE_TEXT,
  stripAnyDisclaimer,
} from './legalDisclaimer';

test('financial/educational disclaimer and AI disclosure strings are exported accurately', () => {
  assert.equal(
    MEDIA_BOTTOM_NOTE_TEXT,
    'Note: Educational & informational only. Not financial or investment advice.'
  );
  assert.equal(
    FULL_DESCRIPTION_DISCLAIMER_TEXT,
    'Disclaimer: This content is strictly for educational and informational purposes only and does not constitute financial, investment, tax, or legal advice. Historical events, case studies, and market figures are drawn from public records and may not reflect current conditions. Please conduct your own research or consult a licensed financial advisor before making financial decisions.'
  );
  assert.ok(hasAiDisclosure(AI_MEDIA_DISCLOSURE_TEXT));
});

test('appendFullDisclaimer appends once and is strictly idempotent', () => {
  const base = 'How compounding builds wealth over 20 years.';
  const once = appendFullDisclaimer(base);
  const twice = appendFullDisclaimer(once);

  assert.ok(once.startsWith(base));
  assert.ok(once.endsWith(FULL_DESCRIPTION_DISCLAIMER_TEXT));
  assert.equal(once, twice);
  assert.equal(hasFullDisclaimer(once), true);
  assert.equal(once.match(/Disclaimer:/g)?.length, 1);
});

test('appendFullDisclaimer replaces legacy astrology or mythology disclaimers cleanly', () => {
  const legacyAstro =
    'Old draft body.\n\nDisclaimer: All astrology, numerology, palmistry, horoscope and spiritual content is based on traditional beliefs and interpretations. It is provided for informational and entertainment purposes only and should not be considered medical, financial, legal or professional advice. Individual interpretations and outcomes may vary. No results are guaranteed. Please use your own judgment when making decisions.';
  const updatedAstro = appendFullDisclaimer(legacyAstro);
  assert.equal(updatedAstro.includes('astrology'), false);
  assert.equal(hasFullDisclaimer(updatedAstro), true);
  assert.equal(updatedAstro.match(/Disclaimer:/g)?.length, 1);

  const legacyMyth =
    'Old story body.\n\nDisclaimer: Based on Valmiki Ramayana, Vyasa Mahabharata, Puranic texts and traditional Indian folklore. Presented for educational, historical and cultural storytelling purposes.';
  const updatedMyth = appendFullDisclaimer(legacyMyth);
  assert.equal(updatedMyth.includes('Ramayana'), false);
  assert.equal(hasFullDisclaimer(updatedMyth), true);
  assert.equal(updatedMyth.match(/Disclaimer:/g)?.length, 1);
});

test('stripAnyDisclaimer removes disclaimer, short note, and AI disclosure line', () => {
  const full = `Body copy.\n\n${AI_MEDIA_DISCLOSURE_TEXT}\n\n${FULL_DESCRIPTION_DISCLAIMER_TEXT}`;
  assert.equal(stripAnyDisclaimer(full), 'Body copy.');
  assert.equal(stripAnyDisclaimer(`Short.\n\n${MEDIA_BOTTOM_NOTE_TEXT}`), 'Short.');
});

test('appendFullDisclaimer handles empty base cleanly', () => {
  assert.equal(appendFullDisclaimer(''), FULL_DESCRIPTION_DISCLAIMER_TEXT);
});

test('appendFullDisclaimer preserves full disclaimer when maxLength >= 500 chars', () => {
  const longBody = 'A'.repeat(2300);
  const igResult = appendFullDisclaimer(longBody, { maxLength: 2100 });
  assert.ok(igResult.length <= 2100);
  assert.ok(igResult.endsWith(FULL_DESCRIPTION_DISCLAIMER_TEXT));
  assert.equal(hasFullDisclaimer(igResult), true);
});

test('appendFullDisclaimer falls back to compact Note cleanly on ultra-tight 270-char X limit', () => {
  const longTweet = 'Financial documentary case study explaining central bank liquidity, interest rate cycles, and long-term inflation protection strategies for households.';
  const xResult = appendFullDisclaimer(longTweet, { maxLength: 270 });
  assert.ok(xResult.length <= 270);
  assert.equal(hasMediaBottomNote(xResult), true);

  const alreadyFull = appendFullDisclaimer(longTweet);
  const downsized = appendFullDisclaimer(alreadyFull, { maxLength: 270 });
  assert.ok(downsized.length <= 270);
  assert.equal(hasMediaBottomNote(downsized), true);
  assert.equal(hasFullDisclaimer(downsized), false);
});
