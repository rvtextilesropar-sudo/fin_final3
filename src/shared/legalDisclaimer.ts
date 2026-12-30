export type DisclaimerVariant = 'finance';

export const MEDIA_BOTTOM_NOTE_TEXT =
  'Note: Educational & informational only. Not financial or investment advice.';

export const FULL_DESCRIPTION_DISCLAIMER_TEXT =
  'Disclaimer: This content is strictly for educational and informational purposes only and does not constitute financial, investment, tax, or legal advice. Historical events, case studies, and market figures are drawn from public records and may not reflect current conditions. Please conduct your own research or consult a licensed financial advisor before making financial decisions.';

export const AI_MEDIA_DISCLOSURE_TEXT =
  'Disclosure: Created with synthetic voice narration and/or AI-assisted visuals for educational presentation.';

const FULL_DISCLAIMER_PATTERN =
  /Disclaimer:\s*This content is strictly for educational and informational purposes only/i;

const SHORT_NOTE_PATTERN =
  /Note:\s*Educational\s*&\s*informational only\.\s*Not financial or investment advice\.?/i;

const AI_DISCLOSURE_PATTERN =
  /Disclosure:\s*Created with synthetic voice narration and\/or AI-assisted visuals for educational presentation\.?/i;

// Private cleanup patterns so previously saved drafts carrying old disclaimers are stripped cleanly on re-format.
const LEGACY_FULL_PATTERNS = [
  /Disclaimer:\s*All astrology,\s*numerology,\s*palmistry,\s*horoscope and spiritual content is based on traditional beliefs[\s\S]*?Please use your own judgment when making decisions\.?/i,
  /Disclaimer:\s*Based on Valmiki Ramayana,\s*Vyasa Mahabharata[\s\S]*?cultural storytelling purposes\.?/i,
];

const LEGACY_SHORT_PATTERNS = [
  /Note:\s*For informational\s*&\s*entertainment purposes only\.\s*Not professional advice\.?/i,
  /Note:\s*Based on Valmiki Ramayana,\s*Vyasa Mahabharata\s*&\s*Puranic folklore\.?\s*(?:Educational storytelling\.?)?/i,
];

export function hasFullDisclaimer(text: string, _variant: DisclaimerVariant = 'finance'): boolean {
  return FULL_DISCLAIMER_PATTERN.test(text);
}

export function hasMediaBottomNote(text: string, _variant: DisclaimerVariant = 'finance'): boolean {
  return SHORT_NOTE_PATTERN.test(text);
}

export function hasAiDisclosure(text: string): boolean {
  return AI_DISCLOSURE_PATTERN.test(text);
}

export function stripFullDisclaimer(text: string, _variant: DisclaimerVariant = 'finance'): string {
  const clean = (text || '').trim();
  const match = clean.match(FULL_DISCLAIMER_PATTERN);
  if (!match || match.index === undefined) {
    return clean;
  }
  const before = clean.slice(0, match.index).trim();
  const after = clean.slice(match.index).replace(FULL_DESCRIPTION_DISCLAIMER_TEXT, '').trim();
  return [before, after].filter(Boolean).join('\n\n').trim();
}

export function stripLegacyDisclaimers(text: string): string {
  let clean = (text || '').trim();
  for (const pat of LEGACY_FULL_PATTERNS) {
    clean = clean.replace(pat, '');
  }
  for (const pat of LEGACY_SHORT_PATTERNS) {
    clean = clean.replace(pat, '');
  }
  return clean.replace(/\n{3,}/g, '\n\n').trim();
}

export function stripAnyDisclaimer(text: string): string {
  let clean = stripFullDisclaimer(stripLegacyDisclaimers(text));
  return clean
    .replace(SHORT_NOTE_PATTERN, '')
    .replace(AI_DISCLOSURE_PATTERN, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Ensures any description/caption carries the required financial/educational Disclaimer cleanly once.
 * Also strips any legacy disclaimer text left over in older saved drafts.
 * Preserves the full Disclaimer whenever maxLength permits; for ultra-tight
 * caps such as X/Twitter (270–280 chars), trims body safely and appends the compact Note.
 */
export function appendFullDisclaimer(
  text: string,
  options?: { maxLength?: number; variant?: DisclaimerVariant; customDisclaimer?: string }
): string {
  const custom = options?.customDisclaimer?.trim();
  const fullText = custom || FULL_DESCRIPTION_DISCLAIMER_TEXT;
  const shortText = MEDIA_BOTTOM_NOTE_TEXT;

  let clean = stripLegacyDisclaimers(text || '');
  const maxLength = options?.maxLength;

  if ((custom && clean.includes(custom)) || (!custom && hasFullDisclaimer(clean))) {
    if (!maxLength || clean.length <= maxLength) {
      return clean;
    }
    if (maxLength >= fullText.length + 40) {
      const before = custom ? clean.replace(custom, '').trim() : stripFullDisclaimer(clean);
      const budget = Math.max(24, maxLength - fullText.length - 6);
      const clipped = before.length > budget ? `${before.slice(0, budget).trimEnd()}...` : before;
      return clipped ? `${clipped}\n\n${fullText}` : fullText;
    }
    clean = custom ? clean.replace(custom, '').trim() : stripFullDisclaimer(clean);
  }

  const withFull = clean ? `${clean}\n\n${fullText}` : fullText;

  if (!maxLength || withFull.length <= maxLength) {
    return withFull;
  }

  if (maxLength >= fullText.length + 40) {
    const budget = Math.max(24, maxLength - fullText.length - 6);
    const clippedBody =
      clean.length > budget ? `${clean.slice(0, budget).trimEnd()}...` : clean;
    return clippedBody ? `${clippedBody}\n\n${fullText}` : fullText;
  }

  if (hasMediaBottomNote(clean)) {
    return clean.length <= maxLength ? clean : `${clean.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
  }
  const withShort = clean ? `${clean}\n\n${shortText}` : shortText;
  if (withShort.length <= maxLength) {
    return withShort;
  }
  if (maxLength >= shortText.length + 24) {
    const budget = maxLength - shortText.length - 5;
    const clippedBody = `${clean.slice(0, Math.max(10, budget)).trimEnd()}…`;
    return `${clippedBody}\n\n${shortText}`;
  }
  return `${clean.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}
