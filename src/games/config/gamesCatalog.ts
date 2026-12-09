import { GameAdConfig, GameCatalogEntry, GameSlug } from '../types';

export const MARKETBD_GAMES_BRAND = {
  nameEn: 'MarketBD Games',
  nameBn: 'মার্কেটবিডি গেমস',
  subtitleEn: 'Original Arcade & Strategy Platform by MarketBD.Net',
  subtitleBn: 'MarketBD.Net-এর নিজস্ব অরিজিনাল গেমিং প্ল্যাটফর্ম',
  primaryCrimson: '#E60000',
  accentGold: '#FFD000',
  emeraldNeon: '#10B981',
  arenaSurface: '#0B1220',
} as const;

export const GAMES_CATALOG: readonly GameCatalogEntry[] = [
  {
    slug: 'snake',
    titleEn: 'MarketBD Snake',
    titleBn: 'মার্কেটবিডি স্নেক',
    taglineEn: 'Classic Crimson-Emerald Arcade Serpent',
    taglineBn: 'অরিজিনাল আর্কেড স্নেক চ্যালেঞ্জ',
    descriptionEn:
      'Guide the MarketBD serpent through progressive arcade levels, collect ruby apples and timed golden orbs, and master Classic, Turbo, and Obstacle Arena modes.',
    descriptionBn:
      'লেভেল-ভিত্তিক স্পিড, বোনাস গোল্ডেন অরব এবং ৩টি ভিন্ন মোডে (Classic, Turbo, Arena) খেলুন মার্কেটবিডির নিজস্ব আর্কেড স্নেক গেম।',
    categoryLabelEn: 'Arcade • Single Player',
    categoryLabelBn: 'আর্কেড • সিঙ্গেল প্লেয়ার',
    mode: 'single_player',
    status: 'playable',
    supportsGuest: true,
    supportsMultiplayer: false,
    controlsSummaryEn: 'Arrow Keys / WASD on desktop • Swipe or On-screen D-Pad on Android',
    controlsSummaryBn: 'ডেস্কটপে অ্যারো কী / WASD • মোবাইলে সোয়াইপ বা D-Pad বাটন',
    accentHex: '#10B981',
    gradientClass: 'from-emerald-600 via-teal-600 to-cyan-700',
    estimatedSessionEn: '2–10 min',
    estimatedSessionBn: '২–১০ মিনিট',
    plannedFeaturesEn: [
      '3 Original Modes: Classic, Turbo 1.5x, Obstacle Arena',
      'Level speed progression & timed Golden Star Orbs',
      'Keyboard + Android touch-locked swipe & D-Pad controls',
    ],
    plannedFeaturesBn: [
      '৩টি মোড: Classic, Turbo এবং Obstacle Arena',
      'লেভেল অনুযায়ী গতি বৃদ্ধি ও বোনাস গোল্ডেন অরব',
      'ডেস্কটপ কীবোর্ড ও অ্যান্ড্রয়েড টাচ-লকড D-Pad ও সোয়াইপ কন্ট্রোল',
    ],
  },
  {
    slug: 'puzzle',
    titleEn: 'MarketBD Puzzle',
    titleBn: 'মার্কেটবিডি পাজল',
    taglineEn: 'Original Logic Grid & Pattern Stages',
    taglineBn: 'লজিক গ্রিড ও ব্রেন চ্যালেঞ্জ',
    descriptionEn:
      'Multi-level original sliding & logic puzzle stages with difficulty tiers, move efficiency scoring, and saved progress.',
    descriptionBn:
      'বিভিন্ন লেভেল, ডিফিকাল্টি সেটিংস এবং স্মার্ট মুভ স্কোরিং সমৃদ্ধ মৌলিক লজিক ও প্যাটার্ন পাজল গেম।',
    categoryLabelEn: 'Brain Puzzle • Single Player',
    categoryLabelBn: 'ব্রেইন পাজল • সিঙ্গেল প্লেয়ার',
    mode: 'single_player',
    status: 'coming_soon',
    supportsGuest: true,
    supportsMultiplayer: false,
    controlsSummaryEn: 'Tap / Click tiles & keyboard navigation',
    controlsSummaryBn: 'ট্যাপ / ক্লিক ও কীবোর্ড নেভিগেশন',
    accentHex: '#F59E0B',
    gradientClass: 'from-amber-500 via-orange-600 to-red-600',
    estimatedSessionEn: '3–12 min',
    estimatedSessionBn: '৩–১২ মিনিট',
    plannedFeaturesEn: [
      'Original multi-tier logic grid mechanics',
      'Easy, Medium & Master difficulty tiers',
      'Move efficiency rating & offline progress tracking',
    ],
    plannedFeaturesBn: [
      'মাল্টি-লেভেল অরিজিনাল লজিক গ্রিড মেকানিক্স',
      'ইজি, মিডিয়াম ও মাস্টার ডিফিকাল্টি লেভেল',
      'পারসোনাল স্কোর ও প্রোগ্রেস ট্র্যাকিং',
    ],
  },
  {
    slug: 'ludo',
    titleEn: 'MarketBD Ludo',
    titleBn: 'মার্কেটবিডি লুডু',
    taglineEn: '2–4 Player Private Rooms & Matchmaking',
    taglineBn: '২–৪ জন অনলাইন মাল্টিপ্লেয়ার লুডু',
    descriptionEn:
      'Original 2–4 player online board game with MarketBD board artwork, private invite rooms, server-authoritative dice, turn timers, and reconnect support.',
    descriptionBn:
      'অরিজিনাল বোর্ড ডিজাইন, প্রাইভেট রুম ইনভাইট, সার্ভার-ভিত্তিক ডাইস ও রিকানেক্ট সুবিধাসহ ২–৪ জনের অনলাইন লুডু।',
    categoryLabelEn: 'Board • 2–4 Multiplayer',
    categoryLabelBn: 'বোর্ড • ২–৪ জন মাল্টিপ্লেয়ার',
    mode: 'multiplayer_planned',
    status: 'coming_soon',
    supportsGuest: false,
    supportsMultiplayer: true,
    controlsSummaryEn: 'Tap dice & valid tokens during your turn',
    controlsSummaryBn: 'নিজের পালায় ডাইস ও টোকেন ট্যাপ করুন',
    accentHex: '#E60000',
    gradientClass: 'from-red-600 via-rose-600 to-amber-500',
    estimatedSessionEn: '10–20 min',
    estimatedSessionBn: '১০–২০ মিনিট',
    plannedFeaturesEn: [
      '2–4 player online rooms & private invite codes',
      'Server-authoritative dice & capture validation',
      'Automatic match reconnect after network drop',
    ],
    plannedFeaturesBn: [
      '২–৪ জনের অনলাইন ম্যাচমেকিং ও প্রাইভেট রুম কোড',
      'সার্ভার-অথরিটেটিভ ডাইস রোল ও এন্টি-চিট লজিক',
      'নেটওয়ার্ক ড্রপ করলে পুনরায় ম্যাচে যুক্ত হওয়ার সুবিধা',
    ],
  },
  {
    slug: 'chess',
    titleEn: 'MarketBD Chess',
    titleBn: 'মার্কেটবিডি দাবা (Chess)',
    taglineEn: 'Competitive 1v1 Tactical Chess Arena',
    taglineBn: 'অনলাইন ১v১ ট্যাকটিক্যাল দাবা',
    descriptionEn:
      'Online 1v1 chess featuring full legal move verification, Blitz & Rapid clocks, private challenge links, algebraic move history, and anti-cheat validation.',
    descriptionBn:
      'সম্পূর্ণ লিগ্যাল মুভ চেক, টাইমার ক্লক, প্রাইভেট চ্যালেঞ্জ রুম ও মুভ হিস্ট্রিসহ অনলাইন ১v১ দাবা।',
    categoryLabelEn: 'Strategy • 1v1 Multiplayer',
    categoryLabelBn: 'কৌশল • ১v১ মাল্টিপ্লেয়ার',
    mode: 'multiplayer_planned',
    status: 'coming_soon',
    supportsGuest: false,
    supportsMultiplayer: true,
    controlsSummaryEn: 'Tap / Drag pieces with highlighted legal moves',
    controlsSummaryBn: 'বৈধ চাল হাইলাইটসহ গুটি ট্যাপ বা ড্র্যাগ করুন',
    accentHex: '#38BDF8',
    gradientClass: 'from-sky-600 via-blue-700 to-indigo-800',
    estimatedSessionEn: '5–20 min',
    estimatedSessionBn: '৫–২০ মিনিট',
    plannedFeaturesEn: [
      'Full legal move, castling, en passant & promotion engine',
      'Blitz & Rapid chess clocks with server sync',
      'Move history notation & private 1v1 rooms',
    ],
    plannedFeaturesBn: [
      'পূর্ণাঙ্গ লিগ্যাল মুভ, ক্যাসলিং ও প্রোমোশন ইঞ্জিন',
      'ব্লিটজ ও র‍্যাপিড ম্যাচ টাইমার',
      'মুভ হিস্ট্রি এবং প্রাইভেট ১v১ রুম',
    ],
  },
  {
    slug: 'racing',
    titleEn: 'MarketBD Racing',
    titleBn: 'মার্কেটবিডি রেসিং',
    taglineEn: 'Original 2D Top-Down Arcade Racing',
    taglineBn: '২ডি আর্কেড রেসিং চ্যাম্পিয়নশিপ',
    descriptionEn:
      'Original 2D arcade circuit racing with custom MarketBD GT vehicles, lap timers, boost pads, and responsive steering controls.',
    descriptionBn:
      'কাস্টম রেসিং কার, অরিজিনাল ট্র্যাক, ল্যাপ টাইমার ও স্মুথ স্টিয়ারিং কন্ট্রোলসহ ২ডি আর্কেড রেসিং।',
    categoryLabelEn: 'Racing • 2D Arcade',
    categoryLabelBn: 'রেসিং • ২ডি আর্কেড',
    mode: 'single_player',
    status: 'coming_soon',
    supportsGuest: true,
    supportsMultiplayer: false,
    controlsSummaryEn: 'Arrow Keys / WASD or Touch Steering Pedals',
    controlsSummaryBn: 'অ্যারো কী / WASD অথবা টাচ স্টিয়ারিং প্যাডেল',
    accentHex: '#A855F7',
    gradientClass: 'from-purple-600 via-fuchsia-600 to-rose-600',
    estimatedSessionEn: '3–8 min',
    estimatedSessionBn: '৩–৮ মিনিট',
    plannedFeaturesEn: [
      'Custom 2D vector GT cars & multi-corner tracks',
      'Drift physics, nitro pads & lap time records',
      'Multiplayer reserved for persistent WebSocket phase',
    ],
    plannedFeaturesBn: [
      'কাস্টম ২ডি কার ও অরিজিনাল রেসিং সার্কিট',
      'ড্রিফট ফিজিক্স, বুস্ট প্যাড ও ল্যাপ রেকর্ড',
      'পরবর্তী ধাপে ডেডিকেটেড রিয়েলটাইম মাল্টিপ্লেয়ার',
    ],
  },
] as const;

export const DEFAULT_GAME_AD_CONFIG: GameAdConfig = {
  masterEnabled: false,
  webProvider: {
    provider: 'google_adsense_h5',
    approved: false,
    configured: false,
    note: 'Requires Google AdSense H5 Games Ads domain eligibility and publisher approval before enabling.',
  },
  androidProvider: {
    provider: 'google_admob_webview',
    approved: false,
    configured: false,
    note: 'Requires Google AdMob approval and native Android WebView API for Ads bridge in a future APK build.',
  },
  allowMidGameplayAds: false,
  interstitialOnlyAtNaturalTransitions: true,
};

export function isValidGameSlug(slug?: string | null): slug is GameSlug {
  return Boolean(slug && GAMES_CATALOG.some((g) => g.slug === slug));
}

export function getGameBySlug(slug?: string | null): GameCatalogEntry | undefined {
  if (!slug) return undefined;
  return GAMES_CATALOG.find((g) => g.slug === slug);
}
