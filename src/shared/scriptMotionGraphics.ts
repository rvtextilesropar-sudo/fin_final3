import type { MBSceneBeat } from './mbRahasyaTypes';
import type { EdgeWordBoundary } from './mbVaultQuality';

export type FinancialValueSentiment = 'profit' | 'loss' | 'neutral';

export type MotionIconKind =
  | 'rupee_stack'
  | 'profit_up'
  | 'loss_down'
  | 'scale_compare'
  | 'alert_shield'
  | 'bank_vault';

export interface ScriptNumberPopEvent {
  id: string;
  rawText: string;
  displayValue: string;
  contextLabel: string;
  sentiment: FinancialValueSentiment;
  sentimentTag: string;
  triggerSec: number;
  durationSec: number;
  charIndex: number;
  sfxKind: 'profit_chime' | 'loss_thud' | 'number_pop';
}

export interface SplitComparisonSide {
  label: string;
  value: string;
  sentiment: FinancialValueSentiment;
}

export interface SplitComparisonCardSpec {
  title: string;
  left: SplitComparisonSide;
  right: SplitComparisonSide;
  footerNote?: string;
  startSec: number;
  durationSec: number;
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export function normalizeDevanagariDigits(input: string): string {
  return String(input || '').replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

const PROFIT_RE =
  /(profit|income|revenue|margin|earning|earnings|gain|gains|return|returns|saving|savings|saved|advance|sale|sales|sell|sold|deposit|bachat|munafa|kamai|aamdani|aay|faayda|fayda|bikri|bech|upside|surplus|growth|grow|badha|badhotri|bonus|dividend|net\s*profit|take[\s-]*home|मुनाफा|मुनाफ़ा|मुनाफे|कमाई|आमदनी|आय|फायदा|फ़ायदा|लाभ|बचत|बिक्री|बेचते|बेचना|बेचकर|मार्जिन|एडवांस|रिटर्न|बढ़ा|बढ़ोतरी|फायदे|अतिरिक्त)/i;

const LOSS_RE =
  /(loss|losses|cost|costs|expense|expenses|burn|debt|emi|tax|taxes|gst|rent|fee|fees|charge|charges|interest|penalty|fine|crash|scam|fraud|deficit|down|drop|fell|fall|cut|wipeout|waste|wastage|delivery|invest|investment|kharch|kharcha|nuksan|nuksaan|ghaata|ghata|karz|karza|byaaj|byaj|laagat|lagat|barbaadi|barbadi|cutौती|खर्च|ख़र्च|नुकसान|नुक़सान|घाटा|क़र्ज़|कर्ज़|कर्ज|ब्याज|लागत|किराया|टैक्स|कमी|गिरावट|डूब|बर्बाद|बर्बादी|डिलीवरी|घटाकर|चूना|कटौती|हानि|लगाकर)/i;

export function classifyFinancialSentiment(
  contextText: string,
  rawValue = ''
): FinancialValueSentiment {
  const norm = String(contextText || '').trim();
  const normVal = normalizeDevanagariDigits(String(rawValue || '').trim());
  if (/^\s*-\s*[₹$€£\d]/.test(normVal)) return 'loss';
  if (!norm) return 'neutral';

  // Explicit parenthetical qualifier closest to the value (e.g., "(बचत)" vs "(लागत)")
  const valPosHint = rawValue ? norm.indexOf(rawValue) : -1;
  const afterVal = valPosHint >= 0 ? norm.slice(valPosHint, valPosHint + 36) : '';
  if (/\(\s*(?:बचत|saving|savings|profit|मुनाफा|लाभ|फायदा)\s*\)/i.test(afterVal)) return 'profit';
  if (/\(\s*(?:लागत|खर्च|नुकसान|loss|cost|expense|घाटा)\s*\)/i.test(afterVal)) return 'loss';

  // Zero cost/rent framing is explicitly a saving/profit (e.g. "₹0 किराया (बचत)")
  if (/^[₹$€£]?\s*0(?:\.0+)?\s*$/.test(normVal.replace(/[,।!?]/g, '').trim())) {
    if (/(बचत|saving|savings|free|मुफ्त|मुफ़्त)/i.test(norm)) return 'profit';
    if (/(घटाकर|कर\s*देती|खत्म|शून्य|नुकसान|घाटा|wipeout)/i.test(norm)) return 'loss';
  }

  // Isolate the nearest local clause when multiple sentences are passed
  const clauses = norm.split(/[।!?]+/).map((c) => c.trim()).filter(Boolean);
  let scoped = norm;
  if (clauses.length > 1 && rawValue) {
    const hit = clauses.find((c) => c.includes(rawValue));
    if (hit) scoped = hit;
  }

  const hasLoss = LOSS_RE.test(scoped);
  const hasProfit = PROFIT_RE.test(scoped);

  if (hasLoss && !hasProfit) return 'loss';
  if (hasProfit && !hasLoss) return 'profit';

  if (hasLoss && hasProfit) {
    const lossMatches = [...scoped.matchAll(new RegExp(LOSS_RE.source, 'gi'))];
    const profitMatches = [...scoped.matchAll(new RegExp(PROFIT_RE.source, 'gi'))];
    const foundPos = rawValue ? scoped.indexOf(rawValue) : -1;
    const valPos = foundPos >= 0 ? foundPos : Math.floor(scoped.length / 2);
    const clausePenalty = (mIdx: number) => {
      const a = Math.min(mIdx, valPos);
      const b = Math.max(mIdx, valPos);
      const between = scoped.slice(a, b);
      return /(?:[।!?;—–]|,\s*(?:लेकिन|मगर|पर|while|but)|(?:\blekin\b|\bbut\b|\bलेकिन\b))/i.test(between) ? 60 : 0;
    };
    const dist = (matches: RegExpMatchArray[]) =>
      matches.reduce((best, m) => {
        const idx = m.index ?? 0;
        const score = Math.abs(idx - valPos) + clausePenalty(idx);
        return Math.min(best, score);
      }, Infinity);
    return dist(lossMatches) <= dist(profitMatches) ? 'loss' : 'profit';
  }
  return 'neutral';
}

const MONEY_OR_NUMBER_RE =
  /(?:[₹$€£]\s*[\d०-९][\d०-९,.]*(?:\s*(?:करोड़|लाख|हज़ार|हजार|अरब|खरब|crore|cr|lakh|lakhs|k|million|billion|trillion|m|b))?)|(?:[\d०-९][\d०-९,.]*\s*(?:करोड़|लाख|हज़ार|हजार|अरब|खरब|crore|lakh|lakhs|रुपये|रुपए|rupees?|rs\.?|dollars?|%|प्रतिशत|percent|x))|(?:(?:Rs\.?|INR|USD)\s*[\d०-९][\d०-९,.]*(?:\s*(?:करोड़|लाख|हज़ार|crore|cr|lakh|k|m|b))?)|(?:\b[\d०-९]{1,3}(?:,[\d०-९]{2,3})+\b|\b[\d०-९]+(?:\.[\d०-९]+)?\b)/giu;

const YEAR_OR_NOISE_UNIT_RE =
  /^\s*(?:ईस्वी|साल|वर्ष|year|years|saal|century|सदी|episode|part|chapter|scene|minutes?|min|hours?|hrs?|seconds?|sec|दिन|घंटे|महीने|अध्याय|भाग|गिफ्ट\s*बॉक्स|बॉक्स|ऑर्डर|पीस|यूनिट|pieces?|units?|boxes?|items?|लोग)(?:$|[\s,.;:।!?—–])/i;

function compactUnitText(raw: string): string {
  return normalizeDevanagariDigits(raw)
    .replace(/\s+/g, ' ')
    .replace(/\bRs\.?\s*/i, '₹')
    .replace(/\bINR\s*/i, '₹')
    .replace(/\s*रुपये|\s*रुपए|\s*rupees?/gi, '')
    .replace(/\s*प्रतिशत|\s*percent/gi, '%')
    .replace(/\s+crore\b/gi, ' Cr')
    .replace(/\s+lakh[s]?\b/gi, ' Lakh')
    .replace(/[,.;:।!?]+$/g, '')
    .trim();
}

export function truncateOnWordBoundary(input: string, maxChars: number): string {
  const clean = input.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace >= Math.floor(maxChars * 0.45)) {
    return sliced.slice(0, lastSpace).replace(/[,.;:।!?—–-]+$/, '').trim();
  }
  return sliced.replace(/[,.;:।!?—–-]+$/, '').trim();
}

const CLAUSE_CONJ_SPLIT_RE =
  /(?:^|\s)(?:और|लेकिन|मगर|पर|यानी|जबकि|तथा|किंतु|किन्तु|परंतु|परन्तु|वरना|अथवा|या|तो|फिर|but|and|while|whereas|so|or)\s+/iu;

const TRAILING_VERB_STOP_RE =
  /\s+(?:हुई|हुआ|हुए|है|हैं|था|थी|थे|होता|होती|होते|होगा|होगी|कर|देती|देता|गया|गई|गए|दिखा|दिखी|दिखे|hai|hain|tha|thi|the|hota|hoti|hote|hoga|hogi|hua|hui|hue|gaya|gayi|gaye|chalta|chalti|rehta|rehti|pahunchta|pahunchti|judta|judti|lagta|lagti|milta|milti|ghata|bachta|bachti|deti|deta|dete|har|kai|din|saal)$/iu;

const HINGLISH_FILLER_TOKEN_RE =
  /^(?:का|की|के|को|में|से|पर|या|और|है|हैं|कर|देती|हुआ|हुई|दिखा|दिखी|लगाकर|शुरू|किए|ka|ki|ke|ko|me|mein|se|par|pe|tak|ya|aur|bhi|toh|yeh|woh|is|us|ise|sirf|keval|baaki|har|kai|din|saal|mahine|rupaye|rs|percent|pratishat|hai|hain|tha|thi|the|hota|hoti|hote|hua|hui|judta|judti|pahunchta|pahunchti|chalta|rehta|lagta|lagti|banta|banti|milta|milti|diya|dete|deta|deti)$/iu;

function cleanHindiNounPhrase(raw: string): string {
  return raw
    .replace(/^[\s,.;:।!?—–-]+/, '')
    .replace(/[\s,.;:।!?—–-]+$/, '')
    .replace(
      /^(?:और|लेकिन|मगर|यानी|पूरे|एक|कुल|आप|इसे|आपके|यही|कागज\s*पर|मान\s*लीजिए|इसकी|उसकी|यह|वह|कि|aur|lekin|magar|yaani|ek|kul|aap|ise|aapke|aapka|aapki|yeh|woh|iski|uski|sirf|baaki|agle|agla|bache)\s+/iu,
      (m) => (/^(?:कुल|kul)\s*$/i.test(m) ? m : '')
    )
    .replace(TRAILING_VERB_STOP_RE, '')
    .replace(/^(?:का|की|के|को|में|से|पर|या|और|तक|भी|रुपये|रुपए|ka|ki|ke|ko|me|mein|se|par|pe|tak|ya|aur|bhi|rupaye|rs|percent|pratishat)\s+/iu, '')
    .replace(/\s+(?:का|की|के|को|में|से|पर|या|और|तक|भी|रुपये|रुपए|ka|ki|ke|ko|me|mein|se|par|pe|tak|ya|aur|bhi|rupaye|rs|percent|pratishat|har|kai)$/iu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildContextLabel(fullText: string, startIdx: number, matchLen: number, sentiment: FinancialValueSentiment): string {
  // Scope strictly inside the current sentence
  let sentStart = 0;
  for (let i = startIdx - 1; i >= 0; i--) {
    if (/[।!?]/.test(fullText[i])) {
      sentStart = i + 1;
      break;
    }
  }
  let sentEnd = fullText.length;
  for (let i = startIdx + matchLen; i < fullText.length; i++) {
    if (/[।!?]/.test(fullText[i])) {
      sentEnd = i;
      break;
    }
  }
  const before = fullText.slice(sentStart, startIdx).trim();
  const after = fullText.slice(startIdx + matchLen, sentEnd).trim();
  const beforeClause = (before.split(/[,;:—–]/).pop() || '').trim();
  const afterPunctPart = (after.split(/[.,;—–]/)[0] || '').trim();
  const afterStartsWithConj = /^(?:और|लेकिन|मगर|पर|यानी|जबकि|तथा|किंतु|किन्तु|परंतु|परन्तु|वरना|अथवा|या|तो|फिर|but|and|while|whereas|so|or|aur|lekin|magar|yaani|jabki|toh)(?:$|\s)/iu.test(
    afterPunctPart
  );
  // Stop afterClean at clause conjunctions so we never steal the next figure's label (e.g., "और मुनाफा दिखा ₹4,000")
  const afterClean = afterStartsWithConj
    ? ''
    : (afterPunctPart.split(CLAUSE_CONJ_SPLIT_RE)[0] || '').trim();

  // Helper to extract preceding clean noun phrase (e.g. "कागज पर कुल बिक्री हुई" -> "कुल बिक्री")
  const beforeTokens = beforeClause
    .split(/\s+/)
    .filter((w) => w && !/^[\d,₹$€£.%]+$/.test(w))
    .slice(-4);
  const rawBefore = beforeTokens.join(' ').trim();
  const beforeClean = cleanHindiNounPhrase(rawBefore);
  const beforeStrong =
    beforeClean.length >= 3 &&
    !/^(मान\s*लीजिए|आप\s*इसे|आपके|दुकान\s*का|का|की|के|लगभग|सिर्फ|केवल|तुलना|पहले|बाद|अब|yeh|woh|is|us|aur|sirf|kareeb|annual\s*basis)$/iu.test(beforeClean) &&
    !HINGLISH_FILLER_TOKEN_RE.test(beforeClean);

  if (afterStartsWithConj && beforeStrong) {
    return truncateOnWordBoundary(beforeClean, 30);
  }

  // Prefer short descriptive noun phrase right after the value only when it has real content words (never "rupaye par har" or "tak pahunchta hai")
  const afterWords = afterClean
    .split(/\s+/)
    .filter((w) => w && !/^[\d,₹$€£.%]+$/.test(w) && !HINGLISH_FILLER_TOKEN_RE.test(w))
    .slice(0, 3);
  const afterLabel = cleanHindiNounPhrase(afterWords.join(' '));
  const afterIsNextClauseVerb = /(?:दिखा|दिखी|दिखे|हुई|हुआ|हुए|बचता|बचती|बचे|किया|किए|pahunchta|pahunchti|judta|judti|chalta|chalti|ghata|bachta|bachti|lagta|lagti|deta|deti|hai|hain)\s*$/iu.test(afterClean);
  const afterIsPureGlue = afterClean
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => HINGLISH_FILLER_TOKEN_RE.test(w) || /^[\d,₹$€£.%]+$/.test(w));

  if (
    afterClean &&
    !afterIsPureGlue &&
    afterLabel.length >= 3 &&
    !afterIsNextClauseVerb &&
    !/^(प्रति\s*महीना|के\s*लिए|में\s*बेचते|prati\s*mahina|ke\s*liye|par\s*har|tak\s*pahunchta)/iu.test(afterClean)
  ) {
    // Only use raw slice if it contains no trailing Roman Hinglish filler words
    const rawAfterTokens = afterClean.split(/\s+/).slice(0, 3);
    const hasTrailingNoise = rawAfterTokens.some((w) => HINGLISH_FILLER_TOKEN_RE.test(w));
    const picked = !hasTrailingNoise ? cleanHindiNounPhrase(rawAfterTokens.join(' ')) : afterLabel;
    if (picked.length >= 3 && !HINGLISH_FILLER_TOKEN_RE.test(picked)) {
      return truncateOnWordBoundary(picked, 30);
    }
  }

  if (beforeStrong) {
    return truncateOnWordBoundary(beforeClean, 30);
  }
  if (/किराया|kiraya/i.test(beforeClause) && /प्रति\s*महीना|per\s*month/i.test(afterPunctPart)) {
    return /[\u0900-\u097F]/.test(fullText) ? 'किराया / महीना (लागत)' : 'Kiraya / Month';
  }
  if (afterLabel.length >= 3 && !HINGLISH_FILLER_TOKEN_RE.test(afterLabel) && !/^(प्रति\s*महीना|के\s*लिए)/u.test(afterClean)) {
    return truncateOnWordBoundary(afterLabel, 30);
  }

  const isDev = /[\u0900-\u097F]/.test(fullText);
  if (sentiment === 'profit') return isDev ? 'मुनाफा / बचत' : 'Profit / Saving';
  if (sentiment === 'loss') return isDev ? 'खर्च / नुकसान' : 'Interest / Cost';
  return isDev ? 'मुख्य आँकड़ा' : 'Key Figure';
}

export function normalizeCurrencyTokenKey(raw: string): string {
  return normalizeDevanagariDigits(String(raw || ''))
    .replace(/\s+/g, '')
    .replace(/[,.;:।!?…"'()\[\]{}]+$/g, '')
    .replace(/^["'(\[{]+/g, '')
    .toLowerCase();
}

export function buildCurrencyPolarityMap(
  events: ReadonlyArray<Pick<ScriptNumberPopEvent, 'rawText' | 'displayValue' | 'sentiment'>>
): Record<string, FinancialValueSentiment> {
  const map: Record<string, FinancialValueSentiment> = {};
  for (const ev of events) {
    const kRaw = normalizeCurrencyTokenKey(ev.rawText);
    const kDisp = normalizeCurrencyTokenKey(ev.displayValue);
    const kRawNoComma = kRaw.replace(/,/g, '');
    const kDispNoComma = kDisp.replace(/,/g, '');
    if (kRaw && !(kRaw in map)) map[kRaw] = ev.sentiment;
    if (kDisp && !(kDisp in map)) map[kDisp] = ev.sentiment;
    if (kRawNoComma && !(kRawNoComma in map)) map[kRawNoComma] = ev.sentiment;
    if (kDispNoComma && !(kDispNoComma in map)) map[kDispNoComma] = ev.sentiment;
    const digitsOnly = kDispNoComma.replace(/[^\d.]/g, '');
    if (digitsOnly && !(digitsOnly in map)) map[digitsOnly] = ev.sentiment;
  }
  return map;
}

export function lookupCurrencyPolarity(
  token: string,
  polarityMap?: Record<string, FinancialValueSentiment> | Map<string, FinancialValueSentiment>
): FinancialValueSentiment | undefined {
  if (!polarityMap) return undefined;
  const get = (k: string) => (polarityMap instanceof Map ? polarityMap.get(k) : polarityMap[k]);
  const key = normalizeCurrencyTokenKey(token);
  if (!key) return undefined;
  const direct = get(key);
  if (direct) return direct;
  const noComma = key.replace(/,/g, '');
  const byNoComma = get(noComma);
  if (byNoComma) return byNoComma;
  // Also try matching normalized ₹ + digits or bare digits if currency/percent symbol present
  if (/[₹$€£%]/.test(noComma)) {
    const stripped = noComma.replace(/^[₹$€£]/, '').replace(/%$/, '');
    const symMatch = get(`₹${stripped}`) || get(`${stripped}%`) || get(stripped);
    if (symMatch) return symMatch;
  }
  return undefined;
}

function getSentenceBounds(text: string, idx: number, len: number): [number, number] {
  let s = 0;
  for (let i = idx - 1; i >= 0; i--) {
    if (/[।!?]/.test(text[i])) {
      s = i + 1;
      break;
    }
  }
  let e = text.length;
  for (let i = idx + len; i < text.length; i++) {
    if (/[।!?]/.test(text[i])) {
      e = i;
      break;
    }
  }
  return [s, e];
}

export function extractMoneyAndNumberEvents(params: {
  text: string;
  spokenStartSec: number;
  spokenEndSec: number;
  wordBoundaries?: EdgeWordBoundary[];
  leadingTrimSec?: number;
  maxEventsPerScene?: number;
  isHindi?: boolean;
}): ScriptNumberPopEvent[] {
  const text = String(params.text || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];

  const startSec = Math.max(0, params.spokenStartSec);
  const endSec = Math.max(startSec + 0.8, params.spokenEndSec);
  const span = Math.max(0.8, endSec - startSec);
  const maxEvents = Math.max(1, params.maxEventsPerScene ?? 4);
  const boundaries = params.wordBoundaries || [];
  const leadTrim = params.leadingTrimSec || 0;

  const rawMatches: Array<{
    raw: string;
    norm: string;
    index: number;
    hasCurrencyOrPct: boolean;
    numericVal: number;
  }> = [];

  for (const m of text.matchAll(MONEY_OR_NUMBER_RE)) {
    const raw = (m[0] || '').trim().replace(/[,.;:।!?]+$/g, '');
    const index = m.index ?? 0;
    if (!raw) continue;
    const norm = normalizeDevanagariDigits(raw);
    const digitsOnly = norm.replace(/[^\d.]/g, '');
    const numericVal = Number(digitsOnly);
    if (!Number.isFinite(numericVal)) continue;

    const hasCurrencyOrPct = /[₹$€£%]|rs\.?|inr|usd|करोड़|लाख|हज़ार|हजार|crore|lakh|रुपये|रुपए|rupee|प्रतिशत|percent|x$/i.test(raw);
    const afterSlice = text.slice(index + raw.length, index + raw.length + 22);
    const beforeSlice = text.slice(Math.max(0, index - 16), index);

    // Skip calendar years (1800..2099), box/item counts, or tiny counts unless currency/percentage attached
    const isLikelyYear = !hasCurrencyOrPct && /^(?:1[89]\d{2}|20\d{2})$/.test(digitsOnly);
    const isNoiseCounter =
      !hasCurrencyOrPct &&
      (YEAR_OR_NOISE_UNIT_RE.test(afterSlice) ||
        /(?:साल|सन|year|in|from|since)\s*$/i.test(beforeSlice) ||
        (numericVal < 15 && !/\./.test(digitsOnly)));
    if (isLikelyYear || isNoiseCounter) continue;

    rawMatches.push({ raw, norm, index, hasCurrencyOrPct, numericVal });
  }

  if (rawMatches.length === 0) return [];

  const events: ScriptNumberPopEvent[] = [];
  let lastTriggerSec = -10;
  const minGapSec = Math.min(1.65, Math.max(0.95, span / Math.max(2, rawMatches.length + 0.5)));

  for (let idx = 0; idx < rawMatches.length; idx++) {
    if (events.length >= maxEvents) break;
    const item = rawMatches[idx];
    const [sentStart, sentEnd] = getSentenceBounds(text, item.index, item.raw.length);
    const sentenceSlice = text.slice(sentStart, sentEnd).trim();
    const localContext = text.slice(
      Math.max(sentStart, item.index - 48),
      Math.min(sentEnd, item.index + item.raw.length + 48)
    );
    const sentiment = classifyFinancialSentiment(localContext || sentenceSlice, item.raw);

    // Resolve exact spoken timestamp via Edge word boundaries when possible
    let triggerSec = startSec + (item.index / Math.max(1, text.length)) * span;
    if (boundaries.length > 0) {
      const targetDigits = normalizeDevanagariDigits(item.raw).replace(/[^\d]/g, '');
      const approxProgress = item.index / Math.max(1, text.length);
      let bestWb: EdgeWordBoundary | null = null;
      let bestDist = Infinity;
      for (let wi = 0; wi < boundaries.length; wi++) {
        const wbDigits = normalizeDevanagariDigits(boundaries[wi].text).replace(/[^\d]/g, '');
        if (targetDigits && wbDigits && (wbDigits.includes(targetDigits.slice(0, 3)) || targetDigits.includes(wbDigits))) {
          const wbProgress = wi / Math.max(1, boundaries.length);
          const d = Math.abs(wbProgress - approxProgress);
          if (d < bestDist) {
            bestDist = d;
            bestWb = boundaries[wi];
          }
        }
      }
      if (bestWb) {
        triggerSec = Math.max(startSec, Math.min(endSec - 0.55, startSec + Math.max(0, bestWb.offsetSec - leadTrim)));
      }
    }

    // Space callouts cleanly so badges never overlap while keeping key values visible
    if (triggerSec - lastTriggerSec < minGapSec) {
      if (lastTriggerSec + minGapSec <= endSec - 0.7) {
        triggerSec = lastTriggerSec + minGapSec;
      } else {
        continue;
      }
    }
    const maxAllowedDur = Math.max(0.85, endSec - triggerSec);
    const durationSec = Number(Math.min(2.35, Math.max(1.05, maxAllowedDur)).toFixed(3));
    if (triggerSec >= endSec - 0.45) continue;

    // Trim previous badge's duration slightly so two pop-ins never sit on screen at the same instant
    if (events.length > 0) {
      const prev = events[events.length - 1];
      if (prev.triggerSec + prev.durationSec > triggerSec - 0.08) {
        prev.durationSec = Number(Math.max(0.75, triggerSec - prev.triggerSec - 0.08).toFixed(3));
      }
    }

    lastTriggerSec = triggerSec;
    const isHindi = params.isHindi !== false;
    const sentimentTag =
      sentiment === 'profit'
        ? isHindi
          ? 'कमाई / बचत'
          : 'PROFIT / SAVING'
        : sentiment === 'loss'
          ? isHindi
            ? 'खर्च / नुकसान'
            : 'COST / LOSS'
          : isHindi
            ? 'मुख्य आँकड़ा'
            : 'KEY FIGURE';

    const displayVal = compactUnitText(item.raw);
    const formattedDisplay =
      item.hasCurrencyOrPct || displayVal.startsWith('₹') || displayVal.startsWith('$') || displayVal.endsWith('%')
        ? displayVal
        : /रुप|rupee|पैसे|कमाई|खर्च|लागत|मुनाफा|नुकसान/i.test(localContext)
          ? `₹${displayVal}`
          : displayVal;

    events.push({
      id: `num_${idx}`,
      rawText: item.raw,
      displayValue: formattedDisplay,
      contextLabel: buildContextLabel(text, item.index, item.raw.length, sentiment),
      sentiment,
      sentimentTag,
      triggerSec: Number(triggerSec.toFixed(3)),
      durationSec,
      charIndex: item.index,
      sfxKind: sentiment === 'profit' ? 'profit_chime' : sentiment === 'loss' ? 'loss_thud' : 'number_pop',
    });
  }

  return events;
}

const VS_PHRASE_RE =
  /([A-Za-z\u0900-\u097F0-9₹$%.,\s]{3,48}?)\s+(?:vs\.?|versus|बनाम|मुक़ाबले|मुकाबले)\s+([A-Za-z\u0900-\u097F0-9₹$%.,\s]{3,48})/iu;

export function detectSplitComparisonCard(params: {
  scene: Pick<MBSceneBeat, 'label' | 'role' | 'narrationLine' | 'narrationDevanagari' | 'narrationHinglish' | 'onScreenCaption' | 'overlays'>;
  text: string;
  startSec: number;
  endSec: number;
  numberEvents?: ScriptNumberPopEvent[];
  isHindi?: boolean;
}): SplitComparisonCardSpec | null {
  const startSec = Math.max(0, params.startSec);
  const endSec = Math.max(startSec + 1.0, params.endSec);
  const dur = endSec - startSec;
  if (dur < 3.0) return null;

  const isHindi = params.isHindi !== false;
  const fullText = `${params.scene.label || ''} . ${params.text} . ${params.scene.onScreenCaption || ''}`.trim();

  // Case 1: Explicit bar_compare / leverage_math overlay points
  const dg = params.scene.overlays?.dataGraphic;
  if (dg && (dg.type === 'bar_compare' || dg.type === 'leverage_math') && dg.dataPoints.length >= 2) {
    const p0 = dg.dataPoints[0];
    const p1 = dg.dataPoints[1];
    const unit = (dg.unit || '').trim();
    const fmt = (v: number) => (unit === '%' ? `${v}%` : unit.startsWith('₹') || unit.startsWith('$') ? `${unit[0]}${v.toLocaleString('en-US')}` : `${v.toLocaleString('en-US')}${unit ? ` ${unit}` : ''}`);
    const s0 = classifyFinancialSentiment(p0.label, fmt(p0.value));
    const s1 = classifyFinancialSentiment(p1.label, fmt(p1.value));
    return {
      title: (dg.title || (isHindi ? 'तुलना विश्लेषण' : 'SIDE-BY-SIDE COMPARISON')).slice(0, 44),
      left: {
        label: p0.label.slice(0, 26),
        value: fmt(p0.value),
        sentiment: s0 === 'neutral' ? 'loss' : s0,
      },
      right: {
        label: p1.label.slice(0, 26),
        value: fmt(p1.value),
        sentiment: s1 === 'neutral' ? 'profit' : s1,
      },
      footerNote: dg.highlightNote?.slice(0, 56),
      startSec: Number((startSec + Math.min(0.8, dur * 0.14)).toFixed(3)),
      durationSec: Number(Math.min(4.2, Math.max(2.6, dur * 0.44)).toFixed(3)),
    };
  }

  // Case 2: Explicit "A vs B" or "A बनाम B" pattern — match inside narration text first so labels never bleed across " . "
  const vsMatch =
    String(params.text || '').match(VS_PHRASE_RE) ||
    String(params.scene.onScreenCaption || '').match(VS_PHRASE_RE) ||
    String(params.scene.label || '').match(VS_PHRASE_RE) ||
    fullText.match(VS_PHRASE_RE);
  if (vsMatch) {
    const rawLeft = vsMatch[1]
      .replace(/^[.,;:—–\s]+/, '')
      .replace(/^(?:तुलना\s*कीजिए|compare|आइए\s*देखते\s*हैं)\s*[:—–-]?\s*/iu, '')
      .trim();
    const rawRight = vsMatch[2].split(/[।!?;—–.]/)[0]?.trim() || vsMatch[2].trim();
    if (rawLeft.length >= 3 && rawRight.length >= 3) {
      let leftNums = rawLeft.match(/[₹$€£]?\s*[\d,]+(?:\.[\d]+)?%?/)?.[0]?.trim();
      let rightNums = rawRight.match(/[₹$€£]?\s*[\d,]+(?:\.[\d]+)?%?/)?.[0]?.trim();
      let sLeft = classifyFinancialSentiment(rawLeft, leftNums || '');
      let sRight = classifyFinancialSentiment(rawRight, rightNums || '');
      let footerNote: string | undefined;

      // If numbers aren't inline in "A बनाम B", look at extracted number events in the same scene
      // (e.g. "Normal Shop Setup बनाम Home Setup। दुकान का किराया: ₹8,000 प्रति महीना (लागत)। घर से शुरुआत: ₹0 किराया (बचत)।")
      const evs = params.numberEvents || [];
      if (!leftNums && !rightNums && evs.length >= 2) {
        const ev0 = evs[0];
        const ev1 = evs[1];
        leftNums = ev0.displayValue;
        rightNums = ev1.displayValue;
        sLeft = ev0.sentiment;
        sRight = ev1.sentiment;
        const leftCtx = ev0.contextLabel ? ` · ${ev0.contextLabel.replace(/[()]/g, '').trim()}` : '';
        const rightCtx = ev1.contextLabel ? ` · ${ev1.contextLabel.replace(/[()]/g, '').trim()}` : '';
        footerNote = `${truncateOnWordBoundary(`${ev0.displayValue}${leftCtx}`, 28)}  |  ${truncateOnWordBoundary(`${ev1.displayValue}${rightCtx}`, 28)}`;
      }

      const leftLabel = rawLeft.replace(rawLeft.match(/[₹$€£]?\s*[\d,]+(?:\.[\d]+)?%?/)?.[0] || '', '').trim().slice(0, 28) || rawLeft.slice(0, 28);
      const rightLabel = rawRight.replace(rawRight.match(/[₹$€£]?\s*[\d,]+(?:\.[\d]+)?%?/)?.[0] || '', '').trim().slice(0, 28) || rawRight.slice(0, 28);

      return {
        title: isHindi ? `${leftLabel} बनाम ${rightLabel}`.slice(0, 44) : `${leftLabel} VS. ${rightLabel}`.slice(0, 44),
        left: {
          label: leftLabel,
          value: leftNums || rawLeft.slice(0, 18),
          sentiment: sLeft === 'neutral' && sRight === 'profit' ? 'loss' : sLeft,
        },
        right: {
          label: rightLabel,
          value: rightNums || rawRight.slice(0, 18),
          sentiment: sRight === 'neutral' && sLeft === 'loss' ? 'profit' : sRight,
        },
        footerNote,
        startSec: Number((startSec + Math.min(0.7, dur * 0.15)).toFixed(3)),
        durationSec: Number(Math.min(4.2, Math.max(2.5, dur * 0.46)).toFixed(3)),
      };
    }
  }

  // Case 3: Contrasting profit vs loss figures inside the same scene (e.g., Revenue ₹10,000 vs Profit ₹140)
  const evs = params.numberEvents || [];
  const profitEv = evs.find((e) => e.sentiment === 'profit');
  const lossEv = evs.find((e) => e.sentiment === 'loss');
  if (profitEv && lossEv && profitEv.displayValue !== lossEv.displayValue) {
    const first = lossEv.charIndex < profitEv.charIndex ? lossEv : profitEv;
    const second = first === lossEv ? profitEv : lossEv;
    const midStart = Math.max(startSec + 0.5, Math.min(endSec - 2.6, Math.max(first.triggerSec, second.triggerSec) - 0.3));
    return {
      title: isHindi ? 'कमाई बनाम असली लागत' : 'REVENUE VS. REAL COST',
      left: {
        label: first.contextLabel || (first.sentiment === 'loss' ? 'लागत / खर्च' : 'कुल कमाई'),
        value: first.displayValue,
        sentiment: first.sentiment,
      },
      right: {
        label: second.contextLabel || (second.sentiment === 'profit' ? 'असली मुनाफा' : 'लागत / खर्च'),
        value: second.displayValue,
        sentiment: second.sentiment,
      },
      startSec: Number(midStart.toFixed(3)),
      durationSec: Number(Math.min(3.8, Math.max(2.2, endSec - midStart - 0.3)).toFixed(3)),
    };
  }

  return null;
}

export function pickBeatVisualIcon(
  text: string,
  sentiment: FinancialValueSentiment,
  role: MBSceneBeat['role'],
  beatIdx: number
): MotionIconKind {
  const lower = (text || '').toLowerCase();
  if (/vs|versus|बनाम|तुलना|difference|अंतर/.test(lower)) return 'scale_compare';
  if (/bank|vault|rbi|reserve|gold|बैंक|सोना|रिज़र्व/.test(lower)) return 'bank_vault';
  if (/scam|fraud|risk|danger|warning|crash|घोटाला|खतरा|नुकसान|घाटा/.test(lower) || sentiment === 'loss') {
    return beatIdx % 2 === 0 ? 'loss_down' : 'alert_shield';
  }
  if (/profit|margin|income|growth|revenue|मुनाफा|कमाई|फायदा|लाभ/.test(lower) || sentiment === 'profit') {
    return 'profit_up';
  }
  if (role === 'twist' || role === 'mystery') return 'alert_shield';
  return 'rupee_stack';
}

export function extractBoldBeatHeadline(
  text: string,
  fallbackCaption: string,
  beatIndex: number,
  totalBeats: number
): string {
  const clean = String(text || fallbackCaption || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'KEY INSIGHT';
  // Split only at natural sentence/clause endings or conjunction transitions — never leave dangling dashes
  const clauses = clean
    .split(/(?<=[।.!?])\s+|;\s+|,\s+|\s+(?=(?:isiliye|lekin|magar|kyunki|taaki|jabki|इसलिए|लेकिन|मगर|क्योंकि|ताकि|जबकि)\b)/iu)
    .map((c) => c.replace(/[\s—–:;,]+$/u, '').trim())
    .filter((c) => c.length >= 8);
  if (clauses.length === 0) return truncateOnWordBoundary(clean, 84);
  const picked = clauses[Math.min(clauses.length - 1, Math.floor((beatIndex / Math.max(1, totalBeats)) * clauses.length))];
  if (picked.length <= 92) return picked;
  return truncateOnWordBoundary(picked, 86);
}
