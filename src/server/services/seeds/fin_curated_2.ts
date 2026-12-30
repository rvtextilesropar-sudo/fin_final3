import {
  buildMultiPlatformSeoPack,
  MB_BRAND_DEFAULTS,
  type MBDurationSec,
  type MBHookMood,
  type MBHookOption,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBSourceType,
} from '../../../shared/mbRahasyaTypes';
import type { CuratedStorySeed } from './fin_pack_helper';

const STORY_1_CTA_HI =
  'ऐसे ही गहरे और तथ्यात्मक भारतीय आर्थिक मामलों के लिए Finance ki files को सब्सक्राइब करें।';
const STORY_1_CTA_HG =
  'Aise hi gehre aur tathyatmak Indian finance case studies ke liye Finance ki files ko subscribe karein.';

const STORY_1_HOOKS: MBHookOption[] = [
  {
    index: 0,
    label: 'Primary Investigative Hook',
    mood: 'twist',
    spokenLine:
      'सिर्फ़ एक काग़ज़ी रसीद के सहारे 1992 में भारतीय बैंकों से क़रीब ₹4,000 करोड़ शेयर बाज़ार में कैसे पहुँच गए — और जब वह ताश का महल गिरा तो पूरा देश कैसे हिल गया?',
    spokenDevanagari:
      'सिर्फ़ एक काग़ज़ी रसीद के सहारे 1992 में भारतीय बैंकों से क़रीब ₹4,000 करोड़ शेयर बाज़ार में कैसे पहुँच गए — और जब वह ताश का महल गिरा तो पूरा देश कैसे हिल गया?',
    spokenHinglish:
      'Sirf ek kaagzi raseed ke sahaare 1992 mein Indian banks se qareeb ₹4,000 crore share bazaar mein kaise pahunch gaye — aur jab woh taash ka mahal gira toh poora desh kaise hil gaya?',
    onScreenText: '₹4,000 करोड़ का काग़ज़ी खेल',
    onScreenTextHinglish: '₹4,000 CRORE KA KAAGZI KHEL',
    highlightWords: ['₹4,000', 'करोड़', 'रसीद', '1992'],
  },
  {
    index: 1,
    label: 'Systemic Loophole Hook',
    mood: 'strange',
    spokenLine:
      '1991 में भारत आर्थिक सुधार की दहलीज़ पर था — लेकिन उसी वक़्त सरकारी बॉन्ड बाज़ार में एक छोटा सा काग़ज़, बैंक रसीद, अरबों की सट्टेबाज़ी का हथियार बन चुका था।',
    spokenDevanagari:
      '1991 में भारत आर्थिक सुधार की दहलीज़ पर था — लेकिन उसी वक़्त सरकारी बॉन्ड बाज़ार में एक छोटा सा काग़ज़, बैंक रसीद, अरबों की सट्टेबाज़ी का हथियार बन चुका था।',
    spokenHinglish:
      '1991 mein Bharat aarthik sudhaar ki dehleez par tha — lekin usi waqt sarkari bond bazaar mein ek chhota sa kaagaz, Bank Receipt, arabon ki sattebaazi ka hathiyaar ban chuka tha.',
    onScreenText: 'एक रसीद, अरबों का तूफ़ान',
    onScreenTextHinglish: 'EK RASEED, ARABON KA TOOFAN',
    highlightWords: ['बैंक', 'रसीद', '1991'],
  },
  {
    index: 2,
    label: 'Direct Question Hook',
    mood: 'question',
    spokenLine:
      'आख़िर शेयर बाज़ार 1992 में अचानक 4,467 तक क्यों भागा और फिर कुछ ही हफ़्तों में कैसे टूट गया? इसकी असली कहानी बैंक रसीद के एक फ़र्ज़ी भरोसे से शुरू होती है।',
    spokenDevanagari:
      'आख़िर शेयर बाज़ार 1992 में अचानक 4,467 तक क्यों भागा और फिर कुछ ही हफ़्तों में कैसे टूट गया? इसकी असली कहानी बैंक रसीद के एक फ़र्ज़ी भरोसे से शुरू होती है।',
    spokenHinglish:
      'Aakhir share bazaar 1992 mein achanak 4,467 tak kyun bhaaga aur phir kuch hi hafton mein kaise toot gaya? Iski asli kahani Bank Receipt ke ek farzi bharose se shuru hoti hai.',
    onScreenText: 'सेन्सेक्स 4,467 से पतन तक',
    onScreenTextHinglish: 'SENSEX 4,467 SE PATAN TAK',
    highlightWords: ['4,467', '1992', 'रसीद'],
  },
];

const STORY_1_SCENES: MBSceneBeat[] = [
  {
    sceneIndex: 1,
    role: 'hook',
    hookShift: false,
    label: 'ओपनिंग हुक',
    durationSec: 18,
    narrationLine: STORY_1_HOOKS[0].spokenLine,
    narrationDevanagari: STORY_1_HOOKS[0].spokenDevanagari,
    narrationHinglish: STORY_1_HOOKS[0].spokenHinglish,
    onScreenCaption: '1992 में बैंक रसीद से ₹4,000 करोड़ शेयर बाज़ार तक पहुँचे।',
    onScreenCaptionHinglish: '1992 mein Bank Receipt se ₹4,000 crore bazaar tak pahunche.',
    captionHighlightWords: ['1992', '₹4,000', 'रसीद'],
    visualCue: 'Rain-slicked Dalal Street Mumbai heritage district at dusk, slow dramatic push-in',
    imagePrompt: 'Atmospheric 1992 Dalal Street Mumbai monsoon dusk with yellow-black taxis',
    shotType: 'establishing_wide',
    cameraMotion: 'slow_push',
    transition: 'fade',
    moodTheme: 'dalal_indigo',
    characters: ['indian_market', 'archive_history'],
    cropPreset: 'full',
    imageAssetKey: 'fin_brs_1992_dalal_dusk',
    imageTitle: 'Dalal Street 1992 — Monsoon Dusk',
    overlays: {
      lowerThirds: {
        title: 'बैंक रसीद कांड (1992)',
        subtitle: '₹4,000 करोड़ का संकट',
        sourceTag: 'JPC Report (1993)',
        startSec: 0.8,
        durationSec: 4.5,
      },
    },
  },
  {
    sceneIndex: 2,
    role: 'setup',
    hookShift: true,
    label: 'बैंक रसीद क्या थी',
    durationSec: 21,
    narrationLine:
      'तब सरकारी बॉन्ड तुरंत हाथों-हाथ नहीं सौंपे जाते थे। उनकी जगह बैंक एक काग़ज़ देते थे जिसे बैंक रसीद यानी बीआर कहते थे — मतलब भरोसा कि असली बॉन्ड बाद में मिल जाएगा।',
    narrationDevanagari:
      'तब सरकारी बॉन्ड तुरंत हाथों-हाथ नहीं सौंपे जाते थे। उनकी जगह बैंक एक काग़ज़ देते थे जिसे बैंक रसीद यानी बीआर कहते थे — मतलब भरोसा कि असली बॉन्ड बाद में मिल जाएगा।',
    narrationHinglish:
      'Tab sarkari bond turant haathon-haath nahi saunpe jaate the. Unki jagah bank ek kaagaz dete the jise Bank Receipt yaani BR kehte the — matlab bharosa ki asli bond baad mein mil jayega.',
    onScreenCaption: 'असली बॉन्ड की जगह काग़ज़ी बैंक रसीद (BR) से करोड़ों का भरोसा चलता था।',
    onScreenCaptionHinglish: 'Asli bond ki jagah kaagzi Bank Receipt (BR) par karodon ka bharosa chalta tha.',
    captionHighlightWords: ['सरकारी', 'बॉन्ड', 'रसीद', 'बीआर'],
    visualCue: 'Vintage Indian bank back-office desk with tied receipt bundles and green banker lamp',
    imagePrompt: 'Vintage 1990s Indian bank desk stacked with cream ledgers and tied paper receipts',
    shotType: 'artifact_detail',
    cameraMotion: 'pan_right',
    transition: 'smoothleft',
    moodTheme: 'bullion_amber',
    characters: ['central_bank', 'archive_history'],
    cropPreset: 'closeup_center',
    imageAssetKey: 'fin_brs_1992_bank_ledgers',
    imageTitle: 'Bank Receipt Ledgers — Back Office Desk',
    overlays: {
      lowerThirds: {
        title: 'रेडी फ़ॉरवर्ड डील (RF Deal)',
        subtitle: 'काग़ज़ी भरोसे की कड़ी',
        sourceTag: 'RBI Archive',
        startSec: 1.0,
        durationSec: 4.2,
      },
    },
  },
  {
    sceneIndex: 3,
    role: 'mystery',
    hookShift: false,
    label: 'पैसा बाज़ार कैसे पहुँचा',
    durationSec: 23,
    narrationLine:
      'दलालों ने इस सिस्टम की कमज़ोरी पकड़ ली। बिना असली बॉन्ड रखे ही कुछ छोटे बैंकों की मदद से रसीदें जारी कराई गईं और वही पैसा सीधे शेयर बाज़ार में झोंक दिया गया। देखते ही देखते सेन्सेक्स एक साल में 1,200 से उछलकर 4,467 के पार पहुँच गया।',
    narrationDevanagari:
      'दलालों ने इस सिस्टम की कमज़ोरी पकड़ ली। बिना असली बॉन्ड रखे ही कुछ छोटे बैंकों की मदद से रसीदें जारी कराई गईं और वही पैसा सीधे शेयर बाज़ार में झोंक दिया गया। देखते ही देखते सेन्सेक्स एक साल में 1,200 से उछलकर 4,467 के पार पहुँच गया।',
    narrationHinglish:
      'Dalalon ne is system ki kamzori pakad li. Bina asli bond rakhe hi kuch chhote bankon ki madad se raseedein jaari karayi gayi aur wahi paisa seedhe share bazaar mein jhonk diya gaya. Dekhte hi dekhte Sensex ek saal mein 1,200 se uchhalkar 4,467 ke paar pahunch gaya.',
    onScreenCaption: 'एक साल में सेन्सेक्स 1,200 से सीधे 4,467 के शिखर तक उछल गया।',
    onScreenCaptionHinglish: 'Ek saal mein Sensex 1,200 se seedhe 4,467 ke shikhar tak uchhal gaya.',
    captionHighlightWords: ['सेन्सेक्स', '1,200', '4,467'],
    visualCue: 'Open-outcry trading hall with shafts of golden sunlight across raising hands',
    imagePrompt: '1990s open-outcry stock exchange hall filled with silhouetted traders',
    shotType: 'establishing_wide',
    cameraMotion: 'pull_out_reveal',
    transition: 'wipeleft',
    moodTheme: 'bullion_amber',
    characters: ['indian_market', 'wall_street'],
    cropPreset: 'full',
    imageAssetKey: 'fin_brs_1992_trading_floor',
    imageTitle: 'Open Outcry Hall — 1992 Trading Surge',
    overlays: {
      dataGraphic: {
        type: 'line_chart',
        title: 'सेन्सेक्स उछाल (1991–1992)',
        unit: 'पॉइंट्स',
        highlightNote: 'BSE Archive · Peak 4,467',
        dataPoints: [
          { label: 'मई 1991', value: 1200 },
          { label: 'जन 1992', value: 2100 },
          { label: 'अप्रैल 1992', value: 4467 },
          { label: 'मई 1992', value: 2800 },
        ],
      },
    },
  },
  {
    sceneIndex: 4,
    role: 'twist',
    hookShift: true,
    label: 'अप्रैल 1992 का ख़ुलासा',
    durationSec: 20,
    narrationLine:
      'अप्रैल 1992 में भारतीय स्टेट बैंक के हिसाब में क़रीब ₹500 करोड़ से ज़्यादा का अंतर पकड़ में आया। एक पत्रकार की जाँच रिपोर्ट ने इस पूरे काग़ज़ी चक्र को दुनिया के सामने उजागर कर दिया और हर बैंक घबरा गया।',
    narrationDevanagari:
      'अप्रैल 1992 में भारतीय स्टेट बैंक के हिसाब में क़रीब ₹500 करोड़ से ज़्यादा का अंतर पकड़ में आया। एक पत्रकार की जाँच रिपोर्ट ने इस पूरे काग़ज़ी चक्र को दुनिया के सामने उजागर कर दिया और हर बैंक घबरा गया।',
    narrationHinglish:
      'April 1992 mein State Bank of India ke hisaab mein qareeb ₹500 crore se zyada ka antar pakad mein aaya. Ek patrakar ki jaanch report ne is poore kaagzi chakra ko duniya ke saamne ujaagar kar diya aur har bank ghabra gaya.',
    onScreenCaption: 'अप्रैल 1992 में SBI खातों में ₹500 करोड़ से बड़ा फ़र्क़ उजागर हुआ।',
    onScreenCaptionHinglish: 'April 1992 mein SBI khaaton mein ₹500 crore se bada farq ujaagar hua.',
    captionHighlightWords: ['1992', '₹500', 'करोड़', 'बैंक'],
    visualCue: 'Noir overhead spotlight on rotary phone, fountain pen and folded banker receipt',
    imagePrompt: 'Moody dark mahogany desk with vintage red rotary phone and banker receipt folder',
    shotType: 'artifact_detail',
    cameraMotion: 'slow_push',
    transition: 'fadeblack',
    moodTheme: 'wallstreet_obsidian',
    characters: ['central_bank', 'archive_history'],
    cropPreset: 'closeup_center',
    imageAssetKey: 'fin_brs_1992_cheque_noir',
    imageTitle: 'Banker Receipt Folder & Rotary Phone',
    overlays: {
      lowerThirds: {
        title: 'अप्रैल 1992: पहला सुराग',
        subtitle: '₹500+ करोड़ का अंतर',
        sourceTag: 'SBI Reconciliation',
        startSec: 0.8,
        durationSec: 4.0,
      },
    },
  },
  {
    sceneIndex: 5,
    role: 'reveal',
    hookShift: false,
    label: 'बाज़ार पर असर',
    durationSec: 19,
    narrationLine:
      'ख़ुलासा होते ही भरोसा टूट गया। जिन बैंकों को तुरंत नक़दी वापस चाहिए थी उन्होंने हाथ खींच लिए, और निवेशकों की वर्षों की कमाई कुछ हफ़्तों में काग़ज़ की तरह बिखर गई। संसद ने इसकी जाँच के लिए संयुक्त संसदीय समिति गठित की।',
    narrationDevanagari:
      'ख़ुलासा होते ही भरोसा टूट गया। जिन बैंकों को तुरंत नक़दी वापस चाहिए थी उन्होंने हाथ खींच लिए, और निवेशकों की वर्षों की कमाई कुछ हफ़्तों में काग़ज़ की तरह बिखर गई। संसद ने इसकी जाँच के लिए संयुक्त संसदीय समिति गठित की।',
    narrationHinglish:
      'Khulasa hote hi bharosa toot gaya. Jin bankon ko turant naqdi wapas chahiye thi unhone haath kheench liye, aur niveshakon ki varshon ki kamaai kuch hafton mein kaagaz ki tarah bikhar gayi. Sansad ne iski jaanch ke liye Joint Parliamentary Committee gathit ki.',
    onScreenCaption: 'भरोसा टूटते ही बाज़ार बिखर गया और संसद ने JPC जाँच शुरू की।',
    onScreenCaptionHinglish: 'Bharosa toot-te hi bazaar bikhar gaya aur sansad ne JPC jaanch shuru ki.',
    captionHighlightWords: ['भरोसा', 'नक़दी', 'निवेशकों', 'संसद'],
    visualCue: 'Empty cavernous trading hall bathed in cool blue moonlight with crumpled slips',
    imagePrompt: 'Silent empty stock exchange trading hall at night with scattered paper slips',
    shotType: 'establishing_wide',
    cameraMotion: 'pan_left',
    transition: 'smoothleft',
    moodTheme: 'archive_slate',
    characters: ['indian_market', 'archive_history'],
    cropPreset: 'full',
    imageAssetKey: 'fin_brs_1992_empty_hall',
    imageTitle: 'Silent Trading Floor — Post-Crash Night',
    overlays: {
      lowerThirds: {
        title: 'JPC रिपोर्ट (1993)',
        subtitle: 'संयुक्त संसदीय जाँच',
        sourceTag: 'Parliament of India',
        startSec: 1.0,
        durationSec: 4.0,
      },
    },
  },
  {
    sceneIndex: 6,
    role: 'cta',
    hookShift: false,
    label: 'सबसे बड़ा सबक़',
    durationSec: 19,
    narrationLine:
      'इस झटके ने भारत के शेयर बाज़ार को हमेशा के लिए बदल दिया — सेबी को क़ानूनी ताक़त मिली, इलेक्ट्रॉनिक ट्रेडिंग आई और काग़ज़ी रसीदों का दौर ख़त्म हुआ। ऐसे ही गहरे और तथ्यात्मक भारतीय आर्थिक मामलों के लिए Finance ki files को सब्सक्राइब करें।',
    narrationDevanagari:
      'इस झटके ने भारत के शेयर बाज़ार को हमेशा के लिए बदल दिया — सेबी को क़ानूनी ताक़त मिली, इलेक्ट्रॉनिक ट्रेडिंग आई और काग़ज़ी रसीदों का दौर ख़त्म हुआ। ऐसे ही गहरे और तथ्यात्मक भारतीय आर्थिक मामलों के लिए Finance ki files को सब्सक्राइब करें।',
    narrationHinglish:
      'Is jhatke ne Bharat ke share bazaar ko hamesha ke liye badal diya — SEBI ko qanooni taaqat mili, electronic trading aayi aur kaagzi raseedon ka daur khatam hua. Aise hi gehre aur tathyatmak Indian finance case studies ke liye Finance ki files ko subscribe karein.',
    onScreenCaption: 'इसी संकट के बाद SEBI मज़बूत हुई और भारत में डिजिटल ट्रेडिंग शुरू हुई।',
    onScreenCaptionHinglish: 'Isi sankat ke baad SEBI mazboot hui aur Bharat mein digital trading shuru hui.',
    captionHighlightWords: ['सेबी', 'इलेक्ट्रॉनिक', 'Finance', 'files'],
    visualCue: 'Golden sunrise over modern Mumbai Marine Drive financial skyline',
    imagePrompt: 'Panoramic modern Mumbai Marine Drive financial skyline at golden sunrise',
    shotType: 'establishing_wide',
    cameraMotion: 'pull_out_reveal',
    transition: 'fade',
    moodTheme: 'reserve_emerald',
    characters: ['indian_market', 'central_bank'],
    cropPreset: 'full',
    imageAssetKey: 'fin_brs_1992_mumbai_sunrise',
    imageTitle: 'Modern Mumbai Financial Bay — Sunrise Reform',
    overlays: {
      lowerThirds: {
        title: MB_BRAND_DEFAULTS.name,
        subtitle: 'Source: JPC Report (1993) & RBI Archive',
        startSec: 0.8,
        durationSec: 5.0,
      },
    },
  },
];

const STORY_2_CTA_HI =
  'ऐसी ही बड़ी कॉर्पोरेट कहानियों और रणनीतिक सबक़ के लिए Finance ki files को सब्सक्राइब करें।';
const STORY_2_CTA_HG =
  'Aisi hi badi corporate kahaniyon aur ranneetik sabak ke liye Finance ki files ko subscribe karein.';

const STORY_2_HOOKS: MBHookOption[] = [
  {
    index: 0,
    label: 'Primary Contrast Hook',
    mood: 'twist',
    spokenLine:
      '2007 में दुनिया में बिकने वाले हर दस में से चार मोबाइल फ़ोन नोकिया के थे — फिर ऐसा क्या हुआ कि सिर्फ़ छह साल में यह साम्राज्य माइक्रोसॉफ्ट को बिकने पर मजबूर हो गया?',
    spokenDevanagari:
      '2007 में दुनिया में बिकने वाले हर दस में से चार मोबाइल फ़ोन नोकिया के थे — फिर ऐसा क्या हुआ कि सिर्फ़ छह साल में यह साम्राज्य माइक्रोसॉफ्ट को बिकने पर मजबूर हो गया?',
    spokenHinglish:
      '2007 mein duniya mein bikne wale har das mein se chaar mobile phone Nokia ke the — phir aisa kya hua ki sirf chhah saal mein yeh samrajya Microsoft ko bikne par majboor ho gaya?',
    onScreenText: '40% से पतन तक: नोकिया की कहानी',
    onScreenTextHinglish: '40% SE PATAN TAK: NOKIA',
    highlightWords: ['2007', 'नोकिया', 'माइक्रोसॉफ्ट'],
  },
  {
    index: 1,
    label: 'Boardroom Blindspot Hook',
    mood: 'question',
    spokenLine:
      'क्या नोकिया इसलिए हारी क्योंकि उसके पास टचस्क्रीन तकनीक नहीं थी? नहीं — चौंकाने वाला सच यह है कि नोकिया ने टचस्क्रीन प्रोटोटाइप पहले बना लिया था, लेकिन उसे लॉन्च करने की हिम्मत नहीं की।',
    spokenDevanagari:
      'क्या नोकिया इसलिए हारी क्योंकि उसके पास टचस्क्रीन तकनीक नहीं थी? नहीं — चौंकाने वाला सच यह है कि नोकिया ने टचस्क्रीन प्रोटोटाइप पहले बना लिया था, लेकिन उसे लॉन्च करने की हिम्मत नहीं की।',
    spokenHinglish:
      'Kya Nokia isliye haari kyunki uske paas touchscreen takneek nahi thi? Nahi — chaunkane wala sach yeh hai ki Nokia ne touchscreen prototype pehle bana liya tha, lekin use launch karne ki himmat nahi ki.',
    onScreenText: 'टचस्क्रीन थी, फिर भी क्यों हारी?',
    onScreenTextHinglish: 'TOUCHSCREEN THI, PHIR KYUN HAARI?',
    highlightWords: ['नोकिया', 'टचस्क्रीन', 'प्रोटोटाइप'],
  },
  {
    index: 2,
    label: 'Emotional Legacy Hook',
    mood: 'emotional',
    spokenLine:
      'फ़िनलैंड की एक छोटी कंपनी जिसने पूरी दुनिया की जेब में मोबाइल पहुँचाया — आख़िर एक सॉफ़्टवेयर फ़ैसले ने उस 40% बाज़ार हिस्सेदारी को 3% पर कैसे ला दिया?',
    spokenDevanagari:
      'फ़िनलैंड की एक छोटी कंपनी जिसने पूरी दुनिया की जेब में मोबाइल पहुँचाया — आख़िर एक सॉफ़्टवेयर फ़ैसले ने उस 40% बाज़ार हिस्सेदारी को 3% पर कैसे ला दिया?',
    spokenHinglish:
      'Finland ki ek chhoti company jisne poori duniya ki jeb mein mobile pahunchaya — aakhir ek software faisle ne us 40% bazaar hissedari ko 3% par kaise la diya?',
    onScreenText: '40% से 3% तक का फ़ैसला',
    onScreenTextHinglish: '40% SE 3% TAK KA FAISLA',
    highlightWords: ['40%', '3%', 'फ़िनलैंड', 'सॉफ़्टवेयर'],
  },
];

const STORY_2_SCENES: MBSceneBeat[] = [
  {
    sceneIndex: 1,
    role: 'hook',
    hookShift: false,
    label: 'ओपनिंग हुक',
    durationSec: 18,
    narrationLine: STORY_2_HOOKS[0].spokenLine,
    narrationDevanagari: STORY_2_HOOKS[0].spokenDevanagari,
    narrationHinglish: STORY_2_HOOKS[0].spokenHinglish,
    onScreenCaption: '2007 में नोकिया के पास दुनिया के 40% मोबाइल फ़ोन थे।',
    onScreenCaptionHinglish: '2007 mein Nokia ke paas duniya ke 40% mobile phone the.',
    captionHighlightWords: ['2007', '40%', 'नोकिया'],
    visualCue: 'Moody macro shot comparing vintage keypad mobile phones against sleek glowing glass smartphone',
    imagePrompt: 'Vintage keypad phones facing glowing black glass smartphone on dark slate',
    shotType: 'artifact_detail',
    cameraMotion: 'slow_push',
    transition: 'fade',
    moodTheme: 'wallstreet_obsidian',
    characters: ['corporate_war', 'wall_street'],
    cropPreset: 'full',
    imageAssetKey: 'fin_nokia_hook_contrast',
    imageTitle: 'Keypad Era vs Glass Smartphone Shift',
    overlays: {
      lowerThirds: {
        title: 'नोकिया (2007–2013)',
        subtitle: '40% से 3% बाज़ार हिस्सा',
        sourceTag: 'Nokia Annual Reports',
        startSec: 0.8,
        durationSec: 4.5,
      },
    },
  },
  {
    sceneIndex: 2,
    role: 'setup',
    hookShift: true,
    label: 'अजेय साम्राज्य',
    durationSec: 20,
    narrationLine:
      'मज़बूत हार्डवेयर, लंबी बैटरी और हर बजट के मॉडल की वजह से फ़िनलैंड की यह कंपनी दो दशकों तक दुनिया की नंबर एक फ़ोन निर्माता बनी रही। हर बड़े देश में नोकिया ही भरोसे का दूसरा नाम था।',
    narrationDevanagari:
      'मज़बूत हार्डवेयर, लंबी बैटरी और हर बजट के मॉडल की वजह से फ़िनलैंड की यह कंपनी दो दशकों तक दुनिया की नंबर एक फ़ोन निर्माता बनी रही। हर बड़े देश में नोकिया ही भरोसे का दूसरा नाम था।',
    narrationHinglish:
      'Mazboot hardware, lambi battery aur har budget ke model ki wajah se Finland ki yeh company do dashakon tak duniya ki number one phone nirmata bani rahi. Har bade desh mein Nokia hi bharose ka doosra naam tha.',
    onScreenCaption: 'मज़बूत हार्डवेयर के बल पर नोकिया दो दशकों तक दुनिया में नंबर एक रही।',
    onScreenCaptionHinglish: 'Mazboot hardware ke bal par Nokia do dashakon tak duniya mein number one rahi.',
    captionHighlightWords: ['हार्डवेयर', 'फ़िनलैंड', 'नोकिया'],
    visualCue: 'Nordic minimalist glass corporate HQ beside snowy Finnish fjord at blue hour',
    imagePrompt: 'Minimalist glass Nordic headquarters beside icy fjord in Finland at blue hour',
    shotType: 'establishing_wide',
    cameraMotion: 'pan_right',
    transition: 'smoothleft',
    moodTheme: 'archive_slate',
    characters: ['corporate_war', 'wall_street'],
    cropPreset: 'full',
    imageAssetKey: 'fin_nokia_nordic_hq',
    imageTitle: 'Nordic Glass Headquarters — Winter Fjord',
    overlays: {
      lowerThirds: {
        title: 'एस्पू, फ़िनलैंड मुख्यालय',
        subtitle: '20 साल की बादशाहत',
        sourceTag: 'Corporate Archive',
        startSec: 1.0,
        durationSec: 4.2,
      },
    },
  },
  {
    sceneIndex: 3,
    role: 'mystery',
    hookShift: false,
    label: 'बोर्डरूम की चूक',
    durationSec: 22,
    narrationLine:
      'लेकिन अंदरखाने एक बड़ी कमज़ोरी पनप रही थी। नोकिया के अलग-अलग विभाग एक-दूसरे से होड़ कर रहे थे, और पुराना सिम्बियन ऑपरेटिंग सिस्टम नए ऐप्स के लिए बेहद धीमा पड़ चुका था। नेतृत्व को लगा कि ग्राहक सिर्फ़ मज़बूत बैटरी खरीदते हैं, सॉफ़्टवेयर नहीं।',
    narrationDevanagari:
      'लेकिन अंदरखाने एक बड़ी कमज़ोरी पनप रही थी। नोकिया के अलग-अलग विभाग एक-दूसरे से होड़ कर रहे थे, और पुराना सिम्बियन ऑपरेटिंग सिस्टम नए ऐप्स के लिए बेहद धीमा पड़ चुका था। नेतृत्व को लगा कि ग्राहक सिर्फ़ मज़बूत बैटरी खरीदते हैं, सॉफ़्टवेयर नहीं।',
    narrationHinglish:
      'Lekin andarkhane ek badi kamzori panap rahi thi. Nokia ke alag-alag vibhaag ek-doosre se hod kar rahe the, aur purana Symbian OS naye apps ke liye behad dheema pad chuka tha. Netritva ko laga ki grahak sirf mazboot battery kharidte hain, software nahi.',
    onScreenCaption: 'धीमे सिम्बियन सिस्टम और आंतरिक खींचतान ने नोकिया की रफ़्तार रोक दी।',
    onScreenCaptionHinglish: 'Dheeme Symbian system aur aantarik kheenchtaan ne Nokia ki raftaar rok di.',
    captionHighlightWords: ['सिम्बियन', 'सॉफ़्टवेयर', 'नोकिया'],
    visualCue: 'Overhead tense Nordic executive boardroom examining black hardware prototypes',
    imagePrompt: 'Tense overhead Nordic corporate boardroom with executives examining black prototypes',
    shotType: 'duo_confrontation',
    cameraMotion: 'slow_push',
    transition: 'wipeleft',
    moodTheme: 'wallstreet_obsidian',
    characters: ['corporate_war', 'wall_street'],
    cropPreset: 'closeup_center',
    imageAssetKey: 'fin_nokia_boardroom_tension',
    imageTitle: 'Executive Boardroom — Strategy Deadlock',
    overlays: {
      lowerThirds: {
        title: 'असली रुकावट: सॉफ़्टवेयर',
        subtitle: 'सिम्बियन बनाम नया ऐप इकोसिस्टम',
        sourceTag: 'Strategy Case Study',
        startSec: 0.8,
        durationSec: 4.0,
      },
    },
  },
  {
    sceneIndex: 4,
    role: 'twist',
    hookShift: true,
    label: 'स्मार्टफ़ोन क्रांति',
    durationSec: 21,
    narrationLine:
      'इसी बीच बाज़ार का पूरा नियम बदल गया। 2007 में आईफ़ोन और फिर एंड्रॉयड ने फ़ोन को बटन वाले उपकरण से एक ऐप इकोसिस्टम में बदल दिया। 2008 से 2012 के बीच नोकिया का स्मार्टफोन हिस्सा क़रीब 40% से गिरकर 3% के आसपास आ गया।',
    narrationDevanagari:
      'इसी बीच बाज़ार का पूरा नियम बदल गया। 2007 में आईफ़ोन और फिर एंड्रॉयड ने फ़ोन को बटन वाले उपकरण से एक ऐप इकोसिस्टम में बदल दिया। 2008 से 2012 के बीच नोकिया का स्मार्टफोन हिस्सा क़रीब 40% से गिरकर 3% के आसपास आ गया।',
    narrationHinglish:
      'Isi beech bazaar ka poora niyam badal gaya. 2007 mein iPhone aur phir Android ne phone ko button wale upkaran se ek app ecosystem mein badal diya. 2008 se 2012 ke beech Nokia ka smartphone hissa qareeb 40% se girkar 3% ke aaspaas aa gaya.',
    onScreenCaption: 'एंड्रॉयड और आईफ़ोन की आँधी में नोकिया 40% से गिरकर 3% पर पहुँच गई।',
    onScreenCaptionHinglish: 'Android aur iPhone ki aandhi mein Nokia 40% se girkar 3% par pahunch gayi.',
    captionHighlightWords: ['आईफ़ोन', 'एंड्रॉयड', '40%', '3%'],
    visualCue: 'Sleek frameless black glass smartphone with golden rim light, keypad components blurred behind',
    imagePrompt: 'Frameless black glass smartphone catching golden rim light over blurred old keypad parts',
    shotType: 'artifact_detail',
    cameraMotion: 'pull_out_reveal',
    transition: 'fadeblack',
    moodTheme: 'bullion_amber',
    characters: ['corporate_war', 'wall_street'],
    cropPreset: 'full',
    imageAssetKey: 'fin_nokia_glass_shift',
    imageTitle: 'Touchscreen Disruption — End of Hardware Era',
    overlays: {
      dataGraphic: {
        type: 'line_chart',
        title: 'नोकिया स्मार्टफोन बाज़ार हिस्सा',
        unit: '%',
        highlightNote: 'Annual Reports · 49% → 3%',
        dataPoints: [
          { label: '2007', value: 49 },
          { label: '2009', value: 39 },
          { label: '2011', value: 16 },
          { label: '2012', value: 3 },
        ],
      },
    },
  },
  {
    sceneIndex: 5,
    role: 'reveal',
    hookShift: false,
    label: '2013 का बड़ा सौदा',
    durationSec: 19,
    narrationLine:
      'देरी से लिए गए विंडोज़ फ़ोन फ़ैसले ने भी गिरावट को नहीं रोका। आख़िरकार सितंबर 2013 में नोकिया ने अपना पूरा मोबाइल फ़ोन कारोबार क़रीब 5.44 अरब यूरो में माइक्रोसॉफ्ट को बेच दिया — एक युग का अंत हो चुका था।',
    narrationDevanagari:
      'देरी से लिए गए विंडोज़ फ़ोन फ़ैसले ने भी गिरावट को नहीं रोका। आख़िरकार सितंबर 2013 में नोकिया ने अपना पूरा मोबाइल फ़ोन कारोबार क़रीब 5.44 अरब यूरो में माइक्रोसॉफ्ट को बेच दिया — एक युग का अंत हो चुका था।',
    narrationHinglish:
      'Deri se liye gaye Windows Phone faisle ne bhi girawat ko nahi roka. Aakhirkar September 2013 mein Nokia ne apna poora mobile phone karobaar qareeb 5.44 billion euro mein Microsoft ko bech diya — ek yug ka ant ho chuka tha.',
    onScreenCaption: 'सितंबर 2013 में मोबाइल डिवीज़न 5.44 अरब यूरो में माइक्रोसॉफ्ट को बिक गया।',
    onScreenCaptionHinglish: 'September 2013 mein mobile division 5.44 billion euro mein Microsoft ko bik gaya.',
    captionHighlightWords: ['2013', '5.44', 'माइक्रोसॉफ्ट'],
    visualCue: 'Vast empty glass Nordic tech office floor at blue winter dusk with vacant chairs',
    imagePrompt: 'Vacant minimalist glass tech office floor at dusk overlooking snowy pine trees',
    shotType: 'establishing_wide',
    cameraMotion: 'pan_left',
    transition: 'smoothleft',
    moodTheme: 'archive_slate',
    characters: ['corporate_war', 'archive_history'],
    cropPreset: 'full',
    imageAssetKey: 'fin_nokia_empty_office',
    imageTitle: 'Vacant Tech Floor — After the Acquisition',
    overlays: {
      lowerThirds: {
        title: 'सितंबर 2013 अधिग्रहण',
        subtitle: '€5.44 अरब यूरो का सौदा',
        sourceTag: 'Microsoft Filing (2013)',
        startSec: 0.8,
        durationSec: 4.0,
      },
    },
  },
  {
    sceneIndex: 6,
    role: 'cta',
    hookShift: false,
    label: 'सबसे बड़ा सबक़',
    durationSec: 20,
    narrationLine:
      'लेकिन नोकिया ने हार नहीं मानी और ख़ुद को टेलीकॉम नेटवर्क और 5जी तकनीक की बड़ी कंपनी में बदल लिया। सबक़ साफ़ है — जो कंपनी समय के साथ ख़ुद को नहीं बदलती, बाज़ार उसे पीछे छोड़ देता है। ऐसी ही बड़ी कॉर्पोरेट कहानियों और रणनीतिक सबक़ के लिए Finance ki files को सब्सक्राइब करें।',
    narrationDevanagari:
      'लेकिन नोकिया ने हार नहीं मानी और ख़ुद को टेलीकॉम नेटवर्क और 5जी तकनीक की बड़ी कंपनी में बदल लिया। सबक़ साफ़ है — जो कंपनी समय के साथ ख़ुद को नहीं बदलती, बाज़ार उसे पीछे छोड़ देता है। ऐसी ही बड़ी कॉर्पोरेट कहानियों और रणनीतिक सबक़ के लिए Finance ki files को सब्सक्राइब करें।',
    narrationHinglish:
      'Lekin Nokia ne haar nahi maani aur khud ko telecom network aur 5G takneek ki badi company mein badal liya. Sabak saaf hai — jo company samay ke saath khud ko nahi badalti, bazaar use peeche chhod deta hai. Aisi hi badi corporate kahaniyon aur ranneetik sabak ke liye Finance ki files ko subscribe karein.',
    onScreenCaption: 'हार्डवेयर बेचने के बाद नोकिया ने टेलीकॉम नेटवर्क और 5जी में नई पहचान बनाई।',
    onScreenCaptionHinglish: 'Hardware bechne ke baad Nokia ne telecom network aur 5G mein nayi pehchan banayi.',
    captionHighlightWords: ['टेलीकॉम', '5जी', 'Finance', 'files'],
    visualCue: 'Modern telecom tower rising over misty Nordic pine forest at golden sunrise',
    imagePrompt: 'Cellular telecom tower rising above misty Nordic pine forest at golden sunrise',
    shotType: 'establishing_wide',
    cameraMotion: 'pull_out_reveal',
    transition: 'fade',
    moodTheme: 'reserve_emerald',
    characters: ['corporate_war', 'central_bank'],
    cropPreset: 'full',
    imageAssetKey: 'fin_nokia_telecom_horizon',
    imageTitle: 'Global Telecom Tower — Network Reinvention',
    overlays: {
      lowerThirds: {
        title: MB_BRAND_DEFAULTS.name,
        subtitle: 'Source: Nokia Reports & Microsoft Filing',
        startSec: 0.8,
        durationSec: 5.0,
      },
    },
  },
];

function buildCuratedBlueprint(params: {
  title: string;
  titleHinglish: string;
  epic: 'empires' | 'crises' | 'india';
  pillar: 'scams_and_frauds' | 'corporate_wars';
  durationSec: MBDurationSec;
  themeId: 'dalal_indigo' | 'wallstreet_obsidian';
  hookMood: MBHookMood;
  sourceType: MBSourceType;
  sourceRef: string;
  yearTag: string;
  summary: string;
  conceptBreakdownHi: string;
  conceptBreakdownHinglish: string;
  characters: string[];
  hooks: MBHookOption[];
  scenes: MBSceneBeat[];
  realFacts: string[];
  ctaLoopLine: string;
  ctaLoopLineHinglish: string;
  thumbnailHeadlineHi: string;
  thumbnailHeadlineHinglish: string;
  colorScheme: string;
  heroImageAssetKey: string;
}): MBScriptBlueprint {
  const seo = buildMultiPlatformSeoPack({
    title: params.title,
    titleHinglish: params.titleHinglish,
    summary: params.summary,
    yearTag: params.yearTag,
    epic: params.epic,
    pillar: params.pillar,
    sourceType: params.sourceType,
    sourceRef: params.sourceRef,
    characters: params.characters,
    hookLine: params.hooks[0]?.spokenLine || params.summary,
    ctaLoopLine: params.ctaLoopLine,
  });

  return {
    title: params.title,
    titleHinglish: params.titleHinglish,
    epic: params.epic,
    pillar: params.pillar,
    language: 'hi',
    artStyle: 'cinematic_documentary',
    durationSec: params.durationSec,
    totalDurationSec: params.durationSec,
    targetMinutes: Math.max(1, Math.round(params.durationSec / 60)),
    aspectRatio: '16:9',
    themeId: params.themeId,
    hookMood: params.hookMood,
    sourceType: params.sourceType,
    sourceRef: params.sourceRef,
    yearTag: params.yearTag,
    characters: params.characters,
    selectedHookIndex: 0,
    hooks: params.hooks,
    scenes: params.scenes,
    chapters: params.scenes.map((sc, i) => `Part ${i + 1}: ${sc.label}`),
    ctaLoopLine: params.ctaLoopLine,
    ctaLoopLineHinglish: params.ctaLoopLineHinglish,
    conceptBreakdownHi: params.conceptBreakdownHi,
    conceptBreakdownHinglish: params.conceptBreakdownHinglish,
    realFacts: params.realFacts,
    thumbnailConcept: {
      headlineHi: params.thumbnailHeadlineHi,
      headlineHinglish: params.thumbnailHeadlineHinglish,
      visualScene: params.scenes[0]?.visualCue || '',
      emotionCue: params.epic === 'crises' ? 'investigative tension' : 'strategic awe',
      colorScheme: params.colorScheme,
      imageAssetKey: params.heroImageAssetKey,
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${params.titleHinglish} | ${MB_BRAND_DEFAULTS.name}`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${params.summary}\n\nSource: ${params.sourceRef}\n\n${params.ctaLoopLineHinglish}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    audioBed: {
      targetLoudnessLufs: -14,
      truePeakMaxDbtp: -1.5,
      bgmDbUnderVoice: -16,
    },
    compliance: {
      financialDisclaimerHi:
        'यह वीडियो केवल शैक्षिक और ऐतिहासिक जानकारी के लिए है। यह कोई निवेश सलाह नहीं है।',
      financialDisclaimerHinglish:
        'Yeh video sirf educational aur historical jaankari ke liye hai. Yeh koi investment advice nahi hai.',
      syntheticMediaDisclosure: true,
    },
    generator: 'curated_vault',
  };
}

export const CURATED_2_FINANCIAL_STORIES: CuratedStorySeed[] = [
  {
    storyKey: 'fin_scams_harshad_1992_brs',
    epic: 'crises',
    pillar: 'scams_and_frauds',
    sourceType: 'investigative_report',
    sourceRef: 'JPC Securities Scam Report (1993) & RBI Archive',
    title: '₹4,000 करोड़ का काग़ज़ी खेल: 1992 के बैंक रसीद कांड ने भारत को कैसे हिलाया?',
    summary:
      '1991–1992 में सरकारी बॉन्ड बाज़ार की काग़ज़ी बैंक रसीदों (BR) का इस्तेमाल कर क़रीब ₹4,000 करोड़ शेयर बाज़ार में कैसे पहुँचे और इसने भारत के वित्तीय नियमों को हमेशा के लिए कैसे बदल दिया।',
    characters: ['indian_market', 'central_bank', 'archive_history'],
    defaultHookMood: 'twist',
    defaultTheme: 'dalal_indigo',
    script: buildCuratedBlueprint({
      title: '₹4,000 करोड़ का काग़ज़ी खेल: 1992 के बैंक रसीद कांड ने भारत को कैसे हिलाया?',
      titleHinglish: '₹4,000 Crore Ka Kaagzi Khel: 1992 Bank Receipt Scam',
      epic: 'crises',
      pillar: 'scams_and_frauds',
      durationSec: 120 as MBDurationSec,
      themeId: 'dalal_indigo',
      hookMood: 'twist',
      sourceType: 'investigative_report',
      sourceRef: 'JPC Securities Scam Report (1993) & RBI Archive',
      yearTag: '1991–1992',
      summary:
        '1991–1992 में सरकारी बॉन्ड बाज़ार की काग़ज़ी बैंक रसीदों (BR) के ज़रिये ₹4,000 करोड़ शेयर बाज़ार में कैसे पहुँचे और इसके बाद SEBI कैसे मज़बूत हुई।',
      conceptBreakdownHi:
        'बैंक रसीद (BR) सरकारी बॉन्ड के सौदे में दिया जाने वाला एक भरोसे का काग़ज़ था, जिसे बिना असली बॉन्ड रखे ही शेयर बाज़ार की तेज़ी में झोंक दिया गया।',
      conceptBreakdownHinglish:
        'Bank Receipt (BR) sarkari bond deal mein diya jaane wala bharose ka kaagaz tha, jise bina asli bond rakhe hi stock market rally mein use kiya gaya.',
      characters: ['indian_market', 'central_bank', 'archive_history'],
      hooks: STORY_1_HOOKS,
      scenes: STORY_1_SCENES,
      realFacts: [
        '1992 के बैंक रसीद कांड में लगभग ₹4,000 करोड़ के सरकारी बॉन्ड सौदों की गड़बड़ी सामने आई।',
        'काग़ज़ी बैंक रसीद (BR) के आधार पर बिना असली बॉन्ड रखे ही रेडी फ़ॉरवर्ड डील की गईं।',
        'एक ही साल में BSE सेन्सेक्स 1,200 से उछलकर अप्रैल 1992 में 4,467 के पार पहुँच गया।',
        'अप्रैल 1992 में SBI खातों में ₹500 करोड़ से अधिक का फ़र्क़ मिलने पर संकट उजागर हुआ।',
        'इस घटना के बाद संसद की JPC रिपोर्ट (1993) आई और SEBI को क़ानूनी अधिकार मिले।',
      ],
      ctaLoopLine: STORY_1_CTA_HI,
      ctaLoopLineHinglish: STORY_1_CTA_HG,
      thumbnailHeadlineHi: '₹4,000 करोड़ का काग़ज़ी खेल',
      thumbnailHeadlineHinglish: '₹4,000 CRORE KA SCAM',
      colorScheme: 'deep crimson, obsidian slate, warm amber gold',
      heroImageAssetKey: 'fin_brs_1992_dalal_dusk',
    }),
  },
  {
    storyKey: 'fin_empires_nokia_fall_2013',
    epic: 'empires',
    pillar: 'corporate_wars',
    sourceType: 'public_filing',
    sourceRef: 'Nokia Annual Reports (2007–2013) & Microsoft Filing (2013)',
    title: 'जिस कंपनी के पास दुनिया के 40% फ़ोन थे, वह सिर्फ़ 6 साल में कैसे बिक गई?',
    summary:
      '2007 में वैश्विक मोबाइल बाज़ार की नंबर एक कंपनी नोकिया सिर्फ़ छह साल में अपने सॉफ़्टवेयर फ़ैसलों के चलते 2013 में €5.44 अरब यूरो में माइक्रोसॉफ्ट को कैसे बिक गई।',
    characters: ['corporate_war', 'wall_street', 'archive_history'],
    defaultHookMood: 'twist',
    defaultTheme: 'wallstreet_obsidian',
    script: buildCuratedBlueprint({
      title: 'जिस कंपनी के पास दुनिया के 40% फ़ोन थे, वह सिर्फ़ 6 साल में कैसे बिक गई?',
      titleHinglish: '40% Market Share Se 6 Saal Mein Bikne Tak: Nokia Story',
      epic: 'empires',
      pillar: 'corporate_wars',
      durationSec: 120 as MBDurationSec,
      themeId: 'wallstreet_obsidian',
      hookMood: 'twist',
      sourceType: 'public_filing',
      sourceRef: 'Nokia Annual Reports (2007–2013) & Microsoft Filing (2013)',
      yearTag: '2007–2013',
      summary:
        'हार्डवेयर की बादशाहत के बावजूद धीमे सिम्बियन सिस्टम और ऐप इकोसिस्टम की अनदेखी ने नोकिया को 2013 में माइक्रोसॉफ्ट को बिकने पर कैसे मजबूर किया।',
      conceptBreakdownHi:
        'सफल हार्डवेयर मॉडल को बचाने के चक्कर में नोकिया ने सॉफ़्टवेयर और ऐप इकोसिस्टम के बदलाव को देर से पहचाना, जिससे उसका स्मार्टफोन हिस्सा 40% से 3% रह गया।',
      conceptBreakdownHinglish:
        'Safal hardware model ko bachane ke chakkar mein Nokia ne software aur app ecosystem ke badlaav ko der se pehchana, jisse share 40% se 3% reh gaya.',
      characters: ['corporate_war', 'wall_street', 'archive_history'],
      hooks: STORY_2_HOOKS,
      scenes: STORY_2_SCENES,
      realFacts: [
        '2007 में दुनिया में बिकने वाले क़रीब 40% मोबाइल फ़ोन अकेले नोकिया बना रही थी।',
        'आंतरिक विभागीय होड़ और पुराने सिम्बियन OS ने नए ऐप इकोसिस्टम को धीमा कर दिया।',
        'आईफ़ोन (2007) और एंड्रॉयड ने फ़ोन को हार्डवेयर से सॉफ़्टवेयर प्लेटफ़ॉर्म बना दिया।',
        '2008 से 2012 के बीच नोकिया का स्मार्टफोन हिस्सा गिरकर क़रीब 3% रह गया।',
        'सितंबर 2013 में नोकिया ने अपना मोबाइल कारोबार €5.44 अरब यूरो में माइक्रोसॉफ्ट को बेच दिया।',
      ],
      ctaLoopLine: STORY_2_CTA_HI,
      ctaLoopLineHinglish: STORY_2_CTA_HG,
      thumbnailHeadlineHi: '40% से पतन तक',
      thumbnailHeadlineHinglish: '40% SE PATAN TAK',
      colorScheme: 'obsidian slate, Nordic ice blue, warm amber gold',
      heroImageAssetKey: 'fin_nokia_hook_contrast',
    }),
  },
];
