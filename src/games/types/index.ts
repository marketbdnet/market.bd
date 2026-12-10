export type GameSlug = 'ludo' | 'chess' | 'racing' | 'snake' | 'puzzle';

export type GameAvailabilityStatus = 'playable';

export type GameModeId =
  | 'online'
  | 'computer'
  | 'local'
  | 'single'
  | 'timed';

export type GameFlowStage = 'INTRO' | 'MODE_SELECT' | 'PLAYING' | 'GAME_OVER';

export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'ROUND_SUMMARY' | 'GAME_OVER';

export type SnakeDifficulty = 'classic' | 'turbo' | 'arena';

export interface GameModeOption {
  id: GameModeId;
  label: string;
  subtitle: string;
  requiresNetwork: boolean;
}

export interface GameCatalogEntry {
  slug: GameSlug;
  name: 'Ludo' | 'Chess' | 'Racing' | 'Snake' | 'Puzzle';
  tagline: string;
  description: string;
  categoryLabel: string;
  status: GameAvailabilityStatus;
  supportsOffline: boolean;
  controlsSummary: string;
  accentHex: string;
  themeSurfaceClass: string;
  rules: string[];
  modes: GameModeOption[];
}

export interface GamePlayerIdentity {
  isGuest: boolean;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  isVerified: boolean;
}

export interface GameRunRecord {
  id: string;
  slug: GameSlug;
  score: number;
  level: number;
  durationMs: number;
  difficulty: string;
  playedAt: string;
  playerId: string;
  playerName: string;
}

export interface GamePersonalStats {
  bestScoresByGame: Partial<Record<GameSlug, number>>;
  recentRuns: GameRunRecord[];
  totalSessionsPlayed: number;
  lastPlayedSlug: GameSlug | null;
}

export type GameAdProviderType = 'none' | 'google_adsense_h5' | 'google_admob_webview';
export type GameAdPlacement = 'between_rounds' | 'level_complete' | 'rewarded_continue';

export interface GameAdProviderConfig {
  provider: GameAdProviderType;
  approved: boolean;
  configured: boolean;
  note: string;
}

export interface GameAdConfig {
  masterEnabled: boolean;
  webProvider: GameAdProviderConfig;
  androidProvider: GameAdProviderConfig;
  allowMidGameplayAds: false;
  interstitialOnlyAtNaturalTransitions: boolean;
}

export interface GameAdAttemptResult {
  shown: boolean;
  provider: GameAdProviderType;
  reason:
    | 'ads_disabled_by_default'
    | 'provider_not_approved'
    | 'mid_gameplay_prohibited'
    | 'placement_unavailable';
}
