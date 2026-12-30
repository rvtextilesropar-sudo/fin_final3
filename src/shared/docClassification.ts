import type { MBEpic, MBPillar, MBSceneBeat, MBScriptBlueprint } from './mbRahasyaTypes';

export interface ClassificationResult {
  epic: MBEpic;
  pillar: MBPillar;
  reason: string;
  changed: boolean;
}

const PERSONAL_FINANCE_RE =
  /\b(salary|promotion|raise|lifestyle creep|saving|savings|auto[- ]?saving|auto[- ]?transfer|emergency fund|impulse|coffee|latte|budget|spending|willpower|habit|circle of competence|compound(?:ing)?|after 50|big 3|paycheck|monthly expense|net worth|frugality|emi trap|credit card)\b|सैलरी|तनख़्वाह|वेतन|बचत|ख़र्च|ऑटो[- ]?ट्रांसफ़र|इमरजेंसी फंड|आदत|कॉफ़ी|बजट|नौकरी जाने/i;

const INDIA_FINANCE_RE =
  /\b(india|indian|mumbai|dalal street|rbi|sebi|rupee|inr|crore|lakh|bharat|harshad|satyam|yes bank|sahara|demonetisation|upi|sensex|nifty|reliance|tata|infosys)\b|भारत|भारतीय|मुंबई|दलाल स्ट्रीट|आरबीआई|सेबी|रुपया|करोड़|लाख|नोटबंदी|बैंक रसीद/i;

const CRISIS_CRASH_RE =
  /\b(crash|collapse|bank run|scam|fraud|bailout|ltcm|svb|silicon valley bank|lehman|enron|2008\s+(?:crisis|crash|recession|meltdown|financial|subprime|collapse)|1992\s+(?:scam|crash|crisis|harshad|br)|1929|lost decade|bubble|insolven\w*|bankrupt\w*|(?:debt|bond|loan|sovereign|payment|credit)\s+default|ponzi|hyperinflation|freeze|halted|meltdown|subprime|contagion)\b|घोटाला|कांड|ठप|दिवालिया|(?:आर्थिक|वित्तीय|बैंकिंग|बाज़ार|बाजार|मंदी)\s+संकट|धोखाधड़ी|बेलआउट|पोंज़ी|क्रैश/i;

const BILLIONAIRE_RE =
  /\b(buffett|warren|munger|charlie|bezos|musk|gates|ambani|tata|jhunjhunwala|billionaire|wealth after 50|circle of competence)\b|बफेट|अंबानी|झुनझुनवाला|अरबपति/i;

const CORPORATE_WARS_RE =
  /\b(nokia|kodak|blackberry|blockbuster|apple|samsung|microsoft|sony|monopoly|market share|empire|boardroom|acquired|takeover|rival)\b|नोकिया|कोडैक|फ़ोन|कंपनी|साम्राज्य|बिक गई/i;

const US_CONTEXT_RE =
  /\b(u\.?s\.?\s+consumer|bls|bureau of labor statistics|consumer expenditure survey|federal reserve|wall street|sec filing|401k|roth ira)\b/i;

/**
 * Deterministically classifies a documentary story into the best-matching epic & pillar.
 * Only overrides an existing classification when it clearly conflicts (e.g. a personal-finance
 * savings story tagged as `crises/market_crashes`).
 */
export function classifyEpicAndPillar(input: {
  title: string;
  summary?: string;
  scenes?: Array<Pick<MBSceneBeat, 'label' | 'narrationLine' | 'onScreenCaption'>>;
  currentEpic?: MBEpic;
  currentPillar?: MBPillar;
}): ClassificationResult {
  const text = [
    input.title || '',
    input.summary || '',
    ...(input.scenes || []).slice(0, 6).map((s) => `${s.label || ''} ${s.onScreenCaption || ''} ${s.narrationLine || ''}`),
  ].join(' ');

  const isPersonalTitleStrong =
    /\b(salary|promotion|raise|lifestyle creep|saving|savings|auto[- ]?saving|auto[- ]?transfer|emergency fund|impulse|coffee|latte|willpower|habit|after 50|big 3|paycheck|monthly expense|frugality|emi trap|credit card)\b|सैलरी|तनख़्वाह|वेतन|बचत|ऑटो[- ]?ट्रांसफ़र|इमरजेंसी फंड|आदत|कॉफ़ी|नौकरी जाने/i.test(
      input.title || ''
    );
  const isPersonal = PERSONAL_FINANCE_RE.test(text);
  const titleAndSummary = `${input.title || ''} ${input.summary || ''}`;
  const isIndiaInTitleOrSummary = INDIA_FINANCE_RE.test(titleAndSummary);
  const bodyIndiaHits = (text.match(new RegExp(INDIA_FINANCE_RE.source, 'gi')) || []).length;
  const rawIsIndia = isIndiaInTitleOrSummary || bodyIndiaHits >= 4;
  const isUsOnly = US_CONTEXT_RE.test(text) && !isIndiaInTitleOrSummary && bodyIndiaHits < 4;
  const isIndia = rawIsIndia && !isUsOnly;
  const isCrisisTitle = CRISIS_CRASH_RE.test(input.title || '');
  const isCrisis = CRISIS_CRASH_RE.test(text);
  const isBillionaire = BILLIONAIRE_RE.test(text);
  const isCorpWar = CORPORATE_WARS_RE.test(text);

  let nextEpic: MBEpic = input.currentEpic || 'empires';
  let nextPillar: MBPillar = input.currentPillar || 'hidden_money_truths';
  let reason = 'kept_existing';

  const currentIsCrisisDefault =
    (!input.currentEpic || input.currentEpic === 'crises') &&
    (!input.currentPillar || input.currentPillar === 'market_crashes');
  const currentIsGenericEmpiresDefault =
    input.currentEpic === 'empires' &&
    (!input.currentPillar || input.currentPillar === 'hidden_money_truths');
  const currentIsDefaultFallback = currentIsCrisisDefault || currentIsGenericEmpiresDefault;

  if (isPersonal && (!isCrisis || (isPersonalTitleStrong && !isCrisisTitle)) && (!isCorpWar || isPersonalTitleStrong)) {
    nextEpic = isIndia ? 'india' : 'empires';
    if (isBillionaire) {
      nextPillar = 'billionaire_stories';
      reason = 'personal_finance_billionaire_match';
    } else if (/emergency fund|इमरजेंसी फंड|नौकरी जाने/i.test(input.title || '')) {
      nextPillar = 'middle_class_money';
      reason = 'middle_class_money_match';
    } else if (/willpower|impulse|habit|psychology|circle of competence|trap|illusion|default power|zero[- ]?willpower|big 3|coffee|latte|आदत|दिखावे|मानसिकता|इच्छाशक्ति/i.test(text)) {
      nextPillar = 'money_psychology';
      reason = 'money_psychology_match';
    } else {
      nextPillar = 'middle_class_money';
      reason = 'middle_class_money_match';
    }
  } else if (isCrisis) {
    nextEpic = isIndia ? 'india' : 'crises';
    if (/scam|fraud|ponzi|घोटाला|कांड|धोखाधड़ी/i.test(text)) {
      nextPillar = 'scams_and_frauds';
      reason = 'scam_fraud_match';
    } else if (/bank run|svb|silicon valley bank|central bank|reserve|rbi|banking|बैंक ठप/i.test(text)) {
      nextPillar = 'banking_and_currency';
      reason = 'banking_currency_match';
    } else {
      nextPillar = 'market_crashes';
      reason = 'crisis_crash_match';
    }
  } else if (isCorpWar) {
    nextEpic = isIndia ? 'india' : 'empires';
    nextPillar = 'corporate_wars';
    reason = 'corporate_wars_match';
  } else if (isBillionaire && currentIsDefaultFallback) {
    nextEpic = isIndia ? 'india' : 'empires';
    nextPillar = 'billionaire_stories';
    reason = 'billionaire_match';
  } else if (isIndia && currentIsDefaultFallback) {
    nextEpic = 'india';
    nextPillar = 'india_finance';
    reason = 'india_finance_match';
  } else if (currentIsCrisisDefault) {
    // Only keep crises/market_crashes if genuine crisis text exists
    nextEpic = 'empires';
    nextPillar = 'hidden_money_truths';
    reason = 'default_non_crisis_fallback';
  } else if (input.currentEpic === 'india' && isUsOnly) {
    nextEpic = 'empires';
    reason = 'non_india_us_context';
  }

  const changed = nextEpic !== input.currentEpic || nextPillar !== input.currentPillar;
  return { epic: nextEpic, pillar: nextPillar, reason: changed ? reason : 'kept_existing', changed };
}

/**
 * Aggressively removes typography, headline, text-rendering, quote, and title-literal
 * directives from image-generation prompts so Flux never bakes text into background art.
 */
export function sanitizeImagePromptNoText(raw: string, episodeTitlesToStrip?: string[]): string {
  let out = String(raw || '').trim();
  if (!out) return '';

  // Strip literal episode title phrases that coax Flux into rendering the title text
  if (episodeTitlesToStrip && episodeTitlesToStrip.length > 0) {
    for (const rawTitle of episodeTitlesToStrip) {
      const t = String(rawTitle || '').trim();
      if (t.length < 5) continue;
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'gi'), ' ');
      // Also strip colon-split halves (e.g. "The Promotion Trap")
      for (const part of t.split(/[:|—–]/)) {
        const p = part.trim();
        if (p.length >= 6) {
          const escP = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          out = out.replace(new RegExp(escP, 'gi'), ' ');
        }
      }
    }
  }

  out = out
    .replace(/\b(crisp|bold|clean|modern|minimal|editorial)?\s*typography\b[^.,;]*/gi, ' ')
    .replace(/\b(headline|title text|bold text|subtitle|caption|text overlay|lettering|font|watermark text|label reading|banner reading|stamped with|engraved with|written on|printed text|says)\b[^.,;]*/gi, ' ')
    .replace(/\b(illustrating|depicting the title|showing the title|featuring the title)\b\s*[:\-]?\s*[^.,;]*/gi, ' ')
    .replace(/["'“”‘’][^"'“”‘’]{2,90}["'“”‘’]/g, ' ')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    .trim();

  return out;
}

/**
 * Checks whether a stored thumbnail prompt is genuinely safe against baked-text instructions.
 */
export function isThumbnailPromptSafeTextFree(promptText: string | null | undefined): boolean {
  const pTxt = String(promptText || '').toLowerCase();
  if (!pTxt) return false;
  if (!(pTxt.includes('zero text') || pTxt.includes('no text'))) return false;
  // Reject positive text/typography cues that override negative "no text" clauses in Flux
  const positiveTextLeakRe =
    /\b(crisp typography|bold typography|headline reading|bold gold text|title reading|typography text|text overlay|neon typography|large title|says\s+["']|illustrating\s+the\s+[^,.]+:)\b/i;
  return !positiveTextLeakRe.test(pTxt);
}

/**
 * Returns a deterministic recurring protagonist descriptor for a story so cover + human scenes
 * maintain visual continuity across cuts instead of switching ages/ethnicities every scene.
 */
export function inferConsistentProtagonist(
  blueprint: Pick<MBScriptBlueprint, 'epic' | 'title' | 'titleHinglish' | 'characters'> & { summary?: string; conceptBreakdown?: string }
): string | null {
  const combined = `${blueprint.title || ''} ${blueprint.titleHinglish || ''} ${blueprint.summary || blueprint.conceptBreakdown || ''}`.toLowerCase();
  if (/rockefeller|रॉकफेलर|standard oil|pipeline|oil baron/.test(combined)) {
    return 'consistent recurring subject: stern late-19th-century American oil industrialist in his late 40s, clean-shaven, sharp receding hair, dark Victorian wool frock coat and high white collar';
  }
  if (/kahneman|tversky|loss aversion|खोने का दर्द|behavioral/.test(combined)) {
    return 'consistent recurring subject: thoughtful middle-aged Indian investor in his late 30s with neat hair and smart casual blazer holding calm reflective posture';
  }
  if (/1991|47 tonne|46\.9|gold|सोना|rbi|bank of england|balance of payments/.test(combined)) {
    return 'consistent recurring subject: composed early-1990s Indian senior central-bank official in his early 50s wearing a classic charcoal suit and horn-rimmed glasses';
  }
  if (/buffett|बफेट|warren/.test(combined)) {
    return 'consistent recurring subject: distinguished elderly American investor in his late 70s wearing classic rimless glasses and a dark wool suit';
  }
  if (/nokia|नोकिया|ceo|boardroom|exec/.test(combined)) {
    return 'consistent recurring subject: sharp mid-40s Nordic corporate executive in a tailored charcoal suit with clean hair';
  }
  if (/harshad|1992|dalal|scam|कांड/.test(combined)) {
    return 'consistent recurring subject: early-1990s Indian stockbroker in his late 30s with a crisp white shirt and vintage dark blazer';
  }
  if (PERSONAL_FINANCE_RE.test(combined) || blueprint.epic === 'india') {
    return 'consistent recurring subject: authentic Indian salaried professional in his early 30s with short neat black hair, light trimmed beard, wearing a smart dark navy button-down shirt';
  }
  return null;
}

const TOPIC_SHOT_B_POOLS: Array<{ re: RegExp; shots: string[] }> = [
  {
    re: /1991|47\s*tonne|gold|bullion|सोना|reserve|rbi|bank of england|bank of japan|vault|ubs/i,
    shots: [
      'macro cinematic photograph of unmarked brushed 24K gold bullion bars stacked symmetrically inside a shadowed reinforced steel bank vault, dramatic overhead beam, zero stamped words, zero text',
      'wide moody night shot of a vintage cargo aircraft waiting on rain-slicked tarmac under cold sodium floodlights with armored transport convoy silhouettes in the distance, zero liveries, zero text',
      'architectural dusk view of grand neoclassical stone reserve bank facade columns shrouded in light blue fog, warm interior window glow, zero signage, zero text',
      'dramatic low-key close-up of massive circular steel bank vault door locking bolts and polished brass wheel spokes in deep emerald shadow, zero numbers, zero text',
      'wide editorial establishing shot of vintage 1990s Mumbai sandstone heritage banking quarter at dawn under quiet monsoon sky, empty wet street, zero signs, zero text',
      'atmospheric still-life of antique brass balance scales holding dark iron weight versus gleaming gold ingot on dark mahogany table, warm rim lighting, zero text',
    ],
  },
  {
    re: /rockefeller|standard oil|pipeline|refiner|tank car|oil|तेल|पाइपलाइन|petrol|barrel/i,
    shots: [
      'wide atmospheric late-19th-century documentary shot of iron oil pipelines stretching across misty Appalachian valley at dusk, dramatic warm lantern rim light, zero signs, zero text',
      'cinematic historical view of black steel oil refinery smokestacks rising into glowing amber-indigo twilight sky with soft steam plumes, 35mm grain, zero logos, zero text',
      'moody wide shot of dark steel rail tank cars lined along glistening wet railway tracks in evening fog, warm locomotive headlamp haze, zero lettering, zero text',
      'macro period photograph of riveted cast-iron pipeline valves and heavy brass pressure wheel glistening with dew in low tungsten light, zero numbers, zero text',
      'wide architectural establishing shot of austere Gilded Age red-brick industrial headquarters overlooking dark harbor water at twilight, zero text',
      'dramatic dusk silhouette of early wooden oil derricks across foggy Pennsylvania hills under stormy slate-blue clouds, authentic vintage film tone, zero text',
    ],
  },
  {
    re: /nokia|नोकिया|finland|espOO|symbian|iphone|smartphone|telecom|मोबाइल|फ़ोन/i,
    shots: [
      'wide serene Nordic twilight shot of minimalist glass corporate headquarters beside a snow-dusted pine forest and frozen Finnish lake reflecting soft blue sky, zero logos, zero text',
      'empty sleek Scandinavian glass boardroom overlooking snowy birch trees through floor-to-ceiling windows, cold silver daylight and moody shadows, zero text',
      'dramatic dark studio macro photograph of a cracked matte black glass slab resting beside brushed aluminum architectural edge under opposing cobalt and amber gels, zero screen UI, zero text',
      'wide atmospheric shot of modern telecom steel lattice tower rising into stormy northern blue twilight mist, subtle distant amber beacon light, zero text',
      'cinematic interior corridor of minimalist curved frosted glass and dark steel inside a deserted Nordic R&D building at dusk, zero signage, zero text',
      'moody rain-streaked glass window overlooking glowing modern global tech district towers fading into dense evening fog, cold cyan-blue grade, zero text',
    ],
  },
  {
    re: /loss aversion|kahneman|tversky|खोने का दर्द|psychology|10,?000|₹10|bias|risk|fear|डर/i,
    shots: [
      'minimalist conceptual studio shot of precision brass balance scales tipped heavily to one side in dramatic chiaroscuro spotlight on dark slate stone, zero text',
      'macro photograph of tall dark glass dominoes standing in a curved arc with one tilted over obsidian surface under sharp amber rim light, zero text',
      'cinematic close-up of a single cracked crystal prism casting split crimson and emerald light beams across dark walnut timber, shallow depth of field, zero text',
      'moody architectural wide view of an empty sunlit corridor dividing deep shadow left from bright warm daylight right, clean psychological contrast, zero text',
      'dramatic overhead still-life of smooth dark river stones balanced precariously beside a single heavy polished gold coin on charcoal cloth, zero text',
      'quiet dusk view from an apartment balcony overlooking calm city traffic trails fading into twilight indigo, warm tungsten lamp bokeh, zero text',
    ],
  },
  {
    re: /harshad|1992|dalal|bank receipt|brs|बैंक रसीद|stockbroker|trading|scam|घोटाला|कांड/i,
    shots: [
      'wide atmospheric 1990s dusk shot of Dalal Street Mumbai heritage sandstone stock exchange neighborhood illuminated by warm sodium streetlamps and monsoon puddles, zero signage, zero text',
      'cinematic empty heritage wooden trading hall interior in golden late-afternoon light shafts with dust motes drifting across polished dark desks, zero text',
      'dramatic low-key interior shot of tall vintage dark teakwood banking hall pillars and heavy brass teller grilles in quiet evening shadow, zero text',
      'macro period still-life of tied bundles of unmarked aged cream ribbon folders and unlit brass desk lamp on dark green leather desk blotter, zero readable writing, zero text',
      'wide moody twilight shot of Mumbai colonial stone banking fort district framed by wet basalt cobblestones and soft amber reflections, zero text',
      'empty shadowed concrete bank vault corridor with rhythmic fluorescent strips receding into darkness, stark noir documentary framing, zero text',
    ],
  },
];

const DIVERSE_SHOT_B_ARCHETYPES: Record<MBEpic, string[]> = {
  empires: [
    'wide architectural establishing shot of a sleek glass apartment lobby and warm tungsten hallway, zero people, zero text',
    'minimalist conceptual still-life of a sleek dark glass hourglass, metallic key fob, and folded dark leather wallet on slate stone, dramatic side lighting, zero hands, zero text',
    'cinematic dusk exterior wide shot of glowing city highway light trails and modern high-rise balconies, deep amber and charcoal palette, zero text',
    'calm interior macro shot of a ceramic coffee cup and brushed steel thermos beside a sunlit window overlooking trees, warm natural bokeh, zero text',
    'architectural upward perspective of monolithic glass corporate towers reflecting golden sunset clouds, ultra-crisp 35mm lens, zero text',
    'editorial interior shot of an empty minimalist wooden dining table with morning sunlight casting geometric shadows, serene wealth atmosphere, zero text',
    'macro studio photograph of brushed titanium chess pieces arranged on a dark matte obsidian board, shallow depth of field, zero text',
    'sleek luxury electric sedan parked inside a dim concrete residential garage under cool overhead strip light, reflection on hood, zero license plates, zero text',
    'panoramic dusk view of upscale suburban townhouses with warm illuminated bay windows against deep twilight blue sky, zero text',
    'close-up still life of polished brass balance scales and smooth river stones on dark walnut timber, soft rim lighting, zero text',
    'quiet modern home office desk at golden hour with an abstract matte monitor reflection, leather chair, and bonsai plant, zero screen UI, zero text',
    'dramatic architectural spiral staircase of white travertine stone and bronze railing illuminated from skylight above, zero people, zero text',
    'editorial overhead still life of heavy dark velvet curtains beside a glowing crystal tumbler filled with iced amber tea, zero text',
    'wide establishing shot of a tranquil botanical courtyard atrium inside an ultra-modern glass headquarters, soft morning fog, zero text',
    'cinematic close-up of rain droplets glistening along an apartment window overlooking blurred bokeh city lights at night, zero text',
  ],
  crises: [
    'wide atmospheric shot of an empty rain-slicked financial district street at night with glowing reflections on wet asphalt, zero text',
    'dramatic chiaroscuro wide view of a grand stone bank exterior with massive columns shrouded in dusk mist, zero signage, zero text',
    'conceptual still-life of dark glass hourglass resting on brushed obsidian metal under moody crimson rim light, zero hands, zero text',
    'architectural shot of an empty glass-walled corporate conference room overlooking a foggy city skyline at twilight, zero text',
    'macro photograph of gleaming gold bullion bars stacked inside a shadowed steel vault interior, zero stamped lettering, zero text',
    'cinematic wide view of empty trading floor desks with glowing blank dark monitors in dramatic cold blue twilight, zero text',
    'close-up industrial photograph of heavy steel bank vault locking bolts and brass tumbler spokes in dramatic low-key light, zero numbers, zero text',
    'moody wide shot of mist rolling across silent steel cargo docks and motionless container cranes at blue hour, zero container lettering, zero text',
    'dramatic editorial still-life of shattered obsidian glass shards beside an upright dark rook chess piece on slate stone, zero text',
    'stormy twilight wide architectural view of dark thunderheads gathering behind symmetrical glass skyscrapers, electric blue tones, zero text',
    'quiet dimly lit subterranean marble subway concourse at midnight with wet reflections and rhythmic warm sodium lamps, zero signs, zero text',
    'conceptual macro of frayed steel suspension cable strands taut under dramatic overhead tungsten spotlight against deep shadow, zero text',
    'vast empty minimalist auditorium with rows of dark crimson velvet seating illuminated by a single overhead cone of white light, zero text',
    'cold silver moonlight reflecting across choppy black harbor water toward distant glowing industrial bridge towers, zero text',
    'austere concrete brutalist treasury facade framed through heavy wrought-iron courtyard gates in crisp winter fog, zero signage, zero text',
  ],
  india: [
    'wide twilight documentary shot of Mumbai modern skyline and glowing sea-link highway reflections over dark water, zero text',
    'architectural wide shot of heritage sandstone financial district colonnades in warm golden monsoon dusk, zero signage, zero text',
    'editorial still-life of matte brass lamp, modern sleek apartment keys, and ceramic chai cup on dark teak wood, zero hands, zero text',
    'cinematic evening view from a high-rise Indian balcony overlooking warm city traffic trails and lit apartments, zero text',
    'minimalist architectural interior of a sunlit modern Indian living room with indoor plants and calm warm wood tones, zero text',
    'dramatic wide shot of dark rain clouds gathering over sleek Mumbai glass office towers at sunset, rich amber-blue contrast, zero text',
    'serene courtyard colonnade of warm sandstone arches casting rhythmic monsoon shadows across wet basalt flagstones, zero people, zero text',
    'macro still-life of solid matte gold jewelry box, carved rosewood chest, and brass oil diya unlit on polished black granite, zero text',
    'cinematic early morning mist drifting over quiet modern metro elevated viaduct and lush green avenue trees, warm sunrise rim light, zero text',
    'upscale architectural detail of carved teakwood lattice jaali screen casting warm geometric amber sunlight onto quiet stone floor, zero text',
    'wide atmospheric dusk shot of calm palm-lined coastal promenade beside modern glass financial towers and glowing sea reflections, zero text',
    'editorial interior view of an empty high-floor terracotta and marble study overlooking blurred evening city skyline, warm tungsten glow, zero text',
    'close-up texture shot of stacked terracotta clay piggy banks bathed in warm dramatic directional studio light against charcoal backdrop, zero text',
    'cinematic rainy evening view through arched heritage veranda pillars onto wet cobblestones glowing with amber reflections, zero signage, zero text',
    'modern minimalist Bengaluru tech campus glass conservatory surrounded by tropical palms at clean blue twilight, zero logos, zero text',
  ],
};

/**
 * Selects a visually diverse, topic-aware Shot B cutaway archetype that avoids repetitive
 * generic props, hands-holding-pens, and garbled written ledgers across consecutive scenes.
 */
export function selectDiverseShotBArchetype(
  scene: Partial<Pick<MBSceneBeat, 'label' | 'visualCue' | 'onScreenCaption' | 'narrationLine'>>,
  sceneIndex: number,
  epic: MBEpic,
  episodeSeed?: string | number
): string {
  const ctx = `${episodeSeed ?? ''} ${scene.label || ''} ${scene.visualCue || ''} ${scene.onScreenCaption || ''} ${scene.narrationLine || ''}`;
  const topicMatch = TOPIC_SHOT_B_POOLS.find((t) => t.re.test(ctx));
  const pool = topicMatch?.shots || DIVERSE_SHOT_B_ARCHETYPES[epic] || DIVERSE_SHOT_B_ARCHETYPES.empires;
  const seed = `${episodeSeed ?? 'default'}:${epic}:${topicMatch ? 'topic' : 'epic'}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const idx = (Math.abs(sceneIndex) + (h % pool.length)) % pool.length;
  return pool[idx];
}

/**
 * Detects whether a Shot B prompt explicitly asks for error-prone hands-holding-pens, UI screens, or written ledgers.
 */
export function hasErrorPronePropPrompt(raw: string | null | undefined): boolean {
  const s = String(raw || '').toLowerCase();
  if (!s) return false;
  if (/\bclosed\b[^,.]*\bledger\b/i.test(s)) {
    return false;
  }
  return /\b(hand holding a (fountain )?pen|hand (neatly )?updating|expense sheet|written ledger|accounting ledger|neat ledger|open ledger|ledger column|green savings column|spreadsheet|filled with numbers|handwriting|handwritten|wristwatch|pocket watch|watch dial|clock face|stopwatch|\bwatch\b|\bclock\b|\bdial\b|line item|pencil underlining|crisp paper|archival paper|cream paper|journal page|notebook page|blank [^,.]{0,20}page|plain envelopes?|utility envelopes?|envelopes?|caliper|keypad|glowing screen|smartphone screen|ui dashboard|trading screen|plaque)\b/i.test(s);
}
