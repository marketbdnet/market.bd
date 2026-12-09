export type GameSlug = 'snake' | 'puzzle' | 'ludo' | 'chess' | 'racing';

export type GameAvailabilityStatus = 'playable' | 'coming_soon';

export type GamePlayMode = 'single_player' | 'multiplayer_planned';

export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'ROUND_SUMMARY' | 'GAME_OVER';

export type SnakeDifficulty = 'classic' | 'turbo' | 'arena';

export interface GameCatalogEntry {
  slug: GameSlug;
  titleEn: string;
  titleBn: string;
  taglineEn: string;
  taglineBn: string;
  descriptionEn: string;
  descriptionBn: string;
  categoryLabelEn: string;
  categoryLabelBn: string;
  mode: GamePlayMode;
  status: GameAvailabilityStatus;
  supportsGuest: boolean;
  supportsMultiplayer: boolean;
  controlsSummaryEn: string;
  controlsSummaryBn: string;
  accentHex: string;
  gradientClass: string;
  estimatedSessionEn: string;
  estimatedSessionBn: string;
  plannedFeaturesEn: string[];
  plannedFeaturesBn: string[];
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
  allowMidGameplayAds: false; // Strictly prohibited by platform policy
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
