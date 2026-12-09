import { GAMES_CATALOG, isValidGameSlug } from '../config/gamesCatalog';
import { GameCatalogEntry, GamePersonalStats, GameRunRecord, GameSlug } from '../types';

const PERSONAL_STATS_STORAGE_KEY = 'marketbd_games_personal_stats_v1';
const MAX_RECENT_RUNS = 20;

const EMPTY_PERSONAL_STATS: GamePersonalStats = {
  bestScoresByGame: {},
  recentRuns: [],
  totalSessionsPlayed: 0,
  lastPlayedSlug: null,
};

export interface SubmitGameRunPayload {
  slug: GameSlug;
  score: number;
  level: number;
  durationMs: number;
  difficulty: string;
  playerId: string;
  playerName: string;
}

/**
 * Isolated Gaming API interface.
 * In Phase 3, catalog + personal local run records operate cleanly without touching
 * marketplace APIs or Firestore production rules.
 * Server-authoritative multiplayer rooms & verified leaderboard endpoints (/api/games/*)
 * plug directly into this interface in Phase 4/5.
 */
export interface IGameApiClient {
  fetchCatalog(): Promise<readonly GameCatalogEntry[]>;
  getPersonalStats(): GamePersonalStats;
  recordCompletedRun(payload: SubmitGameRunPayload): Promise<GamePersonalStats>;
  clearPersonalStats(): GamePersonalStats;
}

function readStoredPersonalStats(): GamePersonalStats {
  if (typeof window === 'undefined') return { ...EMPTY_PERSONAL_STATS };
  try {
    const raw = window.localStorage?.getItem(PERSONAL_STATS_STORAGE_KEY);
    if (!raw) return { ...EMPTY_PERSONAL_STATS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_PERSONAL_STATS };

    const bestScoresByGame: Partial<Record<GameSlug, number>> = {};
    if (parsed.bestScoresByGame && typeof parsed.bestScoresByGame === 'object') {
      for (const [slug, val] of Object.entries(parsed.bestScoresByGame)) {
        if (isValidGameSlug(slug) && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          bestScoresByGame[slug] = Math.floor(val);
        }
      }
    }

    const recentRuns: GameRunRecord[] = Array.isArray(parsed.recentRuns)
      ? parsed.recentRuns
          .filter(
            (r: any) =>
              r &&
              typeof r === 'object' &&
              isValidGameSlug(r.slug) &&
              typeof r.score === 'number' &&
              Number.isFinite(r.score) &&
              r.score >= 0
          )
          .slice(0, MAX_RECENT_RUNS)
      : [];

    const totalSessionsPlayed =
      typeof parsed.totalSessionsPlayed === 'number' && parsed.totalSessionsPlayed >= 0
        ? Math.floor(parsed.totalSessionsPlayed)
        : recentRuns.length;

    const lastPlayedSlug = isValidGameSlug(parsed.lastPlayedSlug) ? parsed.lastPlayedSlug : null;

    return {
      bestScoresByGame,
      recentRuns,
      totalSessionsPlayed,
      lastPlayedSlug,
    };
  } catch {
    return { ...EMPTY_PERSONAL_STATS };
  }
}

function writeStoredPersonalStats(stats: GamePersonalStats): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(PERSONAL_STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export const gameApi: IGameApiClient = {
  async fetchCatalog(): Promise<readonly GameCatalogEntry[]> {
    return GAMES_CATALOG;
  },

  getPersonalStats(): GamePersonalStats {
    return readStoredPersonalStats();
  },

  async recordCompletedRun(payload: SubmitGameRunPayload): Promise<GamePersonalStats> {
    const current = readStoredPersonalStats();
    const safeScore = Math.max(0, Math.floor(Number(payload.score) || 0));
    const safeLevel = Math.max(1, Math.floor(Number(payload.level) || 1));
    const safeDurationMs = Math.max(0, Math.floor(Number(payload.durationMs) || 0));

    const prevBest = current.bestScoresByGame[payload.slug] ?? 0;
    const nextBestScores: Partial<Record<GameSlug, number>> = {
      ...current.bestScoresByGame,
      [payload.slug]: Math.max(prevBest, safeScore),
    };

    const newRun: GameRunRecord = {
      id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      slug: payload.slug,
      score: safeScore,
      level: safeLevel,
      durationMs: safeDurationMs,
      difficulty: String(payload.difficulty || 'classic').slice(0, 32),
      playedAt: new Date().toISOString(),
      playerId: String(payload.playerId || 'guest').slice(0, 120),
      playerName: String(payload.playerName || 'Guest Player').slice(0, 80),
    };

    const nextStats: GamePersonalStats = {
      bestScoresByGame: nextBestScores,
      recentRuns: [newRun, ...current.recentRuns].slice(0, MAX_RECENT_RUNS),
      totalSessionsPlayed: current.totalSessionsPlayed + 1,
      lastPlayedSlug: payload.slug,
    };

    writeStoredPersonalStats(nextStats);
    return nextStats;
  },

  clearPersonalStats(): GamePersonalStats {
    writeStoredPersonalStats(EMPTY_PERSONAL_STATS);
    return { ...EMPTY_PERSONAL_STATS };
  },
};
