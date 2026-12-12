import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useMarket } from '../../context/MarketContext';
import officialMarketLogoImg from '../../assets/images/marketbd_official_logo.jpg';
import { isEffectiveLoggedIn } from '../../utils/authOwnership';
import { DEFAULT_GAME_AD_CONFIG, GAMES_CATALOG, isValidGameSlug } from '../config/gamesCatalog';
import { gameAudioEngine } from '../services/gameAudioEngine';
import { gameApi, SubmitGameRunPayload } from '../services/gameApi';
import {
  GameAdConfig,
  GameCatalogEntry,
  GamePersonalStats,
  GamePlayerIdentity,
  GameSlug,
} from '../types';

interface GameContextValue {
  language: 'bn' | 'en';
  catalog: readonly GameCatalogEntry[];
  activeSlug: GameSlug | null;
  navigateToLobby: () => void;
  navigateToGame: (slug: GameSlug) => void;
  exitGamesZone: () => void;
  player: GamePlayerIdentity;
  openSignIn: () => void;
  brandLogoUrl: string;
  isMuted: boolean;
  toggleMute: () => void;
  personalStats: GamePersonalStats;
  recordCompletedRun: (
    payload: Omit<SubmitGameRunPayload, 'playerId' | 'playerName'>
  ) => Promise<void>;
  clearPersonalStats: () => void;
  adConfig: GameAdConfig;
}

const GameContext = createContext<GameContextValue | null>(null);

export function parseGameSlugFromPath(pathname: string, hash: string = ''): GameSlug | null {
  const normalizedHash = String(hash || '').trim().toLowerCase().replace(/^#/, '').replace(/\/+$/, '');
  if (normalizedHash.startsWith('/games/')) {
    const candidate = normalizedHash.slice('/games/'.length).split('/')[0];
    if (isValidGameSlug(candidate)) return candidate;
  }
  if (!pathname) return null;
  const normalized = pathname.toLowerCase().replace(/\/+$/, '');
  if (!normalized.startsWith('/games/')) return null;
  const candidate = normalized.slice('/games/'.length).split('/')[0];
  return isValidGameSlug(candidate) ? candidate : null;
}

export const GameProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Read-only integration with existing MarketContext — no game state added to MarketContext
  const {
    language,
    currentUser,
    isLoggedIn,
    openAuthModal,
    customLogoUrl,
    setActiveTab,
  } = useMarket();

  const [activeSlug, setActiveSlug] = useState<GameSlug | null>(() => {
    if (typeof window === 'undefined') return null;
    return parseGameSlugFromPath(window.location.pathname, window.location.hash);
  });

  const [isMuted, setIsMuted] = useState<boolean>(() => gameAudioEngine.isMuted());
  const [personalStats, setPersonalStats] = useState<GamePersonalStats>(() =>
    gameApi.getPersonalStats()
  );

  const player = useMemo<GamePlayerIdentity>(() => {
    const authenticated = isEffectiveLoggedIn(isLoggedIn, currentUser);
    if (authenticated && currentUser) {
      return {
        isGuest: false,
        userId: currentUser.id,
        displayName:
          currentUser.name?.trim() ||
          currentUser.phone?.trim() ||
          currentUser.email?.trim() ||
          'MarketBD Player',
        avatarUrl: currentUser.avatar,
        isVerified: Boolean(currentUser.isVerified),
      };
    }
    return {
      isGuest: true,
      userId: 'guest-local',
      displayName: language === 'bn' ? 'গেস্ট প্লেয়ার' : 'Guest Player',
      isVerified: false,
    };
  }, [isLoggedIn, currentUser, language]);

  const setActiveTabRef = useRef(setActiveTab);
  setActiveTabRef.current = setActiveTab;
  const openAuthModalRef = useRef(openAuthModal);
  openAuthModalRef.current = openAuthModal;

  // Keep /games and /games/:slug URL synchronized cleanly on popstate and lobby reset events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const pathname = window.location.pathname.toLowerCase();
      if (pathname.startsWith('/games')) {
        setActiveSlug(parseGameSlugFromPath(pathname));
      }
    };
    const handleLobbyReset = () => {
      setActiveSlug(null);
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('marketbd-games-lobby', handleLobbyReset);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('marketbd-games-lobby', handleLobbyReset);
    };
  }, []);

  // Normalize URL to /games or /games/:slug while inside Gaming Zone
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const targetPath = activeSlug ? `/games/${activeSlug}` : '/games';
    const currentPath = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
    if (currentPath !== targetPath) {
      try {
        window.history.replaceState(
          { ...(window.history.state || {}), marketbdNav: true, tab: 'games', gameSlug: activeSlug },
          '',
          targetPath
        );
      } catch {
        // Ignore history API errors in restricted environments
      }
    }
  }, [activeSlug]);

  const navigateToLobby = useCallback(() => {
    gameAudioEngine.playButtonClick();
    setActiveSlug(null);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      try {
        window.history.pushState(
          { marketbdNav: true, tab: 'games', gameSlug: null },
          '',
          '/games'
        );
      } catch {
        // Ignore history restrictions
      }
    }
  }, []);

  const navigateToGame = useCallback((slug: GameSlug) => {
    gameAudioEngine.playButtonClick();
    setActiveSlug(slug);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      try {
        window.history.pushState(
          { marketbdNav: true, tab: 'games', gameSlug: slug },
          '',
          `/games/${slug}`
        );
      } catch {
        // Ignore history restrictions
      }
    }
  }, []);

  const exitGamesZone = useCallback(() => {
    gameAudioEngine.playButtonClick();
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      try {
        window.history.replaceState({ marketbdNav: true, tab: 'home' }, '', '/');
      } catch {
        // Ignore history restrictions
      }
    }
    setActiveTabRef.current('home');
  }, []);

  const openSignIn = useCallback(() => {
    openAuthModalRef.current('general');
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      gameAudioEngine.setMuted(next);
      if (!next) {
        gameAudioEngine.playButtonClick();
      }
      return next;
    });
  }, []);

  const recordCompletedRun = useCallback(
    async (payload: Omit<SubmitGameRunPayload, 'playerId' | 'playerName'>) => {
      const updated = await gameApi.recordCompletedRun({
        ...payload,
        playerId: player.userId,
        playerName: player.displayName,
      });
      setPersonalStats(updated);
    },
    [player.userId, player.displayName]
  );

  const clearPersonalStats = useCallback(() => {
    const cleared = gameApi.clearPersonalStats();
    setPersonalStats(cleared);
  }, []);

  const value = useMemo<GameContextValue>(
    () => ({
      language,
      catalog: GAMES_CATALOG,
      activeSlug,
      navigateToLobby,
      navigateToGame,
      exitGamesZone,
      player,
      openSignIn,
      brandLogoUrl: customLogoUrl || officialMarketLogoImg,
      isMuted,
      toggleMute,
      personalStats,
      recordCompletedRun,
      clearPersonalStats,
      adConfig: DEFAULT_GAME_AD_CONFIG,
    }),
    [
      language,
      activeSlug,
      navigateToLobby,
      navigateToGame,
      exitGamesZone,
      player,
      openSignIn,
      customLogoUrl,
      isMuted,
      toggleMute,
      personalStats,
      recordCompletedRun,
      clearPersonalStats,
    ]
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
};

export function useGameZone(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) {
    throw new Error('useGameZone must be used inside GameProvider');
  }
  return ctx;
}
