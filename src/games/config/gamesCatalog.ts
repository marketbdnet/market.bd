import { GameAdConfig, GameCatalogEntry, GameSlug } from '../types';

export const GAMES_CATALOG: readonly GameCatalogEntry[] = [
  {
    slug: 'ludo',
    name: 'Ludo',
    tagline: '2–4 Player Board & Dice Strategy',
    description:
      'Roll the dice, free your four tokens on a six, capture rivals on unsafe squares, and race all four pawns safely into the center home crown.',
    categoryLabel: 'Board · 2–4 Players',
    status: 'playable',
    supportsOffline: true,
    controlsSummary: 'Tap / Click Roll Dice, then tap a highlighted movable token.',
    accentHex: '#DC2626',
    themeSurfaceClass: 'from-blue-600 via-indigo-700 to-blue-950',
    rules: [
      'Roll a 6 to release a token from your yard onto your start star.',
      'Rolling a 6, capturing an opponent pawn, or reaching home earns a bonus roll.',
      'Eight star squares protect pawns from capture; three 6s in a row forfeits the turn.',
    ],
    modes: [
      {
        id: 'online',
        label: 'Online Multiplayer',
        subtitle: 'Live room invite code or public matchmaking',
        requiresNetwork: true,
      },
      {
        id: 'computer',
        label: 'Play with Computer',
        subtitle: '2, 3, or 4 players with tactical AI opponents',
        requiresNetwork: false,
      },
      {
        id: 'local',
        label: 'Local Multiplayer',
        subtitle: 'Pass & Play for 2–4 friends on this device',
        requiresNetwork: false,
      },
    ],
  },
  {
    slug: 'chess',
    name: 'Chess',
    tagline: '1v1 Tactical Strategy & AI Engine',
    description:
      'Classic 8×8 tournament chess featuring full legal move calculation, castling, en passant, pawn promotion, checkmate detection, and smart AI opponent.',
    categoryLabel: 'Strategy · 1v1',
    status: 'playable',
    supportsOffline: true,
    controlsSummary: 'Tap a piece to reveal legal dots and capture rings, then tap destination.',
    accentHex: '#D97706',
    themeSurfaceClass: 'from-amber-700 via-amber-900 to-slate-900',
    rules: [
      'Full legal rules: checks, pins, castling, en passant, and pawn promotion.',
      'In Computer mode, choose Easy, Medium, or Hard AI and White or Black.',
      'Win by checkmate or when an opponent resigns or runs out of clock time.',
    ],
    modes: [
      {
        id: 'online',
        label: 'Online Multiplayer',
        subtitle: '1v1 private challenge code or live matchmaking',
        requiresNetwork: true,
      },
      {
        id: 'computer',
        label: 'Play with Computer',
        subtitle: 'Minimax alpha-beta AI opponent (Easy / Medium / Hard)',
        requiresNetwork: false,
      },
      {
        id: 'local',
        label: 'Local Multiplayer',
        subtitle: '2-player Pass & Play on one screen with Blitz/Rapid clocks',
        requiresNetwork: false,
      },
    ],
  },
  {
    slug: 'racing',
    name: 'Racing',
    tagline: 'High-Speed Highway & Circuit Sprint',
    description:
      'Steer across multi-lane asphalt highways, dodge traffic & roadblocks, hit nitro boost pads, and outpace rivals to the finish line.',
    categoryLabel: 'Arcade Racing',
    status: 'playable',
    supportsOffline: true,
    controlsSummary: 'Arrow Keys / A-D or touch Left / Right & Nitro pedals.',
    accentHex: '#2563EB',
    themeSurfaceClass: 'from-sky-500 via-blue-700 to-indigo-950',
    rules: [
      'Steer smoothly between lanes to overtake traffic and dodge barricades.',
      'Collect gold Nitro pads for temporary turbo speed and overtake multipliers.',
      'Complete the circuit distance first or survive for the highest score.',
    ],
    modes: [
      {
        id: 'online',
        label: 'Online Multiplayer',
        subtitle: 'Real-time head-to-head sprint room or matchmaking',
        requiresNetwork: true,
      },
      {
        id: 'computer',
        label: 'Play with Computer',
        subtitle: 'Race to the finish line against 3 AI rival cars',
        requiresNetwork: false,
      },
      {
        id: 'single',
        label: 'Single Player',
        subtitle: 'Solo highway endurance run with escalating speed',
        requiresNetwork: false,
      },
    ],
  },
  {
    slug: 'snake',
    name: 'Snake',
    tagline: 'Arcade Serpent & AI Arena Duel',
    description:
      'Guide your serpent through the grid, collect ruby apples and golden bonus orbs, level up your speed, or duel a smart AI serpent head-to-head.',
    categoryLabel: 'Arcade · Single / AI Duel',
    status: 'playable',
    supportsOffline: true,
    controlsSummary: 'Arrow Keys / WASD on desktop, swipe or D-Pad on mobile.',
    accentHex: '#10B981',
    themeSurfaceClass: 'from-emerald-500 via-teal-700 to-emerald-950',
    rules: [
      'Eat ruby apples to grow longer and raise your level every 5 fruits.',
      'Grab timed golden bonus orbs before they expire for big bonus points.',
      'Avoid walls, arena barriers, and body collisions.',
    ],
    modes: [
      {
        id: 'single',
        label: 'Single Player',
        subtitle: 'Classic, Turbo, or Arena barriers with speed tiers',
        requiresNetwork: false,
      },
      {
        id: 'computer',
        label: 'Play with Computer',
        subtitle: 'Compete against a live smart AI snake for apples',
        requiresNetwork: false,
      },
    ],
  },
  {
    slug: 'puzzle',
    name: 'Puzzle',
    tagline: 'Candy Match-3 & Logic Sliding Grid',
    description:
      'Swap glossy candies to trigger colorful striped combos, color bombs, and 3-star cascades — or switch to Classic 3×3–5×5 Logic Sliding Grid.',
    categoryLabel: 'Match-3 & Logic',
    status: 'playable',
    supportsOffline: true,
    controlsSummary: 'Swap adjacent glossy candies to match 3+, or slide logic grid tiles.',
    accentHex: '#EC4899',
    themeSurfaceClass: 'from-sky-500 via-pink-500 to-rose-600',
    rules: [
      'Match 4 or 5 glossy candies to craft Striped, Wrapped, or Color Bomb power-ups.',
      'Reach the 3-Star golden meter target with 28-Move Classic or Timed Rush modes.',
      'Switch anytime to Classic Sliding Grid (3×3 to 5×5) with smart hint pathfinding.',
    ],
    modes: [
      {
        id: 'single',
        label: 'Single Player',
        subtitle: 'Classic unhurried logic solve with smart hint assist',
        requiresNetwork: false,
      },
      {
        id: 'timed',
        label: 'Timed Challenge',
        subtitle: 'Beat the countdown clock for time-bonus points',
        requiresNetwork: false,
      },
    ],
  },
] as const;

export const DEFAULT_GAME_AD_CONFIG: GameAdConfig = {
  masterEnabled: false,
  webProvider: {
    provider: 'google_adsense_h5',
    approved: false,
    configured: false,
    note: 'Disabled by default until publisher approval.',
  },
  androidProvider: {
    provider: 'google_admob_webview',
    approved: false,
    configured: false,
    note: 'Disabled by default until native AdMob bridge approval.',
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
